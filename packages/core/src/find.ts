import { nodeText } from './canvas';
import { outlineRows } from './outline';
import type { CanvasData, CanvasNode } from './types';

const pattern = (q: string) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');

/** 이 글자가 그대로 들어 있는 카드. 가지를 따라 읽는 순서이고, 대소문자는 가리지 않습니다. */
export function findCards(doc: CanvasData, q: string): CanvasNode[] {
  if (!q.trim()) return [];
  const has = pattern(q);
  const hit = doc.nodes.filter((n) => !(n.type === 'text' && n.ink) && !(n.type === 'link' && n.url.startsWith('data:')) && nodeText(n).search(has) >= 0);
  if (hit.length < 2) return hit;
  const open = { ...doc, nodes: doc.nodes.map((n) => (n.branchFolded ? { ...n, branchFolded: false } : n)) };
  const order = new Map(outlineRows(open).filter((r) => !r.ref).map((r, i) => [r.node.id, i]));
  return hit.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || a.y - b.y || a.x - b.x);
}

export const canReplace = (n: CanvasNode) => n.type === 'text' || n.type === 'group';

/** 글 카드와 섹션 이름에서 글자를 바꿉니다. 링크와 파일은 주소가 깨질 수 있어 그대로 둡니다. */
export function replaceText(doc: CanvasData, ids: ReadonlySet<string>, q: string, to: string): { doc: CanvasData; changed: string[] } {
  if (!q.trim()) return { doc, changed: [] };
  const changed: string[] = [];
  const swap = (s: string) => s.replace(pattern(q), () => to);
  const nodes = doc.nodes.map((n) => {
    if (!ids.has(n.id) || !canReplace(n)) return n;
    const next = n.type === 'text' ? { ...n, text: swap(n.text) } : n.type === 'group' ? { ...n, label: swap(n.label ?? '') } : n;
    if (nodeText(next) === nodeText(n)) return n;
    changed.push(n.id);
    return next;
  });
  return { doc: changed.length ? { ...doc, nodes } : doc, changed };
}
