import type { Box, CanvasEdge, CanvasNode, Point, Side } from './types';

type Curve = [Point, Point, Point, Point];
export type EdgePath = { d: string; mid: Point; from: Point; to: Point; fromSide: Side; toSide: Side };

const DIRECTIONS: Record<Side, readonly [number, number]> = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
export const SIDES = Object.keys(DIRECTIONS) as Side[];
export const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

export function anchor(box: Box, side: Side) {
  const [dx, dy] = DIRECTIONS[side];
  return { x: box.x + ((1 + dx) * box.width) / 2, y: box.y + ((1 + dy) * box.height) / 2, dx, dy };
}

export function center(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 상자들을 모두 감싸는 상자. 비어 있으면 undefined */
export function boundsOf(boxes: readonly Box[]): Box | undefined {
  if (!boxes.length) return;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const b of boxes) {
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function contains(outer: Box, inner: Box) {
  return outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;
}

export function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && a.y < b.y + b.height && a.x + a.width > b.x && a.y + a.height > b.y;
}

export function pointIn(box: Box, p: Point, pad = 0) {
  return p.x >= box.x - pad && p.y >= box.y - pad && p.x <= box.x + box.width + pad && p.y <= box.y + box.height + pad;
}

/** 점에서 가장 가까운 상자의 면 */
export function nearestSide(box: Box, p: Point): Side {
  const d: Record<Side, number> = {
    top: Math.abs(p.y - box.y),
    bottom: Math.abs(p.y - box.y - box.height),
    left: Math.abs(p.x - box.x),
    right: Math.abs(p.x - box.x - box.width),
  };
  return SIDES.reduce((a, b) => (d[a] <= d[b] ? a : b));
}

/** 방향이 정해지지 않은 연결에 어울리는 두 면 */
export function bestSides(a: Box, b: Box): [Side, Side] {
  const ca = center(a),
    cb = center(b);
  const dx = (cb.x - ca.x) / ((a.width + b.width) / 2 || 1);
  const dy = (cb.y - ca.y) / ((a.height + b.height) / 2 || 1);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
}

const half = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// 제어점이 모두 상자 한쪽 바깥에 있으면 곡선 전체를 건너뛰고,
// 경계에 걸친 구간만 드 카스텔조 알고리즘으로 반씩 나눠 확인합니다.
function intersects([a, p, q, b]: Curve, box: Box, gap: number, depth = 0): boolean {
  const left = box.x - gap,
    top = box.y - gap,
    right = box.x + box.width + gap,
    bottom = box.y + box.height + gap;
  if (
    Math.max(a.x, p.x, q.x, b.x) <= left ||
    Math.min(a.x, p.x, q.x, b.x) >= right ||
    Math.max(a.y, p.y, q.y, b.y) <= top ||
    Math.min(a.y, p.y, q.y, b.y) >= bottom
  )
    return false;
  if (depth === 10) return true;
  const ap = half(a, p),
    pq = half(p, q),
    qb = half(q, b);
  const l = half(ap, pq),
    r = half(pq, qb),
    m = half(l, r);
  if (m.x > left && m.x < right && m.y > top && m.y < bottom) return true;
  return intersects([a, ap, l, m], box, gap, depth + 1) || intersects([m, r, qb, b], box, gap, depth + 1);
}

function toPath([a, p, q, b]: Curve, fromSide: Side, toSide: Side): EdgePath {
  return {
    d: `M${a.x},${a.y} C${p.x},${p.y} ${q.x},${q.y} ${b.x},${b.y}`,
    mid: { x: (a.x + 3 * p.x + 3 * q.x + b.x) / 8, y: (a.y + 3 * p.y + 3 * q.y + b.y) / 8 },
    from: a,
    to: b,
    fromSide,
    toSide,
  };
}

/** 한 점에서 상자 한 면으로 가는 곡선. 연결을 끌어 오는 동안 씁니다. */
export function looseCurve(from: Box, fromSide: Side, to: Point, toSide?: Side): string {
  const s = anchor(from, fromSide);
  const span = Math.hypot(to.x - s.x, to.y - s.y);
  const bend = Math.min(220, span * 0.45);
  const [ex, ey] = toSide ? DIRECTIONS[toSide] : [0, 0];
  return `M${s.x},${s.y} C${s.x + s.dx * bend},${s.y + s.dy * bend} ${to.x + ex * bend},${to.y + ey * bend} ${to.x},${to.y}`;
}

/**
 * 두 카드를 잇는 곡선을 고릅니다. 저장된 면에서 휘는 정도를 먼저 바꿔 보고,
 * 그래도 다른 카드를 가로지르면 한쪽씩 다른 면을 시도합니다. 그룹은 가려도 괜찮습니다.
 */
export function routeEdge(a: CanvasNode, b: CanvasNode, edge: Pick<CanvasEdge, 'fromSide' | 'toSide'>, nodes: readonly CanvasNode[]): EdgePath {
  const [autoFrom, autoTo] = bestSides(a, b);
  const fromSide = edge.fromSide ?? autoFrom;
  const toSide = edge.toSide ?? autoTo;
  const obstacles = nodes.filter((n) => n.type !== 'group' && n.id !== a.id && n.id !== b.id && !contains(n, a) && !contains(n, b));
  let best: { curve: Curve; from: Side; to: Side } | undefined;
  let fewest = Infinity;

  function route(from: Side, to: Side, thorough: boolean): EdgePath | undefined {
    const start = anchor(a, from),
      end = anchor(b, to);
    const span = Math.hypot(start.x - end.x, start.y - end.y);
    if (span < 1) {
      if (from !== to) return;
      const { x, y, dx, dy } = start;
      return toPath([start, { x: x + 64 * dx - 36 * dy, y: y + 64 * dy + 36 * dx }, { x: x + 64 * dx + 36 * dy, y: y + 64 * dy - 36 * dx }, end], from, to);
    }
    const normal = Math.min(220, span * 0.45);
    const short = Math.min(8, span * 0.18);
    const long = Math.min(920, span * 0.9);
    const bends = thorough
      ? [
          [normal, normal],
          [short, short],
          [normal, short],
          [short, normal],
          [long, long],
        ]
      : [
          [normal, normal],
          [short, short],
          [long, long],
        ];
    for (const [u, v] of bends) {
      const curve: Curve = [start, { x: start.x + start.dx * u, y: start.y + start.dy * u }, { x: end.x + end.dx * v, y: end.y + end.dy * v }, end];
      let hits = 0;
      for (const node of obstacles) {
        if (!intersects(curve, node, 3)) continue;
        hits += 1;
        if (hits >= fewest) break;
      }
      if (hits === 0) return toPath(curve, from, to);
      if (hits < fewest) {
        best = { curve, from, to };
        fewest = hits;
      }
    }
  }

  const direct = route(fromSide, toSide, true);
  if (direct) return direct;
  // 사용자가 면을 직접 정한 연결은 그 면을 지킵니다.
  if (!edge.fromSide || !edge.toSide) {
    const others = SIDES.flatMap((f) => SIDES.map((t) => ({ f, t })))
      .filter(({ f, t }) => (edge.fromSide ? f === edge.fromSide : true) && (edge.toSide ? t === edge.toSide : true) && (f !== fromSide || t !== toSide))
      .map(({ f, t }) => {
        const p = anchor(a, f),
          q = anchor(b, t);
        return { f, t, d: Math.hypot(q.x - p.x, q.y - p.y) };
      })
      .sort((x, y) => x.d - y.d);
    for (const { f, t } of others.slice(0, 6)) {
      const clear = route(f, t, false);
      if (clear) return clear;
    }
  }
  if (best) return toPath(best.curve, best.from, best.to);
  const s = anchor(a, fromSide),
    e = anchor(b, toSide);
  return toPath([s, s, e, e], fromSide, toSide);
}

/** 곡선 위의 한 점(0~1) */
export function pointOnPath(d: string, t: number): Point {
  const nums = d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)?.map(Number) ?? [];
  if (nums.length < 8) return { x: nums[0] ?? 0, y: nums[1] ?? 0 };
  const [ax, ay, px, py, qx, qy, bx, by] = nums;
  const u = 1 - t;
  return {
    x: u * u * u * ax + 3 * u * u * t * px + 3 * u * t * t * qx + t * t * t * bx,
    y: u * u * u * ay + 3 * u * u * t * py + 3 * u * t * t * qy + t * t * t * by,
  };
}

const inside = (a: Box, b: Box) => a !== b && b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;

/**
 * 그리는 순서를 정합니다. 그룹과, 그룹을 품은 카드는 뒤에 깔고 연결선 아래에 둡니다.
 * 다른 카드를 품은 카드는 품긴 카드보다 먼저 그려서 안쪽 카드가 가려지지 않게 합니다.
 * 파일 안의 순서는 같은 깊이끼리만 지킵니다.
 */
export function stackNodes<T extends CanvasNodeLike>(nodes: readonly T[]): { back: T[]; front: T[] } {
  const groups = nodes.filter((n) => n.type === 'group');
  const depth = new Map<T, number>();
  for (const n of nodes) depth.set(n, nodes.reduce((d, m) => d + (inside(m, n) ? 1 : 0), 0));
  const backdrop = (n: T) => n.type === 'group' || groups.some((g) => inside(n, g));
  const order = (list: T[]) => list.map((n, i) => ({ n, i })).sort((a, b) => depth.get(a.n)! - depth.get(b.n)! || a.i - b.i).map((x) => x.n);
  return { back: order(nodes.filter(backdrop)), front: order(nodes.filter((n) => !backdrop(n))) };
}
type CanvasNodeLike = Box & { type: string; id: string };

/** 그룹으로 그린 도해를 품은 카드는, 글이 도해와 겹치지 않도록 아래쪽에 비워 둘 높이를 돌려줍니다. */
export function diagramInsets(nodes: readonly CanvasNodeLike[]): Map<string, number> {
  const groups = nodes.filter((n) => n.type === 'group');
  const out = new Map<string, number>();
  for (const n of nodes) {
    if (n.type === 'group') continue;
    let inset = 0;
    for (const g of groups) if (g.x >= n.x && g.x + g.width <= n.x + n.width && g.y > n.y && g.y + g.height <= n.y + n.height) inset = Math.max(inset, n.y + n.height - g.y);
    if (inset) out.set(n.id, inset);
  }
  return out;
}
