// 데스크톱 앱(Tauri)에서만 쓰는 기능. 웹에서는 불러오지 않습니다.
import { isDesktop } from './workspace';

export type Update = { version: string; notes?: string; install: (onProgress?: (ratio: number) => void) => Promise<void> };

const RECENT_KEY = 'atlas:recent';
const MAX_RECENT = 8;

/** 경로를 폴더와 지도 이름(확장자 뺀 파일 이름)으로 나눕니다. */
export function splitPath(path: string) {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  const dir = path.slice(0, i) || path.slice(0, 1);
  const file = path.slice(i + 1);
  return { dir, id: file.replace(/\.canvas$/i, ''), file };
}
export function joinPath(dir: string, name: string) {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.replace(/[\\/]+$/, '') + sep + name;
}

/** 최근에 연 파일 경로. 맨 앞이 가장 최근입니다. */
export function recentFiles(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function pushRecent(path: string) {
  const next = [path, ...recentFiles().filter((p) => p !== path)].slice(0, MAX_RECENT);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}
export function dropRecent(path: string) {
  const next = recentFiles().filter((p) => p !== path);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}

/** 처음 켰을 때 지도를 두는 폴더: 문서/atlas. 문서 폴더를 모르는 컴퓨터에서는 홈 폴더를 씁니다. */
export async function defaultFolder() {
  const { documentDir, homeDir } = await import('@tauri-apps/api/path');
  const fs = await import('@tauri-apps/plugin-fs');
  const dir = joinPath(await documentDir().catch(homeDir), 'atlas');
  if (!(await fs.exists(dir))) await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function pickFile() {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const p = await open({ title: '지도 열기', multiple: false, directory: false, filters: [{ name: 'JSON Canvas', extensions: ['canvas'] }] });
  return typeof p === 'string' ? p : undefined;
}

export async function pickSavePath(dir: string, name: string) {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const p = await save({ title: '다른 이름으로 저장', defaultPath: joinPath(dir, `${name}.canvas`), filters: [{ name: 'JSON Canvas', extensions: ['canvas'] }] });
  if (!p) return;
  return /\.canvas$/i.test(p) ? p : `${p}.canvas`;
}

export async function reveal(path: string) {
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
  await revealItemInDir(path);
}

export async function openUrl(url: string) {
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url);
}

export async function appVersion() {
  const { getVersion } = await import('@tauri-apps/api/app');
  return getVersion();
}

/** 메뉴에서 고른 항목의 id를 받습니다. 끄는 함수를 돌려줍니다. */
export async function onMenu(handler: (id: string) => void) {
  const { listen } = await import('@tauri-apps/api/event');
  return listen<string>('menu', (e) => handler(e.payload));
}

/** Finder에서 두 번 눌렀거나 앱 아이콘에 끌어 놓은 .canvas 파일을 받습니다. */
export async function onOpenFiles(handler: (paths: string[]) => void) {
  const { listen } = await import('@tauri-apps/api/event');
  const { invoke } = await import('@tauri-apps/api/core');
  const off = await listen<string[]>('open-files', async () => {
    const files = await invoke<string[]>('take_opened_files');
    if (files.length) handler(files);
  });
  // 화면이 뜨기 전에 열린 파일
  const first = await invoke<string[]>('take_opened_files');
  if (first.length) handler(first);
  return off;
}

/** 새 버전이 있으면 알려 줍니다. 없거나 확인할 수 없으면 undefined */
export async function checkUpdate(): Promise<Update | undefined> {
  if (!isDesktop()) return;
  const { check } = await import('@tauri-apps/plugin-updater');
  const found = await check();
  if (!found) return;
  return {
    version: found.version,
    notes: found.body ?? undefined,
    install: async (onProgress) => {
      let total = 0;
      let got = 0;
      await found.downloadAndInstall((e) => {
        if (e.event === 'Started') total = e.data.contentLength ?? 0;
        if (e.event === 'Progress') {
          got += e.data.chunkLength;
          if (total) onProgress?.(got / total);
        }
      });
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    },
  };
}
