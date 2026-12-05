import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  build: {
    rolldownOptions: {
      output: {
        assetFileNames: ({ names }) => names.includes("por.traineddata.gz")
          ? "assets/ocr/por.traineddata.gz"
          : "assets/[name]-[hash][extname]",
      },
    },
  },
});
