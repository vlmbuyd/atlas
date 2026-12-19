<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/atlas-mark-dark.svg" />
    <img src="brand/atlas-mark.svg" alt="atlas" width="120" />
  </picture>
</p>

<h1 align="center">atlas</h1>

<p align="center">
  생각을 카드와 연결로 펼치는 개념 지도 캔버스.<br />
  내 컴퓨터의 <code>.canvas</code> 파일로 저장하고, 다 그린 지도는 블로그 노트에 바로 붙입니다.
</p>

<p align="center">
  <a href="https://github.com/vlmbuyd/atlas/releases/latest"><b>데스크톱 앱 받기</b></a>
  &nbsp;&nbsp;
  <a href="https://vlmbuyd.github.io/atlas/">웹에서 써 보기</a>
  &nbsp;&nbsp;
  <a href="https://jsoncanvas.org/">JSON Canvas 형식</a>
</p>

<p align="center">
  <img src="docs/demo.gif" alt="카드를 고르고 고쳐 쓰고 어두운 화면으로 바꾸는 모습" width="860" />
</p>

## 핵심 기능

### 끝없는 캔버스에 카드와 연결

<img src="docs/screens/editor.png" alt="atlas 편집 화면" width="860" />

- 빈 곳을 두 번 누르면 새 카드, 카드 옆 동그라미를 끌어 다른 카드에 놓으면 연결됩니다. 빈 곳에 놓으면 이어지는 새 카드가 생깁니다.
- 카드는 마크다운으로 씁니다. 코드 색, 체크 목록, 표, `==강조==`, `[[위키 링크]]` 를 읽습니다.
- 그룹, 링크 카드, 그림 카드 (붙여넣기와 끌어 놓기), 이름표가 붙는 화살표.
- 격자와 자석 맞춤, 여러 장 고르기, 정렬과 간격 맞추기, 실행 취소, 카드 찾기(`⌘K`), 미니맵.
- 밝은 화면과 어두운 화면. 휴대폰과 태블릿에서는 한 손가락으로 옮기고 두 손가락으로 확대합니다.

### 내 컴퓨터의 파일로 저장

<img src="docs/screens/editor-dark.png" alt="어두운 화면" width="860" />

- 데스크톱 앱은 처음 켜면 `문서/atlas` 폴더를 씁니다. 지도 하나가 `.canvas` 파일 하나이고, 고칠 때마다 바로 저장됩니다.
- `⌘O` 로 어디에 있는 파일이든 열고, `⇧⌘S` 로 다른 이름으로 저장합니다. Finder에서 `.canvas` 파일을 두 번 눌러도 atlas로 열립니다.
- 최근 파일 목록, Finder에서 보기, 창 크기 기억.
- Claude나 Obsidian 같은 다른 프로그램이 파일을 고치면, atlas 창으로 돌아올 때 새 내용을 불러옵니다.
- 형식이 Obsidian Canvas와 같아서 Obsidian 보관함 폴더를 그대로 열어도 됩니다. 그림은 지도 옆 `attachments/` 폴더에 저장합니다.

### 블로그 노트에 붙이기

오른쪽 위 보내기 버튼(`⇧⌘B`)을 누르고 붙일 노트(JavaScript 기본기 같은 시리즈)와 자리(맨 앞, 맨 뒤, 어떤 지도 다음)를 고르면, 지도 파일과 그 노트의 지도 목록을 한 커밋으로 [블로그](https://vlmbuyd.github.io)에 올립니다. 붙인 뒤의 순서를 미리 보여 주고, 블로그가 다시 배포되면 노트의 그 자리에 지도가 나타납니다.

말로 맡길 수도 있습니다. Claude Code에서 이 저장소를 열고 이렇게 말하면 [`atlas-blog` 스킬](skills/atlas-blog/SKILL.md)이 같은 일을 합니다.

> 문서/atlas 의 클로저.canvas 를 블로그 자바스크립트 노트의 실행 컨텍스트 다음에 추가해 줘

스킬은 아래 명령줄 도구를 씁니다. 직접 써도 됩니다.

```sh
pnpm blog series                                   # 노트와 거기 걸린 지도 보기
pnpm blog add ~/Documents/atlas/클로저.canvas \
  --series javascript --id closure --title 클로저 \
  --note "함수가 만들어질 때의 환경을 기억하는 과정을 그렸습니다." \
  --after execution-context --push                 # 노트에 붙이고 올리기
pnpm blog remove closure --series javascript --push
```

어느 쪽이든 커밋 작성자는 vlmbuyd 하나입니다. 블로그는 지금 글 카드와 그룹만 읽어서, 링크나 그림 카드가 있으면 올리기 전에 알려 줍니다.

### 자동 업데이트

새 버전이 나오면 앱을 켤 때 화면 아래에 알려 줍니다. 업데이트를 누르면 받아서 설치하고 다시 시작합니다. 메뉴의 "업데이트 확인…" 으로 직접 찾아볼 수도 있습니다.

## 설치

[Releases](https://github.com/vlmbuyd/atlas/releases/latest)에서 받습니다.

| 기기 | 파일 |
| --- | --- |
| macOS (Apple 실리콘, 인텔) | `atlas_<버전>_universal.dmg` |
| Windows | `atlas_<버전>_x64-setup.exe` |

Apple 개발자 서명을 하지 않은 앱이라 macOS에서 처음 열 때 한 번 허락해야 합니다. `.dmg` 를 열어 atlas를 응용 프로그램 폴더로 옮긴 뒤 한 번 열고, **시스템 설정 > 개인정보 보호 및 보안** 맨 아래의 **그래도 열기** 를 누릅니다. 터미널이 편하면 이렇게 해도 됩니다.

```sh
xattr -dr com.apple.quarantine /Applications/atlas.app
```

한 번 설치하면 그다음부터는 앱 안에서 업데이트됩니다.

## 저장하는 곳

| 어디서 | 어디에 |
| --- | --- |
| 데스크톱 앱 | `문서/atlas` 또는 고른 폴더의 `.canvas` 파일 |
| 웹, Chrome과 Edge | 고른 폴더의 `.canvas` 파일 |
| 웹, 그 밖의 브라우저 | 그 브라우저 안 (IndexedDB). 파일로 내려받아 옮깁니다 |

블로그 토큰(vlmbuyd.github.io 저장소의 Contents 권한을 Read and write로 준 fine-grained 토큰)은 설정에서 한 번 넣으면 그 기기에만 저장됩니다.

## 개발

pnpm 모노레포입니다.

| 폴더 | 하는 일 |
| --- | --- |
| `packages/core` | JSON Canvas 읽기와 쓰기, 연결선 경로, 맞춤, 마크다운, 블로그 노트 규칙 |
| `packages/renderer` | 읽기 전용 뷰어 `CanvasView`. 블로그가 가져다 씁니다 |
| `packages/editor` | 편집기 `Editor` |
| `packages/lib` | 블로그에 넣는 뷰어와 편집기 빌드 |
| `apps/web` | 웹 앱. 데스크톱 앱도 이 화면을 씁니다 |
| `apps/desktop` | Tauri 데스크톱 앱 (메뉴, 파일 열기, 자동 업데이트) |
| `skills/atlas-blog` | 지도를 블로그에 붙이는 Claude 스킬 |
| `brand` | 로고와 앱 아이콘을 만드는 코드 (`pnpm brand`) |

```sh
pnpm install
pnpm dev            # http://localhost:5173/atlas/
pnpm test
pnpm typecheck
pnpm desktop:dev    # 데스크톱 앱. Rust와 Tauri 준비물이 필요합니다
```

`main` 에 올리면 웹 앱은 GitHub Pages에 배포되고, 데스크톱 앱은 macOS와 Windows에서 빌드되는지 확인합니다.

### 새 버전 내기

처음 한 번만 서명 키를 만듭니다. 내 컴퓨터에서 `gh auth login` 이 되어 있으면 아래 한 줄로 키를 만들고, GitHub secret에 넣고, 공개 키를 앱에 적고, 첫 릴리스까지 올립니다.

```sh
pnpm release:setup
```

키는 `~/.tauri/atlas.key` 와 비밀번호 파일에 남습니다. 잃어버리면 이미 설치한 앱이 업데이트를 받지 못하니 따로 보관해 둡니다. 그다음부터는 버전만 올리면 됩니다.

```sh
pnpm release 0.2.1
```

태그가 올라가면 Actions가 설치 파일과 업데이트 파일(`latest.json`)을 Releases에 올리고, 설치된 앱이 다음에 켤 때 알아챕니다.

### 블로그에서 쓰기

```sh
pnpm build:lib   # packages/lib/dist
```

뷰어(`atlas-renderer.js`)와 편집기(`atlas-editor.js`)가 나오고, 둘이 함께 쓰는 부분은 `atlas-shared.js` 에 한 번만 들어갑니다. React는 쓰는 쪽 것을 씁니다. 블로그는 이 파일들을 `src/app/maps/atlas/` 에 넣어 두고, 편집기는 주인이 편집을 누를 때만 불러옵니다.

```tsx
import { CanvasView, type CanvasViewHandle } from './atlas/atlas-renderer';
import './atlas/atlas-renderer.css';

const view = useRef<CanvasViewHandle>(null);
<CanvasView ref={view} canvas={text} fitText wheelZoom controls={false} style={{ height: 600 }} />;
view.current?.frame({ x: 0, y: 0, width: 800, height: 600 });
```

`fitText` 를 켜면 카드 크기에 맞춰 글자를 줄이고, 그룹으로 그린 도해를 품은 카드는 글을 도해 위에 둡니다. `ref` 로 카메라를 옮기고(`fit`, `frame`, `focusNode`, `zoomBy`, `setCamera`), `focus` 로 또렷하게 보여 줄 카드를 밖에서 정합니다.

### 지도 파일 검사

```sh
pnpm check:canvas 지도.canvas          # JSON Canvas로 읽히는지
pnpm check:canvas 지도.canvas --blog   # 블로그가 읽을 수 있는지
```
