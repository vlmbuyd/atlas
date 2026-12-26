import { useEffect, useRef, type ReactNode } from 'react';
import { cssColor, outlineText, type CanvasNode, type OutlineRow, type Point } from '@atlas/core';
import { Btn } from './Chrome';
import { Icon } from './icons';

/** 캔버스와 같은 문서를 들여 쓴 줄로 보여 줍니다. 키보드는 편집기가 한곳에서 받습니다. */
export function OutlineView(props: {
  rows: readonly OutlineRow[];
  selected: ReadonlySet<string>;
  lit?: ReadonlySet<string>;
  editingId?: string;
  editor: (n: CanvasNode) => ReactNode;
  onSelect: (id: string, more: boolean) => void;
  onEdit: (id: string) => void;
  onFold: (id: string) => void;
  onChild: (n: CanvasNode) => void;
  onSibling: (n: CanvasNode) => void;
  onNew: () => void;
  onMore: (at: Point) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  const { rows, selected, editingId } = props;
  const list = useRef<HTMLUListElement>(null);
  const single = selected.size === 1 ? [...selected][0] : undefined;
  useEffect(() => {
    if (single) list.current?.querySelector(`[data-row="${CSS.escape(single)}"]:not([data-ref])`)?.scrollIntoView({ block: 'nearest' });
  }, [single, editingId]);
  return (
    <div
      className="atlas-list"
      data-ui
      // 줄이나 빈 곳을 눌러도 초점은 편집기에 남겨서 단축키가 이어지게 합니다.
      onMouseDown={(e) => !(e.target as HTMLElement).closest('.atlas-editing') && !editingId && e.preventDefault()}
    >
      <div className="atlas-list-scroll">
        <ul ref={list} role="tree" aria-label="개요" aria-multiselectable="true">
          {rows.map((r) => {
            const id = r.node.id;
            const picked = selected.has(id) && !r.ref;
            const editing = id === editingId && !r.ref;
            const { title, more } = outlineText(r.node);
            return (
              <li
                key={r.key}
                role="treeitem"
                aria-level={r.depth + 1}
                aria-selected={picked}
                aria-expanded={r.kids ? !r.hidden : undefined}
                className="atlas-row"
                data-row={id}
                data-ref={r.ref || undefined}
                data-selected={picked || undefined}
                data-dim={(props.lit && !props.lit.has(id)) || undefined}
                style={{ '--depth': r.depth, '--atlas-card': cssColor(r.node.color) } as React.CSSProperties}
                title={r.ref ? '다른 곳에 있는 카드예요. 누르면 그 줄로 갑니다.' : undefined}
                onClick={(e) => !editing && props.onSelect(id, !r.ref && (e.shiftKey || e.metaKey || e.ctrlKey))}
                onDoubleClick={() => !editing && !r.ref && props.onEdit(id)}
              >
                {r.kids ? (
                  <button
                    type="button"
                    className="atlas-row-fold"
                    tabIndex={-1}
                    data-folded={!!r.hidden || undefined}
                    aria-label={r.hidden ? '펼치기' : '접기'}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onFold(id);
                    }}
                  >
                    <svg viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M3 4.5 6 8l3-3.5" />
                    </svg>
                  </button>
                ) : (
                  <span className="atlas-row-dot" aria-hidden="true">
                    {r.ref ? '↗' : ''}
                  </span>
                )}
                <div className="atlas-row-text">
                  {r.label && <span className="atlas-row-label">{r.label}</span>}
                  {editing ? (
                    props.editor(r.node)
                  ) : (
                    <>
                      <span className="atlas-row-title">{title}</span>
                      {more && <span className="atlas-row-more">{more}</span>}
                    </>
                  )}
                </div>
                {r.hidden > 0 && <span className="atlas-row-count">{r.hidden}</span>}
                {picked && single && !editing && (
                  <div className="atlas-row-tools" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                    {r.node.type !== 'group' && (
                      <Btn label="아래로 이어진 줄 만들기" shortcut="Tab" onClick={() => props.onChild(r.node)}>
                        + 하위
                      </Btn>
                    )}
                    <Btn label="나란한 줄 만들기" shortcut="Enter" onClick={() => props.onSibling(r.node)}>
                      + 나란히
                    </Btn>
                    <button
                      type="button"
                      className="atlas-btn"
                      aria-label="더 보기"
                      title="더 보기"
                      onClick={(e) => {
                        const b = e.currentTarget.getBoundingClientRect();
                        props.onMore({ x: b.left, y: b.bottom + 6 });
                      }}
                    >
                      <Icon.More />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!rows.length && <p>아직 카드가 없어요. Enter를 누르면 첫 줄을 씁니다.</p>}
      </div>
      <div className="atlas-list-foot">
        <Btn label="새 줄 쓰기" onClick={props.onNew}>
          <Icon.Plus />새 줄
        </Btn>
        <span className="atlas-sep" />
        <Btn label="실행 취소" shortcut="⌘Z" disabled={!props.canUndo} onClick={props.onUndo}>
          <Icon.Undo />
        </Btn>
        <Btn label="다시 실행" shortcut="⇧⌘Z" disabled={!props.canRedo} onClick={props.onRedo}>
          <Icon.Redo />
        </Btn>
      </div>
    </div>
  );
}
