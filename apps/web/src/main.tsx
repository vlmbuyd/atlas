import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
// 블로그와 같은 글꼴. 쓰는 글자가 든 조각만 내려받습니다.
import '@fontsource/nanum-pen-script/400.css';
import '@fontsource/gaegu/400.css';
import '@fontsource/gaegu/700.css';
import '@fontsource/gowun-batang/400.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import '@atlas/renderer/styles.css';
import '@atlas/editor/styles.css';
import './app.css';
import { Root } from './Root';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
