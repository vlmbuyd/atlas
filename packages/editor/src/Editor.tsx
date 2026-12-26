import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  CARD,
  GRID,
  OPPOSITE,
  align,
  anchor,
  arrange,
  boundsOf,
  branchOf,
  canReplace,
  center,
  childrenOf,
  colorBranches,
  contains,
  cssColor,
  distribute,
  findCards,
  fitBox,
  fontSizeOf,
  fromOutline,
  isInk,
  isPlain,
  layoutTree,
  looseCurve,
  nearestSide,
  newId,
  nextSpot,
  outlineRows,
  overlaps,
  pointIn,
  readingOrder,
  replaceText,
  routeEdge,
  sideFor,
  sizeForNode,
  snapMove,
  snapResize,
  snapToGrid,
  styleEdge,
  styleNode,
  toScreen,
  toWorld,
  growSections,
  sectionAt,
  zoomAt,
  type Box,
  type Camera,
  type CanvasData,
  type CanvasEdge,
  type CanvasNode,
  type FontName,
  type Handle,
  type LayoutGap,
  type LayoutMode,
  type NodeStyle,
  type Point,
  type Side,
} from '@atlas/core';
import { AssetsContext, FAR, Glide, Pinch, Scene, Speed, foldSides, gridBackground, inkPath, isImagePath, useSize, useWheel, type Assets } from '@atlas/renderer';
import { EditorStore, useEditorState, type Tool } from './store';
import { fromClipboard, imageSize, isUrl, linkNode, textNode, toClipboard } from './actions';
import { Btn, FindBar, HelpSheet, Minimap, OutlineDialog, PresentBar, SearchPalette, Swatches, Toolbar, ZoomControls, keyName, type Find, type Pen } from './Chrome';
import { Inspector, LayoutButtons, SelectionBar, type LineLook, type LinePatch, type ShapeName } from './Panels';
import { ContextMenu, type Command, type MenuItem } from './Menu';
import { OutlineView } from './Outline';
import { EdgeLabelEditor, NodeEditor, refit } from './text';
import { Icon } from './icons';

export type ImageResult = { file: string } | { url: string } | undefined;

export type EditorProps = {
  /** 처음 보여 줄 문서. 다른 파일을 열 때는 key를 바꿔 새로 그립니다. */
  value: CanvasData;
  onChange?: (doc: CanvasData) => void;
  assets?: Assets;
  /** 붙여 넣거나 끌어 온 그림을 저장하고 경로를 돌려줍니다. 없으면 data URL로 넣습니다. */
  onImage?: (file: File) => Promise<ImageResult>;
  theme?: 'light' | 'dark';
  className?: string;
  initialCamera?: Camera;
  onCameraChange?: (cam: Camera) => void;
  /** 왼쪽 위에 놓을 앱의 머리말 */
  header?: ReactNode;
  /** 오른쪽 위에 놓을 앱의 버튼 */
  actions?: ReactNode;
  wheelZoom?: boolean;
  /** 카드 크기에 맞춰 글자 크기를 줄입니다. 뷰어의 fitText와 같습니다. */
  fitText?: boolean;
  /** 앱이 더하는 일. ⌘K와 오른쪽 버튼 메뉴에 함께 나옵니다. */
  commands?: Command[];
  /** 바깥에서 편집기를 다룰 때 씁니다. */
  handleRef?: React.MutableRefObject<EditorHandle | null>;
};

export type EditorHandle = {
  store: EditorStore;
  root: () => HTMLElement | null;
  /** 밖에서 바꾼 문서를 넣습니다. 쓰던 글은 먼저 마무리하고, 실행 취소 한 단계로 남깁니다. */
  apply: (change: (doc: CanvasData) => CanvasData, fit?: readonly string[]) => Promise<void>;
  /** 이 카드들이 보이도록 화면을 옮깁니다. 비우면 전체를 보여 줍니다. */
  reveal: (ids?: readonly string[]) => void;
  finish: () => void;
  run: (id: string) => void;
};

type Gesture =
  | { kind: 'pan'; last: Point; start: Point; moved: boolean; touch: boolean; timer?: number }
  | { kind: 'marquee'; start: Point; base: Set<string> }
  | { kind: 'move'; start: Point; screen: Point; ids: Set<string>; box: Box; doc: CanvasData; moved: boolean; toggle?: string; /** 움직이지 않고 떼면 이 카드만 고릅니다. */ only?: string; timer?: number; touch: boolean }
  | { kind: 'resize'; start: Point; node: CanvasNode; handle: Handle; doc: CanvasData }
  | { kind: 'wire'; from: string; side: Side; screen: Point; moved: boolean }
  | { kind: 'rewire'; edge: CanvasEdge; end: 'from' | 'to'; moved: boolean }
  | { kind: 'write'; world: Point; screen: Point }
  | { kind: 'draw' }
  | { kind: 'section'; start: Point; screen: Point; moved: boolean }
  | { kind: 'none' };

const PREFS_KEY = 'atlas:editor-prefs';
type Prefs = { grid: boolean; minimap: boolean; font: FontName | 'sans'; line: LineLook; pen: Pen; gap: LayoutGap; panel: boolean };
const DEFAULTS: Prefs = { gap: 'normal', panel: false, grid: true, minimap: false, font: 'hand', line: {}, pen: { size: 4 } };
function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};
const mod = (e: KeyboardEvent | React.KeyboardEvent) => e.metaKey || e.ctrlKey;
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const SHAPE_SIZE: Record<string, { width: number; height: number }> = { pill: { width: 200, height: 60 }, circle: { width: 200, height: 120 }, diamond: { width: 220, height: 140 }, note: { width: 200, height: 160 } };
const isMedia = (n: CanvasNode) => isInk(n) || (n.type === 'file' && isImagePath(n.file)) || (n.type === 'link' && isImagePath(n.url));
type Look = { color?: string; node?: NodeStyle; edge?: LineLook };
let copiedLook: Look | undefined;
/** 마지막으로 본 화면. 다른 지도를 열어도 이어집니다. */
let lastOutline = false;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function readDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function Editor(props: EditorProps) {
  const [store] = useState(() => new EditorStore(props.value));
  store.onChange = props.onChange;
  const s = useEditorState(store);
  const { doc, cam, view } = s;
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [prefs, setPrefsState] = useState(loadPrefs);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((old) => {
      const next = { ...old, ...p };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  store.line = prefs.line;
  const [overlay, setOverlay] = useState<'search' | 'help' | 'outline'>();
  const [menu, setMenu] = useState<{ at: Point; items: MenuItem[] }>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  const [present, setPresent] = useState<{ steps: string[]; i: number; back: Camera }>();
  const [outline, setOutlineState] = useState(lastOutline);
  /** 이 카드들의 가지만 또렷하게 보는 중 */
  const [focus, setFocus] = useState<readonly string[]>();
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const gesture = useRef<Gesture>({ kind: 'none' });
  const pinch = useRef(new Pinch());
  const speed = useRef(new Speed());
  const pointer = useRef<Point | undefined>(undefined);
  const lastTap = useRef<{ t: number; p: Point } | undefined>(undefined);
  const lastPointer = useRef('mouse');
  /** 편집기 밖(앱의 서랍이나 설정 창)에 초점이 있으면 단축키를 받지 않습니다. */
  const outside = (t: EventTarget | null) => t instanceof Node && t !== document.body && !root.current?.contains(t);
  const assets = props.assets ?? {};

  // 카메라

  const [glide] = useState(
    () =>
      new Glide(
        () => store.state.cam,
        (cam) => store.set({ cam }),
      ),
  );
  useEffect(() => () => glide.stop(), [glide]);
  const setCam = useCallback(
    (c: Camera | ((c: Camera) => Camera)) => {
      glide.stop();
      store.set({ cam: typeof c === 'function' ? c(store.state.cam) : c });
    },
    [store, glide],
  );
  const animateTo = useCallback((target: Camera) => glide.to(target), [glide]);
  const fitTo = useCallback(
    (nodes: readonly CanvasNode[], animate = true) => {
      const box = boundsOf(nodes);
      const v = store.state.view;
      if (!v.width) return;
      // 위아래 막대에 가리지 않는 자리에 맞춥니다.
      const top = Math.min(56, v.height * 0.1),
        bottom = Math.min(80, v.height * 0.12);
      const inner = box && fitBox(box, { width: v.width, height: v.height - top - bottom }, Math.min(44, v.width / 12), 1);
      const target = inner ? { ...inner, y: inner.y + top } : { x: v.width / 2, y: v.height / 2, k: 1 };
      if (animate) animateTo(target);
      else store.set({ cam: target });
    },
    [animateTo, store],
  );
  /** 이 카드들이 보이도록 화면을 옮깁니다. 비우면 전체를 보여 줍니다. */
  function reveal(ids?: readonly string[]) {
    const list = ids ? store.visible.filter((n) => ids.includes(n.id)) : store.visible;
    if (!list.length) return;
    const box = boundsOf(list)!;
    const v = store.state.view;
    const a = toScreen(store.state.cam, box),
      b = toScreen(store.state.cam, { x: box.x + box.width, y: box.y + box.height });
    // 이미 잘 보이면 화면을 흔들지 않습니다.
    if (ids && a.x > 20 && a.y > 70 && b.x < v.width - 20 && b.y < v.height - 80 && store.state.cam.k > 0.45) return;
    glide.to(fitBox(box, v, Math.min(90, v.width / 12), 1), 650);
  }
  /** 접은 가지 속에 있으면 거기까지 펼칩니다. */
  const uncover = (n: CanvasNode) => {
    if (!store.folds.hidden.has(n.id)) return;
    const over: string[] = [];
    for (let up = store.tree.up.get(n.id); up; up = store.tree.up.get(up.fromNode)) if (store.node(up.fromNode)?.branchFolded) over.push(up.fromNode);
    toggleFold(over);
  };
  /** 찾은 카드를 잠깐 밝힙니다. */
  const [flash, setFlash] = useState<{ id: string; n: number }>();
  const blink = (id: string) => setFlash((f) => ({ id, n: (f?.n ?? 0) + 1 }));
  const focusNode = (n: CanvasNode) => {
    uncover(n);
    const v = store.state.view;
    const k = Math.min(1.5, Math.max(0.5, Math.min((v.width - 80) / n.width, (v.height - 200) / n.height)));
    animateTo({ k, x: v.width / 2 - (n.x + n.width / 2) * k, y: v.height / 2 - (n.y + n.height / 2) * k });
    store.select([n.id]);
    blink(n.id);
  };

  const fitted = useRef(false);
  useSize(root, (size) => {
    store.set({ view: size });
    if (!fitted.current && size.width) {
      fitted.current = true;
      if (props.initialCamera) store.set({ cam: props.initialCamera });
      else fitTo(store.doc.nodes, false);
    }
  });
  const onCam = props.onCameraChange;
  useEffect(() => {
    if (!onCam || !fitted.current) return;
    const t = setTimeout(() => onCam(cam), 400);
    return () => clearTimeout(t);
  }, [cam, onCam]);

  useWheel(
    root,
    (w) => {
      if (w.kind === 'zoom' && w.step) glide.chase((c) => zoomAt(c, w.factor, w.at));
      else if (w.kind === 'zoom') setCam((c) => zoomAt(c, w.factor, w.at));
      else setCam((c) => ({ ...c, x: c.x + w.dx, y: c.y + w.dy }));
    },
    props.wheelZoom,
  );

  const local = (e: { clientX: number; clientY: number }) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // 카드 만들기와 고치기

  /** 지금 쓰는 새 카드가 어느 카드에서 나왔는지 */
  const origin = useRef<string | undefined>(undefined);
  const finishEditing = useCallback(() => {
    const editing = store.state.editing;
    if (!editing) return;
    const back = origin.current;
    origin.current = undefined;
    const n = editing.kind === 'node' ? store.node(editing.id) : undefined;
    const empty = n && ((n.type === 'text' && !n.ink && !n.text.trim()) || (n.type === 'link' && !n.url.trim()));
    if (empty && (editing.fresh || isPlain(n))) {
      // 비워 둔 새 카드는 없던 일로 하고, 글을 다 지운 바로 쓴 글은 함께 지웁니다.
      if (editing.fresh) {
        store.set({ editing: undefined });
        store.cancel();
        // 만들려던 카드가 나온 카드로 돌아가서, 바로 이어서 쓸 수 있게 합니다.
        store.select(back && store.node(back) ? [back] : []);
      } else {
        store.deleteSelection();
        store.end();
      }
      root.current?.focus({ preventScroll: true });
      return;
    }
    // 바로 쓴 글 끝의 빈 줄은 상자만 키우므로 뺍니다.
    if (n?.type === 'text' && isPlain(n) && /\s$/.test(n.text)) store.amend({ ...store.doc, nodes: store.doc.nodes.map((x) => (x.id === n.id ? { ...n, text: n.text.trimEnd() } : x)) });
    store.set({ editing: undefined });
    root.current?.focus({ preventScroll: true });
    // 글을 그린 뒤 넘치는 만큼 카드를 늘립니다. 같은 실행 취소 단계에 넣으려고 그다음에 닫습니다.
    requestAnimationFrame(() => {
      if (n) grow([n.id]);
      if (!store.state.editing) store.end();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  /** 글이 넘치는 카드를 늘리고, 바로 쓴 글의 상자를 글에 맞춥니다. exact를 주면 남는 카드도 줄입니다. 실행 취소 단계를 새로 만들지 않습니다. */
  function grow(ids: readonly string[], exact = false) {
    const el = root.current;
    if (!el) return;
    const extra = new Map<string, CanvasNode>();
    for (const id of ids) {
      const node = store.node(id);
      if (!node || node.type !== 'text' || node.ink) continue;
      if (isPlain(node)) {
        const next = refit(el, node);
        if (next.width !== node.width || next.height !== node.height) extra.set(id, next);
        continue;
      }
      const body = el.querySelector<HTMLElement>(`.atlas-node[data-id="${CSS.escape(id)}"] > .atlas-body`);
      if (exact && body && !node.styleAttributes?.shape) {
        body.style.bottom = 'auto';
        const height = Math.max(GRID * 3, Math.ceil(body.offsetHeight / GRID) * GRID);
        body.style.bottom = '';
        if (height !== node.height) extra.set(id, { ...node, height });
        continue;
      }
      const over = body ? body.scrollHeight - body.clientHeight : 0;
      // 낮은 카드(84px까지)는 위아래 여백이 6px씩 좁아서, 그보다 커지면 그만큼 더합니다.
      const roomier = node.height <= 84 && node.height + over > 84 ? 12 : 0;
      if (over > 1) extra.set(id, { ...node, height: Math.ceil(node.height + over + roomier) });
    }
    if (extra.size) store.amend({ ...store.doc, nodes: store.doc.nodes.map((n) => extra.get(n.id) ?? n) });
  }

  const startEditing = useCallback(
    (kind: 'node' | 'edge', id: string) => {
      const node = kind === 'node' ? store.node(id) : undefined;
      if (node?.type === 'file' || (node && isInk(node))) return;
      store.set({ editing: { kind, id }, ...(kind === 'node' ? { selectedNodes: new Set([id]), selectedEdges: new Set<string>() } : { selectedEdges: new Set([id]), selectedNodes: new Set<string>() }) });
    },
    [store],
  );
  // 고치기를 시작하면 한 번의 실행 취소로 묶습니다.
  useEffect(() => {
    if (s.editing) store.begin();
  }, [s.editing, store]);

  const font = prefs.font === 'sans' ? undefined : prefs.font;
  // 손글씨 글꼴은 처음 쓰는 글자가 나올 때 조각씩 내려받아서, 다 온 뒤에 크기를 한 번 더 맞춥니다.
  const written = useRef(new Set<string>());
  if (s.editing?.kind === 'node') written.current.add(s.editing.id);
  useEffect(() => {
    const again = () => {
      const ids = [...written.current].filter((id) => id !== store.state.editing?.id && store.node(id));
      if (ids.length) grow(ids.filter((id) => isPlain(store.node(id)!)));
    };
    document.fonts?.addEventListener?.('loadingdone', again);
    return () => document.fonts?.removeEventListener?.('loadingdone', again);
  }, [store]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 카드 없이 그 자리에 바로 씁니다. */
  const writeAt = (at: Point) => {
    const base = styleNode({ id: newId(), type: 'text', text: '', x: at.x, y: at.y, width: 0, height: 0 }, { border: 'invisible', font });
    const node = refit(root.current!, base);
    store.addNode({ ...node, x: Math.round(at.x - 4), y: Math.round(at.y - fontSizeOf(node) * 0.7) }, { edit: true });
  };
  const addShape = (shape: ShapeName, at: Point) => {
    if (shape === 'text') return writeAt(at);
    const node = textNode(at, '', SHAPE_SIZE[shape]);
    store.addNode(shape === 'card' ? node : styleNode(node, { shape }), { edit: true });
  };
  const addShapeCenter = (shape: ShapeName) => {
    let at = store.viewCenter();
    // 화면 가운데에 이미 카드가 있으면 조금 비껴 놓습니다.
    for (let i = 0; i < 12 && store.visible.some((n) => n.type !== 'group' && pointIn(n, at, 10)); i++) at = { x: at.x + 40, y: at.y + 40 };
    addShape(shape, at);
  };

  /** 이 카드와 같은 모양의 빈 카드 */
  const blankLike = (model?: CanvasNode, color?: string, fontSize?: number): CanvasNode => {
    const node: CanvasNode = { id: newId(), type: 'text', text: '', x: 0, y: 0, ...CARD, ...(color ? { color } : {}) };
    return model && isPlain(model) ? refit(root.current!, styleNode(node, { border: 'invisible', font: model.styleAttributes?.font, fontSize })) : node;
  };
  /** 아래로 내려가며 처음 만나는 빈자리의 y */
  const freeBelow = (box: Box) => {
    let y = box.y;
    for (let hit; (hit = store.visible.find((n) => n.type !== 'group' && overlaps({ ...box, y }, n))); ) y = hit.y + hit.height + 30;
    return y;
  };

  /** 이어진 카드를 만들고 바로 쓰게 합니다. */
  const addLinked = (from: CanvasNode, side: Side, at?: Point, beside?: CanvasNode) => {
    origin.current = (beside ?? from).id;
    // 가지 안에서는 같은 색과 모양을 이어 갑니다.
    const inBranch = store.doc.edges.some((e) => e.toNode === from.id);
    const model = beside ?? from;
    const color = beside ? beside.color : inBranch || isPlain(model) ? from.color : undefined;
    let node = blankLike(model, color, beside?.styleAttributes?.fontSize);
    const spot = at
      ? { x: at.x - (side === 'left' ? node.width : side === 'right' ? 0 : node.width / 2), y: at.y - (side === 'top' ? node.height : side === 'bottom' ? 0 : node.height / 2) }
      : beside
        ? nextSpot(store.visible, beside, side === 'left' || side === 'right' ? 'bottom' : 'right', node)
        : nextSpot(store.visible, from, side, node);
    if (beside && !at && (side === 'left' || side === 'right')) {
      // 나란한 카드는 부모 쪽 변을 맞추고, 아래에 있는 카드를 지나 빈자리에 놓습니다.
      spot.x = side === 'right' ? beside.x : beside.x + beside.width - node.width;
      spot.y = freeBelow({ ...node, x: spot.x, y: beside.y + beside.height + 30 });
    }
    node = { ...node, x: snapToGrid(spot.x), y: snapToGrid(spot.y) };
    if (from.branchFolded) toggleFold([from.id]);
    store.begin();
    store.addNode(node, { edit: true });
    store.addEdge({ fromNode: from.id, fromSide: side, toNode: node.id, toSide: OPPOSITE[side], ...(color ? { color } : {}) }, beside && store.tree.up.get(beside.id)?.id);
    const v = store.state.view;
    const p = toScreen(store.state.cam, center(node));
    if (p.x < 60 || p.y < 100 || p.x > v.width - 60 || p.y > v.height - 140) {
      const k = store.state.cam.k;
      const c = center(node);
      animateTo({ k, x: v.width / 2 - c.x * k, y: v.height / 2 - c.y * k });
    }
  };
  const addChild = (from: CanvasNode, side?: Side) => addLinked(from, side ?? sideFor(store.doc, from));
  const addSibling = (node: CanvasNode) => {
    const up = store.tree.up.get(node.id);
    const parent = store.node(up?.fromNode);
    if (!parent) return addChild(node);
    addLinked(parent, up!.fromSide ?? sideFor(store.doc, node), undefined, node);
  };
  /** 이어진 데 없는 새 카드. 개요에서 맨 바깥 줄을 더할 때 씁니다. */
  const addRoot = (after?: CanvasNode) => {
    const ids = after && new Set([after.id, ...branchOf(store.tree, after.id)]);
    const box = boundsOf(ids ? store.visible.filter((n) => ids.has(n.id)) : store.visible);
    const node = blankLike(after, undefined, after?.styleAttributes?.fontSize);
    const x = snapToGrid(after?.x ?? box?.x ?? 0);
    const y = snapToGrid(freeBelow({ ...node, x, y: box ? box.y + box.height + 60 : 0 }));
    origin.current = after?.id;
    store.addNode({ ...node, x, y }, { edit: true });
  };
  const childWhileEditing = () => {
    const id = store.state.editing?.id;
    finishEditing();
    // 방금 쓴 글이 자리를 잡은 뒤에 옆 카드를 놓습니다.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const node = store.node(id);
        if (node) addChild(node);
      }),
    );
  };

  async function addImage(file: File, at: Point) {
    let node: CanvasNode | undefined;
    const res = await props.onImage?.(file).catch(() => undefined);
    if (res && 'file' in res) {
      const url = await assets.url?.(res.file);
      const size = url ? await imageSize(url) : { width: 400, height: 300 };
      node = { id: newId(), type: 'file', file: res.file, x: snapToGrid(at.x - size.width / 2), y: snapToGrid(at.y - size.height / 2), ...size };
    } else {
      const url = res && 'url' in res ? res.url : await readDataUrl(file);
      const size = await imageSize(url);
      node = { id: newId(), type: 'link', url, x: snapToGrid(at.x - size.width / 2), y: snapToGrid(at.y - size.height / 2), ...size };
    }
    store.addNode(node);
  }

  function pasteText(text: string, at: Point) {
    const clip = fromClipboard(text);
    if (clip) return store.insert(clip.nodes, clip.edges, at);
    const trimmed = text.trim();
    if (!trimmed) return;
    if (isUrl(trimmed)) return store.addNode(linkNode(at, trimmed));
    store.addNode(textNode(at, trimmed));
  }
  const pasteSpot = () => {
    const p = pointer.current;
    const v = store.state.view;
    if (p && p.x > 0 && p.y > 0 && p.x < v.width && p.y < v.height) return toWorld(store.state.cam, p);
    return store.viewCenter();
  };

  // 포인터

  function hitNode(p: Point, exclude?: string) {
    const nodes = store.visible;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.id !== exclude && n.type !== 'group' && !isInk(n) && pointIn(n, p)) return n;
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.id !== exclude && n.type === 'group' && pointIn(n, p) && !nodes.find((o) => o.id === exclude && contains(n, o))) return n;
    }
  }

  // 포인터를 붙잡고 있으면 이벤트의 target이 편집기 바닥이 되어서, 실제로 누른 자리의 요소를 다시 찾습니다.
  const under = (e: { clientX: number; clientY: number; target: EventTarget | null }) =>
    (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null) ?? (e.target as HTMLElement);

  function onDouble(target: HTMLElement, world: Point) {
    const edgeId = target.closest<HTMLElement>('[data-edge],[data-edge-label]');
    if (edgeId) return startEditing('edge', edgeId.dataset.edge ?? edgeId.dataset.edgeLabel!);
    const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
    const node = store.node(id);
    if (node) {
      if (node.type === 'group' && !target.closest('.atlas-group-label')) return writeAt(world);
      return startEditing('node', node.id);
    }
    writeAt(world);
  }

  function onPointerDown(e: React.PointerEvent) {
    lastPointer.current = e.pointerType;
    if (e.button === 2) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-ui]') || t.closest('.atlas-editing')) return;
    if (store.state.editing) finishEditing();
    if (present) {
      goStep(present.i + 1);
      return;
    }
    glide.stop();
    const p = local(e);
    const touch = e.pointerType === 'touch';
    root.current!.setPointerCapture(e.pointerId);
    root.current!.focus({ preventScroll: true });
    pinch.current.down(e.pointerId, p);
    if (pinch.current.active) {
      // 두 번째 손가락이 닿으면 하던 일을 멈추고 확대로 바꿉니다.
      const g = gesture.current;
      if (g.kind === 'move' || g.kind === 'resize') store.end();
      if ('timer' in g) clearTimeout(g.timer);
      gesture.current = { kind: 'none' };
      store.set({ guides: undefined, wire: undefined, marquee: undefined, stroke: undefined, into: undefined });
      return;
    }
    const world = toWorld(store.state.cam, p);
    const { tool } = store.state;
    if (e.button === 1 || tool === 'hand' || space) {
      gesture.current = { kind: 'pan', last: p, start: p, moved: true, touch };
      setPanning(true);
      return;
    }
    if (tool === 'text') {
      gesture.current = { kind: 'write', world, screen: p };
      return;
    }
    if (tool === 'pen') {
      gesture.current = { kind: 'draw' };
      store.select();
      store.set({ stroke: [world.x, world.y] });
      return;
    }
    if (tool === 'section') {
      gesture.current = { kind: 'section', start: world, screen: p, moved: false };
      store.select();
      return;
    }
    const end = t.closest<HTMLElement>('[data-end]');
    if (end) {
      const edge = store.doc.edges.find((x) => x.id === end.dataset.of);
      if (edge) gesture.current = { kind: 'rewire', edge, end: end.dataset.end as 'from' | 'to', moved: false };
      return;
    }
    const handle = t.closest<HTMLElement>('[data-handle]');
    if (handle) {
      const node = store.node(handle.dataset.node);
      if (node) gesture.current = { kind: 'resize', start: world, node, handle: handle.dataset.handle as Handle, doc: store.doc };
      store.begin();
      return;
    }
    const port = t.closest<HTMLElement>('[data-port]');
    if (port) {
      gesture.current = { kind: 'wire', from: port.dataset.node!, side: port.dataset.port as Side, screen: p, moved: false };
      store.set({ wire: { from: port.dataset.node!, side: port.dataset.port as Side, to: world } });
      return;
    }
    const edgeEl = t.closest<HTMLElement>('[data-edge],[data-edge-label]');
    if (edgeEl) {
      const id = edgeEl.dataset.edge ?? edgeEl.dataset.edgeLabel!;
      if (e.shiftKey) {
        const next = new Set(store.state.selectedEdges);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        store.set({ selectedEdges: next });
      } else store.select([], [id]);
      gesture.current = touch ? { kind: 'pan', last: p, start: p, moved: false, touch } : { kind: 'none' };
      return;
    }
    const nodeId = t.closest<HTMLElement>('[data-id]')?.dataset.id;
    const node = store.node(nodeId);
    if (node) {
      const sel = store.state.selectedNodes;
      if (t.closest('a') && sel.has(node.id)) return;
      let toggle: string | undefined;
      let only: string | undefined;
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        if (sel.has(node.id)) toggle = node.id;
        else store.set({ selectedNodes: new Set([...sel, node.id]), selectedEdges: new Set() });
      } else if (!sel.has(node.id)) store.select([node.id]);
      else if (sel.size > 1 && !touch) only = node.id;
      const picked = store.state.selectedNodes;
      const roots = store.doc.nodes.filter((n) => picked.has(n.id));
      const g: Gesture = { kind: 'move', start: world, screen: p, ids: store.carry(picked), box: boundsOf(roots) ?? node, doc: store.doc, moved: false, toggle, only, touch };
      if (touch) {
        // 길게 누르면 여러 장 고르기에 넣거나 뺍니다.
        g.timer = window.setTimeout(() => {
          if (g.moved) return;
          navigator.vibrate?.(12);
          const next = new Set(store.state.selectedNodes);
          if (next.has(node.id) && next.size > 1) next.delete(node.id);
          else next.add(node.id);
          store.set({ selectedNodes: next });
          gesture.current = { kind: 'none' };
        }, 480);
      }
      gesture.current = g;
      return;
    }
    // 빈 곳
    if (touch) {
      const g: Gesture = { kind: 'pan', last: p, start: p, moved: false, touch };
      g.timer = window.setTimeout(() => {
        if (g.moved || gesture.current !== g) return;
        navigator.vibrate?.(12);
        gesture.current = { kind: 'marquee', start: world, base: new Set() };
        store.set({ marquee: { ...world, width: 0, height: 0 } });
      }, 450);
      gesture.current = g;
      return;
    }
    const base = e.shiftKey ? new Set(store.state.selectedNodes) : new Set<string>();
    if (!e.shiftKey) store.select();
    gesture.current = { kind: 'marquee', start: world, base };
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = local(e);
    pointer.current = p;
    const pz = pinch.current.move(e.pointerId, p);
    if (pz) {
      setCam((c) => {
        const z = zoomAt(c, pz.factor, pz.center);
        return { ...z, x: z.x + pz.dx, y: z.y + pz.dy };
      });
      return;
    }
    if (pinch.current.pointers.size > 1) return;
    const g = gesture.current;
    const { cam } = store.state;
    const world = toWorld(cam, p);
    switch (g.kind) {
      case 'none': {
        if (e.pointerType !== 'mouse') return;
        const t = e.target as HTMLElement;
        if (t.closest('[data-port],[data-handle],[data-folder]')) return;
        const id = t.closest<HTMLElement>('[data-id]')?.dataset.id;
        const node = store.node(id);
        const hovered = node && node.type !== 'group' ? node.id : node && t.closest('.atlas-group-label') ? node.id : undefined;
        if (hovered !== store.state.hovered) store.set({ hovered });
        return;
      }
      case 'pan': {
        if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 6) return;
        g.moved = true;
        clearTimeout(g.timer);
        setPanning(true);
        setCam((c) => ({ ...c, x: c.x + p.x - g.last.x, y: c.y + p.y - g.last.y }));
        g.last = p;
        speed.current.add(p);
        return;
      }
      case 'marquee': {
        const box = { x: Math.min(g.start.x, world.x), y: Math.min(g.start.y, world.y), width: Math.abs(world.x - g.start.x), height: Math.abs(world.y - g.start.y) };
        const ids = new Set(g.base);
        for (const n of store.visible) if (n.type === 'group' ? contains(box, n) : overlaps(box, n)) ids.add(n.id);
        store.set({ marquee: box, selectedNodes: ids, selectedEdges: new Set() });
        return;
      }
      case 'section': {
        if (!g.moved && Math.hypot(p.x - g.screen.x, p.y - g.screen.y) < 6) return;
        g.moved = true;
        const snap = (v: number) => (prefs.grid && !e.altKey ? snapToGrid(v) : Math.round(v));
        const [x1, y1, x2, y2] = [g.start.x, g.start.y, world.x, world.y].map(snap);
        store.set({ marquee: { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) } });
        return;
      }
      case 'move': {
        if (!g.moved && Math.hypot(p.x - g.screen.x, p.y - g.screen.y) < (g.touch ? 7 : 3)) return;
        if (!g.moved) {
          g.moved = true;
          clearTimeout(g.timer);
          store.begin();
          store.set({ hovered: undefined });
        }
        const raw = { x: world.x - g.start.x, y: world.y - g.start.y };
        const { delta, guides } = snapMove(store.folds.hidden.size ? g.doc.nodes.filter((n) => !store.folds.hidden.has(n.id)) : g.doc.nodes, g.box, g.ids, raw, cam.k, prefs.grid && !e.altKey);
        const nodes = g.doc.nodes.map((n) => (g.ids.has(n.id) ? { ...n, x: n.x + delta.x, y: n.y + delta.y } : n));
        // 섹션째 옮길 때는 다른 섹션에 넣지 않습니다.
        const cards = nodes.filter((n) => store.state.selectedNodes.has(n.id));
        const into = cards.some((n) => n.type === 'group') ? undefined : cards.map((n) => sectionAt(nodes, n, g.ids)?.id).find(Boolean);
        store.preview({ ...g.doc, nodes }, { guides, into });
        return;
      }
      case 'resize': {
        const raw = { x: world.x - g.start.x, y: world.y - g.start.y };
        const plain = isPlain(g.node);
        const corner = g.handle.length === 2;
        // 바로 쓴 글은 모서리를 끌면 글자가 커지고, 옆을 끌면 줄이 바뀌는 너비가 정해집니다.
        const ratio = plain ? corner : e.shiftKey !== isMedia(g.node);
        const { box, guides } = snapResize(store.visible, g.node, g.handle, raw, cam.k, prefs.grid && !e.altKey && !plain, ratio);
        let next = { ...g.node, ...box } as CanvasNode;
        if (plain && corner) next = refit(root.current!, styleNode(next, { fontSize: Math.max(6, Math.round(((fontSizeOf(g.node) * box.width) / g.node.width) * 10) / 10) }));
        else if (plain) next = refit(root.current!, styleNode(next, { wrap: true }));
        if (plain && corner && g.handle.includes('w')) next = { ...next, x: g.node.x + g.node.width - next.width };
        if (plain && corner && g.handle.includes('n')) next = { ...next, y: g.node.y + g.node.height - next.height };
        store.preview({ ...g.doc, nodes: g.doc.nodes.map((n) => (n.id === g.node.id ? next : n)) }, { guides: plain ? undefined : guides });
        return;
      }
      case 'draw': {
        const more = e.nativeEvent.getCoalescedEvents?.() ?? [];
        const stroke = [...(store.state.stroke ?? [])];
        for (const m of more.length ? more : [e]) {
          const w = toWorld(cam, local(m));
          const n = stroke.length;
          if (Math.hypot(w.x - stroke[n - 2], w.y - stroke[n - 1]) * cam.k >= 1.5) stroke.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10);
        }
        store.set({ stroke });
        return;
      }
      case 'rewire': {
        g.moved = true;
        const keep = store.node(g.end === 'to' ? g.edge.fromNode : g.edge.toNode);
        if (!keep) return;
        const target = hitNode(world, keep.id);
        const path = routeEdge(store.node(g.edge.fromNode)!, store.node(g.edge.toNode)!, g.edge, []);
        store.set({ wire: { from: keep.id, side: g.end === 'to' ? path.fromSide : path.toSide, to: world, target: target?.id, targetSide: target ? nearestSide(target, world) : undefined, edge: g.edge.id } });
        return;
      }
      case 'wire': {
        if (!g.moved && Math.hypot(p.x - g.screen.x, p.y - g.screen.y) < 4) return;
        g.moved = true;
        const target = hitNode(world, g.from);
        store.set({ wire: { from: g.from, side: g.side, to: world, target: target?.id, targetSide: target ? nearestSide(target, world) : undefined } });
        return;
      }
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    const p = local(e);
    const wasPinch = pinch.current.pointers.size > 1;
    pinch.current.up(e.pointerId);
    const g = gesture.current;
    gesture.current = { kind: 'none' };
    setPanning(false);
    if ('timer' in g) clearTimeout(g.timer);
    if (wasPinch) return;
    const world = toWorld(store.state.cam, p);
    const tapped = (g.kind === 'pan' && !g.moved) || (g.kind === 'move' && !g.moved) || g.kind === 'none';
    switch (g.kind) {
      case 'pan':
        if (!g.moved && g.touch) {
          const t = under(e);
          if (!t.closest('[data-edge],[data-edge-label]')) store.select();
        } else if (g.moved) {
          const v = speed.current.read();
          glide.fling(v.x, v.y);
        }
        break;
      case 'write': {
        const id = under(e).closest<HTMLElement>('[data-id]')?.dataset.id;
        const node = store.node(id);
        store.set({ tool: 'select' });
        if (node?.type === 'text' && !node.ink) startEditing('node', node.id);
        else writeAt(g.world);
        break;
      }
      case 'draw':
        finishStroke();
        break;
      case 'rewire': {
        const w = store.state.wire;
        store.set({ wire: undefined });
        if (!g.moved || !w?.target) break;
        const to = g.end === 'to';
        store.updateEdges((x) => (to ? { ...x, toNode: w.target!, toSide: w.targetSide } : { ...x, fromNode: w.target!, fromSide: w.targetSide }), new Set([g.edge.id]));
        break;
      }
      case 'marquee':
        store.set({ marquee: undefined });
        break;
      case 'section': {
        const box = store.state.marquee;
        store.set({ marquee: undefined, tool: 'select' });
        if (!g.moved) store.groupSelection(g.start);
        else if (box) store.addSection({ ...box, width: Math.max(box.width, 80), height: Math.max(box.height, 60) });
        break;
      }
      case 'move':
        if (g.moved) {
          store.preview({ ...store.doc, nodes: growSections(store.doc.nodes, g.ids) });
          store.end();
        }
        else if (g.toggle) store.toggleNode(g.toggle);
        else if (g.only) store.select([g.only]);
        store.set({ guides: undefined, into: undefined });
        break;
      case 'resize':
        store.end();
        store.set({ guides: undefined });
        break;
      case 'wire': {
        const w = store.state.wire;
        store.set({ wire: undefined });
        if (!g.moved || !w) break;
        if (w.target) {
          const id = store.addEdge({ fromNode: g.from, fromSide: g.side, toNode: w.target, toSide: w.targetSide });
          store.select([], [id]);
        } else {
          // 빈 곳에 놓으면 그 자리에 새 카드를 만들어 잇습니다.
          addLinked(store.node(g.from)!, g.side, world);
        }
        break;
      }
    }
    // 손가락으로 두 번 두드리기
    if (tapped && e.pointerType !== 'mouse') {
      const now = performance.now();
      const last = lastTap.current;
      if (last && now - last.t < 320 && Math.hypot(p.x - last.p.x, p.y - last.p.y) < 30) {
        lastTap.current = undefined;
        onDouble(under(e), world);
      } else lastTap.current = { t: now, p };
    }
  }

  function finishStroke() {
    const pts = store.state.stroke ?? [];
    store.set({ stroke: undefined });
    if (pts.length < 2) return;
    const { size, color } = prefs.pen;
    const xs = pts.filter((_, i) => i % 2 === 0),
      ys = pts.filter((_, i) => i % 2 === 1);
    const pad = size;
    const x = Math.floor(Math.min(...xs) - pad),
      y = Math.floor(Math.min(...ys) - pad);
    const w = Math.ceil(Math.max(...xs) + pad - x),
      h = Math.ceil(Math.max(...ys) + pad - y);
    const points = pts.map((v, i) => Math.round((v - (i % 2 ? y : x)) * 10) / 10);
    store.addNode({ id: newId(), type: 'text', text: '', x, y, width: w, height: h, ...(color ? { color } : {}), ink: { points, w, h, size } }, { select: false });
  }

  // 키보드

  const sel = s.selectedNodes;
  const visible = store.visible;
  // 움직이는 동안에는 지금 자리로 그립니다.
  const shown = useMemo(() => (s.motion ? visible.map((n) => (s.motion!.has(n.id) ? { ...n, ...s.motion!.get(n.id)! } : n)) : visible), [visible, s.motion]);
  const folds = useMemo(() => foldSides(doc, store.folds.counts), [doc, store]);
  const selectedList = useMemo(() => shown.filter((n) => sel.has(n.id)), [shown, sel]);

  const lit = useMemo(() => {
    const roots = focus?.filter((id) => store.node(id));
    if (!roots?.length) return undefined;
    const out = new Set(roots);
    for (const id of roots) {
      const n = store.node(id)!;
      if (n.type === 'group') for (const c of childrenOf(n, doc.nodes)) out.add(c.id);
    }
    for (const id of [...out]) for (const k of branchOf(store.tree, id)) out.add(k);
    if (s.editing) out.add(s.editing.id);
    return out;
  }, [focus, doc, s.editing, store]);
  const focusBranch = (ids = nodeIds()) => {
    if (!ids.length) return setFocus(undefined);
    setFocus(ids);
    const all = new Set(ids.flatMap((id) => [id, ...branchOf(store.tree, id)]));
    reveal([...all]);
  };

  const nudge = (dx: number, dy: number) => {
    store.updateNodes((n) => ({ ...n, x: n.x + dx, y: n.y + dy }), store.carry());
  };
  const setColor = (color?: string) => {
    const { selectedNodes, selectedEdges } = store.state;
    const doc = store.doc;
    store.commit({
      ...doc,
      nodes: doc.nodes.map((n) => {
        if (!selectedNodes.has(n.id)) return n;
        const { color: _c, ...rest } = n;
        return (color ? { ...rest, color } : rest) as CanvasNode;
      }),
      edges: doc.edges.map((ed) => {
        if (!selectedEdges.has(ed.id)) return ed;
        const { color: _c, ...rest } = ed;
        return (color ? { ...rest, color } : rest) as CanvasEdge;
      }),
    });
  };
  const duplicate = () => {
    const picked = store.carry();
    const nodes = store.doc.nodes.filter((n) => picked.has(n.id));
    if (!nodes.length) return;
    const box = boundsOf(nodes)!;
    const ids = new Set(nodes.map((n) => n.id));
    store.insert(nodes, store.doc.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)), { x: box.x + 40, y: box.y + 40 });
  };

  // 캔버스와 개요

  const rows = useMemo(() => (outline ? outlineRows(doc, store.tree) : []), [outline, doc, store]);
  const showOutline = (on: boolean) => {
    if (on === outline) return;
    finishEditing();
    setOutlineState((lastOutline = on));
    store.set({ hovered: undefined, tool: 'select' });
    const n = one();
    // 개요에서 고른 카드가 캔버스 밖이나 접은 가지 속에 있으면 찾아갑니다.
    if (!on && n) store.folds.hidden.has(n.id) ? focusNode(n) : reveal([n.id]);
  };
  // 섹션 이름이나 연결 이름처럼 개요에 자리가 없는 것을 쓰게 되면 캔버스로 돌아갑니다.
  const strayEdit = outline && !!s.editing && !rows.some((r) => !r.ref && r.node.id === s.editing!.id);
  useEffect(() => {
    if (strayEdit) setOutlineState((lastOutline = false));
  }, [strayEdit]);
  /** 개요에서 다르게 움직이는 키. 캔버스와 같은 키면 'same'을 돌려줍니다. */
  function rowKey(e: KeyboardEvent): boolean | 'same' {
    const n = one();
    const list = rows.filter((r) => !r.ref);
    const i = n ? list.findIndex((r) => r.node.id === n.id) : -1;
    const row = list[i] as (typeof list)[number] | undefined;
    const go = (id?: string) => id && store.select([id]);
    if (mod(e)) return ['=', '+', '-', '0'].includes(e.key) ? false : 'same';
    if (e.key === 'ArrowDown') go((list[i + 1] ?? row ?? list[0])?.node.id);
    else if (e.key === 'ArrowUp') go((list[i < 0 ? list.length - 1 : i - 1] ?? row)?.node.id);
    else if (e.key === 'ArrowLeft') row?.kids && !row.hidden ? toggleFold([row.node.id]) : go(row?.parent);
    else if (e.key === 'ArrowRight') row?.hidden ? toggleFold([row.node.id]) : row?.kids && go(list[i + 1]?.node.id);
    else if (e.key === 'Enter') addRow(n);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && row) {
      const next = (list[i - 1] ?? list[i + 1])?.node.id;
      store.deleteSelection();
      go(next);
    } else return e.altKey || e.code === 'KeyF' || ['Tab', 'F2', '?', 'Escape', 'Delete', 'Backspace'].includes(e.key) ? !(e.key === 'Tab' && e.shiftKey) && 'same' : false;
    return true;
  }
  const addRow = (n?: CanvasNode) => (n && store.tree.up.has(n.id) ? addSibling(n) : addRoot(n));

  // 찾기

  const [find, setFind] = useState<Find & { open: boolean; focus: number }>({ q: '', to: '', replacing: false, open: false, focus: 0 });
  const matches = useMemo(() => (find.open ? findCards(doc, find.q) : []), [find.open, find.q, doc]);
  const foundAt = matches.findIndex((n) => sel.has(n.id) && sel.size === 1);
  const showFound = (n: CanvasNode) => {
    uncover(n);
    const v = store.state.view;
    const k = Math.min(1.5, Math.max(0.6, store.state.cam.k));
    const c = center(n);
    animateTo({ k, x: v.width / 2 - c.x * k, y: v.height / 2 - c.y * k });
    store.select([n.id]);
    blink(n.id);
  };
  const stepFound = (by: 1 | -1) => {
    if (!matches.length) return;
    const from = foundAt < 0 ? (by > 0 ? -1 : 0) : foundAt;
    showFound(matches[(from + by + matches.length) % matches.length]);
  };
  // 쓰는 동안에는 첫 카드로 데려가되, 접은 가지는 펼치지 않습니다.
  useEffect(() => {
    if (!find.open || !find.focus) return;
    const t = setTimeout(() => {
      const first = matches.find((n) => !store.folds.hidden.has(n.id));
      if (foundAt < 0 && first) showFound(first);
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find.q]);
  const openFind = () => {
    finishEditing();
    setFind((f) => ({ ...f, open: true, focus: f.focus + 1 }));
  };
  const closeFind = () => {
    setFind((f) => ({ ...f, open: false }));
    root.current?.focus({ preventScroll: true });
  };
  const replaceFound = (all: boolean) => {
    const here = matches[foundAt] as CanvasNode | undefined;
    if (!all && !here) return stepFound(1);
    const { doc: next, changed } = replaceText(store.doc, new Set(all ? matches.map((n) => n.id) : [here!.id]), find.q, find.to);
    store.commit(next);
    requestAnimationFrame(() => grow(changed));
    if (!all && matches.length > 1) showFound(matches[(foundAt + 1) % matches.length]);
  };

  // 할 수 있는 일들. 메뉴, ⌘K, 단축키가 같은 것을 씁니다.

  const nodeIds = () => [...store.state.selectedNodes];
  const one = () => (store.state.selectedNodes.size === 1 ? store.node(nodeIds()[0]) : undefined);
  /** 아래로 이어진 카드가 있는지. 참조로만 이어진 카드는 세지 않습니다. */
  function hasKids(id: string) {
    return !!store.tree.down.get(id)?.some((l) => !l.ref);
  }
  function toggleFold(ids: string[]) {
    const set = new Set(ids.filter(hasKids));
    if (!set.size) return;
    store.updateNodes((n) => {
      const { branchFolded, ...rest } = n;
      return (branchFolded ? rest : { ...rest, branchFolded: true }) as CanvasNode;
    }, set);
  }
  const unfoldAll = () =>
    store.updateNodes((n) => {
      const { branchFolded: _b, ...rest } = n;
      return rest as CanvasNode;
    }, new Set(store.folds.counts.keys()));
  const unfold = useCallback(
    (id: string) =>
      store.updateNodes((n) => {
        const { branchFolded: _b, ...rest } = n;
        return rest as CanvasNode;
      }, new Set([id])),
    [store],
  );
  /** 가지를 정리합니다. 카드를 골랐으면 그 가지만, 아니면 지도 전체를 다시 놓습니다. */
  function layout(mode: LayoutMode) {
    const ids = nodeIds();
    const some = ids.length > 1 || (ids.length === 1 && hasKids(ids[0]));
    store.commit(layoutTree(store.doc, mode, some ? ids : undefined, prefs.gap));
    if (!some) fitTo(store.visible);
  }
  const paintBranches = () => store.commit(colorBranches(store.doc, one()?.id));
  const applyLine = (e: CanvasEdge, p: LinePatch): CanvasEdge => {
    const next = p.style ? styleEdge(e, p.style) : e;
    return p.ends ? { ...next, fromEnd: p.ends[0], toEnd: p.ends[1] } : next;
  };
  const lookOf = (e: LineLook): LineLook => ({ ...(e.fromEnd ? { fromEnd: e.fromEnd } : {}), ...(e.toEnd ? { toEnd: e.toEnd } : {}), ...(e.styleAttributes ? { styleAttributes: e.styleAttributes } : {}) });
  const wearLine = (e: CanvasEdge, look: LineLook): CanvasEdge => {
    const { fromEnd: _f, toEnd: _t, styleAttributes: _s, ...rest } = e;
    return { ...rest, ...lookOf(look) } as CanvasEdge;
  };
  const allLines = (look: LineLook) => store.commit({ ...store.doc, edges: store.doc.edges.map((e) => wearLine(e, look)) });

  /** 카드와 글, 도형 사이를 오갑니다. */
  function setShape(shape: ShapeName) {
    store.updateNodes((n) => {
      if (n.type !== 'text' || n.ink) return n;
      if (shape === 'text') {
        if (isPlain(n)) return n;
        const text = n.text.replace(/^#{1,6}\s+/gm, '').replace(/\*\*(.+?)\*\*/g, '$1');
        return refit(root.current!, styleNode({ ...n, text }, { border: 'invisible', shape: undefined, font: n.styleAttributes?.font ?? font }));
      }
      const next = styleNode(n, { border: undefined, shape: shape === 'card' ? undefined : shape, wrap: undefined, ...(isPlain(n) ? { fontSize: undefined } : {}) });
      const size = sizeForNode(next);
      const keep = !isPlain(n) && shape !== 'diamond' && shape !== 'circle';
      const width = keep ? n.width : size.width,
        height = keep ? Math.max(n.height, size.height) : size.height;
      return { ...next, width, height, x: Math.round(n.x + (n.width - width) / 2), y: Math.round(n.y + (n.height - height) / 2) };
    });
    setTimeout(() => grow(nodeIds()), 420);
  }
  function setText(patch: Partial<NodeStyle>) {
    if ('font' in patch && store.selectedNodeList.some(isPlain)) setPrefs({ font: patch.font ?? 'sans' });
    store.updateNodes((n) => {
      if (n.type !== 'text' || n.ink) return n;
      const next = styleNode(n, patch);
      return isPlain(next) ? refit(root.current!, next) : next;
    });
    requestAnimationFrame(() => grow(nodeIds()));
  }
  function reorder(front: boolean) {
    const ids = store.carry();
    const a = store.doc.nodes.filter((n) => ids.has(n.id)),
      b = store.doc.nodes.filter((n) => !ids.has(n.id));
    store.commit({ ...store.doc, nodes: front ? [...b, ...a] : [...a, ...b] });
  }
  function copyLook() {
    const n = store.selectedNodeList[0];
    const e = store.doc.edges.find((x) => store.state.selectedEdges.has(x.id));
    if (n) copiedLook = { color: n.color, node: n.styleAttributes ?? {} };
    else if (e) copiedLook = { color: e.color, edge: lookOf(e) };
  }
  function pasteLook() {
    const look = copiedLook;
    if (!look) return;
    const { selectedNodes, selectedEdges, doc } = store.state;
    const tint = <T extends { color?: string }>(x: T): T => {
      const { color: _c, ...rest } = x;
      return (look.color ? { ...rest, color: look.color } : rest) as T;
    };
    store.commit({
      ...doc,
      nodes: doc.nodes.map((n) => {
        if (!selectedNodes.has(n.id)) return n;
        if (!look.node || n.type !== 'text' || n.ink) return tint(n);
        const { styleAttributes: _s, ...bare } = tint(n);
        return refit(root.current!, styleNode(bare as CanvasNode, look.node));
      }),
      edges: doc.edges.map((e) => (selectedEdges.has(e.id) ? (look.edge ? wearLine(tint(e), look.edge) : tint(e)) : e)),
    });
    requestAnimationFrame(() => grow(nodeIds()));
  }
  function chain() {
    const list = [...store.selectedNodeList].sort((a, b) => a.x - b.x || a.y - b.y);
    store.begin();
    for (let i = 1; i < list.length; i++) store.addEdge({ fromNode: list[i - 1].id, toNode: list[i].id });
    store.end();
  }
  /** 목록을 지도로 바꿔 넣습니다. 바꿀 수 없는 글이면 false */
  function insertOutline(text: string, at?: Point) {
    const map = fromOutline(text);
    if (!map) return false;
    store.insert(map.nodes, map.edges, at ?? (store.doc.nodes.length ? { x: boundsOf(store.doc.nodes)!.x, y: boundsOf(store.doc.nodes)!.y + boundsOf(store.doc.nodes)!.height + 120 } : { x: 0, y: 0 }));
    const added = nodeIds();
    requestAnimationFrame(() => grow(added));
    fitTo(store.selectedNodeList);
    return true;
  }
  function explode() {
    const n = one();
    if (n?.type !== 'text') return;
    const map = fromOutline(n.text, 'right');
    if (!map) return;
    store.begin();
    store.deleteSelection();
    store.insert(map.nodes, map.edges, { x: n.x, y: n.y });
    store.end();
    const added = nodeIds();
    requestAnimationFrame(() => grow(added));
  }
  const copyText = (cut = false) => {
    const text = toClipboard(store.doc, store.carry());
    navigator.clipboard
      ?.writeText(text)
      .then(() => cut && store.deleteSelection())
      .catch(() => {});
  };
  const pasteHere = (at: Point) => {
    navigator.clipboard
      ?.readText()
      .then((t) => pasteText(t, at))
      .catch(() => {});
  };

  // 발표

  function startPresent() {
    showOutline(false);
    finishEditing();
    const groups = store.visible.filter((n) => n.type === 'group').sort((a, b) => a.y - b.y || a.x - b.x);
    const steps = groups.length > 1 ? groups.map((g) => g.id) : readingOrder({ ...store.doc, nodes: store.visible }).map((r) => r.node.id);
    if (!steps.length) return;
    store.select();
    store.set({ hovered: undefined, tool: 'select' });
    setPresent({ steps, i: 0, back: store.state.cam });
    root.current?.requestFullscreen?.().catch(() => {});
  }
  function goStep(i: number) {
    if (!present) return;
    if (i >= present.steps.length) return endPresent();
    if (i >= 0) setPresent({ ...present, i });
  }
  function endPresent() {
    if (!present) return;
    setPresent(undefined);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    animateTo(present.back);
  }
  const stepNode = present && store.node(present.steps[present.i]);
  useEffect(() => {
    if (!stepNode || !view.width) return;
    glide.to(fitBox(stepNode, view, Math.min(view.width, view.height) * (stepNode.type === 'group' ? 0.06 : 0.22), stepNode.type === 'group' ? 2 : 1.5), 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepNode?.id, view.width, view.height]);

  const lineCommands: Command[] = [
    { id: 'lines-curve', name: '모든 선을 곡선으로', run: () => store.commit({ ...store.doc, edges: store.doc.edges.map((e) => styleEdge(e, { pathfindingMethod: undefined })) }) },
    { id: 'lines-elbow', name: '모든 선을 직각으로', run: () => store.commit({ ...store.doc, edges: store.doc.edges.map((e) => styleEdge(e, { pathfindingMethod: 'square' })) }) },
    { id: 'lines-straight', name: '모든 선을 직선으로', run: () => store.commit({ ...store.doc, edges: store.doc.edges.map((e) => styleEdge(e, { pathfindingMethod: 'direct' })) }) },
  ];
  const mapCommands = (): Command[] => [
    outline ? { id: 'canvas', name: '캔버스 보기', hint: '⌘1', run: () => showOutline(false) } : { id: 'list', name: '개요 보기', hint: '⌘2', run: () => showOutline(true) },
    { id: 'present', name: '발표하기', run: startPresent },
    { id: 'layout-mindmap', name: '정리: 마인드맵', run: () => layout('mindmap') },
    { id: 'layout-right', name: '정리: 오른쪽으로', run: () => layout('right') },
    { id: 'layout-down', name: '정리: 아래로', run: () => layout('down') },
    { id: 'layout-radial', name: '정리: 사방으로', run: () => layout('radial') },
    { id: 'colors', name: '가지마다 색 입히기', run: paintBranches },
    ...(store.folds.counts.size ? [{ id: 'unfold-all', name: '접은 가지 모두 펼치기', run: unfoldAll }] : []),
    ...(doc.edges.length ? lineCommands : []),
    { id: 'panel', name: prefs.panel ? '속성 닫기' : '속성 열기', hint: 'I', run: () => setPrefs({ panel: !prefs.panel }) },
    { id: 'find', name: '카드의 글 찾아 바꾸기', hint: '⌘F', run: openFind },
    { id: 'outline', name: '목록으로 지도 만들기', run: () => setOverlay('outline') },
    { id: 'fit', name: '전체 보기', hint: '⇧1', run: () => fitTo(store.visible) },
    { id: 'help', name: '단축키 보기', hint: '?', run: () => setOverlay('help') },
  ];
  const command = (id: string) => [...mapCommands(), ...(props.commands ?? [])].find((c) => c.id === id);

  /** 오른쪽 버튼을 누른 자리에 맞는 메뉴 */
  function menuFor(world: Point): MenuItem[] {
    const nodes = store.selectedNodeList;
    const edges = store.doc.edges.filter((e) => store.state.selectedEdges.has(e.id));
    const del: MenuItem = { id: 'delete', name: '지우기', hint: 'Delete', danger: true, run: () => store.deleteSelection() };
    const looks: MenuItem[] = [
      { id: 'copy-look', name: '꾸밈 복사', hint: '⌥⌘C', run: copyLook },
      ...(copiedLook ? [{ id: 'paste-look', name: '꾸밈 붙이기', hint: '⌥⌘V', run: pasteLook }] : []),
    ];
    if (nodes.length) {
      const n = nodes.length === 1 ? nodes[0] : undefined;
      const kids = n && hasKids(n.id);
      const card = n && n.type !== 'group' && !isInk(n);
      return [
        ...(n && n.type !== 'file' && !isInk(n) ? [{ id: 'edit', name: '고쳐 쓰기', hint: '⌘Enter', run: () => startEditing('node', n.id) }] : []),
        ...(card
          ? [
              { id: 'child', name: '이어진 카드 만들기', hint: 'Tab', run: () => addChild(n) },
              { id: 'sibling', name: '나란한 카드 만들기', hint: store.tree.up.has(n.id) ? 'Enter' : '⇧Enter', run: () => addSibling(n) },
            ]
          : []),
        ...(kids ? [{ id: 'fold', name: n.branchFolded ? '가지 펼치기' : '가지 접기', hint: '⌥.', run: () => toggleFold([n.id]) }] : []),
        ...(nodes.some((x) => !isInk(x)) ? [{ id: 'focus', name: '이 가지만 보기', hint: 'F', run: () => focusBranch() }] : []),
        ...(n?.type === 'text' && fromOutline(n.text) ? [{ id: 'explode', name: '목록을 가지로 펼치기', run: explode }] : []),
        ...(kids || nodes.length > 1 ? [{ id: 'layout', name: '정리', row: <LayoutButtons onPick={layout} /> }] : []),
        ...(kids ? [{ id: 'colors', name: '가지마다 색 입히기', run: paintBranches }] : []),
        ...(nodes.length > 1
          ? [
              { id: 'chain', name: '왼쪽부터 차례로 잇기', run: chain },
              { id: 'group', name: '섹션으로 묶기', hint: '⌘G', run: () => void store.groupSelection() },
            ]
          : []),
        ...(n?.type === 'group'
          ? [
              { id: 'zoom', name: '이 섹션 크게 보기', hint: '⇧2', run: () => fitTo([n]) },
              { id: 'hug', name: '안에 든 카드에 맞추기', run: () => store.hugSection(n.id) },
            ]
          : []),
        ...(nodes.some((x) => x.type === 'group') ? [{ id: 'ungroup', name: '섹션 풀기', hint: '⇧⌘G', run: () => store.ungroup() }] : []),
        { id: 'color', name: '색', row: <Swatches value={nodes.every((x) => x.color === nodes[0].color) ? nodes[0].color : undefined} onPick={setColor} presets /> },
        'line',
        { id: 'copy', name: '복사', hint: '⌘C', run: () => copyText() },
        { id: 'cut', name: '잘라내기', hint: '⌘X', run: () => copyText(true) },
        { id: 'duplicate', name: '복제', hint: '⌘D', run: duplicate },
        ...looks,
        'line',
        { id: 'front', name: '맨 앞으로', hint: '⌘]', run: () => reorder(true) },
        { id: 'back', name: '맨 뒤로', hint: '⌘[', run: () => reorder(false) },
        del,
      ];
    }
    if (edges.length)
      return [
        ...(edges.length === 1 ? [{ id: 'label', name: '이름표 쓰기', hint: 'Enter', run: () => startEditing('edge', edges[0].id) }] : []),
        { id: 'swap', name: '방향 바꾸기', run: swapEnds },
        { id: 'everywhere', name: '이 모양을 모든 선에', run: () => allLines(edges[0]) },
        ...looks,
        'line',
        del,
      ];
    return [
      { id: 'write', name: '여기에 바로 쓰기', hint: 'T', run: () => writeAt(world) },
      { id: 'card', name: '여기에 카드', hint: 'N', run: () => addShape('card', world) },
      { id: 'section', name: '여기에 섹션', hint: 'S', run: () => void store.groupSelection(world) },
      { id: 'paste', name: '여기에 붙여넣기', hint: '⌘V', run: () => pasteHere(world) },
      { id: 'all', name: '모두 고르기', hint: '⌘A', run: () => store.select(store.visible.map((n) => n.id)) },
      'line',
      ...(doc.nodes.length > 1 ? [{ id: 'layout', name: '정리', row: <LayoutButtons onPick={layout} /> }] : []),
      ...mapCommands().filter((c) => !c.id.startsWith('layout') && c.id !== 'help'),
      ...(props.commands?.length ? (['line', ...props.commands] as MenuItem[]) : []),
    ];
  }
  const swapEnds = () => store.updateEdges((ed) => ({ ...ed, fromNode: ed.toNode, toNode: ed.fromNode, fromSide: ed.toSide, toSide: ed.fromSide, fromEnd: ed.toEnd ?? 'arrow', toEnd: ed.fromEnd ?? 'none' }));

  if (props.handleRef)
    props.handleRef.current = {
      store,
      root: () => root.current,
      finish: finishEditing,
      run: (id) => command(id)?.run(),
      reveal,
      apply: async (change, fit) => {
        if (store.state.editing) {
          finishEditing();
          await nextFrame();
          await nextFrame();
        }
        store.commit(change(store.doc));
        if (fit?.length) {
          await nextFrame();
          await nextFrame();
          grow(fit, true);
        }
      },
    };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (mod(e) && !e.shiftKey && !e.altKey && /^Digit[12]$/.test(e.code) && !overlay && !menu && !present && !outside(e.target)) {
        e.preventDefault();
        return showOutline(e.code === 'Digit2');
      }
      if (isTyping(e.target) || overlay || menu || outside(e.target)) return;
      const st = store.state;
      const only = one();
      const k = e.key;
      if (present) {
        if (k === 'Escape') endPresent();
        else if (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ' || k === 'Enter' || k === 'PageDown') goStep(present.i + 1);
        else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') goStep(present.i - 1);
        else return;
        e.preventDefault();
        return;
      }
      if (outline) {
        const done = rowKey(e);
        if (done === true) e.preventDefault();
        if (done !== 'same') return;
      }
      if (mod(e) && k.toLowerCase() === 'z') store[e.shiftKey ? 'redo' : 'undo']();
      else if (mod(e) && k.toLowerCase() === 'y') store.redo();
      else if (mod(e) && k.toLowerCase() === 'a') store.select(store.visible.map((n) => n.id));
      else if (mod(e) && e.altKey && e.code === 'KeyC') copyLook();
      else if (mod(e) && e.altKey && e.code === 'KeyV') pasteLook();
      else if (e.code === 'Period' && (mod(e) || e.altKey) && !e.shiftKey) toggleFold(nodeIds());
      else if (mod(e) && (k === ']' || k === '[')) reorder(k === ']');
      else if (mod(e) && k.toLowerCase() === 'd') duplicate();
      else if (mod(e) && k.toLowerCase() === 'g') {
        if (e.shiftKey) store.ungroup();
        else store.groupSelection();
      } else if (mod(e) && e.code === 'KeyK') setOverlay('search');
      else if (mod(e) && e.code === 'KeyF') openFind();
      else if (mod(e) && (k === '=' || k === '+')) glide.chase((c) => zoomAt(c, 1.25, { x: st.view.width / 2, y: st.view.height / 2 }));
      else if (mod(e) && k === '-') glide.chase((c) => zoomAt(c, 0.8, { x: st.view.width / 2, y: st.view.height / 2 }));
      else if (mod(e) && k === '0') animateTo(zoomAt(st.cam, 1 / st.cam.k, { x: st.view.width / 2, y: st.view.height / 2 }));
      else if (mod(e) && k === 'Enter' && only) startEditing('node', only.id);
      else if (mod(e)) return;
      else if (e.shiftKey && (e.code === 'Digit1' || k === '!')) fitTo(store.visible);
      else if (e.shiftKey && (e.code === 'Digit2' || k === '@')) fitTo(store.selectedNodeList.length ? store.selectedNodeList : store.visible);
      else if (e.altKey && /^Digit[0-6]$/.test(e.code)) setColor(e.code === 'Digit0' ? undefined : e.code.slice(5));
      else if (k === 'Delete' || k === 'Backspace') store.deleteSelection();
      else if (k === 'Escape' && find.open) closeFind();
      else if (k === 'Escape' && lit) setFocus(undefined);
      else if (k === 'Escape') {
        store.select();
        store.set({ tool: 'select' });
      } else if (k === 'Enter' && only && (e.shiftKey || (only.type !== 'group' && store.tree.up.has(only.id)))) addSibling(only);
      else if (k === 'Enter' || k === 'F2') {
        if (only) startEditing('node', only.id);
        else if (st.selectedEdges.size === 1) startEditing('edge', [...st.selectedEdges][0]);
        else return;
      } else if (k === 'Tab' && only && only.type !== 'group') addChild(only, e.shiftKey ? 'bottom' : undefined);
      else if (k.startsWith('Arrow') && st.selectedNodes.size) {
        const step = (prefs.grid ? 20 : 1) * (e.shiftKey ? 5 : 1);
        nudge(k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0);
      } else if (k.startsWith('Arrow')) {
        const d = 80;
        glide.chase((c) => ({ ...c, x: c.x + (k === 'ArrowLeft' ? d : k === 'ArrowRight' ? -d : 0), y: c.y + (k === 'ArrowUp' ? d : k === 'ArrowDown' ? -d : 0) }));
      } else if (e.code === 'KeyV') store.set({ tool: 'select' });
      else if (e.code === 'KeyI') setPrefs({ panel: !prefs.panel });
      else if (e.code === 'KeyF') focusBranch(lit ? [] : undefined);
      else if (e.code === 'KeyH') store.set({ tool: 'hand' });
      else if (e.code === 'KeyN') addShapeCenter('card');
      else if (e.code === 'KeyT') store.set({ tool: 'text' });
      else if (e.code === 'KeyP') store.set({ tool: 'pen' });
      else if (e.code === 'KeyS') store.set({ tool: 'section' });
      else if (k === '?') setOverlay('help');
      else if (k === ' ') {
        if (!e.repeat) setSpace(true);
      } else return;
      e.preventDefault();
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === ' ') setSpace(false);
    }
    function onCopy(e: ClipboardEvent) {
      if (isTyping(e.target) || outside(e.target) || !store.state.selectedNodes.size) return;
      e.clipboardData?.setData('text/plain', toClipboard(store.doc, store.carry()));
      e.preventDefault();
      if (e.type === 'cut') store.deleteSelection();
    }
    function onPaste(e: ClipboardEvent) {
      if (isTyping(e.target) || overlay || present || outside(e.target)) return;
      const data = e.clipboardData;
      if (!data) return;
      const at = pasteSpot();
      const image = [...data.files].find((f) => f.type.startsWith('image/'));
      e.preventDefault();
      if (image) addImage(image, at);
      else pasteText(data.getData('text/plain'), at);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
      window.removeEventListener('paste', onPaste);
    };
  });

  // 화면 위에 그릴 것들

  const single = selectedList.length === 1 ? selectedList[0] : undefined;
  const busy = gesture.current.kind === 'rewire' || gesture.current.kind === 'move' || gesture.current.kind === 'resize' || !!s.marquee || !!s.wire;
  const atShown = (id?: string) => (id ? shown.find((n) => n.id === id) : undefined);
  const portNode = !s.editing && !present && s.tool === 'select' ? (s.wire ? undefined : (atShown(s.hovered) ?? single)) : undefined;
  const folder = portNode && !busy && hasKids(portNode.id) ? { node: portNode, side: foldSides(doc, new Map([[portNode.id, 1]])).get(portNode.id)?.side ?? 'right' } : undefined;
  const wired = !busy && !s.editing && s.selectedEdges.size === 1 && !sel.size ? doc.edges.find((e) => s.selectedEdges.has(e.id)) : undefined;
  const wiredPath = useMemo(() => {
    const a = wired && shown.find((n) => n.id === wired.fromNode),
      b = wired && shown.find((n) => n.id === wired.toNode);
    return a && b ? routeEdge(a, b, wired, shown) : undefined;
  }, [wired, shown]);
  const selBox = useMemo(() => boundsOf(selectedList), [selectedList]);
  const selEdges = useMemo(() => doc.edges.filter((e) => s.selectedEdges.has(e.id)), [doc.edges, s.selectedEdges]);

  let barAt: { at: Point; below: boolean } | undefined;
  if (!busy && !s.editing && !menu && !present && !outline && !s.motion && (selBox || selEdges.length)) {
    let top: number, bottom: number, mid: number, left: number, right: number;
    if (selBox) {
      const a = toScreen(cam, { x: selBox.x, y: selBox.y });
      const b = toScreen(cam, { x: selBox.x + selBox.width, y: selBox.y + selBox.height });
      top = a.y - (single?.type === 'group' ? 40 * Math.max(cam.k, 1) : 0);
      bottom = b.y;
      mid = (a.x + b.x) / 2;
      left = a.x;
      right = b.x;
    } else {
      const ends = selEdges.flatMap((ed) => [atShown(ed.fromNode), atShown(ed.toNode)]).filter(Boolean) as CanvasNode[];
      const box = boundsOf(ends) ?? { x: 0, y: 0, width: 0, height: 0 };
      const c = toScreen(cam, wiredPath?.mid ?? center(box));
      top = c.y - 30;
      bottom = c.y + 30;
      mid = c.x;
      left = c.x - 30;
      right = c.x + 30;
    }
    // 고른 것이 화면 밖에 있으면 막대를 엉뚱한 곳에 띄우지 않습니다.
    const visible = bottom > 60 && top < view.height - 90 && right > 0 && left < view.width;
    const below = top < 120;
    const y = below ? Math.min(bottom + 14, view.height - 140) : top - 14;
    if (visible) barAt = { at: { x: Math.max(150, Math.min(view.width - 150, mid)), y: Math.max(70, y) }, below };
  }

  const editor = (n: CanvasNode) => <NodeEditor key={n.id} node={n} store={store} onDone={finishEditing} onChild={childWhileEditing} row={outline} />;
  const edgeEditor = (ed: CanvasEdge) => <EdgeLabelEditor key={ed.id} edge={ed} store={store} onDone={finishEditing} />;

  const wirePath = s.wire
    ? (() => {
        const from = store.node(s.wire.from);
        if (!from) return null;
        const target = store.node(s.wire.target);
        const to = target && s.wire.targetSide ? anchor(target, s.wire.targetSide) : s.wire.to;
        return <path className="atlas-wire" d={looseCurve(from, s.wire.side, to, target ? s.wire.targetSide : undefined)} />;
      })()
    : null;

  return (
    <AssetsContext.Provider value={assets}>
      <div
        ref={root}
        className={'atlas-root atlas-viewport atlas-editor' + (props.fitText ? ' atlas-fit' : '') + (props.className ? ' ' + props.className : '')}
        data-theme={props.theme}
        data-tool={space ? 'hand' : s.tool}
        data-present={present ? '' : undefined}
        data-outline={outline || undefined}
        data-panning={panning || undefined}
        tabIndex={0}
        style={{ ...gridBackground(cam) }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(e) => e.pointerType === 'mouse' && gesture.current.kind === 'none' && s.hovered && store.set({ hovered: undefined })}
        onDoubleClick={(e) => {
          // 손가락은 따로 두 번 두드리기를 셉니다. 브라우저가 보내는 dblclick까지 받으면 카드가 두 장 생깁니다.
          if (lastPointer.current !== 'mouse') return;
          const target = under(e);
          if (present || store.state.tool === 'pen' || target.closest('[data-ui],.atlas-editing,[data-port],[data-handle],[data-end]')) return;
          onDouble(target, toWorld(store.state.cam, local(e)));
        }}
        onContextMenu={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest('.atlas-editing')) return;
          e.preventDefault();
          // 손가락으로 길게 누르기는 여러 장 고르기에 씁니다.
          if (present || (t.closest('[data-ui]') && !t.closest('[data-row]')) || lastPointer.current === 'touch') return;
          finishEditing();
          const hit = under(e);
          const edge = hit.closest<HTMLElement>('[data-edge],[data-edge-label]');
          const id = hit.closest<HTMLElement>('[data-id]')?.dataset.id ?? hit.closest<HTMLElement>('[data-row]')?.dataset.row;
          if (edge) {
            const eid = edge.dataset.edge ?? edge.dataset.edgeLabel!;
            if (!store.state.selectedEdges.has(eid)) store.select([], [eid]);
          } else if (id) {
            if (!store.state.selectedNodes.has(id)) store.select([id]);
          } else store.select();
          setMenu({ at: { x: e.clientX, y: e.clientY }, items: menuFor(toWorld(store.state.cam, local(e))) });
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const at = toWorld(store.state.cam, local(e));
          const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
          if (files.length) files.forEach((f, i) => addImage(f, { x: at.x + i * 40, y: at.y + i * 40 }));
          else pasteText(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'), at);
        }}
      >
        <div className="atlas-world" data-far={cam.k < FAR || undefined} style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`, '--atlas-k': cam.k } as CSSProperties}>
          <Scene
            nodes={shown}
            edges={doc.edges}
            folds={folds}
            onUnfold={unfold}
            entering={s.entering}
            leaving={s.leaving}
            spotlight={stepNode && stepNode.type !== 'group' ? stepNode.id : undefined}
            lit={present ? undefined : lit}
            fitText={props.fitText}
            selectedNodes={s.selectedNodes}
            selectedEdges={s.selectedEdges}
            hovered={s.hovered}
            target={s.wire?.target ?? s.into}
            editingId={s.editing?.kind === 'node' && !outline ? s.editing.id : undefined}
            renderEditor={editor}
            editingEdgeId={s.editing?.kind === 'edge' ? s.editing.id : undefined}
            renderEdgeEditor={edgeEditor}
            svgOverlay={
              <>
                {wirePath}
                {s.stroke && <path className="atlas-stroke" d={inkPath(s.stroke)} strokeWidth={prefs.pen.size} style={prefs.pen.color ? { stroke: cssColor(prefs.pen.color) } : undefined} />}
              </>
            }
          >
            <div className="atlas-layer atlas-layer--overlay">
              {s.guides?.x && <div className="atlas-guide atlas-guide--v" style={{ left: s.guides.x.at, top: s.guides.x.from - 24, height: s.guides.x.to - s.guides.x.from + 48 }} />}
              {s.guides?.y && <div className="atlas-guide atlas-guide--h" style={{ top: s.guides.y.at, left: s.guides.y.from - 24, width: s.guides.y.to - s.guides.y.from + 48 }} />}
              {selBox && selectedList.length > 1 && <div className="atlas-selbox" style={{ left: selBox.x, top: selBox.y, width: selBox.width, height: selBox.height }} />}
              {single && !s.editing && !busy &&
                HANDLES.filter((h) => !isPlain(single) || h.length === 2 || h === 'e' || h === 'w').map((h) => (
                  <div
                    key={h}
                    className="atlas-handle"
                    data-handle={h}
                    data-node={single.id}
                    style={{
                      left: single.x + (h.includes('w') ? 0 : h.includes('e') ? single.width : single.width / 2),
                      top: single.y + (h.includes('n') ? 0 : h.includes('s') ? single.height : single.height / 2),
                    }}
                  />
                ))}
              {wired &&
                wiredPath &&
                (['from', 'to'] as const).map((end) => <div key={end} className="atlas-end" data-end={end} data-of={wired.id} style={{ left: wiredPath[end].x, top: wiredPath[end].y }} />)}
              {s.agent && (
                <div className="atlas-agent" style={{ left: s.agent.at.x, top: s.agent.at.y }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 3 20 10.5l-7 2-3 7z" />
                  </svg>
                  <span>{s.agent.label}</span>
                </div>
              )}
              {portNode &&
                !busy &&
                // 접은 숫자가 있는 쪽은 숫자를 누를 수 있게 비워 둡니다.
                SIDES.filter((side) => !(portNode.branchFolded && folder?.side === side)).map((side) => {
                  const a = anchor(portNode, side);
                  return <div key={side} className="atlas-port" data-port={side} data-node={portNode.id} style={{ left: a.x, top: a.y }} />;
                })}
              {flash && atShown(flash.id) && (
                <div key={flash.n} className="atlas-flash" style={{ left: atShown(flash.id)!.x, top: atShown(flash.id)!.y, width: atShown(flash.id)!.width, height: atShown(flash.id)!.height }} onAnimationEnd={() => setFlash(undefined)} />
              )}
              {folder && !folder.node.branchFolded && (
                <button
                  type="button"
                  className="atlas-folder"
                  data-ui
                  data-folder={folder.side}
                  aria-label="가지 접기"
                  title={`가지 접기 (${keyName('⌥.')})`}
                  style={{ left: anchor(folder.node, folder.side).x, top: anchor(folder.node, folder.side).y }}
                  onClick={() => toggleFold([folder.node.id])}
                >
                  −
                </button>
              )}
              {s.marquee && <div className="atlas-marquee" data-section={s.tool === 'section' || undefined} style={{ left: s.marquee.x, top: s.marquee.y, width: s.marquee.width, height: s.marquee.height }} />}
            </div>
          </Scene>
        </div>

        {outline && (
          <OutlineView
            rows={rows}
            selected={s.selectedNodes}
            lit={lit}
            editingId={s.editing?.kind === 'node' ? s.editing.id : undefined}
            editor={editor}
            onSelect={(id, more) => {
              finishEditing();
              if (more) store.toggleNode(id);
              else if (lastPointer.current === 'touch' && one()?.id === id) startEditing('node', id);
              else store.select([id]);
            }}
            onEdit={(id) => startEditing('node', id)}
            onFold={(id) => toggleFold([id])}
            onChild={addChild}
            onSibling={addRow}
            onNew={() => {
              finishEditing();
              addRoot();
            }}
            onMore={(at) => setMenu({ at, items: menuFor(store.viewCenter()) })}
            onUndo={() => store.undo()}
            onRedo={() => store.redo()}
            canUndo={s.canUndo}
            canRedo={s.canRedo}
          />
        )}
        {props.header && (
          <div className="atlas-corner atlas-corner--left" data-ui>
            {props.header}
          </div>
        )}
        <div className="atlas-corner atlas-corner--right" data-ui>
          {props.actions}
          <Btn label={outline ? '캔버스 보기' : '개요 보기'} shortcut={outline ? '⌘1' : '⌘2'} active={outline} onClick={() => showOutline(!outline)}>
            <Icon.List />
          </Btn>
          <Btn label="카드 찾기" shortcut="⌘K" onClick={() => setOverlay('search')}>
            <Icon.Search />
          </Btn>
          <Btn label={prefs.grid ? '격자에 맞추는 중' : '격자 맞춤 꺼짐'} active={prefs.grid} className="atlas-hide-narrow" onClick={() => setPrefs({ grid: !prefs.grid })}>
            <Icon.Grid />
          </Btn>
          <Btn label="단축키" shortcut="?" className="atlas-hide-narrow" onClick={() => setOverlay('help')}>
            <Icon.Help />
          </Btn>
        </div>

        {barAt && (
          <SelectionBar
            at={barAt.at}
            below={barAt.below}
            nodes={selectedList}
            edges={selEdges}
            onColor={setColor}
            onDelete={() => store.deleteSelection()}
            onEdit={
              single && single.type !== 'file' && !isInk(single)
                ? () => startEditing('node', single.id)
                : !selectedList.length && selEdges.length === 1
                  ? () => startEditing('edge', selEdges[0].id)
                  : undefined
            }
            panel={prefs.panel}
            onPanel={() => setPrefs({ panel: !prefs.panel })}
            onMore={(at) => setMenu({ at, items: menuFor(store.viewCenter()) })}
          />
        )}

        {prefs.panel && (
          <Inspector
            nodes={selectedList}
            edges={selEdges}
            tidy={selectedList.length > 1 || (!!single && hasKids(single.id))}
            gap={prefs.gap}
            onGap={(gap) => setPrefs({ gap })}
            onLayout={layout}
            onColor={setColor}
            onAlign={(m) => store.commit({ ...store.doc, nodes: align(store.doc.nodes, [...store.state.selectedNodes], m) })}
            onDistribute={(axis) => store.commit({ ...store.doc, nodes: distribute(store.doc.nodes, [...store.state.selectedNodes], axis) })}
            onArrange={(axis) => store.commit({ ...store.doc, nodes: arrange(store.doc.nodes, [...store.state.selectedNodes], axis) })}
            onLine={(p) => store.updateEdges((ed) => applyLine(ed, p))}
            onLineEverywhere={() => selEdges[0] && allLines(selEdges[0])}
            onLineDefault={() => selEdges[0] && setPrefs({ line: lookOf(selEdges[0]) })}
            onSwap={swapEnds}
            onShape={setShape}
            onText={setText}
            onClose={() => setPrefs({ panel: false })}
          />
        )}

        <Toolbar
          tool={s.tool}
          setTool={(tool: Tool) => store.set({ tool })}
          onShape={addShapeCenter}
          onGroup={() => (store.selectedNodeList.length ? void store.groupSelection() : store.set({ tool: s.tool === 'section' ? 'select' : 'section' }))}
          onImage={() => fileInput.current?.click()}
          onLink={() => {
            const node = linkNode(store.viewCenter(), '');
            store.addNode({ ...node, height: 120 }, { edit: true });
          }}
          onUndo={() => store.undo()}
          onRedo={() => store.redo()}
          canUndo={s.canUndo}
          canRedo={s.canRedo}
          line={prefs.line}
          onLine={(p) => setPrefs({ line: lookOf(applyLine(prefs.line as CanvasEdge, p)) })}
          onLineEverywhere={() => allLines(prefs.line)}
          onLayout={layout}
          gap={prefs.gap}
          setGap={(gap) => setPrefs({ gap })}
          onColorBranches={paintBranches}
          onOutline={() => setOverlay('outline')}
          pen={prefs.pen}
          setPen={(p) => setPrefs({ pen: { ...prefs.pen, ...p } })}
        />
        <div className="atlas-corner atlas-corner--bottom-right">
          {prefs.minimap && doc.nodes.length > 0 && <Minimap nodes={shown} cam={cam} view={view} onJump={(p) => setCam((c) => ({ ...c, x: view.width / 2 - p.x * c.k, y: view.height / 2 - p.y * c.k }))} />}
          <ZoomControls
            k={cam.k}
            onZoom={(f) => animateTo(zoomAt(cam, f, { x: view.width / 2, y: view.height / 2 }))}
            onFit={() => fitTo(store.visible)}
            onReset={() => animateTo(zoomAt(cam, 1 / cam.k, { x: view.width / 2, y: view.height / 2 }))}
            minimap={prefs.minimap}
            onMinimap={() => setPrefs({ minimap: !prefs.minimap })}
          />
        </div>
        {find.open && !present && (
          <FindBar
            find={find}
            onChange={(p) => setFind((f) => ({ ...f, ...p, focus: f.focus || 1 }))}
            at={foundAt}
            total={matches.length}
            focus={find.focus}
            canReplace={foundAt >= 0 && canReplace(matches[foundAt])}
            onStep={stepFound}
            onReplace={replaceFound}
            onClose={closeFind}
          />
        )}
        {lit && !present && (
          <div className="atlas-focusing" data-ui>
            <span>가지 하나만 보는 중</span>
            <Btn label="모두 보기" shortcut="Esc" onClick={() => setFocus(undefined)}>
              모두 보기
            </Btn>
          </div>
        )}
        {!doc.nodes.length && (
          <div className="atlas-empty">
            <strong>빈 캔버스</strong>
            <span>아무 데나 두 번 누르고 바로 써 보세요.</span>
          </div>
        )}

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const at = store.viewCenter();
            [...(e.target.files ?? [])].forEach((f, i) => addImage(f, { x: at.x + i * 40, y: at.y + i * 40 }));
            e.target.value = '';
          }}
        />
        {overlay === 'search' && (
          <SearchPalette
            nodes={doc.nodes}
            commands={[...(props.commands ?? []), ...mapCommands()]}
            onClose={() => setOverlay(undefined)}
            onPick={(n, q) => {
              setOverlay(undefined);
              focusNode(n);
              // 같은 글이 있는 카드가 더 있으면 이어서 볼 수 있게 찾기 막대를 남깁니다.
              const more = findCards(store.doc, q);
              if (more.length > 1 && more.some((x) => x.id === n.id)) setFind((f) => ({ ...f, q, open: true, focus: 0 }));
            }}
          />
        )}
        {overlay === 'outline' && <OutlineDialog onMake={(t) => insertOutline(t)} onClose={() => setOverlay(undefined)} />}
        {menu && <ContextMenu at={menu.at} items={menu.items} onClose={closeMenu} />}
        {present && <PresentBar i={present.i} total={present.steps.length} onGo={goStep} onEnd={endPresent} />}
        {overlay === 'help' && <HelpSheet onClose={() => setOverlay(undefined)} />}
      </div>
    </AssetsContext.Provider>
  );
}
