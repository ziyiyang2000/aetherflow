import { describe, expect, it } from "vitest";
import { addNode, connect, createGraph, type Graph } from "../src/graph/graph";
import { Evaluator } from "../src/graph/evaluator";
import { nodeSpecs } from "../src/graph/nodes";
import type { EvalContext } from "../src/graph/types";

const ctx: EvalContext = { u: 0.62, v: 0.41, px: 0.12, py: -0.09, t: 1.3, width: 100, height: 100 };

/** Graph: UV (+ time) → node under test → output. */
function probe(type: string, params: Record<string, number | string> = {}): number[] {
  const g: Graph = createGraph();
  addNode(g, "uv", 0, 0, "uv");
  addNode(g, "time", 0, 0, "time");
  const spec = nodeSpecs.find((s) => s.type === type)!;
  addNode(g, type, 0, 0, "n", params);
  if (type !== "output") {
    addNode(g, "output", 0, 0, "out");
    if (spec.inputs.length) connect(g, "uv", "n", spec.inputs[0]!.id);
    connect(g, "n", "out", "color");
  } else {
    connect(g, "uv", "n", "color");
  }
  const ev = new Evaluator(g);
  ev.evaluateAll(ctx);
  return ev.valueOf(type === "output" ? "n" : "n")!;
}

describe("node library", () => {
  it("evaluates every node type and every option to finite values", () => {
    for (const spec of nodeSpecs) {
      const selects = (spec.params ?? []).filter((p) => p.kind === "select");
      const optionSets: Record<string, number | string>[] = [{}];
      for (const s of selects) {
        for (const o of s.options ?? []) optionSets.push({ [s.id]: o.value });
      }
      for (const params of optionSets) {
        const v = probe(spec.type, params);
        for (const c of v) expect(Number.isFinite(c), `${spec.type} ${JSON.stringify(params)}`).toBe(true);
      }
    }
  });

  it("shapes are filled in the centre and empty in the corner", () => {
    for (const kind of ["circle", "box", "polygon", "star", "ring"]) {
      const g = createGraph();
      addNode(g, "uv", 0, 0, "uv");
      addNode(g, "shape", 0, 0, "s", { kind, size: kind === "ring" ? 0.2 : 0.3 });
      connect(g, "uv", "s", "pos");
      const ev = new Evaluator(g);
      ev.evaluateAll({ ...ctx, px: 0, py: 0 });
      const centre = ev.valueOf("s")![0];
      ev.evaluateAll({ ...ctx, px: 0.49, py: 0.49 });
      const corner = ev.valueOf("s")![0];
      if (kind === "ring") {
        ev.evaluateAll({ ...ctx, px: 0.2, py: 0 });
        expect(ev.valueOf("s")![0], kind).toBeGreaterThan(0.9);
        expect(centre, kind).toBeLessThan(0.1);
      } else {
        expect(centre, kind).toBeGreaterThan(0.9);
      }
      expect(corner, kind).toBeLessThan(0.1);
    }
  });

  it("map range, smoothstep and math edge cases behave", () => {
    const g = createGraph();
    addNode(g, "number", 0, 0, "x", { value: 0.5 });
    addNode(g, "maprange", 0, 0, "m", { inMin: 0, inMax: 1, outMin: -1, outMax: 1 });
    addNode(g, "smoothstep", 0, 0, "s", { edge0: 0.5, edge1: 0.5 });
    addNode(g, "number", 0, 0, "zero", { value: 0 });
    addNode(g, "math", 0, 0, "d", { op: "div" });
    addNode(g, "math", 0, 0, "mo", { op: "mod" });
    connect(g, "x", "m", "x");
    connect(g, "x", "s", "x");
    connect(g, "x", "d", "a");
    connect(g, "zero", "d", "b");
    connect(g, "x", "mo", "a");
    connect(g, "zero", "mo", "b");
    const ev = new Evaluator(g);
    ev.evaluateAll(ctx);
    expect(ev.valueOf("m")![0]).toBeCloseTo(0);
    expect(ev.valueOf("s")![0]).toBe(1);
    expect(ev.valueOf("d")![0]).toBe(0);
    expect(ev.valueOf("mo")![0]).toBe(0);
  });

  it("tile repeats space and polar returns radius", () => {
    const g = createGraph();
    addNode(g, "uv", 0, 0, "uv");
    addNode(g, "tile", 0, 0, "t", { count: 4 });
    addNode(g, "polar", 0, 0, "p");
    connect(g, "uv", "t", "pos");
    connect(g, "uv", "p", "pos");
    const ev = new Evaluator(g);
    ev.evaluateAll({ ...ctx, px: 0.3, py: 0.4 });
    const t = ev.valueOf("t")!;
    expect(t[0]).toBeGreaterThanOrEqual(-0.5);
    expect(t[0]).toBeLessThan(0.5);
    expect(ev.valueOf("p")![0]).toBeCloseTo(0.5);
  });
});
