import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import type { DttrFieldAlignment, DttrFieldMapping, DttrTemplateRecord } from '../types/dttr';
import {
  calculateDttrRangeSummary,
  resolveDttrFieldValue,
  type DttrDataContext,
  type PdfTextItemBounds,
} from './dttrFields';

export const MAX_DTTR_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

export class DttrPdfValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DttrPdfValidationError';
  }
}

export interface PdfInspectionResult {
  pageCount: number;
  hasFormFields: boolean;
  formFieldNames: string[];
}

export interface GeneratedPdfResult {
  pdfData: ArrayBuffer;
  fileSize: number;
  pageCount: number;
  totalRenderedHours: number;
  cumulativeOjtHours: number;
  recordsIncluded: number;
  filledFieldsCount?: number;
}

/**
 * Checks whether an ArrayBuffer starts with the `%PDF-` magic signature.
 */
export function hasPdfHeaderSignature(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 5) return false;
  const bytes = new Uint8Array(buffer, 0, 5);
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

/**
 * Validates file type, size, and PDF structure before storing locally in IndexedDB.
 */
export function validatePdfFileMeta(fileName: string, fileSize: number, buffer: ArrayBuffer): void {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith('.pdf')) {
    throw new DttrPdfValidationError('Only PDF (.pdf) template files are supported.');
  }
  if (fileSize <= 0 || buffer.byteLength <= 0) {
    throw new DttrPdfValidationError('The selected PDF file is empty.');
  }
  if (fileSize > MAX_DTTR_PDF_BYTES || buffer.byteLength > MAX_DTTR_PDF_BYTES) {
    const maxMb = Math.round(MAX_DTTR_PDF_BYTES / (1024 * 1024));
    throw new DttrPdfValidationError(
      `PDF file is too large (${formatFileSize(fileSize)}). Maximum allowed size is ${maxMb} MB for local browser storage.`,
    );
  }
  if (!hasPdfHeaderSignature(buffer)) {
    throw new DttrPdfValidationError(
      'The selected file does not appear to be a valid PDF document.',
    );
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Inspects a PDF using pdf-lib to extract page count and any AcroForm text fields.
 */
export async function inspectPdfTemplate(pdfData: ArrayBuffer): Promise<PdfInspectionResult> {
  if (!hasPdfHeaderSignature(pdfData)) {
    throw new DttrPdfValidationError(
      'The selected file does not appear to be a valid PDF document.',
    );
  }

  try {
    const doc = await PDFDocument.load(new Uint8Array(pdfData), { ignoreEncryption: false });
    const pageCount = doc.getPageCount();
    if (pageCount < 1) {
      throw new DttrPdfValidationError('The PDF template does not contain any pages.');
    }

    let formFieldNames: string[] = [];
    try {
      const form = doc.getForm();
      formFieldNames = form
        .getFields()
        .map((field) => field.getName())
        .filter((name) => typeof name === 'string' && name.trim().length > 0);
    } catch {
      formFieldNames = [];
    }

    return {
      pageCount,
      hasFormFields: formFieldNames.length > 0,
      formFieldNames,
    };
  } catch (err) {
    if (err instanceof DttrPdfValidationError) throw err;
    const message = err instanceof Error ? err.message : 'Unable to parse PDF.';
    throw new DttrPdfValidationError(`Could not read PDF template: ${message}`);
  }
}

let pdfJsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfJsOffline() {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      if (pdfjs.GlobalWorkerOptions) {
        pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      }
      return pdfjs;
    })();
  }
  return pdfJsPromise;
}

export interface RenderedPageDimensions {
  width: number;
  height: number;
  pageCount: number;
}

interface ActiveCanvasRender {
  requestId: number;
  renderTask: { cancel: () => void; promise: Promise<unknown> } | null;
  loadingTask: { destroy: () => Promise<void> } | null;
  settled: Promise<void>;
}

const activeCanvasRenders = new WeakMap<HTMLCanvasElement, ActiveCanvasRender>();

/**
 * Identifies normal PDF.js cancellation / abort errors so they are never surfaced as UI failures.
 */
export function isPdfRenderCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: string; message?: string };
  if (candidate.name === 'RenderingCancelledException' || candidate.name === 'AbortError') {
    return true;
  }
  return (
    typeof candidate.message === 'string' &&
    /rendering cancelled|render cancelled|aborted/i.test(candidate.message)
  );
}

/**
 * Cancels any active PDF.js render operation bound to the given canvas element.
 */
export function cancelCanvasRender(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const active = activeCanvasRenders.get(canvas);
  if (!active) return;
  active.requestId += 1;
  try {
    active.renderTask?.cancel();
  } catch {
    // Already settled or cancelled
  }
  if (active.loadingTask) {
    void active.loadingTask.destroy().catch(() => {
      // Ignore cleanup errors from already-destroyed tasks
    });
  }
}

export interface PdfRenderFitOptions {
  /** Maximum available CSS width in px to fit the PDF page proportionally */
  maxWidth?: number;
  /** Maximum available CSS height in px to fit the PDF page proportionally */
  maxHeight?: number;
  /** Device pixel ratio override (defaults to clamped window.devicePixelRatio) */
  devicePixelRatio?: number;
}

/**
 * Computes proportional display dimensions and backing canvas dimensions
 * from a PDF page's natural size and available container bounds.
 * Never stretches, crops, or distorts the original page aspect ratio.
 */
export function computeProportionalPageDimensions(
  pageWidth: number,
  pageHeight: number,
  fallbackScale: number,
  fit?: PdfRenderFitOptions,
): {
  displayScale: number;
  displayWidth: number;
  displayHeight: number;
  dpr: number;
  backingWidth: number;
  backingHeight: number;
} {
  const safeW = Math.max(1, pageWidth);
  const safeH = Math.max(1, pageHeight);

  const widthScale = fit?.maxWidth && fit.maxWidth > 0 ? fit.maxWidth / safeW : Infinity;
  const heightScale = fit?.maxHeight && fit.maxHeight > 0 ? fit.maxHeight / safeH : Infinity;
  const minBound = Math.min(widthScale, heightScale);

  const displayScale = Number.isFinite(minBound)
    ? Math.max(0.1, minBound)
    : Math.max(0.1, fallbackScale);

  const rawDpr =
    fit?.devicePixelRatio ??
    (typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? window.devicePixelRatio
      : 1);
  const dpr = Math.max(1, Math.min(rawDpr || 1, 2));

  const displayWidth = Math.max(1, Math.round(safeW * displayScale));
  const displayHeight = Math.max(1, Math.round(safeH * displayScale));

  return {
    displayScale,
    displayWidth,
    displayHeight,
    dpr,
    backingWidth: Math.max(1, Math.ceil(displayWidth * dpr)),
    backingHeight: Math.max(1, Math.ceil(displayHeight * dpr)),
  };
}

/**
 * Renders a single PDF page onto a canvas element offline using the bundled pdf.js worker.
 * Strictly serializes render operations per canvas: any previous RenderTask is cancelled
 * and awaited to settle before starting a new render on the same canvas.
 * Preserves exact original PDF aspect ratio on both backing buffer and CSS display size.
 */
export async function renderPdfPageToCanvas(
  pdfData: ArrayBuffer,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale: number = 1.4,
  signal?: AbortSignal,
  fit?: PdfRenderFitOptions,
): Promise<RenderedPageDimensions | null> {
  const prev = activeCanvasRenders.get(canvas);
  const requestId = (prev?.requestId ?? 0) + 1;

  // Cancel any in-flight task on this canvas immediately
  if (prev) {
    try {
      prev.renderTask?.cancel();
    } catch {
      // Ignore
    }
  }

  let resolveSettled: (() => void) | null = null;
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });

  const entry: ActiveCanvasRender = {
    requestId,
    renderTask: null,
    loadingTask: null,
    settled,
  };
  activeCanvasRenders.set(canvas, entry);

  const isStale = () =>
    Boolean(signal?.aborted) || activeCanvasRenders.get(canvas)?.requestId !== requestId;

  const onAbort = () => {
    if (activeCanvasRenders.get(canvas)?.requestId === requestId) {
      entry.requestId += 1;
      try {
        entry.renderTask?.cancel();
      } catch {
        // Ignore
      }
      if (entry.loadingTask) {
        void entry.loadingTask.destroy().catch(() => {});
      }
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  let loadingTask: { promise: Promise<import('pdfjs-dist').PDFDocumentProxy>; destroy: () => Promise<void> } | null = null;

  try {
    // Wait for the previous render on this canvas to completely settle before touching it
    if (prev) {
      await prev.settled.catch(() => {});
    }

    if (isStale()) return null;

    const pdfjs = await loadPdfJsOffline();
    if (isStale()) return null;

    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfData.slice(0)),
    });
    entry.loadingTask = loadingTask;

    const pdfDoc = await loadingTask.promise;
    if (isStale()) return null;

    const safePageNumber = Math.max(1, Math.min(pdfDoc.numPages, pageIndex + 1));
    const page = await pdfDoc.getPage(safePageNumber);
    if (isStale()) return null;

    const baseViewport = page.getViewport({ scale: 1 });
    const dims = computeProportionalPageDimensions(
      baseViewport.width,
      baseViewport.height,
      scale,
      fit,
    );
    const renderViewport = page.getViewport({ scale: dims.displayScale * dims.dpr });

    canvas.width = dims.backingWidth;
    canvas.height = dims.backingHeight;
    canvas.style.width = `${dims.displayWidth}px`;
    canvas.style.height = `${dims.displayHeight}px`;

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D rendering context is unavailable.');
    }

    context.clearRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({
      canvas,
      canvasContext: context,
      viewport: renderViewport,
    });
    entry.renderTask = renderTask;

    await renderTask.promise;
    if (isStale()) return null;

    return {
      width: dims.displayWidth,
      height: dims.displayHeight,
      pageCount: pdfDoc.numPages,
    };
  } catch (err) {
    if (isStale() || isPdfRenderCancelledError(err)) {
      return null;
    }
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (entry.renderTask) {
      entry.renderTask = null;
    }
    if (loadingTask) {
      entry.loadingTask = null;
      await loadingTask.destroy().catch(() => {});
    }
    if (resolveSettled) {
      (resolveSettled as () => void)();
    }
    if (activeCanvasRenders.get(canvas) === entry) {
      activeCanvasRenders.delete(canvas);
    }
  }
}

function computeAlignedX(
  baseX: number,
  boxWidth: number,
  textWidth: number,
  align: DttrFieldAlignment,
): number {
  if (align === 'center') {
    return baseX + (boxWidth - textWidth) / 2;
  }
  if (align === 'right') {
    return baseX + boxWidth - textWidth;
  }
  return baseX;
}

function drawTextInBox(
  page: ReturnType<PDFDocument['getPage']>,
  text: string,
  mapping: DttrFieldMapping,
  font: PDFFont,
): void {
  if (!text) return;
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const fontSize = Math.max(6, Math.min(36, mapping.fontSize || 10));

  const boxX = mapping.x * pageWidth;
  const boxWidth = Math.max(12, mapping.width * pageWidth);
  const boxHeight = Math.max(fontSize, mapping.height * pageHeight);
  // Convert top-left normalized Y into pdf-lib bottom-left Y coordinate
  const boxTopFromBottom = pageHeight - mapping.y * pageHeight;
  const textY = boxTopFromBottom - boxHeight + Math.max(1, (boxHeight - fontSize) / 2);

  // Truncate cleanly only if text overflows wildly; otherwise render full text
  let drawText = text;
  let textWidth = font.widthOfTextAtSize(drawText, fontSize);
  const maxWidth = boxWidth + 2;
  if (textWidth > maxWidth && drawText.length > 3) {
    while (drawText.length > 1 && font.widthOfTextAtSize(`${drawText}…`, fontSize) > maxWidth) {
      drawText = drawText.slice(0, -1);
    }
    drawText = `${drawText}…`;
    textWidth = font.widthOfTextAtSize(drawText, fontSize);
  }

  const textX = computeAlignedX(boxX, boxWidth, textWidth, mapping.align);

  page.drawText(drawText, {
    x: textX,
    y: textY,
    size: fontSize,
    font,
    color: rgb(0.08, 0.17, 0.29), // #142B49 navy ink
  });
}

/**
 * Generates a completed DTTR PDF buffer from a saved template, field mappings,
 * and real IndexedDB attendance & onboarding data. Preserves the original PDF layout.
 */
export async function generateDttrPdfBuffer(
  template: Pick<DttrTemplateRecord, 'pdfData' | 'mappings'>,
  context: DttrDataContext,
): Promise<GeneratedPdfResult> {
  const summary = calculateDttrRangeSummary(
    context.allRecords,
    context.dateFrom,
    context.dateTo,
  );

  const doc = await PDFDocument.load(new Uint8Array(template.pdfData));
  const pageCount = doc.getPageCount();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);

  let form: ReturnType<PDFDocument['getForm']> | null = null;
  try {
    form = doc.getForm();
  } catch {
    form = null;
  }

  let filledCount = 0;
  let formFieldUsed = false;

  for (const mapping of template.mappings) {
    const value = resolveDttrFieldValue(
      mapping.fieldKey,
      context,
      summary,
      mapping.attendanceRowIndex ?? 0,
    );

    if (mapping.kind === 'formField' && mapping.formFieldName && form) {
      try {
        const textField = form.getTextField(mapping.formFieldName);
        textField.setText(value);
        formFieldUsed = true;
        if (value) filledCount += 1;
        continue;
      } catch {
        // Fall through to overlay drawing if the named field isn't a writable text field
      }
    }

    if (mapping.pageIndex >= 0 && mapping.pageIndex < pageCount) {
      const page = doc.getPage(mapping.pageIndex);
      drawTextInBox(page, value, mapping, helvetica);
      if (value) filledCount += 1;
    }
  }

  // Ensure filled AcroForm fields render visibly in PDF.js previews, downloads, and print dialogs
  if (form && formFieldUsed) {
    try {
      form.updateFieldAppearances(helvetica);
    } catch {
      // Ignore unsupported custom widget appearances; values remain stored in the form
    }
  }

  const savedBytes = await doc.save({ updateFieldAppearances: Boolean(formFieldUsed) });
  const pdfData = savedBytes.buffer.slice(
    savedBytes.byteOffset,
    savedBytes.byteOffset + savedBytes.byteLength,
  ) as ArrayBuffer;

  return {
    pdfData,
    fileSize: pdfData.byteLength,
    pageCount,
    totalRenderedHours: summary.totalRenderedHours,
    cumulativeOjtHours: summary.cumulativeOjtHours,
    recordsIncluded: summary.recordsIncluded,
    filledFieldsCount: filledCount,
  };
}

/**
 * Extracts text spans with normalized top-left bounding coordinates from a PDF
 * so flat (non-fillable) templates can be auto-mapped to Tempus onboarding & attendance data.
 * Returns [] gracefully when a PDF is scanned image-only or PDF.js is unavailable.
 */
export async function extractPdfTextItems(pdfData: ArrayBuffer): Promise<PdfTextItemBounds[]> {
  try {
    const pdfjs = await loadPdfJsOffline();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfData.slice(0)),
    });
    const pdfDoc = await loadingTask.promise;
    const results: PdfTextItemBounds[] = [];

    try {
      for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
        const page = await pdfDoc.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();

        for (const item of content.items) {
          if (!('str' in item) || typeof item.str !== 'string') continue;
          const text = item.str.trim();
          if (!text) continue;
          const tx = item.transform;
          const pdfX = tx[4];
          const pdfY = tx[5];
          const heightPx = Math.max(8, item.height || Math.abs(tx[3]) || 10);
          const widthPx = Math.max(10, item.width || text.length * heightPx * 0.5);

          results.push({
            text,
            pageIndex: pageNumber - 1,
            x: Math.max(0, Math.min(1, pdfX / viewport.width)),
            y: Math.max(0, Math.min(1, 1 - (pdfY + heightPx) / viewport.height)),
            width: Math.max(0.01, Math.min(1, widthPx / viewport.width)),
            height: Math.max(0.01, Math.min(0.1, heightPx / viewport.height)),
          });
        }
      }
      return results;
    } finally {
      await loadingTask.destroy().catch(() => {});
    }
  } catch {
    return [];
  }
}

/**
 * Triggers a local browser download for an ArrayBuffer PDF without uploading anywhere.
 */
export function downloadPdfBuffer(pdfData: ArrayBuffer, fileName: string): void {
  const blob = new Blob([pdfData], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Encodes an ArrayBuffer into Base64 for local JSON backup portability.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Decodes a Base64 string back into an ArrayBuffer during backup restore.
 */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
