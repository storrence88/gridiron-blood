// How the players move: models and moves made in Blender (art/), blended here. uniform.js dresses them.
import * as THREE from "three";
import { GLTFLoader } from "./three/loaders/GLTFLoader.js";
import { MODELS, PICTURES } from "./models.js";
import { body, outfit, setFolds, suit } from "./uniform.js";

const FPS = 30, TALL = 1.15; // Models are in meters; the field is in yards, and the men are a touch larger than life.
const flat = (n) => n.replace(".", "");

/** Unpacks one of the Blender files. */
export async function unpack(name) {
  const bytes = Uint8Array.from(atob(MODELS[name]), (c) => c.charCodeAt(0));
  return new GLTFLoader().parseAsync(bytes.buffer, "");
}

const man = { bones: [], clips: {} };
/** A picture that travels inside the page, for use on a model. */
async function picture(name) {
  const bytes = Uint8Array.from(atob(PICTURES[name]), (c) => c.charCodeAt(0));
  const t = new THREE.Texture(await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }), { colorSpaceConversion: "none", premultiplyAlpha: "none" }));
  t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Loads the player once. Every Figure shares his shape and his moves. */
export async function loadPlayer() {
  const file = await unpack("player"), folds = await picture("player_folds"); folds.channel = 1; setFolds(folds);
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
    this.phase = Math.random(); this.clock = Math.random() * 9; this.act = null; this.layers = { tuck: 0, pocket: 0, reach: 0, block: 0, hang: 0, wrapped: 0 }; this.steps = Math.random(); this.drive = 0; this.fresh = true;
  }

  dress(k, who, slot, offense) {
    const key = who.number + "/" + who.last + "/" + offense;
    if (this.key === key && this.k === k) return;
    this.key = key; this.k = k;
    const wear = outfit(who, slot, offense), line = offense ? slot > 5 : slot < 4;
    this.mesh.material = suit(k, who, wear); this.mesh.geometry = body(man.geometry, wear.on);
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
    // In a pile: one man churning, the others hanging on.
    const drag = ease("wrapped", s.wrapped, 16), hang = ease("hang", s.hang, 18);
    if (drag > 0.001 || hang > 0.001) {
      if (fight <= 0.001) this.steps = (this.steps + dt * Math.min(2.2, 0.7 + speed * 0.7)) % 1;
      this.mix(C.wrapped, this.steps * C.wrapped.seconds, drag, all, true); this.mix(C.hang, this.steps * C.hang.seconds, hang, all, true);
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
