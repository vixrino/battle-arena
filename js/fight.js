// Fight scene: fixed 60 Hz simulation + rendering (port of fighter/render.py).
import { ACTION_NAMES, Action, Game } from "./engine.js";
import { Skin } from "./assets.js";
import { touch } from "./input.js";
import { GOLD, GOLD_DARK, GOLD_LIGHT, H, LOSS_RED, MANA, MUTED, PANEL, TEAM, TEAM_DARK, TEXT, W,
  bar, button, goldLine, inRect, panel, text } from "./ui.js";

const DMG = { light: "#fff", heavy: "#ffaa3c", special: "#78beff" };
const STEP = 1000 / 60;

export class Fight {
  /** sides: [{ctrl, label, subtitle, skin, human}]; opts: {bestOf, speed, autoRestart, onLeave} */
  constructor(app, sides, opts) {
    this.app = app; this.sides = sides; this.opts = opts;
    this.game = new Game();
    const c = this.game.cfg;
    this.margin = 70; this.scale = (W - 2 * this.margin) / c.arena_width; this.groundY = H - 92;
    const same = sides[0].skin === sides[1].skin;
    this.skins = [new Skin(sides[0].skin, app.assets.sheets[sides[0].skin]),
      new Skin(sides[1].skin, app.assets.sheets[sides[1].skin], same ? "rgb(255,160,150)" : null)];
    const target = c.fighter_height * this.scale * 1.05;
    this.spriteScale = this.skins.map((s) => s.scaleFor(target));
    const humans = sides.map((s, i) => (s.human ? i : -1)).filter((i) => i >= 0);
    this.human = humans.length === 1 ? humans[0] : null;
    this.toWin = opts.bestOf ? Math.floor(opts.bestOf / 2) + 1 : null;
    this.score = [0, 0]; this.rounds = 0; this.matchOver = false;
    this.acc = 0; this.t = 0;
    this.newRound();
  }

  // ------------------------------------------------------------------ rounds
  newRound() {
    const [lo, hi] = [120, 450], gap = lo + Math.random() * (hi - lo) + 50;
    this.game.reset(400 - gap / 2, 400 + gap / 2);
    this.sides.forEach((s) => s.ctrl.reset());
    this.actions = [0, 0];
    this.views = [0, 1].map(() => ({ anim: "idle", t: 0, trail: 100, flash: 0 }));
    this.texts = []; this.sparks = []; this.shake = 0; this.endTimer = 0; this.intro = 50;
    this.buttons = [];
    this.banner = { title: `Round ${this.rounds + 1}`, sub: "Fight!", life: 90, color: GOLD_LIGHT };
  }

  rematch() { this.score = [0, 0]; this.rounds = 0; this.matchOver = false; this.newRound(); }

  result(winner, what) {
    const names = this.sides.map((s) => s.label), tail = `  ${this.score[0]} – ${this.score[1]}`;
    if (winner === null) return { title: "Draw", sub: "Nobody gives in" + tail, color: GOLD_LIGHT };
    const how = this.game.timeout && what === "the round" ? " on points" : "";
    if (this.human !== null) {
      if (winner === this.human) return { title: "Victory", sub: `You win ${what}${how}${tail}`, color: GOLD_LIGHT };
      return { title: "Defeat", sub: `${names[winner]} wins ${what}${how}${tail}`, color: LOSS_RED };
    }
    return { title: this.game.timeout && what === "the round" ? "Time up" : "Victory",
      sub: `${names[winner]} wins ${what}${how}${tail}`, color: GOLD_LIGHT };
  }

  setButtons(items) {
    const bw = 230, gap = 24, total = items.length * bw + (items.length - 1) * gap;
    let x = W / 2 - total / 2;
    this.buttons = items.map(([label, action, key]) => { const b = { x, y: H / 2 + 62, w: bw, h: 50, label, action, key }; x += bw + gap; return b; });
  }

  roundEnded() {
    const g = this.game;
    this.rounds += 1;
    if (g.winner !== null) this.score[g.winner] += 1;
    if (this.toWin && Math.max(...this.score) >= this.toWin) {
      this.matchOver = true;
      const w = this.score[0] === this.score[1] ? null : this.score[0] > this.score[1] ? 0 : 1;
      this.banner = { ...this.result(w, "the match"), life: Infinity };
      this.setButtons([["Rematch", "rematch", "R"], ["Menu", "leave", "Esc"]]);
    } else {
      this.banner = { ...this.result(g.winner, "the round"), life: Infinity };
      if (!this.opts.autoRestart) this.setButtons([["Next round", "next", "Space"]]);
    }
  }

  command(action) {
    if (action === "leave") this.opts.onLeave();
    else if (action === "rematch") this.rematch();
    else if (action === "next") this.newRound();
  }

  // ------------------------------------------------------------------ input
  onKey(code) {
    const g = this.game;
    if (code === "Escape") return this.command("leave");
    if (code === "KeyH" || code === "F2") this.showHitboxes = !this.showHitboxes;   // H: hitboxes
    if (!g.done) return;
    if (this.matchOver && ["KeyR", "Enter", "Space"].includes(code)) this.command("rematch");
    else if (!this.matchOver && ["Space", "Enter"].includes(code)) this.command("next");
  }
  onClick(p) {
    if (!this.game.done) return;
    for (const b of this.buttons) if (inRect(b, p)) return this.command(b.action);
  }

  // ------------------------------------------------------------------ simulation
  update(dt) {
    this.t += dt;
    this.acc = Math.min(this.acc + dt, 250);
    const g = this.game;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      if (this.intro > 0) { this.intro -= 1; continue; }
      for (let k = 0; k < (this.opts.speed || 1); k++) {
        if (g.done) break;
        this.sides.forEach((s, i) => { if (g.frame % s.ctrl.every === 0) this.actions[i] = s.ctrl.act(g, i); });
        const prev = g.fighters.map((f) => (f.attack ? f.attack.name : null));
        const ev = g.step(this.actions[0], this.actions[1]);
        this.onEvents(ev, prev);
        if (g.done) this.roundEnded();
      }
      if (g.done) {
        this.endTimer += 1;
        if (this.opts.autoRestart && !this.matchOver && this.endTimer > 180) this.newRound();
      }
    }
  }

  sx(x) { return this.margin + x * this.scale; }
  sy(y) { return this.groundY - y * this.scale; }

  onEvents(ev, prev) {
    const g = this.game;
    for (let i = 0; i < 2; i++) {
      const d = g.fighters[1 - i], kind = prev[i] || "light", hx = this.sx(d.x), hy = this.sy(d.y + 62);
      if (ev.hits[i]) {
        this.sparks.push({ x: hx, y: hy, size: { light: 120, heavy: 190, special: 240 }[kind], blue: kind === "special", t: 0 });
        this.texts.push({ s: ev.damage[i].toFixed(0), x: hx, y: hy - 50, color: DMG[kind], size: { light: 20, heavy: 26, special: 34 }[kind], life: 55, max: 55, vx: Math.random() * 1.2 - 0.6 });
        this.views[1 - i].flash = 6;
        this.shake = Math.max(this.shake, { light: 2, heavy: 7, special: 11 }[kind]);
      } else if (ev.blocked[1 - i]) {
        this.sparks.push({ x: hx + 30 * d.facing, y: hy, size: 80, blue: true, t: 0 });
        this.texts.push({ s: "Blocked", x: hx, y: hy - 50, color: MUTED, size: 20, life: 40, max: 40, vx: 0 });
      }
      if (ev.guard_breaks[i]) {
        this.texts.push({ s: "Guard break!", x: hx, y: hy - 80, color: "#ff8c32", size: 26, life: 70, max: 70, vx: 0 });
        this.shake = Math.max(this.shake, 9);
      }
    }
  }

  // ------------------------------------------------------------------ drawing
  animation(i) {
    const f = this.game.fighters[i], v = this.views[i], sk = this.skins[i];
    let anim;
    if (f.hp <= 0) anim = "death";
    else if (f.stun > 0 && !f.stun_is_block) anim = "hit";
    else if (f.attack) anim = { light: "attack1", heavy: "attack2", special: "attack3" }[f.attack.name];
    else if (!f.on_ground) anim = f.vy > 0 ? "jump" : "fall";
    else if (f.walk_vx !== 0) anim = "run";
    else anim = "idle";
    if (anim !== v.anim) { v.anim = anim; v.t = 0; } else v.t += 1;
    const n = sk.count(anim);
    if (anim.startsWith("attack")) return [anim, Math.min(n - 1, Math.floor(f.attack_frame / f.attack.total * n))];
    if (anim === "death") return [anim, Math.min(n - 1, Math.floor(v.t / 6))];
    if (anim === "hit") return [anim, Math.min(n - 1, Math.floor(v.t / 4))];
    if (anim === "jump" || anim === "fall") return [anim, Math.floor(v.t / 5) % n];
    if (anim === "run") { const k = Math.floor(v.t / 5) % n; return [anim, f.walk_vx * f.facing < 0 ? n - 1 - k : k]; }
    return [anim, Math.floor(v.t / 7) % n];
  }

  drawFighter(ctx, i, ox, oy) {
    const f = this.game.fighters[i], v = this.views[i], sk = this.skins[i], sc = this.spriteScale[i];
    const [anim, idx] = this.animation(i);
    const x = this.sx(f.x) + ox, y = this.sy(f.y) + oy;
    const shW = 70 * Math.max(0.4, 1 - f.y / 200);
    ctx.fillStyle = "rgba(0,0,0,0.43)";
    ctx.beginPath(); ctx.ellipse(this.sx(f.x) + ox, this.groundY + oy, shW / 2, 6, 0, 0, Math.PI * 2); ctx.fill();
    if (f.attack && f.attack.name === "special" && f.phase === "startup") {
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      for (const [dx, dy] of [[-4, 0], [4, 0], [0, -4]]) sk.draw(ctx, anim, idx, x + dx, y + dy, f.facing, sc, "blue", 0.55);
      ctx.restore();
    }
    sk.draw(ctx, anim, idx, x, y, f.facing, sc);
    if (v.flash > 0) { sk.draw(ctx, anim, idx, x, y, f.facing, sc, "white", 0.65); v.flash -= 1; }
    if (f.blocking && f.hp > 0) this.app.assets.effects.drawShield(ctx, x + 42 * f.facing, y - 75, 118 + 6 * Math.sin(this.t * 0.015));
    if (this.showHitboxes) {
      const c = this.game.cfg, hb = f.hurtbox(c), ab = f.hitbox(c);
      ctx.strokeStyle = "#50c8ff"; ctx.strokeRect(this.sx(hb[0]) + ox, this.sy(hb[3]) + oy, (hb[1] - hb[0]) * this.scale, (hb[3] - hb[2]) * this.scale);
      if (ab) { ctx.strokeStyle = "#ff5050"; ctx.lineWidth = 2; ctx.strokeRect(this.sx(ab[0]) + ox, this.sy(ab[3]) + oy, (ab[1] - ab[0]) * this.scale, (ab[3] - ab[2]) * this.scale); ctx.lineWidth = 1; }
    }
  }

  draw(ctx) {
    const g = this.game, A = this.app.assets;
    let ox = 0, oy = 0;
    if (this.shake > 0.3) { ox = (Math.random() * 2 - 1) * this.shake; oy = (Math.random() * 2 - 1) * this.shake; this.shake *= 0.82; } else this.shake = 0;
    const mid = (g.fighters[0].x + g.fighters[1].x) / 2 - g.cfg.arena_width / 2;
    this.app.backdrop.draw(ctx, mid * this.scale * 0.25, ox, oy);

    const order = [0, 1].sort((a, b) => (g.fighters[a].attack ? 1 : 0) - (g.fighters[b].attack ? 1 : 0));
    for (const i of order) this.drawFighter(ctx, i, ox, oy);
    for (const s of this.sparks) { const fi = s.t >> 1; if (fi < A.effects.frames) A.effects.drawHit(ctx, fi, s.x + ox, s.y + oy, s.size, s.blue); s.t++; }
    this.sparks = this.sparks.filter((s) => s.t >> 1 < A.effects.frames);
    if (!g.done) for (let i = 0; i < 2; i++) this.drawOverhead(ctx, i, ox, oy);
    this.drawTexts(ctx, ox, oy);
    this.app.backdrop.overlay(ctx);
    for (let i = 0; i < 2; i++) this.drawPanel(ctx, i);
    this.drawTimer(ctx);
    this.drawBanner(ctx);
    if (this.human !== null && !g.done) touch.draw(ctx);
  }

  drawOverhead(ctx, i, ox, oy) {
    const f = this.game.fighters[i], c = this.game.cfg;
    if (f.hp <= 0) return;
    const x = this.sx(f.x) + ox, y = this.sy(f.y + c.fighter_height) - 34 + oy, w = 84;
    ctx.fillStyle = "#000"; ctx.fillRect(x - w / 2 - 2, y - 2, w + 4, 12);
    bar(ctx, x - w / 2, y, w, 8, f.hp / c.max_hp, TEAM[i], TEAM_DARK[i], { ticks: 10 });
    ctx.fillStyle = MANA; ctx.fillRect(x - w / 2, y + 10, w * f.stamina / c.max_stamina, 3);
    text(ctx, this.sides[i].label, x, y - 10, { size: 13 });
  }

  drawTexts(ctx, ox, oy) {
    for (const t of this.texts) {
      const age = t.max - t.life;
      t.y -= age < 20 ? 1.4 : 0.5; t.x += t.vx; t.life -= 1;
      const k = age < 6 ? 1.5 - age / 12 : 1;
      text(ctx, t.s, t.x + ox, t.y + oy, { size: Math.round(t.size * k), bold: true, color: t.color, align: "center", alpha: Math.min(1, t.life / 20) });
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }

  drawPanel(ctx, i) {
    const g = this.game, c = g.cfg, f = g.fighters[i], v = this.views[i], side = this.sides[i], left = i === 0;
    const pw = 470, px = left ? 18 : W - 18 - pw, py = 14;
    panel(ctx, px, py, pw, 128, { radius: 4 });
    const pcx = left ? px + 62 : px + pw - 62, pcy = py + 56;
    ctx.fillStyle = GOLD_DARK; ctx.beginPath(); ctx.arc(pcx, pcy, 50, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(pcx, pcy); if (!left) ctx.scale(-1, 1);
    ctx.drawImage(this.skins[i].portrait, -44, -44, 88, 88); ctx.restore();
    ctx.lineWidth = 2; ctx.strokeStyle = GOLD; ctx.beginPath(); ctx.arc(pcx, pcy, 47, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = TEAM[i]; ctx.beginPath(); ctx.arc(pcx, pcy, 44, 0, Math.PI * 2); ctx.stroke();

    const bx = left ? px + 126 : px + 18, bw = pw - 144;
    const sub = `${this.skins[i].name}  ·  ${side.subtitle}`;
    if (left) {
      const nw = text(ctx, side.label, bx, py + 22, { size: 22, bold: true, color: GOLD_LIGHT });
      text(ctx, sub, bx + nw + 12, py + 25, { size: 13, color: MUTED });
    } else {
      const nw = text(ctx, side.label, bx + bw, py + 22, { size: 22, bold: true, color: GOLD_LIGHT, align: "right" });
      text(ctx, sub, bx + bw - nw - 12, py + 25, { size: 13, color: MUTED, align: "right" });
    }
    v.trail = v.trail > f.hp ? Math.max(f.hp, v.trail - 0.6) : f.hp;
    bar(ctx, bx, py + 42, bw, 20, f.hp / c.max_hp, TEAM[i], TEAM_DARK[i], { trail: v.trail / c.max_hp, ticks: 10 });
    text(ctx, `${f.hp.toFixed(0)} / ${c.max_hp}`, bx + bw / 2, py + 53, { size: 13, align: "center" });
    bar(ctx, bx, py + 67, bw, 9, f.stamina / c.max_stamina, MANA, "#101c37");
    const ax = left ? bx : bx + bw - 4 * 46 + 6;
    this.drawAbilities(ctx, i, ax, py + 82);
    const act = `› ${ACTION_NAMES[this.actions[i]]}`;
    if (left) text(ctx, act, bx + 4 * 46 + 6, py + 102, { size: 13 });
    else text(ctx, act, bx + bw - 4 * 46, py + 102, { size: 13, align: "right" });
  }

  drawAbilities(ctx, i, x, y) {
    const c = this.game.cfg, f = this.game.fighters[i], sk = this.skins[i], A = this.app.assets;
    const hints = this.sides[i].ctrl.hints ? this.sides[i].ctrl.hints() : ["Q", "W", "E", "R"];
    const busy = f.attack || f.stun > 0, [L, Hv, S] = [Action.LIGHT, Action.HEAVY, Action.SPECIAL].map((a) => c.attacks[a]);
    const slots = [[sk.icons.light, L.stamina_cost, f.light_cd / L.cooldown, "light"],
      [sk.icons.heavy, Hv.stamina_cost, f.heavy_cd / Hv.cooldown, "heavy"],
      [A.effects.shieldIcon, 0, f.block_cd / c.block_cooldown, "block"],
      [sk.icons.special, S.stamina_cost, f.special_cd / S.cooldown, "special"]];
    slots.forEach(([icon, cost, cd, name], k) => {
      const rx = x + k * 46, s = 40;
      ctx.fillStyle = "#0e121c"; ctx.fillRect(rx, y, s, s);
      ctx.imageSmoothingEnabled = name === "block";
      ctx.drawImage(icon, rx + 2, y + 2, s - 4, s - 4);
      ctx.imageSmoothingEnabled = false;
      const using = (f.attack && f.attack.name === name) || (name === "block" && f.blocking);
      if (cd > 0) {
        ctx.save(); ctx.beginPath(); ctx.rect(rx, y, s, s); ctx.clip();
        ctx.fillStyle = "rgba(0,0,0,0.67)"; ctx.beginPath(); ctx.moveTo(rx + s / 2, y + s / 2);
        ctx.arc(rx + s / 2, y + s / 2, s, -Math.PI / 2 + 2 * Math.PI * (1 - cd), 1.5 * Math.PI); ctx.fill(); ctx.restore();
        const secs = f.cooldown(name) / c.fps;   // 3, 2, 1, then 0.9 ... 0.1 (like LoL)
        text(ctx, secs >= 1 ? `${Math.ceil(secs)}` : Math.max(secs, 0.1).toFixed(1), rx + s / 2, y + s / 2, { size: 17, align: "center" });
      } else if (f.stamina < cost || (busy && !using)) {
        ctx.fillStyle = f.stamina < cost ? "rgba(0,0,20,0.6)" : "rgba(0,0,0,0.35)"; ctx.fillRect(rx, y, s, s);
      }
      ctx.lineWidth = using ? 2 : 1; ctx.strokeStyle = using ? GOLD_LIGHT : GOLD_DARK; ctx.strokeRect(rx + 0.5, y + 0.5, s - 1, s - 1);
      if (name === "block" && f.block_time > 0) { ctx.fillStyle = MANA; ctx.fillRect(rx, y + s + 2, s * (1 - f.block_time / c.block_max), 3); }
      text(ctx, hints[k], rx + 3, y + s - 8, { size: 12, color: GOLD_LIGHT });
    });
  }

  drawTimer(ctx) {
    const g = this.game, c = g.cfg, cx = W / 2;
    const pts = [[cx - 62, 14], [cx + 62, 14], [cx + 76, 50], [cx + 62, 86], [cx - 62, 86], [cx - 76, 50]];
    ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = `rgba(${PANEL},0.88)`; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = GOLD_DARK; ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = GOLD; ctx.stroke();
    const secs = Math.max(0, Math.ceil((c.max_frames - g.frame) / c.fps));
    text(ctx, `${secs}`, cx, 42, { size: 34, bold: true, color: secs <= 10 && !g.done ? "#ff6e5a" : GOLD_LIGHT, align: "center" });
    const rn = this.rounds + (g.done ? 0 : 1);
    text(ctx, `Round ${rn}   ${this.score[0]} – ${this.score[1]}`, cx, 72, { size: 13, color: MUTED, align: "center" });
  }

  drawBanner(ctx) {
    const b = this.banner;
    if (!b) return;
    if (b.life <= 0) { this.banner = null; return; }
    b.life -= 1;
    const alpha = b.life === Infinity ? 1 : Math.min(1, b.life * 8 / 255), cy = H / 2 - 40;
    ctx.save(); ctx.globalAlpha = alpha;
    const gr = ctx.createLinearGradient(0, cy - 75, 0, cy + 75);
    gr.addColorStop(0, "rgba(5,7,14,0)"); gr.addColorStop(0.5, "rgba(5,7,14,0.8)"); gr.addColorStop(1, "rgba(5,7,14,0)");
    ctx.fillStyle = gr; ctx.fillRect(0, cy - 75, W, 150);
    const accent = b.color === LOSS_RED ? "#aa372d" : GOLD;
    goldLine(ctx, W / 2, cy - 58, W / 2, accent); goldLine(ctx, W / 2, cy + 58, W / 2, accent);
    text(ctx, b.title.toUpperCase(), W / 2, cy - 10, { size: 64, bold: true, color: b.color, align: "center", shadow: 3 });
    text(ctx, b.sub, W / 2, cy + 36, { size: 17, align: "center" });
    ctx.restore();
    if (this.game.done) for (const [k, btn] of this.buttons.entries()) {
      button(ctx, btn, btn.label, { hover: inRect(btn, this.app.mouse), primary: k === 0 });
      text(ctx, btn.key, btn.x + btn.w / 2, btn.y + btn.h + 14, { size: 13, color: MUTED, align: "center" });
    }
  }
}
