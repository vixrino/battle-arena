// Entry point: loading, screen scaling, main loop, scenes.
import { loadAll } from "./assets.js";
import { Backdrop } from "./backdrop.js";
import { detectLayout, isTouch, touch } from "./input.js";
import { buildRosters, TitleScene } from "./menu.js";
import { H, W } from "./ui.js";

const canvas = document.getElementById("game");
// Opaque (we paint the whole screen): faster compositing
const ctx = canvas.getContext("2d", { alpha: false });
const MAX_SCALE = 1.5;   // at most 1920×1080 real pixels: sharp, and light on integrated GPUs
const bar = document.getElementById("load-bar");

class App {
  constructor(assets) {
    this.assets = assets;
    this.backdrop = new Backdrop(assets.arena);
    this.rosters = buildRosters(this);
    this.choices = { ai: ["standard", "aggressive"], pvai: ["hero_knight", "standard"], pvp: ["hero_knight", "martial_hero"] };
    this.bestOf = 3; this.speed = 1;
    this.mouse = { x: -1, y: -1 };
    this.pointers = new Map();
    this.scene = new TitleScene(this);
  }
  show(scene) { this.scene = scene; }
}

// Screen coordinates -> game coordinates (1280×720, centered, aspect ratio kept)
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const k = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * k)}px`;
  canvas.style.height = `${Math.floor(H * k)}px`;
  // The browser then upscales the image (image-rendering: pixelated): a 4K screen
  // no longer means drawing 8 million pixels every frame.
  const s = Math.min(k * dpr, MAX_SCALE);
  canvas.width = Math.round(W * s);
  canvas.height = Math.round(H * s);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

async function start() {
  resize();
  window.addEventListener("resize", resize);
  await detectLayout();
  const assets = await loadAll((p) => (bar.style.width = `${Math.round(p * 100)}%`));
  document.getElementById("loading").remove();
  const app = new App(assets);
  window.app = app;   // handy for debugging in the console

  window.addEventListener("keydown", (e) => {
    if (e.code === "Tab") e.preventDefault();
    if (!e.repeat) app.scene.onKey?.(e.code);
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = toGame(e); app.mouse = p;
    if (app.pointers.has(e.pointerId)) app.pointers.set(e.pointerId, p);
    touch.update(app.pointers);
    app.scene.onMove?.(p);
  });
  canvas.addEventListener("pointerdown", (e) => {
    const p = toGame(e); app.mouse = p;
    if (e.pointerType !== "mouse") { app.pointers.set(e.pointerId, p); canvas.setPointerCapture(e.pointerId); }
    touch.update(app.pointers);
    if (!touch.enabled || app.scene.game?.done) app.scene.onClick?.(p);
  });
  const up = (e) => { app.pointers.delete(e.pointerId); touch.update(app.pointers); };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  let last = performance.now();
  function frame(now) {
    // 120/144 Hz screens: draw at most ~60 frames/s (animations count in frames)
    if (now - last < 12) { requestAnimationFrame(frame); return; }
    let dt = Math.min(100, now - last); last = now;
    // 60 Hz screen: intervals jitter by ±1 ms around 16.7 ms. Without this fix, the
    // fixed 60 Hz simulation sometimes does 0 then 2 steps in a row: visible stutter.
    if (Math.abs(dt - 1000 / 60) < 2) dt = 1000 / 60;
    app.scene.update(dt);
    app.scene.draw(ctx);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  if (isTouch) document.body.classList.add("touch");
}

start().catch((err) => {
  document.getElementById("load-text").textContent = `Loading error: ${err.message}`;
  console.error(err);
});
