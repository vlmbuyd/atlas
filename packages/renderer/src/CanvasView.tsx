import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { boundsOf, fitBox, parseCanvas, zoomAt, type Camera, type CanvasData, type CanvasNode, type Point } from '@atlas/core';
import { AssetsContext, Scene, type Assets } from './Scene';
import { Pinch, gridBackground, useSize, useWheel } from './gestures';

export type CanvasViewProps = {
  /** .canvas 파일 내용(문자열)이나 읽어 둔 객체 */
  canvas: CanvasData | string;
  assets?: Assets;
  className?: string;
  style?: CSSProperties;
  /** 처음에 전체를 보여 줄 때 이보다 크게 확대하지 않습니다. */
  maxFitZoom?: number;
  /** 휠만 굴려도 확대할지. 기본은 이동이고 ctrl이나 핀치로 확대합니다. */
  wheelZoom?: boolean;
  /** 확대, 축소, 전체 보기 버튼 */
  controls?: boolean;
  /** 카드를 누르면 그 카드와 이어진 카드만 또렷하게 보여 줍니다. */
  spotlight?: boolean;
  onNodeClick?: (node: CanvasNode) => void;
  /** 'light' | 'dark'를 주면 그 테마로 고정하고, 없으면 시스템 설정을 따릅니다. */
  theme?: 'light' | 'dark';
};

/** 읽기 전용 뷰어. 끌어서 옮기고, 핀치나 ctrl+휠로 확대하고, 카드를 두 번 눌러 가까이 봅니다. */
export function CanvasView({ canvas, assets, className, style, maxFitZoom = 1, wheelZoom, controls = true, spotlight = true, onNodeClick, theme }: CanvasViewProps) {
  const data = useMemo(() => (typeof canvas === 'string' ? parseCanvas(canvas).canvas : canvas), [canvas]);
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [cam, setCam] = useState<Camera>({ x: 0, y: 0, k: 1 });
  const [focus, setFocus] = useState<string>();
  const fitted = useRef(false);
  const bounds = useMemo(() => boundsOf(data.nodes), [data.nodes]);

  const fit = useCallback(
    (view = size) => {
      if (!bounds || !view.width) return;
      setCam(fitBox(bounds, view, Math.min(48, view.width / 12), maxFitZoom));
      setFocus(undefined);
    },
    [bounds, size, maxFitZoom],
  );
  useSize(root, (s) => {
    setSize(s);
    if (!fitted.current && s.width) {
      fitted.current = true;
      fit(s);
    }
  });
  useEffect(() => {
    fitted.current = false;
    if (size.width) {
      fitted.current = true;
      fit();
    }
    // 새 파일을 받을 때만 다시 맞춥니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useWheel(
    root,
    (w) => setCam((c) => (w.kind === 'zoom' ? zoomAt(c, w.factor, w.at) : { ...c, x: c.x + w.dx, y: c.y + w.dy })),
    wheelZoom,
  );

  const pinch = useRef(new Pinch());
  const drag = useRef<{ id: number; start: Point; last: Point; moved: boolean } | null>(null);
  const local = (e: React.PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function focusNode(node: CanvasNode) {
    const k = Math.min(2, Math.max(0.6, Math.min((size.width - 48) / node.width, (size.height - 48) / node.height) * 0.9));
    setCam({ k, x: size.width / 2 - (node.x + node.width / 2) * k, y: size.height / 2 - (node.y + node.height / 2) * k });
  }
  const nodeAt = (e: React.PointerEvent | React.MouseEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
    return data.nodes.find((n) => n.id === id);
  };

  return (
    <AssetsContext.Provider value={assets ?? {}}>
      <div
        ref={root}
        className={'atlas-root atlas-viewport atlas-viewer' + (className ? ' ' + className : '')}
        data-theme={theme}
        style={{ ...gridBackground(cam), ...style }}
        tabIndex={0}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('a,button')) return;
          root.current!.setPointerCapture(e.pointerId);
          const p = local(e);
          pinch.current.down(e.pointerId, p);
          drag.current = pinch.current.active ? null : { id: e.pointerId, start: p, last: p, moved: false };
        }}
        onPointerMove={(e) => {
          const p = local(e);
          const g = pinch.current.move(e.pointerId, p);
          if (g) {
            setCam((c) => {
              const z = zoomAt(c, g.factor, g.center);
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
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          pinch.current.up(e.pointerId);
          drag.current = null;
          if (d && !d.moved && d.id === e.pointerId) {
            const node = nodeAt(e);
            if (node && node.type !== 'group') {
              if (spotlight) setFocus((f) => (f === node.id ? undefined : node.id));
              onNodeClick?.(node);
            } else setFocus(undefined);
          }
        }}
        onPointerCancel={(e) => {
          pinch.current.up(e.pointerId);
          drag.current = null;
        }}
        onDoubleClick={(e) => {
          const node = nodeAt(e);
          if (node) focusNode(node);
          else setCam((c) => zoomAt(c, 1.6, { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY }));
        }}
        onKeyDown={(e) => {
          const step = 80;
          const center = { x: size.width / 2, y: size.height / 2 };
          if (e.key === 'ArrowLeft') setCam((c) => ({ ...c, x: c.x + step }));
          else if (e.key === 'ArrowRight') setCam((c) => ({ ...c, x: c.x - step }));
          else if (e.key === 'ArrowUp') setCam((c) => ({ ...c, y: c.y + step }));
          else if (e.key === 'ArrowDown') setCam((c) => ({ ...c, y: c.y - step }));
          else if (e.key === '+' || e.key === '=') setCam((c) => zoomAt(c, 1.25, center));
          else if (e.key === '-') setCam((c) => zoomAt(c, 0.8, center));
          else if (e.key === '0') fit();
          else if (e.key === 'Escape') setFocus(undefined);
          else return;
          e.preventDefault();
        }}
      >
        <div className="atlas-world" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`, '--atlas-k': cam.k } as CSSProperties}>
          <Scene nodes={data.nodes} edges={data.edges} spotlight={focus} />
        </div>
        {controls && (
          <div className="atlas-view-controls" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" aria-label="축소" onClick={() => setCam((c) => zoomAt(c, 0.8, { x: size.width / 2, y: size.height / 2 }))}>
              −
            </button>
            <button type="button" aria-label="전체 보기" onClick={() => fit()}>
              {Math.round(cam.k * 100)}%
            </button>
            <button type="button" aria-label="확대" onClick={() => setCam((c) => zoomAt(c, 1.25, { x: size.width / 2, y: size.height / 2 }))}>
              +
            </button>
          </div>
        )}
      </div>
    </AssetsContext.Provider>
  );
}
