// Menus: title screen, fighter selection, ranking (port of fighter/menu.py).
import { SKINS, Skin } from "./assets.js";
import { DummyController, PolicyController, Policy, RandomController, ScriptedBot } from "./ai.js";
import { Fight } from "./fight.js";
import { HumanController, isTouch, label as keyLabel, touch } from "./input.js";
import { GOLD, GOLD_DARK, GOLD_LIGHT, H, MUTED, TEAM, TEXT, W, button, goldLine, inRect, panel, text } from "./ui.js";

export const MODES = {
  ai: ["AI vs AI", "Watch two AIs fight each other"],
  pvai: ["Fight an AI", "You against an AI"],
  pvp: ["Local duel", "Two players on one keyboard"],
};

const skinCache = new Map();
function skin(app, id) {
  if (!skinCache.has(id)) skinCache.set(id, new Skin(id, app.assets.sheets[id]));
  return skinCache.get(id);
}

function grayPortrait(src) {
  const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
  const x = c.getContext("2d"); x.filter = "grayscale(1) brightness(0.8) sepia(0.25)"; x.drawImage(src, 0, 0);
  return c;
}

/** Selectable fighters: AIs (agents + bots) and characters for humans. */
export function buildRosters(app) {
  const ai = app.assets.roster.roster.map((e) => {
    const sk = skin(app, e.skin);
    return { ...e, portrait: e.kind === "bot" ? grayPortrait(sk.portrait) : sk.portrait, available: true };
  });
  const human = Object.keys(SKINS).map((id) => ({ key: id, label: SKINS[id], skin: id, subtitle: "character", kind: "human", portrait: skin(app, id).portrait }));
  return { ai, human };
}

// =========================================================================== title
export class TitleScene {
  constructor(app) {
    this.app = app; this.sel = 0; this.t = 0;
    this.items = [["ai", "AI vs AI"], ["pvai", "Fight an AI"], ["pvp", "Local duel"], ["ranking", "Ranking"]];
    this.rects = this.items.map((_, k) => ({ x: W / 2 - 170, y: 330 + k * 70, w: 340, h: 54 }));
    const agents = app.rosters.ai.filter((e) => e.kind === "agent").map((e) => e.skin);
    this.pool = agents.length >= 2 ? agents : Object.keys(SKINS);
    this.pair = this.pick(); this.pairT = 0;
  }
  pick() { const p = [...this.pool].sort(() => Math.random() - 0.5); return [p[0], p[1]]; }
  go(k) { const id = this.items[k][0]; this.app.show(id === "ranking" ? new RankingScene(this.app) : new SelectScene(this.app, id)); }
  onKey(code) {
    if (["ArrowUp", "KeyW"].includes(code)) this.sel = (this.sel + this.items.length - 1) % this.items.length;
    else if (["ArrowDown", "KeyS"].includes(code)) this.sel = (this.sel + 1) % this.items.length;
    else if (["Enter", "Space"].includes(code)) this.go(this.sel);
  }
  onMove(p) { this.rects.forEach((r, k) => { if (inRect(r, p)) this.sel = k; }); }
  onClick(p) { this.rects.forEach((r, k) => { if (inRect(r, p)) this.go(k); }); }
  update(dt) { this.t += dt / 1000; if (this.t - this.pairT > 8) { this.pair = this.pick(); this.pairT = this.t; } }
  draw(ctx) {
    const app = this.app, t = this.t;
    app.backdrop.draw(ctx, t * 40);
    app.backdrop.dim(ctx, 0.25);
    this.pair.forEach((id, side) => {
      const sk = skin(app, id), sc = sk.scaleFor(250), ph = (t + side * 1.6) % 3.2;
      let anim = "idle", idx = Math.floor(t * 9);
      if (ph < 0.6) { anim = Math.floor((t + side * 1.6) / 3.2) % 2 ? "attack1" : "attack2"; idx = Math.floor(ph / 0.6 * sk.count(anim)); }
      const x = side === 0 ? 250 : W - 250;
      ctx.fillStyle = "rgba(0,0,0,0.47)"; ctx.beginPath(); ctx.ellipse(x, app.backdrop.groundY, 60, 8, 0, 0, Math.PI * 2); ctx.fill();
      sk.draw(ctx, anim, idx, x, app.backdrop.groundY, side === 0 ? 1 : -1, sc);
    });
    app.backdrop.overlay(ctx);
    text(ctx, "BATTLE", W / 2, 150, { size: 118, bold: true, color: GOLD_LIGHT, align: "center", shadow: 5 });
    goldLine(ctx, W / 2, 222, 520 + 40 * (0.5 + 0.5 * Math.sin(t * 1.5)));
    text(ctx, "THE AI ARENA  ·  THEY LEARNED TO FIGHT ON THEIR OWN", W / 2, 246, { size: 18, color: GOLD, align: "center" });
    this.items.forEach(([, label], k) => button(ctx, this.rects[k], label, { hover: k === this.sel }));
    const agents = app.rosters.ai.filter((e) => e.kind === "agent" && e.stats).sort((a, b) => b.stats.elo - a.stats.elo);
    let foot = `${app.rosters.ai.filter((e) => e.kind === "agent").length} AIs trained with reinforcement learning`;
    if (agents[0]) foot += `   ·   best: ${agents[0].label} (${agents[0].stats.elo.toFixed(0)} ELO)`;
    text(ctx, foot, W / 2, H - 26, { size: 14, color: MUTED, align: "center" });
  }
}

// =========================================================================== selection
export class SelectScene {
  constructor(app, mode) {
    this.app = app; this.mode = mode; this.t = 0;
    this.active = mode === "pvai" ? 1 : 0; this.cursor = 0;
    this.choice = app.choices[mode];
    this.cols = 4; this.cw = 108; this.ch = 140; this.gap = 10;
    this.gx = W / 2 - (this.cols * this.cw + (this.cols - 1) * this.gap) / 2; this.gy = 140;
    this.panels = [{ x: 30, y: 110, w: 350, h: 470 }, { x: W - 380, y: 110, w: 350, h: 470 }];
    this.b = {
      fight: { x: W / 2 - 140, y: H - 92, w: 280, h: 58 }, back: { x: 30, y: H - 84, w: 150, h: 44 },
      rand: { x: W - 180, y: H - 84, w: 150, h: 44 }, bo: { x: W / 2 - 320, y: H - 84, w: 160, h: 44 },
      speed: { x: W / 2 + 160, y: H - 84, w: 160, h: 44 },
    };
  }
  isHuman(side) { return this.mode === "pvp" || (this.mode === "pvai" && side === 0); }
  roster(side) { return this.isHuman(side) ? this.app.rosters.human : this.app.rosters.ai; }
  find(side) { const r = this.roster(side); return r.find((e) => e.key === this.choice[side]) || r[0]; }
  scheme(side) { return this.mode === "pvai" ? "solo" : side === 0 ? "p1" : "p2"; }
  cards() {
    return this.roster(this.active).map((e, k) => ({ e, r: { x: this.gx + (k % this.cols) * (this.cw + this.gap), y: this.gy + Math.floor(k / this.cols) * (this.ch + this.gap), w: this.cw, h: this.ch } }));
  }
  pick(e) {
    this.choice[this.active] = e.key;
    if (this.active === 0) { this.active = 1; this.cursor = 0; }
  }
  randomize() {
    for (const side of [0, 1]) {
      const ok = this.roster(side).filter((e) => e.kind !== "bot");
      this.choice[side] = ok[Math.floor(Math.random() * ok.length)].key;
    }
    if (this.mode === "ai" && this.choice[0] === this.choice[1]) {
      const ok = this.roster(1).filter((e) => e.kind !== "bot" && e.key !== this.choice[0]);
      if (ok.length) this.choice[1] = ok[Math.floor(Math.random() * ok.length)].key;
    }
  }
  fight() {
    const app = this.app, mode = this.mode;
    const sides = [0, 1].map((side) => {
      const e = this.find(side);
      if (e.kind === "human") {
        const ctrl = new HumanController(this.scheme(side), mode === "pvai" && isTouch);
        return { ctrl, label: mode === "pvai" ? "You" : `Player ${side + 1}`, subtitle: "human player", skin: e.skin, human: true };
      }
      let ctrl;
      if (e.kind === "agent") ctrl = new PolicyController(new Policy(e.model, app.assets.models[e.key]));
      else ctrl = e.key === "dummy" ? new DummyController() : e.key === "bot" ? new ScriptedBot() : new RandomController();
      return { ctrl, label: e.label, subtitle: e.subtitle, skin: e.skin, human: false };
    });
    touch.enabled = mode === "pvai" && isTouch;
    const back = this;
    app.show(new Fight(app, sides, { bestOf: app.bestOf, speed: mode === "ai" ? app.speed : 1, autoRestart: mode === "ai",
      onLeave: () => { touch.enabled = false; app.show(back); } }));
  }
  onKey(code) {
    const n = this.cards().length;
    if (code === "Escape") this.app.show(new TitleScene(this.app));
    else if (code === "ArrowLeft") this.cursor = (this.cursor + n - 1) % n;
    else if (code === "ArrowRight") this.cursor = (this.cursor + 1) % n;
    else if (code === "ArrowUp") this.cursor = (this.cursor + n - this.cols) % n;
    else if (code === "ArrowDown") this.cursor = (this.cursor + this.cols) % n;
    else if (code === "Tab") { this.active = 1 - this.active; this.cursor = 0; }
    else if (code === "Enter") this.pick(this.cards()[this.cursor].e);
    else if (code === "Space") this.fight();
    else if (code === "KeyR") this.randomize();
  }
  onMove(p) { this.cards().forEach((c, k) => { if (inRect(c.r, p)) this.cursor = k; }); }
  onClick(p) {
    const b = this.b, app = this.app;
    if (inRect(b.fight, p)) return this.fight();
    if (inRect(b.back, p)) return app.show(new TitleScene(app));
    if (inRect(b.rand, p)) return this.randomize();
    if (inRect(b.bo, p)) { app.bestOf = { 1: 3, 3: 5, 5: 1 }[app.bestOf]; return; }
    if (this.mode === "ai" && inRect(b.speed, p)) { app.speed = { 1: 2, 2: 4, 4: 1 }[app.speed]; return; }
    for (const side of [0, 1]) if (inRect(this.panels[side], p)) { this.active = side; this.cursor = 0; return; }
    this.cards().forEach((c, k) => { if (inRect(c.r, p)) { this.cursor = k; this.pick(c.e); } });
  }
  update(dt) { this.t += dt / 1000; }

  draw(ctx) {
    const app = this.app, [title, sub] = MODES[this.mode], m = app.mouse;
    app.backdrop.draw(ctx, this.t * 12);
    app.backdrop.dim(ctx, 0.35);
    text(ctx, title.toUpperCase(), W / 2, 52, { size: 40, bold: true, color: GOLD_LIGHT, align: "center" });
    goldLine(ctx, W / 2, 82, 460);
    let who = this.active === 0 ? "fighter 1" : "fighter 2";
    if (this.mode === "pvai") who = this.active === 0 ? "your character" : "your opponent";
    text(ctx, `${sub}   ·   pick ${who}`, W / 2, 104, { size: 14, color: MUTED, align: "center" });
    for (const side of [0, 1]) this.drawPreview(ctx, side, inRect(this.panels[side], m));
    this.cards().forEach((c, k) => this.drawCard(ctx, c.e, c.r, k === this.cursor));
    if (!isTouch) text(ctx, "Arrows + Enter: pick   ·   Tab: switch side   ·   R: random   ·   Space: fight", W / 2, H - 112, { size: 12, color: MUTED, align: "center" });
    const b = this.b;
    button(ctx, b.fight, "FIGHT", { hover: inRect(b.fight, m), primary: true });
    button(ctx, b.back, "Back", { hover: inRect(b.back, m) });
    button(ctx, b.rand, "Random", { hover: inRect(b.rand, m) });
    button(ctx, b.bo, `Rounds: ${app.bestOf}`, { hover: inRect(b.bo, m) });
    if (this.mode === "ai") button(ctx, b.speed, `Speed ×${app.speed}`, { hover: inRect(b.speed, m) });
  }

  drawCard(ctx, e, r, focused) {
    const chosen = [0, 1].filter((s) => this.roster(s) === this.roster(this.active) && this.choice[s] === e.key);
    const border = chosen.length ? TEAM[chosen[0]] : focused ? GOLD_LIGHT : GOLD_DARK;
    panel(ctx, r.x, r.y, r.w, r.h, { alpha: focused ? 0.9 : 0.78, border, inner: focused ? GOLD : GOLD_DARK, glow: focused });
    ctx.drawImage(e.portrait, r.x + r.w / 2 - 38, r.y + 12, 76, 76);
    ctx.lineWidth = 2; ctx.strokeStyle = border; ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + 50, 39, 0, Math.PI * 2); ctx.stroke();
    text(ctx, e.label.toUpperCase(), r.x + r.w / 2, r.y + 102, { size: e.label.length <= 11 ? 14 : 12, color: GOLD_LIGHT, align: "center" });
    const info = e.stats && e.kind !== "human" ? `${e.stats.elo.toFixed(0)} ELO` : e.subtitle;
    text(ctx, info, r.x + r.w / 2, r.y + 122, { size: 12, color: MUTED, align: "center" });
    if (e.kind === "bot") {
      ctx.fillStyle = "#3c3c46"; ctx.fillRect(r.x + r.w - 40, r.y + 6, 34, 18);
      text(ctx, "BOT", r.x + r.w - 23, r.y + 15, { size: 12, align: "center", shadow: 0 });
    }
    chosen.forEach((s, k) => {
      ctx.fillStyle = TEAM[s]; ctx.fillRect(r.x + 6 + k * 34, r.y + 6, 30, 20);
      text(ctx, `P${s + 1}`, r.x + 21 + k * 34, r.y + 16, { size: 12, color: "#0a0a0a", align: "center", shadow: 0 });
    });
  }

  drawPreview(ctx, side, hover) {
    const r = this.panels[side], e = this.find(side), active = this.active === side, cx = r.x + r.w / 2;
    panel(ctx, r.x, r.y, r.w, r.h, { alpha: 0.8, border: active ? TEAM[side] : GOLD_DARK, inner: active || hover ? GOLD : GOLD_DARK, glow: active });
    const name = this.isHuman(side) ? (this.mode === "pvai" ? "You" : `Player ${side + 1}`) : e.label;
    text(ctx, name.toUpperCase(), cx, r.y + 34, { size: 28, bold: true, color: GOLD_LIGHT, align: "center" });
    text(ctx, `${SKINS[e.skin]}  ·  ${e.subtitle}`, cx, r.y + 62, { size: 14, color: MUTED, align: "center" });
    const sk = skin(this.app, e.skin), base = r.y + 290;
    const halo = ctx.createRadialGradient(cx, base, 5, cx, base, 110);
    halo.addColorStop(0, side === 0 ? "rgba(52,190,110,0.5)" : "rgba(215,60,60,0.5)"); halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save(); ctx.translate(cx, base); ctx.scale(1, 0.18); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, 110, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    sk.draw(ctx, "idle", Math.floor(this.t * 9), cx, base, side === 0 ? 1 : -1, sk.scaleFor(190));
    const y = base + 26;
    if (e.kind === "human") {
      const sc = this.scheme(side), L = (c) => keyLabel(sc, c);
      const move = sc === "p1" ? `${L("left")} / ${L("right")}` : "arrows";
      text(ctx, isTouch && this.mode === "pvai" ? "On-screen touch buttons" : `Move: ${move}   ·   Jump: ${L("jump")}`, cx, y + 14, { size: 12, align: "center" });
      [["light", "Light"], ["heavy", "Heavy"], ["block", "Block"], ["special", "Special"]].forEach(([c, n], k) => {
        const bx = cx - 151 + k * 78;
        panel(ctx, bx, y + 36, 70, 52, { alpha: 0.86 });
        const lab = L(c);
        text(ctx, lab, bx + 35, y + 60, { size: lab.length <= 2 ? 28 : 14, bold: true, color: GOLD_LIGHT, align: "center" });
        text(ctx, n, bx + 35, y + 99, { size: 12, color: MUTED, align: "center" });
      });
      return;
    }
    if (e.description) text(ctx, e.description, cx, y, { size: 12, align: "center" });
    const s = e.stats;
    if (!s) { text(ctx, "Not ranked yet", cx, y + 30, { size: 12, color: MUTED, align: "center" }); return; }
    text(ctx, `${s.elo.toFixed(0)} ELO   ·   ${(s.win_rate * 100).toFixed(0)}% wins`, cx, y + 28, { size: 18, color: GOLD_LIGHT, align: "center" });
    Object.entries(s.action_freq).sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([n, f], k) => {
      const yy = y + 62 + k * 22;
      text(ctx, n, r.x + 30, yy, { size: 12 });
      ctx.fillStyle = "#191923"; ctx.fillRect(r.x + 130, yy - 5, 170, 10);
      ctx.fillStyle = TEAM[side]; ctx.fillRect(r.x + 130, yy - 5, 170 * Math.min(1, f * 1.6), 10);
      ctx.strokeStyle = GOLD_DARK; ctx.strokeRect(r.x + 129.5, yy - 5.5, 171, 11);
      text(ctx, `${(f * 100).toFixed(0)}%`, r.x + 306, yy, { size: 12, color: MUTED });
    });
  }
}

// =========================================================================== ranking
export class RankingScene {
  constructor(app) {
    this.app = app; this.t = 0;
    this.rows = app.rosters.ai.filter((e) => e.stats).sort((a, b) => b.stats.elo - a.stats.elo);
    this.back = { x: 30, y: H - 70, w: 150, h: 44 };
  }
  onKey(code) { if (["Escape", "Enter"].includes(code)) this.app.show(new TitleScene(this.app)); }
  onClick(p) { if (inRect(this.back, p)) this.app.show(new TitleScene(this.app)); }
  update(dt) { this.t += dt / 1000; }
  draw(ctx) {
    const app = this.app, rows = this.rows;
    app.backdrop.draw(ctx, this.t * 12); app.backdrop.dim(ctx, 0.43);
    text(ctx, "RANKING", W / 2, 52, { size: 40, bold: true, color: GOLD_LIGHT, align: "center" });
    goldLine(ctx, W / 2, 82, 400);
    panel(ctx, 30, 110, 590, 520);
    const hi = Math.max(...rows.map((e) => e.stats.elo)), lo = Math.min(...rows.map((e) => e.stats.elo));
    rows.forEach((e, k) => {
      const y = 128 + k * 61, col = k < 3 ? [GOLD_LIGHT, "#c8c8d2", "#cd8c50"][k] : MUTED;
      text(ctx, `${k + 1}`, 62, y + 26, { size: 28, bold: true, color: col, align: "center" });
      ctx.drawImage(e.portrait, 88, y + 2, 50, 50);
      ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(113, y + 27, 26, 0, Math.PI * 2); ctx.stroke();
      text(ctx, e.label.toUpperCase(), 152, y + 14, { size: 18, color: e.kind === "agent" ? GOLD_LIGHT : TEXT });
      text(ctx, e.kind === "agent" ? e.subtitle : e.description, 152, y + 38, { size: 12, color: MUTED });
      const f = (e.stats.elo - lo + 40) / (hi - lo + 40);
      ctx.fillStyle = "#191923"; ctx.fillRect(360, y + 10, 150, 12);
      ctx.fillStyle = e.kind === "agent" ? GOLD : MUTED; ctx.fillRect(360, y + 10, 150 * f, 12);
      ctx.strokeStyle = GOLD_DARK; ctx.strokeRect(359.5, y + 9.5, 151, 13);
      text(ctx, e.stats.elo.toFixed(0), 522, y + 16, { size: 18 });
      text(ctx, `${(e.stats.win_rate * 100).toFixed(0)}% wins`, 360, y + 38, { size: 12, color: MUTED });
    });
    this.drawChart(ctx, 650, 110, 600, 360);
    button(ctx, this.back, "Back", { hover: inRect(this.back, app.mouse) });
  }
  drawChart(ctx, x, y, w, h) {
    const curve = this.app.assets.roster.curve;
    panel(ctx, x, y, w, h);
    text(ctx, "ELO over training", x + w / 2, y + 26, { size: 15, color: GOLD_LIGHT, align: "center" });
    if (!curve.length) return;
    const px = x + 56, py = y + 48, pw = w - 80, ph = h - 96;
    const elos = curve.map((c) => c.elo), steps = curve.filter((c) => c.steps).map((c) => c.steps);
    const e0 = Math.floor((Math.min(...elos) - 30) / 100) * 100, e1 = Math.ceil((Math.max(...elos) + 30) / 100) * 100;
    const s1 = Math.max(...steps);
    const X = (s) => px + (s / s1) * pw, Y = (e) => py + ph - ((e - e0) / (e1 - e0)) * ph;
    ctx.strokeStyle = "rgba(200,194,176,0.12)"; ctx.lineWidth = 1;
    for (let e = e0; e <= e1; e += 200) { ctx.beginPath(); ctx.moveTo(px, Y(e)); ctx.lineTo(px + pw, Y(e)); ctx.stroke(); text(ctx, `${e}`, px - 8, Y(e), { size: 11, color: MUTED, align: "right", shadow: 0 }); }
    for (let s = 0; s <= s1; s += 500000) text(ctx, `${s / 1e6}`, X(s), py + ph + 14, { size: 11, color: MUTED, align: "center", shadow: 0 });
    text(ctx, "training steps (millions)", px + pw / 2, py + ph + 34, { size: 11, color: MUTED, align: "center", shadow: 0 });
    ctx.setLineDash([4, 4]);
    for (const c of curve.filter((c) => c.steps === null)) {
      ctx.strokeStyle = "rgba(140,132,114,0.7)"; ctx.beginPath(); ctx.moveTo(px, Y(c.elo)); ctx.lineTo(px + pw, Y(c.elo)); ctx.stroke();
      const name = { dummy: "Dummy", bot: "Scripted bot", random: "Random" }[c.agent] || c.agent;
      text(ctx, name, px + 4, Y(c.elo) - 7, { size: 10, color: MUTED, shadow: 0 });
    }
    ctx.setLineDash([]);
    const colors = ["#4fa3ff", "#ff8a3d", "#45c98a", "#e2504c", "#b07cff", "#f2d16b"];
    const agents = [...new Set(curve.filter((c) => c.steps).map((c) => c.agent))].sort();
    agents.forEach((a, k) => {
      const pts = curve.filter((c) => c.agent === a && c.steps).sort((p, q) => p.steps - q.steps);
      ctx.strokeStyle = colors[k % colors.length]; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2.2;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p.steps), Y(p.elo)) : ctx.moveTo(X(p.steps), Y(p.elo)))); ctx.stroke();
      pts.forEach((p) => { ctx.beginPath(); ctx.arc(X(p.steps), Y(p.elo), 3, 0, Math.PI * 2); ctx.fill(); });
      ctx.fillRect(px + 10, py + 8 + k * 16, 14, 3);
      text(ctx, a.replace("_", " "), px + 30, py + 10 + k * 16, { size: 11, color: TEXT, shadow: 0 });
    });
  }
}
