/**
 * Text from images and PDFs, in the browser.
 * - Images: Tesseract (tesseract.js, Apache-2.0) with the chi_sim / chi_tra
 *   models, or the server's Claude OCR when AI is configured.
 * - PDFs: the text layer via PDF.js (pdfjs-dist, Apache-2.0); scanned pages
 *   are rendered to an image and recognised like a photo.
 * Both libraries are loaded only when first used.
 */
import tesseractWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export type OcrScript = 'simplified' | 'traditional';
export type Progress = (fraction: number, stage: 'loading' | 'recognizing') => void;

const MAX_DIM = 2000;

/** Loads an image file and scales it down so its longer side is at most MAX_DIM. */
export async function loadImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** JPEG data URL for sending to the server (kept well under the 8 MB request limit). */
export function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/jpeg', 0.88);
}

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
const workers = new Map<OcrScript, Promise<TesseractWorker>>();
let progressSink: Progress | null = null;

function getWorker(script: OcrScript): Promise<TesseractWorker> {
  let w = workers.get(script);
  if (!w) {
    w = import('tesseract.js').then(({ createWorker }) =>
      createWorker(script === 'traditional' ? 'chi_tra' : 'chi_sim', 1, {
        workerPath: tesseractWorkerUrl,
        ...(import.meta.env.VITE_TESSERACT_LANG_PATH ? { langPath: import.meta.env.VITE_TESSERACT_LANG_PATH } : {}),
        ...(import.meta.env.VITE_TESSERACT_CORE_PATH ? { corePath: import.meta.env.VITE_TESSERACT_CORE_PATH } : {}),
        logger: (m: { status: string; progress: number }) => {
          if (!progressSink) return;
          progressSink(m.progress ?? 0, m.status === 'recognizing text' ? 'recognizing' : 'loading');
        },
      }),
    );
    w.catch(() => workers.delete(script));
    workers.set(script, w);
  }
  return w;
}

/** Recognises Chinese text in an image with Tesseract, in the browser. */
export async function browserOcr(image: HTMLCanvasElement, script: OcrScript, onProgress?: Progress): Promise<string> {
  progressSink = onProgress ?? null;
  try {
    const worker = await getWorker(script);
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    progressSink = null;
  }
}

// ---------------------------------------------------------------- PDF

type PdfDoc = Awaited<ReturnType<typeof import('pdfjs-dist')['getDocument']>['promise']>;

/** Opens a PDF; call close() when done to free the worker. */
export async function openPdf(file: Blob): Promise<{ doc: PdfDoc; close: () => Promise<void> }> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  return { doc: await task.promise, close: () => task.destroy() };
}

/** The text layer of one page, with line breaks where the PDF has them. */
export async function pdfPageText(doc: PdfDoc, pageNo: number): Promise<string> {
  const page = await doc.getPage(pageNo);
  const content = await page.getTextContent();
  // Group items into lines by baseline, then mark a paragraph where the gap is clearly wider than usual
  const lines: { y: number; text: string }[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str) continue;
    const y = item.transform[5] as number;
    const h = Math.abs(item.height) || 12;
    const last = lines.at(-1);
    if (last && Math.abs(last.y - y) < h * 0.5) last.text += item.str;
    else lines.push({ y, text: item.str });
  }
  const gaps = lines.slice(1).map((l, i) => Math.abs(lines[i]!.y - l.y)).sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length / 4)] ?? 0; // the common line gap; most gaps are within paragraphs
  let out = '';
  lines.forEach((l, i) => {
    if (i > 0) out += Math.abs(lines[i - 1]!.y - l.y) > usual * 1.4 ? '\n\n' : '\n';
    out += l.text;
  });
  page.cleanup();
  return out;
}

/** Renders a page to a canvas, for recognising scanned pages. */
export async function renderPdfPage(doc: PdfDoc, pageNo: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, MAX_DIM / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return canvas;
}
