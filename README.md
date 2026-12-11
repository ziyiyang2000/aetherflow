<div align="center">

# 🎛️ AETHERFLOW

### Node-Based Generative Art Studio

[![CI](https://github.com/ziyiyang2000/aetherflow/actions/workflows/ci.yml/badge.svg)](https://github.com/ziyiyang2000/aetherflow/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-success)
![License](https://img.shields.io/badge/license-MIT-green)

[中文说明](README_zh.md) · **[Open the studio →](https://ziyiyang2000.github.io/aetherflow/)**

**Design procedural art and looping motion graphics by wiring nodes together — no code, no install, no account.**
AetherFlow is a visual dataflow editor: every node computes a value for every pixel, wires carry numbers,
2D vectors or colours between nodes, and the Output node shows the resulting image live. Animate anything with
the Time node, tweak parameters with sliders, and export the result as a high-resolution PNG or a WebM video.

</div>

![AetherFlow studio with the Organic cells template](docs/studio.png)

## Highlights

- **Visual node editor** — drag nodes from the library, move them on an infinite dotted canvas, pan and zoom, and connect ports by dragging. Colour-coded ports show the type on each wire (number, vector, colour); types are converted automatically when they differ.
- **28 node types** in six categories: inputs (UV, time, number, slider, colour), generators (noise, gradient, shapes, waves), math, vectors (transform, polar, tile, warp, vector math), colour (ramps, cosine palettes, blend modes, adjustments) and output.
- **Procedural building blocks** — value noise, fractal Brownian motion and Worley cellular noise; signed-distance circles, boxes, polygons, stars and rings; domain warping, tiling, polar coordinates and kaleidoscopic folding.
- **Live previews everywhere** — the output panel renders continuously, and every node shows a thumbnail of its own output across the image, so you can see what each step does.
- **Animation timeline** — play, pause, scrub and restart; the Time node drives evolving noise, waves and rotation.
- **Safe editing** — connections that would create a cycle are rejected, each input holds one wire, undo/redo covers every edit, plus duplicate and delete.
- **Auto layout** — arrange the graph into left-to-right layers by dependency depth.
- **Five starter templates** — Aurora flow, Neon plasma, Organic cells, Kaleidoscope and Pulsing tiles.
- **Save, share, export** — save and open validated JSON project files, share a whole graph inside a compressed URL, export PNG at 1024², 2048² or 4096², and record a 6-second WebM clip.
- **Bilingual UI** — English and 中文.
- **Zero runtime dependencies** — TypeScript and Canvas 2D, about 19 kB of JavaScript gzipped, deployed to GitHub Pages by CI.

## Template gallery

| Aurora flow                         | Neon plasma                         | Organic cells                        | Kaleidoscope                          | Pulsing tiles                        |
| ----------------------------------- | ----------------------------------- | ------------------------------------ | ------------------------------------- | ------------------------------------ |
| ![Aurora flow](docs/art-aurora.png) | ![Neon plasma](docs/art-plasma.png) | ![Organic cells](docs/art-cells.png) | ![Kaleidoscope](docs/art-kaleido.png) | ![Pulsing tiles](docs/art-tiles.png) |

| Kaleidoscope graph                           | Selected node inspector (Pulsing tiles) |
| -------------------------------------------- | --------------------------------------- |
| ![Kaleidoscope graph](docs/kaleidoscope.png) | ![Tiles with inspector](docs/tiles.png) |

Direct links: [Aurora flow](https://ziyiyang2000.github.io/aetherflow/#t=aurora) · [Neon plasma](https://ziyiyang2000.github.io/aetherflow/#t=plasma) · [Organic cells](https://ziyiyang2000.github.io/aetherflow/#t=cells) · [Kaleidoscope](https://ziyiyang2000.github.io/aetherflow/#t=kaleido) · [Pulsing tiles](https://ziyiyang2000.github.io/aetherflow/#t=tiles) · [中文界面](https://ziyiyang2000.github.io/aetherflow/#t=cells&lang=zh)

<sub>Screenshots are captured from the production build by <code>scripts/screenshots.mjs</code>.</sub>

## Controls

| Input                                                                        | Action                                                    |
| ---------------------------------------------------------------------------- | --------------------------------------------------------- |
| Double-click a library item / drag it to the canvas                          | Add a node                                                |
| Drag a node header                                                           | Move the node                                             |
| Drag from an output port to an input port                                    | Connect (dropping on an occupied input replaces its wire) |
| Drag from an occupied input port                                             | Detach that wire and reconnect it elsewhere               |
| Double-click a wire                                                          | Delete the wire                                           |
| Drag empty canvas / wheel                                                    | Pan / zoom                                                |
| <kbd>Del</kbd>                                                               | Delete the selected node                                  |
| <kbd>Ctrl</kbd>+<kbd>D</kbd>                                                 | Duplicate the selected node                               |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> | Undo / redo                                               |
| <kbd>Space</kbd>                                                             | Play / pause the animation                                |
| <kbd>F</kbd>                                                                 | Fit the graph in view                                     |

## Node reference

| Category   | Nodes                                                                    |
| ---------- | ------------------------------------------------------------------------ |
| Inputs     | UV Coordinates, Time, Number, Slider, Color                              |
| Generators | Noise (value / fBm / Worley), Gradient, Shape, Waves                     |
| Math       | Math, Function, Map Range, Smoothstep, Mix                               |
| Vectors    | Split, Combine XY, Transform, Polar, Tile, Warp, Vector Math             |
| Color      | Color Ramp, Cosine Palette, Combine RGB, HSV to RGB, Blend, Adjust Color |
| Output     | Output                                                                   |

## How it works

```mermaid
flowchart LR
    subgraph graph [src/graph — engine, no DOM]
        N[nodes.ts<br/>28 node definitions + type conversion]
        NS[noise.ts<br/>hash, value, fBm, Worley]
        G[graph.ts<br/>nodes, edges, cycle checks, topo sort]
        E[evaluator.ts<br/>compiled per-pixel evaluation]
        S[serialize.ts<br/>JSON validation, compressed share links]
        T[templates.ts]
        NS --> N
        N --> E
        G --> E
        G <--> S
        T --> G
    end
    subgraph editor [src/editor + src/main.ts — browser UI]
        H[history.ts<br/>undo / redo]
        V[view.ts<br/>pan, zoom, wire curves]
        UI[main.ts<br/>DOM nodes, SVG wires, preview, export]
        H --> UI
        V --> UI
    end
    E --> UI
```

**Values.** Every wire carries a four-component vector. Scalars use the first component, 2D vectors the first two,
colours RGB plus alpha. When a wire connects ports of different types the evaluator converts automatically: a colour
becomes its luminance, a number becomes a grey colour, and so on.

**Compilation.** When the graph changes, it is sorted topologically (Kahn's algorithm) into a flat plan. Nodes that
sit on a cycle — only possible in hand-edited files, since the editor refuses cyclic connections — are skipped.

**Evaluation.** For each pixel the plan runs in order, reading upstream outputs and writing into pre-allocated
buffers, so rendering a frame allocates almost nothing. The preview renders at 256–512 px; PNG export re-renders
the same graph at up to 4096².

**Sharing.** A share link stores the graph in the URL hash: JSON → deflate (`CompressionStream`) → base64url.

## Testing

The Vitest suite covers graph operations (wire replacement, cycle rejection, topological order), evaluation of every
node type and option, shape coverage, determinism and animation, project-file validation, URL round-trips,
undo/redo and canvas transforms.

## Run locally

```bash
git clone https://github.com/ziyiyang2000/aetherflow.git
cd aetherflow
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run build        # static site in dist/
npm run screenshots  # regenerate docs/*.png (needs Chrome)
```

## Project file format

```json
{
  "format": "aetherflow-project",
  "version": 1,
  "graph": {
    "nodes": [
      { "id": "uv", "type": "uv", "x": 0, "y": 0, "params": {} },
      { "id": "noise", "type": "noise", "x": 250, "y": 0, "params": { "kind": "fbm", "scale": 4 } },
      { "id": "out", "type": "output", "x": 500, "y": 0, "params": {} }
    ],
    "edges": [
      { "id": "e1", "from": "uv", "to": "noise", "port": "pos" },
      { "id": "e2", "from": "noise", "to": "out", "port": "color" }
    ]
  }
}
```

Imports are validated: unknown node types, dangling wires and duplicate wires into one input are rejected with a
readable message.

## Limitations

- Evaluation runs on the CPU in JavaScript, so very large graphs at 512 px preview or 4096² export take longer to render.
- The editor is designed for desktop screens with a mouse or trackpad.
- WebM recording uses the browser's `MediaRecorder`; Safari support for WebM recording varies.

## Roadmap

- [ ] Move evaluation into a Web Worker, with optional WebGL shader generation for real-time 4K previews
- [ ] Group nodes into reusable sub-graphs
- [ ] Image input node for filters and displacement

## License

[MIT](LICENSE) © 2026 Ziyi Yang
