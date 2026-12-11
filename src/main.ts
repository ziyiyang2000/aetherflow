import "./style.css";
import {
  addNode,
  cloneGraph,
  connect,
  disconnect,
  findNode,
  newId,
  removeNode,
  topoSort,
  type Graph,
  type GraphNode,
} from "./graph/graph";
import { Evaluator, toByte } from "./graph/evaluator";
import { getSpec, nodeSpecs } from "./graph/nodes";
import { decodeGraphFromUrl, encodeGraphForUrl, parseProject, ProjectError, serializeProject } from "./graph/serialize";
import { templateById, templates } from "./graph/templates";
import type { NodeCategory, ParamSpec } from "./graph/types";
import { History } from "./editor/history";
import { CanvasView, wirePath } from "./editor/view";
import { applyLang, type Lang } from "./ui/i18n";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

const canvasEl = $("canvas");
const worldEl = $("world");
const nodesEl = $("nodes");
const wiresEl = $<SVGSVGElement>("wires");
const gridEl = $("grid");
const previewCanvas = $<HTMLCanvasElement>("preview");
const previewCtx = previewCanvas.getContext("2d")!;

const NODE_W = 200;
const PREVIEW_SIZE = 40;

const view = new CanvasView();
let graph: Graph = templateById("aurora")!.build();
let evaluator = new Evaluator(graph);
let history = new History();
let selected: string | null = null;
let lang: Lang = "en";
let time = 0;
let playing = true;
let dirty = true;
let previewRes = 384;
let renderMs = 0;

const categoryColor: Record<NodeCategory, string> = {
  input: "#22d3ee",
  generator: "#a78bfa",
  math: "#fbbf24",
  vector: "#a3e635",
  color: "#f472b6",
  output: "#fb7185",
};

const categoryName: Record<NodeCategory, [string, string]> = {
  input: ["Inputs", "输入"],
  generator: ["Generators", "生成器"],
  math: ["Math", "数学"],
  vector: ["Vectors", "向量"],
  color: ["Color", "颜色"],
  output: ["Output", "输出"],
};

const zh = () => lang === "zh";

// ------------------------------------------------------------------ history helpers
let pendingSnapshot: Graph | null = null;

function beginChange(): void {
  if (!pendingSnapshot) pendingSnapshot = cloneGraph(graph);
}

function endChange(): void {
  if (pendingSnapshot) {
    if (JSON.stringify(pendingSnapshot) !== JSON.stringify(graph)) history.push(pendingSnapshot);
    pendingSnapshot = null;
  }
}

function recompile(): void {
  evaluator = new Evaluator(graph);
  for (const n of graph.nodes) evaluator.setPreview(n.id, PREVIEW_SIZE);
  dirty = true;
}

// ------------------------------------------------------------------ library
function renderLibrary(): void {
  const list = $("library-list");
  const q = $<HTMLInputElement>("search").value.trim().toLowerCase();
  list.innerHTML = "";
  const cats: NodeCategory[] = ["input", "generator", "math", "vector", "color", "output"];
  for (const cat of cats) {
    const specs = nodeSpecs.filter(
      (s) =>
        s.category === cat && (!q || s.title.toLowerCase().includes(q) || s.titleZh.includes(q) || s.type.includes(q)),
    );
    if (!specs.length) continue;
    const h = document.createElement("div");
    h.className = "lib-cat";
    h.textContent = categoryName[cat][zh() ? 1 : 0];
    list.appendChild(h);
    for (const s of specs) {
      const item = document.createElement("div");
      item.className = "lib-item";
      item.draggable = true;
      item.title = s.description;
      item.innerHTML = `<span class="lib-dot" style="background:${categoryColor[cat]}"></span><span>${zh() ? s.titleZh : s.title}</span>`;
      item.addEventListener("dblclick", () => {
        const rect = canvasEl.getBoundingClientRect();
        const [wx, wy] = view.toWorld(rect.width / 2, rect.height / 2);
        addNodeAt(s.type, wx - NODE_W / 2 + Math.random() * 40, wy - 60 + Math.random() * 40);
      });
      item.addEventListener("dragstart", (e) => e.dataTransfer?.setData("text/aetherflow-node", s.type));
      list.appendChild(item);
    }
  }
}
$("search").addEventListener("input", renderLibrary);

canvasEl.addEventListener("dragover", (e) => e.preventDefault());
canvasEl.addEventListener("drop", (e) => {
  e.preventDefault();
  const type = e.dataTransfer?.getData("text/aetherflow-node");
  if (!type) return;
  const rect = canvasEl.getBoundingClientRect();
  const [wx, wy] = view.toWorld(e.clientX - rect.left, e.clientY - rect.top);
  addNodeAt(type, wx - NODE_W / 2, wy - 16);
});

function addNodeAt(type: string, x: number, y: number): void {
  beginChange();
  const n = addNode(graph, type, Math.round(x), Math.round(y));
  endChange();
  selected = n.id;
  recompile();
  renderAll();
}

// ------------------------------------------------------------------ nodes DOM
const nodeEls = new Map<string, HTMLElement>();

function paramControl(node: GraphNode, p: ParamSpec): HTMLElement {
  const row = document.createElement("label");
  row.className = "param";
  const label = document.createElement("span");
  label.textContent = zh() && p.labelZh ? p.labelZh : p.label;
  row.appendChild(label);
  const value = node.params[p.id] ?? p.default;
  const apply = (v: number | string, commit: boolean) => {
    beginChange();
    node.params[p.id] = v;
    if (commit) endChange();
    dirty = true;
  };
  if (p.kind === "select") {
    const sel = document.createElement("select");
    for (const o of p.options ?? []) {
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label;
      sel.appendChild(opt);
    }
    sel.value = String(value);
    sel.addEventListener("change", () => {
      apply(sel.value, true);
      renderInspector();
    });
    row.appendChild(sel);
  } else if (p.kind === "color") {
    const inp = document.createElement("input");
    inp.type = "color";
    inp.value = String(value);
    inp.addEventListener("input", () => apply(inp.value, false));
    inp.addEventListener("change", () => endChange());
    row.appendChild(inp);
  } else if (p.kind === "slider") {
    const wrap = document.createElement("div");
    wrap.className = "slider-wrap";
    const inp = document.createElement("input");
    inp.type = "range";
    let min = p.min ?? 0;
    let max = p.max ?? 1;
    if (p.id === "value") {
      // Slider node: range comes from its min/max params.
      min = Number(node.params.min ?? min);
      max = Number(node.params.max ?? max);
    }
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(p.id === "value" ? Math.max(1e-4, (max - min) / 200) : (p.step ?? 0.01));
    inp.value = String(value);
    const out = document.createElement("output");
    out.textContent = fmtNum(Number(value));
    inp.addEventListener("input", () => {
      apply(Number(inp.value), false);
      out.textContent = fmtNum(Number(inp.value));
    });
    inp.addEventListener("change", () => endChange());
    wrap.append(inp, out);
    row.appendChild(wrap);
  } else {
    const inp = document.createElement("input");
    inp.type = "number";
    inp.step = String(p.step ?? (p.kind === "seed" ? 1 : 0.1));
    inp.value = String(value);
    inp.addEventListener("input", () => {
      const v = Number(inp.value);
      if (Number.isFinite(v)) apply(v, false);
    });
    inp.addEventListener("change", () => {
      endChange();
      if (node.type === "slider") renderAll();
    });
    row.appendChild(inp);
  }
  row.addEventListener("pointerdown", (e) => e.stopPropagation());
  return row;
}

function fmtNum(v: number): string {
  return Math.abs(v) >= 100 ? v.toFixed(0) : Number(v.toFixed(2)).toString();
}

function buildNode(node: GraphNode): HTMLElement {
  const spec = getSpec(node.type);
  const el = document.createElement("div");
  el.className = "node";
  el.dataset.id = node.id;
  el.style.width = `${NODE_W}px`;

  const head = document.createElement("div");
  head.className = "node-head";
  head.innerHTML = `<span class="stripe" style="background:${categoryColor[spec.category]}"></span><span class="node-title">${
    zh() ? spec.titleZh : spec.title
  }</span>`;
  el.appendChild(head);

  const body = document.createElement("div");
  body.className = "node-body";
  for (const port of spec.inputs) {
    const row = document.createElement("div");
    row.className = "port-row";
    row.innerHTML = `<span class="port in t-${port.type}" data-node="${node.id}" data-port="${port.id}" data-dir="in"></span><span>${port.label}</span>`;
    body.appendChild(row);
  }
  if (spec.output) {
    const row = document.createElement("div");
    row.className = "port-row out";
    row.innerHTML = `<span>${spec.output === "vector2" ? "Vector" : spec.output === "color" ? "Color" : "Value"}</span><span class="port out t-${spec.output}" data-node="${node.id}" data-port="out" data-dir="out"></span>`;
    body.appendChild(row);
  }
  for (const p of spec.params ?? []) body.appendChild(paramControl(node, p));
  const thumb = document.createElement("canvas");
  thumb.className = "node-preview";
  thumb.width = PREVIEW_SIZE;
  thumb.height = PREVIEW_SIZE;
  thumb.dataset.preview = node.id;
  body.appendChild(thumb);
  el.appendChild(body);

  el.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).classList.contains("port")) return;
    selected = node.id;
    updateSelection();
    renderInspector();
  });

  head.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    selected = node.id;
    updateSelection();
    renderInspector();
    const startX = e.clientX;
    const startY = e.clientY;
    const ox = node.x;
    const oy = node.y;
    beginChange();
    head.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      node.x = Math.round(ox + (ev.clientX - startX) / view.zoom);
      node.y = Math.round(oy + (ev.clientY - startY) / view.zoom);
      positionNode(node);
      renderWires();
    };
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      endChange();
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
  });

  return el;
}

function positionNode(node: GraphNode): void {
  const el = nodeEls.get(node.id);
  if (el) {
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
  }
}

function renderNodes(): void {
  nodesEl.innerHTML = "";
  nodeEls.clear();
  for (const node of graph.nodes) {
    const el = buildNode(node);
    nodesEl.appendChild(el);
    nodeEls.set(node.id, el);
    positionNode(node);
  }
  updateSelection();
}

function updateSelection(): void {
  for (const [id, el] of nodeEls) el.classList.toggle("selected", id === selected);
}

// ------------------------------------------------------------------ wires
function portCenter(nodeId: string, port: string, dir: "in" | "out"): [number, number] | null {
  const el = nodeEls.get(nodeId);
  if (!el) return null;
  const p = el.querySelector<HTMLElement>(`.port[data-dir="${dir}"]${dir === "in" ? `[data-port="${port}"]` : ""}`);
  if (!p) return null;
  // Use offsets rather than getBoundingClientRect so the result is in world coordinates.
  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = p;
  while (cur && cur !== worldEl) {
    x += cur.offsetLeft;
    y += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return [x + p.offsetWidth / 2, y + p.offsetHeight / 2];
}

let pendingWire: { from: string; x: number; y: number } | { to: string; port: string; x: number; y: number } | null =
  null;

function renderWires(): void {
  const parts: string[] = [];
  for (const e of graph.edges) {
    const a = portCenter(e.from, "out", "out");
    const b = portCenter(e.to, e.port, "in");
    if (!a || !b) continue;
    const src = findNode(graph, e.from);
    const type = src ? (getSpec(src.type).output ?? "number") : "number";
    const stroke = type === "color" ? "#f472b6" : type === "vector2" ? "#a3e635" : "#22d3ee";
    parts.push(
      `<path class="wire" data-edge="${e.id}" d="${wirePath(a[0], a[1], b[0], b[1])}" stroke="${stroke}" opacity="0.85"><title>${
        zh() ? "双击删除连线" : "Double-click to delete wire"
      }</title></path>`,
    );
  }
  if (pendingWire) {
    if ("from" in pendingWire) {
      const a = portCenter(pendingWire.from, "out", "out");
      if (a) parts.push(`<path class="wire pending" d="${wirePath(a[0], a[1], pendingWire.x, pendingWire.y)}"/>`);
    } else {
      const b = portCenter(pendingWire.to, pendingWire.port, "in");
      if (b) parts.push(`<path class="wire pending" d="${wirePath(pendingWire.x, pendingWire.y, b[0], b[1])}"/>`);
    }
  }
  wiresEl.innerHTML = parts.join("");
}

wiresEl.addEventListener("dblclick", (e) => {
  const path = (e.target as Element).closest<SVGPathElement>(".wire[data-edge]");
  if (!path) return;
  beginChange();
  disconnect(graph, path.dataset.edge!);
  endChange();
  recompile();
  renderWires();
});

function portUnder(clientX: number, clientY: number): HTMLElement | null {
  const el = document.elementFromPoint(clientX, clientY);
  if (!el) return null;
  const port = el.closest<HTMLElement>(".port");
  if (port) return port;
  const row = el.closest<HTMLElement>(".port-row");
  return row?.querySelector<HTMLElement>(".port") ?? null;
}

nodesEl.addEventListener("pointerdown", (e) => {
  const port = (e.target as HTMLElement).closest<HTMLElement>(".port");
  if (!port) return;
  e.stopPropagation();
  e.preventDefault();
  const nodeId = port.dataset.node!;
  const dir = port.dataset.dir as "in" | "out";
  const rect = canvasEl.getBoundingClientRect();
  const toWorld = (ev: { clientX: number; clientY: number }) =>
    view.toWorld(ev.clientX - rect.left, ev.clientY - rect.top);

  // Dragging from an occupied input detaches the existing wire and drags its source end.
  let detachedFrom: string | null = null;
  if (dir === "in") {
    const existing = graph.edges.find((ed) => ed.to === nodeId && ed.port === port.dataset.port);
    if (existing) {
      detachedFrom = existing.from;
      beginChange();
      disconnect(graph, existing.id);
      recompile();
    }
  }
  const [wx, wy] = toWorld(e);
  if (dir === "out" || detachedFrom) pendingWire = { from: detachedFrom ?? nodeId, x: wx, y: wy };
  else pendingWire = { to: nodeId, port: port.dataset.port!, x: wx, y: wy };
  renderWires();

  const move = (ev: PointerEvent) => {
    if (!pendingWire) return;
    const [x, y] = toWorld(ev);
    pendingWire.x = x;
    pendingWire.y = y;
    document.querySelectorAll(".port.hover").forEach((p) => p.classList.remove("hover"));
    portUnder(ev.clientX, ev.clientY)?.classList.add("hover");
    renderWires();
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.querySelectorAll(".port.hover").forEach((p) => p.classList.remove("hover"));
    const target = portUnder(ev.clientX, ev.clientY);
    let result: ReturnType<typeof connect> | null = null;
    if (pendingWire && target) {
      const tNode = target.dataset.node!;
      const tDir = target.dataset.dir;
      if ("from" in pendingWire && tDir === "in") {
        beginChange();
        result = connect(graph, pendingWire.from, tNode, target.dataset.port!);
      } else if ("to" in pendingWire && tDir === "out") {
        beginChange();
        result = connect(graph, tNode, pendingWire.to, pendingWire.port);
      }
    }
    pendingWire = null;
    if (result && !result.ok) {
      toast(
        result.reason === "cycle"
          ? zh()
            ? "不能连接：会形成循环"
            : "Cannot connect: that would create a cycle"
          : zh()
            ? "无法连接"
            : "Cannot connect",
      );
    }
    if (result) endChange();
    else if (detachedFrom) endChange();
    recompile();
    renderWires();
    updateStats();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
});

// ------------------------------------------------------------------ canvas pan/zoom
let panning: { x: number; y: number; vx: number; vy: number } | null = null;
canvasEl.addEventListener("pointerdown", (e) => {
  if (
    e.target !== canvasEl &&
    e.target !== gridEl &&
    e.target !== worldEl &&
    !(e.target as Element).classList?.contains("nodes")
  )
    return;
  selected = null;
  updateSelection();
  renderInspector();
  panning = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  canvasEl.classList.add("panning");
  canvasEl.setPointerCapture(e.pointerId);
});
canvasEl.addEventListener("pointermove", (e) => {
  if (!panning) return;
  view.x = panning.vx + (e.clientX - panning.x);
  view.y = panning.vy + (e.clientY - panning.y);
  applyView();
});
const endPan = () => {
  panning = null;
  canvasEl.classList.remove("panning");
};
canvasEl.addEventListener("pointerup", endPan);
canvasEl.addEventListener("pointercancel", endPan);
canvasEl.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const rect = canvasEl.getBoundingClientRect();
    view.zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
    applyView();
  },
  { passive: false },
);

function applyView(): void {
  worldEl.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  const s = 24 * view.zoom;
  const big = s * 5;
  gridEl.style.backgroundSize = `${big}px ${big}px, ${big}px ${big}px, ${s}px ${s}px, ${s}px ${s}px`;
  gridEl.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $("zoom-badge").textContent = `${Math.round(view.zoom * 100)}%`;
}

function nodeHeight(id: string): number {
  return nodeEls.get(id)?.offsetHeight ?? 120;
}

function fitView(): void {
  if (!graph.nodes.length) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of graph.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + NODE_W);
    maxY = Math.max(maxY, n.y + nodeHeight(n.id));
  }
  view.fit(minX, minY, maxX, maxY, canvasEl.clientWidth, canvasEl.clientHeight);
  applyView();
}
$("fit").addEventListener("click", fitView);

/** Layered layout: columns by longest path from sources, rows stacked within a column. */
function autoLayout(): void {
  beginChange();
  const { order } = topoSort(graph);
  const depth = new Map<string, number>();
  for (const n of order) {
    let d = 0;
    for (const e of graph.edges) if (e.to === n.id) d = Math.max(d, (depth.get(e.from) ?? 0) + 1);
    depth.set(n.id, d);
  }
  const columns = new Map<number, GraphNode[]>();
  for (const n of order) {
    const d = depth.get(n.id) ?? 0;
    if (!columns.has(d)) columns.set(d, []);
    columns.get(d)!.push(n);
  }
  for (const [d, nodes] of columns) {
    let y = 0;
    for (const n of nodes) {
      n.x = d * (NODE_W + 70);
      n.y = y;
      y += nodeHeight(n.id) + 30;
    }
  }
  // Centre columns vertically.
  const heights = [...columns.values()].map((nodes) => {
    const last = nodes[nodes.length - 1]!;
    return last.y + nodeHeight(last.id);
  });
  const maxH = Math.max(...heights);
  let i = 0;
  for (const nodes of columns.values()) {
    const shift = (maxH - heights[i]!) / 2;
    for (const n of nodes) n.y = Math.round(n.y + shift);
    i++;
  }
  endChange();
  renderAll();
  fitView();
}
$("layout").addEventListener("click", autoLayout);

// ------------------------------------------------------------------ inspector / stats
function renderInspector(): void {
  const el = $("inspector");
  const node = selected ? findNode(graph, selected) : undefined;
  if (!node) {
    const outputs = graph.nodes.filter((n) => n.type === "output").length;
    el.innerHTML = `<h3>${zh() ? "图概览" : "Graph overview"}</h3><p>${
      zh()
        ? "选择一个节点查看说明。每个节点下方的小图是该节点在整张图上的输出预览。"
        : "Select a node to see what it does. The thumbnail under each node previews that node's output across the image."
    }</p><div class="meta">${graph.nodes.length} ${zh() ? "个节点" : "nodes"} · ${graph.edges.length} ${zh() ? "条连线" : "wires"} · ${outputs} ${
      zh() ? "个输出" : "output"
    }</div>`;
    return;
  }
  const spec = getSpec(node.type);
  const inputs = spec.inputs
    .map((p) => `<span class="lib-dot t-${p.type}" style="display:inline-block;margin-right:4px"></span>${p.label}`)
    .join(" · ");
  el.innerHTML = `<h3>${zh() ? spec.titleZh : spec.title}</h3><p>${spec.description}</p><div class="meta">${
    spec.inputs.length ? `${zh() ? "输入" : "Inputs"}: ${inputs}<br>` : ""
  }${spec.output ? `${zh() ? "输出" : "Output"}: ${spec.output}` : ""}</div>
  <div style="margin-top:10px;display:flex;gap:6px"><button class="btn" id="dup-btn">${zh() ? "复制" : "Duplicate"}</button><button class="btn" id="del-btn">${
    zh() ? "删除" : "Delete"
  }</button></div>`;
  $("dup-btn").addEventListener("click", duplicateSelected);
  $("del-btn").addEventListener("click", deleteSelected);
}

function updateStats(): void {
  $("stats").textContent =
    `${graph.nodes.length} ${zh() ? "节点" : "nodes"} · ${graph.edges.length} ${zh() ? "连线" : "wires"}`;
  $<HTMLButtonElement>("undo").disabled = !history.canUndo();
  $<HTMLButtonElement>("redo").disabled = !history.canRedo();
}

function renderAll(): void {
  renderNodes();
  renderWires();
  renderInspector();
  updateStats();
  dirty = true;
}

// ------------------------------------------------------------------ editing actions
function deleteSelected(): void {
  if (!selected) return;
  beginChange();
  removeNode(graph, selected);
  endChange();
  selected = null;
  recompile();
  renderAll();
}

function duplicateSelected(): void {
  const node = selected ? findNode(graph, selected) : undefined;
  if (!node) return;
  beginChange();
  const copy = addNode(graph, node.type, node.x + 30, node.y + 30, newId("n"), node.params);
  endChange();
  selected = copy.id;
  recompile();
  renderAll();
}

function undo(): void {
  const g = history.undo(graph);
  if (!g) return;
  graph = g;
  selected = null;
  recompile();
  renderAll();
}

function redo(): void {
  const g = history.redo(graph);
  if (!g) return;
  graph = g;
  selected = null;
  recompile();
  renderAll();
}
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);

window.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  const typing = t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA");
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
    return;
  }
  if (typing) return;
  if (mod && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicateSelected();
  } else if (e.key === "Delete" || e.key === "Backspace") {
    deleteSelected();
  } else if (e.key === " ") {
    e.preventDefault();
    togglePlay();
  } else if (e.key === "f" || e.key === "F") {
    fitView();
  }
});

// ------------------------------------------------------------------ rendering
let previewBuffer = new Uint8ClampedArray(previewRes * previewRes * 4);
let imageData = previewCtx.createImageData(previewRes, previewRes);

function setPreviewRes(res: number): void {
  previewRes = res;
  previewCanvas.width = res;
  previewCanvas.height = res;
  previewBuffer = new Uint8ClampedArray(res * res * 4);
  imageData = previewCtx.createImageData(res, res);
}
$("resolution").addEventListener("change", (e) => {
  setPreviewRes(Number((e.target as HTMLSelectElement).value));
  dirty = true;
});

function drawThumbnails(): void {
  for (const n of graph.nodes) {
    const c = nodesEl.querySelector<HTMLCanvasElement>(`canvas[data-preview="${n.id}"]`);
    const p = evaluator.getPreview(n.id);
    if (!c || !p) continue;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(p.size, p.size);
    for (let i = 0; i < p.size * p.size; i++) {
      img.data[i * 4] = toByte(p.data[i * 3]!);
      img.data[i * 4 + 1] = toByte(p.data[i * 3 + 1]!);
      img.data[i * 4 + 2] = toByte(p.data[i * 3 + 2]!);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
}

let last = performance.now();
let thumbTimer = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (playing) {
    time += dt;
    dirty = true;
    $<HTMLInputElement>("timeline").value = String(Math.min(60, time));
  }
  if (dirty) {
    dirty = false;
    const t0 = performance.now();
    evaluator.render(previewBuffer, previewRes, previewRes, time, false);
    imageData.data.set(previewBuffer);
    previewCtx.putImageData(imageData, 0, 0);
    renderMs = renderMs * 0.8 + (performance.now() - t0) * 0.2;
    $("time-label").textContent = `${time.toFixed(2)}s`;
    thumbTimer += dt;
    if (thumbTimer > 0.25 || !playing) {
      thumbTimer = 0;
      const small = 96;
      const buf = new Uint8ClampedArray(small * small * 4);
      evaluator.render(buf, small, small, time, true);
      drawThumbnails();
    }
    $("perf").textContent =
      `${previewRes}×${previewRes} · ${renderMs.toFixed(1)} ms/${zh() ? "帧" : "frame"} · ${evaluator.nodeCount} ${
        zh() ? "个节点参与计算" : "nodes evaluated"
      }`;
  }
  requestAnimationFrame(frame);
}

function togglePlay(): void {
  playing = !playing;
  $("play").textContent = playing ? "❚❚" : "▶";
}
$("play").addEventListener("click", togglePlay);
$("restart").addEventListener("click", () => {
  time = 0;
  dirty = true;
});
$("timeline").addEventListener("input", (e) => {
  time = Number((e.target as HTMLInputElement).value);
  playing = false;
  $("play").textContent = "▶";
  dirty = true;
});

// ------------------------------------------------------------------ files / export / share
function toast(msg: string): void {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  window.setTimeout(() => (t.hidden = true), 2400);
}

function download(blob: Blob, filename: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$("save").addEventListener("click", () =>
  download(new Blob([serializeProject(graph)], { type: "application/json" }), "aetherflow-project.json"),
);
const fileInput = $<HTMLInputElement>("file");
$("open").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  try {
    const { graph: g } = parseProject(await f.text());
    loadGraph(g);
    toast(zh() ? "项目已打开" : "Project opened");
  } catch (e) {
    toast(e instanceof ProjectError ? e.message : String(e));
  }
  fileInput.value = "";
});

$("share").addEventListener("click", async () => {
  const code = await encodeGraphForUrl(graph);
  const url = `${location.origin}${location.pathname}#g=${code}${lang === "zh" ? "&lang=zh" : ""}`;
  history2Replace(url);
  try {
    await navigator.clipboard.writeText(url);
    toast(zh() ? "链接已复制" : "Link copied");
  } catch {
    toast(url);
  }
});
function history2Replace(url: string): void {
  window.history.replaceState(null, "", url);
}

function loadGraph(g: Graph, snapshot = true): void {
  if (snapshot) beginChange();
  graph = g;
  if (snapshot) endChange();
  selected = null;
  recompile();
  renderAll();
  fitView();
}

$("export-png").addEventListener("click", () => {
  const size = Number($<HTMLSelectElement>("export-size").value);
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const buf = new Uint8ClampedArray(size * size * 4);
  const t0 = performance.now();
  evaluator.render(buf, size, size, time, false);
  const img = ctx.createImageData(size, size);
  img.data.set(buf);
  ctx.putImageData(img, 0, 0);
  c.toBlob((b) => b && download(b, `aetherflow-${size}.png`), "image/png");
  toast(`${zh() ? "已导出" : "Exported"} ${size}×${size} PNG (${(performance.now() - t0).toFixed(0)} ms)`);
});

let recorder: MediaRecorder | null = null;
$("record").addEventListener("click", () => {
  if (recorder) return;
  if (typeof MediaRecorder === "undefined" || !previewCanvas.captureStream) {
    toast(zh() ? "此浏览器不支持录制" : "Recording is not supported in this browser");
    return;
  }
  const stream = previewCanvas.captureStream(30);
  const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    download(new Blob(chunks, { type: "video/webm" }), "aetherflow.webm");
    recorder = null;
    $("record").classList.remove("recording");
    $("record").textContent = zh() ? "● 录制 6 秒 WebM" : "● Record 6s WebM";
  };
  playing = true;
  $("play").textContent = "❚❚";
  recorder.start();
  $("record").classList.add("recording");
  $("record").textContent = zh() ? "录制中…" : "Recording…";
  window.setTimeout(() => recorder?.stop(), 6000);
});

// ------------------------------------------------------------------ templates / language / help
const menu = $("templates-menu");
function renderTemplatesMenu(): void {
  menu.innerHTML = "";
  for (const t of templates) {
    const b = document.createElement("button");
    b.textContent = zh() ? t.nameZh : t.name;
    b.dataset.template = t.id;
    b.addEventListener("click", () => {
      loadGraph(t.build());
      menu.hidden = true;
    });
    menu.appendChild(b);
  }
  const blank = document.createElement("button");
  blank.textContent = zh() ? "空白画布（仅输出）" : "Blank (output only)";
  blank.addEventListener("click", () => {
    const g: Graph = { nodes: [], edges: [] };
    addNode(g, "output", 300, 100, "out");
    loadGraph(g);
    menu.hidden = true;
  });
  menu.appendChild(blank);
}
$("templates-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  menu.hidden = !menu.hidden;
});
window.addEventListener("click", () => (menu.hidden = true));

function setLang(l: Lang): void {
  lang = l;
  applyLang(lang);
  $("lang").textContent = lang === "zh" ? "EN" : "中文";
  $<HTMLInputElement>("search").placeholder = zh() ? "搜索节点…" : "Search nodes…";
  renderLibrary();
  renderTemplatesMenu();
  renderAll();
}
$("lang").addEventListener("click", () => setLang(lang === "zh" ? "en" : "zh"));
const helpDialog = $<HTMLDialogElement>("help-dialog");
$("help").addEventListener("click", () => helpDialog.showModal());

// ------------------------------------------------------------------ boot
async function boot(): Promise<void> {
  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  const tpl = params.get("t");
  if (tpl && templateById(tpl)) graph = templateById(tpl)!.build();
  const code = params.get("g");
  if (code) {
    try {
      graph = await decodeGraphFromUrl(code);
    } catch {
      toast("Could not read the shared graph from the link");
    }
  }
  const l = params.get("lang");
  if (l === "zh" || l === "en") lang = l;
  else if (navigator.language.toLowerCase().startsWith("zh")) lang = "zh";
  if (params.get("paused") === "1") {
    playing = false;
    $("play").textContent = "▶";
  }
  const at = Number(params.get("time"));
  if (params.has("time") && Number.isFinite(at)) time = at;
  history = new History();
  recompile();
  setLang(lang);
  fitView();
  requestAnimationFrame(frame);
  (window as unknown as { aetherflow: unknown }).aetherflow = {
    get graph() {
      return graph;
    },
    fitView,
    setTime(t: number) {
      time = t;
      dirty = true;
    },
  };
}
void boot();
