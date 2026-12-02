// Shared drawing helpers (gold / midnight-blue palette, Cinzel font).
export const W = 1280, H = 720;
export const GOLD = "#cdaf69", GOLD_LIGHT = "#f0d796", GOLD_DARK = "#6e552d";
export const PANEL = "8,12,20", TEXT = "#e6e1d2", MUTED = "#969182";
export const TEAM = ["#34be6e", "#d73c3c"], TEAM_DARK = ["#123c26", "#461416"];
export const MANA = "#3c82e6", LOSS_RED = "#e1463c";

export function font(size, bold = false) { return `${bold ? "700" : "400"} ${size}px Cinzel, Georgia, serif`; }

/** Text with a drop shadow. align: "left" | "center" | "right". */
export function text(ctx, s, x, y, { size = 16, bold = false, color = TEXT, align = "left", alpha = 1, shadow = 2, base = "middle" } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = font(size, bold);
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (shadow) { ctx.fillStyle = "#000"; ctx.fillText(s, x + shadow, y + shadow); }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
  const width = ctx.measureText(s).width;   // measured with the right font, before restore()
  ctx.restore();
  return width;
}

export function textWidth(ctx, s, size, bold = false) {
  ctx.save(); ctx.font = font(size, bold); const w = ctx.measureText(s).width; ctx.restore(); return w;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Dark frame with a double gold border (pre-rendered and cached: the glow blur is expensive). */
const panelCache = new Map();
export function panel(ctx, x, y, w, h, opts = {}) {
  const { alpha = 0.84, border = GOLD_DARK, inner = GOLD, glow = false, radius = 6 } = opts;
  const key = `${w}|${h}|${alpha}|${border}|${inner}|${glow}|${radius}`;
  let c = panelCache.get(key);
  if (!c) {
    const pad = glow ? 24 : 2;
    c = document.createElement("canvas"); c.width = w + 2 * pad; c.height = h + 2 * pad; c.pad = pad;
    const x2 = c.getContext("2d"); x2.translate(pad, pad);
    drawPanel(x2, 0, 0, w, h, { alpha, border, inner, glow, radius });
    if (panelCache.size > 300) panelCache.clear();
    panelCache.set(key, c);
  }
  ctx.drawImage(c, Math.round(x) - c.pad, Math.round(y) - c.pad);
}

function drawPanel(ctx, x, y, w, h, { alpha, border, inner, glow, radius }) {
  ctx.save();
  if (glow) { ctx.shadowColor = "rgba(205,175,105,0.55)"; ctx.shadowBlur = 18; }
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = `rgba(${PANEL},${alpha})`;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2; ctx.strokeStyle = border; ctx.stroke();
  roundRect(ctx, x + 3.5, y + 3.5, w - 7, h - 7, Math.max(1, radius - 1));
  ctx.lineWidth = 1; ctx.strokeStyle = inner; ctx.stroke();
  ctx.restore();
}

export function goldLine(ctx, cx, y, width, color = GOLD) {
  const g = ctx.createLinearGradient(cx - width / 2, 0, cx + width / 2, 0);
  g.addColorStop(0, "rgba(205,175,105,0)"); g.addColorStop(0.5, color); g.addColorStop(1, "rgba(205,175,105,0)");
  ctx.fillStyle = g;
  ctx.fillRect(cx - width / 2, y, width, 2);
}

/** Button: rect {x,y,w,h}. primary = main gold button. */
export function button(ctx, r, label, { hover = false, primary = false, enabled = true, size } = {}) {
  ctx.save();
  if (primary) {
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, hover ? "#6f5626" : "#5a4419"); g.addColorStop(1, hover ? "#3a2c10" : "#2c210b");
    roundRect(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fillStyle = enabled ? g : "#333"; ctx.fill();
    if (hover) { ctx.shadowColor = "rgba(240,215,150,0.6)"; ctx.shadowBlur = 16; }
    ctx.lineWidth = 2; ctx.strokeStyle = hover ? GOLD_LIGHT : GOLD; ctx.stroke();
    ctx.restore();
  } else {
    ctx.restore();
    panel(ctx, r.x, r.y, r.w, r.h, { alpha: hover ? 0.9 : 0.75, border: hover ? GOLD : GOLD_DARK, inner: hover ? GOLD_LIGHT : GOLD_DARK, radius: 4 });
  }
  const col = enabled ? (hover || primary ? GOLD_LIGHT : TEXT) : MUTED;
  text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, { size: size || (primary || r.h >= 50 ? 24 : 18), bold: true, color: col, align: "center" });
  if (hover && enabled) {
    ctx.save(); ctx.fillStyle = GOLD_LIGHT;
    for (const d of [-1, 1]) {
      const x = r.x + r.w / 2 + d * (r.w / 2 - 16), cy = r.y + r.h / 2;
      ctx.beginPath(); ctx.moveTo(x, cy - 6); ctx.lineTo(x - 8 * d, cy); ctx.lineTo(x, cy + 6); ctx.fill();
    }
    ctx.restore();
  }
}

export const inRect = (r, p) => p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** Bar (health, stamina) with trail and tick marks. */
export function bar(ctx, x, y, w, h, frac, color, back, { trail = null, ticks = 0 } = {}) {
  ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
  if (trail !== null && trail > frac) { ctx.fillStyle = "#e6c85a"; ctx.fillRect(x, y, w * trail, h); }
  const fw = w * Math.max(0, Math.min(1, frac));
  if (fw > 0) {
    ctx.fillStyle = color; ctx.fillRect(x, y, fw, h);
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(x, y + 1, fw, Math.max(1, h * 0.18));
  }
  ctx.fillStyle = "#000";
  for (let t = 1; t < ticks; t++) ctx.fillRect(Math.round(x + w * t / ticks), y + h * 0.45, 1, h * 0.55);
  ctx.strokeStyle = GOLD_DARK; ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
}
