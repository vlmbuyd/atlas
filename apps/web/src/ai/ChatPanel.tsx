import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { renderMarkdown } from '@atlas/core';
import { Btn, Icon, useEditorState, type EditorHandle, type EditorStore } from '@atlas/editor';
import { missing, modelOf, providerOf, useAi } from './config';
import { canPaint } from './images';
import { AiSettings } from './AiSettings';
import { sessionFor, type Env, type Item } from './session';

type Props = {
  /** 지도마다 하나씩 두는 대화의 이름 */
  chat: string;
  title: string;
  handle: RefObject<EditorHandle | null>;
  /** 지도를 다시 열면 바뀌는 번호. 새 편집기를 붙잡는 데 씁니다. */
  version: number;
  save: Env['save'];
  onClose: () => void;
};

const IDEAS = ['이 지도를 보기 좋게 정리해 줘', '빠진 개념을 찾아서 이어 줘', '이 지도를 한눈에 보여 주는 그림을 그려 줘', '처음 보는 사람에게 설명하듯 요약해 줘'];
const IDEAS_EMPTY = ['HTTP 요청이 오가는 과정을 지도로 그려 줘', '자바스크립트 클로저를 예시와 함께 정리해 줘', '일주일 공부 계획을 지도로 만들어 줘'];
const IDEAS_PICKED = ['고른 카드를 더 자세히 풀어 줘', '고른 카드에 예시를 붙여 줘', '고른 카드의 글을 짧고 쉽게 다듬어 줘'];

export default function ChatPanel(props: Props) {
  const store = useStore(props.handle, props.version);
  return <aside className="app-chat">{store ? <Chat {...props} store={store} /> : null}</aside>;
}
/** 편집기가 그려진 뒤에 그 편집기의 상태를 붙잡습니다. */
function useStore(handle: RefObject<EditorHandle | null>, version: number) {
  const [store, set] = useState<EditorStore>();
  useEffect(() => set(handle.current?.store), [handle, version]);
  return store;
}

function Chat({ chat, title, handle, save, onClose, store }: Props & { store: EditorStore }) {
  const config = useAi();
  const session = sessionFor(chat);
  useSyncExternalStore(session.subscribe, session.snapshot);
  const { doc, selectedNodes } = useEditorState(store);
  const [text, setText] = useState('');
  const [image, setImage] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const need = missing(config);
  // 키를 넣는 도중에 화면이 바뀌지 않도록, 처음 열 때만 정하고 그 뒤로는 단추로만 바꿉니다.
  const [setup, setSettings] = useState(!!need);

  // 다른 지도로 가거나 패널을 닫으면 지도를 고치던 일을 멈춥니다.
  useEffect(() => () => session.stop(), [session]);
  useEffect(() => {
    if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [session.version]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(180, el.scrollHeight) + 'px';
  }, [text, setup]);
  useEffect(() => {
    if (!setup) input.current?.focus({ preventScroll: true });
  }, [setup, chat]);

  const send = (t = text) => {
    if (need) return setSettings(true);
    if (session.busy || !t.trim()) return;
    stick.current = true;
    setText('');
    setImage(false);
    void session.send(t.trim(), config, { handle: () => handle.current, save, title }, { image });
  };
  const ideas = selectedNodes.size ? IDEAS_PICKED : doc.nodes.length ? IDEAS : IDEAS_EMPTY;

  return (
    <>
      <header className="app-chat-head">
        <button type="button" className="app-chat-model" onClick={() => setSettings(!setup)} title="AI 설정">
          <Icon.Spark />
          <span>{setup ? 'AI 연결' : modelOf(config) || providerOf(config.provider).name}</span>
        </button>
        {!!session.items.length && !setup && (
          <Btn label="새 대화" onClick={() => session.clear()}>
            <Icon.Plus />
          </Btn>
        )}
        <Btn label="닫기" onClick={onClose}>
          <Icon.Close />
        </Btn>
      </header>

      {setup ? (
        <div className="app-chat-list">
          <AiSettings onDone={() => setSettings(false)} />
        </div>
      ) : (
        <>
          <div
            ref={list}
            className="app-chat-list"
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {!session.items.length && (
              <div className="app-chat-hello">
                <strong>무엇을 그려 볼까요?</strong>
                <p>말로 부탁하면 AI가 지도에 카드를 놓고, 잇고, 정리해요. 카드를 고른 채로 말하면 그 카드를 고칩니다.</p>
              </div>
            )}
            {session.items.map((it, i) => (
              <Message key={it.id} item={it} busy={session.busy && i === session.items.length - 1} canRevert={it.role === 'ai' && !!it.before && it.after === doc && !session.busy} onRevert={() => session.revert(it.id, handle.current)} />
            ))}
          </div>
          <div className="app-chat-foot">
            {!session.busy && !text && session.items.length < 2 && (
              <div className="app-chat-ideas">
                {ideas.map((t) => (
                  <button key={t} type="button" onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            <form
              className="app-chat-box"
              data-image={image || undefined}
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              {selectedNodes.size > 0 && (
                <span className="app-chat-picked">
                  고른 카드 {selectedNodes.size}장
                  <button type="button" aria-label="고르기 풀기" onClick={() => store.select()}>
                    <Icon.Close />
                  </button>
                </span>
              )}
              <textarea
                ref={input}
                rows={1}
                value={text}
                placeholder={image ? '어떤 그림을 그릴까요?' : '이렇게 해 줘'}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.key !== 'Enter' || e.shiftKey) return;
                  e.preventDefault();
                  send();
                }}
              />
              <div className="app-chat-row">
                <Btn label={image ? '그림 만들기 켜짐' : canPaint(config) ? '그림 만들기' : '그림 그리기'} active={image} onClick={() => setImage(!image)}>
                  <Icon.Image />
                </Btn>
                <span />
                {session.busy ? (
                  <button type="button" className="app-chat-send" aria-label="멈추기" onClick={() => session.stop()}>
                    <Icon.Stop />
                  </button>
                ) : (
                  <button type="submit" className="app-chat-send" aria-label="보내기" disabled={!text.trim()}>
                    <Icon.Up />
                  </button>
                )}
              </div>
            </form>
          </div>
        </>
      )}
    </>
  );
}

function Message({ item, busy, canRevert, onRevert }: { item: Item; busy: boolean; canRevert: boolean; onRevert: () => void }) {
  if (item.role === 'user')
    return (
      <div className="app-msg app-msg--user">
        {item.text}
        {item.picked > 0 && <small>고른 카드 {item.picked}장</small>}
      </div>
    );
  return (
    <div className="app-msg app-msg--ai">
      {item.parts.map((p, i) =>
        p.kind === 'text' ? (
          <div key={i} className="atlas-md" dangerouslySetInnerHTML={{ __html: renderMarkdown(p.text) }} />
        ) : (
          <div key={p.id} className="app-step" data-state={p.state}>
            {p.label}
          </div>
        ),
      )}
      {busy && item.status && <div className="app-thinking">{item.status}</div>}
      {item.error && <p className="app-bad">{item.error}</p>}
      {item.stopped && <p className="app-help">여기서 멈췄어요.</p>}
      {canRevert && (
        <button type="button" className="app-revert" onClick={onRevert}>
          <Icon.Undo /> 이 변경 되돌리기
        </button>
      )}
    </div>
  );
}
