<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/atlas-mark-dark.svg" />
    <img src="brand/atlas-mark.svg" alt="atlas" width="104" />
  </picture>
</p>

<h1 align="center">atlas</h1>

<p align="center">
  쓰고, 잇고, 말로 부탁하면 자라는 컨셉 맵.
</p>

<p align="center">
  <a href="https://github.com/vlmbuyd/atlas/releases/latest"><b>데스크톱 앱 받기</b></a>
  &nbsp;&nbsp;
  <a href="https://vlmbuyd.github.io/atlas/"><b>웹에서 바로 쓰기</b></a>
</p>

<p align="center">
  <img src="docs/demo.gif" alt="가지를 뻗어 새 카드를 쓰고, 카드를 끌어 옮기는 모습" width="860" />
</p>

## 할 수 있는 일

- **바로 쓰기.** 빈 곳을 두 번 누르면 카드 없이 손글씨 느낌으로 써집니다. `Tab` 으로 가지를 뻗고 `Enter` 로 나란한 카드를 이어 씁니다. 카드, 도형, 펜, 그림도 됩니다.
- **캔버스와 개요.** `⌘2` 를 누르면 같은 지도를 들여 쓴 목록으로 보고 고칩니다. `⌘1` 로 돌아옵니다.
- **필요한 가지만.** 카드 옆 단추로 가지를 접고, `F` 로 고른 가지만 또렷하게 봅니다. `⌘F` 로 글을 찾아 바꿉니다.
- **손으로 그린 느낌.** 선과 화살표, 제목 밑줄에만 낙서 느낌을 살짝 얹고, 글은 반듯하게 둡니다.
- **선은 마음대로.** 곡선, 직각, 직선. 굵기, 점선, 화살표, 색을 고르고 끝점을 끌어 다시 잇습니다. 자세한 모양은 `I` 로 여는 속성 패널에 모여 있습니다.
- **한 번에 정리.** 마인드맵, 오른쪽, 아래, 사방 배치로 겹치지 않게 놓습니다. 간격을 고르고, 고른 가지만 정리할 수도 있습니다.
- **섹션으로 묶기.** `S` 를 누르고 끌면 카드를 색과 이름으로 묶습니다. 지도를 아무리 줄여도 섹션 이름은 같은 크기로 읽힙니다.
- **폴더로 관리.** 내 컴퓨터의 폴더가 그대로 보입니다. 지도 하나가 `.canvas` 파일 하나라서 Obsidian에서도 열립니다.

### AI와 함께 만들기

<img src="docs/screens/ai.png" alt="채팅으로 부탁하자 AI가 지도에 카드를 놓는 모습" width="860" />

`⌘J` 를 누르고 "이 부분 더 풀어 줘", "그림 그려 줘"라고 말하면 지도를 직접 고칩니다. 마음에 들지 않으면 한 번에 되돌립니다.
Claude, OpenAI, Gemini, OpenRouter, Ollama 또는 같은 형식의 서버를 내 API 키로 연결합니다. 키는 그 기기에만 저장합니다.

### 내보내기와 공유

<img src="docs/screens/export.png" alt="이미지 배율과 배경을 고르는 내보내기 화면" width="860" />

- **이미지**는 3배까지 선명하게. 투명 배경, 고른 카드만, 클립보드 복사. PDF와 마크다운으로도 나갑니다.
- **링크** 하나에 지도를 담아 보냅니다. 받은 사람은 가입 없이 보고, 자기 지도로 가져갈 수 있습니다.
- **넣기 코드**로 블로그나 노션에 움직이는 지도를 넣습니다. [내 블로그](https://vlmbuyd.github.io) 노트에는 단추 하나로 올립니다.

## 설치

| 기기 | 받을 파일 |
| --- | --- |
| macOS | `atlas_<버전>_universal.dmg` |
| Windows | `atlas_<버전>_x64-setup.exe` |

macOS에서 처음 열 때 막히면 **시스템 설정 > 개인정보 보호 및 보안 > 그래도 열기**를 한 번 누릅니다. 그다음부터는 앱 안에서 업데이트됩니다.

## 개발

```sh
pnpm install
pnpm dev            # http://localhost:5173/atlas/
pnpm test
pnpm desktop:dev    # 데스크톱 앱 (Rust 필요)
```

구조, 블로그 연결, 새 버전 내는 법은 [docs/development.md](docs/development.md)에 있습니다.
