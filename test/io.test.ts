import { describe, expect, it } from "vitest";
import {
  parseProject,
  serializeProject,
  ProjectError,
  encodeGraphForUrl,
  decodeGraphFromUrl,
} from "../src/graph/serialize";
import { templates } from "../src/graph/templates";
import { History } from "../src/editor/history";
import { CanvasView, wirePath } from "../src/editor/view";
import { cloneGraph } from "../src/graph/graph";

describe("project files", () => {
  it("round-trips every template", () => {
    for (const t of templates) {
      const g = t.build();
      const parsed = parseProject(serializeProject(g, t.id));
      expect(parsed.graph).toEqual(g);
      expect(parsed.name).toBe(t.id);
    }
  });

  it("fills missing params with defaults", () => {
    const p = parseProject(
      JSON.stringify({
        format: "aetherflow-project",
        version: 1,
        graph: { nodes: [{ id: "n", type: "noise", x: 0, y: 0 }], edges: [] },
      }),
    );
    expect(p.graph.nodes[0]!.params.kind).toBe("fbm");
  });

  it("rejects invalid files", () => {
    const wrap = (graph: unknown) => JSON.stringify({ format: "aetherflow-project", version: 1, graph });
    expect(() => parseProject("{")).toThrow(ProjectError);
    expect(() => parseProject("3")).toThrow(/JSON object/);
    expect(() => parseProject("{}")).toThrow(/Not an AetherFlow/);
    expect(() => parseProject(JSON.stringify({ format: "aetherflow-project", version: 9 }))).toThrow(/version/);
    expect(() => parseProject(JSON.stringify({ format: "aetherflow-project", version: 1 }))).toThrow(/Missing/);
    expect(() => parseProject(wrap({ nodes: [{ id: "a", type: "weird", x: 0, y: 0 }], edges: [] }))).toThrow(
      /Unknown node type/,
    );
    expect(() =>
      parseProject(
        wrap({
          nodes: [
            { id: "a", type: "uv", x: 0, y: 0 },
            { id: "a", type: "uv", x: 0, y: 0 },
          ],
          edges: [],
        }),
      ),
    ).toThrow(/Duplicate/);
    expect(() => parseProject(wrap({ nodes: [{ id: "a", type: "uv", x: "0", y: 0 }], edges: [] }))).toThrow(/position/);
    expect(() =>
      parseProject(wrap({ nodes: [{ id: "a", type: "uv", x: 0, y: 0 }], edges: [{ from: "a", to: "b", port: "x" }] })),
    ).toThrow(/missing node/);
    const two = [
      { id: "a", type: "uv", x: 0, y: 0 },
      { id: "b", type: "noise", x: 0, y: 0 },
      { id: "c", type: "gradient", x: 0, y: 0 },
      { id: "o", type: "output", x: 0, y: 0 },
    ];
    expect(() => parseProject(wrap({ nodes: two, edges: [{ from: "a", to: "b", port: "nope" }] }))).toThrow(/no input/);
    expect(() => parseProject(wrap({ nodes: two, edges: [{ from: "o", to: "b", port: "pos" }] }))).toThrow(/no output/);
    expect(() =>
      parseProject(
        wrap({
          nodes: two,
          edges: [
            { from: "a", to: "b", port: "pos" },
            { from: "c", to: "b", port: "pos" },
          ],
        }),
      ),
    ).toThrow(/more than one wire/);
  });
});

describe("URL sharing", () => {
  it("round-trips a graph through the compressed link format", async () => {
    const g = templates[3]!.build();
    const code = await encodeGraphForUrl(g);
    expect(code.startsWith("z.") || code.startsWith("r.")).toBe(true);
    expect(await decodeGraphFromUrl(code)).toEqual(g);
  });

  it("rejects unknown encodings", async () => {
    await expect(decodeGraphFromUrl("q.abc")).rejects.toThrow(/encoding/);
  });
});

describe("history", () => {
  it("undoes and redoes changes", () => {
    const g0 = templates[0]!.build();
    const h = new History();
    const g1 = cloneGraph(g0);
    h.push(g0);
    g1.nodes[0]!.x = 999;
    const back = h.undo(g1)!;
    expect(back.nodes[0]!.x).toBe(g0.nodes[0]!.x);
    expect(h.canRedo()).toBe(true);
    const fwd = h.redo(back)!;
    expect(fwd.nodes[0]!.x).toBe(999);
    expect(h.undo(fwd)!.nodes[0]!.x).toBe(g0.nodes[0]!.x);
    expect(h.undo(g0)).toBeNull();
  });

  it("respects its size limit", () => {
    const h = new History(2);
    const g = templates[0]!.build();
    for (let i = 0; i < 5; i++) h.push(g);
    let count = 0;
    const cur = g;
    while (h.undo(cur)) count++;
    expect(count).toBe(2);
  });
});

describe("canvas view", () => {
  it("converts between world and screen", () => {
    const v = new CanvasView();
    v.x = 30;
    v.y = -10;
    v.zoom = 1.5;
    const [sx, sy] = v.toScreen(12, 40);
    const [wx, wy] = v.toWorld(sx, sy);
    expect(wx).toBeCloseTo(12);
    expect(wy).toBeCloseTo(40);
  });

  it("zooms around the cursor and fits bounds", () => {
    const v = new CanvasView();
    const before = v.toWorld(100, 80);
    v.zoomAt(100, 80, 2);
    const after = v.toWorld(100, 80);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
    v.fit(0, 0, 1000, 500, 800, 600);
    expect(v.zoom).toBeLessThan(1);
    const [cx] = v.toScreen(500, 250);
    expect(cx).toBeCloseTo(400);
  });

  it("builds wire paths", () => {
    expect(wirePath(0, 0, 100, 50)).toMatch(/^M 0 0 C /);
    expect(wirePath(100, 0, 0, 50)).toContain("C 150 0");
  });
});
