import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import type { DttrFieldAlignment, DttrFieldMapping, DttrTemplateRecord } from '../types/dttr';
import {
  calculateDttrRangeSummary,
  resolveDttrFieldValue,
  type DttrDataContext,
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

/**
 * Renders a single PDF page onto a canvas element offline using the bundled pdf.js worker.
 */
export async function renderPdfPageToCanvas(
  pdfData: ArrayBuffer,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale: number = 1.4,
): Promise<RenderedPageDimensions> {
  const pdfjs = await loadPdfJsOffline();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfData.slice(0)),
  });
  const pdfDoc = await loadingTask.promise;

  try {
    const safePageNumber = Math.max(1, Math.min(pdfDoc.numPages, pageIndex + 1));
    const page = await pdfDoc.getPage(safePageNumber);
    const viewport = page.getViewport({ scale });

    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D rendering context is unavailable.');
    }

    context.clearRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: context,
      viewport,
    }).promise;

    return {
      width: viewport.width,
      height: viewport.height,
      pageCount: pdfDoc.numPages,
    };
  } finally {
    await loadingTask.destroy();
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
        continue;
      } catch {
        // Fall through to overlay drawing if the named field isn't a writable text field
      }
    }

    if (mapping.pageIndex >= 0 && mapping.pageIndex < pageCount) {
      const page = doc.getPage(mapping.pageIndex);
      drawTextInBox(page, value, mapping, helvetica);
    }
  }

  const savedBytes = await doc.save();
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
  };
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
