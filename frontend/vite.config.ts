import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Desenvolvimento: a API local roda em 127.0.0.1:3000 e é acessada pela mesma origem do Vite.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:3000' } },
  build: { outDir: 'dist', sourcemap: false },
});
