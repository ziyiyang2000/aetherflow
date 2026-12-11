import { getSpec, specByType } from "./nodes";

export interface GraphNode {
  id: string;
  type: string;
  x: number;
  y: number;
  params: Record<string, number | string>;
}

export interface Edge {
  id: string;
  /** Source node id (output side). */
  from: string;
  /** Target node id (input side). */
  to: string;
  /** Input port id on the target node. */
  port: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: Edge[];
}

export function createGraph(): Graph {
  return { nodes: [], edges: [] };
}

export function cloneGraph(g: Graph): Graph {
  return {
    nodes: g.nodes.map((n) => ({ ...n, params: { ...n.params } })),
    edges: g.edges.map((e) => ({ ...e })),
  };
}

export function defaultParams(type: string): Record<string, number | string> {
  const spec = getSpec(type);
  const p: Record<string, number | string> = {};
  for (const s of spec.params ?? []) p[s.id] = s.default;
  return p;
}

let counter = 0;
export function newId(prefix: string): string {
  counter++;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}`;
}

export function addNode(
  g: Graph,
  type: string,
  x: number,
  y: number,
  id = newId("n"),
  params?: Record<string, number | string>,
): GraphNode {
  if (!specByType.has(type)) throw new Error(`Unknown node type: ${type}`);
  const node: GraphNode = { id, type, x, y, params: { ...defaultParams(type), ...(params ?? {}) } };
  g.nodes.push(node);
  return node;
}

export function findNode(g: Graph, id: string): GraphNode | undefined {
  return g.nodes.find((n) => n.id === id);
}

export function removeNode(g: Graph, id: string): void {
  g.nodes = g.nodes.filter((n) => n.id !== id);
  g.edges = g.edges.filter((e) => e.from !== id && e.to !== id);
}

export function incomingEdge(g: Graph, nodeId: string, port: string): Edge | undefined {
  return g.edges.find((e) => e.to === nodeId && e.port === port);
}

/** Does adding from → to create a cycle? True if `from` is reachable from `to` or they are the same node. */
export function wouldCreateCycle(g: Graph, from: string, to: string): boolean {
  if (from === to) return true;
  // Forward reachability from `to`: if we can reach `from`, then from → to closes a loop.
  const fwd = [to];
  const visited = new Set<string>();
  while (fwd.length) {
    const cur = fwd.pop()!;
    if (cur === from) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const e of g.edges) if (e.from === cur) fwd.push(e.to);
  }
  return false;
}

export type ConnectResult = { ok: true; edge: Edge } | { ok: false; reason: "cycle" | "missing" | "output" | "self" };

/**
 * Connect the output of `from` to input `port` of `to`. Each input accepts one wire, so an
 * existing wire into that input is replaced. Connections that would create a cycle are rejected.
 */
export function connect(g: Graph, from: string, to: string, port: string): ConnectResult {
  const src = findNode(g, from);
  const dst = findNode(g, to);
  if (!src || !dst) return { ok: false, reason: "missing" };
  if (from === to) return { ok: false, reason: "self" };
  const dstSpec = getSpec(dst.type);
  if (!dstSpec.inputs.some((p) => p.id === port)) return { ok: false, reason: "missing" };
  if (!getSpec(src.type).output) return { ok: false, reason: "output" };
  if (wouldCreateCycle(g, from, to)) return { ok: false, reason: "cycle" };
  g.edges = g.edges.filter((e) => !(e.to === to && e.port === port));
  const edge: Edge = { id: newId("e"), from, to, port };
  g.edges.push(edge);
  return { ok: true, edge };
}

export function disconnect(g: Graph, edgeId: string): void {
  g.edges = g.edges.filter((e) => e.id !== edgeId);
}

/** Topological order of nodes (sources first). Nodes on cycles are appended at the end and flagged. */
export function topoSort(g: Graph): { order: GraphNode[]; cyclic: Set<string> } {
  const indeg = new Map<string, number>();
  for (const n of g.nodes) indeg.set(n.id, 0);
  for (const e of g.edges) if (indeg.has(e.to) && indeg.has(e.from)) indeg.set(e.to, indeg.get(e.to)! + 1);
  const queue = g.nodes.filter((n) => indeg.get(n.id) === 0);
  const order: GraphNode[] = [];
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  while (queue.length) {
    const n = queue.shift()!;
    order.push(n);
    for (const e of g.edges) {
      if (e.from !== n.id || !indeg.has(e.to)) continue;
      const d = indeg.get(e.to)! - 1;
      indeg.set(e.to, d);
      if (d === 0) queue.push(byId.get(e.to)!);
    }
  }
  const cyclic = new Set<string>();
  if (order.length < g.nodes.length) {
    const placed = new Set(order.map((n) => n.id));
    for (const n of g.nodes) {
      if (!placed.has(n.id)) {
        cyclic.add(n.id);
        order.push(n);
      }
    }
  }
  return { order, cyclic };
}

/** Nodes that contribute to any Output node. */
export function contributingNodes(g: Graph): Set<string> {
  const result = new Set<string>();
  const stack = g.nodes.filter((n) => n.type === "output").map((n) => n.id);
  while (stack.length) {
    const id = stack.pop()!;
    if (result.has(id)) continue;
    result.add(id);
    for (const e of g.edges) if (e.to === id) stack.push(e.from);
  }
  return result;
}
