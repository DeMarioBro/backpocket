// Back Pocket — reading an Ultimate Guitar PDF on the device (1.0.65).
// The PDF's pages are pictures (no text inside), so each one is drawn to a canvas with PDF.js
// and read with Tesseract (OCR). A PDF with real text in it skips OCR and uses its text (1.0.67). Both engines live in vendor/ and load only when this runs; the
// service worker keeps them after the first time, so it works offline from then on.
// chartocr.js turns what was read into a song.
import { chartFromOcr, titleFromFile, keyFromFile, textFromPdfItems } from './chartocr.js';

const V = new URL('../vendor/', import.meta.url).href;
const SCALE = 4; // ~288 dpi: what the chart pipeline is tuned for, and well inside iPhone canvas limits

// onStep({ stage: 'engines' | 'page', page, pages, progress }) for the progress screen.
export async function readPdf(file, onStep = () => {}) {
  onStep({ stage: 'engines' });
  const pdfjs = await import(V + 'pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = V + 'pdfjs/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const title = titleFromFile(file.name), key = keyFromFile(file.name);
  try {
    // A PDF with real text in it (a chart site or app made it): use the text itself. Exact, and
    // no OCR engine to load. Ultimate Guitar's PDFs are pictures, so they go on to OCR.
    const textPages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      textPages.push(tc.items.filter(it => typeof it.str === 'string').map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width })));
    }
    if (textPages.flat().reduce((n, it) => n + it.str.replace(/\s/g, '').length, 0) > 60) {
      return { mode: 'text', text: textFromPdfItems(textPages), title, key, pages: doc.numPages };
    }
    return { mode: 'ocr', ...(await ocr(doc, pdfjs, onStep)), title, keyHint: key, pages: doc.numPages };
  } finally {
    await doc.destroy();
  }
}

async function ocr(doc, pdfjs, onStep) {
  const { createWorker } = (await import(V + 'tesseract/tesseract.esm.min.js')).default;
  let pageNo = 0;
  const pageCount = doc.numPages;
  const worker = await createWorker('eng', 1, {
    workerPath: V + 'tesseract/worker.min.js', corePath: V + 'tesseract/', langPath: V + 'tesseract/',
    gzip: true, workerBlobURL: false,
    logger: m => { if (m.status === 'recognizing text' && pageNo) onStep({ stage: 'page', page: pageNo, pages: pageCount, progress: m.progress }); }
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '4' }); // single column of text, like the chart pipeline
    const pages = [];
    let diagramImage = '', diagramCanvas = null;
    for (let i = 1; i <= pageCount; i++) {
      pageNo = i;
      onStep({ stage: 'page', page: i, pages: pageCount, progress: 0 });
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      const lines = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({
        words: l.words.map(w => ({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }))
      }));
      pages.push({ width: canvas.width, height: canvas.height, lines });
      if (i === 1) diagramCanvas = canvas; else { canvas.width = canvas.height = 0; } // free the memory
      page.cleanup();
    }
    const chart = chartFromOcr(pages, { title: '' });
    if (chart.diagram && diagramCanvas) diagramImage = crop(diagramCanvas, chart.diagram);
    if (diagramCanvas) { diagramCanvas.width = diagramCanvas.height = 0; }
    return { ...chart, diagramImage };
  } finally {
    await worker.terminate();
  }
}

// The chord diagram row from page 1, as a picture for the review screen.
function crop(canvas, { x0 = 0, x1 = canvas.width, y0, y1 }) {
  const top = Math.max(0, Math.floor(y0)), h = Math.min(canvas.height, Math.ceil(y1)) - top;
  const left = Math.max(0, Math.floor(x0)), cw = Math.min(canvas.width, Math.ceil(x1)) - left;
  if (h <= 0 || cw <= 0) return '';
  const w = Math.min(1200, cw), out = document.createElement('canvas');
  out.width = w; out.height = Math.round(h * w / cw);
  out.getContext('2d').drawImage(canvas, left, top, cw, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.85);
}
