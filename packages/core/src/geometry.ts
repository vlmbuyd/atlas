import { isInk } from './style';
import type { Box, CanvasEdge, CanvasNode, Point, Side } from './types';

type Curve = [Point, Point, Point, Point];
/** fromDir, toDir는 선이 카드로 들어가는 방향(길이 1). 화살촉을 이 방향으로 돌립니다. */
export type EdgePath = { d: string; mid: Point; from: Point; to: Point; fromSide: Side; toSide: Side; fromDir: Point; toDir: Point };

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
    fromDir: inward(fromSide),
    toDir: inward(toSide),
  };
}

const inward = (side: Side): Point => ({ x: -DIRECTIONS[side][0], y: -DIRECTIONS[side][1] });

/** 두 면을 곧게 잇는 선 */
function straight(a: Box, b: Box, fromSide: Side, toSide: Side): EdgePath {
  const s = anchor(a, fromSide),
    e = anchor(b, toSide);
  const len = Math.hypot(e.x - s.x, e.y - s.y) || 1;
  const dir = { x: (e.x - s.x) / len, y: (e.y - s.y) / len };
  return { d: `M${s.x},${s.y} L${e.x},${e.y}`, mid: half(s, e), from: { x: s.x, y: s.y }, to: { x: e.x, y: e.y }, fromSide, toSide, fromDir: { x: -dir.x, y: -dir.y }, toDir: dir };
}

const STUB = 28;
const CORNER = 14;

/** 겹치거나 한 줄로 이어지는 점을 덜어 냅니다. */
function tidy(points: Point[]) {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    const prev = out[out.length - 2];
    if (prev && last && ((Math.abs(prev.x - last.x) < 0.5 && Math.abs(last.x - p.x) < 0.5) || (Math.abs(prev.y - last.y) < 0.5 && Math.abs(last.y - p.y) < 0.5))) out.pop();
    out.push(p);
  }
  return out;
}

/** 꺾이는 곳을 둥글린 직각 선의 경로 */
export function roundedPath(points: readonly Point[], radius = CORNER) {
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      p = points[i],
      b = points[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y),
      lb = Math.hypot(b.x - p.x, b.y - p.y);
    const r = Math.min(radius, la / 2, lb / 2);
    if (r < 0.5) {
      d += ` L${p.x},${p.y}`;
      continue;
    }
    d += ` L${p.x + ((a.x - p.x) / la) * r},${p.y + ((a.y - p.y) / la) * r} Q${p.x},${p.y} ${p.x + ((b.x - p.x) / lb) * r},${p.y + ((b.y - p.y) / lb) * r}`;
  }
  const end = points[points.length - 1];
  return d + ` L${end.x},${end.y}`;
}

function halfway(points: readonly Point[]): Point {
  const lens = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = lens.reduce((s, l) => s + l, 0) / 2;
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i]) {
      const t = lens[i] ? left / lens[i] : 0;
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t };
    }
    left -= lens[i];
  }
  return points[0];
}

/**
 * 직각으로 꺾이는 선. 꺾는 자리를 바꾼 후보를 몇 개 만들고,
 * 카드를 덜 지나가고 덜 꺾이고 짧은 것을 고릅니다.
 */
function elbow(a: Box, b: Box, fromSide: Side, toSide: Side, obstacles: readonly Box[]): EdgePath & { cost: number } {
  const s = anchor(a, fromSide),
    e = anchor(b, toSide);
  // 두 카드가 가까우면 뻗는 길이도 줄여서 선이 되돌아가지 않게 합니다.
  const facing = OPPOSITE[fromSide] === toSide;
  const room = facing ? (e.x - s.x) * s.dx + (e.y - s.y) * s.dy : Infinity;
  const stub = room > 0 ? Math.min(STUB, room / 2) : STUB;
  const p = { x: s.x + s.dx * stub, y: s.y + s.dy * stub },
    q = { x: e.x + e.dx * stub, y: e.y + e.dy * stub };
  const xs = [(p.x + q.x) / 2, Math.min(a.x, b.x) - STUB, Math.max(a.x + a.width, b.x + b.width) + STUB];
  const ys = [(p.y + q.y) / 2, Math.min(a.y, b.y) - STUB, Math.max(a.y + a.height, b.y + b.height) + STUB];
  // 길이가 같으면 앞의 것을 고르므로, 두 카드의 가운데에서 꺾는 길을 먼저 둡니다.
  const routes: Point[][] = [
    ...xs.map((x) => [
      { x, y: p.y },
      { x, y: q.y },
    ]),
    ...ys.map((y) => [
      { x: p.x, y },
      { x: q.x, y },
    ]),
    [{ x: p.x, y: q.y }],
    [{ x: q.x, y: p.y }],
  ];
  let best: Point[] = [];
  let low = Infinity;
  for (const middle of routes) {
    const points = tidy([{ x: s.x, y: s.y }, p, ...middle, q, { x: e.x, y: e.y }]);
    let cost = points.length * 30;
    for (let i = 1; i < points.length; i++) {
      const u = points[i - 1],
        v = points[i];
      cost += Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
      const seg = { x: Math.min(u.x, v.x), y: Math.min(u.y, v.y), width: Math.abs(u.x - v.x) || 0.1, height: Math.abs(u.y - v.y) || 0.1 };
      for (const box of obstacles) if (overlaps(seg, box)) cost += 2000;
      // 양 끝 카드의 안쪽을 지나거나 왔던 길을 되돌아가는 선은 피합니다.
      for (const box of [a, b]) if (overlaps(seg, { x: box.x + 1, y: box.y + 1, width: box.width - 2, height: box.height - 2 })) cost += 4000;
      const w = points[i + 1];
      if (w && (v.x - u.x) * (w.x - v.x) + (v.y - u.y) * (w.y - v.y) < 0) cost += 3000;
    }
    if (cost < low) {
      low = cost;
      best = points;
    }
  }
  return { d: roundedPath(best), mid: halfway(best), from: best[0], to: best[best.length - 1], fromSide, toSide, fromDir: inward(fromSide), toDir: inward(toSide), cost: low };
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
 * 두 카드를 잇는 선을 고릅니다. 기본은 곡선이고, 연결의 pathfindingMethod에 따라 직각이나 직선으로 그립니다.
 * 곡선은 저장된 면에서 휘는 정도를 먼저 바꿔 보고,
 * 그래도 다른 카드를 가로지르면 한쪽씩 다른 면을 시도합니다. 그룹은 가려도 괜찮습니다.
 */
export function routeEdge(a: CanvasNode, b: CanvasNode, edge: Pick<CanvasEdge, 'fromSide' | 'toSide' | 'styleAttributes'>, nodes: readonly CanvasNode[]): EdgePath {
  const [autoFrom, autoTo] = bestSides(a, b);
  const fromSide = edge.fromSide ?? autoFrom;
  const toSide = edge.toSide ?? autoTo;
  const method = edge.styleAttributes?.pathfindingMethod;
  if (method === 'direct') return straight(a, b, fromSide, toSide);
  const obstacles = nodes.filter((n) => n.type !== 'group' && !isInk(n) && n.id !== a.id && n.id !== b.id && !contains(n, a) && !contains(n, b));
  if (method === 'square') {
    if (edge.fromSide && edge.toSide) return elbow(a, b, fromSide, toSide, obstacles);
    const options = SIDES.flatMap((f) => SIDES.map((t) => [f, t] as const)).filter(([f, t]) => (!edge.fromSide || f === edge.fromSide) && (!edge.toSide || t === edge.toSide));
    return options.map(([f, t]) => elbow(a, b, f, t, obstacles)).reduce((x, y) => (y.cost < x.cost ? y : x));
  }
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
