import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval';

/**
 * 지도를 담아 두는 곳. 브라우저 저장소, 내 컴퓨터 폴더, 데스크톱 앱 폴더가 같은 모양을 씁니다.
 * id는 맨 위 폴더에서 본 경로("프로젝트/페이지")이고 확장자는 뺍니다. 나누는 글자는 어디서나 '/' 입니다.
 */
export type MapEntry = { id: string; name: string; updated?: number };
export type Listing = { maps: MapEntry[]; folders: string[] };

export interface Workspace {
  kind: 'browser' | 'folder' | 'desktop';
  /** 화면에 보여 줄 이름 */
  label: string;
  list(): Promise<Listing>;
  read(id: string): Promise<string>;
  write(id: string, text: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** 지도를 다른 이름이나 폴더로 옮깁니다. 같은 이름이 있으면 번호를 붙이고, 실제 id를 돌려줍니다. */
  move(id: string, to: string): Promise<string>;
  makeFolder(path: string): Promise<void>;
  moveFolder(from: string, to: string): Promise<void>;
  /** 폴더 안의 지도와 빈 폴더를 지웁니다. 지도가 아닌 파일이 있으면 남겨 두고 false를 돌려줍니다. */
  removeFolder(path: string): Promise<boolean>;
  /** 그림을 attachments/ 아래에 저장하고 지도에 적을 경로를 돌려줍니다. */
  saveAsset(file: File): Promise<string>;
  assetUrl(path: string): Promise<string | undefined>;
  assetText(path: string): Promise<string | undefined>;
}

export const EXT = '.canvas';
export function cleanName(name: string, fallback = '새 지도') {
  return (
    name
      .replace(/\.canvas$/i, '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
      // 점으로 시작하는 이름은 숨김 파일이 되고, 점이나 빈칸으로 끝나는 이름은 윈도우가 받지 않습니다.
      .replace(/^\.+|[. ]+$/g, '')
      .trim() || fallback
  );
}
export const baseOf = (id: string) => id.slice(id.lastIndexOf('/') + 1);
export const folderOf = (id: string) => id.slice(0, Math.max(0, id.lastIndexOf('/')));
export const joinId = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
/** 이미 있는 이름이면 뒤에 번호를 붙입니다. */
export function freeId(id: string, taken: ReadonlySet<string>) {
  let next = id;
  for (let i = 2; taken.has(next); i++) next = `${id} ${i}`;
  return next;
}
const within = (id: string, folder: string) => id === folder || id.startsWith(folder + '/');
/** 지도 목록에서 뺄 폴더 */
const skip = (name: string) => name.startsWith('.') || name === 'node_modules' || name === 'attachments';
const DEPTH = 8;
function assetName(file: File) {
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '.' + (file.type.split('/')[1]?.replace('+xml', '') || 'png')).toLowerCase().replace('.jpeg', '.jpg');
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
    const maps = await Promise.all(ids.map(async (id) => ({ id, name: baseOf(id), updated: ((await get(id, mapsDb)) as Stored | undefined)?.updated })));
    const folders = new Set(await this.empties());
    for (const id of ids) for (let f = folderOf(id); f; f = folderOf(f)) folders.add(f);
    return { maps, folders: [...folders] };
  }
  /** 브라우저 저장소에는 폴더가 따로 없어서, 빈 폴더의 이름을 적어 둡니다. */
  private async empties(next?: string[]) {
    if (next) await set('folders', [...new Set(next)], settingsDb);
    return next ?? ((await get('folders', settingsDb)) as string[] | undefined) ?? [];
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
  async move(id: string, to: string) {
    if (id === to) return id;
    const next = freeId(to, new Set((await keys(mapsDb)) as string[]));
    await set(next, await get(id, mapsDb), mapsDb);
    await del(id, mapsDb);
    return next;
  }
  async makeFolder(path: string) {
    await this.empties([...(await this.empties()), path]);
  }
  async moveFolder(from: string, to: string) {
    for (const id of (await keys(mapsDb)) as string[]) if (within(id, from)) await this.move(id, to + id.slice(from.length));
    await this.empties([...(await this.empties()).map((f) => (within(f, from) ? to + f.slice(from.length) : f)), to]);
  }
  async removeFolder(path: string) {
    for (const id of (await keys(mapsDb)) as string[]) if (within(id, path)) await del(id, mapsDb);
    await this.empties((await this.empties()).filter((f) => !within(f, path)));
    return true;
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
    const maps: MapEntry[] = [];
    const folders: string[] = [];
    const walk = async (dir: DirHandle, at: string, depth: number) => {
      for await (const h of dir.values()) {
        const path = joinId(at, h.name);
        if (h.kind === 'directory') {
          if (skip(h.name) || depth >= DEPTH) continue;
          folders.push(path);
          await walk(h as DirHandle, path, depth + 1);
        } else if (h.name.toLowerCase().endsWith(EXT)) {
          const file = await (h as FileSystemFileHandle).getFile();
          maps.push({ id: path.slice(0, -EXT.length), name: baseOf(path).slice(0, -EXT.length), updated: file.lastModified });
        }
      }
    };
    await walk(this.dir, '', 0);
    return { maps, folders };
  }
  async read(id: string) {
    return (await (await this.resolve(id + EXT)).getFile()).text();
  }
  async write(id: string, text: string) {
    const w = await (await this.resolve(id + EXT, true)).createWritable();
    await w.write(text);
    await w.close();
  }
  async remove(id: string) {
    await (await this.folder(folderOf(id))).removeEntry(baseOf(id) + EXT);
  }
  async move(id: string, to: string) {
    if (id === to) return id;
    const next = freeId(to, new Set((await this.list()).maps.map((m) => m.id)));
    await this.write(next, await this.read(id));
    await this.remove(id);
    return next;
  }
  async makeFolder(path: string) {
    await this.folder(path, true);
  }
  // 브라우저는 폴더 이름을 바꾸는 기능이 없어서, 안의 지도를 하나씩 옮기고 빈 폴더를 지웁니다.
  async moveFolder(from: string, to: string) {
    const { maps, folders } = await this.list();
    await this.folder(to, true);
    for (const f of folders) if (within(f, from)) await this.folder(to + f.slice(from.length), true);
    for (const m of maps) if (within(m.id, from)) await this.move(m.id, to + m.id.slice(from.length));
    await this.removeFolder(from);
  }
  async removeFolder(path: string) {
    const { maps, folders } = await this.list();
    for (const m of maps) if (within(m.id, path)) await this.remove(m.id);
    let clean = true;
    // 깊은 폴더부터, 비어 있을 때만 지웁니다.
    for (const f of [path, ...folders.filter((x) => within(x, path) && x !== path)].sort((a, b) => b.length - a.length))
      await (await this.folder(folderOf(f))).removeEntry(baseOf(f)).catch(() => (clean = false));
    return clean;
  }
  private async folder(path: string, create = false) {
    let dir: FileSystemDirectoryHandle = this.dir;
    for (const p of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(p, { create });
    return dir;
  }
  private async resolve(path: string, create = false) {
    return (await this.folder(folderOf(path), create)).getFileHandle(baseOf(path), { create });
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
/** SVG는 종류를 알려 주지 않으면 그림으로 열리지 않습니다. */
const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };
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
  /** 이 폴더 아래의 파일이면 지도 id, 아니면 undefined */
  idOf(path: string) {
    const norm = (p: string) => p.replaceAll('\\', '/').replace(/\/+$/, '');
    const root = norm(this.root) + '/',
      file = norm(path);
    return file.startsWith(root) ? file.slice(root.length).replace(/\.canvas$/i, '') : undefined;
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
    const maps: MapEntry[] = [];
    const folders: string[] = [];
    const walk = async (at: string, depth: number) => {
      const entries = await fs.readDir(at ? this.path(at) : this.root);
      await Promise.all(
        entries.map(async (e) => {
          const path = joinId(at, e.name);
          if (e.isDirectory) {
            if (skip(e.name) || depth >= DEPTH) return;
            folders.push(path);
            // 권한이 없는 폴더 하나 때문에 목록 전체를 잃지 않게 합니다.
            await walk(path, depth + 1).catch(() => undefined);
          } else if (e.isFile && e.name.toLowerCase().endsWith(EXT)) {
            const info = await fs.stat(this.path(path)).catch(() => undefined);
            maps.push({ id: path.slice(0, -EXT.length), name: e.name.slice(0, -EXT.length), updated: info?.mtime ? new Date(info.mtime).valueOf() : undefined });
          }
        }),
      );
    };
    await walk('', 0);
    return { maps, folders };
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
  async move(id: string, to: string) {
    if (id === to) return id;
    const fs = await import('@tauri-apps/plugin-fs');
    let next = to;
    // 대소문자만 바꾸는 이름은 맥과 윈도우에서 같은 파일로 보이므로 그대로 바꿉니다.
    for (let i = 2; next.toLowerCase() !== id.toLowerCase() && (await fs.exists(this.path(next + EXT))); i++) next = `${to} ${i}`;
    await fs.rename(this.path(id + EXT), this.path(next + EXT));
    return next;
  }
  async makeFolder(path: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    await fs.mkdir(this.path(path), { recursive: true });
  }
  async moveFolder(from: string, to: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    if (from.toLowerCase() !== to.toLowerCase() && (await fs.exists(this.path(to)))) throw new Error('같은 이름의 폴더가 있어요.');
    await fs.rename(this.path(from), this.path(to));
  }
  async removeFolder(path: string) {
    const fs = await import('@tauri-apps/plugin-fs');
    const { maps, folders } = await this.list();
    for (const m of maps) if (within(m.id, path)) await fs.remove(this.path(m.id + EXT));
    let clean = true;
    // recursive를 켜지 않아서, 다른 파일이 남은 폴더는 지워지지 않습니다.
    for (const f of [path, ...folders.filter((x) => within(x, path) && x !== path)].sort((a, b) => b.length - a.length)) await fs.remove(this.path(f)).catch(() => (clean = false));
    return clean;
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
      const url = URL.createObjectURL(new Blob([bytes], { type: MIME[rel.split('.').pop()?.toLowerCase() ?? ''] }));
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
