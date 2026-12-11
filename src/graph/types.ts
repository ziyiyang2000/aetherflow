/**
 * Every value flowing through a wire is a 4-component vector (x, y, z, w).
 * Scalars use x, 2D vectors use x/y, colours use x/y/z as RGB and w as alpha.
 * Using one representation keeps the evaluator allocation-free and makes
 * automatic conversions between types simple and predictable.
 */
export type ValueType = "number" | "vector2" | "color";

export type Vec4 = [number, number, number, number];

export interface EvalContext {
  /** Normalised horizontal coordinate of the pixel being evaluated, 0..1 (left to right). */
  u: number;
  /** Normalised vertical coordinate, 0..1 (bottom to top). */
  v: number;
  /** Horizontal coordinate centred and aspect-corrected, roughly -aspect/2..aspect/2. */
  px: number;
  /** Vertical coordinate centred, -0.5..0.5. */
  py: number;
  /** Time in seconds on the animation timeline. */
  t: number;
  width: number;
  height: number;
}

export type ParamKind = "number" | "slider" | "select" | "color" | "seed";

export interface ParamSpec {
  id: string;
  label: string;
  labelZh?: string;
  kind: ParamKind;
  default: number | string;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
}

export interface PortSpec {
  id: string;
  label: string;
  type: ValueType;
  /** Default when nothing is connected. */
  default: Vec4;
}

export type NodeCategory = "input" | "generator" | "math" | "vector" | "color" | "output";

export interface NodeSpec {
  type: string;
  title: string;
  titleZh: string;
  category: NodeCategory;
  description: string;
  inputs: PortSpec[];
  output?: ValueType;
  params?: ParamSpec[];
  /** Compute the node output. `inputs[i]` corresponds to `spec.inputs[i]`. */
  compute?(inputs: Vec4[], params: Record<string, number | string>, ctx: EvalContext, out: Vec4): void;
}
