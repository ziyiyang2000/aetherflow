import { cloneGraph, type Graph } from "./graph";
import { specByType } from "./nodes";

export interface ProjectFile {
  format: "aetherflow-project";
  version: 1;
  name?: string;
  graph: Graph;
}

export class ProjectError extends Error {}

export function serializeProject(graph: Graph, name?: string): string {
  const file: ProjectFile = {
    format: "aetherflow-project",
    version: 1,
    ...(name ? { name } : {}),
    graph: cloneGraph(graph),
  };
  return JSON.stringify(file, null, 2);
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Parse and validate a project file. Unknown node types, dangling and duplicate wires are rejected. */
export function parseProject(text: string): { graph: Graph; name?: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectError("File is not valid JSON");
  }
  if (typeof raw !== "object" || raw === null) throw new ProjectError("Project must be a JSON object");
  const o = raw as Record<string, unknown>;
  if (o.format !== "aetherflow-project") throw new ProjectError('Not an AetherFlow project (missing "format")');
  if (o.version !== 1) throw new ProjectError(`Unsupported project version: ${String(o.version)}`);
  const g = o.graph as Record<string, unknown> | undefined;
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges))
    throw new ProjectError('Missing "graph" with nodes and edges');
  if (g.nodes.length > 2000) throw new ProjectError("Project has too many nodes (limit 2000)");
  const graph: Graph = { nodes: [], edges: [] };
  const ids = new Set<string>();
  for (const n of g.nodes as Record<string, unknown>[]) {
    if (!n || typeof n.id !== "string" || typeof n.type !== "string")
      throw new ProjectError("Each node needs string id and type");
    if (!specByType.has(n.type)) throw new ProjectError(`Unknown node type "${n.type}"`);
    if (ids.has(n.id)) throw new ProjectError(`Duplicate node id "${n.id}"`);
    if (!finite(n.x) || !finite(n.y)) throw new ProjectError(`Node "${n.id}" has invalid position`);
    ids.add(n.id);
    const spec = specByType.get(n.type)!;
    const params: Record<string, number | string> = {};
    for (const p of spec.params ?? []) params[p.id] = p.default;
    const given = (n.params ?? {}) as Record<string, unknown>;
    if (typeof given !== "object") throw new ProjectError(`Node "${n.id}" has invalid params`);
    for (const [k, v] of Object.entries(given)) {
      if (!(k in params)) continue;
      if (typeof v === "number" ? !Number.isFinite(v) : typeof v !== "string")
        throw new ProjectError(`Node "${n.id}" param "${k}" is invalid`);
      params[k] = v as number | string;
    }
    graph.nodes.push({ id: n.id, type: n.type, x: n.x, y: n.y, params });
  }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const usedInputs = new Set<string>();
  for (const e of g.edges as Record<string, unknown>[]) {
    if (!e || typeof e.from !== "string" || typeof e.to !== "string" || typeof e.port !== "string")
      throw new ProjectError("Each edge needs from, to and port");
    const src = byId.get(e.from);
    const dst = byId.get(e.to);
    if (!src || !dst) throw new ProjectError(`Edge references missing node (${e.from} → ${e.to})`);
    if (!specByType.get(src.type)!.output) throw new ProjectError(`Node "${src.id}" has no output`);
    if (!specByType.get(dst.type)!.inputs.some((p) => p.id === e.port))
      throw new ProjectError(`Node "${dst.id}" has no input "${e.port}"`);
    const key = `${e.to}:${e.port}`;
    if (usedInputs.has(key)) throw new ProjectError(`Input "${e.port}" of "${e.to}" has more than one wire`);
    usedInputs.add(key);
    graph.edges.push({
      id: typeof e.id === "string" ? e.id : `e${graph.edges.length}`,
      from: e.from,
      to: e.to,
      port: e.port,
    });
  }
  return { graph, ...(typeof o.name === "string" ? { name: o.name } : {}) };
}

// ---------------------------------------------------------------- URL sharing

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const blob = new Blob([bytes as BlobPart]);
  const compressed = blob.stream().pipeThrough(stream);
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

/** Encode a graph for a URL hash: JSON → deflate → base64url (falls back to plain base64url). */
export async function encodeGraphForUrl(graph: Graph): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ graph: cloneGraph(graph) }));
  if (typeof CompressionStream === "undefined") return "r." + toBase64Url(json);
  return "z." + toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

export async function decodeGraphFromUrl(code: string): Promise<Graph> {
  const [kind, payload] = [code.slice(0, 2), code.slice(2)];
  let bytes = fromBase64Url(payload);
  if (kind === "z.") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  else if (kind !== "r.") throw new ProjectError("Unknown link encoding");
  const obj = JSON.parse(new TextDecoder().decode(bytes)) as { graph: unknown };
  return parseProject(JSON.stringify({ format: "aetherflow-project", version: 1, graph: obj.graph })).graph;
}
