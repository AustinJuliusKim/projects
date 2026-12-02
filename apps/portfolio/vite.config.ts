import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static SPA. CloudFront serves index.html for unknown routes (403/404 → /index.html),
// so client-side routes like /resume resolve on hard refresh.
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // three is only ever pulled in by the dynamic import() of src/hero-mesh.ts, so it
        // stays out of the entry chunk and gets a predictable name (three-<hash>.js).
        manualChunks(id) {
          if (id.indexOf("/node_modules/three/") !== -1) return "three";
        },
      },
    },
  },
});
