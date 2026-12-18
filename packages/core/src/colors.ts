/** Obsidian과 같은 순서의 여섯 가지 색. 1 빨강, 2 주황, 3 노랑, 4 초록, 5 청록, 6 보라 */
export const PRESET_COLORS = ['1', '2', '3', '4', '5', '6'] as const;
export const COLOR_NAMES: Record<string, string> = { '1': '빨강', '2': '주황', '3': '노랑', '4': '초록', '5': '청록', '6': '보라' };

/** CSS에서 쓸 색. 미리 정한 색은 테마에 맞춰 바뀌도록 CSS 변수로 돌려줍니다. */
export function cssColor(color?: string) {
  if (!color) return undefined;
  if (/^[1-6]$/.test(color)) return `var(--atlas-c${color})`;
  return color;
}
