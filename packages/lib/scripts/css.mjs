// 뷰어와 편집기의 스타일을 따로 내보냅니다. 편집기를 열 때만 편집기 스타일을 받으면 됩니다.
import { copyFileSync } from 'node:fs';

copyFileSync('../renderer/src/styles.css', 'dist/atlas-renderer.css');
copyFileSync('../editor/src/editor.css', 'dist/atlas-editor.css');
