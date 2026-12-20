import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PdfCanvasPreview } from '../components/dttr/PdfCanvasPreview';

describe('PdfCanvasPreview zoom, fit, and fullscreen controls', () => {
  it('supports zoom presets, Fit Width, Fit Page, and fullscreen toggle while preserving page and zoom state', () => {
    const dummyPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]).buffer;
    render(<PdfCanvasPreview pdfData={dummyPdf} pageCount={3} />);

    // Page navigation
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    // Zoom preset dropdown
    const zoomSelect = screen.getByLabelText('Zoom level');
    expect(zoomSelect).toHaveValue('fit-width');
    fireEvent.change(zoomSelect, { target: { value: '125' } });
    expect(zoomSelect).toHaveValue('125');

    // Zoom In / Zoom Out buttons
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoomSelect).toHaveValue('150');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(zoomSelect).toHaveValue('125');

    // Fullscreen preserves current page (2 of 3) and zoom (125%)
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen preview' }));
    expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(screen.getByLabelText('Zoom level')).toHaveValue('125');

    // Fit Page & exit fullscreen via Escape
    fireEvent.click(screen.getByRole('button', { name: 'Fit Page' }));
    expect(screen.getByLabelText('Zoom level')).toHaveValue('fit-page');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Fullscreen preview' })).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });
});
