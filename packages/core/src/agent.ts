import { newId, nodeTitle } from './canvas';
import { bestSides, contains } from './geometry';
import { groupBox, snapToGrid } from './layout';
import { CARD, freeSpot, nextSpot, sizeForText } from './place';
import { FONTS, isInk, isPlain, styleEdge, styleNode } from './style';
import { LAYOUTS, childrenMap, colorBranches, layoutTree, type LayoutMode } from './tree';
import type { CanvasData, CanvasEdge, CanvasNode, EdgeStyle, FontName, NodeStyle, Side } from './types';

/**
 * AI가 지도를 다루는 도구. 모델 회사와 상관없이 쓸 수 있도록 JSON Schema로만 적고,
 * 실행은 문서를 받아 새 문서를 돌려주는 순수 함수로 둡니다. 화면 움직임은 앱이 맡습니다.
 */
export type AgentTool = { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] } };
export type AgentResult = {
  doc: CanvasData;
  /** 모델에게 돌려줄 글 */
  text: string;
  error?: boolean;
  /** 바뀐 카드. 화면이 이 카드를 따라갑니다. */
  touched: string[];
  /** 사람에게 보여 줄 한 줄 */
  label: string;
};

const str = (description: string) => ({ type: 'string', description });
const COLOR = str("'1' 빨강, '2' 주황, '3' 노랑, '4' 초록, '5' 청록, '6' 보라, 또는 '#rrggbb'. 색을 없애려면 'none'");
const KIND = { type: 'string', enum: ['card', 'text', 'pill', 'circle', 'diamond', 'note'], description: 'card 카드, text 테두리 없는 손글씨, pill 알약, circle 타원, diamond 마름모, note 메모지' };
const FONT = { type: 'string', enum: ['hand', 'sign', 'sans', 'serif', 'mono'], description: 'hand 손글씨, sign 또박체, sans 고딕, serif 바탕, mono 코드' };
const LINE = {
  color: COLOR,
  shape: { type: 'string', enum: ['curve', 'elbow', 'straight'], description: '곡선, 직각, 직선' },
  dash: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
  weight: { type: 'string', enum: ['thin', 'normal', 'bold'] },
  arrow: { type: 'string', enum: ['end', 'both', 'none'] },
};
const IDS = { type: 'array', items: { type: 'string' }, description: '카드 id 목록' };

export const AGENT_TOOLS: AgentTool[] = [
  {
    name: 'read_map',
    description: '지금 지도의 카드와 연결을 읽습니다. 긴 글은 줄여서 보여 주므로, 전체 글이 필요하면 ids를 줍니다.',
    input_schema: { type: 'object', properties: { ids: { ...IDS, description: '전체 글을 읽을 카드 id. 비우면 지도 전체를 간추려 읽습니다.' } } },
  },
  {
    name: 'add_cards',
    description:
      '카드를 여러 장 만듭니다. parent를 주면 그 카드 옆 빈 자리에 놓고 화살표로 잇습니다. 같은 호출에서 먼저 만든 카드는 ref로 parent에 쓸 수 있습니다. 자리(x, y)는 꼭 필요할 때만 주고, 많이 만들었으면 끝에 arrange로 정리합니다.',
    input_schema: {
      type: 'object',
      properties: {
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ref: str('다른 카드가 가리킬 때 쓸 짧은 이름'),
              text: str('마크다운 글. 제목은 ## 로 시작하고 설명은 짧게 씁니다. kind가 text면 마크다운 없이 글자만 씁니다.'),
              kind: KIND,
              parent: str('이을 카드의 id나 ref'),
              edge_label: str('연결선에 붙일 짧은 말'),
              color: COLOR,
              font: FONT,
              url: str('https 주소. 주면 글 대신 링크 카드를 만듭니다.'),
              x: { type: 'number' },
              y: { type: 'number' },
            },
          },
        },
      },
      required: ['cards'],
    },
  },
  {
    name: 'update_cards',
    description: '카드의 글, 색, 모양, 글꼴, 자리, 크기를 바꿉니다. 적은 항목만 바뀝니다.',
    input_schema: {
      type: 'object',
      properties: {
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: str('카드 id'),
              text: str('새 글 전체. 그룹이면 그룹 이름'),
              kind: KIND,
              color: COLOR,
              font: FONT,
              folded: { type: 'boolean', description: '이 카드에서 뻗은 가지를 접을지' },
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
            },
            required: ['id'],
          },
        },
      },
      required: ['cards'],
    },
  },
  { name: 'delete_cards', description: '카드와 그 카드에 닿은 연결을 지웁니다. 사용자가 지우거나 바꾸어 달라고 한 것만 지웁니다.', input_schema: { type: 'object', properties: { ids: IDS }, required: ['ids'] } },
  {
    name: 'connect_cards',
    description: '있는 카드끼리 화살표로 잇습니다. 이미 이어져 있으면 그 선의 모양만 바꿉니다.',
    input_schema: {
      type: 'object',
      properties: { links: { type: 'array', items: { type: 'object', properties: { from: str('시작 카드 id'), to: str('끝 카드 id'), label: str('선 위에 쓸 짧은 말'), ...LINE }, required: ['from', 'to'] } } },
      required: ['links'],
    },
  },
  {
    name: 'style_lines',
    description: '연결선의 모양을 바꿉니다. ids를 비우면 지도의 모든 선에 적용합니다.',
    input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, description: '연결 id 목록' }, ...LINE } },
  },
  { name: 'disconnect', description: '연결선을 지웁니다. 카드는 남습니다.', input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, description: '연결 id 목록' } }, required: ['ids'] } },
  {
    name: 'arrange',
    description: '연결을 따라 카드를 겹치지 않게 다시 놓습니다. root를 주면 그 카드에서 뻗은 가지만 정리합니다. color_branches를 켜면 가지마다 다른 색을 입힙니다.',
    input_schema: {
      type: 'object',
      properties: { mode: { type: 'string', enum: LAYOUTS.map((l) => l.id), description: 'mindmap 양쪽으로, right 오른쪽으로, down 아래로, radial 가운데서 사방으로' }, root: str('정리할 가지의 뿌리 카드 id'), color_branches: { type: 'boolean' } },
      required: ['mode'],
    },
  },
  { name: 'group_cards', description: '카드들을 감싸는 이름 있는 상자(섹션, 그룹)를 만듭니다.', input_schema: { type: 'object', properties: { ids: IDS, label: str('상자 이름'), color: COLOR }, required: ['ids', 'label'] } },
  { name: 'look_at', description: '화면을 옮겨 이 카드들을 보여 줍니다. ids를 비우면 지도 전체를 보여 줍니다.', input_schema: { type: 'object', properties: { ids: IDS } } },
];

/** 앱이 그림 파일을 저장한 뒤 실행하는 도구. SVG는 글을 쓰는 모델이면 무엇이든 그릴 수 있습니다. */
export const DRAW_TOOL: AgentTool = {
  name: 'draw_picture',
  description: '간단한 그림이나 도해를 SVG로 직접 그려 지도에 넣습니다. 구조도, 아이콘, 흐름 그림에 씁니다.',
  input_schema: {
    type: 'object',
    properties: { svg: str('xmlns와 viewBox가 있는 완전한 <svg> 문서. 바깥 주소와 스크립트는 쓰지 않습니다.'), title: str('그림 이름'), parent: str('이을 카드 id') },
    required: ['svg', 'title'],
  },
};
export const IMAGE_TOOL: AgentTool = {
  name: 'generate_image',
  description: '이미지 모델로 그림을 만들어 지도에 넣습니다. 사진이나 삽화처럼 SVG로 그리기 어려운 그림에 씁니다. 비용이 드니 사용자가 그림을 바랄 때만 씁니다.',
  input_schema: {
    type: 'object',
    properties: { prompt: str('무엇을 어떤 느낌으로 그릴지 자세히'), title: str('그림 이름'), parent: str('이을 카드 id'), shape: { type: 'string', enum: ['square', 'landscape', 'portrait'] } },
    required: ['prompt', 'title'],
  },
};

type Raw = Record<string, unknown>;
const rec = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const texts = (v: unknown) => list(v).filter((x): x is string => typeof x === 'string');
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6 ? v : undefined);
/** undefined는 "바꾸지 않음", null은 "색 없음" */
const colorOf = (v: unknown) => (v === 'none' ? null : typeof v === 'string' && /^(?:[1-6]|#[0-9a-f]{6})$/i.test(v) ? v : undefined);

function paint<T extends { color?: string }>(item: T, value: unknown): T {
  const c = colorOf(value);
  if (c === undefined) return item;
  const { color: _c, ...rest } = item;
  return (c ? { ...rest, color: c } : rest) as T;
}
function kindStyle(kind: unknown): Partial<NodeStyle> | undefined {
  if (kind === 'card') return { border: undefined, shape: undefined };
  if (kind === 'text') return { border: 'invisible', shape: undefined };
  if (kind === 'pill' || kind === 'circle' || kind === 'diamond' || kind === 'note') return { shape: kind, border: undefined };
  return undefined;
}
const fontOf = (v: unknown): Partial<NodeStyle> => (v === 'sans' ? { font: undefined } : FONTS.some((f) => f.id === v) && v ? { font: v as FontName } : {});
function lineStyle(raw: Raw): Partial<EdgeStyle> {
  const out: Partial<EdgeStyle> = {};
  if (raw.shape === 'curve') out.pathfindingMethod = undefined;
  if (raw.shape === 'elbow') out.pathfindingMethod = 'square';
  if (raw.shape === 'straight') out.pathfindingMethod = 'direct';
  if (raw.dash === 'solid') out.path = undefined;
  if (raw.dash === 'dashed') out.path = 'long-dashed';
  if (raw.dash === 'dotted') out.path = 'dotted';
  if (raw.weight === 'normal') out.weight = undefined;
  if (raw.weight === 'thin' || raw.weight === 'bold') out.weight = raw.weight;
  return out;
}
function dressLine(e: CanvasEdge, raw: Raw): CanvasEdge {
  let next = paint(styleEdge(e, lineStyle(raw)), raw.color);
  if (raw.arrow === 'end') next = { ...next, fromEnd: 'none', toEnd: 'arrow' };
  if (raw.arrow === 'both') next = { ...next, fromEnd: 'arrow', toEnd: 'arrow' };
  if (raw.arrow === 'none') next = { ...next, fromEnd: 'none', toEnd: 'none' };
  const label = text(raw.label);
  if (label !== undefined) {
    const { label: _l, ...rest } = next;
    next = (label ? { ...rest, label } : rest) as CanvasEdge;
  }
  return next;
}

/** 모양에 따라 글이 들어갈 자리를 넉넉히 잡습니다. */
export function sizeForNode(n: CanvasNode): { width: number; height: number } {
  if (n.type !== 'text') return { width: n.width, height: n.height };
  if (isPlain(n)) {
    const size = FONTS.find((f) => f.id === n.styleAttributes?.font)?.size ?? 20;
    const lines = n.text.split('\n');
    const longest = Math.max(1, ...lines.map((l) => [...l].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x1100 ? 0.86 : 0.5), 0)));
    return { width: Math.ceil(longest * size + 12), height: Math.ceil(lines.length * size * 1.35 + 8) };
  }
  const s = sizeForText(n.text, n.styleAttributes?.shape ? 140 : 180);
  const shape = n.styleAttributes?.shape;
  if (shape === 'diamond') return { width: snapToGrid(s.width * 1.5), height: snapToGrid(Math.max(120, s.height * 1.9)) };
  if (shape === 'circle') return { width: snapToGrid(s.width * 1.25), height: snapToGrid(Math.max(100, s.height * 1.5)) };
  if (shape === 'note') return { width: Math.max(180, s.width), height: Math.max(140, s.height + 20) };
  return s;
}

/** 이어 만들 카드가 뻗을 쪽. 왼쪽 가지에서는 계속 왼쪽으로 갑니다. */
export function sideFor(doc: CanvasData, parent: CanvasNode): Side {
  const up = doc.edges.find((e) => e.toNode === parent.id);
  const grand = up && doc.nodes.find((n) => n.id === up.fromNode);
  return grand && parent.x + parent.width <= grand.x ? 'left' : 'right';
}

/** 새 카드를 놓고, 부모가 있으면 잇습니다. */
export function placeNode(doc: CanvasData, node: CanvasNode, opts: { parent?: string; label?: string; at?: { x?: number; y?: number }; line?: Partial<EdgeStyle> } = {}): CanvasData {
  const parent = doc.nodes.find((n) => n.id === opts.parent);
  const side = parent ? sideFor(doc, parent) : 'right';
  const spot = parent ? nextSpot(doc.nodes, parent, side, node) : freeSpot(doc.nodes, node);
  const placed = { ...node, x: opts.at?.x ?? spot.x, y: opts.at?.y ?? spot.y } as CanvasNode;
  const edges = [...doc.edges];
  if (parent) {
    // 옆으로 비켜난 카드는 위아래로 멀어도 옆면끼리 잇습니다. 형제 카드의 선이 한 줄기에서 갈라져 보입니다.
    const [fromSide, toSide]: [Side, Side] = placed.x >= parent.x + parent.width ? ['right', 'left'] : placed.x + placed.width <= parent.x ? ['left', 'right'] : bestSides(parent, placed);
    const edge = { id: newId(), fromNode: parent.id, fromSide, toNode: placed.id, toSide, ...(opts.label ? { label: opts.label } : {}), ...(placed.color ? { color: placed.color } : {}) } as CanvasEdge;
    edges.push(styleEdge(edge, opts.line ?? {}));
  }
  return { ...doc, nodes: [...doc.nodes, placed], edges };
}

const hits = (a: CanvasNode, b: CanvasNode) => a.x < b.x + b.width + 20 && b.x < a.x + a.width + 20 && a.y < b.y + b.height + 20 && b.y < a.y + a.height + 20;

/** 방금 만든 카드들만 가지런히 놓습니다. 원래 있던 카드는 움직이지 않고, 겹치게 되면 새 카드를 아래로 옮깁니다. */
export function tidyNew(doc: CanvasData, made: readonly string[]): CanvasData {
  const fresh = new Set(made);
  const parentOf = new Map(doc.edges.filter((e) => fresh.has(e.toNode)).map((e) => [e.toNode, e.fromNode]));
  let next = doc;
  for (const root of made.filter((id) => !fresh.has(parentOf.get(id) ?? ''))) {
    const tree = new Set([root]);
    for (const id of made) if (tree.has(parentOf.get(id) ?? '')) tree.add(id);
    if (tree.size < 2) continue;
    let laid = layoutTree(next, 'right', [root]);
    const rest = laid.nodes.filter((n) => !tree.has(n.id) && n.type !== 'group');
    const mine = laid.nodes.filter((n) => tree.has(n.id));
    if (rest.some((r) => mine.some((m) => hits(r, m)))) {
      // 있던 카드에 이은 가지는 떨어뜨리면 선이 길어지므로 만들 때의 자리에 둡니다.
      if (parentOf.has(root)) continue;
      const down = Math.max(...rest.map((n) => n.y + n.height)) + 80 - Math.min(...mine.map((n) => n.y));
      laid = { ...laid, nodes: laid.nodes.map((n) => (tree.has(n.id) ? { ...n, y: snapToGrid(n.y + down) } : n)) };
    }
    next = laid;
  }
  return next;
}

const kindOf = (n: CanvasNode) => (n.type !== 'text' ? n.type : isInk(n) ? 'ink' : isPlain(n) ? 'text' : (n.styleAttributes?.shape ?? 'card'));
const PREVIEW = 160;

/** 지도를 모델이 읽기 좋은 짧은 글로 적습니다. 줄인 글은 전체 길이를 함께 알려 줍니다. */
export function describeMap(doc: CanvasData, selected: Iterable<string> = [], full?: readonly string[]): string {
  const picked = new Set(selected);
  const nodes = full ? doc.nodes.filter((n) => full.includes(n.id)) : doc.nodes;
  const lines = nodes.map((n) => {
    const body = n.type === 'text' ? n.text : n.type === 'group' ? (n.label ?? '') : n.type === 'link' ? n.url : n.file;
    const long = !full && body.length > PREVIEW;
    const shown = JSON.stringify(long ? body.slice(0, PREVIEW) : body) + (long ? ` (전체 ${body.length}자)` : '');
    const parts = [n.id, kindOf(n), `${Math.round(n.x)},${Math.round(n.y)} ${Math.round(n.width)}x${Math.round(n.height)}`];
    if (n.color) parts.push(`color=${n.color}`);
    if (n.branchFolded) parts.push('folded');
    if (picked.has(n.id)) parts.push('selected');
    return `- ${parts.join(' ')} ${n.type === 'link' && n.url.startsWith('data:') ? '(그림)' : shown}`;
  });
  if (full) return lines.join('\n') || '그런 카드가 없습니다.';
  const edges = doc.edges.map((e) => `- ${e.id}: ${e.fromNode} -> ${e.toNode}${e.label ? ' ' + JSON.stringify(e.label) : ''}${e.color ? ` color=${e.color}` : ''}`);
  return `카드 ${doc.nodes.length}장\n${lines.join('\n') || '(비어 있음)'}\n\n연결 ${doc.edges.length}개\n${edges.join('\n') || '(없음)'}`;
}

const quote = (s: string) => (s.length > 18 ? s.slice(0, 18) + '…' : s);

/** 도구 하나를 실행합니다. 모델이 준 값은 믿지 않고 하나씩 확인합니다. */
export function runAgentTool(doc: CanvasData, name: string, input: unknown, opts: { selected?: Iterable<string>; line?: Partial<EdgeStyle> } = {}): AgentResult {
  const raw = rec(input);
  const has = (id: string | undefined): id is string => !!id && doc.nodes.some((n) => n.id === id);
  const fail = (message: string): AgentResult => ({ doc, text: message, error: true, touched: [], label: '다시 시도' });

  switch (name) {
    case 'read_map': {
      const ids = texts(raw.ids);
      return { doc, text: describeMap(doc, opts.selected, ids.length ? ids : undefined), touched: [], label: '지도 읽기' };
    }
    case 'add_cards': {
      const refs = new Map<string, string>();
      const made: { id: string; ref?: string; title: string }[] = [];
      const skipped: string[] = [];
      let next = doc;
      for (const item of list(raw.cards).map(rec)) {
        const body = text(item.text) ?? '';
        const url = text(item.url);
        if (!body.trim() && !url) {
          skipped.push('글이 없는 카드');
          continue;
        }
        if (url && !/^https?:\/\//i.test(url)) {
          skipped.push(`https 주소가 아닌 링크 ${url.slice(0, 40)}`);
          continue;
        }
        const id = newId();
        let node: CanvasNode = url ? { id, type: 'link', url, x: 0, y: 0, width: 400, height: 120 } : { id, type: 'text', text: body, x: 0, y: 0, ...CARD };
        if (node.type === 'text') {
          node = styleNode(node, { ...kindStyle(item.kind), ...(item.kind === 'text' || item.kind === 'note' ? { font: 'hand' as const } : {}), ...fontOf(item.font) });
          node = { ...node, ...sizeForNode(node) };
        }
        node = paint(node, item.color);
        const wanted = text(item.parent);
        const parent = wanted === undefined ? undefined : (refs.get(wanted) ?? wanted);
        if (parent && !next.nodes.some((n) => n.id === parent)) skipped.push(`없는 parent ${parent} (카드는 잇지 않고 만듦)`);
        next = placeNode(next, node, { parent, label: text(item.edge_label), at: { x: number(item.x), y: number(item.y) }, line: opts.line });
        const ref = text(item.ref);
        if (ref) refs.set(ref, id);
        made.push({ id, ref, title: nodeTitle(node) });
      }
      if (!made.length) return fail(`만든 카드가 없습니다. cards에 text나 url이 있는 항목을 넣어 주세요. ${skipped.join(', ')}`);
      return {
        doc: next,
        text: `만든 카드:\n${made.map((m) => `${m.ref ? m.ref + ' = ' : ''}${m.id} ${m.title}`).join('\n')}${skipped.length ? `\n건너뛴 것: ${skipped.join(', ')}` : ''}`,
        touched: made.map((m) => m.id),
        label: made.length === 1 ? `"${quote(made[0].title)}" 카드 추가` : `카드 ${made.length}장 추가`,
      };
    }
    case 'update_cards': {
      const changes = new Map(list(raw.cards).map(rec).flatMap((c) => (text(c.id) ? [[text(c.id)!, c] as const] : [])));
      const missing = [...changes.keys()].filter((id) => !has(id));
      const touched: string[] = [];
      const nodes = doc.nodes.map((n) => {
        const c = changes.get(n.id);
        if (!c) return n;
        touched.push(n.id);
        let next = paint(n, c.color);
        const body = text(c.text);
        const style = { ...kindStyle(c.kind), ...fontOf(c.font) };
        if (next.type === 'text') {
          next = styleNode(body !== undefined ? { ...next, text: body } : next, style);
          // 글이나 모양이 바뀌면 크기도 다시 잡습니다. 크기를 직접 주면 아래에서 덮어씁니다.
          if (body !== undefined || c.kind !== undefined || c.font !== undefined) next = { ...next, ...sizeForNode(next) };
        } else if (next.type === 'group' && body !== undefined) next = { ...next, label: body };
        if (typeof c.folded === 'boolean') {
          const { branchFolded: _b, ...rest } = next;
          next = (c.folded ? { ...rest, branchFolded: true } : rest) as CanvasNode;
        }
        return {
          ...next,
          x: number(c.x) ?? next.x,
          y: number(c.y) ?? next.y,
          width: Math.max(40, number(c.width) ?? next.width),
          height: Math.max(30, number(c.height) ?? next.height),
        } as CanvasNode;
      });
      if (!touched.length) return fail(`바꿀 카드를 찾지 못했습니다. 없는 id: ${missing.join(', ') || '(id 없음)'}. read_map으로 id를 확인해 주세요.`);
      return { doc: { ...doc, nodes }, text: `카드 ${touched.length}장을 바꿨습니다.${missing.length ? ` 없는 id: ${missing.join(', ')}` : ''}`, touched, label: `카드 ${touched.length}장 고침` };
    }
    case 'delete_cards': {
      const ids = new Set(texts(raw.ids).filter(has));
      if (!ids.size) return fail('지울 카드를 찾지 못했습니다. read_map으로 id를 확인해 주세요.');
      return {
        doc: { ...doc, nodes: doc.nodes.filter((n) => !ids.has(n.id)), edges: doc.edges.filter((e) => !ids.has(e.fromNode) && !ids.has(e.toNode)) },
        text: `카드 ${ids.size}장을 지웠습니다.`,
        touched: [],
        label: `카드 ${ids.size}장 지움`,
      };
    }
    case 'connect_cards': {
      const edges = [...doc.edges];
      const touched = new Set<string>();
      const missing: string[] = [];
      let count = 0;
      for (const l of list(raw.links).map(rec)) {
        const from = text(l.from),
          to = text(l.to);
        if (!has(from) || !has(to) || from === to) {
          missing.push(`${from} -> ${to}`);
          continue;
        }
        count++;
        touched.add(from).add(to);
        const at = edges.findIndex((e) => e.fromNode === from && e.toNode === to);
        if (at >= 0) edges[at] = dressLine(edges[at], l);
        else edges.push(dressLine(styleEdge({ id: newId(), fromNode: from, toNode: to }, opts.line ?? {}), l));
      }
      if (!count) return fail(`이을 카드를 찾지 못했습니다: ${missing.join(', ')}`);
      return { doc: { ...doc, edges }, text: `${count}개를 이었습니다.${missing.length ? ` 잇지 못한 것: ${missing.join(', ')}` : ''}`, touched: [...touched], label: `연결 ${count}개` };
    }
    case 'style_lines': {
      const ids = texts(raw.ids);
      const pick = (e: CanvasEdge) => !ids.length || ids.includes(e.id);
      const count = doc.edges.filter(pick).length;
      if (!count) return fail('바꿀 연결을 찾지 못했습니다.');
      return { doc: { ...doc, edges: doc.edges.map((e) => (pick(e) ? dressLine(e, raw) : e)) }, text: `연결 ${count}개의 모양을 바꿨습니다.`, touched: [], label: `선 ${count}개 모양 바꿈` };
    }
    case 'disconnect': {
      const ids = new Set(texts(raw.ids));
      const edges = doc.edges.filter((e) => !ids.has(e.id));
      const count = doc.edges.length - edges.length;
      if (!count) return fail('지울 연결을 찾지 못했습니다.');
      return { doc: { ...doc, edges }, text: `연결 ${count}개를 지웠습니다.`, touched: [], label: `연결 ${count}개 지움` };
    }
    case 'arrange': {
      const mode = LAYOUTS.find((l) => l.id === raw.mode);
      if (!mode) return fail(`mode는 ${LAYOUTS.map((l) => l.id).join(', ')} 가운데 하나여야 합니다.`);
      const root = text(raw.root);
      if (root && !has(root)) return fail(`root 카드 ${root}가 없습니다.`);
      let next = layoutTree(doc, mode.id as LayoutMode, root ? [root] : undefined);
      if (raw.color_branches === true) next = colorBranches(next, root);
      const kids = childrenMap(doc);
      return { doc: next, text: '카드를 다시 놓았습니다.', touched: root ? [root, ...(kids.get(root) ?? [])] : [], label: `${mode.name.replace(/ \(.*/, '')} 정리` };
    }
    case 'group_cards': {
      const ids = texts(raw.ids).filter(has);
      const box = groupBox(doc.nodes, ids);
      if (!box) return fail('묶을 카드를 찾지 못했습니다.');
      const label = text(raw.label) ?? '';
      const group = paint({ id: newId(), type: 'group', label, ...box } as CanvasNode, raw.color);
      const strays = doc.nodes.filter((n) => n.type !== 'group' && !ids.includes(n.id) && contains(box, n)).map((n) => n.id);
      return { doc: { ...doc, nodes: [group, ...doc.nodes] }, text: `그룹 ${group.id}을 만들었습니다.${strays.length ? ` 상자 안에 다른 카드도 들어 있습니다: ${strays.join(', ')}` : ''}`, touched: [group.id], label: `"${quote(label)}" 그룹` };
    }
    case 'look_at':
      return { doc, text: '화면을 옮겼습니다.', touched: texts(raw.ids).filter(has), label: '화면 옮기기' };
    default:
      return fail(`${name} 도구는 없습니다.`);
  }
}
