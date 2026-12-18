import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';

// 블로그처럼 다른 프로젝트에 넣을 때 쓰는 빌드. React는 쓰는 쪽의 것을 쓰고, core는 함께 묶습니다.
export default defineConfig({
  plugins: [react(), dts({ tsconfigPath: './tsconfig.lib.json', rollupTypes: true, bundledPackages: ['@atlas/core'] })],
  build: {
    outDir: 'dist',
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'atlas-renderer' },
    rollupOptions: { external: ['react', 'react-dom', 'react/jsx-runtime'] },
  },
});
