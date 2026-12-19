import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Demo page only (the package itself is consumed as source by the app).
export default defineConfig({
  root: "demo",
  plugins: [react()],
  build: { outDir: "../dist-demo", emptyOutDir: true },
  preview: { port: 4317, strictPort: true },
});
