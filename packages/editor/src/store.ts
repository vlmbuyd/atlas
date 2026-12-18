import { useSyncExternalStore } from 'react';
import {
  boundsOf,
  childrenOf,
  groupBox,
  newId,
  snapToGrid,
  type Box,
  type Camera,
  type CanvasData,
  type CanvasEdge,
  type CanvasNode,
  type Guides,
  type Point,
  type Side,
} from '@atlas/core';

export type Tool = 'select' | 'hand';
export type Editing = { kind: 'node' | 'edge'; id: string; fresh?: boolean };
export type Wire = { from: string; side: Side; to: Point; target?: string; targetSide?: Side };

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
  canUndo: boolean;
  canRedo: boolean;
};

const EMPTY = new Set<string>();
const HISTORY_LIMIT = 200;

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

  constructor(doc: CanvasData) {
    this.state = {
      doc,
      selectedNodes: EMPTY,
      selectedEdges: EMPTY,
      cam: { x: 0, y: 0, k: 1 },
      view: { width: 0, height: 0 },
      tool: 'select',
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
  get inTransaction() {
    return !!this.snapshot;
  }

  /** 기록에 남기는 변경 */
  commit(next: CanvasData, patch: Partial<EditorState> = {}) {
    if (next === this.state.doc) return;
    if (!this.snapshot) {
      this.past.push(this.state.doc);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
      this.future = [];
    }
    this.set({ ...patch, doc: next, ...this.flags() });
    if (!this.snapshot) this.onChange?.(next);
  }

  begin() {
    if (!this.snapshot) this.snapshot = this.state.doc;
  }
  /** 진행 중인 변경을 화면에만 보여 줍니다. */
  preview(next: CanvasData, patch: Partial<EditorState> = {}) {
    this.set({ ...patch, doc: next });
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
    if (start) this.set({ doc: start });
  }

  undo() {
    if (this.snapshot) this.end();
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.state.doc);
    this.set({ doc: prev, editing: undefined, ...this.flags(), ...this.pruneSelection(prev) });
    this.onChange?.(prev);
  }
  /** 방금 한 일을 되돌리되 다시 실행할 거리로 남기지 않습니다. 비워 둔 새 카드를 치울 때 씁니다. */
  discard() {
    const before = this.future.length;
    this.undo();
    if (this.future.length > before) {
      this.future.pop();
      this.set(this.flags());
    }
  }
  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state.doc);
    this.set({ doc: next, editing: undefined, ...this.flags(), ...this.pruneSelection(next) });
    this.onChange?.(next);
  }
  /** 바깥에서 파일이 바뀌었을 때 기록을 비우고 새로 시작합니다. */
  reset(doc: CanvasData) {
    this.past = [];
    this.future = [];
    this.snapshot = undefined;
    this.set({ doc, selectedNodes: EMPTY, selectedEdges: EMPTY, editing: undefined, ...this.flags() });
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
    this.commit(
      { ...doc, nodes },
      {
        selectedNodes: opts.select === false ? this.state.selectedNodes : new Set([node.id]),
        selectedEdges: EMPTY,
        editing: opts.edit ? { kind: 'node', id: node.id, fresh: true } : undefined,
      },
    );
  }

  addEdge(edge: Omit<CanvasEdge, 'id'>) {
    const doc = this.state.doc;
    const exists = doc.edges.find((e) => e.fromNode === edge.fromNode && e.toNode === edge.toNode && e.fromSide === edge.fromSide && e.toSide === edge.toSide);
    if (exists) return exists.id;
    const full = { id: newId(), ...edge } as CanvasEdge;
    this.commit({ ...doc, edges: [...doc.edges, full] });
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

  /** 고른 카드를 감싸는 그룹을 만듭니다. 아무것도 고르지 않았으면 화면 가운데에 빈 그룹을 둡니다. */
  groupSelection(at?: Point) {
    const ids = [...this.state.selectedNodes];
    const box =
      groupBox(this.state.doc.nodes, ids) ??
      (() => {
        const c = at ?? this.viewCenter();
        return { x: snapToGrid(c.x - 300), y: snapToGrid(c.y - 200), width: 600, height: 400 };
      })();
    const group: CanvasNode = { id: newId(), type: 'group', label: '', ...box };
    this.addNode(group);
    this.set({ editing: { kind: 'node', id: group.id, fresh: true } });
    return group;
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
