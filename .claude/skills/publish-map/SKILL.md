---
name: publish-map
description: atlas에서 만든 .canvas 개념 지도를 블로그 저장소(vlmbuyd/vlmbuyd.github.io)의 content/maps에 올릴 때 씁니다. "이 지도 블로그에 올려 줘", "type-inference.canvas 블로그에 반영해 줘" 같은 요청에 맞습니다.
---

# 개념 지도를 블로그에 올리기

블로그는 `content/maps/<id>.canvas` 파일을 읽어 지도를 그립니다. 이 스킬은 사용자가 고른 .canvas 파일 하나를 그 자리에 커밋합니다.

## 지키는 것

- 커밋 작성자는 `vlmbuyd <vlmbuyd@users.noreply.github.com>` 하나뿐입니다. Co-Authored-By 같은 공동 작업자 줄이나 생성 도구 표기는 넣지 않습니다.
- 사용자가 이름을 말한 파일만 올립니다. 블로그의 다른 파일은 건드리지 않습니다.
- 올리기 전에 무엇을 어디에 올리는지 한 줄로 알리고 사용자의 답을 받은 뒤 커밋합니다.

## 순서

1. 파일을 확인합니다. atlas 저장소에서 `pnpm check:canvas <파일> --blog` 를 돌립니다.
   - 블로그는 지금 글 카드(text)와 그룹(group)만 읽습니다. 링크나 파일 카드가 있으면 실패로 나오니, 무엇을 빼거나 바꿔야 하는지 사용자에게 알리고 멈춥니다.
2. id를 정합니다. 파일 이름에서 `.canvas` 를 뺀 것이고, 영어 소문자와 숫자와 하이픈만 씁니다. 사용자가 다른 id를 말하면 그것을 씁니다.
3. 블로그에 같은 id가 있는지 봅니다.

   ```sh
   gh api repos/vlmbuyd/vlmbuyd.github.io/contents/content/maps/<id>.canvas --jq .sha
   ```

   있으면 sha를 받아 두고, 덮어쓴다는 것을 사용자에게 알립니다.
4. 커밋합니다. 내용은 base64로 보냅니다.

   ```sh
   gh api -X PUT repos/vlmbuyd/vlmbuyd.github.io/contents/content/maps/<id>.canvas \
     -f message="개념 지도 <id> 추가" \
     -f content="$(base64 -w0 <파일>)" \
     -f branch=main \
     -f sha=<있을 때만> \
     -f 'author[name]=vlmbuyd' -f 'author[email]=vlmbuyd@users.noreply.github.com' \
     -f 'committer[name]=vlmbuyd' -f 'committer[email]=vlmbuyd@users.noreply.github.com'
   ```

   macOS에서는 `base64 -w0` 대신 `base64 -i <파일>` 을 씁니다.
5. 새 지도라면 블로그 화면에 나오려면 시리즈 파일(`content/series/<시리즈>.md`)의 `maps` 목록에 `{ title: ..., note: ..., id: <id> }` 를 넣어야 합니다. 이건 블로그 글을 바꾸는 일이라, 어느 시리즈에 어떤 제목으로 넣을지 사용자에게 묻고 답을 받은 뒤에만 고칩니다.
6. 커밋 주소를 알려 줍니다. 블로그는 main에 커밋되면 다시 배포됩니다.
