import { useEffect, useState, type ReactNode } from 'react';
import { FONTS, LAYOUTS, LAYOUT_GAPS, cssColor, fontSizeOf, isInk, isPlain, type CanvasEdge, type CanvasNode, type EdgeStyle, type End, type FontName, type LayoutGap, type LayoutMode, type NodeStyle, type Point } from '@atlas/core';
import { Btn, Swatches } from './Chrome';
import { Icon } from './icons';

export type ShapeName = 'text' | 'card' | NonNullable<NodeStyle['shape']>;
export const SHAPES: { id: ShapeName; name: string; icon: ReactNode }[] = [
  { id: 'text', name: '테두리 없는 글', icon: <Icon.Text /> },
  { id: 'card', name: '카드', icon: <Icon.Card /> },
  { id: 'pill', name: '알약', icon: <Icon.Pill /> },
  { id: 'circle', name: '타원', icon: <Icon.Circle /> },
  { id: 'diamond', name: '마름모', icon: <Icon.Diamond /> },
  { id: 'note', name: '메모지', icon: <Icon.Note /> },
];
export const shapeOf = (n: CanvasNode): ShapeName => (isPlain(n) ? 'text' : (n.styleAttributes?.shape ?? 'card'));

export type LineLook = Pick<CanvasEdge, 'fromEnd' | 'toEnd' | 'styleAttributes'>;
export type LinePatch = { style?: Partial<EdgeStyle>; ends?: [End, End] };

/** 선 모양을 고르는 판. 도구 막대에서는 새로 긋는 선에, 선택 막대에서는 고른 선에 씁니다. */
export function LineOptions({ look, onChange, children }: { look: LineLook; onChange: (p: LinePatch) => void; children?: ReactNode }) {
  const s = look.styleAttributes ?? {};
  const ends = `${look.fromEnd ?? 'none'}-${look.toEnd ?? 'arrow'}`;
  const style = (style: Partial<EdgeStyle>) => onChange({ style });
  return (
    <div className="atlas-options">
      <Row name="모양">
        <Btn label="부드러운 곡선" active={!s.pathfindingMethod} onClick={() => style({ pathfindingMethod: undefined })}>
          <Icon.Curve />
        </Btn>
        <Btn label="직각" active={s.pathfindingMethod === 'square'} onClick={() => style({ pathfindingMethod: 'square' })}>
          <Icon.Elbow />
        </Btn>
        <Btn label="직선" active={s.pathfindingMethod === 'direct'} onClick={() => style({ pathfindingMethod: 'direct' })}>
          <Icon.Straight />
        </Btn>
      </Row>
      <Row name="선">
        <Btn label="실선" active={!s.path} onClick={() => style({ path: undefined })}>
          <Icon.Solid />
        </Btn>
        <Btn label="긴 점선" active={s.path === 'long-dashed' || s.path === 'short-dashed'} onClick={() => style({ path: 'long-dashed' })}>
          <Icon.Dashed />
        </Btn>
        <Btn label="점선" active={s.path === 'dotted'} onClick={() => style({ path: 'dotted' })}>
          <Icon.Dotted />
        </Btn>
        <Btn label="흐르는 선" active={!!s.flow} onClick={() => style({ flow: !s.flow })}>
          <Icon.Flow />
        </Btn>
      </Row>
      <Row name="굵기">
        <Btn label="가늘게" active={s.weight === 'thin'} onClick={() => style({ weight: 'thin' })}>
          <Icon.Thin />
        </Btn>
        <Btn label="보통" active={!s.weight} onClick={() => style({ weight: undefined })}>
          <Icon.Solid />
        </Btn>
        <Btn label="굵게" active={s.weight === 'bold'} onClick={() => style({ weight: 'bold' })}>
          <Icon.Bold />
        </Btn>
      </Row>
      <Row name="화살표">
        <Btn label="화살표 한쪽" active={ends === 'none-arrow'} onClick={() => onChange({ ends: ['none', 'arrow'] })}>
          <Icon.ArrowRight />
        </Btn>
        <Btn label="화살표 양쪽" active={ends === 'arrow-arrow'} onClick={() => onChange({ ends: ['arrow', 'arrow'] })}>
          <Icon.ArrowBoth />
        </Btn>
        <Btn label="화살표 없음" active={ends === 'none-none'} onClick={() => onChange({ ends: ['none', 'none'] })}>
          <Icon.Line />
        </Btn>
      </Row>
      {children}
    </div>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="atlas-options-row" role="group" aria-label={name}>
      <span>{name}</span>
      {children}
    </div>
  );
}

export function LayoutButtons({ onPick }: { onPick: (m: LayoutMode) => void }) {
  const icons: Record<LayoutMode, ReactNode> = { mindmap: <Icon.LayoutBoth />, right: <Icon.Tidy />, down: <Icon.LayoutDown />, radial: <Icon.LayoutRadial /> };
  return (
    <>
      {LAYOUTS.map((l) => (
        <Btn key={l.id} label={l.name} onClick={() => onPick(l.id)}>
          {icons[l.id]}
        </Btn>
      ))}
    </>
  );
}

export function GapButtons({ value, onPick }: { value: LayoutGap; onPick: (g: LayoutGap) => void }) {
  return (
    <Row name="간격">
      {LAYOUT_GAPS.map((g) => (
        <Btn key={g.id} label={`간격 ${g.name}`} active={value === g.id} onClick={() => onPick(g.id)}>
          {g.name}
        </Btn>
      ))}
    </Row>
  );
}

type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
/** 고른 것 위에 뜨는 막대. 자주 쓰는 것만 두고, 자세한 꾸밈은 속성 패널에 있습니다. */
export function SelectionBar(props: {
  at: Point;
  below: boolean;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  onColor: (c?: string) => void;
  onDelete: () => void;
  onEdit?: () => void;
  panel: boolean;
  onPanel: () => void;
  onMore: (at: Point) => void;
}) {
  const [open, setOpen] = useState(false);
  const items = [...props.nodes, ...props.edges];
  const key = items.map((i) => i.id).join();
  const color = colorOf(items);
  const lines = !props.nodes.length;
  useEffect(() => setOpen(false), [key]);
  return (
    <div className="atlas-selbar" data-ui data-below={props.below || undefined} style={{ left: props.at.x, top: props.at.y }} onPointerDown={(e) => e.stopPropagation()}>
      {open && (
        <div className="atlas-popover" data-side={props.below ? 'bottom' : 'top'}>
          <Swatches value={color} onPick={props.onColor} />
        </div>
      )}
      <div className="atlas-selbar-row">
        <button type="button" className="atlas-btn" aria-label="색" title="색 (⌥1부터 ⌥6)" data-active={open || undefined} onClick={() => setOpen(!open)}>
          <span className="atlas-dot" style={{ background: cssColor(color) ?? 'transparent' }} data-empty={!color || undefined} />
        </button>
        <Btn label="속성" shortcut="I" active={props.panel} onClick={props.onPanel}>
          <Icon.Sliders />
        </Btn>
        {props.onEdit && (
          <Btn label={lines ? '이름표 쓰기' : '고쳐 쓰기'} shortcut={lines ? 'Enter' : '⌘Enter'} onClick={props.onEdit}>
            <Icon.Pencil />
          </Btn>
        )}
        <Btn label="지우기" shortcut="Delete" onClick={props.onDelete}>
          <Icon.Trash />
        </Btn>
        <button
          type="button"
          className="atlas-btn"
          aria-label="더 보기"
          title="더 보기"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            props.onMore({ x: r.left, y: r.bottom + 8 });
          }}
        >
          <Icon.More />
        </button>
      </div>
    </div>
  );
}
const colorOf = (items: { color?: string }[]) => (items.length && items.every((i) => i.color === items[0].color) ? items[0].color : undefined);

/** 오른쪽 속성 패널. 고른 것에 맞는 꾸밈을 한곳에 펼쳐 둡니다. */
export function Inspector(props: {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  /** 정리할 가지가 있는지 */
  tidy: boolean;
  gap: LayoutGap;
  onGap: (g: LayoutGap) => void;
  onLayout: (m: LayoutMode) => void;
  onColor: (c?: string) => void;
  onAlign: (m: AlignMode) => void;
  onDistribute: (axis: 'x' | 'y') => void;
  onArrange: (axis: 'x' | 'y') => void;
  onLine: (p: LinePatch) => void;
  onLineEverywhere: () => void;
  onLineDefault: () => void;
  onSwap: () => void;
  onShape: (s: ShapeName) => void;
  onText: (patch: Partial<NodeStyle>) => void;
  onClose: () => void;
}) {
  const { nodes, edges } = props;
  const items = [...nodes, ...edges];
  const first = nodes.find((n) => n.type === 'text' && !isInk(n));
  const line = nodes.length ? undefined : edges[0];
  const name = nodes.length > 1 ? `카드 ${nodes.length}장` : nodes.length ? (nodes[0].type === 'group' ? '섹션' : '카드') : edges.length > 1 ? `연결선 ${edges.length}개` : line ? '연결선' : '속성';
  return (
    <aside className="atlas-inspector" data-ui aria-label="속성">
      <header>
        <strong>{name}</strong>
        <Btn label="속성 닫기" shortcut="I" onClick={props.onClose}>
          <Icon.Close />
        </Btn>
      </header>
      {!items.length && <p>카드나 연결선을 고르면 여기서 모양을 바꿀 수 있어요.</p>}
      {items.length > 0 && (
        <Part name="색">
          <Swatches value={colorOf(items)} onPick={props.onColor} />
        </Part>
      )}
      {first && (
        <Part name="모양">
          <div className="atlas-options-row">
            {SHAPES.map((s) => (
              <Btn key={s.id} label={s.name} active={shapeOf(first) === s.id} onClick={() => props.onShape(s.id)}>
                {s.icon}
              </Btn>
            ))}
          </div>
        </Part>
      )}
      {first && (
        <Part name="글">
          <TextOptions node={first} onChange={props.onText} />
        </Part>
      )}
      {nodes.length > 1 && (
        <Part name="정렬">
          <div className="atlas-popover-grid">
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
            <Btn label="가로 간격 같게" disabled={nodes.length < 3} onClick={() => props.onDistribute('x')}>
              <Icon.SpreadX />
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
            <Btn label="세로 간격 같게" disabled={nodes.length < 3} onClick={() => props.onDistribute('y')}>
              <Icon.SpreadY />
            </Btn>
          </div>
        </Part>
      )}
      {props.tidy && (
        <Part name="가지 정리">
          <div className="atlas-options">
            <Row name="방향">
              <LayoutButtons onPick={props.onLayout} />
            </Row>
            <GapButtons value={props.gap} onPick={props.onGap} />
          </div>
        </Part>
      )}
      {line && (
        <Part name="선">
          <LineOptions look={line} onChange={props.onLine}>
            <div className="atlas-options-foot">
              <button type="button" className="atlas-btn" onClick={props.onSwap}>
                <Icon.Swap />
                방향 바꾸기
              </button>
              <button type="button" className="atlas-btn" onClick={props.onLineEverywhere}>
                모든 선에 적용
              </button>
              <button type="button" className="atlas-btn" onClick={props.onLineDefault}>
                새 선도 이렇게
              </button>
            </div>
          </LineOptions>
        </Part>
      )}
    </aside>
  );
}

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section>
      <h3>{name}</h3>
      {children}
    </section>
  );
}

function TextOptions({ node, onChange }: { node: CanvasNode; onChange: (p: Partial<NodeStyle>) => void }) {
  const s = node.styleAttributes ?? {};
  const size = Math.round(fontSizeOf(node));
  return (
    <div className="atlas-options">
      <div className="atlas-fonts">
        {FONTS.map((f) => (
          <button key={f.name} type="button" data-active={s.font === f.id || undefined} data-font={f.id} onClick={() => onChange({ font: f.id as FontName | undefined, fontSize: undefined })}>
            {f.name}
          </button>
        ))}
      </div>
      <div className="atlas-options-row">
        <span>크기</span>
        <Btn label="작게" onClick={() => onChange({ fontSize: Math.max(8, Math.round(size / 1.2)) })}>
          <Icon.ZoomOut />
        </Btn>
        <output>{size}</output>
        <Btn label="크게" onClick={() => onChange({ fontSize: Math.min(300, Math.round(size * 1.2)) })}>
          <Icon.ZoomIn />
        </Btn>
      </div>
      <div className="atlas-options-row">
        <span>맞춤</span>
        <Btn label="왼쪽으로" active={!s.textAlign} onClick={() => onChange({ textAlign: undefined })}>
          <Icon.TextLeft />
        </Btn>
        <Btn label="가운데로" active={s.textAlign === 'center'} onClick={() => onChange({ textAlign: 'center' })}>
          <Icon.TextCenter />
        </Btn>
        <Btn label="오른쪽으로" active={s.textAlign === 'right'} onClick={() => onChange({ textAlign: 'right' })}>
          <Icon.TextRight />
        </Btn>
      </div>
    </div>
  );
}
