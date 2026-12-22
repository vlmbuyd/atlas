import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Point } from '@atlas/core';
import { keyName } from './Chrome';

/** 메뉴와 ⌘K에서 함께 쓰는 명령 */
export type Command = { id: string; name: string; hint?: string; run: () => void; danger?: boolean };
export type MenuItem = Command | 'line' | { row: ReactNode; id: string; name: string };

export function ContextMenu({ at, items, onClose }: { at: Point; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent?.getBoundingClientRect();
    if (!el || !box) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    setPos({ x: Math.max(8, Math.min(at.x - box.left, box.width - w - 8)), y: Math.max(8, Math.min(at.y - box.top, box.height - h - 8)) });
    el.querySelector('button')?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, { capture: true, passive: true });
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="atlas-menu"
      data-ui
      role="menu"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        const all = [...ref.current!.querySelectorAll('button')];
        const i = all.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'Escape') onClose();
        else if (e.key === 'ArrowDown') all[(i + 1) % all.length]?.focus();
        else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length]?.focus();
        else return;
        e.preventDefault();
      }}
    >
      {items.map((item, i) =>
        item === 'line' ? (
          <hr key={i} />
        ) : 'row' in item ? (
          <div key={item.id} className="atlas-menu-row" onClick={onClose}>
            <span>{item.name}</span>
            {item.row}
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            data-danger={item.danger || undefined}
            onClick={() => {
              onClose();
              item.run();
            }}
          >
            <span>{item.name}</span>
            {item.hint && <kbd>{keyName(item.hint)}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
