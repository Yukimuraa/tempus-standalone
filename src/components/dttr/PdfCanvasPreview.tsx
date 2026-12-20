import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  cancelCanvasRender,
  isPdfRenderCancelledError,
  renderPdfPageToCanvas,
} from '../../services/dttrPdfService';
import styles from './DttrTemplateEditor.module.css';

const ZOOM_PRESETS = [50, 75, 100, 125, 150, 200] as const;

type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

interface PdfCanvasPreviewProps {
  pdfData: ArrayBuffer;
  pageCount: number;
  pageIndex?: number;
  onPageIndexChange?: (next: number) => void;
  scale?: number;
  maxHeight?: number;
}

export function PdfCanvasPreview({
  pdfData,
  pageCount,
  pageIndex,
  onPageIndexChange,
  scale = 1.35,
  maxHeight = 680,
}: PdfCanvasPreviewProps) {
  const [internalPage, setInternalPage] = useState(0);
  const currentPage = pageIndex ?? internalPage;
  const setPage = onPageIndexChange ?? setInternalPage;

  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [renderError, setRenderError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setInternalPage(0);
  }, [pdfData]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const innerW = Math.max(0, Math.floor(el.clientWidth - 32));
      const innerH = Math.max(0, Math.floor(el.clientHeight - 32));
      setContainerSize((prev) =>
        Math.abs(prev.width - innerW) > 4 || Math.abs(prev.height - innerH) > 4
          ? { width: innerW, height: innerH }
          : prev,
      );
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isFullscreen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();

    setLoading(true);
    setRenderError(null);

    const effectiveScale = zoomMode === 'custom' ? zoomPercent / 100 : scale;
    const fit =
      zoomMode === 'fit-width'
        ? containerSize.width > 0
          ? { maxWidth: containerSize.width }
          : undefined
        : zoomMode === 'fit-page'
          ? {
              maxWidth: containerSize.width > 0 ? containerSize.width : undefined,
              maxHeight: isFullscreen
                ? containerSize.height > 0
                  ? containerSize.height
                  : undefined
                : maxHeight > 32
                  ? maxHeight - 32
                  : undefined,
            }
          : undefined;

    renderPdfPageToCanvas(pdfData, currentPage, canvas, effectiveScale, controller.signal, fit)
      .then((result) => {
        if (!controller.signal.aborted && result !== null) {
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isPdfRenderCancelledError(err)) {
          return;
        }
        setLoading(false);
        setRenderError(err instanceof Error ? err.message : 'Unable to preview this PDF page.');
      });

    return () => {
      controller.abort();
      cancelCanvasRender(canvas);
    };
  }, [pdfData, currentPage, scale, zoomMode, zoomPercent, containerSize.width, containerSize.height, maxHeight, isFullscreen]);

  const safeTotal = Math.max(1, pageCount);

  const stepZoom = (direction: -1 | 1) => {
    setZoomMode('custom');
    setZoomPercent((prev) => {
      if (direction === 1) {
        const next = ZOOM_PRESETS.find((p) => p > prev);
        return next ?? 200;
      }
      const lower = [...ZOOM_PRESETS].reverse().find((p) => p < prev);
      return lower ?? 50;
    });
  };

  return (
    <div className={`${styles.previewWrap} ${isFullscreen ? styles.viewerFullscreen : ''}`}>
      <div className={styles.pageToolbar} role="toolbar" aria-label="PDF preview controls">
        {/* Page navigation */}
        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Previous page"
            disabled={currentPage <= 0}
            onClick={() => setPage(Math.max(0, currentPage - 1))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <span className={styles.pageIndicator}>
            Page {currentPage + 1} of {safeTotal}
          </span>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Next page"
            disabled={currentPage >= safeTotal - 1}
            onClick={() => setPage(Math.min(safeTotal - 1, currentPage + 1))}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>

        {/* Zoom controls */}
        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Zoom out"
            disabled={zoomMode === 'custom' && zoomPercent <= 50}
            onClick={() => stepZoom(-1)}
          >
            <ZoomOut size={14} aria-hidden="true" />
          </button>
          <select
            aria-label="Zoom level"
            className={styles.zoomSelect}
            value={zoomMode === 'custom' ? String(zoomPercent) : zoomMode}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'fit-width' || val === 'fit-page') {
                setZoomMode(val);
              } else {
                setZoomMode('custom');
                setZoomPercent(Number(val));
              }
            }}
          >
            <option value="fit-width">Fit Width</option>
            <option value="fit-page">Fit Page</option>
            {ZOOM_PRESETS.map((p) => (
              <option key={p} value={String(p)}>
                {p}%
              </option>
            ))}
          </select>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Zoom in"
            disabled={zoomMode === 'custom' && zoomPercent >= 200}
            onClick={() => stepZoom(1)}
          >
            <ZoomIn size={14} aria-hidden="true" />
          </button>
        </div>

        {/* Fit & Fullscreen */}
        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={`${styles.toolBtn} ${zoomMode === 'fit-width' ? styles.toolBtnActive : ''}`}
            onClick={() => setZoomMode('fit-width')}
          >
            Fit Width
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${zoomMode === 'fit-page' ? styles.toolBtnActive : ''}`}
            onClick={() => setZoomMode('fit-page')}
          >
            Fit Page
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            onClick={() => setIsFullscreen((prev) => !prev)}
          >
            {isFullscreen ? (
              <Minimize2 size={14} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} aria-hidden="true" />
            )}
            <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {renderError ? (
        <div className={styles.renderError} role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <span>{renderError}</span>
        </div>
      ) : (
        <div
          ref={containerRef}
          className={styles.canvasScroll}
          style={isFullscreen ? undefined : { maxHeight }}
        >
          {loading && <div className={styles.canvasLoading}>Rendering PDF page…</div>}
          <canvas ref={canvasRef} className={styles.canvas} />
        </div>
      )}
    </div>
  );
}
