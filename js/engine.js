// 2D fighting engine — faithful port of fighter/engine.py.
// Same order of operations as the Python version: given the same actions,
// fights are bit-for-bit identical (checked by web/test/parity.mjs).

export const Action = { NOTHING: 0, FORWARD: 1, BACKWARD: 2, JUMP: 3, LIGHT: 4, HEAVY: 5, BLOCK: 6, SPECIAL: 7 };
export const N_ACTIONS = 8;
export const ACTION_NAMES = ["idle", "forward", "backward", "jump", "light", "heavy", "block", "special"];

function spec(name, o) {
  return { name, cooldown: 0, air_ok: false, ...o, get total() { return this.startup + this.active + this.recovery; } };
}

export const ATTACKS = {
  [Action.LIGHT]: spec("light", { startup: 4, active: 3, recovery: 8, damage: 5, reach: 55, hit_low: 45, hit_high: 85,
    knockback: 4, hitstun: 14, stamina_cost: 4, cooldown: 30, air_ok: true }),
  [Action.HEAVY]: spec("heavy", { startup: 12, active: 4, recovery: 20, damage: 18, reach: 70, hit_low: 35, hit_high: 85,
    knockback: 10, hitstun: 24, stamina_cost: 25, cooldown: 180 }),
  [Action.SPECIAL]: spec("special", { startup: 10, active: 6, recovery: 26, damage: 20, reach: 120, hit_low: 30, hit_high: 80,
    knockback: 14, hitstun: 32, stamina_cost: 15, cooldown: 600 }),
};
export const ATTACK_INDEX = { light: 0, heavy: 1, special: 2 };

export const CFG = {
  fps: 60, round_seconds: 60, arena_width: 800, fighter_width: 50, fighter_height: 100,
  walk_speed: 4, back_speed: 3, jump_velocity: 14, gravity: 0.8, knockback_friction: 0.82,
  max_hp: 100, max_stamina: 100, stamina_regen: 0.30, block_regen_factor: 0.3,
  block_damage_factor: 0.2, block_stamina_factor: 1.5, block_knockback_factor: 0.5,
  blockstun: 8, guard_break_stun: 45, block_max: 90, block_cooldown: 240, attacks: ATTACKS,
  get max_frames() { return Math.trunc(this.round_seconds * this.fps); },
};

const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

export class Fighter {
  constructor(x, facing, c) {
    this.x = x; this.y = 0; this.walk_vx = 0; this.kb_vx = 0; this.vy = 0; this.facing = facing;
    this.hp = c.max_hp; this.stamina = c.max_stamina;
    this.attack = null; this.attack_frame = 0; this.attack_has_hit = false;
    this.light_cd = 0; this.heavy_cd = 0; this.special_cd = 0; this.block_cd = 0; this.block_time = 0;
    this.stun = 0; this.stun_is_block = false; this.blocking = false; this.last_action = 0;
  }
  get on_ground() { return this.y <= 0; }
  get vx() { return this.walk_vx + this.kb_vx; }
  /** Frames left before light / heavy / special / block is ready. */
  cooldown(name) { return this[`${name}_cd`]; }
  get phase() {
    const a = this.attack;
    if (!a) return null;
    if (this.attack_frame < a.startup) return "startup";
    if (this.attack_frame < a.startup + a.active) return "active";
    return "recovery";
  }
  hitbox(c) {
    if (this.phase !== "active") return null;
    const a = this.attack, half = c.fighter_width / 2;
    let x1, x2;
    if (this.facing > 0) { x1 = this.x + half; x2 = this.x + half + a.reach; }
    else { x1 = this.x - half - a.reach; x2 = this.x - half; }
    return [x1, x2, this.y + a.hit_low, this.y + a.hit_high];
  }
  hurtbox(c) {
    const half = c.fighter_width / 2;
    return [this.x - half, this.x + half, this.y, this.y + c.fighter_height];
  }
}

export class FrameEvents {
  constructor() { this.damage = [0, 0]; this.hits = [0, 0]; this.blocked = [0, 0]; this.guard_breaks = [0, 0]; }
  add(o) {
    for (let i = 0; i < 2; i++) {
      this.damage[i] += o.damage[i]; this.hits[i] += o.hits[i];
      this.blocked[i] += o.blocked[i]; this.guard_breaks[i] += o.guard_breaks[i];
    }
  }
}

const overlap = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];

export class Game {
  constructor(cfg = CFG) { this.cfg = cfg; this.reset(); }

  reset(x0 = null, x1 = null) {
    const c = this.cfg;
    if (x0 === null) x0 = c.arena_width * 0.3;
    if (x1 === null) x1 = c.arena_width * 0.7;
    this.fighters = [new Fighter(x0, sign(x1 - x0) || 1, c), new Fighter(x1, sign(x0 - x1) || -1, c)];
    this.frame = 0; this.done = false; this.winner = null; this.timeout = false;
  }

  get time_left() { return Math.max(0, 1 - this.frame / this.cfg.max_frames); }

  step(a0, a1) {
    const ev = new FrameEvents();
    if (this.done) return ev;
    const [f0, f1] = this.fighters;
    this._input(f0, a0); this._input(f1, a1);
    this._physics(f0); this._physics(f1);
    this._pushbox();
    this._facing(f0, f1); this._facing(f1, f0);
    const hits = [this._checkHit(f0, f1), this._checkHit(f1, f0)];
    for (let i = 0; i < 2; i++) if (hits[i]) this._applyHit(i, hits[i], ev);
    this._timers(f0); this._timers(f1);
    this.frame += 1;
    this._checkEnd();
    return ev;
  }

  _input(f, a) {
    this._command(f, a);
    // Guard dropped (released, hit, attacking...): its cooldown starts.
    if (!f.blocking && f.block_time > 0) { f.block_time = 0; f.block_cd = this.cfg.block_cooldown; }
  }

  _command(f, a) {
    const c = this.cfg;
    f.last_action = a;
    if (f.stun > 0) {
      f.stun -= 1;
      f.blocking = f.stun_is_block;
      if (f.on_ground) f.walk_vx = 0;
      return;
    }
    f.stun_is_block = false;
    f.blocking = false;
    if (f.attack) { if (f.on_ground) f.walk_vx = 0; return; }
    if (!f.on_ground) { if (a === Action.LIGHT) this._start(f, ATTACKS[Action.LIGHT]); return; }
    if (a === Action.FORWARD) f.walk_vx = c.walk_speed * f.facing;
    else if (a === Action.BACKWARD) f.walk_vx = -c.back_speed * f.facing;
    else if (a === Action.JUMP) f.vy = c.jump_velocity;
    else if (a === Action.BLOCK) {
      f.walk_vx = 0;
      if (f.block_cd === 0) {
        f.blocking = true; f.block_time += 1;
        if (f.block_time >= c.block_max) { f.block_time = 0; f.block_cd = c.block_cooldown; }
      }
    } else if (c.attacks[a]) { f.walk_vx = 0; this._start(f, c.attacks[a]); }
    else f.walk_vx = 0;
  }

  _start(f, s) {
    if (!f.on_ground && !s.air_ok) return;
    if (f.stamina < s.stamina_cost || f.cooldown(s.name) > 0) return;
    f.attack = s; f.attack_frame = 0; f.attack_has_hit = false;
    f.stamina -= s.stamina_cost;
    f[`${s.name}_cd`] = s.cooldown;
  }

  _physics(f) {
    const c = this.cfg;
    f.x += f.walk_vx + f.kb_vx;
    if (f.vy !== 0 || f.y > 0) {
      f.vy -= c.gravity;
      f.y += f.vy;
      if (f.y <= 0) { f.y = 0; f.vy = 0; f.walk_vx = 0; }
    }
    f.kb_vx *= c.knockback_friction;
    if (Math.abs(f.kb_vx) < 0.05) f.kb_vx = 0;
    this._clamp(f);
  }

  _clamp(f) {
    const half = this.cfg.fighter_width / 2;
    f.x = Math.min(Math.max(f.x, half), this.cfg.arena_width - half);
  }

  _pushbox() {
    const c = this.cfg, [f0, f1] = this.fighters;
    if (Math.abs(f0.y - f1.y) >= c.fighter_height * 0.6) return;
    let dx = f1.x - f0.x;
    let ov = c.fighter_width - Math.abs(dx);
    if (ov <= 0) return;
    const d = sign(dx) || f0.facing || 1;
    f0.x -= d * ov / 2;
    f1.x += d * ov / 2;
    this._clamp(f0); this._clamp(f1);
    dx = f1.x - f0.x;
    ov = c.fighter_width - Math.abs(dx);
    if (ov > 1e-9) {
      if (f0.x === c.fighter_width / 2 || f0.x === c.arena_width - c.fighter_width / 2) { f1.x += d * ov; this._clamp(f1); }
      else { f0.x -= d * ov; this._clamp(f0); }
    }
  }

  _facing(f, opp) {
    if (!f.attack && f.stun === 0 && f.on_ground) {
      const d = sign(opp.x - f.x);
      if (d !== 0) f.facing = d;
    }
  }

  _checkHit(att, dfd) {
    if (!att.attack || att.attack_has_hit) return null;
    const hb = att.hitbox(this.cfg);
    if (!hb) return null;
    return overlap(hb, dfd.hurtbox(this.cfg)) ? att.attack : null;
  }

  _applyHit(i, s, ev) {
    const c = this.cfg, att = this.fighters[i], dfd = this.fighters[1 - i];
    att.attack_has_hit = true;
    const direction = sign(dfd.x - att.x) || att.facing;
    const faces = dfd.facing === -direction;
    const blocked = dfd.blocking && dfd.on_ground && faces;
    let dmg;
    if (blocked) {
      dmg = s.damage * c.block_damage_factor;
      dfd.stamina -= s.damage * c.block_stamina_factor;
      dfd.kb_vx = direction * s.knockback * c.block_knockback_factor;
      if (dfd.stamina <= 0) {
        dfd.stamina = 0; dfd.stun = c.guard_break_stun; dfd.stun_is_block = false; dfd.blocking = false;
        ev.guard_breaks[i] += 1;
      } else {
        dfd.stun = c.blockstun; dfd.stun_is_block = true;
        ev.blocked[1 - i] += 1;
      }
    } else {
      dmg = s.damage;
      dfd.stun = s.hitstun; dfd.stun_is_block = false; dfd.blocking = false; dfd.attack = null;
      dfd.kb_vx = direction * s.knockback;
      if (!dfd.on_ground) dfd.vy = Math.max(dfd.vy, 3);
      ev.hits[i] += 1;
    }
    dmg = Math.min(dmg, dfd.hp);
    dfd.hp -= dmg;
    ev.damage[i] += dmg;
  }

  _timers(f) {
    const c = this.cfg;
    if (f.attack) {
      f.attack_frame += 1;
      if (f.attack_frame >= f.attack.total) { f.attack = null; f.attack_frame = 0; }
    }
    if (f.light_cd > 0) f.light_cd -= 1;
    if (f.heavy_cd > 0) f.heavy_cd -= 1;
    if (f.special_cd > 0) f.special_cd -= 1;
    if (f.block_cd > 0) f.block_cd -= 1;
    const regen = c.stamina_regen * (f.blocking ? c.block_regen_factor : 1);
    f.stamina = Math.min(c.max_stamina, f.stamina + regen);
  }

  _checkEnd() {
    const [f0, f1] = this.fighters;
    if (f0.hp <= 0 || f1.hp <= 0) {
      this.done = true;
      this.winner = f0.hp <= 0 && f1.hp <= 0 ? null : f1.hp <= 0 ? 0 : 1;
    } else if (this.frame >= this.cfg.max_frames) {
      this.done = true; this.timeout = true;
      this.winner = f0.hp > f1.hp ? 0 : f1.hp > f0.hp ? 1 : null;
    }
  }
}
