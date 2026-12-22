import { baseUrl, type AiConfig } from './config';
import { listOpenModels, request } from './openai';
import { AiError } from './types';

export type Shape = 'square' | 'landscape' | 'portrait';
const FALLBACK = { openai: 'gpt-image-1', gemini: 'gemini-2.5-flash-image' };

export const canPaint = (c: AiConfig) => c.image !== 'none' && !!c.keys[c.image];
export const imageModel = (c: AiConfig) => (c.image === 'none' ? '' : c.imageModels[c.image] || FALLBACK[c.image]);
export const listImageModels = async (c: AiConfig) => (c.image === 'none' ? [] : (await listOpenModels(c, c.image)).filter((id) => /image/i.test(id) && !/^imagen/i.test(id)));

const toFile = async (b64: string, type: string) => {
  const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  return new File([bytes], `ai.${type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`, { type });
};

/** 글로 그림 한 장을 만듭니다. */
export async function paint(c: AiConfig, prompt: string, shape: Shape, signal: AbortSignal): Promise<File> {
  if (c.image === 'openai') {
    const size = { square: '1024x1024', landscape: '1536x1024', portrait: '1024x1536' }[shape];
    const res = await request(c, 'openai', '/images/generations', { method: 'POST', signal, body: JSON.stringify({ model: imageModel(c), prompt, size, n: 1 }) });
    const b64 = ((await res.json()) as { data?: { b64_json?: string }[] }).data?.[0]?.b64_json;
    if (!b64) throw new AiError('그림을 받지 못했어요. 다른 이미지 모델을 골라 주세요.');
    return toFile(b64, 'image/png');
  }
  if (c.image === 'gemini') {
    const ratio = { square: '1:1', landscape: '3:2', portrait: '2:3' }[shape];
    const url = `${baseUrl(c, 'gemini').replace(/\/openai$/, '')}/models/${encodeURIComponent(imageModel(c))}:generateContent`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.keys.gemini ?? '' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: ratio } } }),
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      throw new AiError('Gemini에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new AiError(`Gemini가 그림을 만들지 못했어요. ${body?.error?.message ?? res.status}`);
    const part = body?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: { data: string } }) => p.inlineData?.data);
    if (!part) throw new AiError('Gemini가 그림 대신 글로 답했어요. 무엇을 그릴지 더 자세히 적어 주세요.');
    return toFile(part.inlineData.data, part.inlineData.mimeType || 'image/png');
  }
  throw new AiError('설정에서 그림을 만들 회사를 골라 주세요.');
}

/** 모델이 그린 SVG에서 움직이거나 바깥을 부르는 것을 모두 뺍니다. 화면에는 <img>로만 넣습니다. */
export function cleanSvg(src: string): { file: File; width: number; height: number } | undefined {
  const from = src.indexOf('<svg'),
    to = src.lastIndexOf('</svg>');
  if (from < 0 || to < 0) return;
  const doc = new DOMParser().parseFromString(src.slice(from, to + 6), 'image/svg+xml');
  const svg = doc.documentElement;
  if (doc.querySelector('parsererror') || svg.nodeName !== 'svg') return;
  svg.querySelectorAll('script,foreignObject,iframe,object,embed,audio,video,animate[attributeName="href"],set[attributeName="href"]').forEach((e) => e.remove());
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const v = a.value.trim();
      if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !/^(?:#|data:image\/(?:png|jpeg|webp|gif))/i.test(v)) || /url\(\s*['"]?(?!#)/i.test(v)) el.removeAttribute(a.name);
    }
    if (el.nodeName === 'style' && /@import|url\(\s*['"]?(?!#)/i.test(el.textContent ?? '')) el.remove();
  }
  const box = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  let w = box[2] || parseFloat(svg.getAttribute('width') ?? '') || 600,
    h = box[3] || parseFloat(svg.getAttribute('height') ?? '') || 400;
  if (box.length !== 4) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  // 크기를 적어 두어야 다른 프로그램과 이미지 내보내기에서도 비율이 맞습니다.
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const file = new File([new XMLSerializer().serializeToString(svg)], 'ai.svg', { type: 'image/svg+xml' });
  const k = Math.min(1, 640 / w, 520 / h);
  return { file, width: Math.round(w * k), height: Math.round(h * k) };
}
