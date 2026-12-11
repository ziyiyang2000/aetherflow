import { fbm, valueNoise3, worley } from "./noise";
import type { NodeSpec, ValueType, Vec4 } from "./types";

const N = (x = 0): Vec4 => [x, x, x, 1];
const V2 = (x = 0, y = 0): Vec4 => [x, y, 0, 1];
const C = (r = 0, g = 0, b = 0, a = 1): Vec4 => [r, g, b, a];

const num = (p: Record<string, number | string>, k: string, d = 0) => {
  const v = p[k];
  return typeof v === "number" && Number.isFinite(v) ? v : d;
};
const str = (p: Record<string, number | string>, k: string, d = "") => {
  const v = p[k];
  return typeof v === "string" ? v : d;
};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const fract = (x: number) => x - Math.floor(x);

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 1, 1];
  const n = parseInt(m[1]!, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  h = fract(h) * 6;
  const i = Math.floor(h);
  const f = h - i;
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  switch (i) {
    case 0:
      return [v, t, p];
    case 1:
      return [q, v, p];
    case 2:
      return [p, v, t];
    case 3:
      return [p, q, v];
    case 4:
      return [t, p, v];
    default:
      return [v, p, q];
  }
}

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

const luminance = (c: Vec4) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const scalar = (v: Vec4, type: string) => (type === "color" ? luminance(v) : v[0]);

const mathOps = [
  { value: "add", label: "A + B" },
  { value: "sub", label: "A − B" },
  { value: "mul", label: "A × B" },
  { value: "div", label: "A ÷ B" },
  { value: "pow", label: "A ^ B" },
  { value: "mod", label: "A mod B" },
  { value: "min", label: "min(A, B)" },
  { value: "max", label: "max(A, B)" },
  { value: "atan2", label: "atan2(A, B)" },
];

const unaryOps = [
  { value: "sin", label: "sin" },
  { value: "cos", label: "cos" },
  { value: "abs", label: "abs" },
  { value: "floor", label: "floor" },
  { value: "ceil", label: "ceil" },
  { value: "fract", label: "fract" },
  { value: "sqrt", label: "sqrt" },
  { value: "sign", label: "sign" },
  { value: "negate", label: "−x" },
  { value: "exp", label: "exp" },
  { value: "log", label: "log" },
  { value: "round", label: "round" },
];

const blendModes = [
  { value: "normal", label: "Normal" },
  { value: "add", label: "Add" },
  { value: "multiply", label: "Multiply" },
  { value: "screen", label: "Screen" },
  { value: "overlay", label: "Overlay" },
  { value: "difference", label: "Difference" },
  { value: "lighten", label: "Lighten" },
  { value: "darken", label: "Darken" },
];

function blendChannel(mode: string, a: number, b: number): number {
  switch (mode) {
    case "add":
      return a + b;
    case "multiply":
      return a * b;
    case "screen":
      return 1 - (1 - a) * (1 - b);
    case "overlay":
      return a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
    case "difference":
      return Math.abs(a - b);
    case "lighten":
      return Math.max(a, b);
    case "darken":
      return Math.min(a, b);
    default:
      return b;
  }
}

/**
 * Signed distance (approximate for stars, exact sign) to a regular polygon or star of
 * circumradius 1 centred at the origin, point up. Computed by testing the point against
 * every edge: minimum distance, and an even-odd crossing test for the sign.
 */
function sdPolygon(px: number, py: number, sides: number, star: number): number {
  const n = Math.max(3, Math.round(sides));
  const count = star > 0 ? n * 2 : n;
  const inner = 0.45;
  const vx: number[] = [];
  const vy: number[] = [];
  for (let k = 0; k < count; k++) {
    const a = Math.PI / 2 + (k * Math.PI * 2) / count;
    const r = star > 0 && k % 2 === 1 ? inner : 1;
    vx.push(Math.cos(a) * r);
    vy.push(Math.sin(a) * r);
  }
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const ax = vx[j]!;
    const ay = vy[j]!;
    const bx = vx[i]!;
    const by = vy[i]!;
    const sx = bx - ax;
    const sy = by - ay;
    const qx = px - ax;
    const qy = py - ay;
    const t = clamp01((qx * sx + qy * sy) / (sx * sx + sy * sy));
    best = Math.min(best, Math.hypot(qx - sx * t, qy - sy * t));
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? -best : best;
}

export const nodeSpecs: NodeSpec[] = [
  // ---------------------------------------------------------------- input
  {
    type: "uv",
    title: "UV Coordinates",
    titleZh: "UV 坐标",
    category: "input",
    description: "Pixel position centred at the origin, aspect-corrected, y up.",
    inputs: [],
    output: "vector2",
    compute: (_i, _p, ctx, out) => {
      out[0] = ctx.px;
      out[1] = ctx.py;
      out[2] = 0;
      out[3] = 1;
    },
  },
  {
    type: "time",
    title: "Time",
    titleZh: "时间",
    category: "input",
    description: "Timeline in seconds, multiplied by speed.",
    inputs: [],
    output: "number",
    params: [{ id: "speed", label: "Speed", labelZh: "速度", kind: "slider", default: 1, min: -4, max: 4, step: 0.05 }],
    compute: (_i, p, ctx, out) => {
      const v = ctx.t * num(p, "speed", 1);
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "number",
    title: "Number",
    titleZh: "数值",
    category: "input",
    description: "A constant number.",
    inputs: [],
    output: "number",
    params: [{ id: "value", label: "Value", labelZh: "值", kind: "number", default: 1, step: 0.1 }],
    compute: (_i, p, _c, out) => {
      const v = num(p, "value", 1);
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "slider",
    title: "Slider",
    titleZh: "滑块",
    category: "input",
    description: "A number controlled by a slider.",
    inputs: [],
    output: "number",
    params: [
      { id: "value", label: "Value", labelZh: "值", kind: "slider", default: 0.5, min: 0, max: 1, step: 0.01 },
      { id: "min", label: "Min", labelZh: "最小", kind: "number", default: 0 },
      { id: "max", label: "Max", labelZh: "最大", kind: "number", default: 1 },
    ],
    compute: (_i, p, _c, out) => {
      const v = num(p, "value", 0.5);
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "color",
    title: "Color",
    titleZh: "颜色",
    category: "input",
    description: "A constant colour.",
    inputs: [],
    output: "color",
    params: [{ id: "color", label: "Color", labelZh: "颜色", kind: "color", default: "#7c5cff" }],
    compute: (_i, p, _c, out) => {
      const [r, g, b] = hexToRgb(str(p, "color", "#7c5cff"));
      out[0] = r;
      out[1] = g;
      out[2] = b;
      out[3] = 1;
    },
  },

  // ---------------------------------------------------------------- generators
  {
    type: "noise",
    title: "Noise",
    titleZh: "噪声",
    category: "generator",
    description: "Value noise, fractal noise (fBm) or Worley cellular noise sampled at a 2D position.",
    inputs: [
      { id: "pos", label: "Position", type: "vector2", default: V2() },
      { id: "z", label: "Evolution", type: "number", default: N(0) },
    ],
    output: "number",
    params: [
      {
        id: "kind",
        label: "Type",
        labelZh: "类型",
        kind: "select",
        default: "fbm",
        options: [
          { value: "value", label: "Value" },
          { value: "fbm", label: "Fractal (fBm)" },
          { value: "worley", label: "Worley F1" },
          { value: "worley2", label: "Worley F2 − F1" },
          { value: "cells", label: "Worley cells" },
        ],
      },
      { id: "scale", label: "Scale", labelZh: "缩放", kind: "slider", default: 4, min: 0.1, max: 30, step: 0.1 },
      { id: "octaves", label: "Octaves", labelZh: "倍频层数", kind: "slider", default: 5, min: 1, max: 8, step: 1 },
      { id: "seed", label: "Seed", labelZh: "种子", kind: "seed", default: 1 },
    ],
    compute: (inp, p, _c, out) => {
      const s = num(p, "scale", 4);
      const x = inp[0]![0] * s;
      const y = inp[0]![1] * s;
      const z = inp[1]![0];
      const seed = num(p, "seed", 1);
      let v: number;
      switch (str(p, "kind", "fbm")) {
        case "value":
          v = valueNoise3(x, y, z, seed);
          break;
        case "worley":
          v = Math.min(1, worley(x + 0.31 * Math.sin(z), y + 0.31 * Math.cos(z), seed).f1);
          break;
        case "worley2": {
          const w = worley(x, y, seed);
          v = Math.min(1, w.f2 - w.f1);
          break;
        }
        case "cells":
          v = worley(x, y, seed).id;
          break;
        default:
          v = fbm(x, y, z, num(p, "octaves", 5), seed);
      }
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "gradient",
    title: "Gradient",
    titleZh: "渐变",
    category: "generator",
    description: "Linear, radial or angular gradient of the input position.",
    inputs: [{ id: "pos", label: "Position", type: "vector2", default: V2() }],
    output: "number",
    params: [
      {
        id: "kind",
        label: "Type",
        labelZh: "类型",
        kind: "select",
        default: "radial",
        options: [
          { value: "linear-x", label: "Linear X" },
          { value: "linear-y", label: "Linear Y" },
          { value: "radial", label: "Radial" },
          { value: "angular", label: "Angular" },
        ],
      },
    ],
    compute: (inp, p, ctx, out) => {
      const x = inp[0]![0];
      const y = inp[0]![1];
      let v: number;
      const aspect = ctx.width / Math.max(1, ctx.height);
      switch (str(p, "kind", "radial")) {
        case "linear-x":
          v = x / aspect + 0.5;
          break;
        case "linear-y":
          v = y + 0.5;
          break;
        case "angular":
          v = fract(Math.atan2(y, x) / (Math.PI * 2) + 0.5);
          break;
        default:
          v = 1 - Math.min(1, Math.hypot(x, y) * 2);
      }
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "shape",
    title: "Shape",
    titleZh: "形状",
    category: "generator",
    description: "Signed-distance shapes: circle, box, polygon, star, ring. Output is 1 inside, 0 outside (soft edge).",
    inputs: [{ id: "pos", label: "Position", type: "vector2", default: V2() }],
    output: "number",
    params: [
      {
        id: "kind",
        label: "Shape",
        labelZh: "形状",
        kind: "select",
        default: "circle",
        options: [
          { value: "circle", label: "Circle" },
          { value: "box", label: "Box" },
          { value: "polygon", label: "Polygon" },
          { value: "star", label: "Star" },
          { value: "ring", label: "Ring" },
        ],
      },
      { id: "size", label: "Size", labelZh: "大小", kind: "slider", default: 0.3, min: 0.01, max: 1, step: 0.005 },
      { id: "sides", label: "Sides", labelZh: "边数", kind: "slider", default: 5, min: 3, max: 12, step: 1 },
      {
        id: "soft",
        label: "Softness",
        labelZh: "柔和度",
        kind: "slider",
        default: 0.01,
        min: 0.001,
        max: 0.3,
        step: 0.001,
      },
    ],
    compute: (inp, p, _c, out) => {
      const x = inp[0]![0];
      const y = inp[0]![1];
      const size = Math.max(1e-4, num(p, "size", 0.3));
      let d: number;
      switch (str(p, "kind", "circle")) {
        case "box": {
          const qx = Math.abs(x) - size;
          const qy = Math.abs(y) - size;
          d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
          break;
        }
        case "polygon":
          d = sdPolygon(x / size, y / size, num(p, "sides", 5), 0) * size;
          break;
        case "star":
          d = sdPolygon(x / size, y / size, num(p, "sides", 5), 1) * size;
          break;
        case "ring":
          d = Math.abs(Math.hypot(x, y) - size) - size * 0.12;
          break;
        default:
          d = Math.hypot(x, y) - size;
      }
      const soft = Math.max(1e-4, num(p, "soft", 0.01));
      const v = 1 - clamp01((d + soft / 2) / soft);
      const s = v * v * (3 - 2 * v);
      out[0] = s;
      out[1] = s;
      out[2] = s;
      out[3] = 1;
    },
  },
  {
    type: "waves",
    title: "Waves",
    titleZh: "波纹",
    category: "generator",
    description: "Sine, triangle or square waves along an axis, or concentric rings / interference.",
    inputs: [
      { id: "pos", label: "Position", type: "vector2", default: V2() },
      { id: "phase", label: "Phase", type: "number", default: N(0) },
    ],
    output: "number",
    params: [
      {
        id: "kind",
        label: "Type",
        labelZh: "类型",
        kind: "select",
        default: "rings",
        options: [
          { value: "sine-x", label: "Sine X" },
          { value: "sine-y", label: "Sine Y" },
          { value: "rings", label: "Rings" },
          { value: "interference", label: "Interference" },
          { value: "checker", label: "Checker" },
        ],
      },
      { id: "freq", label: "Frequency", labelZh: "频率", kind: "slider", default: 6, min: 0.1, max: 40, step: 0.1 },
    ],
    compute: (inp, p, _c, out) => {
      const x = inp[0]![0];
      const y = inp[0]![1];
      const f = num(p, "freq", 6);
      const ph = inp[1]![0];
      let v: number;
      switch (str(p, "kind", "rings")) {
        case "sine-x":
          v = 0.5 + 0.5 * Math.sin((x * f + ph) * Math.PI * 2);
          break;
        case "sine-y":
          v = 0.5 + 0.5 * Math.sin((y * f + ph) * Math.PI * 2);
          break;
        case "interference":
          v =
            0.5 +
            0.25 * Math.sin((Math.hypot(x - 0.25, y) * f + ph) * Math.PI * 2) +
            0.25 * Math.sin((Math.hypot(x + 0.25, y) * f - ph) * Math.PI * 2);
          break;
        case "checker":
          v = (Math.floor(x * f) + Math.floor(y * f) + Math.floor(ph)) % 2 === 0 ? 1 : 0;
          break;
        default:
          v = 0.5 + 0.5 * Math.sin((Math.hypot(x, y) * f - ph) * Math.PI * 2);
      }
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },

  // ---------------------------------------------------------------- math
  {
    type: "math",
    title: "Math",
    titleZh: "运算",
    category: "math",
    description: "Binary arithmetic on two numbers.",
    inputs: [
      { id: "a", label: "A", type: "number", default: N(0) },
      { id: "b", label: "B", type: "number", default: N(1) },
    ],
    output: "number",
    params: [{ id: "op", label: "Operation", labelZh: "运算", kind: "select", default: "add", options: mathOps }],
    compute: (inp, p, _c, out) => {
      const a = inp[0]![0];
      const b = inp[1]![0];
      let v: number;
      switch (str(p, "op", "add")) {
        case "sub":
          v = a - b;
          break;
        case "mul":
          v = a * b;
          break;
        case "div":
          v = b === 0 ? 0 : a / b;
          break;
        case "pow":
          v = Math.pow(a, b);
          break;
        case "mod":
          v = b === 0 ? 0 : a - b * Math.floor(a / b);
          break;
        case "min":
          v = Math.min(a, b);
          break;
        case "max":
          v = Math.max(a, b);
          break;
        case "atan2":
          v = Math.atan2(a, b);
          break;
        default:
          v = a + b;
      }
      if (!Number.isFinite(v)) v = 0;
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "unary",
    title: "Function",
    titleZh: "函数",
    category: "math",
    description: "Unary math functions.",
    inputs: [{ id: "x", label: "X", type: "number", default: N(0) }],
    output: "number",
    params: [{ id: "op", label: "Function", labelZh: "函数", kind: "select", default: "sin", options: unaryOps }],
    compute: (inp, p, _c, out) => {
      const x = inp[0]![0];
      let v: number;
      switch (str(p, "op", "sin")) {
        case "cos":
          v = Math.cos(x);
          break;
        case "abs":
          v = Math.abs(x);
          break;
        case "floor":
          v = Math.floor(x);
          break;
        case "ceil":
          v = Math.ceil(x);
          break;
        case "fract":
          v = fract(x);
          break;
        case "sqrt":
          v = x < 0 ? 0 : Math.sqrt(x);
          break;
        case "sign":
          v = Math.sign(x);
          break;
        case "negate":
          v = -x;
          break;
        case "exp":
          v = Math.exp(x);
          break;
        case "log":
          v = x > 0 ? Math.log(x) : 0;
          break;
        case "round":
          v = Math.round(x);
          break;
        default:
          v = Math.sin(x);
      }
      if (!Number.isFinite(v)) v = 0;
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "maprange",
    title: "Map Range",
    titleZh: "范围映射",
    category: "math",
    description: "Linearly remap a value from one range to another, optionally clamped.",
    inputs: [{ id: "x", label: "X", type: "number", default: N(0) }],
    output: "number",
    params: [
      { id: "inMin", label: "In min", labelZh: "输入最小", kind: "number", default: 0 },
      { id: "inMax", label: "In max", labelZh: "输入最大", kind: "number", default: 1 },
      { id: "outMin", label: "Out min", labelZh: "输出最小", kind: "number", default: -1 },
      { id: "outMax", label: "Out max", labelZh: "输出最大", kind: "number", default: 1 },
      {
        id: "clamp",
        label: "Clamp",
        labelZh: "限制范围",
        kind: "select",
        default: "no",
        options: [
          { value: "no", label: "No" },
          { value: "yes", label: "Yes" },
        ],
      },
    ],
    compute: (inp, p, _c, out) => {
      const a = num(p, "inMin", 0);
      const b = num(p, "inMax", 1);
      const c = num(p, "outMin", -1);
      const d = num(p, "outMax", 1);
      let t = b === a ? 0 : (inp[0]![0] - a) / (b - a);
      if (str(p, "clamp", "no") === "yes") t = clamp01(t);
      const v = c + (d - c) * t;
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "smoothstep",
    title: "Smoothstep",
    titleZh: "平滑阶跃",
    category: "math",
    description: "Smooth Hermite interpolation between two edges.",
    inputs: [{ id: "x", label: "X", type: "number", default: N(0) }],
    output: "number",
    params: [
      { id: "edge0", label: "Edge 0", labelZh: "边缘 0", kind: "slider", default: 0.4, min: -1, max: 2, step: 0.01 },
      { id: "edge1", label: "Edge 1", labelZh: "边缘 1", kind: "slider", default: 0.6, min: -1, max: 2, step: 0.01 },
    ],
    compute: (inp, p, _c, out) => {
      const e0 = num(p, "edge0", 0.4);
      const e1 = num(p, "edge1", 0.6);
      const t = e1 === e0 ? (inp[0]![0] >= e1 ? 1 : 0) : clamp01((inp[0]![0] - e0) / (e1 - e0));
      const v = t * t * (3 - 2 * t);
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "mix",
    title: "Mix",
    titleZh: "混合",
    category: "math",
    description: "Linear interpolation between A and B by factor T. Works on numbers, vectors and colours.",
    inputs: [
      { id: "a", label: "A", type: "number", default: N(0) },
      { id: "b", label: "B", type: "number", default: N(1) },
      { id: "t", label: "T", type: "number", default: N(0.5) },
    ],
    output: "number",
    compute: (inp, _p, _c, out) => {
      const t = inp[2]![0];
      for (let k = 0; k < 4; k++) out[k] = inp[0]![k]! + (inp[1]![k]! - inp[0]![k]!) * t;
    },
  },

  // ---------------------------------------------------------------- vector
  {
    type: "split",
    title: "Split",
    titleZh: "拆分",
    category: "vector",
    description: "Read the X, Y, Z or W component of any value.",
    inputs: [{ id: "v", label: "Value", type: "vector2", default: V2() }],
    output: "number",
    params: [
      {
        id: "component",
        label: "Component",
        labelZh: "分量",
        kind: "select",
        default: "x",
        options: [
          { value: "x", label: "X / R" },
          { value: "y", label: "Y / G" },
          { value: "z", label: "Z / B" },
          { value: "w", label: "W / A" },
        ],
      },
    ],
    compute: (inp, p, _c, out) => {
      const idx = { x: 0, y: 1, z: 2, w: 3 }[str(p, "component", "x")] ?? 0;
      const v = inp[0]![idx]!;
      out[0] = v;
      out[1] = v;
      out[2] = v;
      out[3] = 1;
    },
  },
  {
    type: "combine",
    title: "Combine XY",
    titleZh: "合并 XY",
    category: "vector",
    description: "Build a 2D vector from two numbers.",
    inputs: [
      { id: "x", label: "X", type: "number", default: N(0) },
      { id: "y", label: "Y", type: "number", default: N(0) },
    ],
    output: "vector2",
    compute: (inp, _p, _c, out) => {
      out[0] = inp[0]![0];
      out[1] = inp[1]![0];
      out[2] = 0;
      out[3] = 1;
    },
  },
  {
    type: "transform",
    title: "Transform",
    titleZh: "变换",
    category: "vector",
    description: "Translate, rotate and scale a 2D position. Animate rotation with the Angle input.",
    inputs: [
      { id: "pos", label: "Position", type: "vector2", default: V2() },
      { id: "angle", label: "Angle +", type: "number", default: N(0) },
    ],
    output: "vector2",
    params: [
      { id: "tx", label: "Move X", labelZh: "平移 X", kind: "slider", default: 0, min: -1, max: 1, step: 0.005 },
      { id: "ty", label: "Move Y", labelZh: "平移 Y", kind: "slider", default: 0, min: -1, max: 1, step: 0.005 },
      { id: "rotate", label: "Rotate °", labelZh: "旋转 °", kind: "slider", default: 0, min: -180, max: 180, step: 1 },
      { id: "scale", label: "Scale", labelZh: "缩放", kind: "slider", default: 1, min: 0.05, max: 8, step: 0.05 },
    ],
    compute: (inp, p, _c, out) => {
      let x = inp[0]![0] - num(p, "tx", 0);
      let y = inp[0]![1] - num(p, "ty", 0);
      const a = (num(p, "rotate", 0) * Math.PI) / 180 + inp[1]![0];
      const c = Math.cos(-a);
      const s = Math.sin(-a);
      const rx = x * c - y * s;
      const ry = x * s + y * c;
      const sc = num(p, "scale", 1) || 1;
      x = rx * sc;
      y = ry * sc;
      out[0] = x;
      out[1] = y;
      out[2] = 0;
      out[3] = 1;
    },
  },
  {
    type: "polar",
    title: "Polar",
    titleZh: "极坐标",
    category: "vector",
    description: "Convert a position to (radius, angle / 2π).",
    inputs: [{ id: "pos", label: "Position", type: "vector2", default: V2() }],
    output: "vector2",
    compute: (inp, _p, _c, out) => {
      const x = inp[0]![0];
      const y = inp[0]![1];
      out[0] = Math.hypot(x, y);
      out[1] = Math.atan2(y, x) / (Math.PI * 2);
      out[2] = 0;
      out[3] = 1;
    },
  },
  {
    type: "tile",
    title: "Tile",
    titleZh: "平铺",
    category: "vector",
    description: "Repeat space into a grid of cells, each spanning -0.5..0.5.",
    inputs: [{ id: "pos", label: "Position", type: "vector2", default: V2() }],
    output: "vector2",
    params: [{ id: "count", label: "Cells", labelZh: "格子数", kind: "slider", default: 4, min: 1, max: 20, step: 1 }],
    compute: (inp, p, _c, out) => {
      const n = num(p, "count", 4);
      out[0] = fract(inp[0]![0] * n + 0.5) - 0.5;
      out[1] = fract(inp[0]![1] * n + 0.5) - 0.5;
      out[2] = 0;
      out[3] = 1;
    },
  },
  {
    type: "warp",
    title: "Warp",
    titleZh: "扭曲",
    category: "vector",
    description: "Displace a position with fractal noise (domain warping).",
    inputs: [
      { id: "pos", label: "Position", type: "vector2", default: V2() },
      { id: "amount", label: "Amount", type: "number", default: N(0.2) },
      { id: "z", label: "Evolution", type: "number", default: N(0) },
    ],
    output: "vector2",
    params: [
      { id: "scale", label: "Scale", labelZh: "缩放", kind: "slider", default: 3, min: 0.1, max: 20, step: 0.1 },
      { id: "seed", label: "Seed", labelZh: "种子", kind: "seed", default: 3 },
    ],
    compute: (inp, p, _c, out) => {
      const x = inp[0]![0];
      const y = inp[0]![1];
      const amt = inp[1]![0];
      const z = inp[2]![0];
      const s = num(p, "scale", 3);
      const seed = num(p, "seed", 3);
      out[0] = x + (fbm(x * s, y * s, z, 4, seed) - 0.5) * amt;
      out[1] = y + (fbm(x * s + 5.2, y * s + 1.3, z, 4, seed + 17) - 0.5) * amt;
      out[2] = 0;
      out[3] = 1;
    },
  },
  {
    type: "vectormath",
    title: "Vector Math",
    titleZh: "向量运算",
    category: "vector",
    description: "Length, distance, dot product, or component-wise add / subtract / multiply.",
    inputs: [
      { id: "a", label: "A", type: "vector2", default: V2() },
      { id: "b", label: "B", type: "vector2", default: V2() },
    ],
    output: "vector2",
    params: [
      {
        id: "op",
        label: "Operation",
        labelZh: "运算",
        kind: "select",
        default: "length",
        options: [
          { value: "length", label: "Length(A)" },
          { value: "distance", label: "Distance(A, B)" },
          { value: "dot", label: "Dot(A, B)" },
          { value: "add", label: "A + B" },
          { value: "sub", label: "A − B" },
          { value: "mul", label: "A × B" },
          { value: "normalize", label: "Normalize(A)" },
        ],
      },
    ],
    compute: (inp, p, _c, out) => {
      const a = inp[0]!;
      const b = inp[1]!;
      out[2] = 0;
      out[3] = 1;
      switch (str(p, "op", "length")) {
        case "distance": {
          const v = Math.hypot(a[0] - b[0], a[1] - b[1]);
          out[0] = v;
          out[1] = v;
          break;
        }
        case "dot": {
          const v = a[0] * b[0] + a[1] * b[1];
          out[0] = v;
          out[1] = v;
          break;
        }
        case "add":
          out[0] = a[0] + b[0];
          out[1] = a[1] + b[1];
          break;
        case "sub":
          out[0] = a[0] - b[0];
          out[1] = a[1] - b[1];
          break;
        case "mul":
          out[0] = a[0] * b[0];
          out[1] = a[1] * b[1];
          break;
        case "normalize": {
          const l = Math.hypot(a[0], a[1]) || 1;
          out[0] = a[0] / l;
          out[1] = a[1] / l;
          break;
        }
        default: {
          const v = Math.hypot(a[0], a[1]);
          out[0] = v;
          out[1] = v;
        }
      }
    },
  },

  // ---------------------------------------------------------------- color
  {
    type: "ramp",
    title: "Color Ramp",
    titleZh: "颜色渐变",
    category: "color",
    description: "Map a number in 0..1 to a gradient between two, three or four colours.",
    inputs: [{ id: "t", label: "Factor", type: "number", default: N(0.5) }],
    output: "color",
    params: [
      { id: "c0", label: "Color 1", labelZh: "颜色 1", kind: "color", default: "#05051a" },
      { id: "c1", label: "Color 2", labelZh: "颜色 2", kind: "color", default: "#5b2a86" },
      { id: "c2", label: "Color 3", labelZh: "颜色 3", kind: "color", default: "#ff6f91" },
      { id: "c3", label: "Color 4", labelZh: "颜色 4", kind: "color", default: "#ffe66d" },
      { id: "stops", label: "Stops", labelZh: "色标数", kind: "slider", default: 4, min: 2, max: 4, step: 1 },
    ],
    compute: (inp, p, _c, out) => {
      const stops = Math.max(2, Math.min(4, Math.round(num(p, "stops", 4))));
      const t = clamp01(inp[0]![0]) * (stops - 1);
      const i = Math.min(stops - 2, Math.floor(t));
      const f = t - i;
      const a = hexToRgb(str(p, `c${i}`, "#000000"));
      const b = hexToRgb(str(p, `c${i + 1}`, "#ffffff"));
      const s = f * f * (3 - 2 * f);
      out[0] = a[0] + (b[0] - a[0]) * s;
      out[1] = a[1] + (b[1] - a[1]) * s;
      out[2] = a[2] + (b[2] - a[2]) * s;
      out[3] = 1;
    },
  },
  {
    type: "palette",
    title: "Cosine Palette",
    titleZh: "余弦调色板",
    category: "color",
    description: "Smooth procedural palette: color = a + b·cos(2π(c·t + d)).",
    inputs: [{ id: "t", label: "T", type: "number", default: N(0) }],
    output: "color",
    params: [
      {
        id: "preset",
        label: "Palette",
        labelZh: "调色板",
        kind: "select",
        default: "aurora",
        options: [
          { value: "aurora", label: "Aurora" },
          { value: "sunset", label: "Sunset" },
          { value: "ocean", label: "Ocean" },
          { value: "neon", label: "Neon" },
          { value: "mono", label: "Mono" },
        ],
      },
    ],
    compute: (inp, p, _c, out) => {
      const t = inp[0]![0];
      let a = [0.5, 0.5, 0.5];
      let b = [0.5, 0.5, 0.5];
      let c = [1, 1, 1];
      let d = [0.0, 0.33, 0.67];
      switch (str(p, "preset", "aurora")) {
        case "sunset":
          d = [0.0, 0.1, 0.2];
          c = [1, 1, 0.5];
          break;
        case "ocean":
          a = [0.0, 0.5, 0.5];
          b = [0.0, 0.5, 0.5];
          d = [0.0, 0.1, 0.2];
          break;
        case "neon":
          c = [2, 1, 0];
          d = [0.5, 0.2, 0.25];
          break;
        case "mono":
          c = [1, 1, 1];
          d = [0, 0, 0];
          break;
      }
      for (let k = 0; k < 3; k++) out[k] = a[k]! + b[k]! * Math.cos(Math.PI * 2 * (c[k]! * t + d[k]!));
      out[3] = 1;
    },
  },
  {
    type: "rgb",
    title: "Combine RGB",
    titleZh: "合并 RGB",
    category: "color",
    description: "Build a colour from red, green and blue numbers.",
    inputs: [
      { id: "r", label: "R", type: "number", default: N(0) },
      { id: "g", label: "G", type: "number", default: N(0) },
      { id: "b", label: "B", type: "number", default: N(0) },
    ],
    output: "color",
    compute: (inp, _p, _c, out) => {
      out[0] = inp[0]![0];
      out[1] = inp[1]![0];
      out[2] = inp[2]![0];
      out[3] = 1;
    },
  },
  {
    type: "hsv",
    title: "HSV to RGB",
    titleZh: "HSV 转 RGB",
    category: "color",
    description: "Build a colour from hue (0..1), saturation and value.",
    inputs: [
      { id: "h", label: "H", type: "number", default: N(0) },
      { id: "s", label: "S", type: "number", default: N(1) },
      { id: "v", label: "V", type: "number", default: N(1) },
    ],
    output: "color",
    compute: (inp, _p, _c, out) => {
      const [r, g, b] = hsvToRgb(inp[0]![0], clamp01(inp[1]![0]), clamp01(inp[2]![0]));
      out[0] = r;
      out[1] = g;
      out[2] = b;
      out[3] = 1;
    },
  },
  {
    type: "blend",
    title: "Blend",
    titleZh: "图层混合",
    category: "color",
    description: "Blend two colours with a blend mode and opacity.",
    inputs: [
      { id: "base", label: "Base", type: "color", default: C(0, 0, 0) },
      { id: "top", label: "Top", type: "color", default: C(1, 1, 1) },
      { id: "opacity", label: "Opacity", type: "number", default: N(1) },
    ],
    output: "color",
    params: [{ id: "mode", label: "Mode", labelZh: "模式", kind: "select", default: "normal", options: blendModes }],
    compute: (inp, p, _c, out) => {
      const mode = str(p, "mode", "normal");
      const o = clamp01(inp[2]![0]);
      for (let k = 0; k < 3; k++) {
        const a = inp[0]![k]!;
        out[k] = a + (blendChannel(mode, a, inp[1]![k]!) - a) * o;
      }
      out[3] = 1;
    },
  },
  {
    type: "adjust",
    title: "Adjust Color",
    titleZh: "色彩调整",
    category: "color",
    description: "Brightness, contrast, saturation and hue shift.",
    inputs: [{ id: "c", label: "Color", type: "color", default: C(0.5, 0.5, 0.5) }],
    output: "color",
    params: [
      {
        id: "brightness",
        label: "Brightness",
        labelZh: "亮度",
        kind: "slider",
        default: 0,
        min: -1,
        max: 1,
        step: 0.01,
      },
      { id: "contrast", label: "Contrast", labelZh: "对比度", kind: "slider", default: 1, min: 0, max: 3, step: 0.01 },
      {
        id: "saturation",
        label: "Saturation",
        labelZh: "饱和度",
        kind: "slider",
        default: 1,
        min: 0,
        max: 3,
        step: 0.01,
      },
      {
        id: "hue",
        label: "Hue shift",
        labelZh: "色相偏移",
        kind: "slider",
        default: 0,
        min: -0.5,
        max: 0.5,
        step: 0.005,
      },
    ],
    compute: (inp, p, _c, out) => {
      const c = inp[0]!;
      const [h, s, v] = rgbToHsv(c[0], c[1], c[2]);
      const [r, g, b] = hsvToRgb(h + num(p, "hue", 0), clamp01(s * num(p, "saturation", 1)), v);
      const br = num(p, "brightness", 0);
      const ct = num(p, "contrast", 1);
      const f = (x: number) => (x - 0.5) * ct + 0.5 + br;
      out[0] = f(r);
      out[1] = f(g);
      out[2] = f(b);
      out[3] = c[3];
    },
  },

  // ---------------------------------------------------------------- output
  {
    type: "output",
    title: "Output",
    titleZh: "输出",
    category: "output",
    description: "The final image. Numbers are shown as greyscale.",
    inputs: [{ id: "color", label: "Color", type: "color", default: C(0, 0, 0) }],
  },
];

export const specByType = new Map(nodeSpecs.map((s) => [s.type, s]));

export function getSpec(type: string): NodeSpec {
  const s = specByType.get(type);
  if (!s) throw new Error(`Unknown node type: ${type}`);
  return s;
}

/** Convert a value from one port type to another. */
export function convert(v: Vec4, from: ValueType, to: ValueType, out: Vec4): void {
  if (from === to) {
    out[0] = v[0];
    out[1] = v[1];
    out[2] = v[2];
    out[3] = v[3];
    return;
  }
  if (to === "number") {
    const s = scalar(v, from);
    out[0] = s;
    out[1] = s;
    out[2] = s;
    out[3] = 1;
    return;
  }
  if (to === "color") {
    if (from === "number") {
      out[0] = v[0];
      out[1] = v[0];
      out[2] = v[0];
      out[3] = 1;
    } else {
      out[0] = v[0];
      out[1] = v[1];
      out[2] = 0;
      out[3] = 1;
    }
    return;
  }
  // to vector2
  if (from === "number") {
    out[0] = v[0];
    out[1] = v[0];
  } else {
    out[0] = v[0];
    out[1] = v[1];
  }
  out[2] = 0;
  out[3] = 1;
}
