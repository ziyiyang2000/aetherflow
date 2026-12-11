import { addNode, connect, createGraph, type Graph } from "./graph";

type Params = Record<string, number | string>;
type Link = [from: string, to: string, port: string];

interface Builder {
  node(id: string, type: string, x: number, y: number, params?: Params): void;
  link(...links: Link[]): void;
  graph: Graph;
}

function builder(): Builder {
  const graph = createGraph();
  return {
    graph,
    node(id, type, x, y, params) {
      addNode(graph, type, x, y, id, params);
    },
    link(...links) {
      for (const [from, to, port] of links) {
        const r = connect(graph, from, to, port);
        if (!r.ok) throw new Error(`template link ${from} → ${to}.${port} failed: ${r.reason}`);
      }
    },
  };
}

export interface Template {
  id: string;
  name: string;
  nameZh: string;
  build(): Graph;
}

const COL = 250;
const ROW = 210;

export const templates: Template[] = [
  {
    id: "aurora",
    name: "Aurora flow",
    nameZh: "极光流动",
    build() {
      const b = builder();
      b.node("uv", "uv", 0, 0);
      b.node("time", "time", 0, ROW * 1.6, { speed: 0.15 });
      b.node("warp", "warp", COL, 0, { scale: 2.2, seed: 7 });
      b.node("noise", "noise", COL * 2, 0, { kind: "fbm", scale: 2.6, octaves: 5, seed: 3 });
      b.node("noise2", "noise", COL * 2, ROW * 1.4, { kind: "fbm", scale: 5, octaves: 3, seed: 11 });
      b.node("mix", "mix", COL * 3, ROW * 0.6, {});
      b.node("half", "number", COL * 2, ROW * 2.6, { value: 0.35 });
      b.node("ramp", "ramp", COL * 4, ROW * 0.6, {
        c0: "#02030f",
        c1: "#133c8a",
        c2: "#1fd1a5",
        c3: "#d9faff",
        stops: 4,
      });
      b.node("adjust", "adjust", COL * 5, ROW * 0.6, { contrast: 1.15, saturation: 1.2 });
      b.node("out", "output", COL * 6, ROW * 0.6);
      b.link(
        ["uv", "warp", "pos"],
        ["time", "warp", "z"],
        ["warp", "noise", "pos"],
        ["time", "noise", "z"],
        ["warp", "noise2", "pos"],
        ["noise", "mix", "a"],
        ["noise2", "mix", "b"],
        ["half", "mix", "t"],
        ["mix", "ramp", "t"],
        ["ramp", "adjust", "c"],
        ["adjust", "out", "color"],
      );
      return b.graph;
    },
  },
  {
    id: "plasma",
    name: "Neon plasma",
    nameZh: "霓虹等离子",
    build() {
      const b = builder();
      b.node("uv", "uv", 0, 0);
      b.node("time", "time", 0, ROW * 1.5, { speed: 0.4 });
      b.node("wx", "waves", COL, 0, { kind: "sine-x", freq: 2.5 });
      b.node("wy", "waves", COL, ROW, { kind: "sine-y", freq: 3.5 });
      b.node("rings", "waves", COL, ROW * 2, { kind: "interference", freq: 3 });
      b.node("sum1", "math", COL * 2, ROW * 0.5, { op: "add" });
      b.node("sum2", "math", COL * 3, ROW * 1.2, { op: "add" });
      b.node("scale", "math", COL * 4, ROW * 1.2, { op: "mul" });
      b.node("sixth", "number", COL * 3, ROW * 2.5, { value: 0.1667 });
      b.node("pal", "palette", COL * 5, ROW * 1.2, { preset: "neon" });
      b.node("out", "output", COL * 6, ROW * 1.2);
      b.link(
        ["uv", "wx", "pos"],
        ["uv", "wy", "pos"],
        ["uv", "rings", "pos"],
        ["time", "wx", "phase"],
        ["time", "rings", "phase"],
        ["wx", "sum1", "a"],
        ["wy", "sum1", "b"],
        ["sum1", "sum2", "a"],
        ["rings", "sum2", "b"],
        ["sum2", "scale", "a"],
        ["sixth", "scale", "b"],
        ["scale", "pal", "t"],
        ["pal", "out", "color"],
      );
      return b.graph;
    },
  },
  {
    id: "cells",
    name: "Organic cells",
    nameZh: "有机细胞",
    build() {
      const b = builder();
      b.node("uv", "uv", 0, 0);
      b.node("time", "time", 0, ROW * 1.4, { speed: 0.1 });
      b.node("warp", "warp", COL, 0, { scale: 3, seed: 5 });
      b.node("amt", "number", 0, ROW * 2.6, { value: 0.25 });
      b.node("worley", "noise", COL * 2, 0, { kind: "worley2", scale: 6, seed: 9 });
      b.node("cells", "noise", COL * 2, ROW * 1.4, { kind: "cells", scale: 6, seed: 9 });
      b.node("smooth", "smoothstep", COL * 3, 0, { edge0: 0.0, edge1: 0.25 });
      b.node("ramp", "ramp", COL * 3, ROW * 1.4, {
        c0: "#2b0a3d",
        c1: "#b5179e",
        c2: "#ff9e00",
        c3: "#fff3b0",
        stops: 3,
      });
      b.node("mul", "blend", COL * 4, ROW * 0.6, { mode: "multiply" });
      b.node("edge", "color", COL * 3, ROW * 2.8, { color: "#0b0314" });
      b.node("mix", "blend", COL * 5, ROW * 0.6, { mode: "normal" });
      b.node("out", "output", COL * 6, ROW * 0.6);
      b.link(
        ["uv", "warp", "pos"],
        ["amt", "warp", "amount"],
        ["time", "warp", "z"],
        ["warp", "worley", "pos"],
        ["warp", "cells", "pos"],
        ["worley", "smooth", "x"],
        ["cells", "ramp", "t"],
        ["edge", "mul", "base"],
        ["ramp", "mul", "top"],
        ["smooth", "mul", "opacity"],
        ["edge", "mix", "base"],
        ["ramp", "mix", "top"],
        ["smooth", "mix", "opacity"],
        ["mix", "out", "color"],
      );
      return b.graph;
    },
  },
  {
    id: "kaleido",
    name: "Kaleidoscope",
    nameZh: "万花筒",
    build() {
      const b = builder();
      b.node("uv", "uv", 0, 0);
      b.node("time", "time", 0, ROW * 1.5, { speed: 0.2 });
      b.node("polar", "polar", COL, 0);
      b.node("ang", "split", COL * 2, 0, { component: "y" });
      b.node("rad", "split", COL * 2, ROW, { component: "x" });
      b.node("segs", "math", COL * 3, 0, { op: "mul" });
      b.node("n", "number", COL * 2, ROW * 2, { value: 8 });
      b.node("fold", "unary", COL * 4, 0, { op: "fract" });
      b.node("mirror", "unary", COL * 5, 0, { op: "abs" });
      b.node("comb", "combine", COL * 6, ROW * 0.5);
      b.node("spin", "transform", COL * 7, ROW * 0.5, { scale: 1 });
      b.node("noise", "noise", COL * 8, ROW * 0.5, { kind: "fbm", scale: 4, octaves: 4, seed: 2 });
      b.node("ramp", "ramp", COL * 9, ROW * 0.5, {
        c0: "#10002b",
        c1: "#7b2cbf",
        c2: "#ff9100",
        c3: "#fdfcdc",
        stops: 4,
      });
      b.node("out", "output", COL * 10, ROW * 0.5);
      b.link(
        ["uv", "polar", "pos"],
        ["polar", "ang", "v"],
        ["polar", "rad", "v"],
        ["ang", "segs", "a"],
        ["n", "segs", "b"],
        ["segs", "fold", "x"],
        ["fold", "mirror", "x"],
        ["mirror", "comb", "x"],
        ["rad", "comb", "y"],
        ["comb", "spin", "pos"],
        ["time", "spin", "angle"],
        ["spin", "noise", "pos"],
        ["noise", "ramp", "t"],
        ["ramp", "out", "color"],
      );
      return b.graph;
    },
  },
  {
    id: "tiles",
    name: "Pulsing tiles",
    nameZh: "脉冲方格",
    build() {
      const b = builder();
      b.node("uv", "uv", 0, 0);
      b.node("time", "time", 0, ROW * 1.6, { speed: 0.5 });
      b.node("tile", "tile", COL, 0, { count: 7 });
      b.node("shape", "shape", COL * 2, 0, { kind: "box", size: 0.32, soft: 0.04 });
      b.node("dist", "vectormath", COL, ROW * 1.1, { op: "length" });
      b.node("rings", "waves", COL * 2, ROW * 1.1, { kind: "rings", freq: 2 });
      b.node("rot", "transform", COL, ROW * 2.4, { rotate: 45 });
      b.node("pal", "palette", COL * 3, ROW * 1.1, { preset: "sunset" });
      b.node("blend", "blend", COL * 4, ROW * 0.5, { mode: "normal" });
      b.node("bg", "color", COL * 3, ROW * 2.5, { color: "#0a0a1a" });
      b.node("out", "output", COL * 5, ROW * 0.5);
      b.link(
        ["uv", "dist", "a"],
        ["uv", "rot", "pos"],
        ["rot", "tile", "pos"],
        ["tile", "shape", "pos"],
        ["dist", "rings", "pos"],
        ["time", "rings", "phase"],
        ["rings", "pal", "t"],
        ["bg", "blend", "base"],
        ["pal", "blend", "top"],
        ["shape", "blend", "opacity"],
        ["blend", "out", "color"],
      );
      return b.graph;
    },
  },
];

export function templateById(id: string): Template | undefined {
  return templates.find((t) => t.id === id);
}
