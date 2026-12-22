// 데스크톱 앱 새 버전을 내는 도구.
//
//   pnpm release 0.2.1     버전을 올리고 커밋한 뒤 v0.2.1 태그를 올립니다.
//
// 태그가 올라가면 .github/workflows/release.yml 이 macOS, Windows 설치 파일과 자동 업데이트 파일(latest.json)을
// Releases 에 올리고, 이미 설치한 앱은 다음에 켤 때 새 버전을 알려 줍니다.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AUTHOR = ['-c', 'user.name=vlmbuyd', '-c', 'user.email=vlmbuyd@users.noreply.github.com'];
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const fail = (m: string): never => (console.error(`\n  ${m}\n`), process.exit(1));

const version = process.argv[2]?.replace(/^v/, '');
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) fail('새 버전을 적어 주세요. 예: pnpm release 0.2.1');
const confPath = join(root, 'apps/desktop/src-tauri/tauri.conf.json');
const conf = JSON.parse(readFileSync(confPath, 'utf8'));
if (!conf.plugins?.updater?.pubkey) fail('자동 업데이트 서명 키가 아직 없어요. 먼저 pnpm release:setup 을 한 번 실행해 주세요.');
if (git('status', '--porcelain')) fail('커밋하지 않은 변경이 있어요. 정리한 뒤 다시 실행해 주세요.');

// 고친 파일이 있으면 rebase가 멈추므로 버전을 적기 전에 최신 main을 받습니다.
git(...AUTHOR, 'pull', '--rebase', 'origin', 'main');

const files = ['apps/desktop/src-tauri/tauri.conf.json', 'apps/desktop/src-tauri/Cargo.toml', 'package.json', 'apps/web/package.json', 'apps/desktop/package.json'];
for (const f of files) {
  const p = join(root, f);
  const s = readFileSync(p, 'utf8');
  const next = f.endsWith('.toml') ? s.replace(/^version = ".*?"/m, `version = "${version}"`) : s.replace(/"version": ".*?"/, `"version": "${version}"`);
  writeFileSync(p, next);
}
git('add', ...files);
git(...AUTHOR, 'commit', '-m', `atlas ${version}`);
git('tag', `v${version}`);
git('push', 'origin', 'HEAD:main');
git('push', 'origin', `v${version}`);
console.log(`\n  v${version} 를 올렸어요. Actions 가 설치 파일을 만들면 https://github.com/vlmbuyd/atlas/releases 에 나타나요.\n`);
