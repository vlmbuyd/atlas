/**
 * JSON Canvas 1.0 형식(https://jsoncanvas.org)을 그대로 따릅니다.
 * Obsidian에서 열어도 깨지지 않도록 모르는 필드도 지우지 않고 보관합니다.
 */
export type Side = 'top' | 'right' | 'bottom' | 'left';
export type End = 'none' | 'arrow';
/** '1'부터 '6'까지는 미리 정한 색, 그 밖에는 '#rrggbb' */
export type CanvasColor = string;

/**
 * 꾸밈 정보. Obsidian의 Advanced Canvas 플러그인이 쓰는 `styleAttributes` 자리에 함께 담아서,
 * 모르는 프로그램은 그냥 지나치고 아는 프로그램은 비슷하게 그립니다.
 */
export type FontName = 'hand' | 'sign' | 'serif' | 'mono';
export type NodeStyle = {
  /** 'invisible'이면 테두리와 바탕이 없는 글. 카드 없이 바로 쓴 글이 이 모양입니다. */
  border?: 'invisible' | 'dashed' | 'dotted';
  shape?: 'pill' | 'circle' | 'diamond' | 'note';
  textAlign?: 'center' | 'right';
  font?: FontName;
  fontSize?: number;
  /** 너비를 손으로 정한 글. 없으면 글 길이에 맞춰 상자가 늘어납니다. */
  wrap?: boolean;
};
export type EdgeStyle = {
  /** 없으면 부드러운 곡선 */
  pathfindingMethod?: 'square' | 'direct';
  path?: 'dotted' | 'short-dashed' | 'long-dashed';
  weight?: 'thin' | 'bold';
  /** 선을 따라 흐르는 움직임 */
  flow?: boolean;
};
/** 펜으로 그린 선. points는 [x0, y0, x1, y1, …], 처음 그린 크기(w, h) 안의 좌표입니다. */
export type Ink = { points: number[]; w: number; h: number; size: number };

type Base = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColor;
  styleAttributes?: NodeStyle;
  /** 이 카드에서 뻗은 가지를 접어 두었는지 */
  branchFolded?: boolean;
  [extra: string]: unknown;
};

export type TextNode = Base & { type: 'text'; text: string; ink?: Ink };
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
  styleAttributes?: EdgeStyle;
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
