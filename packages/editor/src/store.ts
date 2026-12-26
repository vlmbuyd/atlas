import { useSyncExternalStore } from 'react';
import {
  boundsOf,
  branchOf,
  childrenOf,
  foldedNodes,
  groupBox,
  linkTree,
  moveSet,
  newId,
  snapToGrid,
  type Box,
  type Camera,
  type CanvasData,
  type CanvasEdge,
  type CanvasNode,
  type Guides,
  type LinkTree,
  type Point,
  type Side,
} from '@atlas/core';
import { easeOut, reducedMotion } from '@atlas/renderer';

export type Tool = 'select' | 'hand' | 'text' | 'pen' | 'section';
export type Editing = { kind: 'node' | 'edge'; id: string; fresh?: boolean };
export type Wire = { from: string; side: Side; to: Point; target?: string; targetSide?: Side; /** 이미 있는 선의 끝을 옮기는 중이면 그 선 */ edge?: string };

export type EditorState = {
  doc: CanvasData;
  selectedNodes: ReadonlySet<string>;
  selectedEdges: ReadonlySet<string>;
  editing?: Editing;
  cam: Camera;
  view: { width: number; height: number };
  tool: Tool;
  hovered?: string;
  guides?: Guides;
  wire?: Wire;
  marquee?: Box;
  /** 끌고 있는 카드가 들어갈 섹션 */
  into?: string;
  /** 펜으로 긋고 있는 점들 [x0, y0, …] */
  stroke?: number[];
  /** 움직이는 중인 카드의 지금 자리. 문서에는 이미 끝난 자리가 들어 있습니다. */
  motion?: ReadonlyMap<string, Box>;
  entering: ReadonlySet<string>;
  leaving: readonly CanvasNode[];
  /** AI가 지금 손대고 있는 자리 */
  agent?: { at: Point; label: string };
  canUndo: boolean;
  canRedo: boolean;
};

const EMPTY = new Set<string>();
const HISTORY_LIMIT = 200;
const MOVE_MS = 380;
const ENTER_MS = 520;
const LEAVE_MS = 200;

/**
 * 편집기의 상태와 실행 취소 기록. 끌기처럼 여러 프레임에 걸친 변경은
 * begin()으로 시작해서 end()로 끝내면 기록에 한 번만 남습니다.
 */
export class EditorStore {
  state: EditorState;
  private past: CanvasData[] = [];
  private future: CanvasData[] = [];
  private snapshot?: CanvasData;
  private listeners = new Set<() => void>();
  onChange?: (doc: CanvasData) => void;
  /** 새로 긋는 선의 모양 */
  line: Partial<CanvasEdge> = {};
  private frame = 0;
  private folded?: { doc: CanvasData; value: ReturnType<typeof foldedNodes>; nodes: CanvasNode[]; tree: LinkTree };

  constructor(doc: CanvasData) {
    this.state = {
      doc,
      selectedNodes: EMPTY,
      selectedEdges: EMPTY,
      cam: { x: 0, y: 0, k: 1 },
      view: { width: 0, height: 0 },
      tool: 'select',
      entering: EMPTY,
      leaving: [],
      canUndo: false,
      canRedo: false,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  get = () => this.state;

  set(patch: Partial<EditorState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  get doc() {
    return this.state.doc;
  }
  private fold() {
    const doc = this.state.doc;
    if (this.folded?.doc !== doc) {
      const tree = linkTree(doc);
      const value = foldedNodes(doc, tree);
      this.folded = { doc, tree, value, nodes: value.hidden.size ? doc.nodes.filter((n) => !value.hidden.has(n.id)) : doc.nodes };
    }
    return this.folded;
  }
  /** 접은 가지를 뺀, 화면에 보이는 카드 */
  get visible() {
    return this.fold().nodes;
  }
  get folds() {
    return this.fold().value;
  }
  /** 연결을 부모와 자식으로 읽은 것 */
  get tree() {
    return this.fold().tree;
  }

  // 움직임. 문서는 바로 바꾸고 화면만 뒤따라옵니다.

  /** 두 문서의 차이를 보고 옮겨진 것은 밀고, 새것은 나타나게, 지운 것은 사라지게 합니다. */
  private animate(before: readonly CanvasNode[], prev: CanvasData, shown?: ReadonlyMap<string, Box>) {
    if (reducedMotion()) return;
    const after = this.visible;
    const old = new Map(before.map((n) => [n.id, n]));
    const now = new Set(after.map((n) => n.id));
    const enter = after.filter((n) => !old.has(n.id)).map((n) => n.id);
    const gone = before.filter((n) => !now.has(n.id));
    const oldEdges = new Set(prev.edges.map((e) => e.id));
    enter.push(...this.state.doc.edges.filter((e) => !oldEdges.has(e.id)).map((e) => e.id));
    const moves: { id: string; from: Box; to: Box }[] = [];
    for (const n of after) {
      const from = shown?.get(n.id) ?? old.get(n.id);
      if (from && (from.x !== n.x || from.y !== n.y || from.width !== n.width || from.height !== n.height)) moves.push({ id: n.id, from, to: n });
    }
    // 아주 큰 지도 전체가 움직일 때는 매 프레임 선을 다시 계산하는 값이 커서 바로 바꿉니다.
    const glide = moves.length > 0 && after.length <= 500;
    const at = (p: number) => {
      const e = easeOut(p);
      return new Map(moves.map(({ id, from, to }) => [id, { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, width: from.width + (to.width - from.width) * e, height: from.height + (to.height - from.height) * e }]));
    };
    this.state = {
      ...this.state,
      motion: glide ? at(0) : undefined,
      entering: enter.length ? new Set([...this.state.entering, ...enter]) : this.state.entering,
      leaving: gone.length ? [...this.state.leaving, ...gone] : this.state.leaving,
    };
    if (enter.length) setTimeout(() => this.set({ entering: new Set([...this.state.entering].filter((id) => !enter.includes(id))) }), ENTER_MS);
    if (gone.length) setTimeout(() => this.set({ leaving: this.state.leaving.filter((n) => !gone.includes(n)) }), LEAVE_MS);
    if (glide) {
      const t0 = performance.now();
      const step = (t: number) => {
        const p = Math.max(0, Math.min(1, (t - t0) / MOVE_MS));
        this.set({ motion: p < 1 ? at(p) : undefined });
        if (p < 1) this.frame = requestAnimationFrame(step);
      };
      this.frame = requestAnimationFrame(step);
    }
  }
  private swap(next: CanvasData, patch: Partial<EditorState>) {
    const before = this.visible,
      prev = this.state.doc,
      shown = this.state.motion;
    cancelAnimationFrame(this.frame);
    this.state = { ...this.state, ...patch, doc: next, motion: undefined };
    this.animate(before, prev, shown);
    this.listeners.forEach((l) => l());
  }

  /** 기록에 남기는 변경 */
  commit(next: CanvasData, patch: Partial<EditorState> = {}) {
    if (next === this.state.doc) return;
    if (!this.snapshot) {
      this.past.push(this.state.doc);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
      this.future = [];
    }
    this.swap(next, { ...patch, ...this.flags() });
    if (!this.snapshot || this.state.editing) this.onChange?.(next);
  }

  /** 방금 한 일에 덧붙입니다. 기록에 새 단계를 남기지 않습니다. */
  amend(next: CanvasData) {
    if (next === this.state.doc) return;
    this.swap(next, {});
    this.onChange?.(next);
  }

  begin() {
    if (!this.snapshot) this.snapshot = this.state.doc;
  }
  /** 진행 중인 변경을 화면에만 보여 줍니다. */
  preview(next: CanvasData, patch: Partial<EditorState> = {}) {
    cancelAnimationFrame(this.frame);
    this.set({ ...patch, doc: next, motion: undefined });
    // 글은 쓰는 동안에도 저장해서, 쓰다가 앱을 닫아도 남아 있게 합니다.
    if (this.state.editing) this.onChange?.(next);
  }
  end() {
    const start = this.snapshot;
    this.snapshot = undefined;
    if (!start || start === this.state.doc) return;
    this.past.push(start);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
    this.set(this.flags());
    this.onChange?.(this.state.doc);
  }
  cancel() {
    const start = this.snapshot;
    this.snapshot = undefined;
    if (!start || start === this.state.doc) return;
    this.swap(start, { ...this.pruneSelection(start) });
    this.onChange?.(start);
  }

  undo() {
    if (this.snapshot) this.end();
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.state.doc);
    this.swap(prev, { editing: undefined, ...this.flags(), ...this.pruneSelection(prev) });
    this.onChange?.(prev);
  }
  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state.doc);
    this.swap(next, { editing: undefined, ...this.flags(), ...this.pruneSelection(next) });
    this.onChange?.(next);
  }
  /** 바깥에서 파일이 바뀌었을 때 기록을 비우고 새로 시작합니다. */
  reset(doc: CanvasData) {
    this.past = [];
    this.future = [];
    this.snapshot = undefined;
    this.set({ doc, selectedNodes: EMPTY, selectedEdges: EMPTY, editing: undefined, motion: undefined, entering: EMPTY, leaving: [], ...this.flags() });
  }

  private flags() {
    return { canUndo: this.past.length > 0 || !!this.snapshot, canRedo: this.future.length > 0 };
  }
  private pruneSelection(doc: CanvasData) {
    const ids = new Set(doc.nodes.map((n) => n.id));
    const eids = new Set(doc.edges.map((e) => e.id));
    return {
      selectedNodes: new Set([...this.state.selectedNodes].filter((id) => ids.has(id))),
      selectedEdges: new Set([...this.state.selectedEdges].filter((id) => eids.has(id))),
    };
  }

  // 선택

  select(nodes: Iterable<string> = [], edges: Iterable<string> = []) {
    const n = new Set(nodes),
      e = new Set(edges);
    this.set({ selectedNodes: n.size ? n : EMPTY, selectedEdges: e.size ? e : EMPTY });
  }
  toggleNode(id: string) {
    const next = new Set(this.state.selectedNodes);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.set({ selectedNodes: next, selectedEdges: EMPTY });
  }
  /** 함께 옮겨야 하는 카드. 그룹 안의 카드와 접어 둔 가지까지 들어갑니다. */
  carry(ids: Iterable<string> = this.state.selectedNodes) {
    const out = new Set(ids);
    if (this.folds.hidden.size) for (const id of [...out]) if (this.node(id)?.branchFolded) for (const d of branchOf(this.tree, id)) out.add(d);
    return moveSet(this.state.doc.nodes, out);
  }
  get selectedNodeList() {
    return this.state.doc.nodes.filter((n) => this.state.selectedNodes.has(n.id));
  }
  node(id?: string) {
    return id ? this.state.doc.nodes.find((n) => n.id === id) : undefined;
  }

  // 문서 바꾸기

  updateNodes(fn: (n: CanvasNode) => CanvasNode | undefined, ids: ReadonlySet<string> = this.state.selectedNodes, record = true) {
    const doc = this.state.doc;
    const nodes = doc.nodes.map((n) => (ids.has(n.id) ? (fn(n) ?? n) : n));
    const next = { ...doc, nodes };
    if (record) this.commit(next);
    else this.preview(next);
  }
  updateEdges(fn: (e: CanvasEdge) => CanvasEdge, ids: ReadonlySet<string> = this.state.selectedEdges) {
    const doc = this.state.doc;
    this.commit({ ...doc, edges: doc.edges.map((e) => (ids.has(e.id) ? fn(e) : e)) });
  }

  addNode(node: CanvasNode, opts: { edit?: boolean; select?: boolean } = {}) {
    const doc = this.state.doc;
    const nodes = node.type === 'group' ? [node, ...doc.nodes] : [...doc.nodes, node];
    // 새 카드에 글을 쓰는 동안은 한 단계로 묶어서, 실행 취소하면 카드까지 한 번에 사라집니다.
    if (opts.edit) this.begin();
    this.commit(
      { ...doc, nodes },
      {
        selectedNodes: opts.select === false ? this.state.selectedNodes : new Set([node.id]),
        selectedEdges: EMPTY,
        editing: opts.edit ? { kind: 'node', id: node.id, fresh: true } : undefined,
      },
    );
  }

  /** after를 주면 그 연결 바로 다음에 넣습니다. 연결 순서가 형제 카드의 순서입니다. */
  addEdge(edge: Omit<CanvasEdge, 'id'>, after?: string) {
    const doc = this.state.doc;
    const exists = doc.edges.find((e) => e.fromNode === edge.fromNode && e.toNode === edge.toNode && e.fromSide === edge.fromSide && e.toSide === edge.toSide);
    if (exists) return exists.id;
    const full = { id: newId(), ...this.line, ...edge } as CanvasEdge;
    const at = after ? doc.edges.findIndex((e) => e.id === after) + 1 : 0;
    this.commit({ ...doc, edges: at ? [...doc.edges.slice(0, at), full, ...doc.edges.slice(at)] : [...doc.edges, full] });
    return full.id;
  }

  deleteSelection() {
    const { selectedNodes, selectedEdges, doc } = this.state;
    if (!selectedNodes.size && !selectedEdges.size) return;
    this.commit(
      {
        ...doc,
        nodes: doc.nodes.filter((n) => !selectedNodes.has(n.id)),
        edges: doc.edges.filter((e) => !selectedEdges.has(e.id) && !selectedNodes.has(e.fromNode) && !selectedNodes.has(e.toNode)),
      },
      { selectedNodes: EMPTY, selectedEdges: EMPTY, editing: undefined },
    );
  }

  /** 고른 카드를 감싸는 섹션을 만듭니다. 아무것도 고르지 않았으면 화면 가운데에 빈 섹션을 둡니다. */
  groupSelection(at?: Point) {
    const ids = [...this.state.selectedNodes];
    const box =
      groupBox(this.state.doc.nodes, ids) ??
      (() => {
        const c = at ?? this.viewCenter();
        return { x: snapToGrid(c.x - 300), y: snapToGrid(c.y - 200), width: 600, height: 400 };
      })();
    return this.addSection(box);
  }
  addSection(box: Box) {
    const group: CanvasNode = { id: newId(), type: 'group', label: '', ...box };
    this.addNode(group, { edit: true });
    return group;
  }
  /** 섹션을 안에 든 카드에 맞춰 줄이거나 늘립니다. */
  hugSection(id: string) {
    const g = this.node(id);
    const nodes = this.state.doc.nodes;
    const box = g && groupBox(nodes, childrenOf(g, nodes).map((n) => n.id));
    if (box) this.updateNodes((n) => ({ ...n, ...box }), new Set([id]));
  }

  ungroup() {
    const groups = this.selectedNodeList.filter((n) => n.type === 'group');
    if (!groups.length) return;
    const doc = this.state.doc;
    const ids = new Set(groups.map((g) => g.id));
    const children = groups.flatMap((g) => childrenOf(g, doc.nodes)).map((n) => n.id);
    this.commit(
      { ...doc, nodes: doc.nodes.filter((n) => !ids.has(n.id)), edges: doc.edges.filter((e) => !ids.has(e.fromNode) && !ids.has(e.toNode)) },
      { selectedNodes: new Set(children), selectedEdges: EMPTY },
    );
  }

  /** 카드와 연결을 새 ID로 복제해서 붙입니다. 붙인 카드를 고릅니다. */
  insert(nodes: CanvasNode[], edges: CanvasEdge[], at?: Point) {
    if (!nodes.length) return;
    const box = boundsOf(nodes)!;
    const target = at ?? { x: box.x + 40, y: box.y + 40 };
    const dx = snapToGrid(target.x - box.x),
      dy = snapToGrid(target.y - box.y);
    const ids = new Map(nodes.map((n) => [n.id, newId()]));
    const fresh = nodes.map((n) => ({ ...n, id: ids.get(n.id)!, x: n.x + dx, y: n.y + dy }));
    const links = edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)).map((e) => ({ ...e, id: newId(), fromNode: ids.get(e.fromNode)!, toNode: ids.get(e.toNode)! }));
    const doc = this.state.doc;
    const groups = fresh.filter((n) => n.type === 'group');
    const rest = fresh.filter((n) => n.type !== 'group');
    this.commit({ ...doc, nodes: [...groups, ...doc.nodes, ...rest], edges: [...doc.edges, ...links] }, { selectedNodes: new Set(fresh.map((n) => n.id)), selectedEdges: EMPTY });
  }

  viewCenter(): Point {
    const { cam, view } = this.state;
    return { x: (view.width / 2 - cam.x) / cam.k, y: (view.height / 2 - cam.y) / cam.k };
  }
}

export function useEditorState(store: EditorStore) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
