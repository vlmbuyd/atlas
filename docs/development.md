# 개발 문서

## 구조

| 폴더 | 하는 일 |
| --- | --- |
| `packages/core` | JSON Canvas 읽기와 쓰기, 연결선 경로, 자동 배치, 공유 링크, AI 도구, 블로그 규칙 |
| `packages/renderer` | 읽기 전용 뷰어 `CanvasView` |
| `packages/editor` | 편집기 `Editor` |
| `packages/lib` | 블로그에 넣는 뷰어와 편집기 빌드 |
| `apps/web` | 웹 앱. 데스크톱 앱도 이 화면을 씁니다 |
| `apps/web/src/ai` | 회사별 AI 연결과 채팅 |
| `apps/desktop` | Tauri 데스크톱 앱 |
| `skills/atlas-blog` | 지도를 블로그에 붙이는 Claude 스킬 |
| `brand` | 로고와 앱 아이콘 (`pnpm brand`) |

`main` 에 올리면 웹 앱은 GitHub Pages에 배포되고, 데스크톱 앱은 macOS와 Windows에서 빌드되는지 확인합니다.

## 저장하는 곳

| 어디서 | 어디에 |
| --- | --- |
| 데스크톱 앱 | `문서/atlas` 또는 고른 폴더의 `.canvas` 파일 |
| 웹, Chrome과 Edge | 고른 폴더의 `.canvas` 파일 |
| 웹, 그 밖의 브라우저 | 그 브라우저 안 (IndexedDB) |

그림은 지도 폴더의 `attachments/` 에 둡니다. AI 키와 블로그 토큰은 그 기기의 localStorage에만 있습니다.

## AI

지도를 고치는 도구는 `packages/core/src/agent.ts` 에 한 번만 정의하고 모든 회사가 함께 씁니다. Claude는 `ai/claude.ts`, 나머지는 chat/completions 형식인 `ai/openai.ts` 로 연결합니다. 새 회사는 `ai/config.ts` 의 목록에 주소를 더하면 됩니다.

## 블로그에 붙이기

```sh
pnpm blog series                                   # 노트와 거기 걸린 지도 보기
pnpm blog add ~/Documents/atlas/클로저.canvas \
  --series javascript --id closure --title 클로저 \
  --note "함수가 만들어질 때의 환경을 기억하는 과정을 그렸습니다." \
  --after execution-context --push
pnpm blog remove closure --series javascript --push
```

앱의 "블로그로 보내기"도 같은 일을 합니다. vlmbuyd.github.io 저장소의 Contents 권한을 Read and write로 준 fine-grained 토큰을 설정에 넣어야 합니다. 커밋 작성자는 vlmbuyd 하나입니다. 블로그는 글 카드와 그룹만 읽습니다.

### 뷰어를 블로그에 넣기

```sh
pnpm build:lib   # packages/lib/dist
```

```tsx
import { CanvasView, type CanvasViewHandle } from './atlas/atlas-renderer';
import './atlas/atlas-renderer.css';

const view = useRef<CanvasViewHandle>(null);
<CanvasView ref={view} canvas={text} fitText wheelZoom controls={false} style={{ height: 600 }} />;
```

`atlas-renderer.js`, `atlas-editor.js`, 둘이 함께 쓰는 `atlas-shared.js` 가 나옵니다. React는 쓰는 쪽 것을 씁니다.

## 새 버전 내기

처음 한 번만 서명 키를 만듭니다. `gh auth login` 이 되어 있어야 합니다.

```sh
pnpm release:setup
```

키는 `~/.tauri/atlas.key` 와 비밀번호 파일에 남습니다. 잃어버리면 이미 설치한 앱이 업데이트를 받지 못하니 따로 보관해 둡니다. 그다음부터는 버전만 올리면 Actions가 설치 파일과 `latest.json` 을 Releases에 올립니다.

```sh
pnpm release <버전>
```

## 지도 파일 검사

```sh
pnpm check:canvas 지도.canvas          # JSON Canvas로 읽히는지
pnpm check:canvas 지도.canvas --blog   # 블로그가 읽을 수 있는지
```
