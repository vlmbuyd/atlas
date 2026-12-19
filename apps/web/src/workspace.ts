import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval';

/** 지도를 담아 두는 곳. 브라우저 저장소, 내 컴퓨터 폴더, 데스크톱 앱 폴더가 같은 모양을 씁니다. */
export type MapEntry = { id: string; name: string; updated?: number };

export interface Workspace {
  kind: 'browser' | 'folder' | 'desktop';
  /** 화면에 보여 줄 이름 */
  label: string;
  list(): Promise<MapEntry[]>;
  read(id: string): Promise<string>;
  write(id: string, text: string): Promise<void>;
  remove(id: string): Promise<void>;
  rename(id: string, name: string): Promise<string>;
  /** 그림을 attachments/ 아래에 저장하고 지도에 적을 경로를 돌려줍니다. */
  saveAsset(file: File): Promise<string>;
  assetUrl(path: string): Promise<string | undefined>;
  assetText(path: string): Promise<string | undefined>;
}

export const EXT = '.canvas';
export function cleanName(name: string) {
  return name.replace(/\.canvas$/i, '').replace(/[\\/:*?"<>|]/g, '').trim() || '새 지도';
}
function assetName(file: File) {
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '.' + (file.type.split('/')[1] || 'png')).toLowerCase().replace('.jpeg', '.jpg');
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `attachments/${stamp}-${Math.random().toString(36).slice(2, 6)}${ext}`;
}

// 브라우저 저장소

const mapsDb = typeof indexedDB !== 'undefined' ? createStore('atlas', 'maps') : (undefined as unknown as UseStore);
const assetsDb = typeof indexedDB !== 'undefined' ? createStore('atlas-assets', 'assets') : (undefined as unknown as UseStore);
const settingsDb = typeof indexedDB !== 'undefined' ? createStore('atlas-settings', 'kv') : (undefined as unknown as UseStore);
type Stored = { text: string; updated: number };

export class BrowserWorkspace implements Workspace {
  kind = 'browser' as const;
  label = '이 브라우저';
  private urls = new Map<string, string>();
  async list() {
    const ids = (await keys(mapsDb)) as string[];
    const items = await Promise.all(ids.map(async (id) => ({ id, name: id, updated: ((await get(id, mapsDb)) as Stored | undefined)?.updated })));
    return items;
  }
  async read(id: string) {
    const v = (await get(id, mapsDb)) as Stored | undefined;
    if (!v) throw new Error('지도를 찾지 못했어요.');
    return v.text;
  }
  async write(id: string, text: string) {
    await set(id, { text, updated: Date.now() } satisfies Stored, mapsDb);
  }
  async remove(id: string) {
    await del(id, mapsDb);
  }
  async rename(id: string, name: string) {
    const next = await this.free(cleanName(name), id);
    if (next === id) return id;
    const v = await get(id, mapsDb);
    await set(next, v, mapsDb);
    await del(id, mapsDb);
    return next;
  }
  async free(name: string, self?: string) {
    const ids = new Set((await keys(mapsDb)) as string[]);
    let n = name,
      i = 2;
    while (ids.has(n) && n !== self) n = `${name} ${i++}`;
    return n;
  }
  async saveAsset(file: File) {
    const path = assetName(file);
    await set(path, file, assetsDb);
    return path;
  }
  async assetUrl(path: string) {
    if (this.urls.has(path)) return this.urls.get(path);
    const blob = (await get(path, assetsDb)) as Blob | undefined;
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    this.urls.set(path, url);
    return url;
  }
  async assetText(path: string) {
    const blob = (await get(path, assetsDb)) as Blob | undefined;
    return blob?.text();
  }
}

// 내 컴퓨터 폴더 (Chrome, Edge 같은 브라우저의 File System Access)

type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
};
const HANDLE_KEY = 'folder-handle';

export const canOpenFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export class FolderWorkspace implements Workspace {
  kind = 'folder' as const;
  label: string;
  private urls = new Map<string, string>();
  constructor(private dir: DirHandle) {
    this.label = dir.name;
  }
  static async pick() {
    const dir = (await (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker({ mode: 'readwrite', id: 'atlas' })) as DirHandle;
    await set(HANDLE_KEY, dir, settingsDb);
    return new FolderWorkspace(dir);
  }
  /** 전에 열었던 폴더. 권한은 사용자가 눌러야 다시 받을 수 있어서 따로 묻습니다. */
  static async remembered() {
    const dir = (await get(HANDLE_KEY, settingsDb).catch(() => undefined)) as DirHandle | undefined;
    if (!dir) return;
    const state = await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied' as const);
    return { dir, ready: state === 'granted' };
  }
  static async reopen(dir: DirHandle) {
    const state = await dir.requestPermission({ mode: 'readwrite' });
    if (state !== 'granted') throw new Error('폴더를 열 권한을 받지 못했어요.');
    return new FolderWorkspace(dir);
  }
  static forget() {
    return del(HANDLE_KEY, settingsDb);
  }
  async list() {
    const out: MapEntry[] = [];
    for await (const h of this.dir.values()) {
      if (h.kind !== 'file' || !h.name.toLowerCase().endsWith(EXT)) continue;
      const file = await (h as FileSystemFileHandle).getFile();
      const id = h.name.slice(0, -EXT.length);
      out.push({ id, name: id, updated: file.lastModified });
    }
    return out;
  }
  async read(id: string) {
    const h = await this.dir.getFileHandle(id + EXT);
    return (await h.getFile()).text();
  }
  async write(id: string, text: string) {
    const h = await this.dir.getFileHandle(id + EXT, { create: true });
    const w = await h.createWritable();
    await w.write(text);
    await w.close();
  }
  async remove(id: string) {
    await this.dir.removeEntry(id + EXT);
  }
  async rename(id: string, name: string) {
    let next = cleanName(name);
    if (next === id) return id;
    const names = new Set((await this.list()).map((m) => m.id));
    let i = 2;
    const base = next;
    while (names.has(next)) next = `${base} ${i++}`;
    await this.write(next, await this.read(id));
    await this.remove(id);
    return next;
  }
  private async resolve(path: string, create = false) {
    const parts = path.split('/').filter(Boolean);
    let dir: FileSystemDirectoryHandle = this.dir;
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create });
    return dir.getFileHandle(parts[parts.length - 1], { create });
  }
  async saveAsset(file: File) {
    const path = assetName(file);
    const h = await this.resolve(path, true);
    const w = await h.createWritable();
    await w.write(file);
    await w.close();
    return path;
  }
  async assetUrl(path: string) {
    if (this.urls.has(path)) return this.urls.get(path);
    try {
      const url = URL.createObjectURL(await (await this.resolve(path)).getFile());
      this.urls.set(path, url);
      return url;
    } catch {
      return undefined;
    }
  }
  async assetText(path: string) {
    try {
      return await (await (await this.resolve(path)).getFile()).text();
    } catch {
      return undefined;
    }
  }
}

// 데스크톱 앱 (Tauri)

export const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const DESKTOP_KEY = 'atlas:desktop-folder';

export class DesktopWorkspace implements Workspace {
  kind = 'desktop' as const;
  label: string;
  private urls = new Map<string, string>();
  constructor(readonly root: string) {
    this.label = root.split(/[\\/]/).filter(Boolean).pop() ?? root;
  }
  /** 이 폴더를 다음에 켤 때도 열도록 기억합니다. */
  static at(root: string) {
    localStorage.setItem(DESKTOP_KEY, root);
    return new DesktopWorkspace(root);
  }
  /** 지도 파일의 전체 경로 */
  filePath(id: string) {
    return this.path(id + EXT);
  }
  static remembered() {
    const root = localStorage.getItem(DESKTOP_KEY);
    return root ? new DesktopWorkspace(root) : undefined;
  }
  static async pick() {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const root = await open({ directory: true, title: '지도를 둘 폴더' });
    if (typeof root !== 'string') return;
    localStorage.setItem(DESKTOP_KEY, root);
    return new DesktopWorkspace(root);
  }
  static forget() {
    localStorage.removeItem(DESKTOP_KEY);
  }
  private path(rel: string) {
    const sep = this.root.includes('\\') && !this.root.includes('/') ? '\\' : '/';
    return this.root.replace(/[\\/]+$/, '') + sep + rel.split('/').join(sep);
  }
  async list() {
    const fs = await import('@tauri-apps/plugin-fs');
    const entries = await fs.readDir(this.root);
    const out: MapEntry[] = [];
    for (const e of entries) {
      if (!e.isFile || !e.name.toLowerCase().endsWith(EXT)) continue;
      const id = e.name.slice(0, -EXT.length);
      const info = await fs.stat(this.path(e.name)).catch(() => undefined);
      out.push({ id, name: id, updated: info?.mtime ? new Date(info.mtime).valueOf() : undefined });
    }
    return out;
  }
  async read(id: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    return fs.readTextFile(this.path(id + EXT));
  }
  async write(id: string, text: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    await fs.writeTextFile(this.path(id + EXT), text);
  }
  async remove(id: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    await fs.remove(this.path(id + EXT));
  }
  async rename(id: string, name: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    let next = cleanName(name);
    if (next === id) return id;
    const base = next;
    let i = 2;
    while (await fs.exists(this.path(next + EXT))) next = `${base} ${i++}`;
    await fs.rename(this.path(id + EXT), this.path(next + EXT));
    return next;
  }
  async saveAsset(file: File) {
    const fs = await import('@tauri-apps/plugin-fs');
    const rel = assetName(file);
    await fs.mkdir(this.path('attachments'), { recursive: true }).catch(() => undefined);
    await fs.writeFile(this.path(rel), new Uint8Array(await file.arrayBuffer()));
    return rel;
  }
  async assetUrl(rel: string) {
    if (this.urls.has(rel)) return this.urls.get(rel);
    try {
      const fs = await import('@tauri-apps/plugin-fs');
      const bytes = await fs.readFile(this.path(rel));
      const url = URL.createObjectURL(new Blob([bytes]));
      this.urls.set(rel, url);
      return url;
    } catch {
      return undefined;
    }
  }
  async assetText(rel: string) {
    try {
      const fs = await import('@tauri-apps/plugin-fs');
      return await fs.readTextFile(this.path(rel));
    } catch {
      return undefined;
    }
  }
}
