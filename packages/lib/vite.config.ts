import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';

// React는 쓰는 쪽의 것을 쓰고, core와 renderer는 뷰어와 편집기가 함께 쓰는 조각으로 묶습니다.
export default defineConfig({
  plugins: [
    react(),
    dts({ tsconfigPath: './tsconfig.lib.json', rollupTypes: true, bundledPackages: ['@atlas/core', '@atlas/renderer', '@atlas/editor'] }),
  ],
  build: {
    outDir: 'dist',
    // 블로그 저장소에 그대로 넣어 두므로, 바뀐 곳을 읽을 수 있게 줄이지 않습니다. 쓰는 쪽 번들러가 줄입니다.
    minify: false,
    lib: { entry: { 'atlas-renderer': 'src/renderer.ts', 'atlas-editor': 'src/editor.ts' }, formats: ['es'] },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime'],
      output: { chunkFileNames: 'atlas-shared.js' },
    },
  },
});
