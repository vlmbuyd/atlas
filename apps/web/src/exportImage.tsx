import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { boundsOf, type CanvasData } from '@atlas/core';
import { AssetsContext, Scene, type Assets } from '@atlas/renderer';

/**
 * 지도를 그림으로 바꿉니다. 화면 밖에 지도를 한 번 더 그린 뒤, 브라우저가 계산한 자리와 글꼴을 읽어
 * canvas에 원하는 배율로 다시 그립니다. 화면을 찍어 늘리는 것이 아니라서 글자가 선명합니다.
 */
export type ImageOptions = { theme: 'light' | 'dark'; background: boolean; scale: number; assets: Assets };
export type Rendered = { canvas: HTMLCanvasElement; width: number; height: number; scale: number; /** 다른 사이트가 막아서 담지 못한 그림 수 */ missing: number };

const PAD = 56;
/** 브라우저가 한 번에 그릴 수 있는 크기. Safari가 가장 작아서 거기에 맞춥니다. */
const MAX_SIDE = 16000;
const MAX_AREA = 64e6;

export async function renderImage(doc: CanvasData, o: ImageOptions): Promise<Rendered> {
  const box = boundsOf(doc.nodes);
  if (!box) throw new Error('내보낼 카드가 없어요.');
  const host = document.createElement('div');
  host.className = 'atlas-root';
  host.dataset.theme = o.theme;
  host.dataset.still = '';
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:visible;visibility:hidden;pointer-events:none;z-index:-1';
  // 맞춤 자리를 정수로 두면 글자 자리를 읽을 때 반올림 오차가 없습니다.
  const world = document.createElement('div');
  world.className = 'atlas-world';
  host.append(world);
  document.body.append(host);
  const root = createRoot(world);
  try {
    // React가 화면을 그리는 중이면 끝난 뒤에 그립니다.
    await new Promise((r) => setTimeout(r));
    flushSync(() =>
      root.render(
        <AssetsContext.Provider value={o.assets}>
          <Scene nodes={doc.nodes} edges={doc.edges} />
        </AssetsContext.Provider>,
      ),
    );
    await settle(world);

    const paint = new Painter(world.getBoundingClientRect());
    await paint.loadImages(world);
    // 그룹 이름처럼 카드 밖으로 나온 것까지 담습니다.
    const area = paint.extent(world, box);
    const width = Math.ceil(area.width + PAD * 2),
      height = Math.ceil(area.height + PAD * 2);
    const scale = Math.min(o.scale, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_AREA / (width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('그림을 만들 수 없는 브라우저예요.');
    if (o.background) {
      ctx.fillStyle = getComputedStyle(host).getPropertyValue('--atlas-bg').trim();
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(scale, scale);
    ctx.translate(PAD - area.x, PAD - area.y);
    paint.draw(ctx, world, scale);
    return { canvas, width, height, scale, missing: paint.missing };
  } finally {
    root.unmount();
    host.remove();
  }
}

/** 글꼴과 저장소의 그림이 다 들어올 때까지 기다립니다. */
async function settle(world: HTMLElement) {
  const frame = () => new Promise<void>((r) => setTimeout(r, 30));
  for (let i = 0; i < 100 && world.querySelector('.atlas-file-wait'); i++) await frame();
  await frame();
  world.getBoundingClientRect();
  await document.fonts.ready;
  await frame();
}

type Box = { x: number; y: number; width: number; height: number };
const num = (v: string) => parseFloat(v) || 0;
const clear = (c: string) => c === 'transparent' || /(?:,\s*0|\/\s*0)\)$/.test(c);

class Painter {
  missing = 0;
  private images = new Map<HTMLImageElement, CanvasImageSource & { width: number; height: number }>();
  constructor(private origin: DOMRect) {}

  private box(r: DOMRect): Box {
    return { x: r.x - this.origin.x, y: r.y - this.origin.y, width: r.width, height: r.height };
  }
  extent(world: HTMLElement, box: Box): Box {
    let { x, y } = box,
      r = x + box.width,
      b = y + box.height;
    for (const el of world.querySelectorAll('.atlas-group-label, .atlas-edge-label, .atlas-edge-line')) {
      const e = this.box(el.getBoundingClientRect());
      if (!e.width && !e.height) continue;
      x = Math.min(x, e.x);
      y = Math.min(y, e.y);
      r = Math.max(r, e.x + e.width);
      b = Math.max(b, e.y + e.height);
    }
    return { x, y, width: r - x, height: b - y };
  }

  /** 다른 사이트의 그림은 그대로 그리면 canvas를 저장할 수 없게 되어서, 받아 온 것만 그립니다. */
  async loadImages(world: HTMLElement) {
    await Promise.all(
      [...world.querySelectorAll('img')].map(async (img) => {
        try {
          let src = img.currentSrc || img.src;
          let made = '';
          if (/^https?:/.test(src) && new URL(src).origin !== location.origin) src = made = URL.createObjectURL(await (await fetch(src, { mode: 'cors', signal: AbortSignal.timeout(8000) })).blob());
          const copy = new Image();
          copy.src = src;
          await copy.decode();
          this.images.set(img, copy);
          if (made) setTimeout(() => URL.revokeObjectURL(made), 60000);
        } catch {
          this.missing++;
        }
      }),
    );
  }

  draw(ctx: CanvasRenderingContext2D, el: Element, scale: number) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    ctx.save();
    ctx.globalAlpha *= num(cs.opacity);
    if (el instanceof SVGSVGElement) {
      this.svg(ctx, el);
      return ctx.restore();
    }
    const inline = cs.display === 'inline';
    for (const r of inline ? el.getClientRects() : [el.getBoundingClientRect()]) this.frame(ctx, cs, this.box(r), scale, el.classList.contains('atlas-node'));
    if (el instanceof HTMLImageElement) this.picture(ctx, el, cs);
    const own = this.box(el.getBoundingClientRect());
    if (!inline && cs.overflowX !== 'visible' && own.width) {
      round(ctx, own, this.radius(cs, own));
      ctx.clip();
    }
    if (cs.display === 'list-item') this.marker(ctx, el, cs);
    for (const child of el.childNodes) {
      if (child instanceof Text) this.text(ctx, child, cs);
      else if (child instanceof Element) this.draw(ctx, child, scale);
    }
    ctx.restore();
  }

  private radius(cs: CSSStyleDeclaration, b: Box) {
    const raw = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => {
      const [x, y = x] = v.split(' ');
      return { x: x.endsWith('%') ? (num(x) / 100) * b.width : num(x), y: y.endsWith('%') ? (num(y) / 100) * b.height : num(y) };
    });
    // 상자보다 큰 반지름은 브라우저처럼 모두 같은 비율로 줄입니다. 그래야 알약 모양이 타원이 되지 않습니다.
    const [tl, tr, br, bl] = raw;
    const k = Math.min(1, b.width / (tl.x + tr.x || 1), b.width / (bl.x + br.x || 1), b.height / (tl.y + bl.y || 1), b.height / (tr.y + br.y || 1));
    return raw.map((r) => ({ x: r.x * k, y: r.y * k }));
  }

  private frame(ctx: CanvasRenderingContext2D, cs: CSSStyleDeclaration, b: Box, scale: number, card: boolean) {
    if (!b.width || !b.height) return;
    const r = this.radius(cs, b);
    if (!clear(cs.backgroundColor)) {
      ctx.save();
      if (card && cs.boxShadow !== 'none') {
        // canvas의 그림자는 배율을 따르지 않아서 직접 곱합니다.
        ctx.shadowColor = 'rgba(0,0,0,0.12)';
        ctx.shadowBlur = 14 * scale;
        ctx.shadowOffsetY = 4 * scale;
      }
      ctx.fillStyle = cs.backgroundColor;
      round(ctx, b, r);
      ctx.fill();
      ctx.restore();
    }
    const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((s) => ({
      w: cs[`border${s}Style`] === 'none' ? 0 : num(cs[`border${s}Width`]),
      color: cs[`border${s}Color`],
      style: cs[`border${s}Style`],
    }));
    const [t] = sides;
    if (sides.every((s) => s.w === t.w && s.color === t.color && s.style === t.style)) {
      if (!t.w || clear(t.color)) return;
      dash(ctx, t.style, t.w);
      ctx.strokeStyle = t.color;
      ctx.lineWidth = t.w;
      const h = t.w / 2;
      round(ctx, { x: b.x + h, y: b.y + h, width: b.width - t.w, height: b.height - t.w }, r.map((c) => ({ x: Math.max(0, c.x - h), y: Math.max(0, c.y - h) })));
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    const at = [
      [b.x, b.y, b.width, sides[0].w],
      [b.x + b.width - sides[1].w, b.y, sides[1].w, b.height],
      [b.x, b.y + b.height - sides[2].w, b.width, sides[2].w],
      [b.x, b.y, sides[3].w, b.height],
    ];
    sides.forEach((s, i) => {
      if (!s.w || clear(s.color)) return;
      ctx.fillStyle = s.color;
      ctx.fillRect(at[i][0], at[i][1], at[i][2], at[i][3]);
    });
  }

  private picture(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cs: CSSStyleDeclaration) {
    const b = this.box(img.getBoundingClientRect());
    const src = this.images.get(img);
    if (!src) {
      ctx.fillStyle = 'rgba(128,128,128,0.18)';
      ctx.fillRect(b.x, b.y, b.width, b.height);
      return;
    }
    const w = (src as HTMLImageElement).naturalWidth || b.width,
      h = (src as HTMLImageElement).naturalHeight || b.height;
    const k = cs.objectFit === 'contain' ? Math.min(b.width / w, b.height / h) : 0;
    const dw = k ? w * k : b.width,
      dh = k ? h * k : b.height;
    ctx.save();
    round(ctx, b, this.radius(cs, b));
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, b.x + (b.width - dw) / 2, b.y + (b.height - dh) / 2, dw, dh);
    ctx.restore();
  }

  private font(ctx: CanvasRenderingContext2D, cs: CSSStyleDeclaration) {
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = cs.color;
    ctx.textBaseline = 'alphabetic';
    const spaced = 'letterSpacing' in ctx;
    if (spaced) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    return spaced || cs.letterSpacing === 'normal';
  }

  /** 글자를 낱말마다 화면에 놓인 자리에 그립니다. 줄이 바뀐 곳도 화면과 똑같습니다. */
  private text(ctx: CanvasRenderingContext2D, node: Text, cs: CSSStyleDeclaration) {
    const src = node.data;
    if (!src.trim()) return;
    const whole = this.font(ctx, cs);
    const m = ctx.measureText('가g');
    const ascent = m.fontBoundingBoxAscent,
      height = ascent + m.fontBoundingBoxDescent;
    const range = document.createRange();
    const put = (from: number, to: number) => {
      range.setStart(node, from);
      range.setEnd(node, to);
      const rects = range.getClientRects();
      if (!rects.length) return;
      // 낱말 중간에서 줄이 바뀌면 글자마다 따로 놓습니다.
      if (to - from > 1 && (!whole || rects[rects.length - 1].top - rects[0].top > 2)) {
        for (let i = from; i < to; ) {
          const step = src.codePointAt(i)! > 0xffff ? 2 : 1;
          put(i, i + step);
          i += step;
        }
        return;
      }
      const b = this.box(rects[0]);
      if (!b.width) return;
      const base = b.y + (b.height - height) / 2 + ascent;
      ctx.fillText(src.slice(from, to), b.x, base);
      if (cs.textDecorationLine.includes('line-through')) ctx.fillRect(b.x, base - ascent * 0.3, b.width, Math.max(1, num(cs.fontSize) / 16));
    };
    for (const w of src.matchAll(/\S+/g)) put(w.index, w.index + w[0].length);
    const deco = node.parentElement?.closest('a, u');
    if (deco && getComputedStyle(deco).textDecorationLine.includes('underline')) {
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        const b = this.box(r);
        ctx.fillRect(b.x, b.y + (b.height - height) / 2 + ascent + 2, b.width, Math.max(1, num(cs.fontSize) / 16));
      }
    }
  }

  private marker(ctx: CanvasRenderingContext2D, li: Element, cs: CSSStyleDeclaration) {
    const kind = cs.listStyleType;
    if (kind === 'none') return;
    this.font(ctx, cs);
    const b = this.box(li.getBoundingClientRect());
    const size = num(cs.fontSize),
      mid = b.y + num(cs.lineHeight || '0') / 2 || b.y + size * 0.8;
    if (kind === 'decimal') {
      const items = [...(li.parentElement?.children ?? [])].filter((x) => x.tagName === 'LI');
      const n = (li.parentElement as HTMLOListElement).start + items.indexOf(li);
      ctx.textAlign = 'right';
      ctx.fillText(`${n || items.indexOf(li) + 1}.`, b.x - size * 0.35, mid + size * 0.35);
      ctx.textAlign = 'left';
      return;
    }
    const r = size * 0.17,
      x = b.x - size * 0.72;
    ctx.beginPath();
    if (kind === 'square') ctx.rect(x - r, mid - r, r * 2, r * 2);
    else ctx.arc(x, mid, r, 0, Math.PI * 2);
    ctx.strokeStyle = cs.color;
    ctx.lineWidth = 1;
    if (kind === 'circle') ctx.stroke();
    else ctx.fill();
  }

  private svg(ctx: CanvasRenderingContext2D, svg: SVGSVGElement) {
    for (const p of svg.querySelectorAll('path')) {
      const cs = getComputedStyle(p);
      const d = p.getAttribute('d');
      const m = p.getScreenCTM();
      if (!d || !m || cs.stroke === 'none' && cs.fill === 'none') continue;
      ctx.save();
      ctx.globalAlpha *= num(getComputedStyle(p.parentElement!).opacity || '1');
      const shift = new DOMMatrix([m.a, m.b, m.c, m.d, m.e - this.origin.x, m.f - this.origin.y]);
      let path = new Path2D(d);
      if (cs.vectorEffect === 'non-scaling-stroke') {
        const moved = new Path2D();
        moved.addPath(path, shift);
        path = moved;
      } else ctx.transform(shift.a, shift.b, shift.c, shift.d, shift.e, shift.f);
      if (cs.fill !== 'none' && !clear(cs.fill)) {
        ctx.fillStyle = cs.fill;
        ctx.fill(path);
      }
      if (cs.stroke !== 'none' && !clear(cs.stroke)) {
        ctx.strokeStyle = cs.stroke;
        ctx.lineWidth = num(cs.strokeWidth);
        ctx.lineCap = cs.strokeLinecap as CanvasLineCap;
        ctx.lineJoin = cs.strokeLinejoin as CanvasLineJoin;
        if (cs.strokeDasharray !== 'none') ctx.setLineDash(cs.strokeDasharray.split(/[\s,]+/).map(num));
        ctx.stroke(path);
      }
      ctx.restore();
    }
  }
}

function dash(ctx: CanvasRenderingContext2D, style: string, w: number) {
  ctx.setLineDash(style === 'dashed' ? [w * 3.4, w * 2.6] : style === 'dotted' ? [0.1, w * 2] : []);
  ctx.lineCap = style === 'dotted' ? 'round' : 'butt';
}
function round(ctx: CanvasRenderingContext2D, b: Box, r: { x: number; y: number }[]) {
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.width, b.height, r.map((c) => ({ x: c.x, y: c.y })));
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했어요. 배율을 낮춰 주세요.'))), type, q));
export const toPng = (r: Rendered) => toBlob(r.canvas, 'image/png');

/** 지도 크기의 종이 한 장에 그림을 담은 PDF */
export async function toPdf(r: Rendered) {
  const jpg = new Uint8Array(await (await toBlob(r.canvas, 'image/jpeg', 0.94)).arrayBuffer());
  // PDF 한 변은 14400pt까지라서 큰 지도는 종이를 줄입니다. 그림의 선명함은 그대로입니다.
  const k = Math.min(0.75, 14000 / Math.max(r.width, r.height));
  const w = (r.width * k).toFixed(2),
    h = (r.height * k).toFixed(2);
  const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const add = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    size += b.length;
  };
  const object = (head: string, stream?: string | Uint8Array) => {
    offsets.push(size);
    add(`${offsets.length} 0 obj\n${head}\n`);
    if (stream !== undefined) (add('stream\n'), add(stream), add('\nendstream\n'));
    add('endobj\n');
  };
  add('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`);
  object(`<< /Type /XObject /Subtype /Image /Width ${r.canvas.width} /Height ${r.canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  object(`<< /Length ${draw.length} >>`, draw);
  const xref = size;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}
