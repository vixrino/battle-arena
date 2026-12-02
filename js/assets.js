// Image loading and character preparation (port of fighter/sprites.py).
export const ANIMS = ["idle", "run", "jump", "fall", "attack1", "attack2", "attack3", "hit", "death"];
export const SKINS = { hero_knight: "Knight", martial_hero: "Samurai", fantasy_warrior: "Warrior",
  medieval_king: "King", martial_hero_2: "Rōnin" };
const HAS_ATTACK3 = new Set(["fantasy_warrior"]);

export function loadImage(src) {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error(`Image not found: ${src}`));
    im.src = src;
  });
}

const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/** Colored copy of an image: "white" (flash), "blue" (aura) or a multiplicative tint. */
function colored(img, mode) {
  const c = canvas(img.width, img.height), x = c.getContext("2d");
  x.drawImage(img, 0, 0);
  if (mode === "white" || mode === "blue") {
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = mode === "white" ? "#fff" : "rgb(70,140,255)";
    x.fillRect(0, 0, c.width, c.height);
  } else {
    x.globalCompositeOperation = "multiply";
    x.fillStyle = mode;
    x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = "destination-in";
    x.drawImage(img, 0, 0);
  }
  return c;
}

function bbox(img, frames) {
  const fs = img.height, c = canvas(img.width, fs), x = c.getContext("2d");
  x.drawImage(img, 0, 0);
  const data = x.getImageData(0, 0, img.width, fs).data;
  let minX = fs, maxX = 0, minY = fs, maxY = 0;
  for (let f = 0; f < frames; f++)
    for (let yy = 0; yy < fs; yy++)
      for (let xx = 0; xx < fs; xx++)
        if (data[(yy * img.width + f * fs + xx) * 4 + 3] >= 10) {
          if (xx < minX) minX = xx; if (xx > maxX) maxX = xx;
          if (yy < minY) minY = yy; if (yy > maxY) maxY = yy;
        }
  return { left: minX, right: maxX + 1, top: minY, bottom: maxY + 1, get cx() { return (this.left + this.right) / 2; } };
}

/** A character: animation strips + measurements (body center, feet, height). */
export class Skin {
  constructor(id, sheets, tint = null) {
    this.id = id; this.name = SKINS[id];
    this.anims = {};
    for (const a of ANIMS) {
      const src = sheets[a] || sheets.attack2;
      const img = tint ? colored(src, tint) : src;
      this.anims[a] = { img, n: Math.round(src.width / src.height), size: src.height, white: colored(img, "white"), blue: colored(img, "blue") };
    }
    const idle = this.anims.idle;
    const b = bbox(sheets.idle, idle.n);
    this.cx = Math.floor(b.cx); this.feet = b.bottom; this.bodyH = b.bottom - b.top; this.top = b.top;
    this.portrait = this._portrait(idle.img, b);
    this.icons = { light: this._icon("attack1"), heavy: this._icon("attack2"), special: this._icon("attack3") };
  }
  count(a) { return this.anims[a].n; }
  /** Integer scale (crisp pixel art) for a target height in pixels. */
  scaleFor(px) { return Math.max(1, Math.round(px / this.bodyH)); }

  /** Draws frame `index` of the animation, feet at (x, y). variant: "img" | "white" | "blue" */
  draw(ctx, anim, index, x, y, facing, scale, variant = "img", alpha = 1) {
    const A = this.anims[anim], n = A.n, i = ((index % n) + n) % n, s = A.size;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    if (facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(A[variant], i * s, 0, s, s, -this.cx * scale, -this.feet * scale, s * scale, s * scale);
    ctx.restore();
  }

  _portrait(img, b) {
    const side = Math.floor(this.bodyH * 0.55), c = canvas(96, 96), x = c.getContext("2d");
    x.fillStyle = "#0e121c"; x.beginPath(); x.arc(48, 48, 48, 0, Math.PI * 2); x.fill();
    x.save(); x.beginPath(); x.arc(48, 48, 48, 0, Math.PI * 2); x.clip();
    x.imageSmoothingEnabled = false;
    x.drawImage(img, Math.floor(b.cx - side / 2), b.top - 2, side, side, 0, 0, 96, 96);
    x.restore();
    return c;
  }

  _icon(anim) {
    const A = this.anims[anim], mid = Math.min(A.n - 1, Math.floor(A.n / 2)), s = A.size;
    const tmp = canvas(s, s), t = tmp.getContext("2d");
    t.drawImage(A.img, mid * s, 0, s, s, 0, 0, s, s);
    const d = t.getImageData(0, 0, s, s).data;
    let x0 = s, x1 = 0, y0 = s, y1 = 0;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (d[(y * s + x) * 4 + 3] >= 10) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const w = x1 - x0 + 7, h = y1 - y0 + 7, k = 64 / Math.max(w, h), c = canvas(64, 64), x = c.getContext("2d");
    x.imageSmoothingEnabled = false;
    x.drawImage(tmp, x0 - 3, y0 - 3, w, h, (64 - w * k) / 2, (64 - h * k) / 2, w * k, h * k);
    return c;
  }
}

/** Effects: hit spark (4×4 frames, the first 2 empty) and shield. */
export class Effects {
  constructor(hit, shield, shieldIcon) {
    this.hit = hit; this.hitBlue = this._swap(hit); this.shield = shield; this.shieldIcon = shieldIcon;
    this.frames = 14; this.cell = hit.width / 4;
  }
  _swap(img) {
    const c = canvas(img.width, img.height), x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) { const r = d.data[i]; d.data[i] = d.data[i + 2]; d.data[i + 2] = r; }
    x.putImageData(d, 0, 0);
    return c;
  }
  drawHit(ctx, i, cx, cy, size, blue) {
    const k = i + 2, s = this.cell;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(blue ? this.hitBlue : this.hit, (k % 4) * s, Math.floor(k / 4) * s, s, s, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
  }
  drawShield(ctx, cx, cy, width) {
    const h = this.shield.height * width / this.shield.width;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(this.shield, cx - width / 2, cy - h / 2, width, h);
    ctx.restore();
  }
}

/** Loads everything: characters, scenery, effects, models, roster. onProgress(0..1). */
export async function loadAll(onProgress) {
  const jobs = [];
  let done = 0;
  const track = (p) => { jobs.push(p); p.then(() => onProgress(++done / jobs.length)); return p; };
  const sheets = {};
  for (const id of Object.keys(SKINS)) {
    sheets[id] = {};
    for (const a of ANIMS) {
      if (a === "attack3" && !HAS_ATTACK3.has(id)) continue;
      track(loadImage(`assets/characters/${id}/${a}.png`).then((im) => (sheets[id][a] = im)));
    }
  }
  const arena = {};
  for (const n of ["background", "middleground", "ground"]) track(loadImage(`assets/arena/${n}.png`).then((im) => (arena[n] = im)));
  const fx = {};
  for (const n of ["hit", "shield", "shield_icon"]) track(loadImage(`assets/fx/${n}.png`).then((im) => (fx[n] = im)));
  const rosterData = await track(fetch("data/roster.json").then((r) => r.json()));
  const models = {};
  for (const e of rosterData.roster) {
    if (e.kind === "agent") track(fetch(`models/${e.key}.bin`).then((r) => r.arrayBuffer()).then((b) => (models[e.key] = b)));
  }
  track(document.fonts.load("700 20px Cinzel"));
  await Promise.all(jobs);
  return { sheets, arena, effects: new Effects(fx.hit, fx.shield, fx.shield_icon), roster: rosterData, models };
}
