import "./pdf-compat.js";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractPdfPages } from "./pdf.js";
import workerSrc from "./pdf-worker.js?worker&url";

GlobalWorkerOptions.workerSrc = workerSrc;

const pdfAssetDirectory = (urls) => new URL(".", new URL(Object.values(urls)[0], document.baseURI)).href;
const cMapUrl = pdfAssetDirectory(import.meta.glob("/node_modules/pdfjs-dist/cmaps/*.bcmap", { eager: true, import: "default", query: "?url&no-inline" }));
const standardFontDataUrl = pdfAssetDirectory(import.meta.glob("/node_modules/pdfjs-dist/standard_fonts/*.{ttf,pfb}", { eager: true, import: "default", query: "?url&no-inline" }));
const iccUrl = pdfAssetDirectory(import.meta.glob("/node_modules/pdfjs-dist/iccs/*.icc", { eager: true, import: "default", query: "?url&no-inline" }));
const wasmUrl = pdfAssetDirectory(import.meta.glob("/node_modules/pdfjs-dist/wasm/{jbig2*,openjpeg*,qcms_bg.wasm}", { eager: true, import: "default", query: "?url&no-inline" }));
const maxCanvasSide = 2400;

async function readPageImage(page, onProgress) {
  const { readPhoto } = await import("./ocr.js");
  const { width, height } = page.getViewport({ scale: 1 });
  const scale = Math.min(2.5, maxCanvasSide / Math.max(width, height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport }).promise;
    return await readPhoto(canvas, onProgress);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function readPdf(file, onProgress) {
  const task = getDocument({
    data: await file.arrayBuffer(),
    cMapUrl,
    standardFontDataUrl,
    iccUrl,
    wasmUrl,
    maxImageSize: 32_000_000,
    disableWorkerRendering: true,
  });
  try {
    return await extractPdfPages(await task.promise, readPageImage, onProgress);
  } finally {
    await task.destroy();
  }
}
