import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  build: {
    rolldownOptions: {
      output: {
        assetFileNames: ({ names, originalFileNames }) => {
          if (names.includes("por.traineddata.gz")) return "assets/ocr/por.traineddata.gz";
          const pdfAsset = originalFileNames.map((name) => name.match(/pdfjs-dist\/(cmaps|standard_fonts|iccs|wasm)\//)).find(Boolean);
          if (pdfAsset) return `assets/pdf/${pdfAsset[1]}/[name][extname]`;
          return "assets/[name]-[hash][extname]";
        },
      },
    },
  },
});
