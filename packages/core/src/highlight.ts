/**
 * 카드 속 코드 블록을 칠하는 작은 문법 색칠기. 카드는 브라우저에서 바로 고쳐 쓰므로
 * 무거운 하이라이터 대신 자바스크립트와 타입스크립트 문법만 가볍게 나눠 칠합니다.
 */
const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const KEYWORDS = new Set(
  (
    'const let var function return if else for while do switch case break continue new class extends implements interface type enum ' +
    'import export from default as async await yield try catch finally throw typeof instanceof in of keyof readonly declare namespace ' +
    'abstract public private protected static get set satisfies infer is delete void this super null undefined true false'
  ).split(' '),
);
const PRIMITIVES = new Set('string number boolean bigint symbol object never unknown any'.split(' '));
const CODE_LANGS = new Set(['', 'js', 'jsx', 'ts', 'tsx', 'javascript', 'typescript', 'mjs', 'cjs']);

const TOKEN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(\b\d[\d_]*(?:\.\d+)?n?\b)|([A-Za-z_$][\w$]*)|(=>|[=<>!+\-*/%&|^~?:]+)|([{}()[\];,.])/g;

export function highlight(code: string, lang = '') {
  if (!CODE_LANGS.has(lang.toLowerCase())) return escape(code);
  let out = '';
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const at = m.index!;
    out += escape(code.slice(last, at));
    last = at + m[0].length;
    const [text, comment, string, number, word, operator] = m;
    const wrap = (kind: string) => `<span class="tk-${kind}">${escape(text)}</span>`;
    if (comment) out += wrap('c');
    else if (string) out += wrap('s');
    else if (number) out += wrap('n');
    else if (word) {
      const next = code.slice(last).match(/^\s*(.)/)?.[1];
      if (KEYWORDS.has(word)) out += wrap('k');
      else if (PRIMITIVES.has(word) || /^[A-Z]/.test(word)) out += wrap('t');
      else if (next === '(') out += wrap('f');
      else if (code[at - 1] === '.') out += wrap('p');
      else out += escape(text);
    } else if (operator) out += wrap('o');
    else out += wrap('u');
  }
  return out + escape(code.slice(last));
}
