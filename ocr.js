import { createWorker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import languageData from "@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz?url";

let workerPromise;
let onProgress;

export async function readPhoto(file, progress) {
  onProgress = progress;
  let worker;
  try {
    workerPromise ??= new Promise((resolve, reject) => {
      createWorker("por", 1, {
        workerPath,
        corePath,
        langPath: new URL(".", new URL(languageData, document.baseURI)).href,
        workerBlobURL: false,
        errorHandler: reject,
        logger: ({ status, progress: fraction }) => {
          if (status === "recognizing text") onProgress?.(fraction);
        },
      }).then(resolve, reject);
    });
    worker = await workerPromise;
    const { data } = await worker.recognize(file);
    return { text: data.text.trim(), confidence: data.confidence };
  } catch (error) {
    workerPromise = undefined;
    await worker?.terminate();
    throw error;
  } finally {
    onProgress = undefined;
  }
}
