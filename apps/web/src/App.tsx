import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyCanvas, parseCanvas, serializeCanvas, type Camera, type CanvasData } from '@atlas/core';
import { Btn, Editor, Icon, download } from '@atlas/editor';
import type { Assets } from '@atlas/renderer';
import { BrowserWorkspace, DesktopWorkspace, FolderWorkspace, canOpenFolder, cleanName, isDesktop, type MapEntry, type Workspace } from './workspace';
import { SAMPLE } from './sample';
import { Sidebar } from './Sidebar';
import { PublishDialog } from './PublishDialog';
import { SettingsDialog, usePrefs } from './Settings';
import { UpdateBanner } from './UpdateBanner';
import type { Update } from './desktop';

// 데스크톱 기능은 앱 안에서만 불러옵니다.
const desktop = () => import('./desktop');

type Open = { id: string; doc: CanvasData; version: number; warnings: string[] };
type SaveState = 'saved' | 'saving' | 'error';
type Remembered = Awaited<ReturnType<typeof FolderWorkspace.remembered>>;

const LAST_KEY = 'atlas:last';
const camKey = (ws: Workspace, id: string) => `atlas:cam:${ws.kind}:${ws.label}:${id}`;

function readCam(ws: Workspace, id: string): Camera | undefined {
  try {
    const c = JSON.parse(localStorage.getItem(camKey(ws, id)) ?? 'null');
    return c && Number.isFinite(c.k) ? c : undefined;
  } catch {
    return undefined;
  }
}

export function App() {
  const [prefs, setPrefs] = usePrefs();
  const [ws, setWs] = useState<Workspace>();
  const [remembered, setRemembered] = useState<Remembered>();
  const [maps, setMaps] = useState<MapEntry[]>([]);
  const [open, setOpen] = useState<Open>();
  const [save, setSave] = useState<SaveState>('saved');
  const [drawer, setDrawer] = useState(false);
  const [dialog, setDialog] = useState<'publish' | 'settings'>();
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState<string>();
  const [recent, setRecent] = useState<string[]>([]);
  const [update, setUpdate] = useState<Update>();
  const latest = useRef<{ ws: Workspace; id: string; doc: CanvasData } | undefined>(undefined);
  const timer = useRef(0);
  /** 마지막으로 파일에 쓰거나 읽은 내용. 다른 프로그램이 파일을 고쳤는지 알아볼 때 씁니다. */
  const written = useRef<{ ws: Workspace; id: string; text: string } | undefined>(undefined);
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
        const r = await FolderWorkspace.remembered();
        if (r?.ready) return setWs(new FolderWorkspace(r.dir));
        if (r) setRemembered(r);
      }
      setWs(new BrowserWorkspace());
    })();
  }, []);

  const refresh = useCallback(async (w = ws) => {
    if (!w) return [];
    const list = (await w.list()).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
    setMaps(list);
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
        setOpen((o) => ({ id, doc: canvas, version: (o?.version ?? 0) + 1, warnings }));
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
    async (name = '새 지도', doc: CanvasData = emptyCanvas(), w = ws) => {
      if (!w) return;
      const ids = new Set((await w.list()).map((m) => m.id));
      let id = cleanName(name),
        i = 2;
      const base = id;
      while (ids.has(id)) id = `${base} ${i++}`;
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
      const list = await refresh(ws);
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
      if (ws instanceof DesktopWorkspace && ws.root === dir) {
        await refresh();
        await openMap(id);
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
    const path = await d.pickSavePath(ws.root, open.id);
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
  const actions$ = useRef({ createMap, openFile, saveAs, revealOpen, flush, openPath, chooseFolder: pickNewFolder, checkForUpdate });
  actions$.current = { createMap, openFile, saveAs, revealOpen, flush, openPath, chooseFolder: pickNewFolder, checkForUpdate };
  useEffect(() => {
    if (!isDesktop()) return;
    const offs: (() => void)[] = [];
    let alive = true;
    (async () => {
      const d = await desktop();
      const run = (id: string) => {
        const a = actions$.current;
        if (id === 'new') a.createMap().then(() => setRenaming(true));
        if (id === 'open') a.openFile();
        if (id === 'open-folder') a.chooseFolder();
        if (id === 'save') a.flush();
        if (id === 'save-as') a.saveAs();
        if (id === 'reveal') a.revealOpen();
        if (id === 'publish') setDialog('publish');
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
        const { canvas, warnings } = parseCanvas(text);
        written.current = { ws, id: w.id, text };
        setOpen((o) => (o && o.id === w.id ? { id: w.id, doc: canvas, version: o.version + 1, warnings } : o));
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

  const rename = async (name: string) => {
    setRenaming(false);
    if (!ws || !open || !name.trim() || cleanName(name) === open.id) return;
    await flush();
    const id = await ws.rename(open.id, name);
    localStorage.setItem(LAST_KEY, `${ws.kind}:${id}`);
    setOpen({ ...open, id });
    await refresh();
  };
  const remove = async (id: string) => {
    if (!ws) return;
    if (open?.id === id) {
      clearTimeout(timer.current);
      latest.current = undefined;
    }
    await ws.remove(id);
    const list = await refresh();
    if (open?.id === id) {
      if (list[0]) await openMap(list[0].id);
      else setOpen(undefined);
    }
  };
  const importFiles = async (files: File[]) => {
    if (!ws) return;
    let last: string | undefined;
    for (const f of files) {
      try {
        const { canvas } = parseCanvas(await f.text());
        last = await createMap(f.name, canvas);
      } catch (e) {
        setError(`${f.name}을 읽지 못했어요. ` + (e instanceof Error ? e.message : ''));
      }
    }
    if (last) setDrawer(false);
  };

  const header = (
    <div className="app-head">
      <Btn label="지도 목록" onClick={() => setDrawer(true)}>
        <Icon.Menu />
      </Btn>
      {open &&
        (renaming ? (
          <input
            className="app-title-input"
            autoFocus
            defaultValue={open.id}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => rename(e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') setRenaming(false);
            }}
          />
        ) : (
          <button type="button" className="app-title" title="이름 바꾸기" onClick={() => setRenaming(true)}>
            {open.id}
          </button>
        ))}
      <span className="app-save" data-state={save} title={save === 'saved' ? `${ws?.label}에 저장됨` : save === 'saving' ? '저장하는 중' : '저장하지 못함'} />
    </div>
  );
  const actions = (
    <>
      <Btn label="블로그로 보내기" onClick={() => setDialog('publish')} className="app-publish">
        <Icon.Send />
      </Btn>
      <Btn label="설정" onClick={() => setDialog('settings')}>
        <Icon.Gear />
      </Btn>
      <span className="atlas-sep" />
    </>
  );

  return (
    <div className="app" data-theme={theme}>
      {open && ws ? (
        <Editor
          key={`${ws.kind}:${ws.label}:${open.id}:${open.version}`}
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
          wheelZoom={prefs.wheelZoom}
        />
      ) : (
        <div className="app-blank atlas-root" data-theme={theme}>
          <div className="app-head app-head--blank">
            <Btn label="지도 목록" onClick={() => setDrawer(true)}>
              <Icon.Menu />
            </Btn>
          </div>
          {ws && (
            <div className="app-blank-body">
              <strong>{ws.label}에 지도가 없어요</strong>
              <button type="button" className="app-primary" onClick={() => createMap()}>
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

      {drawer && ws && (
        <Sidebar
          ws={ws}
          maps={maps}
          current={open?.id}
          theme={theme}
          remembered={remembered?.dir.name}
          canFolder={isDesktop() || canOpenFolder()}
          onClose={() => setDrawer(false)}
          onOpen={async (id) => {
            await openMap(id);
            setDrawer(false);
          }}
          onNew={async () => {
            await createMap();
            setDrawer(false);
            setRenaming(true);
          }}
          onRemove={remove}
          onImport={importFiles}
          onExport={(id) => (async () => download(`${id}.canvas`, id === open?.id ? serializeCanvas(open.doc) : await ws.read(id)))()}
          onFolder={chooseFolder}
          onNewFolder={pickNewFolder}
          onBrowser={useBrowser}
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
      )}
      {dialog === 'publish' && open && <PublishDialog name={open.id} doc={open.doc} theme={theme} onClose={() => setDialog(undefined)} onSettings={() => setDialog('settings')} />}
      {dialog === 'settings' && <SettingsDialog prefs={prefs} setPrefs={setPrefs} theme={theme} onClose={() => setDialog(undefined)} onCheckUpdate={isDesktop() ? () => checkForUpdate(false) : undefined} />}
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
