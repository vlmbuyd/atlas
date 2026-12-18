import type { CanvasData } from '@atlas/core';

/** 처음 열었을 때 보여 주는 안내 지도 */
export const SAMPLE: CanvasData = {
  nodes: [
    { id: 'g-basics', type: 'group', label: 'atlas 시작하기', x: -60, y: -100, width: 1000, height: 640 },
    {
      id: 'welcome',
      type: 'text',
      x: 0,
      y: -20,
      width: 380,
      height: 220,
      color: '5',
      text: '# 반가워요\n\natlas는 생각을 **카드**와 **연결**로 펼치는 캔버스예요.\n\n- 빈 곳을 두 번 누르면 새 카드\n- 카드를 두 번 누르면 고쳐 쓰기\n- ==마크다운==을 그대로 씁니다',
    },
    {
      id: 'connect',
      type: 'text',
      x: 520,
      y: -20,
      width: 360,
      height: 160,
      text: '## 잇기\n\n카드를 고르면 네 변에 동그라미가 생겨요. 끌어서 다른 카드에 놓으면 연결, 빈 곳에 놓으면 새 카드가 이어집니다.',
    },
    {
      id: 'code',
      type: 'text',
      x: 520,
      y: 220,
      width: 360,
      height: 200,
      color: '6',
      text: '## 코드도 됩니다\n\n```ts\nconst map = parseCanvas(text);\nmap.nodes.length; // 카드 수\n```',
    },
    {
      id: 'touch',
      type: 'text',
      x: 0,
      y: 260,
      width: 380,
      height: 200,
      color: '4',
      text: '## 휴대폰과 태블릿\n\n한 손가락으로 화면을 옮기고 두 손가락으로 확대해요. 카드를 길게 누르면 여러 장을 함께 고를 수 있어요.',
    },
    {
      id: 'save',
      type: 'text',
      x: 1040,
      y: 120,
      width: 320,
      height: 180,
      color: '3',
      text: '## 저장\n\n고칠 때마다 바로 저장돼요. 파일은 Obsidian과 같은 **.canvas** 형식이라 그대로 옮겨 쓸 수 있어요.',
    },
  ],
  edges: [
    { id: 'e1', fromNode: 'welcome', fromSide: 'right', toNode: 'connect', toSide: 'left', label: '다음' },
    { id: 'e2', fromNode: 'connect', fromSide: 'bottom', toNode: 'code', toSide: 'top' },
    { id: 'e3', fromNode: 'welcome', fromSide: 'bottom', toNode: 'touch', toSide: 'top', color: '4' },
    { id: 'e4', fromNode: 'code', fromSide: 'right', toNode: 'save', toSide: 'left', label: '파일로', fromEnd: 'none', toEnd: 'arrow' },
  ],
};
