import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { Button } from '../common/Button';
import { renderPdfPageToCanvas } from '../../services/dttrPdfService';
import styles from './DttrTemplateEditor.module.css';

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
  maxHeight = 640,
}: PdfCanvasPreviewProps) {
  const [internalPage, setInternalPage] = useState(0);
  const currentPage = pageIndex ?? internalPage;
  const setPage = onPageIndexChange ?? setInternalPage;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setLoading(true);
    setRenderError(null);

    renderPdfPageToCanvas(pdfData, currentPage, canvas, scale)
      .then(() => {
        if (!cancelled) setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoading(false);
          setRenderError(err instanceof Error ? err.message : 'Unable to preview this PDF page.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfData, currentPage, scale]);

  const safeTotal = Math.max(1, pageCount);

  return (
    <div className={styles.previewWrap}>
      {safeTotal > 1 && (
        <div className={styles.pageToolbar}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={currentPage <= 0}
            onClick={() => setPage(Math.max(0, currentPage - 1))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
            <span>Prev Page</span>
          </Button>
          <span className={styles.pageIndicator}>
            Page {currentPage + 1} of {safeTotal}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={currentPage >= safeTotal - 1}
            onClick={() => setPage(Math.min(safeTotal - 1, currentPage + 1))}
          >
            <span>Next Page</span>
            <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      )}

      {renderError ? (
        <div className={styles.renderError} role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <span>{renderError}</span>
        </div>
      ) : (
        <div className={styles.canvasScroll} style={{ maxHeight }}>
          {loading && <div className={styles.canvasLoading}>Rendering PDF page…</div>}
          <canvas ref={canvasRef} className={styles.canvas} />
        </div>
      )}
    </div>
  );
}
