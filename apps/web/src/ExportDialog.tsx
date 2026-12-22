import { useEffect, useMemo, useRef, useState } from 'react';
import { contains, serializeCanvas, toOutline, type CanvasData } from '@atlas/core';
import type { Assets } from '@atlas/renderer';
import { Sheet } from './Settings';
import { renderImage, toPdf, toPng, type Rendered } from './exportImage';
import { saveFile } from './files';

type Format = 'png' | 'pdf' | 'canvas' | 'md';
type Opts = { format: Format; scale: number; theme: 'light' | 'dark'; background: boolean };
const KEY = 'atlas:export';

/** 고른 카드와 그 사이의 연결만 남깁니다. 고른 그룹 안의 카드도 함께 담습니다. */
function only(doc: CanvasData, ids: ReadonlySet<string>): CanvasData {
  const groups = doc.nodes.filter((n) => ids.has(n.id) && n.type === 'group');
  const nodes = doc.nodes.filter((n) => ids.has(n.id) || groups.some((g) => contains(g, n)));
  const have = new Set(nodes.map((n) => n.id));
  return { ...doc, nodes, edges: doc.edges.filter((e) => have.has(e.fromNode) && have.has(e.toNode)) };
}

export function ExportDialog({ name, doc, selected, assets, theme, onClose, onDone }: { name: string; doc: CanvasData; selected: ReadonlySet<string>; assets: Assets; theme: 'light' | 'dark'; onClose: () => void; onDone: (message: string) => void }) {
  const [o, setO] = useState<Opts>(() => {
    try {
      return { format: 'png', scale: 2, background: true, ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), theme };
    } catch {
      return { format: 'png', scale: 2, background: true, theme };
    }
  });
  const [part, setPart] = useState(selected.size > 1);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string>();
  const [made, setMade] = useState<Rendered>();
  const preview = useRef<HTMLDivElement>(null);
  const src = useMemo(() => (part ? only(doc, selected) : doc), [part, doc, selected]);
  const image = o.format === 'png' || o.format === 'pdf';
  const see = o.background || o.format === 'pdf';
  const set = (p: Partial<Opts>) => {
    const next = { ...o, ...p };
    setO(next);
    localStorage.setItem(KEY, JSON.stringify({ format: next.format, scale: next.scale, background: next.background }));
  };

  // 고른 것 그대로 만들어 보여 주고, 저장할 때는 그 그림을 그대로 씁니다.
  useEffect(() => {
    if (!image) return;
    let live = true;
    setMade(undefined);
    setFail(undefined);
    renderImage(src, { theme: o.theme, background: see, scale: o.scale, assets })
      .then((r) => {
        if (!live) return;
        setMade(r);
        r.canvas.removeAttribute('style');
        preview.current?.replaceChildren(r.canvas);
      })
      .catch((e) => live && setFail(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [src, image, see, o.theme, o.scale, assets]);

  const act = async (run: () => Promise<string | undefined>) => {
    setBusy(true);
    setFail(undefined);
    try {
      const message = await run();
      if (message) {
        onDone(message);
        onClose();
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setFail(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    act(async () => {
      const data = o.format === 'png' ? await toPng(made!) : o.format === 'pdf' ? await toPdf(made!) : o.format === 'canvas' ? serializeCanvas(src) : toOutline(src);
      return (await saveFile(`${name}.${o.format}`, data)) ? `${name}.${o.format}로 저장했어요.` : undefined;
    });
  const copy = () =>
    act(async () => {
      if (image) {
        // Safari는 누른 순간에 클립보드를 열어야 해서, 그림은 약속으로 넘깁니다.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(made!) })]);
        return '이미지를 복사했어요. 메신저나 문서에 바로 붙여 넣으세요.';
      }
      await navigator.clipboard.writeText(o.format === 'md' ? toOutline(src) : serializeCanvas(src));
      return '복사했어요.';
    });
  const canShare = image && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }) && matchMedia('(pointer: coarse)').matches;

  const choice = <T extends string | number>(value: T, options: readonly (readonly [T, string])[], onPick: (v: T) => void, label: string) => (
    <div className="app-segment" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} data-active={v === value || undefined} onClick={() => onPick(v)}>
          {text}
        </button>
      ))}
    </div>
  );
  return (
    <Sheet title="내보내기" theme={theme} onClose={onClose} wide>
      {image ? (
        <div className="app-preview" data-clear={!see || undefined}>
          <div ref={preview} hidden={!made} />
          {!made && !fail && <span>그리는 중</span>}
        </div>
      ) : (
        <pre className="app-preview app-preview--text">{(o.format === 'md' ? toOutline(src) : serializeCanvas(src)).slice(0, 3000)}</pre>
      )}
      {choice(
        o.format,
        [
          ['png', '이미지'],
          ['pdf', 'PDF'],
          ['md', '마크다운'],
          ['canvas', '.canvas'],
        ],
        (format) => set({ format }),
        '형식',
      )}
      <div className="app-options">
        {image && (
          <>
            {choice(
              o.scale,
              [
                [1, '1배'],
                [2, '2배'],
                [3, '3배'],
              ],
              (scale) => set({ scale }),
              '선명도',
            )}
            {choice(
              o.theme,
              [
                ['light', '밝게'],
                ['dark', '어둡게'],
              ],
              (t) => set({ theme: t }),
              '테마',
            )}
          </>
        )}
        {o.format === 'png' &&
          choice(
            see ? 'on' : 'off',
            [
              ['on', '배경 있음'],
              ['off', '투명'],
            ],
            (v) => set({ background: v === 'on' }),
            '배경',
          )}
        {selected.size > 0 &&
          choice(
            part ? 'part' : 'all',
            [
              ['all', '지도 전체'],
              ['part', `고른 카드 ${selected.size}장`],
            ],
            (v) => setPart(v === 'part'),
            '범위',
          )}
      </div>
      {made && image && (
        <p className="app-help">
          {made.canvas.width.toLocaleString()} x {made.canvas.height.toLocaleString()} 픽셀
          {made.scale < o.scale - 0.01 ? '. 지도가 커서 담을 수 있는 가장 큰 크기로 맞췄어요.' : ''}
          {made.missing ? ` 다른 사이트가 막아 둔 그림 ${made.missing}개는 빈 칸으로 나와요.` : ''}
        </p>
      )}
      {fail && <p className="app-bad">{fail}</p>}
      <div className="app-actions">
        {o.format !== 'pdf' && (
          <button type="button" className="app-secondary" disabled={busy || (image && !made)} onClick={copy}>
            복사
          </button>
        )}
        {canShare && (
          <button
            type="button"
            className="app-secondary"
            disabled={busy || !made}
            onClick={() =>
              act(async () => {
                const file = o.format === 'pdf' ? new File([await toPdf(made!)], `${name}.pdf`, { type: 'application/pdf' }) : new File([await toPng(made!)], `${name}.png`, { type: 'image/png' });
                await navigator.share({ files: [file], title: name });
                return '보냈어요.';
              })
            }
          >
            보내기
          </button>
        )}
        <button type="button" className="app-primary" disabled={busy || (image && !made)} onClick={save}>
          파일로 저장
        </button>
      </div>
    </Sheet>
  );
}
