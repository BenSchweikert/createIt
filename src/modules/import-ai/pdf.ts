import type { Upload } from './ai';

/** Pages rendered per PDF: drawings rarely need more, and local models have small contexts. */
const MAX_PAGES = 4;
const MAX_EDGE = 1568;

/**
 * Renders the first pages of a PDF to PNG images (for providers that take images but
 * not PDFs, such as most local OpenAI-compatible servers). pdf.js is loaded on first use.
 */
export async function pdfToImages(upload: Upload): Promise<Upload[]> {
  const [pdfjs, { default: workerUrl }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const bytes = Uint8Array.from(atob(upload.data), (c) => c.charCodeAt(0));
  const task = pdfjs.getDocument({ data: bytes });
  const pdf = await task.promise;
  const images: Upload[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX_EDGE / Math.max(base.width, base.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      images.push({ name: `${upload.name} (${n})`, mediaType: 'image/png', data: canvas.toDataURL('image/png').split(',')[1]! });
    }
  } finally {
    await task.destroy();
  }
  return images;
}
