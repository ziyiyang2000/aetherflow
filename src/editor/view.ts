/** Pan/zoom state of the node canvas. */
export class CanvasView {
  x = 0;
  y = 0;
  zoom = 1;

  toScreen(wx: number, wy: number): [number, number] {
    return [wx * this.zoom + this.x, wy * this.zoom + this.y];
  }

  toWorld(sx: number, sy: number): [number, number] {
    return [(sx - this.x) / this.zoom, (sy - this.y) / this.zoom];
  }

  zoomAt(sx: number, sy: number, factor: number, min = 0.2, max = 2.5): void {
    const [wx, wy] = this.toWorld(sx, sy);
    this.zoom = Math.min(max, Math.max(min, this.zoom * factor));
    this.x = sx - wx * this.zoom;
    this.y = sy - wy * this.zoom;
  }

  /** Fit a bounding box (world coordinates) into a viewport with padding. */
  fit(minX: number, minY: number, maxX: number, maxY: number, vw: number, vh: number, padding = 60): void {
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    this.zoom = Math.min(1.2, Math.max(0.2, Math.min((vw - padding * 2) / w, (vh - padding * 2) / h)));
    this.x = (vw - w * this.zoom) / 2 - minX * this.zoom;
    this.y = (vh - h * this.zoom) / 2 - minY * this.zoom;
  }
}

/** Cubic Bézier path for a wire between an output port and an input port. */
export function wirePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}
