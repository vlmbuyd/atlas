import { forSharing, packCanvas, type CanvasData } from '@atlas/core';
import { isDesktop } from './workspace';

/** 데스크톱 앱에서 만든 링크도 누구나 열 수 있게 웹 주소를 씁니다. */
const WEB = 'https://vlmbuyd.github.io/atlas/';
const base = () => (isDesktop() ? WEB : location.origin + import.meta.env.BASE_URL);

export type Shared = { link: string; embed: string; dropped: number; length: number };
/** 지도 전체를 주소 안에 담습니다. '#' 뒤는 서버로 보내지지 않아서, 링크를 받은 사람만 볼 수 있습니다. */
export async function makeLink(doc: CanvasData, title: string): Promise<Shared> {
  const { doc: light, dropped } = forSharing(doc);
  const packed = await packCanvas(light, title);
  const link = `${base()}#m=${packed}`;
  const name = title.replace(/[&"<>]/g, '');
  return { link, embed: `<iframe src="${base()}?embed=1#m=${packed}" title="${name}" width="100%" height="480" style="border:0;border-radius:12px" loading="lazy" allowfullscreen></iframe>`, dropped, length: link.length };
}
export const sharedFromUrl = () => new URLSearchParams(location.hash.slice(1)).get('m') ?? undefined;
export const isEmbed = () => new URLSearchParams(location.search).has('embed');
