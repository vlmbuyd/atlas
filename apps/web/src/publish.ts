import { serializeCanvas, type CanvasData } from '@atlas/core';

// 블로그 저장소에 지도를 올립니다. 토큰은 이 브라우저의 localStorage에만 둡니다.
export const BLOG = { owner: 'vlmbuyd', repo: 'vlmbuyd.github.io', branch: 'main', dir: 'content/maps' };
const SIGNATURE = { name: 'vlmbuyd', email: 'vlmbuyd@users.noreply.github.com' };
const TOKEN_KEY = 'atlas:github-token';

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
};
export const setToken = (t: string) => {
  if (t) localStorage.setItem(TOKEN_KEY, t.trim());
  else localStorage.removeItem(TOKEN_KEY);
};

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
export const validSlug = (s: string) => /^[a-z0-9-]+$/.test(s);

export type Problem = { level: 'block' | 'warn'; text: string };

/** 블로그의 지도 읽기는 지금 글 카드와 그룹만 받습니다. 맞지 않는 곳을 미리 찾습니다. */
export function checkForBlog(doc: CanvasData): Problem[] {
  const out: Problem[] = [];
  if (!doc.nodes.length) out.push({ level: 'block', text: '카드가 하나도 없어요.' });
  const other = doc.nodes.filter((n) => n.type !== 'text' && n.type !== 'group');
  if (other.length) {
    const kinds = [...new Set(other.map((n) => (n.type === 'link' ? '링크와 그림' : '파일')))].join(', ');
    out.push({ level: 'block', text: `블로그는 아직 글 카드와 그룹만 읽어요. ${kinds} 카드 ${other.length}장을 빼거나 글 카드로 바꿔 주세요.` });
  }
  const badColor = [...doc.nodes, ...doc.edges].filter((x) => x.color && !/^(?:[1-6]|#[a-f0-9]{6})$/i.test(x.color));
  if (badColor.length) out.push({ level: 'block', text: `블로그가 읽지 못하는 색이 ${badColor.length}곳에 있어요.` });
  const wiki = doc.nodes.some((n) => n.type === 'text' && /\[\[[^\]]+\]\]/.test(n.text));
  if (wiki) out.push({ level: 'warn', text: '[[위키 링크]]는 블로그에서 그냥 글자로 보여요.' });
  return out;
}

/** 블로그 형식에 맞게 다듬은 파일 내용 */
export function blogText(doc: CanvasData) {
  return serializeCanvas({
    ...doc,
    nodes: doc.nodes.map((n) => (n.color ? { ...n, color: n.color.toLowerCase() } : n)),
    edges: doc.edges.map((e) => (e.color ? { ...e, color: e.color.toLowerCase() } : e)),
  });
}

export class PublishError extends Error {}

function explain(status: number) {
  if (status === 401) return '토큰이 만료되었거나 잘못되었어요. 설정에서 토큰을 다시 넣어 주세요.';
  if (status === 403 || status === 404) return '이 토큰으로는 블로그 저장소에 쓸 수 없어요. Contents 권한이 Read and write인지 확인해 주세요.';
  if (status === 409 || status === 422) return '블로그 쪽 파일이 그사이 바뀌었어요. 다시 시도해 주세요.';
  return `GitHub가 요청을 받지 않았어요. (${status})`;
}

async function call(path: string, init: RequestInit = {}) {
  const token = getToken();
  if (!token) throw new PublishError('GitHub 토큰이 없어요. 설정에서 넣어 주세요.');
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${BLOG.owner}/${BLOG.repo}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new PublishError('GitHub에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  return res;
}

const toBase64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

/** 블로그에 같은 이름의 지도가 있는지 봅니다. */
export async function remoteMap(slug: string): Promise<{ sha: string; text: string } | undefined> {
  const res = await call(`/contents/${BLOG.dir}/${slug}.canvas?ref=${BLOG.branch}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new PublishError(explain(res.status));
  const body = (await res.json()) as { sha: string; content: string };
  return { sha: body.sha, text: fromBase64(body.content) };
}

/** 블로그 저장소에 커밋합니다. 커밋 작성자는 vlmbuyd 하나뿐입니다. */
export async function publishMap(slug: string, text: string, message: string, sha?: string) {
  const res = await call(`/contents/${BLOG.dir}/${slug}.canvas`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: toBase64(text), branch: BLOG.branch, sha, author: SIGNATURE, committer: SIGNATURE }),
  });
  if (!res.ok) throw new PublishError(explain(res.status));
  const body = (await res.json()) as { commit: { html_url: string } };
  return body.commit.html_url;
}
