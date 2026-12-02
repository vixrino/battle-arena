// Scenery: Gothicvania sky and town (ansimuz, CC0) in parallax, cobbles, darkening.
import { H, W } from "./ui.js";

export class Backdrop {
  constructor(arena) {
    this.a = arena;
    this.k = H / 288;              // the layers are 288 px tall
    this.groundY = H - 92;
    this.bgW = arena.background.width * this.k;
    this.mgK = this.k * 0.95;
    this.mgW = arena.middleground.width * this.mgK;
    this.mgY = this.groundY - Math.floor(250 * this.mgK) + 4;
    this.tileW = arena.ground.width * 3;
    // Layers upscaled once (drawing an image at 1:1 scale is much cheaper)
    const scaled = (img, w, h) => { const c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h);
      const x = c.getContext("2d"); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, c.width, c.height); return c; };
    this.bgC = scaled(arena.background, this.bgW, H); this.bgW = this.bgC.width;
    this.mgC = scaled(arena.middleground, this.mgW, arena.middleground.height * this.mgK); this.mgW = this.mgC.width;
    // Floor: one full strip, already darkened
    const floor = document.createElement("canvas"); floor.width = W + this.tileW * 2; floor.height = H - this.groundY + 6;
    const fx = floor.getContext("2d"); fx.imageSmoothingEnabled = false;
    for (let x = 0; x < floor.width; x += this.tileW) fx.drawImage(arena.ground, x, 0, this.tileW, arena.ground.height * 3);
    fx.fillStyle = "rgba(40,30,60,0.28)"; fx.fillRect(0, 0, floor.width, floor.height);
    this.floor = floor;
    // Top gradient (HUD readability) + vignette, precomputed
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, 190);
    g.addColorStop(0, "rgba(5,6,14,0.67)"); g.addColorStop(1, "rgba(5,6,14,0)");
    x.fillStyle = g; x.fillRect(0, 0, W, 190);
    const v = x.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.55)");
    x.fillStyle = v; x.fillRect(0, 0, W, H);
    this.vignette = c;
  }

  /** cam: camera offset in pixels (parallax). */
  draw(ctx, cam = 0, ox = 0, oy = 0) {
    const { a } = this;
    ctx.imageSmoothingEnabled = false;
    let x = -(((cam * 0.3) % this.bgW) + this.bgW) % this.bgW;
    for (; x < W; x += this.bgW) ctx.drawImage(this.bgC, Math.floor(x), 0);
    x = -(((cam * 0.6 + 200) % this.mgW) + this.mgW) % this.mgW - this.mgW;
    for (; x < W; x += this.mgW) ctx.drawImage(this.mgC, Math.floor(x + ox * 0.5), Math.floor(this.mgY + oy * 0.5));
    x = -((cam % this.tileW) + this.tileW) % this.tileW - this.tileW;
    ctx.drawImage(this.floor, Math.floor(x + ox), Math.floor(this.groundY - 6 + oy));
  }

  overlay(ctx) { ctx.drawImage(this.vignette, 0, 0); }

  dim(ctx, alpha) { ctx.fillStyle = `rgba(4,5,12,${alpha})`; ctx.fillRect(0, 0, W, H); }
}
