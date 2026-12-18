/**
 * JSON Canvas 1.0 형식(https://jsoncanvas.org)을 그대로 따릅니다.
 * Obsidian에서 열어도 깨지지 않도록 모르는 필드도 지우지 않고 보관합니다.
 */
export type Side = 'top' | 'right' | 'bottom' | 'left';
export type End = 'none' | 'arrow';
/** '1'부터 '6'까지는 미리 정한 색, 그 밖에는 '#rrggbb' */
export type CanvasColor = string;

type Base = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColor;
  [extra: string]: unknown;
};

export type TextNode = Base & { type: 'text'; text: string };
export type FileNode = Base & { type: 'file'; file: string; subpath?: string };
export type LinkNode = Base & { type: 'link'; url: string };
export type GroupNode = Base & {
  type: 'group';
  label?: string;
  background?: string;
  backgroundStyle?: 'cover' | 'ratio' | 'repeat';
};
export type CanvasNode = TextNode | FileNode | LinkNode | GroupNode;
export type NodeType = CanvasNode['type'];

export type CanvasEdge = {
  id: string;
  fromNode: string;
  fromSide?: Side;
  fromEnd?: End;
  toNode: string;
  toSide?: Side;
  toEnd?: End;
  color?: CanvasColor;
  label?: string;
  [extra: string]: unknown;
};

export type CanvasData = {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  [extra: string]: unknown;
};

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };
export type Camera = { x: number; y: number; k: number };
