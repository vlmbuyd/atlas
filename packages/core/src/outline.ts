import { newId } from './canvas';
import { sizeForText } from './place';
import { colorBranches, layoutTree, readingOrder, type LayoutMode } from './tree';
import type { CanvasData, CanvasEdge, CanvasNode } from './types';

/** 지도를 들여 쓴 마크다운 목록으로 바꿉니다. 카드의 첫 줄이 항목이 되고 나머지 글은 그 아래에 이어집니다. */
export function toOutline(doc: CanvasData): string {
  const lines: string[] = [];
  for (const { node, depth } of readingOrder(doc)) {
    const pad = '  '.repeat(depth);
    const text = node.type === 'text' ? node.text : node.type === 'link' ? (node.url.startsWith('data:') ? '(그림)' : node.url) : node.type === 'file' ? node.file : '';
    const [head = '', ...rest] = text.trim().split('\n');
    if (!head) continue;
    lines.push(`${pad}- ${head.replace(/^#+\s*/, '')}`);
    for (const l of rest) if (l.trim()) lines.push(`${pad}  ${l}`);
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

/** 들여 쓴 목록이나 제목이 있는 글을 지도로 바꿉니다. 바꿀 만한 구조가 없으면 undefined */
export function fromOutline(src: string, mode: LayoutMode = 'mindmap'): CanvasData | undefined {
  type Item = { level: number; text: string[] };
  const items: Item[] = [];
  let heading = 0;
  let code = false;
  for (const raw of src.replace(/\t/g, '  ').split('\n')) {
    if (/^\s*```/.test(raw)) code = !code;
    const h = !code && raw.match(/^(#{1,6})\s+(.+)/);
    const b = !code && raw.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)/);
    if (h) {
      heading = h[1].length;
      items.push({ level: heading * 100, text: [h[2]] });
    } else if (b) items.push({ level: heading * 100 + 1 + b[1].length, text: [b[2]] });
    else if (raw.trim() && items.length) items[items.length - 1].text.push(code || /^\s*```/.test(raw) ? raw : raw.trim());
    else if (raw.trim()) items.push({ level: 0, text: [raw.trim()] });
  }
  if (items.length < 2 || new Set(items.map((i) => i.level)).size < 2) return;

  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const stack: { level: number; id: string }[] = [];
  items.forEach((item, i) => {
    while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop();
    const text = (stack.length ? '' : '## ') + item.text.join('\n');
    const node: CanvasNode = { id: newId(), type: 'text', text, x: 0, y: i * 80, ...sizeForText(text, 160) };
    nodes.push(node);
    const parent = stack[stack.length - 1];
    if (parent) edges.push({ id: newId(), fromNode: parent.id, toNode: node.id });
    stack.push({ level: item.level, id: node.id });
  });
  return colorBranches(layoutTree({ nodes, edges }, mode));
}
