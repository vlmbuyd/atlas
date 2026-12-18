import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages에서는 /atlas/ 아래에, 데스크톱 앱 안에서는 파일 옆에서 엽니다.
export default defineConfig(({ mode }) => ({
  base: process.env.ATLAS_BASE ?? (mode === 'desktop' ? './' : '/atlas/'),
  plugins: [react()],
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
}));
