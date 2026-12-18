import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyCanvas, parseCanvas, serializeCanvas, type Camera, type CanvasData } from '@atlas/core';
import { Btn, Editor, Icon, download } from '@atlas/editor';
import type { Assets } from '@atlas/renderer';
import { BrowserWorkspace, DesktopWorkspace, FolderWorkspace, canOpenFolder, cleanName, isDesktop, type MapEntry, type Workspace } from './workspace';
import { SAMPLE } from './sample';
import { Sidebar } from './Sidebar';
import { PublishDialog } from './PublishDialog';
import { SettingsDialog, usePrefs } from './Settings';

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
  const latest = useRef<{ ws: Workspace; id: string; doc: CanvasData } | undefined>(undefined);
  const timer = useRef(0);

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
      await job.ws.write(job.id, serializeCanvas(job.doc));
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
        const d = DesktopWorkspace.remembered();
        if (d) return setWs(d);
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
        setOpen((o) => ({ id, doc: canvas, version: (o?.version ?? 0) + 1, warnings }));
        localStorage.setItem(LAST_KEY, `${w.kind}:${id}`);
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
      const pick = list.find((m) => `${ws.kind}:${m.id}` === last) ?? list[0];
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
        />
      )}
      {dialog === 'publish' && open && <PublishDialog name={open.id} doc={open.doc} theme={theme} onClose={() => setDialog(undefined)} onSettings={() => setDialog('settings')} />}
      {dialog === 'settings' && <SettingsDialog prefs={prefs} setPrefs={setPrefs} theme={theme} onClose={() => setDialog(undefined)} />}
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
