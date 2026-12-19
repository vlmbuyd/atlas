import { useRef, useState } from 'react';
import { Btn, Icon } from '@atlas/editor';
import type { MapEntry, Workspace } from './workspace';

const fmt = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function Sidebar(props: {
  ws: Workspace;
  maps: MapEntry[];
  current?: string;
  theme: string;
  remembered?: string;
  canFolder: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onRemove: (id: string) => void;
  onImport: (files: File[]) => void;
  onExport: (id: string) => void;
  onFolder: () => void;
  onNewFolder: () => void;
  onBrowser: () => void;
  /** 데스크톱 앱일 때: 다른 곳의 파일 열기, 최근 파일, Finder에서 보기 */
  desktop?: boolean;
  recent?: string[];
  onOpenFile?: () => void;
  onOpenRecent?: (path: string) => void;
  onReveal?: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState<string>();
  const list = props.maps.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="app-drawer-back atlas-root" data-theme={props.theme} onPointerDown={props.onClose}>
      <aside className="app-drawer" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && props.onClose()}>
        <div className="app-drawer-head">
          <div className="app-brand">
            <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width={26} height={26} />
            <strong>atlas</strong>
          </div>
          <Btn label="닫기" onClick={props.onClose}>
            <Icon.Close />
          </Btn>
        </div>

        <div className="app-where">
          <span className="app-label">저장하는 곳</span>
          <div className="app-where-now">
            {props.ws.kind === 'browser' ? <Icon.Card /> : <Icon.Folder />}
            <span>{props.ws.label}</span>
          </div>
          <div className="app-where-actions">
            {props.desktop && (
              <button type="button" onClick={props.onReveal}>
                {navigator.userAgent.includes('Mac') ? 'Finder에서 보기' : '폴더 열기'}
              </button>
            )}
            {props.ws.kind !== 'browser' && !props.desktop && (
              <button type="button" onClick={props.onBrowser}>
                이 브라우저로
              </button>
            )}
            {props.canFolder && props.remembered && props.ws.kind === 'browser' && (
              <button type="button" onClick={props.onFolder}>
                {props.remembered} 다시 열기
              </button>
            )}
            {props.canFolder && (
              <button type="button" onClick={props.onNewFolder}>
                {props.ws.kind === 'browser' ? '내 컴퓨터 폴더 열기' : '다른 폴더'}
              </button>
            )}
          </div>
        </div>

        <div className="app-drawer-tools">
          <button type="button" className="app-primary" onClick={props.onNew}>
            <Icon.Plus /> 새 지도
          </button>
          {props.desktop && (
            <Btn label="다른 곳의 .canvas 파일 열기 (⌘O)" onClick={props.onOpenFile}>
              <Icon.Folder />
            </Btn>
          )}
          <Btn label=".canvas 파일 가져오기" onClick={() => file.current?.click()}>
            <Icon.Upload />
          </Btn>
          <input ref={file} type="file" accept=".canvas,application/json" multiple hidden onChange={(e) => (props.onImport([...(e.target.files ?? [])]), (e.target.value = ''))} />
        </div>
        {props.maps.length > 6 && <input className="app-input app-search" placeholder="지도 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}

        <ul className="app-maps">
          {list.map((m) => (
            <li key={m.id} data-current={m.id === props.current || undefined}>
              {confirm === m.id ? (
                <div className="app-confirm">
                  <span>{m.name}을 지울까요?</span>
                  <button type="button" className="app-danger" onClick={() => (props.onRemove(m.id), setConfirm(undefined))}>
                    지우기
                  </button>
                  <button type="button" onClick={() => setConfirm(undefined)}>
                    그대로 두기
                  </button>
                </div>
              ) : (
                <>
                  <button type="button" className="app-map" onClick={() => props.onOpen(m.id)}>
                    <span className="app-map-name">{m.name}</span>
                    {m.updated && <span className="app-map-date">{fmt.format(m.updated)}</span>}
                  </button>
                  <div className="app-map-actions">
                    <Btn label="파일로 내려받기" onClick={() => props.onExport(m.id)}>
                      <Icon.Download />
                    </Btn>
                    <Btn label="지우기" onClick={() => setConfirm(m.id)}>
                      <Icon.Trash />
                    </Btn>
                  </div>
                </>
              )}
            </li>
          ))}
          {!list.length && <li className="app-maps-empty">{q ? '맞는 지도가 없어요.' : '아직 지도가 없어요.'}</li>}
        </ul>
        {props.desktop && !!props.recent?.length && (
          <div className="app-where">
            <span className="app-label">최근 파일</span>
            <ul className="app-recent">
              {props.recent.slice(0, 6).map((p) => {
                const parts = p.split(/[\\/]/);
                return (
                  <li key={p}>
                    <button type="button" onClick={() => props.onOpenRecent?.(p)} title={p}>
                      <span>{parts[parts.length - 1].replace(/\.canvas$/i, '')}</span>
                      <small>{parts.slice(-3, -1).join('/')}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="app-drawer-foot">
          {props.ws.kind === 'browser'
            ? '지도는 이 브라우저 안에만 저장돼요. 다른 기기로 옮길 때는 파일로 내려받아 주세요.'
            : '고칠 때마다 폴더 안의 .canvas 파일에 바로 저장돼요. Obsidian 보관함 폴더를 열어도 됩니다.'}
        </p>
      </aside>
    </div>
  );
}
