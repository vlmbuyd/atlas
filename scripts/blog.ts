// atlas 지도 파일을 블로그(vlmbuyd.github.io)의 원하는 노트에 붙입니다.
// 앱의 "블로그로 보내기"와 같은 일을 내 컴퓨터의 블로그 저장소에서 합니다. Claude 스킬(skills/atlas-blog)도 이 도구를 씁니다.
//
//   pnpm blog series                       시리즈와 거기 걸린 지도 보기
//   pnpm blog add <파일.canvas> --series <시리즈> --title <제목> [--note <설명>] [--id <주소 이름>]
//                  [--start | --after <지도 id>] [--push] [--dry-run]
//   pnpm blog remove <지도 id> --series <시리즈> [--push]
//
// 블로그 저장소 위치는 --blog <폴더>, 환경 변수 ATLAS_BLOG_DIR, atlas 옆의 vlmbuyd.github.io 폴더 순서로 찾습니다.
// 커밋 작성자는 늘 vlmbuyd 입니다.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOG, BLOG_AUTHOR, blogText, checkForBlog, mapPath, mapUrl, parseCanvas, placeMap, readSeries, seriesPath, slugify, unplaceMap, validSlug, type Place } from '../packages/core/src/index';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const [cmd, ...rest] = argv;

const BOOL = new Set(['push', 'dry-run', 'start']);
const flags = new Map<string, string>();
const positional: string[] = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) positional.push(a);
  else if (BOOL.has(a.slice(2))) flags.set(a.slice(2), 'yes');
  else flags.set(a.slice(2), rest[++i] ?? '');
}
const flag = (name: string) => flags.get(name);
const has = (name: string) => flags.has(name);

function fail(msg: string): never {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
}

function blogDir() {
  const pick = flag('blog') || process.env.ATLAS_BLOG_DIR || join(root, '..', BLOG.repo);
  const dir = resolve(pick);
  if (!existsSync(join(dir, BLOG.seriesDir))) fail(`블로그 저장소를 찾지 못했어요: ${dir}\n  --blog <폴더> 나 ATLAS_BLOG_DIR 로 알려 주세요.`);
  return dir;
}

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function seriesList(dir: string) {
  return readdirSync(join(dir, BLOG.seriesDir))
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const id = f.slice(0, -3);
      try {
        return readSeries(id, readFileSync(join(dir, BLOG.seriesDir, f), 'utf8'));
      } catch (e) {
        return { id, title: `(읽지 못함: ${(e as Error).message})`, maps: [] };
      }
    });
}

function commit(dir: string, files: string[], message: string, push: boolean) {
  if (push) {
    // 다른 작업이 같은 main 에 올리므로, 올리기 직전에 최신으로 맞춥니다.
    const dirty = git(dir, 'status', '--porcelain', '--', ...files);
    git(dir, 'stash', 'push', '--include-untracked', '--', ...files);
    try {
      git(dir, 'pull', '--rebase', 'origin', BLOG.branch);
    } finally {
      if (dirty) git(dir, 'stash', 'pop');
    }
  }
  git(dir, 'add', '--', ...files);
  if (!git(dir, 'diff', '--cached', '--name-only', '--', ...files)) return console.log('  바뀐 내용이 없어 커밋하지 않았어요.');
  git(dir, '-c', `user.name=${BLOG_AUTHOR.name}`, '-c', `user.email=${BLOG_AUTHOR.email}`, 'commit', '--only', '-m', message, '--', ...files);
  console.log(`  커밋했어요: ${git(dir, 'log', '-1', '--format=%h %s')}`);
  if (push) {
    git(dir, 'push', 'origin', `HEAD:${BLOG.branch}`);
    console.log('  블로그 main 에 올렸어요. 배포가 끝나면 화면에 나타나요.');
  } else console.log('  아직 올리지 않았어요. 올리려면 블로그 폴더에서 git push 하거나 --push 를 붙여 다시 실행하세요.');
}

function series(dir: string) {
  for (const s of seriesList(dir)) {
    console.log(`\n${s.id}  ${s.title}`);
    if (!s.maps.length) console.log('    (지도 없음)');
    for (const m of s.maps) console.log(`    - ${m.id}  ${m.title}`);
  }
  console.log('');
}

function add(dir: string) {
  const file = positional[0];
  if (!file) fail('어떤 .canvas 파일을 올릴지 알려 주세요. 예: pnpm blog add ~/Documents/atlas/클로저.canvas --series javascript --title 클로저');
  const path = resolve(file);
  if (!existsSync(path)) fail(`파일이 없어요: ${path}`);
  const sid = flag('series');
  if (!sid) fail(`--series 로 어느 노트에 붙일지 알려 주세요. 있는 시리즈: ${seriesList(dir).map((s) => s.id).join(', ')}`);
  const sfile = join(dir, seriesPath(sid));
  if (!existsSync(sfile)) fail(`${sid} 시리즈가 없어요. 있는 시리즈: ${seriesList(dir).map((s) => s.id).join(', ')}`);

  const name = basename(path).replace(/\.canvas$/i, '');
  const id = flag('id') || slugify(name);
  if (!validSlug(id)) fail(`주소에 쓸 이름을 영어로 정해 주세요. 예: --id closure  (지금: "${id || name}")`);
  const title = flag('title') || name;
  const note = flag('note') || undefined;
  const after = flag('after');
  const place: Place = after ? { after } : has('start') ? { at: 'start' } : { at: 'end' };

  const { canvas, warnings } = parseCanvas(readFileSync(path, 'utf8'));
  for (const w of warnings) console.log(`  참고: ${w}`);
  const problems = checkForBlog(canvas);
  for (const p of problems) console.log(`  ${p.level === 'block' ? '막힘' : '참고'}: ${p.text}`);
  if (problems.some((p) => p.level === 'block')) fail('블로그가 읽을 수 없는 부분이 있어 멈췄어요.');

  const target = join(dir, mapPath(id));
  const existed = existsSync(target);
  const md = readFileSync(sfile, 'utf8');
  const nextMd = placeMap(md, { title, note, id }, place);
  const text = blogText(canvas);
  const s = readSeries(sid, nextMd);

  console.log(`\n  ${existed ? '바꿈' : '새로'}  ${mapPath(id)}  (카드 ${canvas.nodes.length}장, 연결 ${canvas.edges.length}개)`);
  console.log(`  노트   ${seriesPath(sid)}  ${s.title}`);
  s.maps.forEach((m, i) => console.log(`         ${i + 1}. ${m.title}${m.id === id ? '   <- 이 지도' : ''}`));
  console.log(`  주소   ${mapUrl(id)}\n`);
  if (has('dry-run')) return console.log('  --dry-run 이라 파일은 건드리지 않았어요.');

  writeFileSync(target, text);
  writeFileSync(sfile, nextMd);
  commit(dir, [mapPath(id), seriesPath(sid)], `${existed ? 'Update' : 'Add'} concept map: ${id}`, has('push'));
}

function remove(dir: string) {
  const id = positional[0];
  const sid = flag('series');
  if (!id || !sid) fail('예: pnpm blog remove closure --series javascript');
  const sfile = join(dir, seriesPath(sid));
  const md = readFileSync(sfile, 'utf8');
  const next = unplaceMap(md, id);
  if (next === md) fail(`${sid} 노트에 ${id} 지도가 없어요.`);
  if (has('dry-run')) return console.log(`  ${sid} 노트에서 ${id} 를 뺄 거예요. --dry-run 이라 건드리지 않았어요.`);
  writeFileSync(sfile, next);
  // 지도 파일은 다른 노트에서 쓸 수도 있어 남겨 둡니다.
  commit(dir, [seriesPath(sid)], `개념 지도 빼기: ${id}`, has('push'));
}

if (cmd === 'series') series(blogDir());
else if (cmd === 'add') add(blogDir());
else if (cmd === 'remove') remove(blogDir());
else {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 10).join('\n'));
  process.exit(cmd ? 1 : 0);
}
