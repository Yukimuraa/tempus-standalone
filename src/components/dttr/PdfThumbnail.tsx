import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import {
  cancelCanvasRender,
  isPdfRenderCancelledError,
  renderPdfPageToCanvas,
} from '../../services/dttrPdfService';
import styles from './PrintDttrModal.module.css';

interface PdfThumbnailProps {
  pdfData: ArrayBuffer;
  alt: string;
}

/**
 * Renders a crisp, aspect-ratio-preserving thumbnail of page 1 of a PDF
 * onto its own dedicated canvas with full RenderTask cancellation cleanup.
 */
export function PdfThumbnail({ pdfData, alt }: PdfThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    setRendered(false);

    renderPdfPageToCanvas(pdfData, 0, canvas, 0.7, controller.signal, {
      maxWidth: 320,
      maxHeight: 200,
      devicePixelRatio: 2,
    })
      .then((res) => {
        if (!controller.signal.aborted && res !== null) {
          setRendered(true);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && !isPdfRenderCancelledError(err)) {
          setRendered(false);
        }
      });

    return () => {
      controller.abort();
      cancelCanvasRender(canvas);
    };
  }, [pdfData]);

  return (
    <div className={styles.thumbFrame} aria-label={alt}>
      <canvas
        ref={canvasRef}
        className={styles.thumbCanvas}
        style={{ opacity: rendered ? 1 : 0 }}
      />
      {!rendered && (
        <div className={styles.thumbFallback} aria-hidden="true">
          <FileText size={24} />
        </div>
      )}
    </div>
  );
}
