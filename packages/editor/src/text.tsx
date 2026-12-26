import { useLayoutEffect, useMemo, useRef } from 'react';
import { fontSizeOf, isPlain, snapToGrid, type CanvasEdge, type CanvasNode } from '@atlas/core';
import type { EditorStore } from './store';

const FACE: Record<string, string> = { hand: 'var(--atlas-hand)', sign: 'var(--atlas-sign)', serif: 'var(--atlas-serif)', mono: 'var(--atlas-mono)' };
export const HINT = '여기에 쓰세요';

/** 테두리 없는 글이 차지하는 크기를 실제 글꼴로 잽니다. 너비를 정해 둔 글은 높이만 잽니다. */
export function measurePlain(root: HTMLElement, n: CanvasNode): { width: number; height: number } {
  if (n.type !== 'text') return n;
  const el = document.createElement('div');
  el.className = 'atlas-plain';
  const wrap = n.styleAttributes?.wrap;
  const font = n.styleAttributes?.font;
  el.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;box-sizing:border-box;${wrap ? `width:${n.width}px;white-space:pre-wrap;overflow-wrap:anywhere;` : 'width:max-content;'}--atlas-size:${fontSizeOf(n)}px;${font ? `--atlas-face:${FACE[font]};` : ''}`;
  el.textContent = (n.text || HINT) + (n.text.endsWith('\n') ? '\u200b' : '');
  root.appendChild(el);
  const size = { width: wrap ? n.width : Math.ceil(el.offsetWidth) + 3, height: Math.ceil(el.offsetHeight) };
  el.remove();
  return size;
}

/** 글이 바뀐 뒤 상자를 맞춥니다. 가운데나 오른쪽으로 맞춘 글은 그 자리를 지킵니다. */
export function refit(root: HTMLElement, n: CanvasNode): CanvasNode {
  if (!isPlain(n)) return n;
  const size = measurePlain(root, n);
  const grow = size.width - n.width;
  const a = n.styleAttributes?.textAlign;
  return { ...n, ...size, x: n.x - (a === 'center' ? grow / 2 : a === 'right' ? grow : 0) };
}

const mod = (e: React.KeyboardEvent) => e.metaKey || e.ctrlKey;

/** 카드 안에서 바로 고쳐 쓰는 칸 */
export function NodeEditor({ node, store, onDone, onChild, row }: { node: CanvasNode; store: EditorStore; onDone: () => void; onChild: () => void; /** 개요의 줄 안에서 쓰는 중. 카드 크기는 다 쓴 뒤에 맞춥니다. */ row?: boolean }) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, []);
  const shaped = node.type === 'text' && !isPlain(node) && !!node.styleAttributes?.shape && node.styleAttributes.shape !== 'note';
  const text = node.type === 'text' ? node.text : '';
  // 도형은 글을 가운데에 두고 개요는 줄 높이가 글을 따라가서, 칸 높이를 글 높이에 맞춥니다.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!(shaped || row) || !el) return;
    el.style.height = '0px';
    el.style.height = el.scrollHeight + 'px';
  }, [shaped, row, text]);
  const ids = useMemo(() => new Set([node.id]), [node.id]);
  const keys = (e: React.KeyboardEvent) => {
    // 캔버스와 개요를 오가는 키는 편집기가 받습니다.
    if (mod(e) && /^Digit[12]$/.test(e.code)) return;
    e.stopPropagation();
    // 한글을 조합하는 중에 누른 Enter와 Tab은 글자를 끝내는 키입니다.
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && (mod(e) || node.type !== 'text'))) {
      e.preventDefault();
      onDone();
    } else if (e.key === 'Tab' && !e.shiftKey && node.type === 'text') {
      e.preventDefault();
      if (node.text.trim()) onChild();
      else onDone();
    }
  };
  const common = { className: 'atlas-editing', onBlur: onDone, onKeyDown: keys, onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), spellCheck: false };
  if (node.type === 'group')
    return <input ref={ref} {...common} value={node.label ?? ''} placeholder="섹션 이름" onChange={(e) => store.updateNodes((n) => ({ ...n, label: e.target.value }), ids, false)} />;
  if (node.type === 'link')
    return (
      <div className="atlas-link-edit">
        <span>링크 주소</span>
        <input ref={ref} {...common} type="url" value={node.url} placeholder="https://" onChange={(e) => store.updateNodes((n) => ({ ...n, url: e.target.value.trim() }), ids, false)} />
      </div>
    );
  if (node.type !== 'text') return null;
  const plain = isPlain(node);
  return (
    <textarea
      ref={ref}
      {...common}
      rows={1}
      value={node.text}
      placeholder={plain ? HINT : '글을 쓰세요'}
      onChange={(e) => {
        const el = e.target;
        const value = el.value;
        const root = el.closest<HTMLElement>('.atlas-root')!;
        if (plain) return store.updateNodes((n) => refit(root, { ...n, text: value } as CanvasNode), ids, false);
        if (row) return store.updateNodes((n) => ({ ...n, text: value }) as CanvasNode, ids, false);
        // 글이 카드보다 길어지면 카드를 아래로 늘립니다.
        if (shaped) el.style.height = '0px';
        const need = el.scrollHeight + (shaped ? node.height - (el.parentElement?.clientHeight ?? node.height) + 24 : 28);
        store.updateNodes((n) => ({ ...n, text: value, height: need > n.height ? snapToGrid(need + 10) : n.height }) as CanvasNode, ids, false);
      }}
    />
  );
}

export function EdgeLabelEditor({ edge, store, onDone }: { edge: CanvasEdge; store: EditorStore; onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <input
      ref={ref}
      className="atlas-editing atlas-edge-input"
      value={edge.label ?? ''}
      placeholder="이름표"
      size={Math.max(4, (edge.label ?? '').length + 1)}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={onDone}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          onDone();
        }
      }}
      onChange={(e) => {
        const label = e.target.value;
        const doc = store.doc;
        store.preview({
          ...doc,
          edges: doc.edges.map((x) => {
            if (x.id !== edge.id) return x;
            const { label: _l, ...rest } = x;
            return label ? { ...rest, label } : rest;
          }),
        });
      }}
    />
  );
}
