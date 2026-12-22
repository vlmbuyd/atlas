import { useEffect, useState } from 'react';
import { PROVIDERS, getAi, missing, modelOf, providerOf, setAi, useAi, type ProviderId } from './config';
import { imageModel, listImageModels } from './images';

/** 키나 주소가 바뀌면 조금 기다렸다가 쓸 수 있는 모델을 읽어 옵니다. 읽히면 키도 맞는 것입니다. */
function useModels(on: boolean, sign: string, load: () => Promise<string[]>) {
  const [state, set] = useState<{ sign: string; list?: string[]; error?: string }>({ sign: '' });
  useEffect(() => {
    if (!on) return;
    let live = true;
    const t = setTimeout(() => {
      load()
        .then((list) => live && set({ sign, list }))
        .catch((e) => live && set({ sign, error: e instanceof Error ? e.message : String(e) }));
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [on, sign]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.sign === sign && on ? { list: state.list, error: state.error, loading: false } : { loading: on };
}

export function AiSettings({ onDone }: { onDone?: () => void }) {
  const c = useAi();
  const p = providerOf(c.provider);
  const key = c.keys[p.id] ?? '';
  const url = c.urls[p.id] ?? '';
  const ready = p.needsKey ? key.length > 8 : !!(url || p.url);
  const models = useModels(ready, `${p.id}|${key}|${url}`, async () => (p.id === 'claude' ? (await import('./claude')).listClaudeModels(getAi()) : (await import('./openai')).listOpenModels(getAi())));
  const imageKey = c.image === 'none' ? '' : (c.keys[c.image] ?? '');
  const images = useModels(imageKey.length > 8, `${c.image}|${imageKey}`, () => listImageModels(getAi()));
  // 기본 이미지 모델이 이 키의 목록에 없으면 목록에서 가장 새 이름을 고릅니다.
  useEffect(() => {
    if (c.image === 'none' || !images.list?.length || c.imageModels[c.image] || images.list.includes(imageModel(c))) return;
    const plain = images.list.filter((m) => !/mini|lite|preview/i.test(m));
    setAi({ imageModels: { ...c.imageModels, [c.image]: (plain.length ? plain : images.list).at(-1) } });
  }, [images.list, c]);
  const setKey = (id: ProviderId, v: string) => setAi({ keys: { ...getAi().keys, [id]: v.trim() || undefined } });

  return (
    <div className="app-ai">
      <section className="app-field">
        <span className="app-label">어떤 AI를 쓸까요</span>
        <div className="app-chips" role="radiogroup">
          {PROVIDERS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === p.id} data-active={x.id === p.id || undefined} onClick={() => setAi({ provider: x.id })}>
              {x.name}
            </button>
          ))}
        </div>
        {p.note && <small>{p.note}</small>}
      </section>

      {(p.id === 'custom' || p.id === 'ollama') && (
        <label className="app-field">
          <span className="app-label">서버 주소</span>
          <input className="app-input" value={url} placeholder={p.url || 'https://…/v1'} spellCheck={false} autoCapitalize="off" onChange={(e) => setAi({ urls: { ...c.urls, [p.id]: e.target.value } })} />
        </label>
      )}
      {(p.needsKey || p.id === 'custom') && (
        <label className="app-field">
          <span className="app-label">
            API 키
            {p.keyPage && (
              <a href={p.keyPage} target="_blank" rel="noopener noreferrer">
                키 만들기
              </a>
            )}
          </span>
          <input key={p.id} className="app-input" type="password" autoComplete="off" placeholder={p.keyHint} value={key} onChange={(e) => setKey(p.id, e.target.value)} />
          <small>이 기기에만 저장하고 {p.name === '다른 주소' ? '위 주소' : p.name} 말고는 어디에도 보내지 않아요. 쓴 만큼 그 회사에서 요금이 나옵니다.</small>
        </label>
      )}
      <label className="app-field">
        <span className="app-label">모델</span>
        <input className="app-input" list="app-models" value={c.models[p.id] ?? p.model ?? ''} placeholder={models.loading ? '목록을 읽는 중' : '모델 이름'} spellCheck={false} autoCapitalize="off" onChange={(e) => setAi({ models: { ...c.models, [p.id]: e.target.value } })} />
        <datalist id="app-models">{models.list?.map((m) => <option key={m} value={m} />)}</datalist>
        {models.error ? (
          <small className="app-bad">{models.error}</small>
        ) : models.list ? (
          <small className="app-good">연결됐어요. 쓸 수 있는 모델이 {models.list.length}개 있어요.</small>
        ) : null}
      </label>
      {p.id === 'claude' && (
        <section className="app-field">
          <span className="app-label">생각하는 깊이</span>
          <div className="app-segment" role="radiogroup">
            {(
              [
                ['low', '빠르게'],
                ['medium', '보통'],
                ['high', '깊게'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={c.effort === v} data-active={c.effort === v || undefined} onClick={() => setAi({ effort: v })}>
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="app-field">
        <span className="app-label">이미지 만들기</span>
        <div className="app-segment" role="radiogroup">
          {(
            [
              ['none', '쓰지 않기'],
              ['openai', 'OpenAI'],
              ['gemini', 'Gemini'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={c.image === v} data-active={c.image === v || undefined} onClick={() => setAi({ image: v })}>
              {label}
            </button>
          ))}
        </div>
        {c.image === 'none' ? (
          <small>쓰지 않아도 간단한 도해는 채팅 모델이 직접 그려요. 사진 같은 그림이 필요하면 골라 주세요.</small>
        ) : (
          <>
            {c.image !== p.id && <input className="app-input" type="password" autoComplete="off" placeholder={`${providerOf(c.image).name} API 키`} value={imageKey} onChange={(e) => setKey(c.image as ProviderId, e.target.value)} />}
            <input className="app-input" list="app-image-models" value={c.imageModels[c.image] ?? imageModel(c)} spellCheck={false} aria-label="이미지 모델" onChange={(e) => c.image !== 'none' && setAi({ imageModels: { ...c.imageModels, [c.image]: e.target.value } })} />
            <datalist id="app-image-models">{images.list?.map((m) => <option key={m} value={m} />)}</datalist>
            {images.error && <small className="app-bad">{images.error}</small>}
          </>
        )}
      </section>
      {onDone && (
        <button type="button" className="app-primary app-wide" disabled={!!missing(c)} onClick={onDone}>
          {missing(c) ?? `${modelOf(c)}로 시작하기`}
        </button>
      )}
    </div>
  );
}
