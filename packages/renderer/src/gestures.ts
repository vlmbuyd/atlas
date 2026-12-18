import { useEffect, useRef } from 'react';
import type { Point } from '@atlas/core';

export type WheelIntent = { kind: 'zoom'; factor: number; at: Point } | { kind: 'pan'; dx: number; dy: number };

/**
 * 휠과 트랙패드 입력을 확대와 이동으로 나눕니다.
 * 트랙패드 핀치는 ctrl이 눌린 휠로 들어오고, Safari는 gesture 이벤트로 들어옵니다.
 */
export function useWheel(ref: React.RefObject<HTMLElement | null>, handler: (intent: WheelIntent) => void, wheelZoom = false) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      // 고른 카드 안에서 글이 넘칠 때는 카드 안쪽을 스크롤합니다.
      const scroller = target?.closest?.('[data-scroll]') as HTMLElement | null;
      if (scroller && !e.ctrlKey && scroller.scrollHeight > scroller.clientHeight + 1) {
        const atTop = scroller.scrollTop <= 0 && e.deltaY < 0;
        const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 && e.deltaY > 0;
        if (!atTop && !atEnd) return;
      }
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * unit,
        dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey || (wheelZoom && !e.shiftKey)) {
        const factor = Math.exp(-Math.max(-60, Math.min(60, dy)) * (e.ctrlKey ? 0.01 : 0.0025));
        latest.current({ kind: 'zoom', factor, at: local(e) });
      } else if (e.shiftKey && !dx) latest.current({ kind: 'pan', dx: -dy, dy: 0 });
      else latest.current({ kind: 'pan', dx: -dx, dy: -dy });
    };
    let lastScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      lastScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      latest.current({ kind: 'zoom', factor: g.scale / lastScale, at: local(g) });
      lastScale = g.scale;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart);
    el.addEventListener('gesturechange', onGestureChange);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
    };
  }, [ref, wheelZoom]);
}

/** 두 손가락 핀치를 추적합니다. 두 번째 손가락이 닿으면 시작합니다. */
export class Pinch {
  pointers = new Map<number, Point>();
  private last?: { center: Point; dist: number };

  down(id: number, p: Point) {
    this.pointers.set(id, p);
    this.last = this.measure();
  }
  up(id: number) {
    this.pointers.delete(id);
    this.last = this.measure();
  }
  get active() {
    return this.pointers.size >= 2;
  }
  /** 핀치 중이면 확대 비율과 중심 이동량을 돌려줍니다. */
  move(id: number, p: Point) {
    if (!this.pointers.has(id)) return;
    this.pointers.set(id, p);
    if (!this.active) return;
    const now = this.measure()!;
    const prev = this.last ?? now;
    this.last = now;
    return { factor: prev.dist ? now.dist / prev.dist : 1, center: now.center, dx: now.center.x - prev.center.x, dy: now.center.y - prev.center.y };
  }
  private measure() {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return;
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  }
}

/** 요소의 크기를 따라갑니다. */
export function useSize(ref: React.RefObject<HTMLElement | null>, onSize: (size: { width: number; height: number }) => void) {
  const latest = useRef(onSize);
  latest.current = onSize;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      latest.current({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}

/** 점 격자 배경. 확대할수록 촘촘해지지 않도록 간격을 키웁니다. */
export function gridBackground(cam: { x: number; y: number; k: number }) {
  let step = 20 * cam.k;
  while (step < 14) step *= 5;
  return { backgroundSize: `${step}px ${step}px`, backgroundPosition: `${cam.x}px ${cam.y}px` };
}
