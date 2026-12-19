---
name: atlas-blog
description: atlas로 만든 개념 지도(.canvas 파일)를 블로그 vlmbuyd.github.io의 원하는 노트(시리즈)에 붙이거나, 이미 붙인 지도를 바꾸거나 뺄 때 씁니다. "이 지도를 블로그 자바스크립트 노트에 추가해 줘", "클로저.canvas 블로그에 올려 줘", "타입스크립트 노트의 지도 순서를 바꿔 줘" 같은 요청에 씁니다.
---

# atlas 지도를 블로그에 붙이기

블로그는 지도 파일을 `content/maps/<id>.canvas` 에 두고, 어느 노트에 보여 줄지는 `content/series/<시리즈>.md` 머리말의 `maps` 목록으로 정합니다. 이 두 파일을 한 커밋으로 바꾸는 일은 atlas 저장소의 `pnpm blog` 도구가 맡습니다. 손으로 고치지 말고 이 도구를 씁니다.

## 준비

- atlas 저장소: 이 스킬이 들어 있는 저장소. `pnpm install` 이 되어 있어야 합니다.
- 블로그 저장소: atlas 옆의 `vlmbuyd.github.io` 폴더, 또는 `ATLAS_BLOG_DIR` 환경 변수, 또는 `--blog <폴더>`. 어디에도 없으면 atlas 옆에 받아 둡니다: `gh repo clone vlmbuyd/vlmbuyd.github.io ../vlmbuyd.github.io`
- 데스크톱 앱이 지도를 두는 기본 폴더는 `~/Documents/atlas` 입니다. 파일 이름만 들었으면 여기서 먼저 찾습니다.

## 순서

1. 파일을 찾습니다. 이름이 비슷한 파일이 여럿이면 가장 최근에 고친 것을 고르고, 어느 파일을 골랐는지 보고에 적습니다.
2. `pnpm blog series` 로 노트(시리즈) 목록과 이미 붙은 지도를 봅니다. 사용자가 말한 노트 이름("자바스크립트 노트", "타입스크립트")에 맞는 시리즈 id를 고릅니다. 둘 이상이 맞을 때만 묻습니다.
3. 값을 정합니다.
   - `--id`: 블로그 주소에 쓰는 이름. 영어 소문자와 하이픈. 지도 내용을 보고 짧게 짓습니다 (예: `closure`, `event-loop`). 이미 같은 id가 있으면 그 지도를 바꾸는 것이니, 새 지도라면 다른 id를 씁니다.
   - `--title`: 노트에 보이는 제목. 사용자가 말하지 않았으면 파일 이름을 씁니다.
   - `--note`: 한 문장 설명. 지도 내용을 읽고 다른 지도의 설명 말투("~을 그렸습니다.")에 맞춰 씁니다.
   - 자리: 말이 없으면 맨 뒤. "맨 앞에" 는 `--start`, "실행 컨텍스트 다음에" 는 `--after execution-context`.
4. 먼저 `--dry-run` 으로 돌려 결과 목록을 확인합니다.
   ```sh
   pnpm blog add ~/Documents/atlas/클로저.canvas --series javascript --id closure --title "클로저" --note "함수가 만들어질 때의 환경을 기억하는 과정을 그렸습니다." --after execution-context --dry-run
   ```
   "막힘" 이 나오면 멈추고 무엇을 고쳐야 하는지 알립니다. 블로그는 지금 글 카드와 그룹만 읽습니다.
5. 같은 명령에서 `--dry-run` 을 빼고 `--push` 를 붙여 실행합니다. 도구가 블로그의 최신 main 을 받은 뒤 두 파일을 vlmbuyd 이름으로 커밋하고 올립니다.
6. 배포를 확인합니다: `gh api repos/vlmbuyd/vlmbuyd.github.io/actions/runs?per_page=3`. 끝나면 지도 주소(`https://vlmbuyd.github.io/maps/<id>/`)와 붙은 노트를 알립니다.

빼기는 `pnpm blog remove <id> --series <시리즈> --push` 입니다. 지도 파일은 다른 노트에서 쓸 수 있어 남겨 둡니다.

## 지킬 것

- 커밋 작성자는 vlmbuyd 하나뿐입니다. Co-Authored-By 나 생성 도구 표시를 넣지 않습니다. 도구가 알아서 그렇게 커밋하니 `git commit` 을 따로 하지 않습니다.
- 블로그 저장소의 다른 파일은 건드리지 않습니다. 같은 main 에 다른 작업도 올라가므로 강제로 올리지(force push) 않습니다.
- 보고는 한국어로, 지도 주소와 붙은 노트, 목록에서의 순서를 짧게 적습니다.
