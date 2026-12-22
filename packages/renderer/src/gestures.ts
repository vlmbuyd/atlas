import { useEffect, useRef } from 'react';
import { mixCamera, type Camera, type Point } from '@atlas/core';

/** step은 마우스 휠처럼 뚝뚝 끊어져 들어오는 확대인지 */
export type WheelIntent = { kind: 'zoom'; factor: number; at: Point; step?: boolean } | { kind: 'pan'; dx: number; dy: number };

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
      // 도구 막대나 찾기 창 위에서는 그 안을 스크롤합니다.
      if (target?.closest?.('[data-ui]')) return;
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
        latest.current({ kind: 'zoom', factor, at: local(e), step: Math.abs(dy) >= 40 });
      } else if (e.shiftKey && !dx) latest.current({ kind: 'pan', dx: -dy, dy: 0 });
      else latest.current({ kind: 'pan', dx: -dx, dy: -dy });
    };
    // iOS Safari는 손가락 핀치에도 gesture 이벤트를 보내서, 터치 중에는 Pinch에 맡깁니다.
    const touches = new Set<number>();
    const onDown = (e: PointerEvent) => e.pointerType === 'touch' && touches.add(e.pointerId);
    const onUp = (e: PointerEvent) => touches.delete(e.pointerId);
    let lastScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      lastScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (touches.size) return;
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      latest.current({ kind: 'zoom', factor: g.scale / lastScale, at: local(g) });
      lastScale = g.scale;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart);
    el.addEventListener('gesturechange', onGestureChange);
    el.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    return () => {
      el.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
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

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3.2);

/** 카메라를 부드럽게 옮깁니다. 사용자가 직접 움직이기 시작하면 stop()으로 멈춥니다. */
export class Glide {
  private frame = 0;
  private goal?: Camera;
  constructor(
    private get: () => Camera,
    private set: (c: Camera) => void,
  ) {}
  stop() {
    cancelAnimationFrame(this.frame);
    this.goal = undefined;
  }
  /** 정해진 시간 안에 목표까지 갑니다. */
  to(target: Camera, ms = 420) {
    this.stop();
    if (reducedMotion()) return this.set(target);
    const from = this.get();
    const t0 = performance.now();
    const step = (t: number) => {
      // requestAnimationFrame 이 넘기는 시각은 그 프레임이 시작한 때라 t0 보다 앞설 수 있습니다.
      const p = Math.max(0, Math.min(1, (t - t0) / ms));
      this.set(mixCamera(from, target, easeOut(p)));
      if (p < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  /** 휠처럼 이어서 들어오는 목표를 뒤쫓습니다. next에는 지금 향하는 목표가 들어옵니다. */
  chase(next: (c: Camera) => Camera) {
    if (reducedMotion()) return this.set(next(this.get()));
    const goal = next(this.goal ?? this.get());
    this.stop();
    this.goal = goal;
    let last = performance.now();
    const step = (t: number) => {
      const p = 1 - Math.exp(-Math.max(1, t - last) / 55);
      last = t;
      const now = this.get();
      const near = Math.abs(goal.k / now.k - 1) < 0.002 && Math.hypot(goal.x - now.x, goal.y - now.y) < 0.5;
      this.set(near ? goal : mixCamera(now, goal, p));
      if (near) this.goal = undefined;
      else this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  /** 손을 뗀 뒤 밀던 속도(px/ms)로 조금 더 미끄러집니다. */
  fling(vx: number, vy: number) {
    this.stop();
    if (Math.hypot(vx, vy) < 0.25 || reducedMotion()) return;
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.max(1, Math.min(40, t - last));
      last = t;
      const c = this.get();
      this.set({ ...c, x: c.x + vx * dt, y: c.y + vy * dt });
      const slow = Math.exp(-dt / 180);
      vx *= slow;
      vy *= slow;
      if (Math.hypot(vx, vy) > 0.02) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}

/** 끄는 동안의 최근 속도를 잽니다. */
export class Speed {
  private marks: { t: number; p: Point }[] = [];
  add(p: Point) {
    const t = performance.now();
    this.marks.push({ t, p });
    while (this.marks.length > 2 && t - this.marks[0].t > 90) this.marks.shift();
  }
  read() {
    const a = this.marks[0],
      b = this.marks[this.marks.length - 1];
    this.marks = [];
    // 멈췄다가 뗀 손은 던진 것이 아닙니다.
    if (!a || !b || b.t - a.t < 8 || performance.now() - b.t > 60) return { x: 0, y: 0 };
    return { x: (b.p.x - a.p.x) / (b.t - a.t), y: (b.p.y - a.p.y) / (b.t - a.t) };
  }
}
