import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  OPPOSITE,
  align,
  anchor,
  arrange,
  boundsOf,
  contains,
  distribute,
  fitBox,
  looseCurve,
  moveSet,
  nearestSide,
  newId,
  overlaps,
  pointIn,
  snapMove,
  snapResize,
  snapToGrid,
  toScreen,
  toWorld,
  zoomAt,
  type Box,
  type Camera,
  type CanvasData,
  type CanvasEdge,
  type CanvasNode,
  type Handle,
  type Point,
  type Side,
} from '@atlas/core';
import { AssetsContext, Pinch, Scene, gridBackground, isImagePath, useSize, useWheel, type Assets } from '@atlas/renderer';
import { EditorStore, useEditorState, type Tool } from './store';
import { CARD, fromClipboard, imageSize, isUrl, linkNode, nextSpot, textNode, toClipboard } from './actions';
import { HelpSheet, Minimap, SearchPalette, SelectionBar, Toolbar, ZoomControls, Btn } from './Chrome';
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
  /** 바깥에서 편집기를 다룰 때 씁니다. */
  storeRef?: React.MutableRefObject<EditorStore | null>;
};

type Gesture =
  | { kind: 'pan'; last: Point; start: Point; moved: boolean; touch: boolean; timer?: number }
  | { kind: 'marquee'; start: Point; base: Set<string> }
  | { kind: 'move'; start: Point; screen: Point; ids: Set<string>; box: Box; doc: CanvasData; moved: boolean; toggle?: string; timer?: number; touch: boolean }
  | { kind: 'resize'; start: Point; node: CanvasNode; handle: Handle; doc: CanvasData }
  | { kind: 'wire'; from: string; side: Side; screen: Point; moved: boolean }
  | { kind: 'none' };

const PREFS_KEY = 'atlas:editor-prefs';
type Prefs = { grid: boolean; minimap: boolean };
function loadPrefs(): Prefs {
  try {
    return { grid: true, minimap: typeof window !== 'undefined' && window.innerWidth > 900, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    return { grid: true, minimap: true };
  }
}

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};
const mod = (e: KeyboardEvent | React.KeyboardEvent) => e.metaKey || e.ctrlKey;
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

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
  if (props.storeRef) props.storeRef.current = store;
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
  const [overlay, setOverlay] = useState<'search' | 'help'>();
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const gesture = useRef<Gesture>({ kind: 'none' });
  const pinch = useRef(new Pinch());
  const pointer = useRef<Point | undefined>(undefined);
  const lastTap = useRef<{ t: number; p: Point } | undefined>(undefined);
  const lastPointer = useRef('mouse');
  /** 편집기 밖(앱의 서랍이나 설정 창)에 초점이 있으면 단축키를 받지 않습니다. */
  const outside = (t: EventTarget | null) => t instanceof Node && t !== document.body && !root.current?.contains(t);
  const anim = useRef<number>(0);
  const assets = props.assets ?? {};

  // 카메라

  const setCam = useCallback((c: Camera | ((c: Camera) => Camera)) => {
    cancelAnimationFrame(anim.current);
    store.set({ cam: typeof c === 'function' ? c(store.state.cam) : c });
  }, [store]);
  const animateTo = useCallback(
    (target: Camera) => {
      cancelAnimationFrame(anim.current);
      const from = store.state.cam;
      const t0 = performance.now();
      const step = (t: number) => {
        // requestAnimationFrame 이 넘기는 시각은 그 프레임이 시작한 때라 t0 보다 앞설 수 있습니다. 0 아래로 내려가면 확대가 크게 튀어서 막아 둡니다.
        const p = Math.max(0, Math.min(1, (t - t0) / 260));
        const e = 1 - Math.pow(1 - p, 3);
        store.set({ cam: { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, k: from.k + (target.k - from.k) * e } });
        if (p < 1) anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    [store],
  );
  const fitTo = useCallback(
    (nodes: readonly CanvasNode[], animate = true) => {
      const box = boundsOf(nodes);
      const v = store.state.view;
      if (!v.width) return;
      const target = box ? fitBox(box, v, Math.min(64, v.width / 10), 1) : { x: v.width / 2, y: v.height / 2, k: 1 };
      if (animate) animateTo(target);
      else store.set({ cam: target });
    },
    [animateTo, store],
  );
  const focusNode = (n: CanvasNode) => {
    const v = store.state.view;
    const k = Math.min(1.5, Math.max(0.5, Math.min((v.width - 80) / n.width, (v.height - 200) / n.height)));
    animateTo({ k, x: v.width / 2 - (n.x + n.width / 2) * k, y: v.height / 2 - (n.y + n.height / 2) * k });
    store.select([n.id]);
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
      if (w.kind === 'zoom') setCam((c) => zoomAt(c, w.factor, w.at));
      else setCam((c) => ({ ...c, x: c.x + w.dx, y: c.y + w.dy }));
    },
    props.wheelZoom,
  );

  const local = (e: { clientX: number; clientY: number }) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // 카드 만들기와 고치기

  const finishEditing = useCallback(() => {
    const editing = store.state.editing;
    if (!editing) return;
    if (editing.fresh && editing.kind === 'node') {
      const n = store.node(editing.id);
      const empty = n && ((n.type === 'text' && !n.text.trim()) || (n.type === 'link' && !n.url.trim()));
      if (empty) {
        store.end();
        store.set({ editing: undefined });
        store.discard();
        store.select();
        root.current?.focus({ preventScroll: true });
        return;
      }
    }
    store.set({ editing: undefined });
    root.current?.focus({ preventScroll: true });
    // 글을 그린 뒤 넘치는 만큼 카드를 늘립니다. 같은 실행 취소 단계에 넣으려고 그다음에 닫습니다.
    const id = editing.kind === 'node' ? editing.id : undefined;
    requestAnimationFrame(() => {
      const node = store.node(id);
      const body = id && node?.type === 'text' ? root.current?.querySelector<HTMLElement>(`.atlas-node[data-id="${CSS.escape(id)}"] > .atlas-body`) : null;
      const over = body ? body.scrollHeight - body.clientHeight : 0;
      if (node && over > 1) store.updateNodes((n) => ({ ...n, height: Math.ceil(n.height + over) }), new Set([node.id]));
      store.end();
    });
  }, [store]);

  const startEditing = useCallback(
    (kind: 'node' | 'edge', id: string) => {
      const node = kind === 'node' ? store.node(id) : undefined;
      if (node?.type === 'file') return;
      store.set({ editing: { kind, id }, ...(kind === 'node' ? { selectedNodes: new Set([id]), selectedEdges: new Set<string>() } : { selectedEdges: new Set([id]), selectedNodes: new Set<string>() }) });
    },
    [store],
  );
  // 고치기를 시작하면 한 번의 실행 취소로 묶습니다.
  useEffect(() => {
    if (s.editing) store.begin();
  }, [s.editing, store]);

  const addCardAt = (at: Point, text = '') => {
    const node = textNode(at, text);
    store.addNode(node, { edit: !text });
    return node;
  };
  const addCardCenter = () => {
    const c = store.viewCenter();
    // 화면 가운데에 이미 카드가 있으면 조금 비껴 놓습니다.
    let at = c;
    for (let i = 0; i < 12 && store.doc.nodes.some((n) => n.type !== 'group' && pointIn(n, at, 10)); i++) at = { x: at.x + 40, y: at.y + 40 };
    addCardAt(at);
  };
  const addChild = (from: CanvasNode, side: Side = 'right') => {
    const spot = nextSpot(store.doc.nodes, from, side);
    const node: CanvasNode = { id: newId(), type: 'text', text: '', ...spot, ...CARD };
    store.begin();
    store.addNode(node);
    store.addEdge({ fromNode: from.id, fromSide: side, toNode: node.id, toSide: OPPOSITE[side] });
    store.end();
    store.set({ editing: { kind: 'node', id: node.id, fresh: true }, selectedNodes: new Set([node.id]) });
    const v = store.state.view;
    const p = toScreen(store.state.cam, { x: node.x + node.width / 2, y: node.y + node.height / 2 });
    if (p.x < 40 || p.y < 80 || p.x > v.width - 40 || p.y > v.height - 120) {
      const k = store.state.cam.k;
      animateTo({ k, x: v.width / 2 - (node.x + node.width / 2) * k, y: v.height / 2 - (node.y + node.height / 2) * k });
    }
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
    const nodes = store.doc.nodes;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.id !== exclude && n.type !== 'group' && pointIn(n, p)) return n;
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.id !== exclude && n.type === 'group' && pointIn(n, p) && !store.doc.nodes.find((o) => o.id === exclude && contains(n, o))) return n;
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
      if (node.type === 'group' && !target.closest('.atlas-group-label')) return addCardAt(world);
      return startEditing('node', node.id);
    }
    addCardAt(world);
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button === 2) return;
    lastPointer.current = e.pointerType;
    const t = e.target as HTMLElement;
    if (t.closest('[data-ui]') || t.closest('.atlas-editing')) return;
    if (store.state.editing) finishEditing();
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
      store.set({ guides: undefined, wire: undefined, marquee: undefined });
      return;
    }
    const world = toWorld(store.state.cam, p);
    const { tool } = store.state;
    if (e.button === 1 || tool === 'hand' || space) {
      gesture.current = { kind: 'pan', last: p, start: p, moved: true, touch };
      setPanning(true);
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
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        if (sel.has(node.id)) toggle = node.id;
        else store.set({ selectedNodes: new Set([...sel, node.id]), selectedEdges: new Set() });
      } else if (!sel.has(node.id)) store.select([node.id]);
      const picked = store.state.selectedNodes;
      const roots = store.doc.nodes.filter((n) => picked.has(n.id));
      const g: Gesture = { kind: 'move', start: world, screen: p, ids: moveSet(store.doc.nodes, picked), box: boundsOf(roots) ?? node, doc: store.doc, moved: false, toggle, touch };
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
        if (t.closest('[data-port],[data-handle]')) return;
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
        return;
      }
      case 'marquee': {
        const box = { x: Math.min(g.start.x, world.x), y: Math.min(g.start.y, world.y), width: Math.abs(world.x - g.start.x), height: Math.abs(world.y - g.start.y) };
        const ids = new Set(g.base);
        for (const n of store.doc.nodes) if (n.type === 'group' ? contains(box, n) : overlaps(box, n)) ids.add(n.id);
        store.set({ marquee: box, selectedNodes: ids, selectedEdges: new Set() });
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
        const { delta, guides } = snapMove(g.doc.nodes, g.box, g.ids, raw, cam.k, prefs.grid && !e.altKey);
        const nodes = g.doc.nodes.map((n) => (g.ids.has(n.id) ? { ...n, x: n.x + delta.x, y: n.y + delta.y } : n));
        store.preview({ ...g.doc, nodes }, { guides });
        return;
      }
      case 'resize': {
        const raw = { x: world.x - g.start.x, y: world.y - g.start.y };
        const media = (g.node.type === 'file' && isImagePath(g.node.file)) || (g.node.type === 'link' && isImagePath(g.node.url));
        const { box, guides } = snapResize(g.doc.nodes, g.node, g.handle, raw, cam.k, prefs.grid && !e.altKey, e.shiftKey !== media);
        const nodes = g.doc.nodes.map((n) => (n.id === g.node.id ? { ...n, ...box } : n));
        store.preview({ ...g.doc, nodes }, { guides });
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
        }
        break;
      case 'marquee':
        store.set({ marquee: undefined });
        break;
      case 'move':
        if (g.moved) store.end();
        else if (g.toggle) store.toggleNode(g.toggle);
        store.set({ guides: undefined });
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
          const from = store.node(g.from)!;
          const toSide = OPPOSITE[g.side];
          const size = CARD;
          const x = toSide === 'left' ? world.x : toSide === 'right' ? world.x - size.width : world.x - size.width / 2;
          const y = toSide === 'top' ? world.y : toSide === 'bottom' ? world.y - size.height : world.y - size.height / 2;
          const node: CanvasNode = { id: newId(), type: 'text', text: '', x: snapToGrid(x), y: snapToGrid(y), ...size };
          store.begin();
          store.addNode(node);
          store.addEdge({ fromNode: from.id, fromSide: g.side, toNode: node.id, toSide });
          store.end();
          store.set({ editing: { kind: 'node', id: node.id, fresh: true }, selectedNodes: new Set([node.id]) });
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

  // 키보드

  const sel = s.selectedNodes;
  const selectedList = useMemo(() => doc.nodes.filter((n) => sel.has(n.id)), [doc.nodes, sel]);

  const nudge = (dx: number, dy: number) => {
    const ids = moveSet(store.doc.nodes, store.state.selectedNodes);
    store.updateNodes((n) => ({ ...n, x: n.x + dx, y: n.y + dy }), ids);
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
    const nodes = store.selectedNodeList;
    if (!nodes.length) return;
    const box = boundsOf(nodes)!;
    const ids = new Set(nodes.map((n) => n.id));
    store.insert(nodes, store.doc.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)), { x: box.x + 40, y: box.y + 40 });
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (isTyping(e.target) || overlay || outside(e.target)) return;
      const st = store.state;
      const one = st.selectedNodes.size === 1 ? store.node([...st.selectedNodes][0]) : undefined;
      const k = e.key;
      if (mod(e) && k.toLowerCase() === 'z') store[e.shiftKey ? 'redo' : 'undo']();
      else if (mod(e) && k.toLowerCase() === 'y') store.redo();
      else if (mod(e) && k.toLowerCase() === 'a') store.select(store.doc.nodes.map((n) => n.id));
      else if (mod(e) && k.toLowerCase() === 'd') duplicate();
      else if (mod(e) && k.toLowerCase() === 'g') {
        if (e.shiftKey) store.ungroup();
        else store.groupSelection();
      } else if (mod(e) && (k === 'k' || k === 'f')) setOverlay('search');
      else if (mod(e) && (k === '=' || k === '+')) setCam((c) => zoomAt(c, 1.25, { x: st.view.width / 2, y: st.view.height / 2 }));
      else if (mod(e) && k === '-') setCam((c) => zoomAt(c, 0.8, { x: st.view.width / 2, y: st.view.height / 2 }));
      else if (mod(e) && k === '0') animateTo(zoomAt(st.cam, 1 / st.cam.k, { x: st.view.width / 2, y: st.view.height / 2 }));
      else if (mod(e)) return;
      else if (e.shiftKey && (e.code === 'Digit1' || k === '!')) fitTo(store.doc.nodes);
      else if (e.shiftKey && (e.code === 'Digit2' || k === '@')) fitTo(store.selectedNodeList.length ? store.selectedNodeList : store.doc.nodes);
      else if (e.altKey && /^Digit[0-6]$/.test(e.code)) setColor(e.code === 'Digit0' ? undefined : e.code.slice(5));
      else if (k === 'Delete' || k === 'Backspace') store.deleteSelection();
      else if (k === 'Escape') {
        store.select();
        store.set({ tool: 'select' });
      } else if (k === 'Enter' || k === 'F2') {
        if (one) startEditing('node', one.id);
        else if (st.selectedEdges.size === 1) startEditing('edge', [...st.selectedEdges][0]);
        else return;
      } else if (k === 'Tab' && one && one.type !== 'group') addChild(one, e.shiftKey ? 'bottom' : 'right');
      else if (k.startsWith('Arrow') && st.selectedNodes.size) {
        const step = (prefs.grid ? 20 : 1) * (e.shiftKey ? 5 : 1);
        nudge(k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0);
      } else if (k.startsWith('Arrow')) {
        const d = 80;
        setCam((c) => ({ ...c, x: c.x + (k === 'ArrowLeft' ? d : k === 'ArrowRight' ? -d : 0), y: c.y + (k === 'ArrowUp' ? d : k === 'ArrowDown' ? -d : 0) }));
      } else if (k === 'v' || k === 'V') store.set({ tool: 'select' });
      else if (k === 'h' || k === 'H') store.set({ tool: 'hand' });
      else if (k === 'n' || k === 'N') addCardCenter();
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
      e.clipboardData?.setData('text/plain', toClipboard(store.doc, moveSet(store.doc.nodes, store.state.selectedNodes)));
      e.preventDefault();
      if (e.type === 'cut') store.deleteSelection();
    }
    function onPaste(e: ClipboardEvent) {
      if (isTyping(e.target) || overlay || outside(e.target)) return;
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
  const busy = gesture.current.kind === 'move' || gesture.current.kind === 'resize' || !!s.marquee || !!s.wire;
  const portNode = !s.editing && s.tool === 'select' ? (s.wire ? store.node(s.wire.from) : (store.node(s.hovered) ?? (single && single.type !== 'group' ? single : undefined))) : undefined;
  const selBox = useMemo(() => boundsOf(selectedList), [selectedList]);
  const selEdges = useMemo(() => doc.edges.filter((e) => s.selectedEdges.has(e.id)), [doc.edges, s.selectedEdges]);

  let barAt: { at: Point; below: boolean } | undefined;
  if (!busy && !s.editing && (selBox || selEdges.length)) {
    let top: number, bottom: number, mid: number, left: number, right: number;
    if (selBox) {
      const a = toScreen(cam, { x: selBox.x, y: selBox.y });
      const b = toScreen(cam, { x: selBox.x + selBox.width, y: selBox.y + selBox.height });
      top = a.y - (single?.type === 'group' ? 44 * cam.k : 0);
      bottom = b.y;
      mid = (a.x + b.x) / 2;
      left = a.x;
      right = b.x;
    } else {
      const ends = selEdges.flatMap((ed) => [store.node(ed.fromNode), store.node(ed.toNode)]).filter(Boolean) as CanvasNode[];
      const box = boundsOf(ends)!;
      const c = toScreen(cam, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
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

  const editor = (n: CanvasNode) => <NodeEditor key={n.id} node={n} store={store} onDone={finishEditing} />;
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
          if (target.closest('[data-ui],.atlas-editing,[data-port],[data-handle]')) return;
          onDouble(target, toWorld(store.state.cam, local(e)));
        }}
        onContextMenu={(e) => {
          if (!(e.target as HTMLElement).closest('.atlas-editing')) e.preventDefault();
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
        <div className="atlas-world" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`, '--atlas-k': cam.k } as CSSProperties}>
          <Scene
            nodes={doc.nodes}
            edges={doc.edges}
            fitText={props.fitText}
            selectedNodes={s.selectedNodes}
            selectedEdges={s.selectedEdges}
            hovered={s.hovered}
            target={s.wire?.target}
            editingId={s.editing?.kind === 'node' ? s.editing.id : undefined}
            renderEditor={editor}
            editingEdgeId={s.editing?.kind === 'edge' ? s.editing.id : undefined}
            renderEdgeEditor={edgeEditor}
            svgOverlay={wirePath}
          >
            <div className="atlas-layer atlas-layer--overlay">
              {s.guides?.x && <div className="atlas-guide atlas-guide--v" style={{ left: s.guides.x.at, top: s.guides.x.from - 24, height: s.guides.x.to - s.guides.x.from + 48 }} />}
              {s.guides?.y && <div className="atlas-guide atlas-guide--h" style={{ top: s.guides.y.at, left: s.guides.y.from - 24, width: s.guides.y.to - s.guides.y.from + 48 }} />}
              {selBox && selectedList.length > 1 && <div className="atlas-selbox" style={{ left: selBox.x, top: selBox.y, width: selBox.width, height: selBox.height }} />}
              {single && !s.editing && !busy &&
                HANDLES.map((h) => (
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
              {portNode &&
                !busy &&
                SIDES.map((side) => {
                  const a = anchor(portNode, side);
                  return <div key={side} className="atlas-port" data-port={side} data-node={portNode.id} style={{ left: a.x, top: a.y }} />;
                })}
              {s.marquee && <div className="atlas-marquee" style={{ left: s.marquee.x, top: s.marquee.y, width: s.marquee.width, height: s.marquee.height }} />}
            </div>
          </Scene>
        </div>

        {props.header && (
          <div className="atlas-corner atlas-corner--left" data-ui>
            {props.header}
          </div>
        )}
        <div className="atlas-corner atlas-corner--right" data-ui>
          {props.actions}
          <Btn label="카드 찾기" shortcut="⌘K" onClick={() => setOverlay('search')}>
            <Icon.Search />
          </Btn>
          <Btn label={prefs.grid ? '격자에 맞추는 중' : '격자 맞춤 꺼짐'} active={prefs.grid} className="atlas-hide-narrow" onClick={() => setPrefs({ grid: !prefs.grid })}>
            <Icon.Grid />
          </Btn>
          <Btn label="단축키" shortcut="?" onClick={() => setOverlay('help')}>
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
              single && single.type !== 'file'
                ? () => startEditing('node', single.id)
                : !selectedList.length && selEdges.length === 1
                  ? () => startEditing('edge', selEdges[0].id)
                  : undefined
            }
            onGroup={selectedList.length > 1 ? () => store.groupSelection() : undefined}
            onUngroup={selectedList.some((n) => n.type === 'group') ? () => store.ungroup() : undefined}
            onAlign={(m) => store.commit({ ...store.doc, nodes: align(store.doc.nodes, [...store.state.selectedNodes], m) })}
            onDistribute={(axis) => store.commit({ ...store.doc, nodes: distribute(store.doc.nodes, [...store.state.selectedNodes], axis) })}
            onArrange={(axis) => store.commit({ ...store.doc, nodes: arrange(store.doc.nodes, [...store.state.selectedNodes], axis) })}
            onEnds={(fromEnd, toEnd) => store.updateEdges((ed) => ({ ...ed, fromEnd, toEnd }))}
            onSwap={() =>
              store.updateEdges((ed) => ({ ...ed, fromNode: ed.toNode, toNode: ed.fromNode, fromSide: ed.toSide, toSide: ed.fromSide, fromEnd: ed.toEnd, toEnd: ed.fromEnd }))
            }
            onDuplicate={duplicate}
          />
        )}

        <Toolbar
          tool={s.tool}
          setTool={(tool: Tool) => store.set({ tool })}
          onCard={addCardCenter}
          onGroup={() => store.groupSelection()}
          onImage={() => fileInput.current?.click()}
          onLink={() => {
            const node = linkNode(store.viewCenter(), '');
            store.addNode({ ...node, height: 120 }, { edit: true });
          }}
          onUndo={() => store.undo()}
          onRedo={() => store.redo()}
          canUndo={s.canUndo}
          canRedo={s.canRedo}
        />
        <div className="atlas-corner atlas-corner--bottom-right">
          {prefs.minimap && doc.nodes.length > 0 && <Minimap nodes={doc.nodes} cam={cam} view={view} onJump={(p) => setCam((c) => ({ ...c, x: view.width / 2 - p.x * c.k, y: view.height / 2 - p.y * c.k }))} />}
          <ZoomControls
            k={cam.k}
            onZoom={(f) => animateTo(zoomAt(cam, f, { x: view.width / 2, y: view.height / 2 }))}
            onFit={() => fitTo(doc.nodes)}
            onReset={() => animateTo(zoomAt(cam, 1 / cam.k, { x: view.width / 2, y: view.height / 2 }))}
            minimap={prefs.minimap}
            onMinimap={() => setPrefs({ minimap: !prefs.minimap })}
          />
        </div>
        {!doc.nodes.length && (
          <div className="atlas-empty">
            <strong>빈 캔버스</strong>
            <span>빈 곳을 두 번 눌러 첫 카드를 만들어 보세요.</span>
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
            onClose={() => setOverlay(undefined)}
            onPick={(n) => {
              setOverlay(undefined);
              focusNode(n);
            }}
          />
        )}
        {overlay === 'help' && <HelpSheet onClose={() => setOverlay(undefined)} />}
      </div>
    </AssetsContext.Provider>
  );
}

/** 카드 안에서 바로 고쳐 쓰는 칸 */
function NodeEditor({ node, store, onDone }: { node: CanvasNode; store: EditorStore; onDone: () => void }) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, []);
  const ids = useMemo(() => new Set([node.id]), [node.id]);
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (mod(e) || node.type !== 'text'))) {
      e.preventDefault();
      onDone();
    }
  };
  const common = { className: 'atlas-editing', onBlur: onDone, onKeyDown: keys, onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), spellCheck: false };
  if (node.type === 'group')
    return <input ref={ref} {...common} value={node.label ?? ''} placeholder="그룹 이름" onChange={(e) => store.updateNodes((n) => ({ ...n, label: e.target.value }), ids, false)} />;
  if (node.type === 'link')
    return (
      <div className="atlas-link-edit">
        <span>링크 주소</span>
        <input ref={ref} {...common} type="url" value={node.url} placeholder="https://" onChange={(e) => store.updateNodes((n) => ({ ...n, url: e.target.value.trim() }), ids, false)} />
      </div>
    );
  if (node.type !== 'text') return null;
  return (
    <textarea
      ref={ref}
      {...common}
      value={node.text}
      placeholder="마크다운으로 쓰세요"
      onChange={(e) => {
        const el = e.target;
        const text = el.value;
        // 글이 카드보다 길어지면 카드를 아래로 늘립니다.
        const need = el.scrollHeight + 28;
        store.updateNodes((n) => ({ ...n, text, height: need > n.height ? snapToGrid(need + 10) : n.height }), ids, false);
      }}
    />
  );
}

function EdgeLabelEditor({ edge, store, onDone }: { edge: CanvasEdge; store: EditorStore; onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <input
      ref={ref}
      className="atlas-editing atlas-edge-input"
      value={edge.label ?? ''}
      placeholder="이름표"
      size={Math.max(4, (edge.label ?? '').length + 1)}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={onDone}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          onDone();
        }
      }}
      onChange={(e) => {
        const label = e.target.value;
        const doc = store.doc;
        store.preview({
          ...doc,
          edges: doc.edges.map((x) => {
            if (x.id !== edge.id) return x;
            const { label: _l, ...rest } = x;
            return label ? { ...rest, label } : rest;
          }),
        });
      }}
    />
  );
}
