// The players and the ball: models and moves made in Blender (art/), dressed and blended here.
import * as THREE from "three";
import { GLTFLoader } from "./three/loaders/GLTFLoader.js";
import { MODELS } from "./models.js";

const SKIN = ["#f0c8a4", "#d9a074", "#b97a4e", "#8f5a36", "#6b4027", "#4d2d1c"];
const FPS = 30, TALL = 1.15; // Models are in meters; the field is in yards, and the men are a touch larger than life.
const flat = (n) => n.replace(".", "");

/** Unpacks one of the Blender files. */
export async function unpack(name) {
  const bytes = Uint8Array.from(atob(MODELS[name]), (c) => c.charCodeAt(0));
  return new GLTFLoader().parseAsync(bytes.buffer, "");
}

const man = { bones: [], clips: {} };
/** Loads the player once. Every Figure shares his shape and his moves. */
export async function loadPlayer() {
  const file = await unpack("player");
  let mesh; file.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  man.mesh = mesh; man.root = file.scene; man.geometry = mesh.geometry;
  man.bones = mesh.skeleton.bones.map((b) => b.name);
  man.index = Object.fromEntries(man.bones.map((n, i) => [n, i]));
  const n = man.bones.length;
  // Every move becomes one flat table: a turn for each bone and a place for the hips, thirty times a second.
  for (const clip of file.animations) {
    const frames = Math.round(clip.duration * FPS), turns = new Float32Array((frames + 1) * n * 4), hips = new Float32Array((frames + 1) * 3);
    for (let f = 0; f <= frames; f++) mesh.skeleton.bones.forEach((b, i) => { b.quaternion.toArray(turns, (f * n + i) * 4); if (b.name === "hips") b.position.toArray(hips, f * 3); });
    for (const track of clip.tracks) {
      const [bone, what] = track.name.split("."), i = man.index[bone], read = track.createInterpolant();
      if (i === undefined || what === "scale" || (what === "position" && bone !== "hips")) continue;
      for (let f = 0; f <= frames; f++) { const v = read.evaluate(Math.min(f / FPS, clip.duration)); what === "position" ? hips.set(v.subarray(0, 3), f * 3) : turns.set(v.subarray(0, 4), (f * n + i) * 4); }
    }
    man.clips[clip.name] = { frames, turns, hips, seconds: clip.duration };
  }
  const has = (...names) => { const m = new Float32Array(n); for (const x of names) m[man.index[flat(x)]] = 1; return m; };
  man.masks = {
    all: new Float32Array(n).fill(1), carry: has("arm.R", "fore.R", "hand.R"),
    upper: has("spine", "chest", "neck", "head", "arm.L", "fore.L", "hand.L", "arm.R", "fore.R", "hand.R"),
  };
}

// The sheet each player wears, laid out the way art/player.py maps it.
const FRONT = [0, 0, 160, 160], BACK = [160, 0, 160, 160], SLEEVE = [320, 0, 96, 80], HELMET = [320, 84, 192, 76], PANTS = [0, 164, 128, 92], SOCK = [136, 206, 96, 50];
const CELLS = ["skin", "shoe", "sole", "glove", "mask", "strap", "eye", "belt", "band", "dark", "sleeve", "lip"];
const DISPLAY = "'Big Shoulders Display', Impact, sans-serif";

function sheet(k, who) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d"); g.scale(2, 2);
  const fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const text = (t, size, x, y, wide, edge) => {
    g.font = `900 ${size}px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.lineJoin = "round";
    if (edge) { g.lineWidth = size * 0.13; g.strokeStyle = k.edge; g.strokeText(t, x, y, wide); }
    g.fillStyle = k.ink; g.fillText(t, x, y, wide);
  };
  for (const [x, y, w, h] of [FRONT, BACK]) { fill(k.jersey, x, y, w, h); fill(k.side, x, y + 48, 11, h - 48); fill(k.side, x + w - 11, y + 48, 11, h - 48); }
  text(who.number, 78, 80, 94, 104, true);
  text(who.last.toUpperCase(), 17, 240, 33, 92, false); text(who.number, 84, 240, 107, 112, true);
  { const [x, y, w, h] = SLEEVE; fill(k.jersey, x, y, w, h); fill(k.ink, x, y + 44, w, 8); fill(k.side, x, y + 55, w, 8); fill(k.ink, x, y + 66, w, 14); }
  { const [x, y, w, h] = HELMET; fill(k.helmet, x, y, w, h); fill(k.stripe, x + w / 2 - 7, y, 14, h); fill(k.helmet, x + w / 2 - 3, y, 6, h);
    // The club's letter on each side, turned to stand upright on the shell.
    for (const s of [-1, 1]) { g.save(); g.transform(0, s, s, 0, x + w * (0.5 + s * 0.29), y + h * 0.52); g.font = `900 33px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 6; g.lineJoin = "round"; g.strokeStyle = k.dark; g.strokeText(k.letter, 0, 2); g.fillStyle = k.stripe; g.fillText(k.letter, 0, 2); g.restore(); } }
  { const [x, y, w, h] = PANTS; fill(k.pants, x, y, w, h); fill(k.seam, x + w / 2 - 7, y, 14, h); fill(k.pants, x + w / 2 - 2, y, 4, h); }
  { const [x, y, w, h] = SOCK; fill(k.sock, x, y, w, h); fill(k.seam, x, y + 9, w, 4); fill(k.seam, x, y + 16, w, 4); fill("#f4f4f0", x, y + 38, w, 12); }
  const skin = SKIN[who.tone], cell = { skin, shoe: k.shoe, sole: "#d8dadb", glove: who.build > 0.45 ? k.glove : skin, mask: k.mask, strap: "#eceeec", eye: "#191512", belt: k.belt, band: k.ink, dark: "#1b1e22", sleeve: k.jersey, lip: "#7c4238" };
  CELLS.forEach((name, i) => fill(cell[name], 134 + i * 28, 162, 28, 36));
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

let shine;
function roughness() {
  if (shine) return shine;
  const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d");
  const fill = (r, x, y, w, h) => { const v = Math.round(r * 255); g.fillStyle = `rgb(0,${v},0)`; g.fillRect(x, y, w, h); };
  fill(0.82, 0, 0, 512, 256); fill(0.22, ...HELMET);
  const rough = { skin: 0.6, shoe: 0.4, mask: 0.35, eye: 0.2, belt: 0.5, glove: 0.6 };
  CELLS.forEach((name, i) => fill(rough[name] ?? 0.8, 134 + i * 28, 162, 28, 36));
  shine = new THREE.CanvasTexture(c); shine.flipY = false; return shine;
}

/** One set of cloth for a club: the home side wears its color, visitors wear white. */
export function kit(club, home) {
  return {
    jersey: home ? club.main : "#eef0ee", pants: home ? club.trim : club.main, seam: home ? club.main : club.trim, helmet: club.main, stripe: club.trim,
    mask: "#c9ced2", shoe: home ? "#17191c" : "#e9ebea", sock: home ? club.main : club.dark, belt: "#1b1e22", glove: home ? club.trim : club.main, side: home ? club.dark : club.main,
    ink: home ? club.trim : club.main, edge: home ? club.dark : "#c9cdcf", dark: club.dark, letter: club.city[0], wear: new Map(),
  };
}

export function strip(k) { for (const m of k.wear.values()) { m.map.dispose(); m.dispose(); } k.wear.clear(); }

const quat = (a, i, b, j, t) => { // Moves the turn at a[i] toward b[j] by t, the short way around.
  const s = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3] < 0 ? -t : t, r = 1 - t;
  const x = a[i] * r + b[j] * s, y = a[i + 1] * r + b[j + 1] * s, z = a[i + 2] * r + b[j + 2] * s, w = a[i + 3] * r + b[j + 3] * s, n = 1 / (Math.hypot(x, y, z, w) || 1);
  a[i] = x * n; a[i + 1] = y * n; a[i + 2] = z * n; a[i + 3] = w * n;
};

// How fast the ground passes under each gait, in yards a second.
// Yards a second at which each gait's feet stay put on the grass. art/moves.py prints them.
const GAITS = { walk: 1.41, jog: 2.67, run: 4.52, sprint: 8.04, backpedal: 2.9, shuffleL: 2.2, shuffleR: 2.2, passset: 1.0 };
const FORWARD = ["walk", "jog", "run", "sprint"];
const turned = new THREE.Quaternion(), aim = new THREE.Quaternion(), rest = new THREE.Quaternion();

export class Figure {
  constructor() {
    this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.tilt.rotation.y = Math.PI; this.root.add(this.tilt);
    const bones = man.bones.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }), from = man.mesh.skeleton.bones;
    from.forEach((b, i) => { bones[i].position.copy(b.position); bones[i].quaternion.copy(b.quaternion); const p = from.indexOf(b.parent); (p < 0 ? this.tilt : bones[p]).add(bones[i]); });
    this.bones = bones;
    this.mesh = new THREE.SkinnedMesh(man.geometry); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.morphTargetInfluences = [0];
    this.tilt.add(this.mesh); this.mesh.bind(new THREE.Skeleton(bones, man.mesh.skeleton.boneInverses), man.mesh.bindMatrix);
    const n = bones.length; this.hips = new Float32Array(3); this.want = new Float32Array(n * 4); this.wantHips = new Float32Array(3);
    this.slip = Array.from({ length: n }, () => new THREE.Quaternion()); this.slipHips = new Float32Array(3); this.slipping = 0; this.push = new THREE.Vector2(); this.root.rotation.order = "YXZ";
    this.phase = Math.random(); this.clock = Math.random() * 9; this.act = null; this.layers = { tuck: 0, pocket: 0, reach: 0, block: 0 }; this.steps = Math.random(); this.drive = 0; this.fresh = true;
  }

  dress(k, who, slot, offense) {
    const key = who.number + "/" + who.last + "/" + offense;
    if (this.key === key && this.k === k) return;
    this.key = key; this.k = k;
    let m = k.wear.get(key);
    if (!m) k.wear.set(key, (m = new THREE.MeshStandardMaterial({ map: sheet(k, who), roughnessMap: roughness(), roughness: 1, vertexColors: true })));
    this.mesh.material = m;
    const line = offense ? slot > 5 : slot < 4;
    this.mesh.morphTargetInfluences[0] = line ? 0.75 + who.build * 0.45 : who.build * 0.3 - 0.05;
    this.tilt.scale.setScalar(TALL * (line ? 1.02 + who.build * 0.03 : 0.96 + who.build * 0.06));
  }

  /** Starts a move that plays once. `hold` keeps its last pose until something else starts. */
  play(name, { hold = false, mask = "all", rate = 1 } = {}) { this.act = { clip: man.clips[name], name, t: 0, hold, mask: man.masks[mask], rate }; }
  stop() { this.act = null; }

  mix(clip, at, weight, mask, loop) {
    if (weight <= 0.001) return;
    const n = this.bones.length; let f = at * FPS;
    f = loop ? ((f % clip.frames) + clip.frames) % clip.frames : Math.min(f, clip.frames);
    const a = Math.min(clip.frames, Math.floor(f)), b = Math.min(clip.frames, a + 1), u = f - a, tmp = this.tmp ??= new Float32Array(4);
    for (let i = 0; i < n; i++) {
      const w = weight * mask[i]; if (w <= 0.001) continue;
      const p = (a * n + i) * 4; for (let k = 0; k < 4; k++) tmp[k] = clip.turns[p + k];
      quat(tmp, 0, clip.turns, (b * n + i) * 4, u); quat(this.want, i * 4, tmp, 0, w);
    }
    if (mask[0]) for (let k = 0; k < 3; k++) { const h = clip.hips[a * 3 + k] * (1 - u) + clip.hips[b * 3 + k] * u; this.wantHips[k] += (h - this.wantHips[k]) * weight; }
  }

  /** `s` says what he is doing: forward and side speed, how he stands when still, and the poses laid on top. */
  update(dt, s) {
    const C = man.clips, all = man.masks.all, speed = Math.hypot(s.ahead, s.aside);
    this.clock += dt;
    // Pick the two gaits on either side of his speed, and step in time with the ground.
    let a = "walk", b = "walk", u = 0, way = "forward";
    if (s.guard && speed < 4.5) a = b = way = "passset";
    else if (s.ahead < -0.4 && -s.ahead > Math.abs(s.aside) * 0.8) a = b = way = "backpedal";
    else if (Math.abs(s.aside) > Math.abs(s.ahead) * 1.3 && speed < 5.5) a = b = way = s.aside > 0 ? "shuffleL" : "shuffleR";
    else for (let i = 1; i < FORWARD.length && speed > GAITS[FORWARD[i - 1]]; i++) { a = FORWARD[i - 1]; b = FORWARD[i]; u = Math.min(1, (speed - GAITS[a]) / (GAITS[b] - GAITS[a])); }
    const A = C[a], B = C[b], reach = GAITS[a] * A.seconds * (1 - u) + GAITS[b] * B.seconds * u;
    this.phase = (this.phase + dt * Math.min(3, Math.max(0.5, speed / reach))) % 1;
    if (way === "passset" && s.ahead > 0) this.phase = (this.phase + 1 - 2 * dt * Math.min(3, speed / reach)) % 1;
    const still = C[s.stand ?? "idle"];
    this.mix(still, this.clock, 1, all, true);
    const go = Math.min(1, Math.max(0, (speed - 0.25) / 0.7));
    if (go) { const keep = 1 - go; if (keep < 1) { this.mix(A, this.phase * A.seconds, go, all, true); this.mix(B, this.phase * B.seconds, u * go, all, true); } }
    const L = this.layers, ease = (k, on, rate) => (L[k] += ((on ? 1 : 0) - L[k]) * Math.min(1, dt * rate));
    // Locked up: braced and pushing, low and driving if he's winning, sitting back on his heels if he isn't.
    const fight = ease("block", s.block, 14); this.drive += ((s.drive ?? 0) - this.drive) * Math.min(1, dt * 7);
    if (fight > 0.001) {
      this.steps = (this.steps + 1 + dt * Math.min(2.6, 1.5 + speed * 0.6) * (s.ahead < -0.15 ? -1 : 1)) % 1;
      const at = (name) => this.steps * C[name].seconds, win = Math.min(1, Math.max(0, this.drive / 1.5)), lose = Math.min(1, Math.max(0, -this.drive / 1.3));
      this.mix(C.block, at("block"), fight, all, true); this.mix(C.drive, at("drive"), fight * win, all, true); this.mix(C.anchor, at("anchor"), fight * lose, all, true);
    }
    this.mix(C.pocket, this.clock, ease("pocket", s.pocket, 10), man.masks.upper, true);
    this.mix(C.tuck, 0, ease("tuck", s.tuck, 12), man.masks.carry, true);
    this.mix(C.reach, 0, ease("reach", s.reach, 14), man.masks.upper, true);
    if (this.act) {
      const m = this.act; m.t += dt * m.rate; const left = m.clip.seconds - m.t;
      if (left <= 0 && !m.hold) this.act = null;
      else { this.mix(m.clip, m.t, m.hold ? 1 : Math.min(1, left / 0.18), m.mask, false); }
    }
    // When he changes what he's doing, start from where he was and let the difference fade.
    // Within one move nothing is held back, so every stride keeps its full reach.
    const doing = (this.act ? this.act.name : way) + (s.stand ?? "idle");
    if (this.fresh) { this.slipping = 0; this.fresh = false; }
    else if (doing !== this.doing) {
      for (let i = 0; i < this.bones.length; i++) this.slip[i].copy(this.bones[i].quaternion).multiply(aim.fromArray(this.want, i * 4).conjugate());
      for (let i = 0; i < 3; i++) this.slipHips[i] = this.hips[i] - this.wantHips[i];
      this.slipping = 1;
    }
    this.doing = doing; this.slipping = this.slipping < 0.004 ? 0 : this.slipping * Math.exp(-dt * 13);
    for (let i = 0; i < this.bones.length; i++) {
      aim.fromArray(this.want, i * 4); if (this.slipping) aim.premultiply(turned.copy(rest).slerp(this.slip[i], this.slipping));
      this.bones[i].quaternion.copy(aim);
    }
    for (let i = 0; i < 3; i++) this.hips[i] = this.wantHips[i] + this.slipHips[i] * this.slipping;
    this.bones[man.index.hips].position.fromArray(this.hips);
    // He leans into a cut, forward to speed up and back to stop.
    const part = Math.min(1, dt * 9); this.push.x += ((s.gain ?? 0) - this.push.x) * part; this.push.y += ((s.cut ?? 0) - this.push.y) * part;
    this.root.rotation.x = -this.push.x; this.root.rotation.z = this.push.y;
  }

  /** Where the ball sits in his grip. */
  grip(both, into) {
    this.root.updateWorldMatrix(true, true); const at = (n, y) => this.bones[man.index[n]].localToWorld(new THREE.Vector3(0, y, 0));
    if (both) return into.copy(at("handR", 0.08)).lerp(at("handL", 0.08), 0.5);
    return into.copy(at("handR", 0.02)).lerp(at("foreR", 0.12), 0.35);
  }
}
