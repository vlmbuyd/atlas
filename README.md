# atlas

생각을 카드와 연결로 펼치는 개념 지도 캔버스입니다. 웹에서도, 내 컴퓨터의 데스크톱 앱으로도 씁니다.

- 웹 앱: https://vlmbuyd.github.io/atlas/
- 파일 형식: [JSON Canvas](https://jsoncanvas.org/) (`.canvas`). Obsidian Canvas와 그대로 주고받습니다.

## 할 수 있는 것

- 끝없는 캔버스, 휠과 핀치로 확대, 미니맵
- 마크다운 카드 (코드 색, 체크 목록, 표, `==강조==`, `[[위키 링크]]`)
- 그룹, 링크 카드, 그림 카드 (붙여넣기와 끌어 놓기)
- 이름표가 붙는 화살표 연결. 카드 옆 동그라미를 끌어 빈 곳에 놓으면 새 카드가 이어집니다
- 격자와 자석 맞춤, 여러 장 고르기, 정렬과 간격 맞추기
- 실행 취소, 복사와 붙여넣기, 단축키 (`?` 로 목록 보기)
- 카드 찾기 (`⌘K`), 밝은 화면과 어두운 화면
- 휴대폰과 태블릿 터치 (한 손가락 이동, 두 손가락 확대, 길게 눌러 여러 장 고르기)
- 블로그로 보내기 (vlmbuyd.github.io의 `content/maps` 에 커밋)

## 저장하는 곳

| 어디서 | 어디에 |
| --- | --- |
| 웹 (기본) | 이 브라우저 안 (IndexedDB) |
| 웹, Chrome과 Edge | 고른 폴더의 `.canvas` 파일. Obsidian 보관함 폴더를 열어도 됩니다 |
| 데스크톱 앱 | 고른 폴더의 `.canvas` 파일 |

그림은 지도 옆 `attachments/` 폴더에 저장하고 지도에는 파일 카드로 넣습니다.

## 구조

pnpm 모노레포입니다.

| 패키지 | 하는 일 |
| --- | --- |
| `packages/core` | JSON Canvas 읽기와 쓰기, 연결선 경로, 맞춤, 마크다운 |
| `packages/renderer` | 읽기 전용 뷰어 `CanvasView`. 블로그가 가져다 씁니다 |
| `packages/editor` | 편집기 `Editor` |
| `apps/web` | 웹 앱. GitHub Pages에 올라갑니다 |
| `apps/desktop` | 웹 앱을 감싼 Tauri 데스크톱 앱 |

## 개발

```sh
pnpm install
pnpm dev          # http://localhost:5173/atlas/
pnpm test
pnpm typecheck
pnpm build        # apps/web/dist
```

`main` 에 올리면 GitHub Actions가 웹 앱을 Pages에 배포합니다.

### 데스크톱 앱

Rust와 [Tauri 준비물](https://tauri.app/start/prerequisites/)이 있으면 바로 실행합니다.

```sh
pnpm desktop:dev
pnpm desktop:build
```

내 컴퓨터에서 만들기 번거로우면 Actions 탭의 "데스크톱 앱 만들기"를 직접 실행하세요. macOS용 `.dmg` 와 Windows용 설치 파일이 결과물로 나옵니다. 서명하지 않은 앱이라 macOS에서 처음 열 때는 Finder에서 우클릭 후 열기를 누릅니다.

### 블로그에서 쓰기

```sh
pnpm build:lib   # packages/lib/dist
```

뷰어(`atlas-renderer.js`)와 편집기(`atlas-editor.js`)가 나오고, 둘이 함께 쓰는 부분은 `atlas-shared.js` 에 한 번만 들어갑니다. 스타일과 타입도 `atlas-renderer.css`, `atlas-editor.css`, `.d.ts` 로 따로 나옵니다. React는 쓰는 쪽 것을 씁니다. 블로그는 이 파일들을 `src/app/maps/atlas/` 에 그대로 넣어 두고, 편집기는 주인이 편집을 누를 때만 불러옵니다.

```tsx
import { CanvasView, type CanvasViewHandle } from './atlas/atlas-renderer';
import './atlas/atlas-renderer.css';

const view = useRef<CanvasViewHandle>(null);
<CanvasView ref={view} canvas={text} fitText wheelZoom controls={false} style={{ height: 600 }} />;
view.current?.frame({ x: 0, y: 0, width: 800, height: 600 });
```

`fitText` 를 켜면 카드 크기에 맞춰 글자를 줄이고, 그룹으로 그린 도해를 품은 카드는 글을 도해 위에 둡니다. 블로그의 기존 지도처럼 작은 카드가 많을 때 씁니다. `ref` 로 카메라를 옮기고(`fit`, `frame`, `focusNode`, `zoomBy`, `setCamera`), `focus` 로 또렷하게 보여 줄 카드를 밖에서 정할 수 있습니다.

### 지도 파일 검사

```sh
pnpm check:canvas 지도.canvas          # JSON Canvas로 읽히는지
pnpm check:canvas 지도.canvas --blog   # 블로그가 읽을 수 있는지
```

블로그는 지금 글 카드와 그룹만 읽습니다. 링크나 그림 카드가 있는 지도는 블로그로 보내기 전에 알려 줍니다.

## 블로그로 보내기

앱 오른쪽 위의 보내기 버튼을 누르면 지금 지도를 `vlmbuyd/vlmbuyd.github.io` 의 `content/maps/<이름>.canvas` 로 커밋합니다. 설정에 fine-grained 토큰(그 저장소의 Contents 권한 Read and write)을 한 번 넣어 두면 됩니다. 토큰은 그 브라우저에만 저장됩니다.

새 지도는 블로그 시리즈 파일의 `maps` 목록에 id를 넣어야 화면에 나타납니다. Claude에게 맡길 때는 `.claude/skills/publish-map` 스킬을 씁니다.
