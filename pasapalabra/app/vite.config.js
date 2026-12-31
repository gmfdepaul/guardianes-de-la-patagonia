import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// El build genera un único archivo autocontenido (dist/index.html) y lo copia a
// ../index.html, listo para servir en localhost o en cualquier hosting HTTPS.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  server: { port: 5173 },
  preview: { port: 4173 },
});
