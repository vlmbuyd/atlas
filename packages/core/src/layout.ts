import { boundsOf, contains } from './geometry';
import type { Box, CanvasNode, Point } from './types';

export const GRID = 20;
/** 화면에서 이만큼(px) 가까워지면 다른 카드의 선에 붙습니다. */
export const MAGNET = 8;
export const MIN_SIZE = { width: 40, height: 30 };

export type Span = { at: number; from: number; to: number };
export type Guides = { x?: Span; y?: Span };
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const snapToGrid = (v: number) => Math.round(v / GRID) * GRID;
const extent = { x: 'width', y: 'height' } as const;

/** 그룹 안에 완전히 들어 있는 카드. 그룹을 옮기면 함께 움직입니다. */
export function childrenOf(group: CanvasNode, nodes: readonly CanvasNode[]) {
  return nodes.filter((n) => n.id !== group.id && contains(group, n) && !(n.type === 'group' && contains(n, group)));
}

/** 고른 카드와 그 카드가 품은 카드까지, 함께 움직일 카드 ID */
export function moveSet(nodes: readonly CanvasNode[], ids: Iterable<string>) {
  const out = new Set<string>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const stack = [...ids];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    const n = byId.get(id);
    if (!n) continue;
    out.add(id);
    if (n.type === 'group') for (const c of childrenOf(n, nodes)) stack.push(c.id);
  }
  return out;
}

function spanOf(axis: 'x' | 'y', at: number, a: Box, b: Box): Span {
  const cross = axis === 'x' ? 'y' : 'x';
  const size = extent[cross];
  return { at, from: Math.min(a[cross], b[cross]), to: Math.max(a[cross] + a[size], b[cross] + b[size]) };
}

const PAIRS: [number, number][] = [
  [0, 0],
  [1, 1],
  [0.5, 0.5],
  [0, 1],
  [1, 0],
];

/**
 * 옮기는 상자의 끝과 가운데가 다른 카드의 선 가까이 오면 그 선에 붙고,
 * 아니면 격자에 맞춥니다. delta는 누른 순간부터 움직인 거리입니다.
 */
export function snapMove(nodes: readonly CanvasNode[], box: Box, moving: Set<string>, delta: Point, zoom: number, grid: boolean) {
  const guides: Guides = {};
  const result = { ...delta };
  for (const axis of ['x', 'y'] as const) {
    const raw = box[axis] + delta[axis];
    let dest = grid ? snapToGrid(raw) : Math.round(raw);
    let near = Math.min(MAGNET / zoom, 40);
    const side = extent[axis];
    const cross = axis === 'x' ? 'y' : 'x';
    const moved = { ...box, [axis]: raw, [cross]: box[cross] + delta[cross] } as Box;
    for (const n of nodes) {
      if (moving.has(n.id)) continue;
      if (n[cross] > moved[cross] + box[extent[cross]] + 1200 / zoom || n[cross] + n[extent[cross]] < moved[cross] - 1200 / zoom) continue;
      for (const [mine, theirs] of PAIRS) {
        const line = n[axis] + n[side] * theirs;
        const candidate = line - box[side] * mine;
        const distance = Math.abs(raw - candidate);
        if (distance >= near) continue;
        near = distance;
        dest = candidate;
        guides[axis] = spanOf(axis, line, { ...moved, [axis]: candidate }, n);
      }
    }
    result[axis] = dest - box[axis];
  }
  return { delta: result, guides };
}

/**
 * 손잡이로 크기를 바꿉니다. 움직이는 변은 다른 카드의 변이나 격자에 붙고,
 * 너비나 높이가 다른 카드와 거의 같아지면 똑같이 맞춥니다.
 */
export function snapResize(nodes: readonly CanvasNode[], card: CanvasNode, handle: Handle, delta: Point, zoom: number, grid: boolean, keepRatio = false) {
  const guides: Guides = {};
  const same: { width?: boolean; height?: boolean } = {};
  const near0 = Math.min(MAGNET / zoom, 40);
  const others = nodes.filter((n) => n.id !== card.id && n.type !== 'group');
  let left = card.x,
    top = card.y,
    right = card.x + card.width,
    bottom = card.y + card.height;
  const moveEdge = (axis: 'x' | 'y', value: number, fixed: number, low: boolean) => {
    const side = extent[axis];
    let dest = grid ? snapToGrid(value) : Math.round(value);
    let near = near0;
    let guide: Span | undefined;
    for (const n of others) {
      for (const line of [n[axis], n[axis] + n[side]]) {
        const d = Math.abs(value - line);
        if (d >= near) continue;
        near = d;
        dest = line;
        guide = spanOf(axis, line, card, n);
      }
    }
    for (const n of others) {
      const line = low ? fixed - n[side] : fixed + n[side];
      const d = Math.abs(value - line);
      if (d > near || (d === near && line !== dest)) continue;
      near = d;
      dest = line;
      guide = undefined;
      same[side] = true;
    }
    if (!same[side] && guide) guides[axis] = guide;
    return dest;
  };
  if (handle.includes('e')) right = Math.max(left + MIN_SIZE.width, moveEdge('x', right + delta.x, left, false));
  if (handle.includes('w')) left = Math.min(right - MIN_SIZE.width, moveEdge('x', left + delta.x, right, true));
  if (handle.includes('s')) bottom = Math.max(top + MIN_SIZE.height, moveEdge('y', bottom + delta.y, top, false));
  if (handle.includes('n')) top = Math.min(bottom - MIN_SIZE.height, moveEdge('y', top + delta.y, bottom, true));
  if (keepRatio && handle.length === 2) {
    const ratio = card.width / card.height;
    const w = right - left;
    const h = w / ratio;
    if (handle.includes('n')) top = bottom - h;
    else bottom = top + h;
    same.height = false;
    delete guides.y;
  }
  return { box: { x: left, y: top, width: Math.round(right - left), height: Math.round(bottom - top) }, guides, same };
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** 고른 카드를 한 줄에 맞춥니다. 그룹이 품은 카드는 그룹과 함께 움직입니다. */
export function align(nodes: CanvasNode[], ids: string[], mode: AlignMode): CanvasNode[] {
  const roots = rootsOf(nodes, ids);
  const box = boundsOf(roots);
  if (!box || roots.length < 2) return nodes;
  const offsets = new Map<string, Point>();
  for (const n of roots) {
    const d = { x: 0, y: 0 };
    if (mode === 'left') d.x = box.x - n.x;
    if (mode === 'right') d.x = box.x + box.width - n.x - n.width;
    if (mode === 'center') d.x = Math.round(box.x + box.width / 2 - n.width / 2 - n.x);
    if (mode === 'top') d.y = box.y - n.y;
    if (mode === 'bottom') d.y = box.y + box.height - n.y - n.height;
    if (mode === 'middle') d.y = Math.round(box.y + box.height / 2 - n.height / 2 - n.y);
    offsets.set(n.id, d);
  }
  return applyOffsets(nodes, roots, offsets);
}

/** 고른 카드 사이의 간격을 똑같이 맞춥니다. */
export function distribute(nodes: CanvasNode[], ids: string[], axis: 'x' | 'y'): CanvasNode[] {
  const roots = rootsOf(nodes, ids).sort((a, b) => a[axis] - b[axis]);
  if (roots.length < 3) return nodes;
  const size = extent[axis];
  const first = roots[0],
    last = roots[roots.length - 1];
  const total = roots.reduce((s, n) => s + n[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - total) / (roots.length - 1);
  let cursor = first[axis];
  const offsets = new Map<string, Point>();
  for (const n of roots) {
    offsets.set(n.id, axis === 'x' ? { x: Math.round(cursor - n.x), y: 0 } : { x: 0, y: Math.round(cursor - n.y) });
    cursor += n[size] + gap;
  }
  return applyOffsets(nodes, roots, offsets);
}

/** 고른 카드를 가로나 세로로 한 줄로 늘어놓습니다. */
export function arrange(nodes: CanvasNode[], ids: string[], axis: 'x' | 'y', gap = GRID * 2): CanvasNode[] {
  const roots = rootsOf(nodes, ids);
  if (roots.length < 2) return nodes;
  const cross = axis === 'x' ? 'y' : 'x';
  roots.sort((a, b) => a[axis] - b[axis] || a[cross] - b[cross]);
  let cursor = Math.min(...roots.map((n) => n[axis]));
  const line = Math.min(...roots.map((n) => n[cross]));
  const offsets = new Map<string, Point>();
  for (const n of roots) {
    const d = { x: 0, y: 0 };
    d[axis] = cursor - n[axis];
    d[cross] = line - n[cross];
    offsets.set(n.id, d);
    cursor += n[extent[axis]] + gap;
  }
  return applyOffsets(nodes, roots, offsets);
}

/** 다른 고른 그룹 안에 들어 있지 않은 카드만 */
function rootsOf(nodes: CanvasNode[], ids: string[]) {
  const picked = nodes.filter((n) => ids.includes(n.id));
  return picked.filter((n) => !picked.some((o) => o !== n && o.type === 'group' && contains(o, n)));
}

function applyOffsets(nodes: CanvasNode[], roots: CanvasNode[], offsets: Map<string, Point>) {
  const owner = new Map<string, Point>();
  for (const r of roots) {
    const d = offsets.get(r.id)!;
    for (const id of moveSet(nodes, [r.id])) if (!owner.has(id)) owner.set(id, d);
  }
  return nodes.map((n) => {
    const d = owner.get(n.id);
    return d && (d.x || d.y) ? { ...n, x: n.x + d.x, y: n.y + d.y } : n;
  });
}

/** 카드 가운데가 들어 있는 가장 작은 섹션. 옮기는 섹션 자신은 빼고 찾습니다. */
export function sectionAt(nodes: readonly CanvasNode[], card: Box, moving: ReadonlySet<string>) {
  const x = card.x + card.width / 2,
    y = card.y + card.height / 2;
  return nodes
    .filter((n) => n.type === 'group' && !moving.has(n.id) && x > n.x && x < n.x + n.width && y > n.y && y < n.y + n.height)
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

/** 섹션에 걸쳐 놓은 카드가 쏙 들어가게 섹션을 늘립니다. 그 섹션을 품은 바깥 섹션도 함께 늘립니다. */
export function growSections(nodes: CanvasNode[], moved: ReadonlySet<string>, pad = 24): CanvasNode[] {
  const size = new Map<string, Box>();
  const now = (n: CanvasNode): Box => size.get(n.id) ?? n;
  const grow = (g: CanvasNode, inner: Box) => {
    if (contains(now(g), inner)) return;
    const b = now(g);
    const x = Math.min(b.x, inner.x - pad),
      y = Math.min(b.y, inner.y - pad);
    const right = Math.max(b.x + b.width, inner.x + inner.width + pad),
      bottom = Math.max(b.y + b.height, inner.y + inner.height + pad);
    const outer = nodes.filter((o) => o.type === 'group' && o.id !== g.id && !moved.has(o.id) && contains(now(o), b) && !contains(b, now(o)));
    size.set(g.id, { x, y, width: right - x, height: bottom - y });
    for (const o of outer) grow(o, now(g));
  };
  for (const n of nodes) {
    if (!moved.has(n.id) || n.type === 'group') continue;
    // 섹션째 옮기는 카드는 그 섹션 안에 그대로 있습니다.
    if (nodes.some((g) => g.type === 'group' && moved.has(g.id) && contains(g, n))) continue;
    const g = sectionAt(nodes, n, moved);
    if (g) grow(g, n);
  }
  return size.size ? nodes.map((n) => (size.has(n.id) ? { ...n, ...size.get(n.id)! } : n)) : nodes;
}

/** 고른 카드를 감싸는 그룹 상자. 이름표 자리를 위에 조금 더 둡니다. */
export function groupBox(nodes: CanvasNode[], ids: string[], pad = 40): Box | undefined {
  const box = boundsOf(nodes.filter((n) => ids.includes(n.id)));
  if (!box) return;
  return { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
}
