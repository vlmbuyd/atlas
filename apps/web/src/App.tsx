import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyCanvas, parseCanvas, serializeCanvas, type Camera, type CanvasData } from '@atlas/core';
import { Btn, Editor, Icon, type Command, type EditorHandle } from '@atlas/editor';
import type { Assets } from '@atlas/renderer';
import { BrowserWorkspace, DesktopWorkspace, FolderWorkspace, baseOf, canOpenFolder, cleanName, folderOf, freeId, isDesktop, joinId, type Listing, type Workspace } from './workspace';
import { SAMPLE } from './sample';
import { Sidebar } from './Sidebar';
import { PublishDialog, savedKey } from './PublishDialog';
import { ShareDialog } from './ShareDialog';
import { saveFile } from './files';
import { SettingsDialog, usePrefs } from './Settings';
import { UpdateBanner } from './UpdateBanner';
import type { Update } from './desktop';

const ChatPanel = lazy(() => import('./ai/ChatPanel'));
const ExportDialog = lazy(() => import('./ExportDialog').then((m) => ({ default: m.ExportDialog })));

// 데스크톱 기능은 앱 안에서만 불러옵니다.
const desktop = () => import('./desktop');

type Open = { id: string; doc: CanvasData; version: number; /** AI 대화를 이어 갈 이름. 이름을 바꿔도 그대로입니다. */ chat: string };
type SaveState = 'saved' | 'saving' | 'error';
type Remembered = Awaited<ReturnType<typeof FolderWorkspace.remembered>>;

export const LAST_KEY = 'atlas:last';
const camKey = (ws: Workspace, id: string) => `atlas:cam:${ws.kind}:${ws.label}:${id}`;

function readCam(ws: Workspace, id: string): Camera | undefined {
  try {
    const c = JSON.parse(localStorage.getItem(camKey(ws, id)) ?? 'null');
    return c && Number.isFinite(c.k) ? c : undefined;
  } catch {
    return undefined;
  }
}

/** 이름이나 폴더가 바뀐 지도의 보던 자리와 블로그 설정을 새 이름으로 옮깁니다. */
function carryKeys(ws: Workspace, from: string, to: string) {
  for (const key of [(id: string) => camKey(ws, id), savedKey]) {
    const v = localStorage.getItem(key(from));
    if (v === null) continue;
    localStorage.setItem(key(to), v);
    localStorage.removeItem(key(from));
  }
}
const message = (e: unknown) => (e instanceof Error ? e.message : '');
const EMPTY: Listing = { maps: [], folders: [] };

export function App() {
  const [prefs, setPrefs] = usePrefs();
  const [ws, setWs] = useState<Workspace>();
  const [remembered, setRemembered] = useState<Remembered>();
  const [listing, setListing] = useState<Listing>(EMPTY);
  const [naming, setNaming] = useState<string>();
  const [open, setOpen] = useState<Open>();
  const [save, setSave] = useState<SaveState>('saved');
  const [drawer, setDrawer] = useState(false);
  const [dialog, setDialog] = useState<'publish' | 'settings' | 'share' | 'export'>();
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState<string>();
  const closeDialog = useCallback(() => setDialog(undefined), []);
  const [recent, setRecent] = useState<string[]>([]);
  const [update, setUpdate] = useState<Update>();
  const latest = useRef<{ ws: Workspace; id: string; doc: CanvasData } | undefined>(undefined);
  const timer = useRef(0);
  /** 마지막으로 파일에 쓰거나 읽은 내용. 다른 프로그램이 파일을 고쳤는지 알아볼 때 씁니다. */
  const written = useRef<{ ws: Workspace; id: string; text: string } | undefined>(undefined);
  const editor = useRef<EditorHandle | null>(null);
  /** 화면이 넓으면 목록을 왼쪽에 붙여 두고, 좁으면 눌렀을 때만 띄웁니다. */
  const wide = useMediaQuery('(min-width: 900px)');
  const docked = wide && prefs.side;
  /** 폴더를 바꾼 뒤 바로 열 지도 */
  const pendingOpen = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(undefined), 6000);
    return () => clearTimeout(t);
  }, [error]);

  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', theme === 'dark' ? '#161615' : '#f6f6f3'));
  }, [theme]);

  // 저장

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const job = latest.current;
    if (!job) return;
    latest.current = undefined;
    setSave('saving');
    try {
      const text = serializeCanvas(job.doc);
      await job.ws.write(job.id, text);
      written.current = { ws: job.ws, id: job.id, text };
      setSave(latest.current ? 'saving' : 'saved');
    } catch (e) {
      console.error(e);
      setSave('error');
      setError('저장하지 못했어요. ' + (e instanceof Error ? e.message : ''));
    }
  }, []);
  const onChange = useCallback(
    (doc: CanvasData) => {
      if (!ws || !open) return;
      latest.current = { ws, id: open.id, doc };
      setOpen((o) => (o ? { ...o, doc } : o));
      setSave('saving');
      clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 500);
    },
    [ws, open?.id, flush], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    const away = () => void flush();
    const hidden = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', away);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', away);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [flush]);

  // 작업 공간 고르기

  useEffect(() => {
    (async () => {
      if (isDesktop()) {
        // 데스크톱은 처음 켜면 문서/atlas 폴더를 씁니다.
        const d = DesktopWorkspace.remembered() ?? DesktopWorkspace.at(await (await desktop()).defaultFolder());
        setRecent((await desktop()).recentFiles());
        return setWs(d);
      } else {
        // 링크로 받은 지도를 가져온 직후에는 그 지도가 있는 브라우저 저장소를 엽니다.
        const here = sessionStorage.getItem('atlas:open-browser');
        sessionStorage.removeItem('atlas:open-browser');
        const r = await FolderWorkspace.remembered();
        if (here && r) return (setRemembered(r), setWs(new BrowserWorkspace()));
        if (r?.ready) return setWs(new FolderWorkspace(r.dir));
        if (r) setRemembered(r);
      }
      setWs(new BrowserWorkspace());
    })();
  }, []);

  const refresh = useCallback(async (w = ws) => {
    if (!w) return EMPTY;
    const list = await w.list();
    list.maps.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
    setListing(list);
    return list;
  }, [ws]);

  const openMap = useCallback(
    async (id: string, w = ws) => {
      if (!w) return;
      await flush();
      try {
        const text = await w.read(id);
        const { canvas, warnings } = parseCanvas(text);
        written.current = { ws: w, id, text };
        setOpen((o) => ({ id, doc: canvas, version: (o?.version ?? 0) + 1, chat: `${w.kind}:${w.label}:${id}` }));
        localStorage.setItem(LAST_KEY, `${w.kind}:${id}`);
        if (w instanceof DesktopWorkspace) setRecent((await desktop()).pushRecent(w.filePath(id)));
        setSave('saved');
        setRenaming(false);
        if (warnings.length) setError(`파일을 열면서 고친 곳이 있어요. ${warnings[0]}`);
      } catch (e) {
        setError('지도를 열지 못했어요. ' + (e instanceof Error ? e.message : ''));
      }
    },
    [ws, flush],
  );

  const createMap = useCallback(
    async (name = '새 지도', doc: CanvasData = emptyCanvas(), w = ws, folder = '') => {
      if (!w) return;
      const id = freeId(joinId(folder, cleanName(name)), new Set((await w.list()).maps.map((m) => m.id)));
      await w.write(id, serializeCanvas(doc));
      await refresh(w);
      await openMap(id, w);
      return id;
    },
    [ws, refresh, openMap],
  );

  // 작업 공간이 바뀌면 지도 목록을 읽고 마지막 지도를 엽니다.
  useEffect(() => {
    if (!ws) return;
    let alive = true;
    (async () => {
      const list = (await refresh(ws)).maps;
      if (!alive) return;
      const last = localStorage.getItem(LAST_KEY);
      const want = pendingOpen.current;
      pendingOpen.current = undefined;
      const pick = list.find((m) => m.id === want) ?? list.find((m) => `${ws.kind}:${m.id}` === last) ?? list[0];
      if (pick) await openMap(pick.id, ws);
      else if (ws.kind === 'browser') await createMap('시작하기', SAMPLE, ws);
      else setOpen(undefined);
    })().catch((e) => setError('지도 목록을 읽지 못했어요. ' + (e instanceof Error ? e.message : '')));
    return () => {
      alive = false;
    };
  }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchTo = async (next: Workspace) => {
    await flush();
    setOpen(undefined);
    setWs(next);
    setDrawer(false);
  };
  const chooseFolder = async () => {
    try {
      if (isDesktop()) {
        const d = await DesktopWorkspace.pick();
        if (d) await switchTo(d);
      } else if (remembered) {
        const f = await FolderWorkspace.reopen(remembered.dir);
        setRemembered(undefined);
        await switchTo(f);
      } else await switchTo(await FolderWorkspace.pick());
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setError('폴더를 열지 못했어요. ' + (e instanceof Error ? e.message : ''));
    }
  };
  const pickNewFolder = async () => {
    setRemembered(undefined);
    try {
      if (isDesktop()) {
        const d = await DesktopWorkspace.pick();
        if (d) await switchTo(d);
      } else await switchTo(await FolderWorkspace.pick());
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('폴더를 열지 못했어요.');
    }
  };
  const useBrowser = async () => {
    if (ws?.kind === 'folder') await FolderWorkspace.forget();
    if (ws?.kind === 'desktop') DesktopWorkspace.forget();
    await switchTo(new BrowserWorkspace());
  };

  // 데스크톱: 파일 열기, 다른 이름으로 저장, Finder에서 보기

  /** 어디에 있든 .canvas 파일 하나를 엽니다. 그 파일이 있는 폴더가 지도 목록이 됩니다. */
  const openPath = useCallback(
    async (path: string) => {
      const d = await desktop();
      const { dir, id } = d.splitPath(path);
      const inside = ws instanceof DesktopWorkspace ? ws.idOf(path) : undefined;
      if (inside) {
        await refresh();
        await openMap(inside);
      } else {
        pendingOpen.current = id;
        await switchTo(DesktopWorkspace.at(dir));
      }
      setDrawer(false);
    },
    [ws, refresh, openMap], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const openFile = async () => {
    const path = await (await desktop()).pickFile();
    if (path) await openPath(path).catch((e) => setError('파일을 열지 못했어요. ' + (e instanceof Error ? e.message : '')));
  };
  const saveAs = async () => {
    if (!(ws instanceof DesktopWorkspace) || !open) return;
    await flush();
    const d = await desktop();
    const path = await d.pickSavePath(d.splitPath(ws.filePath(open.id)).dir, baseOf(open.id));
    if (!path) return;
    try {
      const fs = await import('@tauri-apps/plugin-fs');
      await fs.writeTextFile(path, serializeCanvas(open.doc));
      await openPath(path);
    } catch (e) {
      setError('저장하지 못했어요. ' + (e instanceof Error ? e.message : ''));
    }
  };
  const revealOpen = async () => {
    if (ws instanceof DesktopWorkspace) await (await desktop()).reveal(open ? ws.filePath(open.id) : ws.root);
  };
  const checkForUpdate = useCallback(async (quiet: boolean) => {
    try {
      const found = await (await desktop()).checkUpdate();
      if (found) setUpdate(found);
      else if (!quiet) setError('지금 쓰는 atlas가 최신 버전이에요.');
    } catch (e) {
      if (!quiet) setError('업데이트를 확인하지 못했어요. ' + (e instanceof Error ? e.message : ''));
    }
  }, []);

  // 메뉴와 단축키, Finder에서 연 파일을 받습니다. 최신 상태를 보려고 ref 로 넘깁니다.
  const toggles = useRef({ newMap: async () => {}, toggleChat: (): unknown => undefined, toggleSide: () => {} });
  const actions$ = useRef({ openFile, saveAs, revealOpen, flush, openPath, chooseFolder: pickNewFolder, checkForUpdate });
  actions$.current = { openFile, saveAs, revealOpen, flush, openPath, chooseFolder: pickNewFolder, checkForUpdate };
  useEffect(() => {
    if (!isDesktop()) return;
    const offs: (() => void)[] = [];
    let alive = true;
    (async () => {
      const d = await desktop();
      const run = (id: string) => {
        const a = actions$.current;
        if (id === 'new') toggles.current.newMap();
        if (id === 'open') a.openFile();
        if (id === 'open-folder') a.chooseFolder();
        if (id === 'save') a.flush();
        if (id === 'save-as') a.saveAs();
        if (id === 'reveal') a.revealOpen();
        if (id === 'publish' || id === 'share' || id === 'export') setDialog(id);
        if (id === 'ai') toggles.current.toggleChat();
        if (id === 'side') toggles.current.toggleSide();
        if (id === 'settings') setDialog('settings');
        if (id === 'update') a.checkForUpdate(false);
      };
      const offMenu = await d.onMenu(run);
      const offFiles = await d.onOpenFiles((paths) => actions$.current.openPath(paths[paths.length - 1]));
      if (!alive) return (offMenu(), offFiles());
      offs.push(offMenu, offFiles);
    })().catch((e) => console.error(e));
    // 새 창으로 여는 링크는 기본 브라우저로 엽니다.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null;
      if (!a || !/^https?:/.test(a.href)) return;
      e.preventDefault();
      desktop().then((d) => d.openUrl(a.href));
    };
    document.addEventListener('click', onClick);
    // 켜고 조금 뒤에 조용히 새 버전을 찾아봅니다.
    const t = setTimeout(() => actions$.current.checkForUpdate(true), 4000);
    return () => {
      alive = false;
      offs.forEach((f) => f());
      document.removeEventListener('click', onClick);
      clearTimeout(t);
    };
  }, []);

  // 다른 프로그램(Claude, Obsidian, 편집기)이 파일을 고쳤으면 창으로 돌아올 때 다시 읽습니다.
  useEffect(() => {
    if (!ws || ws.kind === 'browser') return;
    const check = async () => {
      const w = written.current;
      if (!w || w.ws !== ws || latest.current || document.visibilityState === 'hidden') return;
      try {
        const text = await ws.read(w.id);
        if (text === w.text || written.current !== w || latest.current) return;
        const { canvas } = parseCanvas(text);
        written.current = { ws, id: w.id, text };
        setOpen((o) => (o && o.id === w.id ? { ...o, doc: canvas, version: o.version + 1 } : o));
        setError('다른 곳에서 고친 내용을 불러왔어요.');
      } catch {
        // 지워졌거나 이름이 바뀌었으면 목록만 새로 읽습니다.
      }
      refresh();
    };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ws, refresh]);

  const assets = useMemo<Assets>(() => (ws ? { url: (p) => ws.assetUrl(p), text: (p) => ws.assetText(p) } : {}), [ws]);

  /** 열린 지도의 경로가 바뀌었을 때, 편집기와 실행 취소 기록은 그대로 두고 저장할 자리만 옮깁니다. */
  const follow = (from: string, to: string) => {
    if (!ws || from === to) return;
    carryKeys(ws, from, to);
    if (written.current?.id === from) written.current = { ...written.current, id: to };
    if (latest.current?.id === from) latest.current = { ...latest.current, id: to };
    if (open?.id !== from) return;
    localStorage.setItem(LAST_KEY, `${ws.kind}:${to}`);
    setOpen((o) => (o ? { ...o, id: to } : o));
  };
  const attempt = async (what: string, job: () => Promise<void>) => {
    try {
      await flush();
      await job();
    } catch (e) {
      setError(`${what} ${message(e)}`);
    }
    await refresh().catch(() => undefined);
  };
  const moveMap = (id: string, to: string) => attempt('지도를 옮기지 못했어요.', async () => follow(id, await ws!.move(id, to)));
  const moveFolder = (from: string, to: string) =>
    attempt('폴더를 옮기지 못했어요.', async () => {
      if (from === to) return;
      const inside = listing.maps.filter((m) => m.id.startsWith(from + '/'));
      if (listing.folders.includes(to)) throw new Error('같은 이름의 폴더가 있어요.');
      await ws!.moveFolder(from, to);
      for (const m of inside) follow(m.id, to + m.id.slice(from.length));
    });
  const relocate = (kind: 'map' | 'folder', id: string, to: string) => (kind === 'map' ? moveMap(id, to) : moveFolder(id, to));
  const renameEntry = (kind: 'map' | 'folder', id: string, name: string) => relocate(kind, id, joinId(folderOf(id), cleanName(name, baseOf(id))));
  const rename = (name: string) => {
    setRenaming(false);
    if (open && name.trim() && cleanName(name) !== baseOf(open.id)) void renameEntry('map', open.id, name);
  };
  const newMap = async (folder = folderOf(open?.id ?? '')) => {
    try {
      await createMap(undefined, undefined, undefined, folder);
      setDrawer(false);
      setRenaming(true);
    } catch (e) {
      setError('지도를 만들지 못했어요. ' + message(e));
    }
  };
  const newFolder = (parent: string) =>
    attempt('폴더를 만들지 못했어요.', async () => {
      const path = freeId(joinId(parent, '새 폴더'), new Set((await ws!.list()).folders));
      await ws!.makeFolder(path);
      await refresh();
      setNaming(path);
    });
  const remove = async (kind: 'map' | 'folder', id: string) => {
    if (!ws) return;
    const gone = (x: string) => (kind === 'map' ? x === id : x.startsWith(id + '/'));
    const closing = !!open && gone(open.id);
    if (closing) {
      // 지운 지도가 늦은 저장으로 되살아나지 않게 합니다.
      clearTimeout(timer.current);
      latest.current = undefined;
      written.current = undefined;
    }
    try {
      if (kind === 'map') await ws.remove(id);
      else if (!(await ws.removeFolder(id))) setError('지도가 아닌 파일이 들어 있어서 폴더는 남겨 두었어요.');
    } catch (e) {
      setError('지우지 못했어요. ' + message(e));
    }
    const { maps } = await refresh();
    if (!closing) return;
    if (maps[0]) await openMap(maps[0].id);
    else setOpen(undefined);
  };
  const copyMap = (id: string) =>
    attempt('복제하지 못했어요.', async () => {
      const next = freeId(`${id} 사본`, new Set((await ws!.list()).maps.map((m) => m.id)));
      await ws!.write(next, await ws!.read(id));
      await refresh();
      await openMap(next);
    });
  const importFiles = async (files: File[]) => {
    if (!ws) return;
    let last: string | undefined;
    for (const f of files) {
      try {
        const { canvas } = parseCanvas(await f.text());
        last = await createMap(f.name, canvas, ws, folderOf(open?.id ?? ''));
      } catch (e) {
        setError(`${f.name}을 읽지 못했어요. ` + (e instanceof Error ? e.message : ''));
      }
    }
    if (last) setDrawer(false);
  };

  const toggleSide = () => (wide ? setPrefs({ side: !prefs.side }) : setDrawer((d) => !d));
  const toggleChat = () => open && setPrefs({ chat: !prefs.chat });
  toggles.current = { newMap, toggleChat, toggleSide };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing) return;
      const run = e.code === 'KeyJ' ? toggles.current.toggleChat : e.code === 'Backslash' ? toggles.current.toggleSide : e.code === 'KeyE' && e.shiftKey ? () => setDialog('export') : undefined;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const saveAsset = useCallback((file: File) => ws!.saveAsset(file), [ws]);
  const name = open ? baseOf(open.id) : '';
  const commands: Command[] = [
    { id: 'app-ai', name: 'AI와 함께 만들기', hint: '⌘J', run: () => setPrefs({ chat: true }) },
    { id: 'app-export', name: '이미지나 파일로 내보내기', hint: '⇧⌘E', run: () => setDialog('export') },
    { id: 'app-share', name: '링크로 공유', run: () => setDialog('share') },
    { id: 'app-publish', name: '블로그로 보내기', run: () => setDialog('publish') },
  ];

  const header = (
    <div className="app-head">
      {!docked && (
        <Btn label="지도 목록" shortcut="⌘\" onClick={toggleSide}>
          {wide ? <Icon.Panel /> : <Icon.Menu />}
        </Btn>
      )}
      {open &&
        (renaming ? (
          <input
            className="app-title-input"
            autoFocus
            defaultValue={name}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => rename(e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') setRenaming(false);
            }}
          />
        ) : (
          <button type="button" className="app-title" title={`${open.id} (누르면 이름 바꾸기)`} onClick={() => setRenaming(true)}>
            {folderOf(open.id) && <small>{baseOf(folderOf(open.id))} / </small>}
            {name}
          </button>
        ))}
      <span className="app-save" data-state={save} title={save === 'saved' ? `${ws?.label}에 저장됨` : save === 'saving' ? '저장하는 중' : '저장하지 못함'} />
    </div>
  );
  const actions = (
    <>
      <Btn label="AI와 함께 만들기" shortcut="⌘J" active={prefs.chat} onClick={toggleChat}>
        <Icon.Spark />
      </Btn>
      <Btn label="이미지로 내보내기" className="atlas-hide-narrow" shortcut="⇧⌘E" onClick={() => setDialog('export')}>
        <Icon.Camera />
      </Btn>
      <Btn label="공유" onClick={() => setDialog('share')}>
        <Icon.Share />
      </Btn>
      <span className="atlas-sep" />
    </>
  );
  const sidebar = ws && (
    <Sidebar
      ws={ws}
      listing={listing}
      current={open?.id}
      theme={theme}
      docked={docked}
      remembered={remembered?.dir.name}
      canFolder={isDesktop() || canOpenFolder()}
      naming={naming}
      onNamed={() => setNaming(undefined)}
      onClose={() => (docked ? setPrefs({ side: false }) : setDrawer(false))}
      onOpen={async (id) => {
        if (id !== open?.id) await openMap(id);
        setDrawer(false);
      }}
      onNew={newMap}
      onNewFolder={newFolder}
      onRename={renameEntry}
      onMove={(kind, id, folder) => relocate(kind, id, joinId(folder, baseOf(id)))}
      onRemove={remove}
      onCopy={copyMap}
      onExport={(id) => attempt('저장하지 못했어요.', async () => void (await saveFile(`${baseOf(id)}.canvas`, await ws.read(id))))}
      onImport={importFiles}
      onReopen={chooseFolder}
      onPickFolder={pickNewFolder}
      onBrowser={useBrowser}
      onSettings={() => {
        setDrawer(false);
        setDialog('settings');
      }}
      desktop={isDesktop()}
      recent={recent}
      onOpenFile={openFile}
      onOpenRecent={(p) =>
        openPath(p).catch(async () => {
          setRecent((await desktop()).dropRecent(p));
          setError('그 파일을 찾지 못해 최근 목록에서 뺐어요.');
        })
      }
      onReveal={revealOpen}
    />
  );

  return (
    <div className="app atlas-root" data-theme={theme} data-chat={(prefs.chat && !!open) || undefined}>
      {docked && sidebar}
      <main className="app-stage">
        {open && ws ? (
          <Editor
            key={open.version}
            value={open.doc}
            onChange={onChange}
            assets={assets}
            onImage={async (file) => ({ file: await ws.saveAsset(file) })}
            theme={theme}
            className="app-editor"
            initialCamera={readCam(ws, open.id)}
            onCameraChange={(c) => localStorage.setItem(camKey(ws, open.id), JSON.stringify({ x: Math.round(c.x), y: Math.round(c.y), k: +c.k.toFixed(3) }))}
            header={header}
            actions={actions}
            commands={commands}
            handleRef={editor}
            wheelZoom={prefs.wheelZoom}
          />
        ) : (
          <div className="app-blank">
            {!docked && <div className="app-blank-head">{header}</div>}
            {ws && (
              <div className="app-blank-body">
                <strong>{ws.label}에 지도가 없어요</strong>
                <button type="button" className="app-primary" onClick={() => newMap('')}>
                  새 지도 만들기
                </button>
                {isDesktop() && (
                  <button type="button" className="app-secondary" onClick={openFile}>
                    다른 곳의 파일 열기
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </main>
      {prefs.chat && open && ws && (
        <Suspense fallback={<aside className="app-chat" />}>
          <ChatPanel chat={open.chat} title={name} handle={editor} version={open.version} save={saveAsset} onClose={() => setPrefs({ chat: false })} />
        </Suspense>
      )}

      {drawer && !docked && sidebar}
      {dialog === 'publish' && open && <PublishDialog name={open.id} doc={open.doc} theme={theme} onClose={closeDialog} onSettings={() => setDialog('settings')} />}
      {dialog === 'share' && open && <ShareDialog name={name} doc={open.doc} theme={theme} onClose={closeDialog} onImage={() => setDialog('export')} onPublish={() => setDialog('publish')} />}
      {dialog === 'export' && open && (
        <Suspense>
          <ExportDialog name={name} doc={open.doc} selected={editor.current?.store.state.selectedNodes ?? new Set()} assets={assets} theme={theme} onClose={closeDialog} onDone={setError} />
        </Suspense>
      )}
      {dialog === 'settings' && <SettingsDialog prefs={prefs} setPrefs={setPrefs} theme={theme} onClose={closeDialog} onCheckUpdate={isDesktop() ? () => checkForUpdate(false) : undefined} />}
      {update && <UpdateBanner update={update} theme={theme} onLater={() => setUpdate(undefined)} onFlush={flush} />}
      {error && (
        <div className="app-toast atlas-root" data-theme={theme} role="alert" onClick={() => setError(undefined)}>
          {error}
        </div>
      )}
    </div>
  );
}

function useMediaQuery(q: string) {
  const [match, setMatch] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return match;
}
