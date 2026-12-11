// Captures README screenshots from a production build: npm run build && node scripts/screenshots.mjs
// Uses the system Chrome (set CHROME_PATH to override).
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const PORT = 4187;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
  stdio: "ignore",
  detached: true,
});
const base = `http://localhost:${PORT}/`;

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("preview server did not start");
}

async function capture(browser, { hash, path, wait = 2500, viewport = { width: 1600, height: 950 }, select, clip }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.goto(`${base}?shot=${Date.now()}${hash}`);
  await page.waitForTimeout(wait);
  if (select) await page.click(select);
  await page.waitForTimeout(select ? 600 : 0);
  await page.screenshot({ path, clip });
  console.log("wrote", path);
  await page.close();
}

try {
  await waitForServer();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" });
  await capture(browser, { hash: "#t=cells&paused=1&time=3", path: "docs/studio.png" });
  await capture(browser, { hash: "#t=kaleido&paused=1&time=2", path: "docs/kaleidoscope.png" });
  await capture(browser, { hash: "#t=plasma&paused=1&time=1&lang=zh", path: "docs/plasma-zh.png" });
  await capture(browser, {
    hash: "#t=tiles&paused=1&time=1",
    path: "docs/tiles.png",
    select: '.node[data-id="shape"] .node-head',
  });
  // Output-only crops for the template gallery.
  for (const t of ["aurora", "plasma", "cells", "kaleido", "tiles"]) {
    await capture(browser, {
      hash: `#t=${t}&paused=1&time=2.5`,
      path: `docs/art-${t}.png`,
      clip: { x: 1262, y: 98, width: 310, height: 310 },
    });
  }
  await browser.close();
} finally {
  try {
    process.kill(-server.pid);
  } catch {
    /* already exited */
  }
}
