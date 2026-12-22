import { parseCanvas, serializeCanvas } from './canvas';
import type { CanvasData } from './types';

/** 풀었을 때 이보다 크면 열지 않습니다. 작은 주소로 큰 데이터를 풀게 하는 링크를 막습니다. */
const LIMIT = 20 * 1024 * 1024;

async function pump(data: Uint8Array, through: CompressionStream | DecompressionStream, limit = Infinity) {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array, BufferSource>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('지도가 너무 커서 열 수 없어요.');
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) (out.set(p, at), (at += p.length));
  return out;
}

/** 지도 전체를 주소에 담을 수 있는 짧은 글자로 줄입니다. 서버에 올리지 않고 링크만으로 나눌 때 씁니다. */
export async function packCanvas(doc: CanvasData, title?: string) {
  const compact = JSON.stringify({ ...JSON.parse(serializeCanvas(doc)), ...(title ? { title } : {}) });
  const bytes = await pump(new TextEncoder().encode(compact), new CompressionStream('deflate-raw'));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function unpackCanvas(packed: string): Promise<{ canvas: CanvasData; title?: string }> {
  const bin = atob(packed.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const { title, ...raw } = JSON.parse(new TextDecoder().decode(await pump(bytes, new DecompressionStream('deflate-raw'), LIMIT)));
  return { canvas: parseCanvas(raw).canvas, title: typeof title === 'string' ? title : undefined };
}

/** 링크로 나눌 때 뺄 것: 내 컴퓨터에만 있는 파일 카드와, 주소를 지나치게 길게 만드는 그림 */
export function forSharing(doc: CanvasData): { doc: CanvasData; dropped: number } {
  const gone = new Set(doc.nodes.filter((n) => n.type === 'file' || (n.type === 'link' && n.url.startsWith('data:') && n.url.length > 4000)).map((n) => n.id));
  if (!gone.size) return { doc, dropped: 0 };
  return { doc: { ...doc, nodes: doc.nodes.filter((n) => !gone.has(n.id)), edges: doc.edges.filter((e) => !gone.has(e.fromNode) && !gone.has(e.toNode)) }, dropped: gone.size };
}
