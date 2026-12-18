import { describe, expect, it } from 'vitest';
import { diagramInsets, stackNodes } from '../src';

const box = (id: string, type: string, x: number, y: number, width: number, height: number) => ({ id, type, x, y, width, height });

describe('stackNodes', () => {
  it('그룹을 품은 카드는 뒤에 깔고, 품긴 카드는 바깥 카드보다 나중에 그립니다', () => {
    const inner = box('inner', 'text', 320, 20, 40, 40);
    const outer = box('outer', 'text', 300, 0, 200, 200);
    const diagram = box('diagram', 'group', 10, 120, 100, 60);
    const holder = box('holder', 'text', 0, 100, 200, 100);
    const { back, front } = stackNodes([inner, diagram, holder, outer]);
    expect(back.map((n) => n.id)).toEqual(['holder', 'diagram']);
    expect(front.map((n) => n.id)).toEqual(['outer', 'inner']);
  });
});

describe('diagramInsets', () => {
  it('도해의 윗면부터 카드 아래까지를 비워 둡니다', () => {
    const insets = diagramInsets([box('card', 'text', 0, 0, 200, 200), box('g', 'group', 10, 120, 100, 60)]);
    expect(insets.get('card')).toBe(80);
  });
});
