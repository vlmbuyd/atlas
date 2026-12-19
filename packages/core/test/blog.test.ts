import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapLine, placeMap, readSeries, unplaceMap, validSlug } from '../src/blog';

const js = readFileSync(new URL('./fixtures/series-javascript.md', import.meta.url), 'utf8');

describe('시리즈 maps 목록', () => {
  it('제목과 지도 목록을 읽는다', () => {
    const s = readSeries('javascript', js);
    expect(s.title).toBe('JavaScript 기본기');
    expect(s.maps.map((m) => m.id)).toEqual(['execution-context', 'execution-steps']);
    expect(s.maps[0].note).toContain('실행 컨텍스트');
  });

  it('맨 뒤, 맨 앞, 어떤 지도 다음에 넣는다', () => {
    const m = { title: '클로저', id: 'closure' };
    expect(readSeries('j', placeMap(js, m)).maps.map((x) => x.id)).toEqual(['execution-context', 'execution-steps', 'closure']);
    expect(readSeries('j', placeMap(js, m, { at: 'start' })).maps.map((x) => x.id)).toEqual(['closure', 'execution-context', 'execution-steps']);
    expect(readSeries('j', placeMap(js, m, { after: 'execution-context' })).maps.map((x) => x.id)).toEqual(['execution-context', 'closure', 'execution-steps']);
  });

  it('머리말의 다른 줄과 본문은 그대로 둔다', () => {
    const next = placeMap(js, { title: '클로저', id: 'closure' });
    const removed = next.split('\n').filter((l) => !l.includes('id: closure')).join('\n');
    expect(removed).toBe(js);
  });

  it('같은 id는 자리를 지키며 내용만 바꾼다', () => {
    const next = placeMap(js, { title: '새 제목', note: '쉼표, 콜론: 이 있는 설명', id: 'execution-context' }, { at: 'end' });
    const s = readSeries('j', next);
    expect(s.maps.map((x) => x.id)).toEqual(['execution-context', 'execution-steps']);
    expect(s.maps[0]).toEqual({ title: '새 제목', note: '쉼표, 콜론: 이 있는 설명', id: 'execution-context' });
  });

  it('maps 가 없으면 chapters 앞에 만든다', () => {
    const md = '---\ntitle: 새 시리즈\nchapters:\n  - title: a\n---\n본문\n';
    const next = placeMap(md, { title: '지도', id: 'a-map' });
    expect(next).toBe('---\ntitle: 새 시리즈\nmaps:\n  - { title: 지도, id: a-map }\nchapters:\n  - title: a\n---\n본문\n');
    expect(unplaceMap(next, 'a-map')).toBe('---\ntitle: 새 시리즈\nmaps: []\nchapters:\n  - title: a\n---\n본문\n');
    expect(readSeries('x', placeMap('---\ntitle: x\nmaps: []\n---\n', { title: 'y', id: 'y' })).maps).toEqual([{ title: 'y', id: 'y', note: undefined }]);
  });

  it('따옴표가 필요한 값을 감싼다', () => {
    expect(mapLine({ title: "it's: 1", id: 'x' })).toBe("  - { title: 'it''s: 1', id: x }");
    expect(validSlug('a-b-1')).toBe(true);
    expect(validSlug('-a')).toBe(false);
    expect(() => placeMap(js, { title: 'x', id: 'Bad' })).toThrow();
  });
});
