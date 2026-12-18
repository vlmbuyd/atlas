import { useEffect, useMemo, useState } from 'react';
import type { CanvasData } from '@atlas/core';
import { Sheet } from './Settings';
import { BLOG, PublishError, blogText, checkForBlog, getToken, publishMap, remoteMap, slugify, validSlug } from './publish';

type Remote = { state: 'idle' | 'checking' | 'new' | 'same' | 'changed' | 'error'; sha?: string; message?: string };
const SLUG_KEY = 'atlas:slugs';

export function PublishDialog({ name, doc, theme, onClose, onSettings }: { name: string; doc: CanvasData; theme: string; onClose: () => void; onSettings: () => void }) {
  const [slug, setSlug] = useState(() => JSON.parse(localStorage.getItem(SLUG_KEY) ?? '{}')[name] ?? slugify(name));
  const [message, setMessage] = useState('');
  const [remote, setRemote] = useState<Remote>({ state: 'idle' });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string>();
  const [fail, setFail] = useState<string>();
  const problems = useMemo(() => checkForBlog(doc), [doc]);
  const text = useMemo(() => blogText(doc), [doc]);
  const token = getToken();
  const blocked = problems.some((p) => p.level === 'block');

  useEffect(() => {
    if (!token || !validSlug(slug)) return setRemote({ state: 'idle' });
    setRemote({ state: 'checking' });
    const t = setTimeout(() => {
      remoteMap(slug)
        .then((r) => setRemote(r ? { state: r.text === text ? 'same' : 'changed', sha: r.sha } : { state: 'new' }))
        .catch((e) => setRemote({ state: 'error', message: e instanceof PublishError ? e.message : String(e) }));
    }, 400);
    return () => clearTimeout(t);
  }, [slug, token, text]);

  const send = async () => {
    setSending(true);
    setFail(undefined);
    try {
      const msg = message.trim() || (remote.state === 'new' ? `개념 지도 ${slug} 추가` : `개념 지도 ${slug} 수정`);
      const url = await publishMap(slug, text, msg, remote.sha);
      const slugs = JSON.parse(localStorage.getItem(SLUG_KEY) ?? '{}');
      localStorage.setItem(SLUG_KEY, JSON.stringify({ ...slugs, [name]: slug }));
      setDone(url);
    } catch (e) {
      setFail(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  if (done)
    return (
      <Sheet title="블로그로 보냈어요" theme={theme} onClose={onClose}>
        <p className="app-help">
          {BLOG.dir}/{slug}.canvas 에 커밋했어요. 블로그가 다시 배포되면 바뀐 지도가 보입니다.
        </p>
        {remote.state === 'new' && (
          <p className="app-note">
            새 지도라서 블로그 시리즈 파일의 maps 목록에 <code>id: {slug}</code> 를 넣어야 화면에 나타나요.
          </p>
        )}
        <a className="app-primary app-link" href={done} target="_blank" rel="noopener noreferrer">
          커밋 보기
        </a>
      </Sheet>
    );

  return (
    <Sheet title="블로그로 보내기" theme={theme} onClose={onClose}>
      <p className="app-help">
        이 지도를 {BLOG.owner}/{BLOG.repo} 의 {BLOG.dir} 폴더에 vlmbuyd 이름으로 커밋합니다.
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
        <span className="app-label">파일 이름</span>
        <div className="app-row app-row--suffix">
          <input className="app-input" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} spellCheck={false} autoCapitalize="off" />
          <span>.canvas</span>
        </div>
        {!slug && <small className="app-help">블로그 주소에 쓰일 이름이에요. 영어 소문자, 숫자, 하이픈(-)으로 적어 주세요.</small>}
        {slug && !validSlug(slug) && <small className="app-bad">영어 소문자, 숫자, 하이픈(-)만 쓸 수 있어요.</small>}
        {remote.state === 'checking' && <small className="app-help">블로그에 같은 이름이 있는지 보는 중…</small>}
        {remote.state === 'new' && <small className="app-help">블로그에 없는 새 지도예요.</small>}
        {remote.state === 'changed' && <small className="app-warn">블로그에 있는 같은 이름의 지도를 이 내용으로 바꿉니다.</small>}
        {remote.state === 'same' && <small className="app-help">블로그에 있는 지도와 내용이 같아요.</small>}
        {remote.state === 'error' && <small className="app-bad">{remote.message}</small>}
      </label>
      <label className="app-field">
        <span className="app-label">커밋 메시지</span>
        <input className="app-input" placeholder={!slug ? '개념 지도 수정' : remote.state === 'new' ? `개념 지도 ${slug} 추가` : `개념 지도 ${slug} 수정`} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>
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
        disabled={!token || blocked || !validSlug(slug) || sending || remote.state === 'checking' || remote.state === 'error' || remote.state === 'same' || remote.state === 'idle'}
        onClick={send}
      >
        {sending ? '보내는 중…' : remote.state === 'changed' ? '블로그 지도 바꾸기' : '블로그에 올리기'}
      </button>
    </Sheet>
  );
}
