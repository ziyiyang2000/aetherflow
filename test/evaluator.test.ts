import { describe, expect, it } from "vitest";
import { addNode, connect, createGraph } from "../src/graph/graph";
import { Evaluator, toByte } from "../src/graph/evaluator";
import { convert, hexToRgb, hsvToRgb, rgbToHex, rgbToHsv } from "../src/graph/nodes";
import { fbm, hash2, valueNoise2, valueNoise3, worley } from "../src/graph/noise";
import { templates } from "../src/graph/templates";
import type { EvalContext, Vec4 } from "../src/graph/types";

const ctx = (u = 0.5, v = 0.5, t = 0): EvalContext => ({ u, v, px: u - 0.5, py: v - 0.5, t, width: 100, height: 100 });

describe("evaluator", () => {
  it("evaluates constants and math", () => {
    const g = createGraph();
    addNode(g, "number", 0, 0, "a", { value: 2 });
    addNode(g, "number", 0, 0, "b", { value: 3 });
    addNode(g, "math", 0, 0, "m", { op: "mul" });
    addNode(g, "unary", 0, 0, "f", { op: "negate" });
    addNode(g, "output", 0, 0, "out");
    connect(g, "a", "m", "a");
    connect(g, "b", "m", "b");
    connect(g, "m", "f", "x");
    connect(g, "f", "out", "color");
    const ev = new Evaluator(g);
    ev.evaluateAll(ctx());
    expect(ev.valueOf("m")![0]).toBe(6);
    const out: Vec4 = [0, 0, 0, 0];
    ev.evaluate(ctx(), out);
    expect(out[0]).toBe(-6);
  });

  it("converts numbers to greyscale colours and colours to luminance", () => {
    const o: Vec4 = [0, 0, 0, 0];
    convert([0.25, 0.25, 0.25, 1], "number", "color", o);
    expect(o).toEqual([0.25, 0.25, 0.25, 1]);
    convert([1, 1, 1, 1], "color", "number", o);
    expect(o[0]).toBeCloseTo(1, 6);
    convert([0.2, 0.7, 0, 1], "vector2", "color", o);
    expect(o).toEqual([0.2, 0.7, 0, 1]);
  });

  it("uses port defaults when inputs are not connected", () => {
    const g = createGraph();
    addNode(g, "mix", 0, 0, "mix");
    addNode(g, "output", 0, 0, "out");
    connect(g, "mix", "out", "color");
    const ev = new Evaluator(g);
    const out: Vec4 = [0, 0, 0, 0];
    ev.evaluate(ctx(), out);
    expect(out[0]).toBeCloseTo(0.5);
  });

  it("renders black when there is no output node", () => {
    const g = createGraph();
    addNode(g, "number", 0, 0, "a");
    const data = new Uint8ClampedArray(4 * 4 * 4);
    new Evaluator(g).render(data, 4, 4, 0);
    expect([...data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
  });

  it("is deterministic and animates over time", () => {
    const t = templates[0]!;
    const a = new Uint8ClampedArray(32 * 32 * 4);
    const b = new Uint8ClampedArray(32 * 32 * 4);
    const c = new Uint8ClampedArray(32 * 32 * 4);
    new Evaluator(t.build()).render(a, 32, 32, 0);
    new Evaluator(t.build()).render(b, 32, 32, 0);
    new Evaluator(t.build()).render(c, 32, 32, 5);
    expect([...a]).toEqual([...b]);
    expect([...a]).not.toEqual([...c]);
  });

  it("renders every template with visible variation and no cycles", () => {
    for (const t of templates) {
      const ev = new Evaluator(t.build());
      expect(ev.cyclic, t.id).toBe(false);
      const w = 48;
      const data = new Uint8ClampedArray(w * w * 4);
      ev.render(data, w, w, 1);
      const values = new Set<number>();
      for (let i = 0; i < data.length; i += 4) values.add(data[i]! * 65536 + data[i + 1]! * 256 + data[i + 2]!);
      expect(values.size, t.id).toBeGreaterThan(20);
    }
  });

  it("fills node preview thumbnails", () => {
    const t = templates[1]!;
    const g = t.build();
    const ev = new Evaluator(g);
    ev.setPreview("uv", 8);
    const data = new Uint8ClampedArray(64 * 64 * 4);
    ev.render(data, 64, 64, 0, true);
    const p = ev.getPreview("uv")!;
    expect(p.size).toBe(8);
    expect(p.data.some((v) => v !== 0)).toBe(true);
    expect(ev.previewNodes()).toEqual(["uv"]);
  });

  it("survives cycles in imported graphs", () => {
    const g = createGraph();
    addNode(g, "math", 0, 0, "a");
    addNode(g, "math", 0, 0, "b");
    addNode(g, "output", 0, 0, "out");
    g.edges.push({ id: "1", from: "a", to: "b", port: "a" }, { id: "2", from: "b", to: "a", port: "a" });
    connect(g, "b", "out", "color");
    const ev = new Evaluator(g);
    expect(ev.cyclic).toBe(true);
    const out: Vec4 = [1, 1, 1, 1];
    ev.evaluate(ctx(), out);
    expect(out.every(Number.isFinite)).toBe(true);
  });

  it("clamps bytes", () => {
    expect(toByte(-1)).toBe(0);
    expect(toByte(2)).toBe(255);
    expect(toByte(NaN)).toBe(0);
    expect(toByte(0.5)).toBe(128);
  });
});

describe("colour helpers", () => {
  it("converts hex, rgb and hsv", () => {
    expect(hexToRgb("#ff8000")[0]).toBeCloseTo(1);
    expect(hexToRgb("garbage")).toEqual([1, 1, 1]);
    expect(rgbToHex(1, 0.5, 0)).toBe("#ff8000");
    const [h, s, v] = rgbToHsv(0, 0, 1);
    expect(h).toBeCloseTo(2 / 3);
    expect(s).toBeCloseTo(1);
    expect(v).toBe(1);
    const rgb = hsvToRgb(h, s, v);
    expect(rgb[2]).toBeCloseTo(1);
    expect(rgbToHsv(0.5, 0.5, 0.5)[1]).toBe(0);
  });
});

describe("noise", () => {
  it("hash is deterministic and in [0, 1)", () => {
    expect(hash2(3, 4, 5)).toBe(hash2(3, 4, 5));
    for (let i = 0; i < 500; i++) {
      const h = hash2(i, i * 7, 1);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it("value noise stays within [0, 1] and is continuous", () => {
    for (let i = 0; i < 300; i++) {
      const x = i * 0.37;
      const y = i * 0.11;
      const n = valueNoise2(x, y, 2);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      expect(Math.abs(valueNoise3(x, y, 0.3, 2) - valueNoise3(x + 1e-4, y, 0.3, 2))).toBeLessThan(1e-2);
    }
  });

  it("fbm and worley return sane values", () => {
    const f = fbm(0.3, 0.7, 0, 5, 1);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThanOrEqual(1);
    const w = worley(1.2, 3.4, 4);
    expect(w.f1).toBeLessThanOrEqual(w.f2);
    expect(w.id).toBeGreaterThanOrEqual(0);
  });
});
