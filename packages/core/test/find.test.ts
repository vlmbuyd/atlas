import { describe, expect, it } from 'vitest';
import { findCards, replaceText, type CanvasData, type CanvasNode } from '../src';

const card = (id: string, text: string, y = 0): CanvasNode => ({ id, type: 'text', text, x: 0, y, width: 200, height: 60 });
const doc: CanvasData = {
  nodes: [
    card('b', 'http 둘', 300),
    card('a', 'HTTP (1.1)', 0),
    card('c', '관계없음', 100),
    { id: 's', type: 'group', label: 'HTTP 이야기', x: 0, y: 0, width: 900, height: 900 },
    { id: 'l', type: 'link', url: 'http://a.b', x: 0, y: 900, width: 9, height: 9 },
  ],
  edges: [{ id: 'e', fromNode: 'c', toNode: 'b' }],
};

describe('찾아 바꾸기', () => {
  it('접은 가지까지 읽는 순서로 찾는다', () => {
    const folded = { ...doc, nodes: doc.nodes.map((n) => (n.id === 'c' ? { ...n, branchFolded: true } : n)) };
    expect(findCards(folded, 'http').map((n) => n.id)).toEqual(['a', 'b', 'l', 's']);
    expect(findCards(doc, '  ')).toEqual([]);
  });
  it('특수 문자를 글자 그대로 다루고, 링크 주소는 건드리지 않는다', () => {
    expect(findCards(doc, '(1.1)').map((n) => n.id)).toEqual(['a']);
    const r = replaceText(doc, new Set(['a', 'b', 's', 'l']), 'HTTP', '$& 웹');
    expect(r.changed).toEqual(['b', 'a', 's']);
    expect(r.doc.nodes.map((n) => (n.type === 'text' ? n.text : n.type === 'group' ? n.label : n.type === 'link' ? n.url : ''))).toEqual(['$& 웹 둘', '$& 웹 (1.1)', '관계없음', '$& 웹 이야기', 'http://a.b']);
    expect(replaceText(doc, new Set(['c']), 'HTTP', 'x').doc).toBe(doc);
  });
});
