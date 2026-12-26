import { describe, expect, it } from 'vitest';
import { boundsOf, branchOf, colorBranches, emptyCanvas, foldedNodes, forSharing, fromOutline, layoutTree, linkTree, outlineRows, overlaps, packCanvas, parseCanvas, routeEdge, runAgentTool, serializeCanvas, styleNode, tidyNew, toOutline, unpackCanvas, type CanvasData, type CanvasNode, type LayoutMode } from '../src';

const card = (id: string, x = 0, y = 0, size = { width: 200, height: 60 }): CanvasNode => ({ id, type: 'text', text: id, x, y, ...size });
const link = (a: string, b: string) => ({ id: `${a}-${b}`, fromNode: a, toNode: b });
const tree: CanvasData = {
  nodes: [card('root', 100, 100), ...'abcdefgh'.split('').map((id) => card(id))],
  edges: [link('root', 'a'), link('root', 'b'), link('root', 'c'), link('a', 'd'), link('a', 'e'), link('b', 'f'), link('c', 'g'), link('g', 'h'), link('h', 'root')],
};
const at = (doc: CanvasData, id: string) => doc.nodes.find((n) => n.id === id)!;

describe('자동 배치', () => {
  it('새로 만든 카드만 놓고, 있던 카드는 그대로 두고, 겹치지 않는다', () => {
    const old = [card('m1', 0, 0), card('m2', 260, 60)];
    const doc: CanvasData = { nodes: [...old, card('n', 0, -40), card('n1', 10, 0), card('n2', 20, 0)], edges: [link('n', 'n1'), link('n', 'n2')] };
    const out = tidyNew(doc, ['n', 'n1', 'n2']);
    expect(out.nodes.slice(0, 2)).toEqual(old);
    for (const a of out.nodes) for (const b of out.nodes) if (a.id < b.id) expect(overlaps(a, b), `${a.id} ${b.id}`).toBe(false);
  });
  it.each<LayoutMode>(['mindmap', 'right', 'down', 'radial'])('%s: 카드가 겹치지 않고 뿌리는 제자리에 있다', (mode) => {
    const out = layoutTree(tree, mode, ['root']);
    expect(at(out, 'root')).toMatchObject({ x: 100, y: 100 });
    expect(out.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
    for (const a of out.nodes) for (const b of out.nodes) if (a.id < b.id) expect(overlaps(a, b), `${a.id} ${b.id}`).toBe(false);
  });
  it('간격을 고르면 그만큼 벌어지고, 좁게 해도 겹치지 않는다', () => {
    for (const mode of ['mindmap', 'right', 'down', 'radial'] as const) {
      const size = (['tight', 'normal', 'wide'] as const).map((gap) => {
        const out = layoutTree(tree, mode, ['root'], gap);
        for (const a of out.nodes) for (const b of out.nodes) if (a.id < b.id) expect(overlaps(a, b), `${mode} ${gap} ${a.id} ${b.id}`).toBe(false);
        const box = boundsOf(out.nodes)!;
        return box.width + box.height;
      });
      expect(size[0]).toBeLessThan(size[1]);
      expect(size[1]).toBeLessThan(size[2]);
    }
  });
  it('가지 하나만 정리하면 뿌리로 돌아가는 연결이 있어도 나머지는 그대로다', () => {
    const out = layoutTree(tree, 'right', ['c']);
    for (const id of ['root', 'a', 'b', 'd', 'e', 'f']) expect(at(out, id)).toBe(at(tree, id));
    expect(at(out, 'h').x).toBeGreaterThan(at(out, 'g').x);
  });
  it('뿌리가 여럿이어도 겹치지 않고, 연결 없는 메모는 옮기지 않는다', () => {
    const doc: CanvasData = { nodes: [card('r1'), card('x'), card('y'), card('r2', 0, 10), card('z'), card('memo', 5, 5)], edges: [link('r1', 'x'), link('r1', 'y'), link('r2', 'z')] };
    const out = layoutTree(doc, 'right');
    expect(at(out, 'memo')).toMatchObject({ x: 5, y: 5 });
    const moved = out.nodes.filter((n) => n.id !== 'memo');
    for (const a of moved) for (const b of moved) if (a.id < b.id) expect(overlaps(a, b)).toBe(false);
  });
  it('마인드맵은 가지를 양쪽으로 나눈다', () => {
    const out = layoutTree(tree, 'mindmap', ['root']);
    const xs = ['a', 'b', 'c'].map((id) => at(out, id).x);
    expect(Math.min(...xs)).toBeLessThan(100);
    expect(Math.max(...xs)).toBeGreaterThan(100);
  });
  it('가지마다 색을 입힌다', () => {
    const out = colorBranches(tree, 'root');
    expect(at(out, 'root').color).toBeUndefined();
    expect(at(out, 'a').color).toBe(at(out, 'd').color);
    expect(at(out, 'a').color).not.toBe(at(out, 'b').color);
  });
});

describe('가지 접기', () => {
  it('접은 카드의 아래만 숨기고, 돌아오는 연결이 있어도 접은 카드는 남는다', () => {
    const doc = { ...tree, nodes: tree.nodes.map((n) => (n.id === 'a' ? { ...n, branchFolded: true } : n)) };
    const { hidden, counts } = foldedNodes(doc);
    expect([...hidden].sort()).toEqual(['d', 'e']);
    expect(counts.get('a')).toBe(2);
  });
  it('뿌리로 돌아가는 연결이 있는 가지를 접어도 뿌리는 숨지 않는다', () => {
    const doc = { ...tree, nodes: tree.nodes.map((n) => (n.id === 'g' ? { ...n, branchFolded: true } : n)) };
    expect([...foldedNodes(doc).hidden]).toEqual(['h']);
  });
});

describe('부모와 자식', () => {
  it('처음 연결된 쪽이 부모이고, 나머지 연결과 돌아가는 연결은 참조가 된다', () => {
    const { up, down } = linkTree({ ...tree, edges: [...tree.edges, link('b', 'd'), link('a', 'a')] });
    expect(up.get('d')?.fromNode).toBe('a');
    expect(up.has('root')).toBe(false);
    expect(down.get('b')?.map((l) => [l.edge.toNode, l.ref])).toEqual([['f', false], ['d', true]]);
    expect(down.get('h')?.map((l) => l.ref)).toEqual([true]);
  });
  it('서로만 가리키는 카드에서도 끝난다', () => {
    const t = linkTree({ nodes: [card('x'), card('y')], edges: [link('x', 'y'), link('y', 'x')] });
    expect([...branchOf(t, 'x')]).toEqual(['y']);
    expect([...branchOf(t, 'y')]).toEqual([]);
  });
});

describe('선 모양', () => {
  const a = card('a'),
    b = card('b', 400, 200),
    wall = card('wall', 280, 60, { width: 60, height: 200 });
  it('직각 선은 가로와 세로로만 간다', () => {
    const p = routeEdge(a, b, { fromSide: 'right', toSide: 'left', styleAttributes: { pathfindingMethod: 'square' } }, [a, b]);
    expect(p.d).toMatch(/^M200,30 L/);
    expect(p.d).toMatch(/L400,230$/);
    expect(p.d).toContain('Q');
  });
  it('직선은 화살촉이 선을 따라 돈다', () => {
    const p = routeEdge(a, b, { styleAttributes: { pathfindingMethod: 'direct' } }, [a, b, wall]);
    expect(p.d).not.toContain('C');
    expect(Math.hypot(p.toDir.x, p.toDir.y)).toBeCloseTo(1);
    expect(p.toDir.y).toBeGreaterThan(0);
  });
});

describe('개요', () => {
  it('목록을 지도로, 지도를 다시 목록으로 바꾼다', () => {
    const src = '- HTTP\n  - 메시지\n    - 헤더\n  - URL\n';
    const doc = fromOutline(src)!;
    expect(doc.nodes).toHaveLength(4);
    expect(doc.edges).toHaveLength(3);
    expect(toOutline(doc)).toBe(src);
  });
  it('구조가 없는 글은 바꾸지 않는다', () => expect(fromOutline('그냥 한 줄')).toBeUndefined());
});

describe('개요 보기의 줄', () => {
  const show = (doc: CanvasData) => outlineRows(doc).map((r) => '-'.repeat(r.depth) + (r.ref ? '>' : '') + r.node.id);
  it('연결을 따라 들여 쓰고, 두 번째 부모와 돌아가는 연결은 참조 줄로 둔다', () => {
    expect(show({ ...tree, edges: [...tree.edges, link('b', 'd')] })).toEqual(['root', '-a', '--d', '--e', '-b', '--f', '-->d', '-c', '--g', '---h', '---->root']);
  });
  it('접은 가지는 건너뛰고 숨은 수를 센다', () => {
    const rows = outlineRows({ ...tree, nodes: tree.nodes.map((n) => (n.id === 'c' ? { ...n, branchFolded: true } : n)) });
    expect(rows.at(-1)).toMatchObject({ key: 'c', kids: true, hidden: 2 });
  });
  it('카드는 빠짐없이 한 번씩 나오고, 이어지지 않은 섹션은 나오지 않는다', () => {
    const doc: CanvasData = { nodes: [card('x'), card('y'), card('memo', 0, 99), { id: 's', type: 'group', x: 0, y: 0, width: 9, height: 9 }], edges: [link('x', 'y'), link('y', 'x')] };
    expect(show(doc)).toEqual(['x', '-y', '-->x', 'memo']);
  });
});

describe('공유 링크', () => {
  it('한글과 꾸밈까지 그대로 돌아온다', async () => {
    const doc = { nodes: [styleNode({ ...card('a'), text: '안녕 👋' } as CanvasNode, { border: 'invisible', font: 'hand' })], edges: [] };
    const packed = await packCanvas(doc, '제목');
    expect(packed).toMatch(/^[\w-]+$/);
    const back = await unpackCanvas(packed);
    expect(back.title).toBe('제목');
    expect(back.canvas).toEqual(doc);
  });
  it('내 컴퓨터에만 있는 파일은 빼고 몇 장인지 알린다', () => {
    const { doc, dropped } = forSharing({ nodes: [card('a'), { id: 'f', type: 'file', file: 'a.png', x: 0, y: 0, width: 1, height: 1 }], edges: [link('a', 'f')] });
    expect(dropped).toBe(1);
    expect(doc.edges).toHaveLength(0);
  });
});

describe('AI 도구', () => {
  it('ref로 이은 카드를 한 번에 만든다', () => {
    const r = runAgentTool(emptyCanvas(), 'add_cards', { cards: [{ ref: 'r', text: '## 뿌리' }, { text: '가지', parent: 'r', edge_label: '다음', color: '4' }, { text: '메모', kind: 'text' }] });
    expect(r.error).toBeUndefined();
    expect(r.doc.nodes).toHaveLength(3);
    expect(r.doc.edges[0]).toMatchObject({ fromNode: r.touched[0], toNode: r.touched[1], label: '다음', color: '4' });
    expect(r.doc.nodes[2].styleAttributes).toEqual({ border: 'invisible', font: 'hand' });
  });
  it.each([
    ['add_cards', {}],
    ['add_cards', { cards: 'x' }],
    ['add_cards', { cards: [{ url: 'javascript:alert(1)' }] }],
    ['update_cards', { cards: [{ id: '없음', text: 'x' }] }],
    ['delete_cards', { ids: ['없음'] }],
    ['connect_cards', { links: [{ from: 'root', to: 'root' }] }],
    ['arrange', { mode: 'x' }],
    ['없는도구', null],
  ])('%s: 잘못된 값이면 문서를 바꾸지 않고 오류를 돌려준다', (name, input) => {
    const r = runAgentTool(tree, name, input);
    expect(r.error).toBe(true);
    expect(r.doc).toBe(tree);
  });
  it('고치고 잇고 선 모양을 바꾼다', () => {
    let doc = runAgentTool(tree, 'update_cards', { cards: [{ id: 'a', text: '새 글', kind: 'diamond', color: '1', x: NaN }] }).doc;
    expect(at(doc, 'a')).toMatchObject({ text: '새 글', color: '1', styleAttributes: { shape: 'diamond' } });
    doc = runAgentTool(doc, 'connect_cards', { links: [{ from: 'd', to: 'e', shape: 'elbow', arrow: 'both' }] }).doc;
    expect(doc.edges.at(-1)).toMatchObject({ fromEnd: 'arrow', styleAttributes: { pathfindingMethod: 'square' } });
    doc = runAgentTool(doc, 'style_lines', { shape: 'curve' }).doc;
    expect(doc.edges.every((e) => !e.styleAttributes)).toBe(true);
    expect(parseCanvas(serializeCanvas(doc)).warnings).toEqual([]);
  });
});
