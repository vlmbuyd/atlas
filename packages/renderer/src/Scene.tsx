import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { bestSides, contains, cssColor, diagramInsets, fontSizeOf, handArrow, handCorner, handPath, isPlain, renderMarkdown, routeEdge, stackNodes, type CanvasEdge, type CanvasNode, type EdgePath, type FileNode, type Ink, type LinkNode, type Side } from '@atlas/core';

/** 파일 카드가 가리키는 그림이나 노트를 찾아 주는 곳. 앱마다 저장소가 달라서 밖에서 넣어 줍니다. */
export type Assets = {
  url?(path: string): Promise<string | undefined>;
  text?(path: string): Promise<string | undefined>;
};
export const AssetsContext = createContext<Assets>({});

const IMAGE = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/i;
export const isImagePath = (p: string) => IMAGE.test(p.split(/[?#]/)[0]) || /^data:image\//.test(p);

function useAsset(kind: 'url' | 'text', path: string) {
  const assets = useContext(AssetsContext);
  const [value, setValue] = useState<{ path: string; v?: string; done: boolean }>({ path, done: false });
  useEffect(() => {
    let live = true;
    const fn = kind === 'url' ? assets.url : assets.text;
    if (!fn) {
      setValue({ path, done: true });
      return;
    }
    setValue({ path, done: false });
    fn(path)
      .then((v) => live && setValue({ path, v, done: true }))
      .catch(() => live && setValue({ path, done: true }));
    return () => {
      live = false;
    };
  }, [assets, kind, path]);
  return value.path === path ? value : { path, done: false };
}

const FONT_VAR: Record<string, string> = { hand: 'var(--atlas-hand)', sign: 'var(--atlas-sign)', serif: 'var(--atlas-serif)', mono: 'var(--atlas-mono)' };

const style = (n: CanvasNode): CSSProperties => {
  const s = n.styleAttributes;
  return {
    left: n.x,
    top: n.y,
    width: n.width,
    height: n.height,
    '--atlas-card': cssColor(n.color),
    ...(n.type === 'text' && s && (s.font || s.fontSize || s.border === 'invisible') ? { '--atlas-size': `${fontSizeOf(n)}px` } : {}),
    ...(s?.font && FONT_VAR[s.font] ? { '--atlas-face': FONT_VAR[s.font] } : {}),
  } as CSSProperties;
};

/** 펜으로 그린 점들을 부드럽게 잇습니다. */
export function inkPath(points: readonly number[]) {
  if (points.length < 4) return points.length ? `M${points[0]},${points[1]} l0.1,0` : '';
  let d = `M${points[0]},${points[1]}`;
  for (let i = 2; i + 3 < points.length; i += 2) d += ` Q${points[i]},${points[i + 1]} ${(points[i] + points[i + 2]) / 2},${(points[i + 1] + points[i + 3]) / 2}`;
  return d + ` L${points[points.length - 2]},${points[points.length - 1]}`;
}

function InkBody({ ink }: { ink: Ink }) {
  const d = useMemo(() => inkPath(ink.points), [ink.points]);
  return (
    <svg className="atlas-ink" viewBox={`0 0 ${ink.w} ${ink.h}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="atlas-ink-hit" d={d} />
      <path className="atlas-ink-line" d={d} strokeWidth={ink.size} />
    </svg>
  );
}

function Markdown({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  return <div className="atlas-md" dangerouslySetInnerHTML={{ __html: html }} />;
}

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function LinkBody({ node }: { node: LinkNode }) {
  if (isImagePath(node.url)) return <img className="atlas-image" src={node.url} alt="" draggable={false} loading="lazy" />;
  const safe = /^https?:\/\//i.test(node.url);
  return (
    <div className="atlas-link">
      <div className="atlas-link-host">{hostOf(node.url)}</div>
      <div className="atlas-link-url">{node.url}</div>
      {safe && (
        <a className="atlas-link-open" href={node.url} target="_blank" rel="noopener noreferrer" onPointerDown={(e) => e.stopPropagation()}>
          열기 ↗
        </a>
      )}
    </div>
  );
}

function FileImage({ node }: { node: FileNode }) {
  const { v, done } = useAsset('url', node.file);
  if (!done) return <div className="atlas-file-wait" />;
  if (!v) return <Missing node={node} />;
  return <img className="atlas-image" src={v} alt="" draggable={false} />;
}

function FileNote({ node }: { node: FileNode }) {
  const { v, done } = useAsset('text', node.file);
  if (!done) return <div className="atlas-file-wait" />;
  if (v === undefined) return <Missing node={node} />;
  return (
    <>
      <div className="atlas-file-name">{node.file.split('/').pop()?.replace(/\.md$/i, '')}</div>
      <Markdown text={v.replace(/^---\n[\s\S]*?\n---\n/, '')} />
    </>
  );
}

function Missing({ node }: { node: FileNode }) {
  return (
    <div className="atlas-file">
      <div className="atlas-file-name">{node.file.split('/').pop()}</div>
      <div className="atlas-file-path">{node.file}</div>
    </div>
  );
}

function FileBody({ node }: { node: FileNode }) {
  if (isImagePath(node.file)) return <FileImage node={node} />;
  if (/\.md$/i.test(node.file)) return <FileNote node={node} />;
  return <Missing node={node} />;
}

export type NodeState = { selected?: boolean; hovered?: boolean; target?: boolean; dim?: boolean; entering?: boolean; leaving?: boolean };

export type Fold = { count: number; side: Side };
/** 접은 표시를 가지가 뻗던 쪽에 붙입니다. */
export function foldSides(doc: { nodes: readonly CanvasNode[]; edges: readonly CanvasEdge[] }, counts: ReadonlyMap<string, number>) {
  const out = new Map<string, Fold>();
  for (const [id, count] of counts) {
    const e = doc.edges.find((x) => x.fromNode === id);
    if (!count || !e) continue;
    const a = doc.nodes.find((n) => n.id === id),
      b = doc.nodes.find((n) => n.id === e.toNode);
    out.set(id, { count, side: e.fromSide ?? (a && b ? bestSides(a, b)[0] : 'right') });
  }
  return out;
}
/** 이보다 멀어지면 카드의 글자를 감춥니다. */
export const FAR = 0.3;

type CardProps = { node: CanvasNode; nested?: boolean; state?: NodeState; editor?: ReactNode; inset?: number; fold?: Fold; onUnfold?: (id: string) => void };

const sameState = (a: NodeState = {}, b: NodeState = {}) => a.selected === b.selected && a.hovered === b.hovered && a.target === b.target && a.dim === b.dim && a.entering === b.entering && a.leaving === b.leaving;
const sameCard = (a: CardProps, b: CardProps) =>
  a.node === b.node && a.nested === b.nested && a.inset === b.inset && !a.editor && !b.editor && a.fold?.count === b.fold?.count && a.fold?.side === b.fold?.side && a.onUnfold === b.onUnfold && sameState(a.state, b.state);

export const NodeCard = memo(function NodeCard({ node, state, nested, editor, inset, fold, onUnfold }: CardProps) {
  const media = (node.type === 'link' && isImagePath(node.url)) || (node.type === 'file' && isImagePath(node.file));
  const ink = node.type === 'text' ? node.ink : undefined;
  const plain = isPlain(node);
  const look = node.styleAttributes;
  const shape = node.type === 'text' && !ink && !plain ? look?.shape : undefined;
  return (
    <div
      className={'atlas-node atlas-node--' + node.type}
      data-plain={plain || undefined}
      data-nested={nested || undefined}
      data-ink={ink ? '' : undefined}
      data-shape={shape}
      data-border={!plain && !ink ? look?.border : undefined}
      data-align={look?.textAlign}
      data-wrap={look?.wrap || undefined}
      data-entering={state?.entering || undefined}
      data-leaving={state?.leaving || undefined}
      data-id={node.id}
      data-corner={handCorner(node.id)}
      data-color={node.color ? '' : undefined}
      data-media={media || undefined}
      data-selected={state?.selected || undefined}
      data-hovered={state?.hovered || undefined}
      data-target={state?.target || undefined}
      data-dim={state?.dim || undefined}
      data-editing={editor ? '' : undefined}
      data-short={(node.type === 'text' && node.height <= 84) || undefined}
      data-tiny={node.height < 48 || node.width < 105 || undefined}
      style={style(node)}
    >
      {shape === 'diamond' && (
        <svg className="atlas-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M50,0.5 L99.5,50 L50,99.5 L0.5,50 Z" />
        </svg>
      )}
      {node.type === 'group' ? (
        <div className="atlas-group-label" data-empty={(!editor && !node.label) || undefined}>{editor ?? (node.label || '\u00a0')}</div>
      ) : ink ? (
        <InkBody ink={ink} />
      ) : plain && node.type === 'text' ? (
        <div className="atlas-plain">{editor ?? node.text}</div>
      ) : (
        <div className="atlas-body" data-scroll={state?.selected || undefined} style={inset ? { paddingBottom: inset } : undefined}>
          {editor ??
            (node.type === 'text' ? (
              <Markdown text={node.text} />
            ) : node.type === 'link' ? (
              <LinkBody node={node} />
            ) : (
              <FileBody node={node} />
            ))}
        </div>
      )}
      {fold && (
        <button type="button" className="atlas-fold" data-side={fold.side} data-ui aria-label={`접힌 카드 ${fold.count}장 펼치기`} title="펼치기" onClick={() => onUnfold?.(node.id)}>
          {fold.count}
        </button>
      )}
    </div>
  );
}, sameCard);

/** 모든 연결의 곡선. 카드가 바뀔 때만 다시 계산합니다. */
export function useRoutes(nodes: readonly CanvasNode[], edges: readonly CanvasEdge[]) {
  return useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const out = new Map<string, EdgePath>();
    for (const e of edges) {
      const a = byId.get(e.fromNode),
        b = byId.get(e.toNode);
      if (a && b) out.set(e.id, routeEdge(a, b, e, nodes));
    }
    return out;
  }, [nodes, edges]);
}

const EdgeShape = memo(function EdgeShape({ edge, path, selected, dim, entering }: { edge: CanvasEdge; path: EdgePath; selected?: boolean; dim?: boolean; entering?: boolean }) {
  const color = cssColor(edge.color);
  const toArrow = (edge.toEnd ?? 'arrow') === 'arrow';
  const fromArrow = edge.fromEnd === 'arrow';
  const look = edge.styleAttributes;
  const size = look?.weight === 'bold' ? 19 : look?.weight === 'thin' ? 11 : 14;
  const line = useMemo(() => handPath(path.d, edge.id), [path.d, edge.id]);
  return (
    <g
      className="atlas-edge"
      data-edge={edge.id}
      data-path={look?.path}
      data-weight={look?.weight}
      data-flow={look?.flow || undefined}
      data-entering={entering || undefined}
      data-selected={selected || undefined} data-dim={dim || undefined} style={{ '--atlas-edge': color } as CSSProperties}>
      <path className="atlas-edge-hit" d={path.d} />
      <path className="atlas-edge-line" d={line} pathLength={entering && !look?.path && !look?.flow ? 1 : undefined} />
      {toArrow && <path className="atlas-edge-arrow" d={handArrow(path.to, path.toDir, size, edge.id)} />}
      {fromArrow && <path className="atlas-edge-arrow" d={handArrow(path.from, path.fromDir, size, edge.id + '<')} />}
    </g>
  );
});

/**
 * 카드마다 글이 넘치지 않는 가장 큰 글자 크기를 찾습니다.
 * 모든 카드의 쓰기와 읽기를 단계별로 모아서, 배치를 카드마다 다시 계산하지 않게 합니다.
 */
function useFitText(layers: React.RefObject<HTMLDivElement | null>[] | undefined, nodes: readonly CanvasNode[], editing?: string) {
  const on = !!layers;
  useLayoutEffect(() => {
    if (!layers) return;
    const roots = layers.map((r) => r.current).filter((r): r is HTMLDivElement => !!r);
    const fit = () => {
      const items = roots.flatMap((root) => Array.from(root.querySelectorAll<HTMLElement>('.atlas-node--text:not([data-editing]) > .atlas-body > .atlas-md')));
      const rows = items.map((el) => {
        const body = el.parentElement!;
        const cs = getComputedStyle(body);
        return { el, height: body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), lo: 4, hi: 19 };
      });
      for (let i = 0; i < 4; i++) {
        for (const r of rows) r.el.style.fontSize = Math.floor((r.lo + r.hi) / 2) + 'px';
        for (const r of rows) {
          const mid = Math.floor((r.lo + r.hi) / 2);
          if (r.el.offsetHeight > r.height || r.el.scrollWidth > r.el.clientWidth + 1) r.hi = mid;
          else r.lo = mid;
        }
      }
      for (const r of rows) r.el.style.fontSize = r.lo + 'px';
    };
    fit();
    let live = true;
    document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      for (const root of roots) for (const el of root.querySelectorAll<HTMLElement>('.atlas-md')) el.style.fontSize = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, nodes, editing]);
}

export type SceneProps = {
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  selectedNodes?: ReadonlySet<string>;
  selectedEdges?: ReadonlySet<string>;
  hovered?: string;
  target?: string;
  /** 이 카드와 닿은 카드와 연결만 또렷하게 보여 줍니다. */
  spotlight?: string;
  /** 이 카드들과 그 사이의 연결만 또렷하게 보여 줍니다. */
  lit?: ReadonlySet<string>;
  editingId?: string;
  renderEditor?: (node: CanvasNode) => ReactNode;
  editingEdgeId?: string;
  renderEdgeEditor?: (edge: CanvasEdge) => ReactNode;
  /** 카드 크기에 맞춰 글자 크기를 줄입니다. 도해를 품은 카드는 글을 도해 위에 둡니다. */
  fitText?: boolean;
  /** 접어 둔 카드와 그 안에 숨은 수 */
  folds?: ReadonlyMap<string, Fold>;
  onUnfold?: (id: string) => void;
  /** 방금 생긴 카드와 연결의 id. 나타나는 움직임을 줍니다. */
  entering?: ReadonlySet<string>;
  /** 방금 지운 카드. 잠깐 남아 사라지는 움직임을 보여 줍니다. */
  leaving?: readonly CanvasNode[];
  /** 연결 레이어 위에 더 그릴 SVG (끌고 있는 연결 등) */
  svgOverlay?: ReactNode;
  children?: ReactNode;
};

/** 카메라를 뺀 캔버스 내용. 보기 전용 뷰어와 편집기가 함께 씁니다. */
export const Scene = memo(function Scene(props: SceneProps) {
  const { nodes, edges, selectedNodes, selectedEdges, hovered, target, spotlight, lit, editingId, renderEditor, editingEdgeId, renderEdgeEditor } = props;
  const routes = useRoutes(nodes, edges);
  const near = useMemo(() => {
    if (!spotlight) return undefined;
    const ids = new Set([spotlight]);
    for (const e of edges) {
      if (e.fromNode === spotlight) ids.add(e.toNode);
      if (e.toNode === spotlight) ids.add(e.fromNode);
    }
    // 고른 카드 안에 그려 둔 도해도 그 카드의 일부라 함께 또렷하게 둡니다.
    const spot = nodes.find((n) => n.id === spotlight);
    if (spot) for (const n of nodes) if (n !== spot && contains(spot, n)) ids.add(n.id);
    return ids;
  }, [spotlight, edges, nodes]);
  const { back, front } = useMemo(() => stackNodes(nodes), [nodes]);
  const sections = useMemo(() => {
    const groups = nodes.filter((n) => n.type === 'group');
    // 다른 섹션 안에 든 섹션. 멀리서는 바깥 섹션의 이름만 남깁니다.
    return new Map(groups.map((n) => [n.id, groups.some((g) => g !== n && contains(g, n) && !contains(n, g))]));
  }, [nodes]);
  const dimmed = useMemo(() => {
    if (!lit) return undefined;
    const shown = nodes.filter((n) => lit.has(n.id));
    // 또렷한 카드를 품은 섹션은 배경이라 함께 남깁니다.
    return new Set(nodes.filter((n) => !lit.has(n.id) && !(n.type === 'group' && shown.some((c) => contains(n, c)))).map((n) => n.id));
  }, [lit, nodes]);
  const away = (e: CanvasEdge) => (lit ? !(lit.has(e.fromNode) && lit.has(e.toNode)) || undefined : undefined);
  const insets = useMemo(() => (props.fitText ? diagramInsets(nodes) : undefined), [nodes, props.fitText]);
  const backRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  useFitText(props.fitText ? [backRef, frontRef] : undefined, nodes, editingId);
  const card = (n: CanvasNode) => {
    const editing = n.id === editingId && renderEditor;
    return (
      <NodeCard
        key={n.id}
        node={n}
        nested={sections.get(n.id)}
        inset={insets?.get(n.id)}
        fold={props.folds?.get(n.id)}
        onUnfold={props.onUnfold}
        editor={editing ? renderEditor(n) : undefined}
        state={{
          selected: selectedNodes?.has(n.id) || spotlight === n.id,
          hovered: hovered === n.id,
          target: target === n.id,
          entering: props.entering?.has(n.id),
          dim: near ? !near.has(n.id) && n.type !== 'group' : dimmed?.has(n.id),
        }}
      />
    );
  };
  return (
    <>
      <div ref={backRef} className="atlas-layer atlas-layer--groups">
        {back.map(card)}
      </div>
      <svg className="atlas-layer atlas-edges" aria-hidden="true">
        {edges.map((e) => {
          const path = routes.get(e.id);
          if (!path) return null;
          const touching = !!spotlight && (e.fromNode === spotlight || e.toNode === spotlight);
          const dim = near ? !touching : away(e);
          return <EdgeShape key={e.id} edge={e} path={path} selected={selectedEdges?.has(e.id) || touching} dim={dim} entering={props.entering?.has(e.id)} />;
        })}
        {props.svgOverlay}
      </svg>
      <div ref={frontRef} className="atlas-layer atlas-layer--cards">
        {front.map(card)}
        {props.leaving?.map((n) => <NodeCard key={'gone-' + n.id} node={n} state={{ leaving: true }} />)}
      </div>
      <div className="atlas-layer atlas-layer--labels">
        {edges.map((e) => {
          const path = routes.get(e.id);
          if (!path) return null;
          const editing = e.id === editingEdgeId && renderEdgeEditor;
          if (!e.label && !editing) return null;
          return (
            <div
              key={e.id}
              className="atlas-edge-label"
              data-edge-label={e.id}
              data-section={sections.has(e.fromNode) || sections.has(e.toNode) || undefined}
              data-selected={selectedEdges?.has(e.id) || undefined}
              data-entering={props.entering?.has(e.id) || undefined}
              data-dim={away(e)}
              style={{ left: path.mid.x, top: path.mid.y, '--atlas-edge': cssColor(e.color) } as CSSProperties}
            >
              {editing ? renderEdgeEditor(e) : e.label}
            </div>
          );
        })}
      </div>
      {props.children}
    </>
  );
});
