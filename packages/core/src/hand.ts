import type { Point } from './types';

/**
 * 손으로 그은 듯한 선. 블로그의 낙서와 같은 결을 지도의 선과 화살표에만 살짝 얹습니다.
 * 필터나 그림 파일 없이 경로만 바꾸므로 확대해도 선명하고, 이미지로 내보내도 화면과 똑같이 나옵니다.
 * 씨앗(seed)이 같으면 언제나 같은 모양이라 화면을 다시 그려도 선이 떨리지 않습니다.
 */

/** 글자열로 정하는 0 이상 1 미만의 수. 같은 글자열이면 늘 같은 차례로 나옵니다. */
export function handSeed(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

type Curve = readonly [Point, Point, Point, Point];
const at = ([a, p, q, b]: Curve, t: number): Point => {
  const u = 1 - t;
  const f = (k: 'x' | 'y') => u ** 3 * a[k] + 3 * u * u * t * p[k] + 3 * u * t * t * q[k] + t ** 3 * b[k];
  return { x: f('x'), y: f('y') };
};
const slope = ([a, p, q, b]: Curve, t: number): Point => {
  const u = 1 - t;
  const f = (k: 'x' | 'y') => 3 * u * u * (p[k] - a[k]) + 6 * u * t * (q[k] - p[k]) + 3 * t * t * (b[k] - q[k]);
  return { x: f('x'), y: f('y') };
};
const n = (v: number) => String(Math.round(v * 10) / 10);

/** 곡선 하나를 몇 토막으로 나누고 마디를 옆으로 조금씩 밀어냅니다. 두 끝은 제자리에 두어 카드에서 떨어지지 않습니다. */
function sway(curve: Curve, random: () => number) {
  const [a, p, q, b] = curve;
  const length = (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(p.x - a.x, p.y - a.y) + Math.hypot(q.x - p.x, q.y - p.y) + Math.hypot(b.x - q.x, b.y - q.y)) / 2;
  const end = ` ${n(b.x)},${n(b.y)}`;
  if (length < 24) return `C${n(p.x)},${n(p.y)} ${n(q.x)},${n(q.y)}${end}`;
  const parts = Math.max(2, Math.min(6, Math.round(length / 80)));
  const amount = Math.min(9, 0.7 + length * 0.0075);
  // 번갈아 밀어야 한쪽으로 휘지 않고, 크기는 들쭉날쭉해야 손으로 그은 것처럼 보입니다.
  let side = random() < 0.5 ? 1 : -1;
  const off = Array.from({ length: parts + 1 }, (_, i) => {
    if (i === 0 || i === parts) return 0;
    side = random() < 0.75 ? -side : side;
    return side * amount * (0.35 + 0.65 * random());
  });
  const knots = off.map((v, i) => {
    const point = at(curve, i / parts),
      go = slope(curve, i / parts);
    const fast = Math.hypot(go.x, go.y) || 1;
    const across = { x: -go.y / fast, y: go.x / fast };
    // 밀어낸 만큼 나아가는 방향도 함께 돌려야 마디에서 꺾이지 않습니다.
    const turn = ((off[Math.min(parts, i + 1)] - off[Math.max(0, i - 1)]) * parts) / 2;
    return { x: point.x + across.x * v, y: point.y + across.y * v, go: { x: go.x + across.x * turn, y: go.y + across.y * turn } };
  });
  const k = 1 / (3 * parts);
  let d = '';
  for (let i = 1; i <= parts; i++) {
    const s = knots[i - 1],
      e = knots[i];
    d += `C${n(s.x + s.go.x * k)},${n(s.y + s.go.y * k)} ${n(e.x - e.go.x * k)},${n(e.y - e.go.y * k)} ${n(e.x)},${n(e.y)} `;
  }
  return d.trimEnd();
}

const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** routeEdge가 만든 경로(M, L, Q, C)를 손으로 그은 선으로 바꿉니다. 직각 선의 모서리는 그대로 두어 꺾이는 자리가 또렷합니다. */
export function handPath(d: string, seed: string): string {
  const random = handSeed(seed);
  let out = '';
  let here: Point = { x: 0, y: 0 };
  for (const [, command, rest] of d.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const to = { x: v[v.length - 2], y: v[v.length - 1] };
    if (command === 'M') out += `M${n(to.x)},${n(to.y)}`;
    else if (command === 'Q') out += ` Q${n(v[0])},${n(v[1])} ${n(to.x)},${n(to.y)}`;
    else if (command === 'L') out += ' ' + sway([here, mix(here, to, 1 / 3), mix(here, to, 2 / 3), to], random);
    else out += ' ' + sway([here, { x: v[0], y: v[1] }, { x: v[2], y: v[3] }, to], random);
    here = to;
  }
  return out;
}

/** 두 획으로 그린 화살촉. 한쪽 획이 조금 더 길고 둘 다 살짝 휘어 있습니다. dir는 선이 카드로 들어가는 방향(길이 1) */
export function handArrow(tip: Point, dir: Point, size: number, seed: string): string {
  const random = handSeed(seed + '>');
  const barb = (side: 1 | -1, long: number) => {
    const back = size * long,
      wide = side * size * (0.5 + 0.12 * random());
    const end = { x: tip.x - dir.x * back - dir.y * wide, y: tip.y - dir.y * back + dir.x * wide };
    const bow = side * size * 0.1;
    const middle = mix(tip, end, 0.5);
    return { end, bend: { x: middle.x + dir.x * size * 0.06 - dir.y * bow, y: middle.y + dir.y * size * 0.06 + dir.x * bow } };
  };
  const first = random() < 0.5 ? 1 : -1;
  const a = barb(first, 1.08 + 0.12 * random()),
    b = barb(first === 1 ? -1 : 1, 0.88 + 0.1 * random());
  return `M${n(a.end.x)},${n(a.end.y)} Q${n(a.bend.x)},${n(a.bend.y)} ${n(tip.x)},${n(tip.y)} Q${n(b.bend.x)},${n(b.bend.y)} ${n(b.end.x)},${n(b.end.y)}`;
}

/** 카드 모서리의 갈래. 모서리마다 둥글기가 조금씩 다른 네 가지 가운데 하나를 id로 고릅니다. */
export const handCorner = (id: string) => Math.floor(handSeed(id)() * 4);
