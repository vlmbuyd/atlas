import { Marked } from 'marked';
import { highlight } from './highlight';

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** http, https, mailto와 상대 주소만 링크로 씁니다. javascript: 같은 주소는 글자로 둡니다. */
const safeUrl = (href: string) => (/^(?:https?:|mailto:|#|\/|\.{0,2}\/)/i.test(href.trim()) || !/^[a-z][a-z0-9+.-]*:/i.test(href.trim()) ? href.trim() : undefined);

const UNDERLINE = '<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="M1 4.6C18 2.6 38 2 58 2.6S88 3.6 98.5 2.2C84 3.8 62 5 41 6.6"/></svg>';

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    // 카드 안의 HTML은 실행하지 않고 글자로 보여 줍니다. 줄바꿈 태그만 살립니다.
    html: ({ text }) => (/^<br\s*\/?>$/i.test(text.trim()) ? '<br>' : escape(text)),
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      const url = safeUrl(href);
      if (!url) return label;
      return `<a href="${escape(url)}"${title ? ` title="${escape(title)}"` : ''} target="_blank" rel="noopener noreferrer">${label}</a>`;
    },
    image({ href, text }) {
      const url = safeUrl(href);
      if (!url || !/^https?:/i.test(url)) return escape(text);
      return `<img src="${escape(url)}" alt="${escape(text)}" loading="lazy" draggable="false">`;
    },
    code: ({ text, lang }) => `<pre><code class="atlas-hl">${highlight(text, lang ?? '')}</code></pre>`,
    // 큰 제목 밑에는 펜으로 쓱 그은 밑줄을 둡니다. 지도에서 어디가 큰 개념인지 멀리서도 보입니다.
    heading({ tokens, depth, text: raw }) {
      const text = this.parser.parseInline(tokens);
      return `<h${depth}>${depth < 3 && /[\p{L}\p{N}]/u.test(raw) ? `<span class="atlas-under">${text}${UNDERLINE}</span>` : text}</h${depth}>\n`;
    },
    checkbox: ({ checked }) => `<span class="atlas-check" data-checked="${checked ? 'true' : 'false'}"></span>`,
  },
});

// [[위키 링크]]와 ==형광펜==은 Obsidian에서 흔히 쓰므로 보기 좋게 바꿉니다.
const extras = (src: string) =>
  src.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => `<span class="atlas-wikilink">${escape(alias ?? target)}</span>`);

const cache = new Map<string, string>();

/** 카드 글을 HTML로 바꿉니다. 같은 글은 다시 계산하지 않습니다. */
export function renderMarkdown(src: string): string {
  const hit = cache.get(src);
  if (hit !== undefined) return hit;
  let html = marked.parse(src, { async: false }) as string;
  html = extras(html).replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  cache.set(src, html);
  return html;
}
