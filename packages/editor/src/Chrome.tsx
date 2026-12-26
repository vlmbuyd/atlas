import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COLOR_NAMES, PRESET_COLORS, boundsOf, cssColor, nodeText, nodeTitle, type Camera, type CanvasNode, type LayoutGap, type LayoutMode, type Point } from '@atlas/core';
import { Icon } from './icons';
import type { Command } from './Menu';
import { GapButtons, LayoutButtons, LineOptions, SHAPES, type LineLook, type LinePatch, type ShapeName } from './Panels';
import type { Tool } from './store';

export type Pen = { color?: string; size: number };

const APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** 맥 기호로 적은 단축키를 윈도우와 리눅스에서는 그쪽 이름으로 보여 줍니다. */
export const keyName = (k: string) => (APPLE ? k : k.replace(/⌥⌘/g, 'Ctrl+Alt+').replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+').replace(/⌥ ?/g, 'Alt+').replace(/\+ /g, ' '));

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
      title={shortcut ? `${label} (${keyName(shortcut)})` : label}
      data-active={active || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Swatches({ value, onPick, presets }: { value?: string; onPick: (color?: string) => void; /** 미리 정한 색만 보여 줍니다. */ presets?: boolean }) {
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
      {!presets && (
        <label className="atlas-swatch atlas-swatch--custom" data-active={isCustom || undefined} aria-label="직접 고르기" style={isCustom ? { background: value } : undefined}>
          <input ref={custom} type="color" value={isCustom ? value : '#4f6bed'} onChange={(e) => onPick(e.target.value)} />
        </label>
      )}
    </div>
  );
}

/** 화면 아래 가운데의 도구 막대 */
export function Toolbar(props: {
  tool: Tool;
  setTool: (t: Tool) => void;
  onShape: (s: ShapeName) => void;
  onGroup: () => void;
  onImage: () => void;
  onLink: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  line: LineLook;
  onLine: (p: LinePatch) => void;
  onLineEverywhere: () => void;
  onLayout: (m: LayoutMode) => void;
  gap: LayoutGap;
  setGap: (g: LayoutGap) => void;
  onColorBranches: () => void;
  onOutline: () => void;
  pen: Pen;
  setPen: (p: Partial<Pen>) => void;
}) {
  const [open, setOpen] = useState<'shape' | 'line' | 'tidy'>();
  const ref = useRef<HTMLDivElement>(null);
  const { tool } = props;
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(undefined);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  useEffect(() => setOpen(undefined), [tool]);
  const toggle = (p: 'shape' | 'line' | 'tidy') => setOpen(open === p ? undefined : p);
  const pick = (run: () => void) => () => {
    setOpen(undefined);
    run();
  };
  return (
    <div className="atlas-dock" data-ui ref={ref}>
      {open && (
        <div className="atlas-popover" key={open}>
          {open === 'shape' &&
            SHAPES.map((s) => (
              <Btn key={s.id} label={s.name} onClick={pick(() => props.onShape(s.id))}>
                {s.icon}
              </Btn>
            ))}
          {open === 'line' && (
            <LineOptions look={props.line} onChange={props.onLine}>
              <div className="atlas-options-foot">
                <span>새로 긋는 선의 모양</span>
                <button type="button" className="atlas-btn" onClick={pick(props.onLineEverywhere)}>
                  지금 있는 선에도 적용
                </button>
              </div>
            </LineOptions>
          )}
          {open === 'tidy' && (
            <div className="atlas-options">
              <div className="atlas-options-row">
                <span>정리</span>
                <LayoutButtons onPick={(m) => pick(() => props.onLayout(m))()} />
              </div>
              <GapButtons value={props.gap} onPick={props.setGap} />
              <div className="atlas-options-foot">
                <button type="button" className="atlas-btn" onClick={pick(props.onColorBranches)}>
                  가지마다 색 입히기
                </button>
                <button type="button" className="atlas-btn" onClick={pick(props.onOutline)}>
                  목록으로 지도 만들기
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {tool === 'pen' && !open && (
        <div className="atlas-popover">
          <Swatches value={props.pen.color} onPick={(color) => props.setPen({ color })} />
          <span className="atlas-sep" />
          {[2, 4, 8].map((n) => (
            <Btn key={n} label={`굵기 ${n}`} active={props.pen.size === n} onClick={() => props.setPen({ size: n })}>
              <span className="atlas-pen-dot" style={{ width: n + 3, height: n + 3 }} />
            </Btn>
          ))}
        </div>
      )}
      <div className="atlas-toolbar">
        <Btn label="선택" shortcut="V" active={tool === 'select'} onClick={() => props.setTool('select')}>
          <Icon.Pointer />
        </Btn>
        <Btn label="화면 옮기기" shortcut="H 또는 스페이스" active={tool === 'hand'} onClick={() => props.setTool('hand')}>
          <Icon.Hand />
        </Btn>
        <span className="atlas-sep" />
        <Btn label="바로 쓰기" shortcut="T" active={tool === 'text'} onClick={() => props.setTool(tool === 'text' ? 'select' : 'text')}>
          <Icon.Text />
        </Btn>
        <Btn label="카드 추가" shortcut="N" onClick={() => props.onShape('card')}>
          <Icon.Card />
        </Btn>
        <Btn label="도형" active={open === 'shape'} onClick={() => toggle('shape')}>
          <Icon.Shapes />
        </Btn>
        <Btn label="펜" shortcut="P" active={tool === 'pen'} onClick={() => props.setTool(tool === 'pen' ? 'select' : 'pen')}>
          <Icon.Pen />
        </Btn>
        <Btn label="그림 넣기" onClick={props.onImage}>
          <Icon.Image />
        </Btn>
        <Btn label="링크 카드" onClick={props.onLink}>
          <Icon.Link />
        </Btn>
        <Btn label="섹션" shortcut="S" active={tool === 'section'} onClick={props.onGroup}>
          <Icon.Group />
        </Btn>
        <span className="atlas-sep" />
        <Btn label="선 모양" active={open === 'line'} onClick={() => toggle('line')}>
          {props.line.styleAttributes?.pathfindingMethod === 'square' ? <Icon.Elbow /> : props.line.styleAttributes?.pathfindingMethod === 'direct' ? <Icon.Straight /> : <Icon.Curve />}
        </Btn>
        <Btn label="자동 정리" active={open === 'tidy'} onClick={() => toggle('tidy')}>
          <Icon.Tidy />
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

export function ZoomControls(props: { k: number; onZoom: (f: number) => void; onFit: () => void; onReset: () => void; minimap: boolean; onMinimap: () => void }) {
  return (
    <div className="atlas-zoom" data-ui>
      <Btn label="축소" shortcut="⌘−" onClick={() => props.onZoom(1 / 1.25)}>
        <Icon.ZoomOut />
      </Btn>
      <button type="button" className="atlas-btn atlas-zoom-value" title={`100%로 (${keyName('⌘0')})`} onClick={props.onReset}>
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

/** ⌘K로 여는 찾기. 카드와 명령을 함께 찾습니다. */
export function SearchPalette({ nodes, commands, onPick, onClose }: { nodes: readonly CanvasNode[]; commands: Command[]; onPick: (n: CanvasNode, q: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = nodes
      .filter((n) => {
        const text = nodeText(n).toLowerCase();
        return !(n.type === 'text' && n.ink) && words.every((w) => text.includes(w));
      })
      .sort((a, b) => a.y - b.y || a.x - b.x);
    const cmds = commands.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
    // 찾는 말이 없을 때는 할 수 있는 일을 먼저 보여 줍니다.
    return words.length ? [...list.slice(0, 40), ...cmds] : [...cmds, ...list.slice(0, 40)];
  }, [nodes, commands, q]);
  const choose = (r: CanvasNode | Command) => {
    if ('run' in r && typeof r.run === 'function') {
      onClose();
      r.run();
    } else onPick(r as CanvasNode, q.trim());
  };
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // 요즘 브라우저의 scrollIntoView는 값을 돌려줘서, 정리 함수로 오해받지 않게 묶어 둡니다.
    listRef.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [i]);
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
            placeholder="카드나 할 일 찾기"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setI((x) => Math.min(results.length - 1, x + 1));
              else if (e.key === 'ArrowUp') setI((x) => Math.max(0, x - 1));
              else if (e.key === 'Enter' && results[i] && !e.nativeEvent.isComposing) choose(results[i]);
              else if (e.key === 'Escape') onClose();
              else return;
              e.preventDefault();
            }}
          />
        </div>
        <ul className="atlas-palette-list" ref={listRef}>
          {results.map((n, idx) => (
            <li key={n.id}>
              <button type="button" data-active={idx === i || undefined} onMouseMove={() => setI(idx)} onClick={() => choose(n)}>
                {'run' in n && typeof n.run === 'function' ? (
                  <>
                    <Icon.Spark />
                    <span className="atlas-palette-title">
                      {(n as Command).name}
                      {(n as Command).hint && <kbd>{keyName((n as Command).hint!)}</kbd>}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="atlas-dot" style={{ background: cssColor((n as CanvasNode).color) ?? 'transparent' }} data-empty={!(n as CanvasNode).color || undefined} />
                    <span className="atlas-palette-title">{nodeTitle(n as CanvasNode)}</span>
                    {q && <span className="atlas-palette-snippet">{snippet(n as CanvasNode)}</span>}
                  </>
                )}
              </button>
            </li>
          ))}
          {!results.length && <li className="atlas-palette-empty">맞는 것이 없어요.</li>}
        </ul>
      </div>
    </div>
  );
}

export type Find = { q: string; to: string; replacing: boolean };

/** ⌘F로 여는 막대. 찾은 카드를 차례로 보고, 글을 바꿉니다. */
export function FindBar(props: {
  find: Find;
  onChange: (p: Partial<Find>) => void;
  /** 지금 보는 카드가 몇 번째인지. 없으면 -1 */
  at: number;
  total: number;
  /** 올릴 때마다 찾는 칸에 초점을 줍니다. 0이면 주지 않습니다. */
  focus: number;
  canReplace: boolean;
  onStep: (by: 1 | -1) => void;
  onReplace: (all: boolean) => void;
  onClose: () => void;
}) {
  const { find, at, total } = props;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.focus) input.current?.select();
  }, [props.focus]);
  return (
    <div
      className="atlas-find"
      data-ui
      role="search"
      onKeyDown={(e) => {
        // 단추를 누르는 Enter와 스페이스가 캔버스의 단축키로 넘어가지 않게 합니다. 나머지 키는 편집기가 받습니다.
        if (['Escape', 'Enter', ' '].includes(e.key)) e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        const field = e.target instanceof HTMLInputElement;
        if (e.key === 'Escape') props.onClose();
        else if (e.key === 'Enter' && e.target === input.current) props.onStep(e.shiftKey ? -1 : 1);
        else if (e.key === 'Enter' && field) props.onReplace(false);
        else if ((e.metaKey || e.ctrlKey) && e.code === 'KeyF') {
          e.stopPropagation();
          input.current?.select();
        } else return;
        e.preventDefault();
      }}
    >
      <div>
        <Icon.Search />
        <input ref={input} aria-label="찾을 글" placeholder="카드에서 찾기" value={find.q} onChange={(e) => props.onChange({ q: e.target.value })} />
        <output>{find.q.trim() ? (total ? `${Math.max(0, at) + 1} / ${total}` : '없음') : ''}</output>
        <Btn label="이전" shortcut="⇧Enter" disabled={!total} onClick={() => props.onStep(-1)}>
          <Icon.Left />
        </Btn>
        <Btn label="다음" shortcut="Enter" disabled={!total} onClick={() => props.onStep(1)}>
          <Icon.Right />
        </Btn>
        <Btn label="글 바꾸기" active={find.replacing} onClick={() => props.onChange({ replacing: !find.replacing })}>
          <Icon.Swap />
        </Btn>
        <Btn label="닫기" shortcut="Esc" onClick={props.onClose}>
          <Icon.Close />
        </Btn>
      </div>
      {find.replacing && (
        <div>
          <Icon.Pencil />
          <input aria-label="바꿀 글" placeholder="바꿀 글" value={find.to} onChange={(e) => props.onChange({ to: e.target.value })} />
          <Btn label="이 카드에서 바꾸기" disabled={at < 0 || !props.canReplace} onClick={() => props.onReplace(false)}>
            바꾸기
          </Btn>
          <Btn label="찾은 카드 모두에서 바꾸기" disabled={!total} onClick={() => props.onReplace(true)}>
            모두
          </Btn>
        </div>
      )}
    </div>
  );
}

const KEYS: [string, string][] = [
  ['빈 곳 두 번 누르기, T', '그 자리에 바로 쓰기'],
  ['N', '새 카드'],
  ['P', '펜으로 그리기'],
  ['두 번 누르기, ⌘Enter', '고쳐 쓰기. 다 쓰면 다시 ⌘Enter'],
  ['Tab', '이어진 카드 만들기 (쓰는 중에도 됩니다)'],
  ['Enter', '나란한 카드 만들기. 이어진 데가 없는 카드는 고쳐 쓰기'],
  ['카드 옆 동그라미 끌기', '연결하기. 빈 곳에 놓으면 새 카드'],
  ['선을 고르고 끝점 끌기', '다른 카드로 다시 잇기'],
  ['오른쪽 버튼', '할 수 있는 일 모두 보기'],
  ['⌘K', '카드와 할 일 찾기'],
  ['⌘F', '카드의 글을 찾아 차례로 보기, 바꾸기'],
  ['⌥., 카드 옆 −', '가지 접기와 펼치기'],
  ['⌘1 / ⌘2', '캔버스 보기 / 개요 보기'],
  ['개요에서 방향키', '위아래 줄 고르기, 왼쪽은 접기, 오른쪽은 펼치기'],
  ['F', '고른 가지만 보기. Esc를 누르면 모두 보기'],
  ['I', '속성 패널 열고 닫기. 모양, 글꼴, 선, 정렬'],
  ['⌘] / ⌘[', '맨 앞으로 / 맨 뒤로'],
  ['⌥⌘C / ⌥⌘V', '꾸밈만 복사 / 붙이기'],
  ['⌥1부터 ⌥6, ⌥0', '색 바꾸기, 색 없애기'],
  ['S', '끌어서 섹션 그리기'],
  ['⌘G / ⇧⌘G', '고른 카드를 섹션으로 묶기 / 풀기'],
  ['⌘C, ⌘X, ⌘V, ⌘D', '복사, 잘라내기, 붙여넣기, 복제'],
  ['⌘Z / ⇧⌘Z', '실행 취소 / 다시 실행'],
  ['방향키', '고른 카드 옮기기 (Shift는 크게)'],
  ['스페이스 끌기, 휠', '화면 옮기기'],
  ['⌘휠, 핀치', '확대와 축소'],
  ['⇧1 / ⇧2', '전체 보기 / 고른 카드 보기'],
  ['⌥끌기', '격자와 자석 끄고 옮기기'],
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
              <dt>{keyName(k)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="atlas-help-touch">휴대폰과 태블릿에서는 한 손가락으로 화면을 옮기고, 두 손가락으로 확대합니다. 카드를 길게 누르면 여러 장을 함께 고를 수 있고, 빈 곳을 길게 누른 채 끌면 영역으로 고릅니다.</p>
      </div>
    </div>
  );
}

/** 들여 쓴 목록을 붙여 넣으면 지도로 바꿉니다. */
export function OutlineDialog({ onMake, onClose }: { onMake: (text: string) => boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <div className="atlas-overlay" data-ui onPointerDown={onClose}>
      <form
        className="atlas-help atlas-outline"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (onMake(text)) onClose();
          else setBad(true);
        }}
      >
        <div className="atlas-help-head">
          <strong>목록으로 지도 만들기</strong>
          <Btn label="닫기" onClick={onClose}>
            <Icon.Close />
          </Btn>
        </div>
        <textarea
          autoFocus
          value={text}
          rows={10}
          placeholder={'- HTTP\n  - TCP 연결\n    - 3-way 핸드셰이크\n  - 캐시\n    - Cache-Control'}
          onChange={(e) => {
            setText(e.target.value);
            setBad(false);
          }}
        />
        {bad && <p role="alert">두 줄이 넘는 목록이나 제목이 있어야 지도로 만들 수 있어요.</p>}
        <button type="submit" className="atlas-btn atlas-btn--main" disabled={!text.trim()}>
          지도 만들기
        </button>
      </form>
    </div>
  );
}

/** 발표 중에 아래에 뜨는 작은 막대 */
export function PresentBar({ i, total, onGo, onEnd }: { i: number; total: number; onGo: (i: number) => void; onEnd: () => void }) {
  return (
    <div className="atlas-present" data-ui>
      <Btn label="앞으로" shortcut="←" disabled={i <= 0} onClick={() => onGo(i - 1)}>
        <Icon.Left />
      </Btn>
      <output>
        {i + 1} / {total}
      </output>
      <Btn label="다음" shortcut="→" disabled={i >= total - 1} onClick={() => onGo(i + 1)}>
        <Icon.Right />
      </Btn>
      <span className="atlas-sep" />
      <button type="button" className="atlas-btn" onClick={onEnd}>
        끝내기
      </button>
    </div>
  );
}
