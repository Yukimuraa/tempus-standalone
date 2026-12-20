import { describe, expect, it, vi } from 'vitest';
import {
  cancelCanvasRender,
  computeProportionalPageDimensions,
  isPdfRenderCancelledError,
} from '../services/dttrPdfService';

describe('PDF.js canvas rendering serialization', () => {
  it('distinguishes cancellation errors from real rendering errors', () => {
    const cancelled = new Error('Rendering cancelled, page 1');
    cancelled.name = 'RenderingCancelledException';
    expect(isPdfRenderCancelledError(cancelled)).toBe(true);

    const aborted = new Error('The operation was aborted.');
    aborted.name = 'AbortError';
    expect(isPdfRenderCancelledError(aborted)).toBe(true);

    const realErr = new Error('Corrupt PDF stream');
    expect(isPdfRenderCancelledError(realErr)).toBe(false);
    expect(isPdfRenderCancelledError(null)).toBe(false);
  });

  it('safely cancels null and idle canvases', () => {
    expect(() => cancelCanvasRender(null)).not.toThrow();
    const canvas = document.createElement('canvas');
    expect(() => cancelCanvasRender(canvas)).not.toThrow();
  });

  it('cancels previous RenderTask and waits for settlement before starting next render on the same canvas', async () => {
    const events: string[] = [];
    let activeRenderCount = 0;
    let maxConcurrentRenders = 0;
    let callIndex = 0;
    let notifyFirstRenderStarted!: () => void;
    const firstRenderStarted = new Promise<void>((res) => {
      notifyFirstRenderStarted = res;
    });

    vi.resetModules();
    vi.doMock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
      default: 'mock-worker.mjs',
    }));
    vi.doMock('pdfjs-dist', () => ({
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: () => {
        const myCall = ++callIndex;
        const destroy = vi.fn(async () => {
          events.push(`destroy-${myCall}`);
        });
        return {
          destroy,
          promise: Promise.resolve({
            numPages: 3,
            getPage: async () => ({
              getViewport: () => ({ width: 200, height: 300 }),
              render: () => {
                activeRenderCount += 1;
                maxConcurrentRenders = Math.max(maxConcurrentRenders, activeRenderCount);
                events.push(`render-start-${myCall}`);
                if (myCall === 1) {
                  notifyFirstRenderStarted();
                }

                let rejectPromise!: (reason?: unknown) => void;
                let resolvePromise!: () => void;
                const promise = new Promise<void>((res, rej) => {
                  resolvePromise = res;
                  rejectPromise = rej;
                });

                if (myCall === 2) {
                  queueMicrotask(() => {
                    activeRenderCount -= 1;
                    events.push(`render-end-${myCall}`);
                    resolvePromise();
                  });
                }

                return {
                  promise,
                  cancel: () => {
                    events.push(`cancel-${myCall}`);
                    activeRenderCount = Math.max(0, activeRenderCount - 1);
                    const err = new Error('Rendering cancelled');
                    err.name = 'RenderingCancelledException';
                    rejectPromise(err);
                  },
                };
              },
            }),
          }),
        };
      },
    }));

    const fresh = await import('../services/dttrPdfService');
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);

    const dummyPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]).buffer;

    const p1 = fresh.renderPdfPageToCanvas(dummyPdf, 0, canvas, 1.0);
    await firstRenderStarted;

    // Now p1 is guaranteed to be mid-render on `canvas`
    const p2 = fresh.renderPdfPageToCanvas(dummyPdf, 1, canvas, 1.0);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toBeNull();
    expect(r2).toEqual({ width: 200, height: 300, pageCount: 3 });
    expect(maxConcurrentRenders).toBe(1);
    expect(events.indexOf('cancel-1')).toBeGreaterThan(-1);
    expect(events.indexOf('cancel-1')).toBeLessThan(events.indexOf('render-start-2'));
    expect(events).toContain('render-end-2');

    vi.doUnmock('pdfjs-dist');
    vi.doUnmock('pdfjs-dist/build/pdf.worker.min.mjs?url');
  });

  it('preserves exact aspect ratio across A4 portrait, US Letter portrait, landscape, and DPR scaling', () => {
    const cases = [
      { name: 'A4 portrait on desktop', w: 595, h: 842, maxW: 800, maxH: 560, dpr: 2 },
      { name: 'US Letter portrait on desktop', w: 612, h: 792, maxW: 800, maxH: 560, dpr: 1 },
      { name: 'Landscape on desktop', w: 792, h: 612, maxW: 800, maxH: 560, dpr: 2 },
      { name: 'A4 portrait on mobile portrait', w: 595, h: 842, maxW: 320, maxH: 480, dpr: 2 },
      { name: 'Landscape on mobile portrait', w: 792, h: 612, maxW: 320, maxH: 480, dpr: 2 },
    ];

    for (const c of cases) {
      const dims = computeProportionalPageDimensions(c.w, c.h, 1.35, {
        maxWidth: c.maxW,
        maxHeight: c.maxH,
        devicePixelRatio: c.dpr,
      });

      expect(dims.displayWidth).toBeLessThanOrEqual(c.maxW + 1);
      expect(dims.displayHeight).toBeLessThanOrEqual(c.maxH + 1);

      const originalRatio = c.w / c.h;
      const renderedRatio = dims.displayWidth / dims.displayHeight;
      expect(Math.abs(renderedRatio - originalRatio)).toBeLessThan(0.01);

      const backingRatio = dims.backingWidth / dims.backingHeight;
      expect(Math.abs(backingRatio - originalRatio)).toBeLessThan(0.01);
      expect(dims.backingWidth).toBe(Math.ceil(dims.displayWidth * c.dpr));
      expect(dims.backingHeight).toBe(Math.ceil(dims.displayHeight * c.dpr));
    }
  });
});
