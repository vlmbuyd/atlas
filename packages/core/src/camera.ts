import type { Box, Camera, Point } from './types';

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const toWorld = (cam: Camera, p: Point): Point => ({ x: (p.x - cam.x) / cam.k, y: (p.y - cam.y) / cam.k });
export const toScreen = (cam: Camera, p: Point): Point => ({ x: p.x * cam.k + cam.x, y: p.y * cam.k + cam.y });

/** 화면의 한 점을 기준으로 확대합니다. 그 점 아래의 내용은 제자리에 있습니다. */
export function zoomAt(cam: Camera, factor: number, at: Point, min = MIN_ZOOM, max = MAX_ZOOM): Camera {
  const k = clamp(cam.k * factor, min, max);
  return { k, x: at.x - ((at.x - cam.x) * k) / cam.k, y: at.y - ((at.y - cam.y) * k) / cam.k };
}

/** 상자가 화면에 다 들어오게 맞춥니다. */
export function fitBox(box: Box, view: { width: number; height: number }, pad = 48, maxK = 1): Camera {
  const k = clamp(Math.min((view.width - pad * 2) / Math.max(box.width, 1), (view.height - pad * 2) / Math.max(box.height, 1), maxK), MIN_ZOOM, MAX_ZOOM);
  return { k, x: view.width / 2 - (box.x + box.width / 2) * k, y: view.height / 2 - (box.y + box.height / 2) * k };
}

/** 화면에 보이는 세계 좌표의 범위 */
export function visibleBox(cam: Camera, view: { width: number; height: number }): Box {
  return { x: -cam.x / cam.k, y: -cam.y / cam.k, width: view.width / cam.k, height: view.height / cam.k };
}
