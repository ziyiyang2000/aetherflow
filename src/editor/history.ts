import { cloneGraph, type Graph } from "../graph/graph";

/** Snapshot-based undo/redo. Graphs are small, so copying them is cheap and robust. */
export class History {
  private past: string[] = [];
  private future: string[] = [];

  constructor(private limit = 100) {}

  /** Record the graph *before* a change; call right before mutating. */
  push(before: Graph): void {
    const snap = JSON.stringify(before);
    this.past.push(snap);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(present: Graph): Graph | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(JSON.stringify(present));
    return cloneGraph(JSON.parse(prev) as Graph);
  }

  redo(present: Graph): Graph | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(JSON.stringify(present));
    return cloneGraph(JSON.parse(next) as Graph);
  }
}
