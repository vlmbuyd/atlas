import { emptyCanvas, runAgentTool, tidyNew, type CanvasData } from '@atlas/core';

type Card = { ref: string; text: string; parent?: string; kind?: string; color?: string };
const CARDS: Card[] = [
  { ref: 'root', text: '# atlas', kind: 'pill', color: '5' },
  { ref: 'write', text: '**바로 쓰기**\n빈 곳을 두 번 누르고 그냥 쓰세요.', parent: 'root' },
  { ref: 'w1', text: '이렇게 손글씨로', parent: 'write', kind: 'text' },
  { ref: 'w2', text: '**마크다운**도 되고 `코드`도 돼요', parent: 'write' },
  { ref: 'grow', text: '**뻗어 가기**\nTab을 누르면 옆에 새 카드가 이어져요.', parent: 'root' },
  { ref: 'g1', text: '점을 끌면 어디든 이어짐', parent: 'grow' },
  { ref: 'g2', text: '선을 누르면 모양 바꾸기', parent: 'grow' },
  { ref: 'ai', text: '**AI와 함께**\n별 단추를 누르고 말로 부탁하세요.', parent: 'root' },
  { ref: 'share', text: '**나누기**\n이미지나 링크 하나로 보내요.', parent: 'root' },
];

/** 처음 열었을 때 보여 주는 안내 지도. AI가 카드를 놓을 때와 같은 규칙으로 놓습니다. */
function build(): CanvasData {
  const { doc, touched } = runAgentTool(emptyCanvas(), 'add_cards', { cards: CARDS });
  // 화면이 뜨기 전이라 글 높이를 재지 못해서, 짧은 글이 든 카드의 높이만 직접 정합니다.
  const nodes = doc.nodes.map((n) => (n.type === 'text' && n.text.includes('\n') ? { ...n, width: 300, height: 80 } : n));
  return tidyNew({ ...doc, nodes }, touched);
}
export const SAMPLE = build();
