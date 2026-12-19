import { BLOG, BLOG_AUTHOR, mapPath, placeMap, readSeries, seriesPath, type Place, type Series, type SeriesMap } from '@atlas/core';

export { BLOG, blogText, checkForBlog, mapUrl, slugify, validSlug, type BlogProblem as Problem } from '@atlas/core';

// 블로그 저장소에 지도를 올립니다. 토큰은 이 기기의 localStorage에만 둡니다.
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

export class PublishError extends Error {}

function explain(status: number) {
  if (status === 403 && !getToken()) return '토큰 없이 읽을 수 있는 횟수를 다 썼어요. 설정에서 토큰을 넣으면 계속 읽을 수 있어요.';
  if (status === 401) return '토큰이 만료되었거나 잘못되었어요. 설정에서 토큰을 다시 넣어 주세요.';
  if (status === 403 || status === 404) return '이 토큰으로는 블로그 저장소에 쓸 수 없어요. Contents 권한이 Read and write인지 확인해 주세요.';
  if (status === 409 || status === 422) return '블로그 쪽 파일이 그사이 바뀌었어요. 다시 시도해 주세요.';
  return `GitHub가 요청을 받지 않았어요. (${status})`;
}

/** 블로그 저장소는 공개라서 읽기는 토큰 없이도 됩니다. 쓰기만 토큰이 있어야 합니다. */
async function call(path: string, init: RequestInit & { raw?: boolean } = {}) {
  const token = getToken();
  const { raw, ...rest } = init;
  const write = !!rest.method && rest.method !== 'GET';
  if (write && !token) throw new PublishError('GitHub 토큰이 없어요. 설정에서 넣어 주세요.');
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${BLOG.owner}/${BLOG.repo}${path}`, {
      ...rest,
      cache: 'no-store',
      headers: {
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'X-GitHub-Api-Version': '2022-11-28',
        ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new PublishError('GitHub에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  return res;
}
async function json<T>(path: string, init?: RequestInit) {
  const res = await call(path, init);
  if (!res.ok) throw new PublishError(explain(res.status));
  return (await res.json()) as T;
}

/** 블로그의 파일 하나. 없으면 undefined */
async function readFile(path: string, ref: string = BLOG.branch) {
  const res = await call(`/contents/${encodeURI(path)}?ref=${ref}`, { raw: true });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new PublishError(explain(res.status));
  return res.text();
}

/** 블로그에 같은 이름의 지도가 있으면 그 내용 */
export const remoteMap = (id: string) => readFile(mapPath(id));

/** 블로그의 노트(시리즈)와 거기 걸린 지도 목록 */
export async function listSeries(): Promise<Series[]> {
  const items = await json<{ name: string; type: string }[]>(`/contents/${BLOG.seriesDir}?ref=${BLOG.branch}`);
  const files = items.filter((i) => i.type === 'file' && i.name.endsWith('.md'));
  const all = await Promise.all(
    files.map(async (f) => {
      const id = f.name.slice(0, -3);
      try {
        return readSeries(id, (await readFile(seriesPath(id))) ?? '');
      } catch {
        return undefined;
      }
    }),
  );
  return all.filter((s): s is Series => !!s).sort((a, b) => a.title.localeCompare(b.title, 'ko'));
}

export type PublishPlan = { id: string; text: string; series?: { id: string; entry: SeriesMap; place: Place } };

/**
 * 지도 파일과 노트의 maps 목록을 한 커밋으로 올립니다. 커밋 작성자는 vlmbuyd 하나뿐입니다.
 * 그사이 다른 커밋이 올라가 main 이 앞서 있으면 최신 노트 파일로 다시 계산해 한 번 더 올립니다.
 */
export async function publish(plan: PublishPlan, message: string): Promise<{ url?: string; unchanged: boolean }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ref = await json<{ object: { sha: string } }>(`/git/ref/heads/${BLOG.branch}`);
    const head = ref.object.sha;
    const commit = await json<{ tree: { sha: string } }>(`/git/commits/${head}`);
    const tree: { path: string; mode: '100644'; type: 'blob'; content: string }[] = [{ path: mapPath(plan.id), mode: '100644', type: 'blob', content: plan.text }];
    if (plan.series) {
      const md = await readFile(seriesPath(plan.series.id), head);
      if (md === undefined) throw new PublishError('고른 노트 파일이 블로그에 없어요.');
      const next = placeMap(md, plan.series.entry, plan.series.place);
      if (next !== md) tree.push({ path: seriesPath(plan.series.id), mode: '100644', type: 'blob', content: next });
    }
    const newTree = await json<{ sha: string }>(`/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree }) });
    if (newTree.sha === commit.tree.sha) return { unchanged: true };
    const date = new Date().toISOString();
    const made = await json<{ sha: string; html_url: string }>(`/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: [head], author: { ...BLOG_AUTHOR, date }, committer: { ...BLOG_AUTHOR, date } }),
    });
    const moved = await call(`/git/refs/heads/${BLOG.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: made.sha, force: false }) });
    if (moved.ok) return { url: made.html_url, unchanged: false };
    if (moved.status !== 422 || attempt === 1) throw new PublishError(explain(moved.status));
  }
  throw new PublishError(explain(422));
}
