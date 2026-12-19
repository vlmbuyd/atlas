// 자동 업데이트에 쓰는 서명 키를 한 번만 만들어 두는 도구. 내 컴퓨터에서 한 번 실행합니다.
//
//   pnpm release:setup
//
// 1. ~/.tauri/atlas.key 에 서명 키를 만듭니다. 이미 있으면 그대로 씁니다. 이 파일과 비밀번호 파일은 꼭 따로 보관하세요.
// 2. GitHub 저장소 vlmbuyd/atlas 의 Actions secret 두 개(TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD)를 gh 로 넣습니다.
// 3. 공개 키를 tauri.conf.json 에 적어 vlmbuyd 이름으로 커밋하고 main 에 올립니다.
// 4. 지금 버전으로 첫 릴리스 태그를 올립니다. Actions 가 macOS, Windows 설치 파일을 만들어 Releases 에 올립니다.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'vlmbuyd/atlas';
const AUTHOR = ['-c', 'user.name=vlmbuyd', '-c', 'user.email=vlmbuyd@users.noreply.github.com'];
const keyDir = join(homedir(), '.tauri');
const keyFile = join(keyDir, 'atlas.key');
const pwFile = join(keyDir, 'atlas.key.password');
const conf = join(root, 'apps/desktop/src-tauri/tauri.conf.json');

const run = (cmd: string, args: string[], input?: string) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', input, stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', 'inherit'] }).trim();
const step = (msg: string) => console.log(`\n▶ ${msg}`);

try {
  run('gh', ['auth', 'status']);
} catch {
  console.error('\n  gh 에 로그인되어 있지 않아요. 먼저 `gh auth login` 을 실행해 주세요.\n');
  process.exit(1);
}

step('서명 키');
mkdirSync(keyDir, { recursive: true });
if (existsSync(keyFile) && existsSync(pwFile)) console.log(`  이미 있는 키를 씁니다: ${keyFile}`);
else {
  const pw = randomBytes(24).toString('base64url');
  run('pnpm', ['--filter', '@atlas/desktop', 'exec', 'tauri', 'signer', 'generate', '--ci', '-f', '-w', keyFile, '-p', pw]);
  writeFileSync(pwFile, pw + '\n');
  chmodSync(keyFile, 0o600);
  chmodSync(pwFile, 0o600);
  console.log(`  새로 만들었어요: ${keyFile}`);
  console.log('  이 키를 잃어버리면 이미 설치한 앱이 자동 업데이트를 받지 못해요. 두 파일을 비밀번호 관리자 같은 곳에 따로 보관해 두세요.');
}

step('GitHub secret 넣기');
run('gh', ['secret', 'set', 'TAURI_SIGNING_PRIVATE_KEY', '-R', REPO], readFileSync(keyFile, 'utf8'));
run('gh', ['secret', 'set', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD', '-R', REPO], readFileSync(pwFile, 'utf8').trim());
console.log('  TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD 를 넣었어요.');

step('공개 키를 앱 설정에 적기');
// 먼저 최신 main 을 받은 뒤 고칩니다. 고친 다음에 받으면 바뀐 파일 때문에 git 이 멈춥니다.
run('git', ['pull', '--rebase', '--autostash', 'origin', 'main']);
const pub = readFileSync(keyFile + '.pub', 'utf8').trim();
const c = JSON.parse(readFileSync(conf, 'utf8'));
if (c.plugins.updater.pubkey !== pub) {
  c.plugins.updater.pubkey = pub;
  writeFileSync(conf, JSON.stringify(c, null, 2) + '\n');
}
if (run('git', ['status', '--porcelain', '--', conf])) {
  run('git', ['add', conf]);
  run('git', [...AUTHOR, 'commit', '-m', '자동 업데이트 서명 공개 키 넣기', '--', conf]);
  run('git', ['push', 'origin', 'HEAD:main']);
  console.log('  커밋하고 main 에 올렸어요.');
} else console.log('  이미 같은 공개 키가 올라가 있어요.');

step('첫 릴리스');
const tag = `v${c.version}`;
const tags = run('git', ['ls-remote', '--tags', 'origin', tag]);
if (tags) console.log(`  ${tag} 태그가 이미 있어요. 다음 버전은 \`pnpm release 0.2.1\` 처럼 올립니다.`);
else {
  run('git', ['tag', tag]);
  run('git', ['push', 'origin', tag]);
  console.log(`  ${tag} 태그를 올렸어요. Actions 에서 설치 파일을 만드는 데 15분쯤 걸려요.`);
  console.log(`  끝나면 https://github.com/${REPO}/releases/latest 에서 받으면 됩니다.`);
}
console.log('');
