import { incomingEdge, topoSort, type Graph, type GraphNode } from "./graph";
import { convert, getSpec } from "./nodes";
import type { EvalContext, NodeSpec, ValueType, Vec4 } from "./types";

interface CompiledNode {
  node: GraphNode;
  spec: NodeSpec;
  /** For each input: source compiled index, or -1 for default. */
  sources: Int32Array;
  inputs: Vec4[];
  out: Vec4;
  type: ValueType;
  /** Optional per-node preview buffer filled during rendering. */
  preview: Float32Array | null;
  previewSize: number;
}

/**
 * Compiles a graph into a flat evaluation plan. Compilation happens once per graph change;
 * per-pixel evaluation then walks the plan in topological order without allocations.
 */
export class Evaluator {
  private plan: CompiledNode[] = [];
  private outputIndex = -1;
  readonly cyclic: boolean;
  private indexById = new Map<string, number>();

  constructor(graph: Graph) {
    const { order, cyclic } = topoSort(graph);
    this.cyclic = cyclic.size > 0;
    for (const node of order) {
      if (cyclic.has(node.id)) continue;
      const spec = getSpec(node.type);
      this.indexById.set(node.id, this.plan.length);
      this.plan.push({
        node,
        spec,
        sources: new Int32Array(spec.inputs.length).fill(-1),
        inputs: spec.inputs.map((p) => [...p.default] as Vec4),
        out: [0, 0, 0, 1],
        type: spec.output ?? "color",
        preview: null,
        previewSize: 0,
      });
    }
    for (const c of this.plan) {
      c.spec.inputs.forEach((port, i) => {
        const e = incomingEdge(graph, c.node.id, port.id);
        if (!e) return;
        const src = this.indexById.get(e.from);
        if (src !== undefined) c.sources[i] = src;
      });
    }
    // If there are several Output nodes, the last one wins.
    for (let i = 0; i < this.plan.length; i++) if (this.plan[i]!.node.type === "output") this.outputIndex = i;
  }

  get nodeCount(): number {
    return this.plan.length;
  }

  /** Enable a small preview image (size × size RGB floats) for a node. */
  setPreview(nodeId: string, size: number): void {
    const i = this.indexById.get(nodeId);
    if (i === undefined) return;
    const c = this.plan[i]!;
    if (c.previewSize !== size || !c.preview) {
      c.preview = new Float32Array(size * size * 3);
      c.previewSize = size;
    }
  }

  getPreview(nodeId: string): { data: Float32Array; size: number } | null {
    const i = this.indexById.get(nodeId);
    if (i === undefined) return null;
    const c = this.plan[i]!;
    return c.preview ? { data: c.preview, size: c.previewSize } : null;
  }

  previewNodes(): string[] {
    return this.plan.filter((c) => c.preview).map((c) => c.node.id);
  }

  /** Evaluate every node at the context point. */
  evaluateAll(ctx: EvalContext): void {
    for (let n = 0; n < this.plan.length; n++) {
      const c = this.plan[n]!;
      for (let i = 0; i < c.inputs.length; i++) {
        const s = c.sources[i]!;
        const dst = c.inputs[i]!;
        if (s >= 0) {
          const src = this.plan[s]!;
          convert(src.out, src.type, c.spec.inputs[i]!.type, dst);
        } else {
          const d = c.spec.inputs[i]!.default;
          dst[0] = d[0];
          dst[1] = d[1];
          dst[2] = d[2];
          dst[3] = d[3];
        }
      }
      if (c.spec.compute) {
        c.spec.compute(c.inputs, c.node.params, ctx, c.out);
      } else {
        const v = c.inputs[0];
        if (v) {
          c.out[0] = v[0];
          c.out[1] = v[1];
          c.out[2] = v[2];
          c.out[3] = v[3];
        }
      }
    }
  }

  /** Output colour at the context point, written to out (RGB). */
  evaluate(ctx: EvalContext, out: Vec4): void {
    this.evaluateAll(ctx);
    if (this.outputIndex < 0) {
      out[0] = out[1] = out[2] = 0;
      out[3] = 1;
      return;
    }
    const o = this.plan[this.outputIndex]!.out;
    out[0] = o[0];
    out[1] = o[1];
    out[2] = o[2];
    out[3] = o[3];
  }

  /** Value of a node's output after the last evaluateAll call. */
  valueOf(nodeId: string): Vec4 | null {
    const i = this.indexById.get(nodeId);
    return i === undefined ? null : ([...this.plan[i]!.out] as Vec4);
  }

  /** Render the output into an RGBA byte buffer of size width × height. */
  render(data: Uint8ClampedArray, width: number, height: number, t: number, previews = false): void {
    const ctx: EvalContext = { u: 0, v: 0, px: 0, py: 0, t, width, height };
    const out: Vec4 = [0, 0, 0, 1];
    const aspect = width / Math.max(1, height);
    let p = 0;
    for (let y = 0; y < height; y++) {
      const v = 1 - (y + 0.5) / height;
      ctx.v = v;
      ctx.py = v - 0.5;
      for (let x = 0; x < width; x++) {
        const u = (x + 0.5) / width;
        ctx.u = u;
        ctx.px = (u - 0.5) * aspect;
        this.evaluate(ctx, out);
        data[p++] = toByte(out[0]);
        data[p++] = toByte(out[1]);
        data[p++] = toByte(out[2]);
        data[p++] = 255;
        if (previews) this.samplePreviews(x, y, width, height);
      }
    }
  }

  private samplePreviews(x: number, y: number, width: number, height: number): void {
    for (const c of this.plan) {
      const size = c.previewSize;
      if (!c.preview || size === 0) continue;
      const sx = Math.min(size - 1, Math.floor(((x + 0.5) / width) * size));
      const sy = Math.min(size - 1, Math.floor(((y + 0.5) / height) * size));
      const cx = Math.min(width - 1, Math.floor(((sx + 0.5) / size) * width));
      const cy = Math.min(height - 1, Math.floor(((sy + 0.5) / size) * height));
      if (x !== cx || y !== cy) continue;
      const idx = (sy * size + sx) * 3;
      const src = c.out;
      if (c.type === "vector2") {
        c.preview[idx] = src[0] + 0.5;
        c.preview[idx + 1] = src[1] + 0.5;
        c.preview[idx + 2] = 0.5;
      } else if (c.type === "color" || c.node.type === "output") {
        c.preview[idx] = src[0];
        c.preview[idx + 1] = src[1];
        c.preview[idx + 2] = src[2];
      } else {
        c.preview[idx] = src[0];
        c.preview[idx + 1] = src[0];
        c.preview[idx + 2] = src[0];
      }
    }
  }
}

export function toByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * 255);
}
