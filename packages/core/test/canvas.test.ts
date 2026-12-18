import { describe, expect, it } from 'vitest';
import { bestSides, parseCanvas, renderMarkdown, routeEdge, serializeCanvas, snapMove } from '../src';

const sample = {
  nodes: [
    { id: 'a', type: 'text', text: '# 하나', x: 0, y: 0, width: 200, height: 100, color: '1' },
    { id: 'b', type: 'text', text: '둘', x: 400, y: 0, width: 200, height: 100 },
    { id: 'g', type: 'group', label: '묶음', x: -40, y: -40, width: 700, height: 200 },
  ],
  edges: [{ id: 'e', fromNode: 'a', fromSide: 'right', toNode: 'b', toSide: 'left', label: '다음' }],
  extra: { keep: true },
};

describe('parseCanvas', () => {
  it('JSON Canvas를 읽고 같은 내용으로 다시 씁니다', () => {
    const { canvas, warnings } = parseCanvas(JSON.stringify(sample));
    expect(warnings).toEqual([]);
    expect(canvas.nodes).toHaveLength(3);
    const again = parseCanvas(serializeCanvas(canvas)).canvas;
    expect(again).toEqual(canvas);
    expect((again as Record<string, unknown>).extra).toEqual({ keep: true });
  });

  it('없는 카드를 가리키는 연결은 버리고 알려 줍니다', () => {
    const { canvas, warnings } = parseCanvas({ nodes: sample.nodes, edges: [...sample.edges, { id: 'x', fromNode: 'a', toNode: 'nope' }] });
    expect(canvas.edges.map((e) => e.id)).toEqual(['e']);
    expect(warnings.length).toBe(1);
  });

  it('겹치는 ID를 새로 만듭니다', () => {
    const { canvas } = parseCanvas({ nodes: [sample.nodes[0], { ...sample.nodes[1], id: 'a' }], edges: [] });
    expect(new Set(canvas.nodes.map((n) => n.id)).size).toBe(2);
  });

  it('Obsidian처럼 탭으로 들여 씁니다', () => {
    const text = serializeCanvas(parseCanvas(sample).canvas);
    expect(text).toMatch(/^\{\n\t"nodes"/);
    expect(text.endsWith('\n')).toBe(true);
  });
});

describe('geometry', () => {
  it('마주 보는 변을 고릅니다', () => {
    const [a, b] = sample.nodes;
    expect(bestSides(a as never, b as never)).toEqual(['right', 'left']);
    const path = routeEdge(a as never, b as never, { fromSide: 'right', toSide: 'left' }, []);
    expect(path.from).toMatchObject({ x: 200, y: 50 });
    expect(path.to).toMatchObject({ x: 400, y: 50 });
  });

  it('옮길 때 다른 카드의 가장자리에 붙습니다', () => {
    const nodes = parseCanvas(sample).canvas.nodes;
    const moving = new Set(['b']);
    const { delta } = snapMove(nodes, nodes[1], moving, { x: 3, y: 4 }, 1, false);
    expect(delta.y).toBe(0);
  });
});

describe('renderMarkdown', () => {
  it('HTML을 그대로 넣지 않습니다', () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)> [링크](javascript:alert(1))');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
  });
  it('코드에 색을 입힙니다', () => {
    expect(renderMarkdown('```ts\nconst a = 1;\n```')).toContain('tk-');
  });
});
