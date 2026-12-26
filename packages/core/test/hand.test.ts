import { describe, expect, it } from 'vitest';
import { handArrow, handCorner, handPath, renderMarkdown, routeEdge, type CanvasNode } from '../src';

const card = (id: string, x: number, y: number): CanvasNode => ({ id, type: 'text', text: id, x, y, width: 200, height: 80 });
const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

describe('손으로 그은 선', () => {
  const a = card('a', 0, 0),
    b = card('b', 500, 260);
  for (const pathfindingMethod of [undefined, 'square', 'direct'] as const) {
    const path = routeEdge(a, b, pathfindingMethod ? { styleAttributes: { pathfindingMethod } } : {}, [a, b]);
    it(`${pathfindingMethod ?? '곡선'}: 두 끝이 카드에 그대로 닿고, 같은 id면 늘 같은 모양이다`, () => {
      const d = handPath(path.d, 'edge-1');
      const v = numbers(d);
      expect(v.every(Number.isFinite)).toBe(true);
      expect(v.slice(0, 2)).toEqual([path.from.x, path.from.y]);
      expect(v.slice(-2)).toEqual([path.to.x, path.to.y]);
      expect(handPath(path.d, 'edge-1')).toBe(d);
      expect(handPath(path.d, 'edge-2')).not.toBe(d);
    });
  }
  it('곧은 선에서 많이 벗어나지 않는다', () => {
    for (let i = 0; i < 200; i++) {
      const ys = numbers(handPath('M0,0 L900,0', 'id' + i)).filter((_, k) => k % 2);
      expect(Math.max(...ys.map(Math.abs))).toBeLessThan(16);
    }
  });
  it('아주 짧거나 길이가 없는 선도 그린다', () => {
    for (const d of ['M5,5 L5,5', 'M0,0 C0,0 0,0 0,0', 'M-1.5,2e-7 L8,0']) expect(handPath(d, 'x')).not.toMatch(/NaN|undefined/);
  });
  it('화살촉의 끝은 카드에 닿는다', () => {
    const v = numbers(handArrow({ x: 100, y: 50 }, { x: 1, y: 0 }, 14, 'edge-1'));
    expect(v.slice(4, 6)).toEqual([100, 50]);
    expect(v[0]).toBeLessThan(100);
    expect(v[8]).toBeLessThan(100);
  });
  it('모서리 갈래는 0부터 3까지 고루 나온다', () => {
    const seen = new Set(Array.from({ length: 100 }, (_, i) => handCorner('n' + i)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

it('큰 제목에만 펜 밑줄을 긋는다', () => {
  expect(renderMarkdown('# 큰 제목')).toContain('atlas-under');
  expect(renderMarkdown('## **굵은** 제목')).toContain('<strong>굵은</strong>');
  expect(renderMarkdown('# ↻')).not.toContain('atlas-under');
  expect(renderMarkdown('### 작은 제목')).not.toContain('atlas-under');
});
