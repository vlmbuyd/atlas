import { serializeCanvas } from './canvas';
import { isInk } from './style';
import type { CanvasData } from './types';

/**
 * 블로그(vlmbuyd.github.io)와 주고받는 규칙. 앱의 "블로그로 보내기"와 명령줄 도구(scripts/blog.ts)가 함께 씁니다.
 *
 * 블로그는 지도 파일을 content/maps/<id>.canvas 에 두고,
 * 어느 노트에 지도를 보여 줄지는 content/series/<시리즈>.md 머리말의 maps 목록으로 정합니다.
 */
export const BLOG = {
  owner: 'vlmbuyd',
  repo: 'vlmbuyd.github.io',
  branch: 'main',
  mapsDir: 'content/maps',
  seriesDir: 'content/series',
  site: 'https://vlmbuyd.github.io',
} as const;

/** 블로그에 올리는 커밋의 작성자. 다른 이름은 쓰지 않습니다. */
export const BLOG_AUTHOR = { name: 'vlmbuyd', email: 'vlmbuyd@users.noreply.github.com' } as const;

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
export const validSlug = (s: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);

export type BlogProblem = { level: 'block' | 'warn'; text: string };

/** 블로그의 지도 읽기는 지금 글 카드와 그룹만 받습니다. 맞지 않는 곳을 미리 찾습니다. */
export function checkForBlog(doc: CanvasData): BlogProblem[] {
  const out: BlogProblem[] = [];
  if (!doc.nodes.length) out.push({ level: 'block', text: '카드가 하나도 없어요.' });
  const ink = doc.nodes.filter(isInk).length;
  if (ink) out.push({ level: 'block', text: `펜으로 그린 것 ${ink}개는 블로그가 아직 읽지 못해요. 지우거나, 공유의 링크나 이미지로 보내 주세요.` });
  if (doc.nodes.some((n) => n.type === 'text' && !isInk(n) && n.styleAttributes && Object.keys(n.styleAttributes).length)) out.push({ level: 'warn', text: '카드 없이 쓴 글, 도형, 글꼴은 블로그에서 보통 카드로 보여요. 모습 그대로 보여 주려면 공유의 넣기 코드를 써 주세요.' });
  const other = doc.nodes.filter((n) => n.type !== 'text' && n.type !== 'group');
  if (other.length) {
    const kinds = [...new Set(other.map((n) => (n.type === 'link' ? '링크와 그림' : '파일')))].join(', ');
    out.push({ level: 'block', text: `블로그는 아직 글 카드와 그룹만 읽어요. ${kinds} 카드 ${other.length}장을 빼거나 글 카드로 바꿔 주세요.` });
  }
  const badColor = [...doc.nodes, ...doc.edges].filter((x) => x.color && !/^(?:[1-6]|#[a-f0-9]{6})$/i.test(x.color));
  if (badColor.length) out.push({ level: 'block', text: `블로그가 읽지 못하는 색이 ${badColor.length}곳에 있어요.` });
  if (doc.nodes.some((n) => n.type === 'text' && /\[\[[^\]]+\]\]/.test(n.text))) out.push({ level: 'warn', text: '[[위키 링크]]는 블로그에서 그냥 글자로 보여요.' });
  return out;
}

/** 블로그 형식에 맞게 다듬은 파일 내용 */
export function blogText(doc: CanvasData) {
  return serializeCanvas({
    ...doc,
    nodes: doc.nodes.map((n) => (n.color ? { ...n, color: n.color.toLowerCase() } : n)),
    edges: doc.edges.map((e) => (e.color ? { ...e, color: e.color.toLowerCase() } : e)),
  });
}

export const mapPath = (id: string) => `${BLOG.mapsDir}/${id}.canvas`;
export const seriesPath = (series: string) => `${BLOG.seriesDir}/${series}.md`;
/** 지도 화면 주소 */
export const mapUrl = (id: string) => `${BLOG.site}/maps/${id}/`;

// 시리즈 머리말의 maps 목록

/** 시리즈 노트에 걸린 지도 한 줄 */
export type SeriesMap = { title: string; note?: string; id: string };
export type Series = { id: string; title: string; maps: SeriesMap[] };
/** 새 지도를 목록 어디에 둘지. 맨 앞, 맨 뒤, 또는 어떤 지도 다음 */
export type Place = { at: 'start' } | { at: 'end' } | { after: string };

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const MAP_LINE = /^(\s*)-\s*(\{.*\})\s*$/;

export class BlogFormatError extends Error {}

function frontMatter(md: string) {
  const m = FENCE.exec(md);
  if (!m) throw new BlogFormatError('시리즈 파일 맨 위에 머리말(---)이 없어요.');
  return { body: m[1], start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].indexOf(m[1]) + m[1].length };
}

/** `{ title: 실행 컨텍스트, note: '그림, 설명', id: x }` 같은 한 줄짜리 YAML 맵을 읽습니다. */
function parseFlowMap(src: string): Record<string, string> {
  const s = src.trim().replace(/^\{/, '').replace(/\}$/, '');
  const out: Record<string, string> = {};
  let i = 0;
  const skip = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  while (i < s.length) {
    skip();
    const k = /^[A-Za-z_][\w-]*/.exec(s.slice(i));
    if (!k) throw new BlogFormatError(`maps 목록 한 줄을 읽지 못했어요: ${src}`);
    i += k[0].length;
    skip();
    if (s[i] !== ':') throw new BlogFormatError(`maps 목록 한 줄을 읽지 못했어요: ${src}`);
    i++;
    skip();
    let v = '';
    if (s[i] === "'" || s[i] === '"') {
      const q = s[i++];
      while (i < s.length) {
        if (s[i] === q) {
          if (q === "'" && s[i + 1] === "'") {
            v += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (q === '"' && s[i] === '\\') {
          v += s[i + 1];
          i += 2;
          continue;
        }
        v += s[i++];
      }
    } else {
      const start = i;
      while (i < s.length && s[i] !== ',') i++;
      v = s.slice(start, i).trim();
    }
    out[k[0]] = v;
    skip();
    if (s[i] === ',') i++;
  }
  return out;
}

const needsQuote = (v: string) => v === '' || /[:,{}[\]#&*!|>'"%@`]/.test(v) || v !== v.trim() || /^(?:true|false|null|~|-?\d[\d.]*)$/i.test(v);
const yamlValue = (v: string) => (needsQuote(v) ? `'${v.replace(/'/g, "''")}'` : v);

export function mapLine(m: SeriesMap, indent = '  ') {
  const parts = [`title: ${yamlValue(m.title)}`];
  if (m.note) parts.push(`note: ${yamlValue(m.note)}`);
  parts.push(`id: ${m.id}`);
  return `${indent}- { ${parts.join(', ')} }`;
}

/** maps 블록이 머리말의 몇째 줄부터 몇째 줄까지인지 찾습니다. */
function mapsBlock(lines: string[]) {
  const key = lines.findIndex((l) => /^maps:/.test(l));
  if (key < 0) return undefined;
  if (/^maps:\s*\[\s*\]\s*$/.test(lines[key])) return { key, from: key + 1, to: key + 1, inline: true };
  if (!/^maps:\s*$/.test(lines[key])) throw new BlogFormatError('maps 목록 모양이 예상과 달라요. 한 줄에 지도 하나씩 적힌 목록만 고칠 수 있어요.');
  let to = key + 1;
  while (to < lines.length && (/^\s+\S/.test(lines[to]) || lines[to].trim() === '')) to++;
  while (to > key + 1 && lines[to - 1].trim() === '') to--;
  for (let i = key + 1; i < to; i++) if (!MAP_LINE.test(lines[i])) throw new BlogFormatError('maps 목록에 한 줄짜리가 아닌 항목이 있어요. 직접 고쳐 주세요.');
  return { key, from: key + 1, to, inline: false };
}

/** 시리즈 파일에서 제목과 지도 목록을 읽습니다. */
export function readSeries(id: string, md: string): Series {
  const { body } = frontMatter(md);
  const lines = body.split(/\r?\n/);
  const titleLine = lines.find((l) => /^title:/.test(l));
  const title = titleLine ? parseFlowMap(`{ ${titleLine} }`).title : id;
  const block = mapsBlock(lines);
  const maps: SeriesMap[] = [];
  if (block)
    for (let i = block.from; i < block.to; i++) {
      const v = parseFlowMap(MAP_LINE.exec(lines[i])![2]);
      maps.push({ title: v.title ?? v.id, note: v.note || undefined, id: v.id });
    }
  return { id, title, maps };
}

/**
 * 시리즈 파일의 maps 목록에 지도를 넣습니다. 같은 id가 이미 있으면 그 줄을 바꾸고 자리는 그대로 둡니다.
 * 머리말의 다른 줄과 본문은 한 글자도 건드리지 않습니다.
 */
export function placeMap(md: string, entry: SeriesMap, place: Place = { at: 'end' }): string {
  if (!validSlug(entry.id)) throw new BlogFormatError('지도 id는 영어 소문자, 숫자, 하이픈(-)만 쓸 수 있어요.');
  if (!entry.title.trim()) throw new BlogFormatError('지도 제목이 비어 있어요.');
  const fm = frontMatter(md);
  const nl = md.includes('\r\n') ? '\r\n' : '\n';
  const lines = fm.body.split(/\r?\n/);
  const block = mapsBlock(lines);
  const clean: SeriesMap = { title: entry.title.trim(), note: entry.note?.trim() || undefined, id: entry.id };

  if (!block) {
    // maps 가 없으면 chapters 앞, 그것도 없으면 머리말 끝에 새로 만듭니다.
    const at = lines.findIndex((l) => /^chapters:/.test(l));
    const add = ['maps:', mapLine(clean)];
    if (at < 0) lines.push(...add);
    else lines.splice(at, 0, ...add);
  } else {
    if (block.inline) lines[block.key] = 'maps:';
    const indent = block.to > block.from ? MAP_LINE.exec(lines[block.from])![1] : '  ';
    const ids = lines.slice(block.from, block.to).map((l) => parseFlowMap(MAP_LINE.exec(l)![2]).id);
    const same = ids.indexOf(clean.id);
    if (same >= 0) lines[block.from + same] = mapLine(clean, indent);
    else {
      let at = block.to;
      if ('at' in place && place.at === 'start') at = block.from;
      if ('after' in place) {
        const i = ids.indexOf(place.after);
        if (i < 0) throw new BlogFormatError(`목록에 ${place.after} 지도가 없어요.`);
        at = block.from + i + 1;
      }
      lines.splice(at, 0, mapLine(clean, indent));
    }
  }
  return md.slice(0, fm.start) + lines.join(nl) + md.slice(fm.end);
}

/** 시리즈 파일의 maps 목록에서 지도를 뺍니다. 없으면 그대로 돌려줍니다. */
export function unplaceMap(md: string, id: string): string {
  const fm = frontMatter(md);
  const nl = md.includes('\r\n') ? '\r\n' : '\n';
  const lines = fm.body.split(/\r?\n/);
  const block = mapsBlock(lines);
  if (!block || block.inline) return md;
  const i = lines.slice(block.from, block.to).findIndex((l) => parseFlowMap(MAP_LINE.exec(l)![2]).id === id);
  if (i < 0) return md;
  lines.splice(block.from + i, 1);
  if (block.to - block.from === 1) lines[block.key] = 'maps: []';
  return md.slice(0, fm.start) + lines.join(nl) + md.slice(fm.end);
}
