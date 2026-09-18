import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.GRID26_API_URL || 'http://localhost:3002',
        changeOrigin: true
      }
    }
  }
});
