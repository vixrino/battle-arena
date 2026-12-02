// Keyboard (physical keys: works on AZERTY and QWERTY alike) and touch controls.
import { Action } from "./engine.js";
import { GOLD, GOLD_LIGHT, H, W } from "./ui.js";

// Physical codes (KeyboardEvent.code). On AZERTY, KeyQ = the "A" key, KeyW = "Z".
export const SCHEMES = {
  solo: { left: ["ArrowLeft"], right: ["ArrowRight"], jump: ["Space", "ArrowUp"], block: ["KeyE", "ArrowDown"],
    light: ["KeyQ"], heavy: ["KeyW"], special: ["KeyR"] },
  p1: { left: ["KeyA"], right: ["KeyD"], jump: ["Space", "KeyW"], block: ["KeyS"], light: ["KeyQ"], heavy: ["KeyE"], special: ["KeyR"] },
  p2: { left: ["ArrowLeft"], right: ["ArrowRight"], jump: ["ArrowUp"], block: ["ArrowDown"], light: ["KeyK"], heavy: ["KeyL"], special: ["Semicolon"] },
};

const NAMES = { ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down", Space: "Space" };
// Assumed layout until the browser reports it
const AZERTY = { KeyQ: "A", KeyW: "Z", KeyA: "Q", Semicolon: "M", KeyM: "," };
let layout = null;
const guessAzerty = (navigator.language || "").toLowerCase().startsWith("fr");

export async function detectLayout() {
  try {
    if (navigator.keyboard?.getLayoutMap) layout = await navigator.keyboard.getLayoutMap();
  } catch { /* browser without the API: guess */ }
}

/** Key label as printed on the user's keyboard. */
export function keyName(code) {
  if (NAMES[code]) return NAMES[code];
  if (layout?.get(code)) return layout.get(code).toUpperCase();
  if (guessAzerty && AZERTY[code]) return AZERTY[code];
  if (code.startsWith("Key")) return code.slice(3);
  return code === "Semicolon" ? ";" : code;
}
export const label = (scheme, cmd) => keyName(SCHEMES[scheme][cmd][0]);

// --- Keyboard state ---------------------------------------------------------
export const keys = new Set();
const GAME_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"]);
window.addEventListener("keydown", (e) => { keys.add(e.code); if (GAME_KEYS.has(e.code)) e.preventDefault(); });
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

// --- Touch controls   ------------------------------------------------------
export const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
const touchHeld = new Set();
const PAD = [
  { cmd: "left", x: 90, y: 600, r: 52, label: "◀" },
  { cmd: "right", x: 225, y: 600, r: 52, label: "▶" },
  { cmd: "jump", x: 158, y: 480, r: 46, label: "▲" },
  { cmd: "light", x: 1010, y: 610, r: 50, label: "Light" },
  { cmd: "heavy", x: 1130, y: 540, r: 50, label: "Heavy" },
  { cmd: "block", x: 1000, y: 480, r: 44, label: "Block" },
  { cmd: "special", x: 1180, y: 650, r: 44, label: "Special" },
];
export const touch = {
  enabled: false,
  update(pointers) {   // pointers: Map id -> {x, y} in game coordinates
    touchHeld.clear();
    if (!this.enabled) return;
    for (const p of pointers.values())
      for (const b of PAD) if (Math.hypot(p.x - b.x, p.y - b.y) < b.r * 1.25) touchHeld.add(b.cmd);
  },
  draw(ctx) {
    if (!this.enabled) return;
    ctx.save();
    for (const b of PAD) {
      const on = touchHeld.has(b.cmd);
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = on ? "rgba(205,175,105,0.45)" : "rgba(8,12,20,0.45)"; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = on ? GOLD_LIGHT : GOLD; ctx.stroke();
      ctx.fillStyle = GOLD_LIGHT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `700 ${b.label.length > 2 ? 16 : 26}px Cinzel, serif`;
      ctx.fillText(b.label, b.x, b.y + 1);
    }
    ctx.restore();
  },
};

/** Human controller: reads the keyboard (and touch for the solo player). */
export class HumanController {
  constructor(scheme, useTouch = false) { this.scheme = SCHEMES[scheme]; this.schemeName = scheme; this.every = 1; this.useTouch = useTouch; }
  reset() {}
  down(cmd) { return this.scheme[cmd].some((k) => keys.has(k)) || (this.useTouch && touchHeld.has(cmd)); }
  act(g, idx) {
    if (this.down("special")) return Action.SPECIAL;
    if (this.down("heavy")) return Action.HEAVY;
    if (this.down("light")) return Action.LIGHT;
    if (this.down("jump")) return Action.JUMP;
    if (this.down("block")) return Action.BLOCK;
    const f = g.fighters[idx].facing, r = this.down("right"), l = this.down("left");
    if (r && !l) return f > 0 ? Action.FORWARD : Action.BACKWARD;
    if (l && !r) return f < 0 ? Action.FORWARD : Action.BACKWARD;
    return Action.NOTHING;
  }
  hints() { return ["light", "heavy", "block", "special"].map((c) => keyName(this.scheme[c][0])); }
}

export { W, H };
