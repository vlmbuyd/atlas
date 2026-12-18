// .canvas 파일이 JSON Canvas로 읽히는지, 블로그가 읽을 수 있는지 봅니다.
// 사용법: pnpm check:canvas <파일...> [--blog]
import { readFileSync } from 'node:fs';
import { parseCanvas } from '../src/index';

const args = process.argv.slice(2);
const blog = args.includes('--blog');
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('사용법: pnpm check:canvas <파일...> [--blog]');
  process.exit(2);
}
let failed = false;
for (const file of files) {
  try {
    const { canvas, warnings } = parseCanvas(readFileSync(file, 'utf8'));
    const problems = [...warnings];
    if (blog) {
      if (!canvas.nodes.length) problems.push('카드가 없습니다.');
      const other = canvas.nodes.filter((n) => n.type !== 'text' && n.type !== 'group');
      if (other.length) problems.push(`블로그는 글 카드와 그룹만 읽습니다. 다른 카드 ${other.length}장: ${other.map((n) => n.id).join(', ')}`);
      const bad = [...canvas.nodes, ...canvas.edges].filter((x) => x.color && !/^(?:[1-6]|#[a-f0-9]{6})$/i.test(x.color));
      if (bad.length) problems.push(`블로그가 읽지 못하는 색: ${bad.map((x) => x.id).join(', ')}`);
    }
    const ok = blog ? !problems.length : true;
    if (!ok) failed = true;
    console.log(`${ok ? '통과' : '실패'}  ${file}  카드 ${canvas.nodes.length}장, 연결 ${canvas.edges.length}개`);
    for (const p of problems) console.log(`  - ${p}`);
  } catch (e) {
    failed = true;
    console.log(`실패  ${file}  ${e instanceof Error ? e.message : e}`);
  }
}
process.exit(failed ? 1 : 0);
