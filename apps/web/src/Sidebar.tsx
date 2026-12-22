import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Btn, Icon } from '@atlas/editor';
import { baseOf, folderOf, type Listing, type MapEntry, type Workspace } from './workspace';

type Actions = {
  onOpen: (id: string) => void;
  onNew: (folder: string) => void;
  onNewFolder: (parent: string) => void;
  onRename: (kind: 'map' | 'folder', id: string, name: string) => void;
  onMove: (kind: 'map' | 'folder', id: string, folder: string) => void;
  onRemove: (kind: 'map' | 'folder', id: string) => void;
  onCopy: (id: string) => void;
  onExport: (id: string) => void;
};

export type SidebarProps = Actions & {
  ws: Workspace;
  listing: Listing;
  current?: string;
  theme: string;
  /** 넓은 화면에서 왼쪽에 붙어 있는지, 위에 겹쳐 뜨는지 */
  docked: boolean;
  remembered?: string;
  canFolder: boolean;
  onClose: () => void;
  onImport: (files: File[]) => void;
  onReopen: () => void;
  onPickFolder: () => void;
  onBrowser: () => void;
  onSettings: () => void;
  /** 데스크톱 앱일 때: 다른 곳의 파일 열기, 최근 파일, Finder에서 보기 */
  desktop?: boolean;
  recent?: string[];
  onOpenFile?: () => void;
  onOpenRecent?: (path: string) => void;
  onReveal?: () => void;
  /** 방금 만든 폴더. 바로 이름을 고칠 수 있게 합니다. */
  naming?: string;
  onNamed: () => void;
};

const OPEN_KEY = 'atlas:open-folders';
type Folder = { path: string; name: string; folders: Folder[]; maps: MapEntry[] };
type Picked = { kind: 'map' | 'folder'; id: string };

function toTree({ maps, folders }: Listing): Folder {
  const root: Folder = { path: '', name: '', folders: [], maps: [] };
  const byPath = new Map([['', root]]);
  const ensure = (path: string): Folder => {
    const have = byPath.get(path);
    if (have) return have;
    const f: Folder = { path, name: baseOf(path), folders: [], maps: [] };
    byPath.set(path, f);
    ensure(folderOf(path)).folders.push(f);
    return f;
  };
  folders.forEach(ensure);
  maps.forEach((m) => ensure(folderOf(m.id)).maps.push(m));
  const order = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'ko', { numeric: true });
  for (const f of byPath.values()) {
    f.folders.sort(order);
    f.maps.sort(order);
  }
  return root;
}

export function Sidebar(props: SidebarProps) {
  const { ws, listing, current, docked } = props;
  const file = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]'));
    } catch {
      return new Set();
    }
  });
  const [menu, setMenu] = useState<Picked & { x: number; y: number }>();
  const [rename, setRename] = useState<Picked>();
  const [confirm, setConfirm] = useState<Picked>();
  const [drop, setDrop] = useState<string>();
  const dragging = useRef<Picked | undefined>(undefined);
  const root = useRef<HTMLElement>(null);
  const tree = useMemo(() => toTree(listing), [listing]);
  const words = q.trim().toLowerCase();
  const found = words ? listing.maps.filter((m) => m.id.toLowerCase().includes(words)).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)) : undefined;

  const expand = (paths: string[], on = true) =>
    setOpen((s) => {
      const next = new Set(s);
      paths.forEach((p) => (on ? next.add(p) : next.delete(p)));
      localStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
      return next;
    });
  // 열려 있는 지도가 든 폴더는 펼쳐 둡니다.
  useEffect(() => {
    const up: string[] = [];
    for (let f = folderOf(current ?? ''); f; f = folderOf(f)) up.push(f);
    if (up.length) expand(up);
  }, [current]);
  useEffect(() => {
    if (props.naming === undefined) return;
    setQ('');
    const up: string[] = [];
    for (let f = folderOf(props.naming); f; f = folderOf(f)) up.push(f);
    expand(up);
    setRename({ kind: 'folder', id: props.naming });
    props.onNamed();
  }, [props.naming]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!menu) return;
    const away = (e: Event) => !(e.target as HTMLElement).closest?.('.app-tree-menu') && setMenu(undefined);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [menu]);

  const canDrop = (folder: string) => {
    const d = dragging.current;
    if (!d || folderOf(d.id) === folder) return false;
    return d.kind === 'map' || (folder !== d.id && !folder.startsWith(d.id + '/'));
  };
  const dropOn = (folder: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop(folder)) return;
      e.preventDefault();
      e.stopPropagation();
      setDrop(folder);
    },
    onDrop: (e: React.DragEvent) => {
      const d = dragging.current;
      setDrop(undefined);
      if (!d || !canDrop(folder)) return;
      e.preventDefault();
      e.stopPropagation();
      dragging.current = undefined;
      props.onMove(d.kind, d.id, folder);
      if (folder) expand([folder]);
    },
  });

  const openMenu = (e: React.MouseEvent, p: Picked) => {
    e.preventDefault();
    e.stopPropagation();
    const box = root.current!.getBoundingClientRect();
    setMenu({ ...p, x: Math.min(e.clientX - box.left, box.width - 190), y: Math.min(e.clientY - box.top, box.height - 210) });
  };

  const row = (p: Picked, name: string, depth: number, extra?: { open?: boolean; sub?: string }) => {
    const key = `${p.kind}:${p.id}`;
    const style = { '--depth': depth } as CSSProperties;
    if (confirm?.id === p.id && confirm.kind === p.kind) {
      const inside = p.kind === 'folder' ? listing.maps.filter((m) => m.id.startsWith(p.id + '/')).length : 0;
      return (
        <li key={key} className="app-confirm" style={style}>
          <span>{p.kind === 'folder' ? `${name} 폴더${inside ? `와 안의 지도 ${inside}장` : ''}을 지울까요?` : `${name}을 지울까요?`}</span>
          <button type="button" className="app-danger" onClick={() => (props.onRemove(p.kind, p.id), setConfirm(undefined))}>
            지우기
          </button>
          <button type="button" autoFocus onClick={() => setConfirm(undefined)}>
            그대로 두기
          </button>
        </li>
      );
    }
    if (rename?.id === p.id && rename.kind === p.kind) {
      const done = (v: string) => {
        setRename(undefined);
        if (v.trim() && v.trim() !== name) props.onRename(p.kind, p.id, v);
      };
      return (
        <li key={key} className="app-row-edit" style={style}>
          {p.kind === 'folder' ? <Icon.Folder /> : <Icon.Page />}
          <input
            autoFocus
            defaultValue={name}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => done(e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') setRename(undefined);
            }}
          />
        </li>
      );
    }
    const isFolder = p.kind === 'folder';
    return (
      <li
        key={key}
        className="app-item"
        style={style}
        data-current={(!isFolder && p.id === current) || undefined}
        data-drop={(isFolder && drop === p.id) || undefined}
        draggable
        onDragStart={(e) => {
          dragging.current = p;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/x-atlas', p.id);
        }}
        onDragEnd={() => {
          dragging.current = undefined;
          setDrop(undefined);
        }}
        onContextMenu={(e) => openMenu(e, p)}
        {...dropOn(isFolder ? p.id : folderOf(p.id))}
      >
        <button type="button" className="app-item-main" aria-expanded={isFolder ? extra?.open : undefined} onClick={() => (isFolder ? expand([p.id], !extra?.open) : props.onOpen(p.id))} onDoubleClick={() => setRename(p)}>
          {isFolder ? <Icon.Right className="app-chevron" /> : null}
          {isFolder ? <Icon.Folder /> : <Icon.Page />}
          <span>{name}</span>
          {extra?.sub && <small>{extra.sub}</small>}
        </button>
        <button type="button" className="app-item-more" aria-label={`${name} 메뉴`} onClick={(e) => openMenu(e, p)}>
          <Icon.More />
        </button>
      </li>
    );
  };
  const branch = (f: Folder, depth: number): React.ReactNode[] => [
    ...f.folders.flatMap((x) => {
      const on = open.has(x.path);
      return [row({ kind: 'folder', id: x.path }, x.name, depth, { open: on }), ...(on ? branch(x, depth + 1) : [])];
    }),
    ...f.maps.map((m) => row({ kind: 'map', id: m.id }, m.name, depth)),
  ];

  const pick = (run: () => void) => () => {
    setMenu(undefined);
    run();
  };
  const body = (
    <aside ref={root} className="app-side" data-docked={docked || undefined} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => !docked && e.key === 'Escape' && props.onClose()}>
      <div className="app-side-head">
        <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width={24} height={24} />
        <strong title={ws.label}>{ws.label}</strong>
        <Btn label={docked ? '목록 접기' : '닫기'} onClick={props.onClose}>
          {docked ? <Icon.Panel /> : <Icon.Close />}
        </Btn>
      </div>
      <div className="app-side-tools">
        <button type="button" className="app-primary" onClick={() => props.onNew(folderOf(current ?? ''))}>
          <Icon.Plus /> 새 지도
        </button>
        <Btn label="새 폴더" onClick={() => props.onNewFolder('')}>
          <Icon.FolderPlus />
        </Btn>
        <Btn label=".canvas 파일 가져오기" onClick={() => file.current?.click()}>
          <Icon.Upload />
        </Btn>
        <input ref={file} type="file" accept=".canvas,application/json" multiple hidden onChange={(e) => (props.onImport([...(e.target.files ?? [])]), (e.target.value = ''))} />
      </div>
      {listing.maps.length > 6 && <input className="app-input app-search" placeholder="지도 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}

      <ul className="app-tree" data-drop={drop === '' || undefined} {...dropOn('')}>
        {found ? found.map((m) => row({ kind: 'map', id: m.id }, m.name, 0, { sub: folderOf(m.id) })) : branch(tree, 0)}
        {(found ? !found.length : !listing.maps.length && !listing.folders.length) && <li className="app-maps-empty">{found ? '맞는 지도가 없어요.' : '아직 지도가 없어요.'}</li>}
      </ul>

      {menu && (
        <div className="app-tree-menu atlas-menu" style={{ left: menu.x, top: menu.y }}>
          {menu.kind === 'folder' ? (
            <>
              <button type="button" onClick={pick(() => (expand([menu.id]), props.onNew(menu.id)))}>
                안에 새 지도
              </button>
              <button type="button" onClick={pick(() => (expand([menu.id]), props.onNewFolder(menu.id)))}>
                안에 새 폴더
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={pick(() => props.onCopy(menu.id))}>
                복제
              </button>
              <button type="button" onClick={pick(() => props.onExport(menu.id))}>
                .canvas 파일로 저장
              </button>
            </>
          )}
          <button type="button" onClick={pick(() => setRename({ kind: menu.kind, id: menu.id }))}>
            이름 바꾸기
          </button>
          {folderOf(menu.id) && (
            <button type="button" onClick={pick(() => props.onMove(menu.kind, menu.id, folderOf(folderOf(menu.id))))}>
              한 칸 밖으로 빼기
            </button>
          )}
          <button type="button" data-danger onClick={pick(() => setConfirm({ kind: menu.kind, id: menu.id }))}>
            지우기
          </button>
        </div>
      )}

      {props.desktop && !!props.recent?.length && (
        <details className="app-recent">
          <summary>최근에 연 파일</summary>
          <ul>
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
        </details>
      )}

      <div className="app-side-foot">
        {ws.kind === 'browser' && <p>이 브라우저 안에만 저장돼요.{props.canFolder ? ' 내 컴퓨터 폴더를 열면 파일로 남습니다.' : ' 옮길 때는 파일로 저장해 주세요.'}</p>}
        <div className="app-side-actions">
          {props.canFolder && props.remembered && ws.kind === 'browser' && (
            <button type="button" onClick={props.onReopen}>
              {props.remembered} 다시 열기
            </button>
          )}
          {props.canFolder && (
            <button type="button" onClick={props.onPickFolder}>
              {ws.kind === 'browser' ? '내 컴퓨터 폴더 열기' : '다른 폴더 열기'}
            </button>
          )}
          {props.desktop && (
            <>
              <button type="button" onClick={props.onOpenFile}>
                파일 열기
              </button>
              <button type="button" onClick={props.onReveal}>
                {navigator.userAgent.includes('Mac') ? 'Finder에서 보기' : '폴더 보기'}
              </button>
            </>
          )}
          {ws.kind === 'folder' && (
            <button type="button" onClick={props.onBrowser}>
              이 브라우저 저장소로
            </button>
          )}
          <button type="button" onClick={props.onSettings}>
            설정
          </button>
        </div>
      </div>
    </aside>
  );
  if (docked) return body;
  return (
    <div className="app-drawer-back atlas-root" data-theme={props.theme} onPointerDown={props.onClose}>
      {body}
    </div>
  );
}
