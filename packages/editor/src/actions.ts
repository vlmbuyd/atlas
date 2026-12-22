import { CARD, newId, sizeForText, snapToGrid, type CanvasData, type CanvasEdge, type CanvasNode, type Point } from '@atlas/core';
import { isImagePath } from '@atlas/renderer';

const CLIP = 'atlas/clipboard';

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

export function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
