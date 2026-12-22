import { describe, expect, it } from 'vitest';
import { contains, growSections, sectionAt, type CanvasNode } from '../src';

const card = (id: string, x: number, y: number): CanvasNode => ({ id, type: 'text', text: id, x, y, width: 100, height: 60 });
const section = (id: string, x: number, y: number, width: number, height: number): CanvasNode => ({ id, type: 'group', label: id, x, y, width, height });
const at = (nodes: CanvasNode[], id: string) => nodes.find((n) => n.id === id)!;

describe('섹션', () => {
  it('카드 가운데가 든 가장 작은 섹션을 찾고, 함께 옮기는 섹션은 뺀다', () => {
    const nodes = [section('out', 0, 0, 1000, 1000), section('in', 100, 100, 300, 300)];
    expect(sectionAt(nodes, card('a', 150, 150), new Set())?.id).toBe('in');
    expect(sectionAt(nodes, card('a', 150, 150), new Set(['in']))?.id).toBe('out');
    expect(sectionAt(nodes, card('a', 2000, 0), new Set())).toBeUndefined();
  });
  it('걸쳐 놓은 카드가 들어가게 늘리고, 바깥 섹션도 함께 늘린다', () => {
    const nodes = [section('out', 0, 0, 420, 420), section('in', 20, 20, 380, 380), card('a', 340, 100)];
    const out = growSections(nodes, new Set(['a']));
    expect(contains(at(out, 'in'), at(out, 'a'))).toBe(true);
    expect(contains(at(out, 'out'), at(out, 'in'))).toBe(true);
    expect(at(out, 'a')).toBe(nodes[2]);
  });
  it('가운데가 밖에 있거나 이미 쏙 들어 있으면 아무것도 바꾸지 않는다', () => {
    const nodes = [section('s', 0, 0, 400, 400), card('gone', 380, 0), card('fine', 100, 100)];
    expect(growSections(nodes, new Set(['gone', 'fine']))).toBe(nodes);
  });
  it('섹션째 옮긴 카드 때문에 다른 섹션이 늘어나지 않는다', () => {
    const nodes = [section('big', 0, 0, 300, 300), section('s', 200, 200, 300, 300), card('a', 220, 220)];
    expect(growSections(nodes, new Set(['s', 'a']))).toBe(nodes);
  });
});
