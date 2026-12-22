import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  boundsOf,
  clamp,
  fitBox,
  foldedNodes,
  parseCanvas,
  zoomAt,
  type Box,
  type Camera,
  type CanvasData,
  type CanvasNode,
  type Point,
} from '@atlas/core';
import { AssetsContext, FAR, Scene, foldSides, type Assets } from './Scene';
import { Glide, Pinch, Speed, gridBackground, useSize, useWheel } from './gestures';

type View = { width: number; height: number };

export type CanvasViewProps = {
  /** .canvas 파일 내용(문자열)이나 읽어 둔 객체 */
  canvas: CanvasData | string;
  assets?: Assets;
  className?: string;
  style?: CSSProperties;
  /** 화면 읽기 프로그램에 알려 줄 이름 */
  label?: string;
  /** 처음에 전체를 보여 줄 때 이보다 크게 확대하지 않습니다. */
  maxFitZoom?: number;
  /** 이보다 작게 축소하지 않습니다. 'fit'이면 지도 전체가 들어오는 배율보다 조금 더까지만 줄입니다. */
  minZoom?: number | 'fit';
  maxZoom?: number;
  /** 휠만 굴려도 확대할지. 기본은 이동이고 ctrl이나 핀치로 확대합니다. */
  wheelZoom?: boolean;
  /** 확대, 축소, 전체 보기 버튼 */
  controls?: boolean;
  /** 카드를 누르면 그 카드와 이어진 카드만 또렷하게 보여 줍니다. */
  spotlight?: boolean;
  /** 또렷하게 보여 줄 카드를 밖에서 정합니다. null이면 아무 카드도 고르지 않은 상태입니다. */
  focus?: string | null;
  onFocusChange?: (id: string | undefined) => void;
  onNodeClick?: (node: CanvasNode) => void;
  /** 카드가 아닌 빈 곳을 눌렀을 때 */
  onBackgroundClick?: () => void;
  onCameraChange?: (camera: Camera, view: View) => void;
  /** 처음 크기를 알게 되었을 때 보여 줄 위치. 아무것도 돌려주지 않으면 전체를 맞춰 보여 줍니다. */
  initialCamera?: (view: View, data: CanvasData) => Camera | undefined;
  /** 카드 크기에 맞춰 글자 크기를 줄이고 글을 가운데에 놓습니다. 작은 카드가 많은 지도를 볼 때 씁니다. */
  fitText?: boolean;
  /** 뷰어가 키를 처리하기 전에 먼저 받습니다. preventDefault를 부르면 뷰어는 그 키를 무시합니다. */
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  /** 'light' | 'dark'를 주면 그 테마로 고정하고, 없으면 시스템 설정을 따릅니다. */
  theme?: 'light' | 'dark';
  /** 캔버스 위에 덧그릴 화면 요소 */
  children?: ReactNode;
};

/** 밖에서 카메라를 움직일 때 씁니다. */
export type CanvasViewHandle = {
  camera(): Camera;
  view(): View;
  setCamera(next: Camera | ((c: Camera) => Camera)): void;
  /** 지도 전체를 화면에 맞춥니다. */
  fit(): void;
  /** 세계 좌표의 상자를 화면에 맞춥니다. */
  frame(box: Box, options?: { padding?: number; maxZoom?: number }): void;
  /** 카드 하나를 가운데에 크게 보여 줍니다. */
  focusNode(id: string): void;
  /** 화면 가운데나 주어진 점을 기준으로 확대합니다. */
  zoomBy(factor: number, at?: Point): void;
  element(): HTMLDivElement | null;
};

const UI = 'a,button,input,textarea,select,[data-ui]';

/** 읽기 전용 뷰어. 끌어서 옮기고, 핀치나 ctrl+휠로 확대하고, 카드를 두 번 눌러 가까이 봅니다. */
export const CanvasView = forwardRef<CanvasViewHandle, CanvasViewProps>(function CanvasView(props, ref) {
  const {
    canvas,
    assets,
    className,
    style,
    label,
    maxFitZoom = 1,
    minZoom,
    maxZoom = MAX_ZOOM,
    wheelZoom,
    controls = true,
    spotlight = true,
    focus,
    onFocusChange,
    onNodeClick,
    onBackgroundClick,
    onCameraChange,
    initialCamera,
    fitText,
    onKeyDown,
    theme,
    children,
  } = props;
  const source = useMemo(() => (typeof canvas === 'string' ? parseCanvas(canvas).canvas : canvas), [canvas]);
  // 접어 둔 가지는 뷰어에서도 숫자를 눌러 펼쳐 볼 수 있습니다. 파일은 바꾸지 않습니다.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const { data, folds } = useMemo(() => {
    const doc = opened.size ? { ...source, nodes: source.nodes.map((n) => (opened.has(n.id) ? { ...n, branchFolded: false } : n)) } : source;
    const { hidden, counts } = foldedNodes(doc);
    return { data: hidden.size ? { ...doc, nodes: doc.nodes.filter((n) => !hidden.has(n.id)) } : doc, folds: foldSides(doc, counts) };
  }, [source, opened]);
  const unfold = useCallback((id: string) => setOpened((s) => new Set(s).add(id)), []);
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<View>({ width: 0, height: 0 });
  const sizeRef = useRef(size);
  const [cam, setCamState] = useState<Camera>({ x: 0, y: 0, k: 1 });
  const camRef = useRef(cam);
  const [ownFocus, setOwnFocus] = useState<string>();
  const focused = focus === undefined ? ownFocus : (focus ?? undefined);
  const setFocus = (id: string | undefined) => {
    if (focus === undefined) setOwnFocus(id);
    onFocusChange?.(id);
  };
  const ready = useRef(false);
  const bounds = useMemo(() => boundsOf(data.nodes), [data.nodes]);
  const pad = (view: View) => Math.min(48, view.width / 12);

  // 확대 한계는 화면 크기에 따라 달라서 매번 다시 계산하고, 카메라를 바꿀 때 늘 이 값을 읽습니다.
  const limits = useRef({ min: MIN_ZOOM, max: maxZoom });
  limits.current = {
    min: minZoom === 'fit' ? (bounds && size.width ? Math.min(fitBox(bounds, size, pad(size), maxFitZoom).k * 0.8, 1) : MIN_ZOOM) : (minZoom ?? MIN_ZOOM),
    max: maxZoom,
  };
  const limit = (n: Camera): Camera => {
    const k = clamp(n.k, limits.current.min, limits.current.max);
    if (k === n.k) return n;
    // 가운데를 지키면서 배율만 한계 안으로 돌려놓습니다.
    const v = sizeRef.current;
    const cx = (v.width / 2 - n.x) / n.k,
      cy = (v.height / 2 - n.y) / n.k;
    return { k, x: v.width / 2 - cx * k, y: v.height / 2 - cy * k };
  };
  // 그리기 전에도 최신 카메라를 읽을 수 있게 ref를 함께 바꿉니다.
  const put = useCallback((c: Camera) => {
    camRef.current = c;
    setCamState(c);
  }, []);
  const [glide] = useState(() => new Glide(() => camRef.current, put));
  useEffect(() => () => glide.stop(), [glide]);
  /** 손으로 움직이거나 밖에서 정한 카메라는 바로 따릅니다. */
  const setCam = useCallback((next: Camera | ((c: Camera) => Camera)) => {
    glide.stop();
    put(limit(typeof next === 'function' ? next(camRef.current) : next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const glideTo = (next: Camera) => glide.to(limit(next));
  const zoom = (c: Camera, factor: number, at: Point) => zoomAt(c, factor, at, limits.current.min, limits.current.max);

  const fit = useCallback(
    (view = sizeRef.current, smooth = false) => {
      if (!bounds || !view.width) return;
      const c = fitBox(bounds, view, pad(view), maxFitZoom);
      if (smooth) glide.to(c);
      else {
        glide.stop();
        put(c);
      }
    },
    [bounds, maxFitZoom, glide, put],
  );
  const start = (view: View) => {
    const c = initialCamera?.(view, data);
    if (c) {
      glide.stop();
      put(c);
    } else fit(view);
  };

  useSize(root, (s) => {
    const old = sizeRef.current;
    sizeRef.current = s;
    setSize(s);
    if (!s.width) return;
    if (!ready.current) {
      ready.current = true;
      start(s);
      return;
    }
    // 창 크기가 바뀌어도 보던 곳이 가운데에 남도록 옮깁니다.
    if (old.width) setCam((c) => ({ ...c, x: c.x + (s.width - old.width) / 2, y: c.y + (s.height - old.height) / 2 }));
  });
  const first = useRef(true);
  useEffect(() => {
    // 새 파일을 받을 때만 다시 맞춥니다.
    if (first.current) {
      first.current = false;
      return;
    }
    if (sizeRef.current.width) start(sizeRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const notify = useRef(onCameraChange);
  notify.current = onCameraChange;
  useEffect(() => {
    if (size.width) notify.current?.(cam, size);
  }, [cam, size]);

  useWheel(
    root,
    (w) => {
      if (w.kind === 'pan') setCam((c) => ({ ...c, x: c.x + w.dx, y: c.y + w.dy }));
      else if (w.step) glide.chase((c) => zoom(c, w.factor, w.at));
      else setCam((c) => zoom(c, w.factor, w.at));
    },
    wheelZoom,
  );

  const pinch = useRef(new Pinch());
  const speed = useRef(new Speed());
  const drag = useRef<{ id: number; start: Point; last: Point; moved: boolean } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function focusCamera(node: CanvasNode): Camera {
    const v = sizeRef.current;
    const k = Math.min(2, Math.max(0.6, Math.min((v.width - 48) / node.width, (v.height - 48) / node.height) * 0.9));
    return { k, x: v.width / 2 - (node.x + node.width / 2) * k, y: v.height / 2 - (node.y + node.height / 2) * k };
  }
  /** 눌린 자리 아래의 카드. 포인터를 잡아 두면 target이 뷰어 자신이 되어서 좌표로 찾습니다. */
  const nodeAt = (e: { clientX: number; clientY: number; target: EventTarget }) => {
    const el = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target) as HTMLElement;
    const id = el.closest<HTMLElement>('[data-id]')?.dataset.id;
    return data.nodes.find((n) => n.id === id);
  };

  useImperativeHandle(ref, () => ({
    camera: () => camRef.current,
    view: () => sizeRef.current,
    setCamera: setCam,
    fit: () => fit(undefined, true),
    frame(box, options) {
      const v = sizeRef.current;
      if (v.width) glideTo(fitBox(box, v, options?.padding ?? pad(v), options?.maxZoom ?? maxZoom));
    },
    focusNode(id) {
      const node = data.nodes.find((n) => n.id === id);
      if (node) glideTo(focusCamera(node));
    },
    zoomBy(factor, at) {
      const v = sizeRef.current;
      glideTo(zoom(camRef.current, factor, at ?? { x: v.width / 2, y: v.height / 2 }));
    },
    element: () => root.current,
  }));

  const center = () => ({ x: size.width / 2, y: size.height / 2 });
  return (
    <AssetsContext.Provider value={assets ?? {}}>
      <div
        ref={root}
        className={'atlas-root atlas-viewport atlas-viewer' + (fitText ? ' atlas-fit' : '') + (className ? ' ' + className : '')}
        data-theme={theme}
        style={{ ...gridBackground(cam), ...style }}
        tabIndex={0}
        role="application"
        aria-label={label}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest(UI)) return;
          root.current!.setPointerCapture(e.pointerId);
          const p = local(e);
          glide.stop();
          pinch.current.down(e.pointerId, p);
          drag.current = pinch.current.active ? null : { id: e.pointerId, start: p, last: p, moved: false };
        }}
        onPointerMove={(e) => {
          const p = local(e);
          const g = pinch.current.move(e.pointerId, p);
          if (g) {
            setCam((c) => {
              const z = zoom(c, g.factor, g.center);
              return { ...z, x: z.x + g.dx, y: z.y + g.dy };
            });
            return;
          }
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 4) return;
          d.moved = true;
          setCam((c) => ({ ...c, x: c.x + p.x - d.last.x, y: c.y + p.y - d.last.y }));
          d.last = p;
          speed.current.add(p);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          pinch.current.up(e.pointerId);
          drag.current = null;
          if (d?.moved && d.id === e.pointerId) {
            const v = speed.current.read();
            glide.fling(v.x, v.y);
          }
          if (d && !d.moved && d.id === e.pointerId) {
            const node = nodeAt(e);
            if (node && node.type !== 'group') {
              if (spotlight) setFocus(focused === node.id ? undefined : node.id);
              onNodeClick?.(node);
            } else {
              setFocus(undefined);
              onBackgroundClick?.();
            }
          }
        }}
        onPointerCancel={(e) => {
          pinch.current.up(e.pointerId);
          drag.current = null;
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest(UI)) return;
          const node = nodeAt(e);
          if (node) glideTo(focusCamera(node));
          else glideTo(zoom(camRef.current, 1.6, local(e)));
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || e.target !== e.currentTarget) return;
          const step = 80;
          if (e.key === 'ArrowLeft') setCam((c) => ({ ...c, x: c.x + step }));
          else if (e.key === 'ArrowRight') setCam((c) => ({ ...c, x: c.x - step }));
          else if (e.key === 'ArrowUp') setCam((c) => ({ ...c, y: c.y + step }));
          else if (e.key === 'ArrowDown') setCam((c) => ({ ...c, y: c.y - step }));
          else if (e.key === '+' || e.key === '=') glideTo(zoom(camRef.current, 1.25, center()));
          else if (e.key === '-') glideTo(zoom(camRef.current, 0.8, center()));
          else if (e.key === '0') fit(undefined, true);
          else if (e.key === 'Escape') setFocus(undefined);
          else return;
          e.preventDefault();
        }}
      >
        <div
          className="atlas-world"
          data-far={cam.k < FAR || undefined}
          style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`, '--atlas-k': cam.k, visibility: size.width ? undefined : 'hidden' } as CSSProperties}
        >
          <Scene nodes={data.nodes} edges={data.edges} spotlight={focused} fitText={fitText} folds={folds} onUnfold={unfold} />
        </div>
        {controls && (
          <div className="atlas-view-controls" data-ui onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" aria-label="축소" onClick={() => glideTo(zoom(camRef.current, 0.8, center()))}>
              −
            </button>
            <button type="button" aria-label="전체 보기" onClick={() => fit(undefined, true)}>
              {Math.round(cam.k * 100)}%
            </button>
            <button type="button" aria-label="확대" onClick={() => glideTo(zoom(camRef.current, 1.25, center()))}>
              +
            </button>
          </div>
        )}
        {children}
      </div>
    </AssetsContext.Provider>
  );
});
