import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COLOR_NAMES, PRESET_COLORS, boundsOf, cssColor, nodeText, nodeTitle, type Camera, type CanvasEdge, type CanvasNode, type Point } from '@atlas/core';
import { Icon } from './icons';

export function Btn({
  label,
  onClick,
  active,
  disabled,
  children,
  shortcut,
  className,
}: {
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
  shortcut?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={'atlas-btn' + (className ? ' ' + className : '')}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      data-active={active || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Swatches({ value, onPick }: { value?: string; onPick: (color?: string) => void }) {
  const custom = useRef<HTMLInputElement>(null);
  const isCustom = !!value && !/^[1-6]$/.test(value);
  return (
    <div className="atlas-swatches" role="group" aria-label="색">
      <button type="button" className="atlas-swatch atlas-swatch--none" aria-label="색 없음" data-active={!value || undefined} onClick={() => onPick(undefined)} />
      {PRESET_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className="atlas-swatch"
          aria-label={COLOR_NAMES[c]}
          data-active={value === c || undefined}
          style={{ background: cssColor(c) }}
          onClick={() => onPick(c)}
        />
      ))}
      <label className="atlas-swatch atlas-swatch--custom" data-active={isCustom || undefined} aria-label="직접 고르기" style={isCustom ? { background: value } : undefined}>
        <input ref={custom} type="color" value={isCustom ? value : '#4f6bed'} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  );
}

/** 화면 아래 가운데의 도구 막대 */
export function Toolbar(props: {
  tool: 'select' | 'hand';
  setTool: (t: 'select' | 'hand') => void;
  onCard: () => void;
  onGroup: () => void;
  onImage: () => void;
  onLink: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  return (
    <div className="atlas-toolbar" data-ui>
      <Btn label="선택" shortcut="V" active={props.tool === 'select'} onClick={() => props.setTool('select')}>
        <Icon.Pointer />
      </Btn>
      <Btn label="화면 옮기기" shortcut="H 또는 스페이스" active={props.tool === 'hand'} onClick={() => props.setTool('hand')}>
        <Icon.Hand />
      </Btn>
      <span className="atlas-sep" />
      <Btn label="카드 추가" shortcut="N" onClick={props.onCard}>
        <Icon.Card />
      </Btn>
      <Btn label="그룹 만들기" shortcut="⌘G" onClick={props.onGroup}>
        <Icon.Group />
      </Btn>
      <Btn label="그림 넣기" onClick={props.onImage}>
        <Icon.Image />
      </Btn>
      <Btn label="링크 카드" onClick={props.onLink}>
        <Icon.Link />
      </Btn>
      <span className="atlas-sep" />
      <Btn label="실행 취소" shortcut="⌘Z" disabled={!props.canUndo} onClick={props.onUndo}>
        <Icon.Undo />
      </Btn>
      <Btn label="다시 실행" shortcut="⇧⌘Z" disabled={!props.canRedo} onClick={props.onRedo}>
        <Icon.Redo />
      </Btn>
    </div>
  );
}

export function ZoomControls(props: { k: number; onZoom: (f: number) => void; onFit: () => void; onReset: () => void; minimap: boolean; onMinimap: () => void }) {
  return (
    <div className="atlas-zoom" data-ui>
      <Btn label="축소" shortcut="⌘−" onClick={() => props.onZoom(1 / 1.25)}>
        <Icon.ZoomOut />
      </Btn>
      <button type="button" className="atlas-btn atlas-zoom-value" title="100%로 (⌘0)" onClick={props.onReset}>
        {Math.round(props.k * 100)}%
      </button>
      <Btn label="확대" shortcut="⌘+" onClick={() => props.onZoom(1.25)}>
        <Icon.ZoomIn />
      </Btn>
      <Btn label="전체 보기" shortcut="⇧1" onClick={props.onFit}>
        <Icon.Fit />
      </Btn>
      <Btn label="미니맵" active={props.minimap} onClick={props.onMinimap} className="atlas-hide-narrow">
        <Icon.Map />
      </Btn>
    </div>
  );
}

type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** 고른 것 위에 뜨는 막대 */
export function SelectionBar(props: {
  at: Point;
  below: boolean;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  onColor: (c?: string) => void;
  onDelete: () => void;
  onEdit?: () => void;
  onGroup?: () => void;
  onUngroup?: () => void;
  onAlign: (m: AlignMode) => void;
  onDistribute: (axis: 'x' | 'y') => void;
  onArrange: (axis: 'x' | 'y') => void;
  onEnds: (from: 'none' | 'arrow', to: 'none' | 'arrow') => void;
  onSwap: () => void;
  onDuplicate: () => void;
}) {
  const [panel, setPanel] = useState<'color' | 'align'>();
  const { nodes, edges } = props;
  const items = [...nodes, ...edges];
  const color = items.length && items.every((i) => i.color === items[0].color) ? items[0].color : undefined;
  const edge = !nodes.length && edges.length === 1 ? edges[0] : undefined;
  const ends = edge ? `${edge.fromEnd ?? 'none'}-${edge.toEnd ?? 'arrow'}` : '';
  useEffect(() => setPanel(undefined), [items.length]);
  return (
    <div className="atlas-selbar" data-ui data-below={props.below || undefined} style={{ left: props.at.x, top: props.at.y }} onPointerDown={(e) => e.stopPropagation()}>
      {panel === 'color' && (
        <div className="atlas-popover">
          <Swatches value={color} onPick={props.onColor} />
        </div>
      )}
      {panel === 'align' && (
        <div className="atlas-popover atlas-popover--grid">
          <Btn label="왼쪽 맞춤" onClick={() => props.onAlign('left')}>
            <Icon.AlignLeft />
          </Btn>
          <Btn label="가로 가운데 맞춤" onClick={() => props.onAlign('center')}>
            <Icon.AlignCenter />
          </Btn>
          <Btn label="오른쪽 맞춤" onClick={() => props.onAlign('right')}>
            <Icon.AlignRight />
          </Btn>
          <Btn label="가로로 한 줄" onClick={() => props.onArrange('x')}>
            <Icon.Row />
          </Btn>
          <Btn label="위 맞춤" onClick={() => props.onAlign('top')}>
            <Icon.AlignTop />
          </Btn>
          <Btn label="세로 가운데 맞춤" onClick={() => props.onAlign('middle')}>
            <Icon.AlignMiddle />
          </Btn>
          <Btn label="아래 맞춤" onClick={() => props.onAlign('bottom')}>
            <Icon.AlignBottom />
          </Btn>
          <Btn label="세로로 한 줄" onClick={() => props.onArrange('y')}>
            <Icon.Column />
          </Btn>
          <Btn label="가로 간격 같게" disabled={nodes.length < 3} onClick={() => props.onDistribute('x')}>
            <Icon.SpreadX />
          </Btn>
          <Btn label="세로 간격 같게" disabled={nodes.length < 3} onClick={() => props.onDistribute('y')}>
            <Icon.SpreadY />
          </Btn>
        </div>
      )}
      <div className="atlas-selbar-row">
        <button type="button" className="atlas-btn" aria-label="색" title="색 (⌥1부터 ⌥6)" data-active={panel === 'color' || undefined} onClick={() => setPanel(panel === 'color' ? undefined : 'color')}>
          <span className="atlas-dot" style={{ background: cssColor(color) ?? 'transparent' }} data-empty={!color || undefined} />
        </button>
        {edge && (
          <>
            <span className="atlas-sep" />
            <Btn label="화살표 한쪽" active={ends === 'none-arrow'} onClick={() => props.onEnds('none', 'arrow')}>
              <Icon.ArrowRight />
            </Btn>
            <Btn label="화살표 양쪽" active={ends === 'arrow-arrow'} onClick={() => props.onEnds('arrow', 'arrow')}>
              <Icon.ArrowBoth />
            </Btn>
            <Btn label="화살표 없음" active={ends === 'none-none'} onClick={() => props.onEnds('none', 'none')}>
              <Icon.Line />
            </Btn>
            <Btn label="방향 바꾸기" onClick={props.onSwap}>
              <Icon.Swap />
            </Btn>
          </>
        )}
        {nodes.length > 1 && (
          <Btn label="정렬" active={panel === 'align'} onClick={() => setPanel(panel === 'align' ? undefined : 'align')}>
            <Icon.AlignLeft />
          </Btn>
        )}
        {props.onGroup && (
          <Btn label="그룹으로 묶기" shortcut="⌘G" onClick={props.onGroup}>
            <Icon.Group />
          </Btn>
        )}
        {props.onUngroup && (
          <Btn label="그룹 풀기" shortcut="⇧⌘G" onClick={props.onUngroup}>
            <Icon.Ungroup />
          </Btn>
        )}
        {props.onEdit && (
          <Btn label={edge ? '이름표 쓰기' : '고쳐 쓰기'} shortcut="Enter" onClick={props.onEdit}>
            <Icon.Pencil />
          </Btn>
        )}
        {nodes.length > 0 && (
          <Btn label="복제" shortcut="⌘D" onClick={props.onDuplicate}>
            <Icon.Copy />
          </Btn>
        )}
        <Btn label="지우기" shortcut="Delete" onClick={props.onDelete}>
          <Icon.Trash />
        </Btn>
      </div>
    </div>
  );
}

/** 오른쪽 아래의 작은 지도. 누르거나 끌면 그 자리로 갑니다. */
export function Minimap({ nodes, cam, view, onJump }: { nodes: readonly CanvasNode[]; cam: Camera; view: { width: number; height: number }; onJump: (p: Point) => void }) {
  const W = 200,
    H = 130;
  const visible = { x: -cam.x / cam.k, y: -cam.y / cam.k, width: view.width / cam.k, height: view.height / cam.k };
  const all = boundsOf([...nodes, visible])!;
  const pad = Math.max(all.width, all.height) * 0.05;
  const box = { x: all.x - pad, y: all.y - pad, width: all.width + pad * 2, height: all.height + pad * 2 };
  const scale = Math.min(W / box.width, H / box.height);
  const ox = (W - box.width * scale) / 2 - box.x * scale,
    oy = (H - box.height * scale) / 2 - box.y * scale;
  const dragging = useRef(false);
  const jump = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onJump({ x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale });
  };
  return (
    <svg
      className="atlas-minimap atlas-hide-narrow"
      data-ui
      width={W}
      height={H}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        jump(e);
      }}
      onPointerMove={(e) => dragging.current && jump(e)}
      onPointerUp={() => (dragging.current = false)}
    >
      {nodes.map((n) => (
        <rect
          key={n.id}
          x={n.x * scale + ox}
          y={n.y * scale + oy}
          width={Math.max(1.5, n.width * scale)}
          height={Math.max(1.5, n.height * scale)}
          rx={n.type === 'group' ? 3 : 1.5}
          className={n.type === 'group' ? 'atlas-mini-group' : 'atlas-mini-card'}
          style={n.color ? { fill: cssColor(n.color) } : undefined}
        />
      ))}
      <rect className="atlas-mini-view" x={visible.x * scale + ox} y={visible.y * scale + oy} width={visible.width * scale} height={visible.height * scale} rx={3} />
    </svg>
  );
}

/** ⌘K로 여는 카드 찾기 */
export function SearchPalette({ nodes, onPick, onClose }: { nodes: readonly CanvasNode[]; onPick: (n: CanvasNode) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = nodes
      .filter((n) => {
        const text = nodeText(n).toLowerCase();
        return words.every((w) => text.includes(w));
      })
      .sort((a, b) => a.y - b.y || a.x - b.x);
    return list.slice(0, 50);
  }, [nodes, q]);
  useEffect(() => setI(0), [q]);
  const snippet = (n: CanvasNode) => {
    const text = nodeText(n).replace(/\s+/g, ' ');
    const w = q.trim().toLowerCase().split(/\s+/)[0];
    if (!w) return '';
    const at = text.toLowerCase().indexOf(w);
    return at > 30 ? '…' + text.slice(at - 20, at + 60) : text.slice(0, 80);
  };
  return (
    <div className="atlas-overlay" data-ui onPointerDown={onClose}>
      <div className="atlas-palette" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atlas-palette-input">
          <Icon.Search />
          <input
            autoFocus
            placeholder="카드 찾기"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setI((x) => Math.min(results.length - 1, x + 1));
              else if (e.key === 'ArrowUp') setI((x) => Math.max(0, x - 1));
              else if (e.key === 'Enter' && results[i]) onPick(results[i]);
              else if (e.key === 'Escape') onClose();
              else return;
              e.preventDefault();
            }}
          />
        </div>
        <ul className="atlas-palette-list">
          {results.map((n, idx) => (
            <li key={n.id}>
              <button type="button" data-active={idx === i || undefined} onMouseEnter={() => setI(idx)} onClick={() => onPick(n)}>
                <span className="atlas-dot" style={{ background: cssColor(n.color) ?? 'transparent' }} data-empty={!n.color || undefined} />
                <span className="atlas-palette-title">{nodeTitle(n)}</span>
                {q && <span className="atlas-palette-snippet">{snippet(n)}</span>}
              </button>
            </li>
          ))}
          {!results.length && <li className="atlas-palette-empty">맞는 카드가 없어요.</li>}
        </ul>
      </div>
    </div>
  );
}

const KEYS: [string, string][] = [
  ['빈 곳 두 번 누르기', '새 카드'],
  ['카드 두 번 누르기 또는 Enter', '고쳐 쓰기'],
  ['카드 옆 동그라미 끌기', '연결하기 (빈 곳에 놓으면 새 카드)'],
  ['Tab', '오른쪽에 이어진 카드 만들기'],
  ['⌘G / ⇧⌘G', '그룹으로 묶기 / 풀기'],
  ['⌘C ⌘X ⌘V ⌘D', '복사, 잘라내기, 붙여넣기, 복제'],
  ['⌘Z / ⇧⌘Z', '실행 취소 / 다시 실행'],
  ['⌘A', '모두 고르기'],
  ['방향키', '고른 카드 옮기기 (⇧는 크게)'],
  ['⌥1부터 ⌥6, ⌥0', '색 바꾸기, 색 없애기'],
  ['스페이스 끌기, 휠', '화면 옮기기'],
  ['⌘휠, 핀치', '확대와 축소'],
  ['⇧1 / ⇧2', '전체 보기 / 고른 카드 보기'],
  ['⌘K', '카드 찾기'],
  ['⌥ 누르고 끌기', '격자와 자석 끄고 옮기기'],
];

export function HelpSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="atlas-overlay" data-ui onPointerDown={onClose}>
      <div className="atlas-help" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atlas-help-head">
          <strong>단축키와 조작</strong>
          <Btn label="닫기" onClick={onClose}>
            <Icon.Close />
          </Btn>
        </div>
        <dl>
          {KEYS.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="atlas-help-touch">휴대폰과 태블릿에서는 한 손가락으로 화면을 옮기고, 두 손가락으로 확대합니다. 카드를 길게 누르면 여러 장을 함께 고를 수 있고, 빈 곳을 길게 누른 채 끌면 영역으로 고릅니다.</p>
      </div>
    </div>
  );
}
