import { boundsOf, overlaps } from './geometry';
import { snapToGrid } from './layout';
import type { Box, CanvasNode, Point, Side } from './types';

export const CARD = { width: 260, height: 60 };
const WIDE = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u3040-\u30ff\u4e00-\u9fff]/;
const widthOf = (text: string, wide = 15.5, narrow = 9) => [...text].reduce((w, ch) => w + (WIDE.test(ch) ? wide : narrow), 0);

/** 글의 길이에 맞춰 처음 카드 크기를 고릅니다. 제목, 목록, 코드 줄의 높이를 따로 셉니다. */
export function sizeForText(text: string, min = CARD.width) {
  const lines = text.split('\n');
  const scale = (l: string) => (/^#\s/.test(l) ? 1.75 : /^##\s/.test(l) ? 1.4 : /^###\s/.test(l) ? 1.2 : 1);
  const longest = Math.max(...lines.map((l) => widthOf(l.replace(/^#+\s*/, '')) * scale(l)));
  const width = Math.min(440, Math.max(min, snapToGrid(longest + 60)));
  let height = 34;
  for (const l of lines) {
    if (!l.trim()) {
      height += 10;
      continue;
    }
    const s = scale(l);
    height += Math.max(1, Math.ceil((widthOf(l.replace(/^#+\s*/, '')) * s) / (width - 40))) * 25.6 * s;
  }
  return { width, height: Math.max(CARD.height, snapToGrid(height + 6)) };
}

/** 자리에 카드가 있으면 옆으로 비켜 갑니다. */
function clear(nodes: readonly CanvasNode[], spot: Box, vertical: boolean): Point {
  const at = { ...spot };
  for (let i = 0; i < 60; i++) {
    const hit = nodes.find((n) => n.type !== 'group' && overlaps(n, { x: at.x - 10, y: at.y - 10, width: at.width + 20, height: at.height + 20 }));
    if (!hit) break;
    if (vertical) at.y = hit.y + hit.height + 30;
    else at.x = hit.x + hit.width + 40;
  }
  return { x: snapToGrid(at.x), y: snapToGrid(at.y) };
}

/** 고른 카드 옆, 비어 있는 자리. 마인드맵처럼 이어서 카드를 만들 때 씁니다. */
export function nextSpot(nodes: readonly CanvasNode[], from: Box, side: Side, size: { width: number; height: number } = CARD) {
  const gap = 80;
  // 옆 카드와 가운데를 맞춰서 선이 곧게 나가게 합니다.
  const spot = { width: size.width, height: size.height, x: from.x + (from.width - size.width) / 2, y: from.y + (from.height - size.height) / 2 };
  if (side === 'right') spot.x = from.x + from.width + gap;
  if (side === 'left') spot.x = from.x - gap - size.width;
  if (side === 'bottom') spot.y = from.y + from.height + gap;
  if (side === 'top') spot.y = from.y - gap - size.height;
  return clear(nodes, spot, side === 'left' || side === 'right');
}

/** 기준이 되는 카드가 없을 때, 지도 오른쪽의 빈 자리 */
export function freeSpot(nodes: readonly CanvasNode[], size: { width: number; height: number } = CARD): Point {
  const box = boundsOf(nodes);
  if (!box) return { x: 0, y: 0 };
  return clear(nodes, { ...size, x: box.x + box.width + 100, y: box.y }, true);
}
