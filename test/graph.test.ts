import { describe, expect, it } from "vitest";
import {
  addNode,
  cloneGraph,
  connect,
  createGraph,
  disconnect,
  removeNode,
  topoSort,
  wouldCreateCycle,
  contributingNodes,
} from "../src/graph/graph";

function chain() {
  const g = createGraph();
  addNode(g, "uv", 0, 0, "uv");
  addNode(g, "noise", 100, 0, "noise");
  addNode(g, "ramp", 200, 0, "ramp");
  addNode(g, "output", 300, 0, "out");
  connect(g, "uv", "noise", "pos");
  connect(g, "noise", "ramp", "t");
  connect(g, "ramp", "out", "color");
  return g;
}

describe("graph structure", () => {
  it("adds nodes with default params and rejects unknown types", () => {
    const g = createGraph();
    const n = addNode(g, "noise", 1, 2);
    expect(n.params.kind).toBe("fbm");
    expect(() => addNode(g, "nope", 0, 0)).toThrow(/Unknown node type/);
  });

  it("replaces an existing wire into the same input", () => {
    const g = chain();
    addNode(g, "gradient", 0, 100, "grad");
    const r = connect(g, "grad", "ramp", "t");
    expect(r.ok).toBe(true);
    expect(g.edges.filter((e) => e.to === "ramp" && e.port === "t")).toHaveLength(1);
    expect(g.edges.find((e) => e.to === "ramp")!.from).toBe("grad");
  });

  it("rejects cycles, self-connections, bad ports and outputs as targets", () => {
    const g = chain();
    expect(connect(g, "ramp", "noise", "pos")).toEqual({ ok: false, reason: "cycle" });
    expect(connect(g, "noise", "noise", "pos")).toEqual({ ok: false, reason: "self" });
    expect(connect(g, "uv", "noise", "missing")).toEqual({ ok: false, reason: "missing" });
    expect(connect(g, "out", "ramp", "t")).toEqual({ ok: false, reason: "output" });
    expect(connect(g, "ghost", "ramp", "t")).toEqual({ ok: false, reason: "missing" });
    expect(wouldCreateCycle(g, "uv", "out")).toBe(false);
  });

  it("removes nodes together with their wires", () => {
    const g = chain();
    removeNode(g, "noise");
    expect(g.nodes.map((n) => n.id)).toEqual(["uv", "ramp", "out"]);
    expect(g.edges).toHaveLength(1);
    const id = g.edges[0]!.id;
    disconnect(g, id);
    expect(g.edges).toHaveLength(0);
  });

  it("sorts topologically and flags cycles", () => {
    const g = chain();
    const { order, cyclic } = topoSort(g);
    expect(cyclic.size).toBe(0);
    const idx = (id: string) => order.findIndex((n) => n.id === id);
    expect(idx("uv")).toBeLessThan(idx("noise"));
    expect(idx("noise")).toBeLessThan(idx("ramp"));
    expect(idx("ramp")).toBeLessThan(idx("out"));

    // Force a cycle by editing edges directly (connect() would refuse).
    g.edges.push({ id: "loop", from: "ramp", to: "noise", port: "z" });
    expect(topoSort(g).cyclic.size).toBeGreaterThan(0);
  });

  it("finds nodes contributing to the output", () => {
    const g = chain();
    addNode(g, "number", 0, 200, "lonely");
    const c = contributingNodes(g);
    expect(c.has("uv")).toBe(true);
    expect(c.has("lonely")).toBe(false);
  });

  it("clones deeply", () => {
    const g = chain();
    const c = cloneGraph(g);
    c.nodes[1]!.params.scale = 99;
    c.edges.pop();
    expect(g.nodes[1]!.params.scale).not.toBe(99);
    expect(g.edges).toHaveLength(3);
  });
});
