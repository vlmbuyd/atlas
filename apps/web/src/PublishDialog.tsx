import { useEffect, useMemo, useState } from 'react';
import type { CanvasData, Place, Series } from '@atlas/core';
import { Sheet } from './Settings';
import { BLOG, PublishError, blogText, checkForBlog, getToken, listSeries, mapUrl, publish, remoteMap, slugify, validSlug } from './publish';

type Remote = { state: 'idle' | 'checking' | 'new' | 'same' | 'changed' | 'error'; message?: string };
type Saved = { id?: string; series?: string; title?: string; note?: string };
export const savedKey = (name: string) => `atlas:blog:${name}`;
const readSaved = (name: string): Saved => {
  try {
    const old = JSON.parse(localStorage.getItem('atlas:slugs') ?? '{}')[name];
    return { id: old, ...JSON.parse(localStorage.getItem(savedKey(name)) ?? '{}') };
  } catch {
    return {};
  }
};

/** 지도를 블로그의 어느 노트, 어느 자리에 붙일지 고르고 한 커밋으로 올립니다. */
export function PublishDialog({ name, doc, theme, onClose, onSettings }: { name: string; doc: CanvasData; theme: string; onClose: () => void; onSettings: () => void }) {
  const saved = useMemo(() => readSaved(name), [name]);
  const page = name.slice(name.lastIndexOf('/') + 1);
  const [slug, setSlug] = useState(saved.id ?? slugify(page));
  const [seriesId, setSeriesId] = useState(saved.series ?? '');
  const [title, setTitle] = useState(saved.title ?? page);
  const [note, setNote] = useState(saved.note ?? '');
  const [place, setPlace] = useState('end');
  const [series, setSeries] = useState<Series[]>();
  const [remote, setRemote] = useState<Remote>({ state: 'idle' });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ url?: string; unchanged: boolean; series?: Series }>();
  const [fail, setFail] = useState<string>();
  const problems = useMemo(() => checkForBlog(doc), [doc]);
  const text = useMemo(() => blogText(doc), [doc]);
  const token = getToken();
  const blocked = problems.some((p) => p.level === 'block');

  useEffect(() => {
    listSeries()
      .then(setSeries)
      .catch((e) => setFail(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    if (!validSlug(slug)) return setRemote({ state: 'idle' });
    setRemote({ state: 'checking' });
    const t = setTimeout(() => {
      remoteMap(slug)
        .then((r) => setRemote({ state: r === undefined ? 'new' : r === text ? 'same' : 'changed' }))
        .catch((e) => setRemote({ state: 'error', message: e instanceof PublishError ? e.message : String(e) }));
    }, 400);
    return () => clearTimeout(t);
  }, [slug, token, text]);

  const picked = series?.find((s) => s.id === seriesId);
  const already = picked?.maps.some((m) => m.id === slug);
  const placeValue: Place = place === 'start' ? { at: 'start' } : place === 'end' ? { at: 'end' } : { after: place.slice(6) };
  // 붙인 뒤 노트의 지도 순서를 미리 보여 줍니다.
  const order = useMemo(() => {
    if (!picked) return [];
    const list = picked.maps.map((m) => (m.id === slug ? { ...m, title, mine: true } : { ...m, mine: false }));
    if (already) return list;
    const mine = { id: slug, title: title || page, mine: true };
    if ('at' in placeValue && placeValue.at === 'start') return [mine, ...list];
    if ('after' in placeValue) {
      const i = list.findIndex((m) => m.id === placeValue.after);
      return [...list.slice(0, i + 1), mine, ...list.slice(i + 1)];
    }
    return [...list, mine];
  }, [picked, slug, title, page, already, place]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    setSending(true);
    setFail(undefined);
    try {
      const fresh = remote.state === 'new';
      const label = title.trim() || page;
      // 블로그 저장소의 커밋 메시지는 영어로만 씁니다.
      const msg = `${fresh ? 'Add' : 'Update'} concept map: ${slug}`;
      const res = await publish({ id: slug, text, series: picked ? { id: picked.id, entry: { id: slug, title: label, note: note.trim() || undefined }, place: placeValue } : undefined }, msg);
      localStorage.setItem(savedKey(name), JSON.stringify({ id: slug, series: seriesId || undefined, title: label, note: note.trim() || undefined } satisfies Saved));
      setDone({ ...res, series: picked });
    } catch (e) {
      setFail(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  if (done)
    return (
      <Sheet title={done.unchanged ? '블로그와 같아요' : '블로그로 보냈어요'} theme={theme} onClose={onClose}>
        {done.unchanged ? (
          <p className="app-help">블로그에 있는 지도와 노트 목록이 이미 지금 내용과 같아서 올리지 않았어요.</p>
        ) : (
          <p className="app-help">
            {BLOG.mapsDir}/{slug}.canvas{done.series ? ` 와 ${done.series.title} 노트의 지도 목록` : ''}을 한 커밋으로 올렸어요. 블로그가 다시 배포되는 몇 분 뒤에 바뀐 지도가 보입니다.
          </p>
        )}
        {!done.series && !done.unchanged && <p className="app-note">어느 노트에도 붙이지 않아서 지도 주소로만 열 수 있어요.</p>}
        <div className="app-actions">
          <a className="app-primary app-link" href={mapUrl(slug)} target="_blank" rel="noopener noreferrer">
            블로그에서 보기
          </a>
          {done.url && (
            <a className="app-secondary app-link" href={done.url} target="_blank" rel="noopener noreferrer">
              커밋 보기
            </a>
          )}
        </div>
      </Sheet>
    );

  return (
    <Sheet title="블로그로 보내기" theme={theme} onClose={onClose}>
      <p className="app-help">
        지도를 {BLOG.owner}/{BLOG.repo} 에 vlmbuyd 이름으로 커밋합니다. 노트를 고르면 그 노트의 지도 목록에도 함께 넣어요.
      </p>
      {!token && (
        <div className="app-note">
          GitHub 토큰이 아직 없어요.{' '}
          <button type="button" className="app-inline" onClick={onSettings}>
            설정에서 넣기
          </button>
        </div>
      )}
      <label className="app-field">
        <span className="app-label">주소 이름</span>
        <div className="app-row app-row--suffix">
          <input className="app-input" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} spellCheck={false} autoCapitalize="off" placeholder="closure" />
          <span>.canvas</span>
        </div>
        {!slug && <small className="app-help">블로그 주소 /maps/이름/ 에 쓰여요. 영어 소문자, 숫자, 하이픈(-)으로 적어 주세요.</small>}
        {slug && !validSlug(slug) && <small className="app-bad">영어 소문자, 숫자, 하이픈(-)만 쓸 수 있어요.</small>}
        {remote.state === 'checking' && <small className="app-help">블로그에 같은 이름이 있는지 보는 중…</small>}
        {remote.state === 'new' && <small className="app-help">블로그에 없는 새 지도예요.</small>}
        {remote.state === 'changed' && <small className="app-warn">블로그에 있는 같은 이름의 지도를 이 내용으로 바꿉니다.</small>}
        {remote.state === 'same' && <small className="app-help">지도 내용은 블로그와 같아요.</small>}
        {remote.state === 'error' && <small className="app-bad">{remote.message}</small>}
      </label>

      <label className="app-field">
        <span className="app-label">붙일 노트</span>
        <select className="app-input app-select" value={seriesId} onChange={(e) => setSeriesId(e.target.value)} disabled={!series}>
          <option value="">노트에 붙이지 않기</option>
          {series?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
              {s.maps.length ? ` (지도 ${s.maps.length})` : ''}
            </option>
          ))}
        </select>
        {!series && !fail && <small className="app-help">블로그의 노트 목록을 읽는 중…</small>}
      </label>

      {picked && (
        <>
          <label className="app-field">
            <span className="app-label">노트에 보일 제목</span>
            <input className="app-input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="app-field">
            <span className="app-label">한 줄 설명</span>
            <input className="app-input" value={note} placeholder="무엇을 그린 지도인지 한 문장으로" onChange={(e) => setNote(e.target.value)} />
          </label>
          {already ? (
            <p className="app-help">이 노트에 이미 있는 지도예요. 제목과 설명만 바꾸고 자리는 그대로 둡니다.</p>
          ) : (
            <label className="app-field">
              <span className="app-label">자리</span>
              <select className="app-input app-select" value={place} onChange={(e) => setPlace(e.target.value)}>
                <option value="end">맨 뒤</option>
                <option value="start">맨 앞</option>
                {picked.maps.map((m) => (
                  <option key={m.id} value={`after:${m.id}`}>
                    {m.title} 다음
                  </option>
                ))}
              </select>
            </label>
          )}
          <ol className="app-order" aria-label="붙인 뒤 노트의 지도 순서">
            {order.map((m) => (
              <li key={m.id} data-mine={m.mine || undefined}>
                {m.title}
              </li>
            ))}
          </ol>
        </>
      )}

      {problems.length > 0 && (
        <ul className="app-problems">
          {problems.map((p) => (
            <li key={p.text} data-level={p.level}>
              {p.text}
            </li>
          ))}
        </ul>
      )}
      {fail && <p className="app-bad">{fail}</p>}
      <button
        type="button"
        className="app-primary app-wide"
        disabled={!token || blocked || !validSlug(slug) || sending || remote.state === 'checking' || remote.state === 'error' || remote.state === 'idle' || (!!picked && !title.trim())}
        onClick={send}
      >
        {sending ? '보내는 중…' : picked ? `${picked.title} 노트에 올리기` : remote.state === 'changed' ? '블로그 지도 바꾸기' : '블로그에 올리기'}
      </button>
    </Sheet>
  );
}
