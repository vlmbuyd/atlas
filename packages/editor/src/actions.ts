import { newId, overlaps, snapToGrid, type CanvasData, type CanvasEdge, type CanvasNode, type Point, type Side } from '@atlas/core';
import { isImagePath } from '@atlas/renderer';

export const CARD = { width: 260, height: 60 };
const CLIP = 'atlas/clipboard';

/** 글의 길이에 맞춰 처음 카드 크기를 고릅니다. */
export function sizeForText(text: string) {
  const lines = text.split('\n');
  const longest = Math.max(...lines.map((l) => [...l].reduce((w, ch) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(ch) ? 16 : 9), 0)));
  const width = Math.min(520, Math.max(CARD.width, snapToGrid(longest + 40)));
  const perLine = Math.max(1, Math.floor((width - 36) / 12));
  const rows = lines.reduce((r, l) => r + Math.max(1, Math.ceil([...l].length / perLine)), 0);
  return { width, height: Math.max(CARD.height, snapToGrid(rows * 26 + 30)) };
}

export function textNode(at: Point, text = '', size?: { width: number; height: number }): CanvasNode {
  const s = size ?? (text ? sizeForText(text) : CARD);
  return { id: newId(), type: 'text', text, x: snapToGrid(at.x - s.width / 2), y: snapToGrid(at.y - s.height / 2), ...s };
}

export function linkNode(at: Point, url: string): CanvasNode {
  const image = isImagePath(url);
  const s = image ? { width: 400, height: 300 } : { width: 400, height: 120 };
  return { id: newId(), type: 'link', url, x: snapToGrid(at.x - s.width / 2), y: snapToGrid(at.y - s.height / 2), ...s };
}

/** 그림의 원래 비율을 지키면서 너무 크지 않게 맞춥니다. */
export async function imageSize(src: string): Promise<{ width: number; height: number }> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    return { width: 400, height: 300 };
  }
  const w = img.naturalWidth || 400,
    h = img.naturalHeight || 300;
  const scale = Math.min(1, 480 / w, 480 / h);
  return { width: Math.max(40, Math.round(w * scale)), height: Math.max(30, Math.round(h * scale)) };
}

export function isUrl(text: string) {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

export function toClipboard(doc: CanvasData, ids: ReadonlySet<string>) {
  const nodes = doc.nodes.filter((n) => ids.has(n.id));
  const edges = doc.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode));
  return JSON.stringify({ type: CLIP, nodes, edges });
}

export function fromClipboard(text: string): { nodes: CanvasNode[]; edges: CanvasEdge[] } | undefined {
  if (!text.trimStart().startsWith('{')) return;
  try {
    const data = JSON.parse(text);
    // Obsidian에서 복사한 카드도 같은 모양이라 함께 받습니다.
    if ((data.type === CLIP || Array.isArray(data.nodes)) && Array.isArray(data.nodes)) return { nodes: data.nodes, edges: Array.isArray(data.edges) ? data.edges : [] };
  } catch {
    return;
  }
}

/** 고른 카드 옆, 비어 있는 자리. 마인드맵처럼 이어서 카드를 만들 때 씁니다. */
export function nextSpot(nodes: readonly CanvasNode[], from: CanvasNode, side: Side, size = CARD) {
  const gap = 80;
  const spot = { width: size.width, height: size.height, x: 0, y: 0 };
  if (side === 'right') Object.assign(spot, { x: from.x + from.width + gap, y: from.y });
  if (side === 'left') Object.assign(spot, { x: from.x - gap - size.width, y: from.y });
  if (side === 'bottom') Object.assign(spot, { x: from.x, y: from.y + from.height + gap });
  if (side === 'top') Object.assign(spot, { x: from.x, y: from.y - gap - size.height });
  const vertical = side === 'left' || side === 'right';
  for (let i = 0; i < 40; i++) {
    const hit = nodes.find((n) => n.type !== 'group' && overlaps(n, { ...spot, x: spot.x - 10, y: spot.y - 10, width: spot.width + 20, height: spot.height + 20 }));
    if (!hit) break;
    if (vertical) spot.y = hit.y + hit.height + 40;
    else spot.x = hit.x + hit.width + 40;
  }
  return { x: snapToGrid(spot.x), y: snapToGrid(spot.y) };
}

export function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
