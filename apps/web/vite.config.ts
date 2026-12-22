import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages에서는 /atlas/ 아래에, 데스크톱 앱 안에서는 파일 옆에서 엽니다.
export default defineConfig(({ mode }) => ({
  base: process.env.ATLAS_BASE ?? (mode === 'desktop' ? './' : '/atlas/'),
  plugins: [
    react(),
    {
      // 모든 브라우저가 woff2를 읽어서, 같은 글꼴의 옛 형식(5.6MB)은 넣지 않습니다.
      name: 'woff2-only',
      enforce: 'pre',
      transform: (code, id) => (id.includes('@fontsource') && id.endsWith('.css') ? { code: code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, ''), map: null } : undefined),
    },
  ],
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
}));
