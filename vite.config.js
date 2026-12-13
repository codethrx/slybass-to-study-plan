import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true }, // output goes to client/dist
  server: {
    port: 5173,
    // The React app calls /api/... and Vite forwards it to the Express server
    proxy: { '/api': 'http://localhost:3001' }
  }
});
