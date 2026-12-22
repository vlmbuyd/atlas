import { useEffect, useState } from 'react';
import type { CanvasData } from '@atlas/core';
import { Sheet } from './Settings';
import { makeLink, type Shared } from './share';

/** 서버에 올리지 않고 링크와 넣기 코드로 지도를 나눕니다. */
export function ShareDialog({ name, doc, theme, onClose, onImage, onPublish }: { name: string; doc: CanvasData; theme: string; onClose: () => void; onImage: () => void; onPublish: () => void }) {
  const [made, setMade] = useState<Shared>();
  const [fail, setFail] = useState<string>();
  const [copied, setCopied] = useState<'link' | 'embed'>();
  useEffect(() => {
    let live = true;
    makeLink(doc, name).then(
      (m) => live && setMade(m),
      () => live && setFail('이 브라우저에서는 링크를 만들지 못해요. 최신 버전으로 업데이트해 주세요.'),
    );
    return () => {
      live = false;
    };
  }, [doc, name]);
  const copy = async (kind: 'link' | 'embed') => {
    try {
      await navigator.clipboard.writeText(made![kind]);
      setCopied(kind);
    } catch {
      setFail('복사하지 못했어요. 글을 직접 골라 복사해 주세요.');
    }
  };
  const row = (kind: 'link' | 'embed', label: string, help: string) => (
    <section className="app-field">
      <span className="app-label">{label}</span>
      <div className="app-row">
        <input className="app-input" readOnly value={made?.[kind] ?? '만드는 중'} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="app-primary" disabled={!made} onClick={() => copy(kind)}>
          {copied === kind ? '복사됨' : '복사'}
        </button>
      </div>
      <small>{help}</small>
    </section>
  );
  return (
    <Sheet title="공유" theme={theme} onClose={onClose}>
      {row('link', '링크', '링크를 받은 사람은 가입 없이 바로 보고, 자기 지도로 가져갈 수 있어요. 지금 모습이 담기므로 나중에 고치면 링크를 다시 만들어 주세요.')}
      {row('embed', '다른 사이트에 넣기', 'iframe을 받는 블로그, 노션(임베드에 링크 붙이기), 웹 페이지에 붙이면 움직이는 지도가 보여요.')}
      {!!made?.dropped && <p className="app-note">파일로 넣은 그림과 노트 {made.dropped}개는 링크에 담지 못했어요. 그림까지 보여 주려면 이미지로 보내 주세요.</p>}
      {!!made && made.length > 8000 && <p className="app-note">지도가 커서 링크가 {Math.round(made.length / 1000)}천 자예요. 메신저에 따라 잘릴 수 있으니 그럴 때는 이미지나 .canvas 파일로 보내 주세요.</p>}
      {fail && <p className="app-bad">{fail}</p>}
      <div className="app-actions">
        <button type="button" className="app-secondary" onClick={onImage}>
          이미지로 보내기
        </button>
        <button type="button" className="app-secondary" onClick={onPublish}>
          내 블로그에 올리기
        </button>
      </div>
    </Sheet>
  );
}
