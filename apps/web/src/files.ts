import { isDesktop } from './workspace';

/** 파일로 저장합니다. 웹은 내려받고, 데스크톱 앱은 저장할 자리를 묻습니다. 취소하면 false */
export async function saveFile(name: string, data: Blob | string): Promise<boolean> {
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data;
  if (isDesktop()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const ext = name.split('.').pop()!;
    let path = await save({ title: '저장할 곳', defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return false;
    if (!path.toLowerCase().endsWith('.' + ext)) path += '.' + ext;
    const fs = await import('@tauri-apps/plugin-fs');
    await fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
