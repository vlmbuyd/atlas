// atlas 로고와 앱 아이콘을 만드는 코드. 그림을 고칠 때는 이 파일만 고치고 `pnpm brand` 를 돌립니다.
// 블로그(vlmbuyd.github.io)의 손그림 규칙을 따릅니다: 먹 선 4.6, 색연필 면은 선에서 오른쪽 아래로 살짝 어긋나게, 연필 결 필터.
// 그림: 접힌 지도(atlas) 위에서 카드처럼 이어지는 개념들. 마지막 개념만 볼펜 파랑으로 칠합니다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const C = {
  light: { ink: '#23211d', paper: '#fbf8f1', mid: '#e8dfcc', tint: '#8fa6ec', accent: '#3550c8', hole: '#fbf8f1' },
  dark: { ink: '#ece4d3', paper: '#3b3833', mid: '#2e2c28', tint: '#3550c8', accent: '#8fa6ec', hole: '#3b3833' },
};
const panels = [
  'M38 63 C52 58.5 66 53 80.5 48 C80 81 81 115 80 149 C66 153 52 157.5 38.5 162 C39 129 37.5 96 38 63 Z',
  'M80.5 48 C94 52 107 56.5 120.5 61 C121 94 120 127 120.5 161 C107 156.5 93.5 153 80 149 C81 115 80 81 80.5 48 Z',
  'M120.5 61 C134 56 148 51.5 162 47 C161 80.5 162.5 114 161.5 148 C148 152 134 156.5 120.5 161 C120 127 121 94 120.5 61 Z',
];
// 손으로 그으며 살짝 넘친 선
const overshoot = ['M35.5 64 L44 61', 'M157 148.5 L164.5 146.5'];
const links = ['M60 128 C68 118 79 110 94 104', 'M106 98 C118 90 124 80 133 74.5', 'M100 107 C102 118 104 125 104 133'];
const nodes = [
  [60, 128, 8.5],
  [100, 101, 8.5],
  [104, 138, 6],
];
const big = 'M142 57 C151 57 156 63.5 156 71 C156 78.5 150 84.5 142 84.5 C134 84.5 128 78.5 128 70.5 C128 63 133.5 57 142 57 Z';

function art(t, { grain = true } = {}) {
  const c = C[t];
  const f = grain ? 'filter="url(#pencil)"' : '';
  return `
  <defs>
    <filter id="pencil" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="warp"/>
      <feDisplacementMap in="SourceGraphic" in2="warp" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="w"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="8" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.0 0 0 0 1.45" result="ga"/>
      <feComposite in="w" in2="ga" operator="in"/>
    </filter>
  </defs>
  <g ${f}>
    <g transform="translate(4 2.8)">
      <path d="${panels[0]}" fill="${c.paper}"/>
      <path d="${panels[1]}" fill="${c.mid}"/>
      <path d="${panels[2]}" fill="${c.paper}"/>
      <path d="${big}" fill="${c.tint}"/>
    </g>
    <g fill="none" stroke="${c.ink}" stroke-linecap="round" stroke-linejoin="round">
      <g stroke-width="4.6">${panels.map((d) => `<path d="${d}"/>`).join('')}${overshoot.map((d) => `<path d="${d}"/>`).join('')}</g>
      <g stroke-width="3.6">${links.map((d) => `<path d="${d}"/>`).join('')}</g>
    </g>
    ${nodes.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.ink}"/>`).join('')}
    <path d="${big}" fill="${c.accent}" stroke="${c.ink}" stroke-width="4.6" stroke-linejoin="round"/>
  </g>`;
}

export function mark(t = 'light', opts) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 30 160 150">${art(t, opts)}</svg>`;
}
/** macOS 아이콘 규격: 1024 안에 824 크기의 둥근 사각형, 바깥은 투명 */
export function icon(opts) {
  const bg = `<rect x="19.5" y="19.5" width="161" height="161" rx="36" fill="#f6f2e9"/><rect x="19.5" y="19.5" width="161" height="161" rx="36" fill="none" stroke="#e4dccb" stroke-width="1"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${bg}<g transform="translate(100 104) scale(0.78) translate(-100 -105)">${art('light', opts)}</g></svg>`;
}
/** 웹 파비콘: 바탕을 꽉 채운 작은 아이콘. 작게 보여서 연필 결은 넣지 않습니다. */
export function favicon() {
  const bg = `<rect width="200" height="200" rx="40" fill="#f6f2e9"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${bg}<g transform="translate(100 104) scale(1.02) translate(-100 -105)">${art('light', { grain: false })}</g></svg>`;
}

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const png = (s, w, bg) => new Resvg(s, { fitTo: { mode: 'width', value: w }, background: bg }).render().asPng();
const out = (p, data) => (mkdirSync(dirname(join(root, p)), { recursive: true }), writeFileSync(join(root, p), data));

out('brand/atlas-mark.svg', mark('light'));
out('brand/atlas-mark-dark.svg', mark('dark'));
out('brand/atlas-icon.svg', icon());
out('brand/icon-1024.png', png(icon(), 1024));
out('brand/atlas-mark.png', png(mark('light'), 480));
out('brand/atlas-mark-dark.png', png(mark('dark'), 480));
out('apps/web/public/favicon.svg', favicon());
out('apps/web/public/icon-192.png', png(favicon(), 192));
out('apps/web/public/icon-512.png', png(favicon(), 512));
out('apps/web/public/apple-touch-icon.png', png(favicon(), 180));
console.log('로고와 아이콘을 만들었어요. 앱 아이콘은 `pnpm --filter @atlas/desktop tauri icon ../../brand/icon-1024.png` 로 바꿉니다.');
