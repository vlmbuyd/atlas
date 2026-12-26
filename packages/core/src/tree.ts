import { boundsOf, contains } from './geometry';
import { snapToGrid } from './layout';
import { isInk } from './style';
import type { Box, CanvasData, CanvasEdge, CanvasNode, Side } from './types';

export type LayoutMode = 'mindmap' | 'right' | 'down' | 'radial';
export const LAYOUTS: { id: LayoutMode; name: string }[] = [
  { id: 'mindmap', name: '마인드맵 (양쪽)' },
  { id: 'right', name: '오른쪽으로 뻗기' },
  { id: 'down', name: '아래로 뻗기' },
  { id: 'radial', name: '가운데서 퍼지기' },
];

type Branch = { node: CanvasNode; kids: Branch[] };

/** 화살표 방향(from에서 to)을 따라 만든 가지. 이미 만난 카드로 돌아가는 연결은 따라가지 않습니다. */
export function childrenMap(doc: CanvasData) {
  const out = new Map<string, string[]>();
  for (const e of doc.edges) {
    const list = out.get(e.fromNode) ?? [];
    if (e.toNode !== e.fromNode && !list.includes(e.toNode)) list.push(e.toNode);
    out.set(e.fromNode, list);
  }
  return out;
}

/** 이 카드에서 뻗어 나간 모든 카드. 자신은 빼고 돌려줍니다. */
export function descendants(doc: CanvasData, id: string, kids = childrenMap(doc)): Set<string> {
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) for (const c of kids.get(queue.shift()!) ?? []) if (!seen.has(c)) (seen.add(c), queue.push(c));
  seen.delete(id);
  return seen;
}

/**
 * 연결을 부모와 자식으로 읽습니다. 처음 연결된 쪽이 부모이고, 부모가 이미 있거나 돌아가는 연결은 참조로 남깁니다.
 * 그래서 연결이 어떻게 얽혀 있어도 카드마다 자리가 하나뿐인 나무가 됩니다.
 */
export type LinkTree = { up: Map<string, CanvasEdge>; down: Map<string, { edge: CanvasEdge; ref: boolean }[]> };
export function linkTree(doc: CanvasData): LinkTree {
  const up: LinkTree['up'] = new Map();
  const down: LinkTree['down'] = new Map();
  const above = (id: string, of: string) => {
    for (let at: string | undefined = of; at; at = up.get(at)?.fromNode) if (at === id) return true;
    return false;
  };
  for (const edge of doc.edges) {
    const { fromNode: from, toNode: to } = edge;
    const list = down.get(from) ?? [];
    if (from === to || list.some((l) => l.edge.toNode === to)) continue;
    const ref = up.has(to) || above(to, from);
    if (!ref) up.set(to, edge);
    down.set(from, [...list, { edge, ref }]);
  }
  return { up, down };
}

/** 이 카드 아래로 이어진 카드. 참조로만 이어진 카드와 자신은 뺍니다. */
export function branchOf(tree: LinkTree, id: string): Set<string> {
  const out = new Set<string>();
  const queue = [id];
  while (queue.length)
    for (const { edge, ref } of tree.down.get(queue.shift()!) ?? []) {
      if (ref) continue;
      out.add(edge.toNode);
      queue.push(edge.toNode);
    }
  return out;
}

/** 접어 둔 가지에 들어 있어 보이지 않는 카드. 접은 카드마다 숨은 수도 함께 돌려줍니다. */
export function foldedNodes(doc: CanvasData, tree?: LinkTree): { hidden: Set<string>; counts: Map<string, number> } {
  const hidden = new Set<string>();
  const counts = new Map<string, number>();
  const folded = doc.nodes.filter((n) => n.branchFolded);
  if (!folded.length) return { hidden, counts };
  const links = tree ?? linkTree(doc);
  for (const n of folded) {
    const inside = branchOf(links, n.id);
    counts.set(n.id, inside.size);
    for (const id of inside) hidden.add(id);
  }
  return { hidden, counts };
}

/** 가지를 만들고, 들어오는 연결이 없는 카드부터 뿌리로 삼습니다. */
function forest(doc: CanvasData, within: Set<string>, first?: string): Branch[] {
  const byId = new Map(doc.nodes.filter((n) => within.has(n.id)).map((n) => [n.id, n]));
  const kids = childrenMap(doc);
  const incoming = new Set(doc.edges.filter((e) => within.has(e.fromNode) && e.fromNode !== e.toNode).map((e) => e.toNode));
  const seen = new Set<string>();
  const order = [...byId.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  const starts = [...(first ? [byId.get(first)] : []), ...order.filter((n) => !incoming.has(n.id)), ...order].filter((n): n is CanvasNode => !!n);
  const out: Branch[] = [];
  for (const root of starts) {
    if (seen.has(root.id)) continue;
    seen.add(root.id);
    const branch: Branch = { node: root, kids: [] };
    const queue = [branch];
    while (queue.length) {
      const b = queue.shift()!;
      for (const id of kids.get(b.node.id) ?? []) {
        const n = byId.get(id);
        if (!n || seen.has(id)) continue;
        seen.add(id);
        const k = { node: n, kids: [] };
        b.kids.push(k);
        queue.push(k);
      }
    }
    out.push(branch);
  }
  return out;
}

/** 가지 사이의 간격. along은 부모와 자식 사이, across는 형제 사이입니다. 가로 자리를 20 격자에 맞추므로 20보다 좁히면 겹칠 수 있습니다. */
export type LayoutGap = 'tight' | 'normal' | 'wide';
export const LAYOUT_GAPS: { id: LayoutGap; name: string; along: number; across: number }[] = [
  { id: 'tight', name: '좁게', along: 60, across: 20 },
  { id: 'normal', name: '보통', along: 90, across: 26 },
  { id: 'wide', name: '넓게', along: 140, across: 52 },
];
type Gap = { along: number; across: number };
type Spots = Map<string, { x: number; y: number }>;

/** 한쪽 방향으로 가지를 펼칩니다. cross는 가지가 쌓이는 방향의 크기입니다. */
function spread(root: Branch, down: boolean, sign: 1 | -1, at: { along: number; cross: number }, spots: Spots, gap: Gap, kids = root.kids) {
  const along = (n: CanvasNode) => (down ? n.height : n.width);
  const cross = (n: CanvasNode) => (down ? n.width : n.height);
  const span = (b: Branch): number => Math.max(cross(b.node), stack(b.kids));
  const stack = (list: Branch[]) => list.reduce((s, k) => s + span(k), 0) + Math.max(0, list.length - 1) * gap.across;
  const place = (list: Branch[], edge: number, middle: number) => {
    let c = middle - stack(list) / 2;
    for (const k of list) {
      const size = span(k);
      const m = c + size / 2;
      const a = sign > 0 ? edge + gap.along : edge - gap.along - along(k.node);
      const b = m - cross(k.node) / 2;
      spots.set(k.node.id, down ? { x: b, y: a } : { x: a, y: b });
      place(k.kids, sign > 0 ? a + along(k.node) : a, m);
      c += size + gap.across;
    }
  };
  place(kids, at.along, at.cross);
  return stack(kids);
}

function radial(root: Branch, spots: Spots, gap: Gap) {
  const leaves = (b: Branch): number => (b.kids.length ? b.kids.reduce((s, k) => s + leaves(k), 0) : 1);
  const levels: Branch[][] = [[root]];
  while (levels[levels.length - 1].some((b) => b.kids.length)) levels.push(levels[levels.length - 1].flatMap((b) => b.kids));
  const reach = ({ node }: Branch) => Math.hypot(node.width, node.height);
  const radius = [0];
  for (let i = 1; i < levels.length; i++) {
    // 이웃한 카드가 겹치지 않을 만큼, 그리고 안쪽 고리와 떨어질 만큼 넓힙니다.
    const share = Math.min(...levels[i].map(leaves)) / leaves(root);
    const needed = Math.max(...levels[i].map(reach)) + gap.across;
    const around = levels[i].length > 1 ? needed / (2 * Math.sin(Math.min(Math.PI / 2, Math.PI * share))) : 0;
    radius.push(Math.max(radius[i - 1] + Math.max(...levels[i - 1].map(reach)) / 2 + Math.max(...levels[i].map(reach)) / 2 + gap.across + 14, around));
  }
  const cx = root.node.x + root.node.width / 2,
    cy = root.node.y + root.node.height / 2;
  const walk = (b: Branch, from: number, to: number, depth: number) => {
    const total = leaves(b);
    let a = from;
    for (const k of b.kids) {
      const slice = ((to - from) * leaves(k)) / total;
      const angle = a + slice / 2;
      spots.set(k.node.id, { x: cx + Math.cos(angle) * radius[depth] - k.node.width / 2, y: cy + Math.sin(angle) * radius[depth] - k.node.height / 2 });
      walk(k, a, a + slice, depth + 1);
      a += slice;
    }
  };
  walk(root, -Math.PI / 2, Math.PI * 1.5, 1);
}

/** 뿌리의 가지를 순서를 지키며 양쪽으로 나눕니다. 앞쪽 가지가 오른쪽에 갑니다. */
function halves(kids: Branch[], gap: Gap) {
  const weight = (b: Branch): number => Math.max(b.node.height, b.kids.reduce((s, k) => s + weight(k) + gap.across, 0));
  const total = kids.reduce((s, k) => s + weight(k), 0);
  let sum = 0,
    cut = kids.length,
    low = Infinity;
  for (let i = 1; i <= kids.length; i++) {
    sum += weight(kids[i - 1]);
    const d = Math.abs(total - 2 * sum);
    if (d < low) (low = d), (cut = i);
  }
  return [kids.slice(0, cut), kids.slice(cut)] as const;
}

/**
 * 연결을 따라 카드를 가지런히 놓습니다. ids를 주면 그 카드들이 속한 가지만 정리하고,
 * 하나만 주면 그 카드를 뿌리로 삼습니다. 뿌리는 제자리에 둡니다. 그룹은 품고 있던 카드에 맞춰 다시 감쌉니다.
 */
export function layoutTree(doc: CanvasData, mode: LayoutMode, ids?: readonly string[], spacing: LayoutGap = 'normal'): CanvasData {
  const gap = LAYOUT_GAPS.find((g) => g.id === spacing) ?? LAYOUT_GAPS[1];
  const movable = doc.nodes.filter((n) => n.type !== 'group' && !isInk(n));
  let within: Set<string>;
  if (ids?.length === 1) within = new Set([ids[0], ...branchOf(linkTree(doc), ids[0])]);
  else if (ids?.length) within = new Set(ids);
  else {
    // 연결이 하나도 없는 글과 그림은 메모로 보고 그대로 둡니다.
    const linked = new Set(doc.edges.flatMap((e) => [e.fromNode, e.toNode]));
    within = new Set(movable.filter((n) => linked.has(n.id)).map((n) => n.id));
  }
  for (const n of doc.nodes) if (n.type === 'group' || isInk(n)) within.delete(n.id);
  const trees = forest(doc, within, ids?.length === 1 ? ids[0] : undefined);
  if (!trees.length) return doc;

  const spots: Spots = new Map();
  let bottom = -Infinity;
  for (const tree of trees) {
    const own: Spots = new Map([[tree.node.id, { x: tree.node.x, y: tree.node.y }]]);
    const r = tree.node;
    if (mode === 'radial') radial(tree, own, gap);
    else if (mode === 'down') spread(tree, true, 1, { along: r.y + r.height, cross: r.x + r.width / 2 }, own, gap);
    else {
      const [right, left] = mode === 'mindmap' && tree.kids.length > 2 ? halves(tree.kids, gap) : [tree.kids, []];
      spread(tree, false, 1, { along: r.x + r.width, cross: r.y + r.height / 2 }, own, gap, right);
      spread(tree, false, -1, { along: r.x, cross: r.y + r.height / 2 }, own, gap, left);
    }
    // 뿌리가 여럿이면 앞의 나무와 겹치지 않게 아래로 내립니다.
    const boxes = [...own].map(([id, p]) => ({ ...p, width: doc.nodes.find((n) => n.id === id)!.width, height: doc.nodes.find((n) => n.id === id)!.height }));
    const box = boundsOf(boxes)!;
    const shift = trees.length > 1 && bottom > -Infinity ? Math.max(0, bottom + 80 - box.y) : 0;
    for (const [id, p] of own) spots.set(id, { x: p.x, y: p.y + shift });
    bottom = Math.max(bottom, box.y + box.height + shift);
  }

  const owned = new Map(doc.nodes.filter((n) => n.type === 'group').map((g) => [g.id, doc.nodes.filter((n) => n.type !== 'group' && contains(g, n)).map((n) => n.id)]));
  let nodes = doc.nodes.map((n) => {
    const p = spots.get(n.id);
    return p ? ({ ...n, x: snapToGrid(p.x), y: Math.round(p.y) } as CanvasNode) : n;
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  nodes = nodes.map((n) => {
    const kids = owned.get(n.id);
    if (!kids?.some((id) => spots.has(id))) return n;
    const b = boundsOf(kids.map((id) => byId.get(id)!))!;
    return { ...n, x: b.x - 40, y: b.y - 40, width: b.width + 80, height: b.height + 80 };
  });
  const edges = doc.edges.map((e) => {
    if (!spots.has(e.fromNode) || !spots.has(e.toNode)) return e;
    const { fromSide: _f, toSide: _t, ...rest } = e;
    if (mode === 'radial') return rest;
    const a = byId.get(e.fromNode)!,
      b = byId.get(e.toNode)!;
    const sides = mode === 'down' ? (b.y >= a.y + a.height ? (['bottom', 'top'] as const) : undefined) : sideways(a, b);
    return sides ? { ...rest, fromSide: sides[0] as Side, toSide: sides[1] as Side } : rest;
  });
  return { ...doc, nodes, edges };
}

function sideways(a: Box, b: Box) {
  if (b.x >= a.x + a.width) return ['right', 'left'] as const;
  if (b.x + b.width <= a.x) return ['left', 'right'] as const;
  return undefined;
}

/** 뿌리에서 갈라진 가지마다 다른 색을 입힙니다. 연결선도 같은 색으로 맞춥니다. */
export function colorBranches(doc: CanvasData, rootId?: string): CanvasData {
  const linked = new Set(doc.edges.flatMap((e) => [e.fromNode, e.toNode]));
  const within = new Set(rootId ? [rootId, ...descendants(doc, rootId)] : linked);
  const colors = new Map<string, string>();
  const order = ['5', '2', '4', '6', '1', '3'];
  for (const tree of forest(doc, within, rootId)) {
    tree.kids.forEach((k, i) => {
      const queue = [k];
      while (queue.length) {
        const b = queue.shift()!;
        colors.set(b.node.id, order[i % order.length]);
        queue.push(...b.kids);
      }
    });
  }
  return {
    ...doc,
    nodes: doc.nodes.map((n) => (colors.has(n.id) ? { ...n, color: colors.get(n.id) } : n)),
    edges: doc.edges.map((e) => (within.has(e.fromNode) && colors.has(e.toNode) ? { ...e, color: colors.get(e.toNode) } : e)),
  };
}

/** 카드를 읽는 순서. 가지를 따라가고, 가지가 없으면 위에서 아래, 왼쪽에서 오른쪽입니다. */
export function readingOrder(doc: CanvasData): { node: CanvasNode; depth: number }[] {
  const within = new Set(doc.nodes.filter((n) => n.type !== 'group' && !isInk(n)).map((n) => n.id));
  const out: { node: CanvasNode; depth: number }[] = [];
  const walk = (b: Branch, depth: number) => {
    out.push({ node: b.node, depth });
    b.kids.forEach((k) => walk(k, depth + 1));
  };
  forest(doc, within).forEach((t) => walk(t, 0));
  return out;
}
