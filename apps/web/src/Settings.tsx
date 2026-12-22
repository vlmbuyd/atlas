import { useEffect, useState } from 'react';
import { Btn, Icon } from '@atlas/editor';
import { getToken, setToken } from './publish';

export type Prefs = { theme: 'system' | 'light' | 'dark'; wheelZoom: boolean; side: boolean; chat: boolean };
const KEY = 'atlas:prefs';
const DEFAULTS: Prefs = { theme: 'system', wheelZoom: false, side: true, chat: false };

export function usePrefs() {
  const [prefs, set] = useState<Prefs>(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return DEFAULTS;
    }
  });
  const update = (p: Partial<Prefs>) =>
    set((old) => {
      const next = { ...old, ...p };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  return [prefs, update] as const;
}

export function Sheet({ title, theme, wide, onClose, children }: { title: string; theme: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="app-sheet-back atlas-root" data-theme={theme} onPointerDown={onClose}>
      <div className="app-sheet" data-wide={wide || undefined} role="dialog" aria-label={title} onPointerDown={(e) => e.stopPropagation()}>
        <div className="app-sheet-head">
          <strong>{title}</strong>
          <Btn label="닫기" onClick={onClose}>
            <Icon.Close />
          </Btn>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SettingsDialog({
  prefs,
  setPrefs,
  theme,
  onClose,
  onCheckUpdate,
}: {
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  theme: string;
  onClose: () => void;
  /** 데스크톱 앱에서만 보입니다. */
  onCheckUpdate?: () => void;
}) {
  const [token, setTokenState] = useState(getToken());
  const [saved, setSaved] = useState(false);
  const [version, setVersion] = useState<string>();
  useEffect(() => {
    if (onCheckUpdate) import('./desktop').then((d) => d.appVersion()).then(setVersion, () => undefined);
  }, [onCheckUpdate]);
  return (
    <Sheet title="설정" theme={theme} onClose={onClose}>
      <section className="app-field">
        <span className="app-label">화면</span>
        <div className="app-segment" role="radiogroup">
          {(
            [
              ['system', '기기 따라'],
              ['light', '밝게'],
              ['dark', '어둡게'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={prefs.theme === v} data-active={prefs.theme === v || undefined} onClick={() => setPrefs({ theme: v })}>
              {label}
            </button>
          ))}
        </div>
      </section>
      <label className="app-check">
        <input type="checkbox" checked={prefs.wheelZoom} onChange={(e) => setPrefs({ wheelZoom: e.target.checked })} />
        <span>
          마우스 휠로 확대하기
          <small>끄면 휠은 화면을 옮기고, ⌘나 Ctrl을 누른 채 휠을 굴리면 확대합니다.</small>
        </span>
      </label>
      <section className="app-field">
        <span className="app-label">GitHub 토큰</span>
        <small className="app-help">
          블로그로 보내기에 씁니다. vlmbuyd.github.io 저장소의 Contents 권한을 Read and write로 준 fine-grained 토큰을 넣어 주세요. 이 기기에만 저장됩니다.
        </small>
        <div className="app-row">
          <input
            className="app-input"
            type="password"
            autoComplete="off"
            placeholder="github_pat_…"
            value={token}
            onChange={(e) => {
              setTokenState(e.target.value);
              setSaved(false);
            }}
          />
          <button
            type="button"
            className="app-primary"
            onClick={() => {
              setToken(token);
              setSaved(true);
            }}
          >
            {saved ? '저장됨' : '저장'}
          </button>
        </div>
      </section>
      {onCheckUpdate && (
        <section className="app-field">
          <span className="app-label">버전</span>
          <div className="app-row app-row--between">
            <span>atlas {version ?? ''}</span>
            <button type="button" className="app-secondary" onClick={onCheckUpdate}>
              업데이트 확인
            </button>
          </div>
          <small className="app-help">새 버전이 나오면 켤 때 알려 드리고, 누르면 받아서 다시 시작합니다.</small>
        </section>
      )}
    </Sheet>
  );
}
