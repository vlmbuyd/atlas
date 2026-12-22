import type { CanvasData, CanvasEdge, CanvasNode, End, Side } from './types';

const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
const ENDS: readonly End[] = ['none', 'arrow'];
const TYPES = ['text', 'file', 'link', 'group'] as const;

export class CanvasError extends Error {}

/** Obsidian과 같은 16자리 16진수 ID */
export function newId() {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function emptyCanvas(): CanvasData {
  return { nodes: [], edges: [] };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const color = (v: unknown) => (typeof v === 'string' && /^(?:[1-6]|#[0-9a-f]{6}|#[0-9a-f]{3})$/i.test(v) ? v : undefined);

const validInk = (v: unknown) =>
  isRecord(v) && Array.isArray(v.points) && v.points.every((n) => Number.isFinite(n)) && num(v.w, 0) > 0 && num(v.h, 0) > 0 && num(v.size, 0) > 0;

function readNode(raw: unknown, warnings: string[]): CanvasNode | undefined {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id) {
    warnings.push('ID가 없는 카드를 건너뛰었어요.');
    return;
  }
  const type = TYPES.includes(raw.type as never) ? (raw.type as CanvasNode['type']) : undefined;
  if (!type) {
    warnings.push(`알 수 없는 종류의 카드(${String(raw.type)})를 건너뛰었어요.`);
    return;
  }
  const node = {
    ...raw,
    type,
    x: num(raw.x, 0),
    y: num(raw.y, 0),
    width: Math.max(1, num(raw.width, 250)),
    height: Math.max(1, num(raw.height, 60)),
  } as CanvasNode;
  const c = color(raw.color);
  if (c) node.color = c;
  else delete node.color;
  if (type === 'text' && typeof node.text !== 'string') (node as { text: string }).text = '';
  if (node.styleAttributes !== undefined && !isRecord(node.styleAttributes)) delete node.styleAttributes;
  if (node.type === 'text' && node.ink !== undefined && !validInk(node.ink)) delete node.ink;
  if (type === 'file' && typeof node.file !== 'string') (node as { file: string }).file = '';
  if (type === 'link' && typeof node.url !== 'string') (node as { url: string }).url = '';
  return node;
}

function readEdge(raw: unknown, ids: Set<string>, warnings: string[]): CanvasEdge | undefined {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.fromNode !== 'string' || typeof raw.toNode !== 'string') {
    warnings.push('형식이 맞지 않는 연결을 건너뛰었어요.');
    return;
  }
  if (!ids.has(raw.fromNode) || !ids.has(raw.toNode)) {
    warnings.push('없는 카드를 가리키는 연결을 건너뛰었어요.');
    return;
  }
  const edge = { ...raw } as CanvasEdge;
  for (const key of ['fromSide', 'toSide'] as const) if (!SIDES.includes(edge[key] as Side)) delete edge[key];
  for (const key of ['fromEnd', 'toEnd'] as const) if (!ENDS.includes(edge[key] as End)) delete edge[key];
  const c = color(raw.color);
  if (c) edge.color = c;
  else delete edge.color;
  if (typeof edge.label !== 'string' || !edge.label) delete edge.label;
  if (edge.styleAttributes !== undefined && !isRecord(edge.styleAttributes)) delete edge.styleAttributes;
  return edge;
}

/**
 * .canvas 파일을 읽습니다. 조금 어긋난 파일은 고쳐서 열고, 고친 내용은 warnings로 알려 줍니다.
 * 중복 ID는 뒤에 나온 쪽에 새 ID를 붙입니다.
 */
export function parseCanvas(input: string | unknown): { canvas: CanvasData; warnings: string[] } {
  let raw: unknown = input;
  if (typeof input === 'string') {
    if (!input.trim()) return { canvas: emptyCanvas(), warnings: [] };
    try {
      raw = JSON.parse(input);
    } catch {
      throw new CanvasError('JSON 형식이 아니라서 열 수 없어요.');
    }
  }
  if (!isRecord(raw)) throw new CanvasError('.canvas 파일이 아니에요.');
  const warnings: string[] = [];
  const nodes: CanvasNode[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.nodes) ? raw.nodes : []) {
    const node = readNode(item, warnings);
    if (!node) continue;
    if (seen.has(node.id)) {
      warnings.push(`겹치는 ID(${node.id})를 새 ID로 바꿨어요.`);
      node.id = newId();
    }
    seen.add(node.id);
    nodes.push(node);
  }
  const edges: CanvasEdge[] = [];
  const edgeIds = new Set<string>();
  for (const item of Array.isArray(raw.edges) ? raw.edges : []) {
    const edge = readEdge(item, seen, warnings);
    if (!edge) continue;
    if (edgeIds.has(edge.id)) edge.id = newId();
    edgeIds.add(edge.id);
    edges.push(edge);
  }
  const { nodes: _n, edges: _e, ...extra } = raw;
  return { canvas: { ...extra, nodes, edges }, warnings };
}

/** Obsidian이 쓰는 모양(탭 들여쓰기)으로 저장합니다. 좌표는 정수로 맞춥니다. */
export function serializeCanvas(canvas: CanvasData) {
  const round = <T extends { x?: number; y?: number; width?: number; height?: number }>(n: T) => ({
    ...n,
    x: Math.round(n.x ?? 0),
    y: Math.round(n.y ?? 0),
    width: Math.round(n.width ?? 0),
    height: Math.round(n.height ?? 0),
  });
  const { nodes, edges, ...rest } = canvas;
  return JSON.stringify({ nodes: nodes.map(round), edges, ...rest }, null, '\t') + '\n';
}

/** 노드 종류별로 사람에게 보여 줄 첫 줄 */
export function nodeTitle(node: CanvasNode) {
  switch (node.type) {
    case 'text':
      if (node.ink) return '펜 그림';
      return (
        node.text
          .split('\n')
          .map((l) => l.replace(/^#+\s*|[*_`>]/g, '').trim())
          .find(Boolean) ?? '빈 카드'
      );
    case 'group':
      return node.label || '그룹';
    case 'link':
      return node.url;
    case 'file':
      return node.file.split('/').pop() || node.file;
  }
}

/** 검색에 쓰는 노드의 글자 */
export function nodeText(node: CanvasNode) {
  switch (node.type) {
    case 'text':
      return node.text;
    case 'group':
      return node.label ?? '';
    case 'link':
      return node.url;
    case 'file':
      return node.file;
  }
}
