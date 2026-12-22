import type { CanvasEdge, CanvasNode, EdgeStyle, FontName, NodeStyle } from './types';

/** 카드 없이 바로 쓴 글 */
export const isPlain = (n: CanvasNode) => n.type === 'text' && !n.ink && n.styleAttributes?.border === 'invisible';
export const isInk = (n: CanvasNode) => n.type === 'text' && !!n.ink;

/** 글꼴과 처음 크기. 손글씨는 글자가 작게 그려져서 더 크게 시작합니다. */
export const FONTS: { id: FontName | undefined; name: string; size: number }[] = [
  { id: 'hand', name: '손글씨', size: 30 },
  { id: 'sign', name: '또박체', size: 26 },
  { id: undefined, name: '고딕', size: 20 },
  { id: 'serif', name: '바탕', size: 21 },
  { id: 'mono', name: '코드', size: 18 },
];
export const fontSizeOf = (n: CanvasNode) => {
  const own = n.styleAttributes?.fontSize;
  if (typeof own === 'number' && Number.isFinite(own)) return Math.max(6, Math.min(400, own));
  if (isPlain(n)) return FONTS.find((f) => f.id === n.styleAttributes?.font)?.size ?? 20;
  // 손글씨 글꼴은 같은 크기에서 작아 보여서 카드 안에서도 조금 키웁니다.
  return n.styleAttributes?.font === 'hand' ? 23 : n.styleAttributes?.font === 'sign' ? 19 : 16;
};

function merge<T extends object>(old: T | undefined, patch: Partial<T>): T | undefined {
  const next = Object.fromEntries(Object.entries({ ...old, ...patch }).filter(([, v]) => v !== undefined && v !== false)) as T;
  return Object.keys(next).length ? next : undefined;
}
/** 꾸밈을 바꿉니다. undefined나 false로 준 값은 파일에서 지웁니다. */
export function styleNode(n: CanvasNode, patch: Partial<NodeStyle>): CanvasNode {
  const { styleAttributes, ...rest } = n;
  const next = merge(styleAttributes, patch);
  return (next ? { ...rest, styleAttributes: next } : rest) as CanvasNode;
}
export function styleEdge(e: CanvasEdge, patch: Partial<EdgeStyle>): CanvasEdge {
  const { styleAttributes, ...rest } = e;
  const next = merge(styleAttributes, patch);
  return (next ? { ...rest, styleAttributes: next } : rest) as CanvasEdge;
}
