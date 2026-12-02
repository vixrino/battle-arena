// Observation, exported neural networks and bots — port of
// fighter/observation.py, the Stable-Baselines3 policy and fighter/opponents.py.
import { Action, ATTACKS, ATTACK_INDEX } from "./engine.js";

export const OBS_SIZE = 46;
const SPEED = 15, HEIGHT = 130, STUN = 45;

function fighterBlock(f, g, out, opponent) {
  const c = g.cfg, W = c.arena_width;
  out.push(f.hp / c.max_hp * 2 - 1, f.stamina / c.max_stamina * 2 - 1, f.x / W * 2 - 1,
    f.y / HEIGHT * 2 - 1, f.vx / SPEED, f.vy / SPEED, f.facing,
    f.special_cd / c.attacks[Action.SPECIAL].cooldown * 2 - 1);
  const onehot = [0, 0, 0];
  let progress = -1;
  if (f.attack) { onehot[ATTACK_INDEX[f.attack.name]] = 1; progress = f.attack_frame / f.attack.total * 2 - 1; }
  out.push(...onehot);
  if (opponent) { const ph = f.phase; out.push(+(ph === "startup"), +(ph === "active"), +(ph === "recovery")); }
  out.push(progress, Math.min(f.stun / STUN, 1) * 2 - 1, +f.blocking, +!f.on_ground);
  if (opponent) out.push(+(f.attack !== null));
}

/** Observation of player idx: 46 float32 values in [-1, 1]. */
export function observe(g, idx) {
  const me = g.fighters[idx], op = g.fighters[1 - idx], c = g.cfg, out = [];
  fighterBlock(me, g, out, false);
  fighterBlock(op, g, out, true);
  const gap = Math.abs(op.x - me.x) - c.fighter_width;
  out.push((op.x - me.x) / c.arena_width, (op.y - me.y) / HEIGHT, gap / c.arena_width * 2 - 1, g.time_left * 2 - 1);
  for (const f of [me, op]) {
    out.push(f.light_cd / c.attacks[Action.LIGHT].cooldown * 2 - 1, f.heavy_cd / c.attacks[Action.HEAVY].cooldown * 2 - 1,
      f.block_cd / c.block_cooldown * 2 - 1, f.block_time / c.block_max * 2 - 1);
  }
  const v = new Float32Array(out);
  for (let i = 0; i < v.length; i++) v[i] = Math.min(1, Math.max(-1, v[i]));
  return v;
}

/** Policy network (Linear + Tanh layers, then an output layer). */
export class Policy {
  constructor(manifest, buffer) {
    const all = new Float32Array(buffer);
    this.layers = manifest.layers.map((l) => ({
      inp: l.in, out: l.out,
      W: all.subarray(l.offset, l.offset + l.in * l.out),        // one row per output (like PyTorch)
      b: all.subarray(l.offset + l.in * l.out, l.offset + l.in * l.out + l.out),
    }));
  }
  logits(obs) {
    let x = obs;
    this.layers.forEach((L, k) => {
      const y = new Float32Array(L.out);
      for (let o = 0; o < L.out; o++) {
        let s = L.b[o];
        const row = o * L.inp;
        for (let i = 0; i < L.inp; i++) s += L.W[row + i] * x[i];
        y[o] = k < this.layers.length - 1 ? Math.tanh(s) : s;
      }
      x = y;
    });
    return x;
  }
  /** Samples an action from the network's probabilities (as in training). */
  act(obs, deterministic = false) {
    const z = this.logits(obs);
    let best = 0;
    for (let i = 1; i < z.length; i++) if (z[i] > z[best]) best = i;
    if (deterministic) return best;
    let sum = 0;
    const p = Array.from(z, (v) => { const e = Math.exp(v - z[best]); sum += e; return e; });
    let r = Math.random() * sum;
    for (let i = 0; i < p.length; i++) { r -= p[i]; if (r <= 0) return i; }
    return best;
  }
}

// --- Non-human controllers -------------------------------------------------
export class PolicyController {
  constructor(policy) { this.policy = policy; this.every = 4; }
  reset() {}
  act(g, idx) { return this.policy.act(observe(g, idx)); }
}

export class DummyController { constructor() { this.every = 4; } reset() {} act() { return Action.NOTHING; } }

export class RandomController { constructor() { this.every = 4; } reset() {} act() { return Math.floor(Math.random() * 8); } }

/** Scripted bot: walks in, attacks in range, sometimes blocks when attacked. */
export class ScriptedBot {
  constructor(blockProb = 0.3, jumpProb = 0.03) { this.every = 4; this.blockProb = blockProb; this.jumpProb = jumpProb; this.blocking = 0; }
  reset() { this.blocking = 0; }
  act(g, idx) {
    const me = g.fighters[idx], op = g.fighters[1 - idx];
    const gap = Math.abs(op.x - me.x) - g.cfg.fighter_width;
    const r = Math.random();
    if (this.blocking > 0) { this.blocking -= 1; return Action.BLOCK; }
    if ((op.phase === "startup" || op.phase === "active") && gap < op.attack.reach + 10 && me.block_cd === 0 && r < this.blockProb) {
      this.blocking = 2; return Action.BLOCK;
    }
    if (gap > ATTACKS[Action.LIGHT].reach - 5) return r < this.jumpProb ? Action.JUMP : Action.FORWARD;
    if (r < 0.65 && me.light_cd === 0) return Action.LIGHT;
    if (r < 0.80 && me.stamina > 40 && me.heavy_cd === 0) return Action.HEAVY;
    if (r < 0.85 && me.special_cd === 0) return Action.SPECIAL;
    return r < 0.93 ? Action.BACKWARD : Action.NOTHING;
  }
}
