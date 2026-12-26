import { newId, nodeTitle } from './canvas';
import { sizeForText } from './place';
import { isInk } from './style';
import { branchOf, colorBranches, layoutTree, linkTree, readingOrder, type LayoutMode } from './tree';
import type { CanvasData, CanvasEdge, CanvasNode } from './types';

/** 개요 보기의 한 줄. ref가 있으면 다른 곳에 자리가 있는 카드를 가리키는 줄입니다. */
export type OutlineRow = { key: string; node: CanvasNode; depth: number; ref?: boolean; parent?: string; kids: boolean; /** 접어서 숨은 카드 수 */ hidden: number; label?: string };

/**
 * 지도를 위에서 아래로 읽는 줄로 바꿉니다. 부모와 자식은 linkTree를 따르고, 접은 가지는 건너뜁니다.
 * 펜 그림과 섹션은 연결되어 있을 때만 나옵니다.
 */
export function outlineRows(doc: CanvasData, tree = linkTree(doc)): OutlineRow[] {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const out: OutlineRow[] = [];
  const walk = (node: CanvasNode, depth: number, parent?: string, label?: string) => {
    const down = (tree.down.get(node.id) ?? []).filter((d) => byId.has(d.edge.toNode));
    const kids = down.some((d) => !d.ref);
    const folded = !!node.branchFolded && kids;
    out.push({ key: node.id, node, depth, parent, kids, hidden: folded ? branchOf(tree, node.id).size : 0, label });
    if (folded) return;
    for (const { edge, ref } of down) {
      const to = byId.get(edge.toNode)!;
      if (ref) out.push({ key: 'ref:' + edge.id, node: to, depth: depth + 1, ref, parent: node.id, kids: false, hidden: 0, label: edge.label });
      else walk(to, depth + 1, node.id, edge.label);
    }
  };
  doc.nodes
    .filter((n) => !tree.up.has(n.id) && ((n.type !== 'group' && !isInk(n)) || tree.down.has(n.id)))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .forEach((n) => walk(n, 0));
  return out;
}

/** 줄에 적을 제목과, 카드에 더 적힌 글 */
export function outlineText(node: CanvasNode): { title: string; more: string } {
  if (node.type === 'link' && node.url.startsWith('data:')) return { title: '그림', more: '' };
  const title = nodeTitle(node);
  if (node.type !== 'text' || node.ink) return { title, more: '' };
  const plain = node.text.split('\n').map((l) => l.replace(/^#+\s*|[*_`>]/g, '').trim()).filter(Boolean);
  return { title, more: plain.slice(1).join(' ').slice(0, 160) };
}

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
