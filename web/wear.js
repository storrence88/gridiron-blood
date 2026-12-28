// What a game does to things: torn grass, muddy uniforms, tracks in the snow, and the bits that fly up.
import * as THREE from "three";

const ACROSS = 60, LONG = 128, SHARP = 14, KEEP = 900;
const round = (v) => Math.round(v * 100) / 100;

/** Marks on the field. Red is torn earth, green is scuffed paint and grass, blue is a track in the snow. */
export class Field {
  constructor(renderer) {
    this.renderer = renderer; this.list = []; this.wait = [];
    this.target = new THREE.WebGLRenderTarget(ACROSS * SHARP, LONG * SHARP, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.target.texture.anisotropy = 8;
    this.camera = new THREE.OrthographicCamera(-ACROSS / 2, ACROSS / 2, LONG / 2, -LONG / 2, -1, 1);
    const g = (this.dabs = new THREE.BufferGeometry()), n = 256; g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("ink", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 ink; varying vec4 what; varying float odd; void main() { what = ink; odd = fract(position.x * 7.31 + position.y * 3.17) * 40.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, 0.0, 1.0); gl_PointSize = position.z * ${SHARP}.0; }`,
      fragmentShader: `varying vec4 what; varying float odd; void main() { vec2 p = gl_PointCoord - 0.5; float a = atan(p.y, p.x), r = length(p) * (2.0 + 0.45 * sin(a * 3.0 + odd) + 0.3 * sin(a * 7.0 + odd * 2.0)); gl_FragColor = vec4(what.rgb * what.a * smoothstep(1.0, 0.25, r), 1.0); }` });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.points); this.clear();
  }

  clear() { this.list = []; this.wait = []; this.flush(true); }

  /** Leaves a mark `size` yards across. `keep` says it should still be there when a saved game is loaded. */
  dab(x, z, size, ink, strength, keep = true) {
    if (Math.abs(x) > ACROSS / 2 || Math.abs(z) > LONG / 2) return;
    const d = [round(x), round(z), round(size), ink, round(strength)]; this.wait.push(d);
    if (keep) { this.list.push(d); if (this.list.length > KEEP) this.list.shift(); }
  }

  save() { return this.list.flat(); }
  restore(flat) { this.clear(); for (let i = 0; i + 4 < flat.length; i += 5) this.dab(...flat.slice(i, i + 5)); }

  /** Paints the waiting marks onto the picture of the field. */
  flush(wipe) {
    if (!wipe && !this.wait.length) return;
    const r = this.renderer, was = r.getRenderTarget(), auto = r.autoClear, color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(); r.setRenderTarget(this.target); r.autoClear = false;
    if (wipe) { r.setClearColor(0, 1); r.clear(); }
    while (this.wait.length) {
      const some = this.wait.splice(0, 256), p = this.dabs.attributes.position, k = this.dabs.attributes.ink;
      some.forEach(([x, z, size, ink, strength], i) => { p.setXYZ(i, x, -z, size); k.setXYZW(i, ink === 0 ? 1 : 0, ink === 2 ? 0 : ink === 1 ? 1 : 0.6, ink === 2 ? 1 : 0, strength); });
      p.needsUpdate = k.needsUpdate = true; this.dabs.setDrawRange(0, some.length); r.render(this.scene, this.camera);
    }
    r.setRenderTarget(was); r.autoClear = auto; r.setClearColor(color, alpha);
  }
}

const KINDS = {
  turf: { colors: ["#2c4a1c", "#1f3514", "#3d5524", "#3a2a17"], size: [0.05, 0.13], fall: 11, life: 0.9, solid: 1 },
  mud: { colors: ["#2d2013", "#3a2a18", "#20170d", "#2f4020"], size: [0.05, 0.14], fall: 11, life: 0.9, solid: 1 },
  drop: { colors: ["#9fb4c8", "#c3d2e0"], size: [0.03, 0.06], fall: 10, life: 0.5, solid: 0.55 },
  powder: { colors: ["#eef3f8", "#dbe5ee"], size: [0.14, 0.36], fall: 3.2, life: 0.8, solid: 0.26, soft: true },
  breath: { colors: ["#ffffff"], size: [0.2, 0.34], fall: -0.35, life: 1.1, solid: 0.1, soft: true },
};

/** Bits of turf, drops, snow and breath in the air. */
export class Debris {
  constructor(scene, most = 700) {
    this.most = most; this.next = 0; this.share = 1; this.bits = Array.from({ length: most }, () => ({ life: 0 })); this.alive = 0;
    const g = (this.shape = new THREE.BufferGeometry()); for (const [name, n] of [["position", 3], ["tint", 4], ["size", 2]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(most * n), n).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { dots: { value: 900 }, bright: { value: 1 } };
    const m = new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: "attribute vec4 tint; attribute vec2 size; uniform float dots; varying vec4 c; varying float soft; void main() { c = tint; soft = size.y; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = clamp(size.x * dots * 1.12 / -p.z, 1.0, 90.0); }",
      fragmentShader: "uniform float bright; varying vec4 c; varying float soft; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0, edge = mix(step(r + 0.35 * sin(atan(p.y, p.x) * 3.0 + c.r * 90.0), 0.8), smoothstep(1.0, 0.0, r), soft); if (edge * c.a < 0.01) discard; gl_FragColor = vec4(c.rgb * bright * (1.15 - 0.5 * gl_PointCoord.y), c.a * edge); }" });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 4; scene.add(this.points);
  }

  /** Throws up `n` bits at a spot, carried along by a speed across the ground. */
  burst(kind, x, y, z, n, vx = 0, vz = 0, up = 2.4, spread = 1.3) {
    const k = KINDS[kind];
    for (let i = 0; i < n * this.share; i++) {
      const b = this.bits[this.next = (this.next + 1) % this.most], r = Math.random;
      Object.assign(b, { k, x: x + (r() - 0.5) * 0.25, y, z: z + (r() - 0.5) * 0.25, vx: vx * (0.3 + r() * 0.5) + (r() - 0.5) * 2 * spread, vy: up * (0.35 + r() * 0.8), vz: vz * (0.3 + r() * 0.5) + (r() - 0.5) * 2 * spread, life: k.life * (0.7 + r() * 0.6), size: k.size[0] + r() * (k.size[1] - k.size[0]) });
      b.whole = b.life; b.color = (k.made ??= k.colors.map((c) => new THREE.Color(c)))[Math.floor(r() * k.colors.length)];
    }
  }

  move(dt, dots) {
    const { position: p, tint: c, size: s } = this.shape.attributes; let n = 0; this.uniforms.dots.value = dots;
    for (const b of this.bits) {
      if (b.life <= 0) continue; b.life -= dt; b.vy -= b.k.fall * dt; const drag = b.k.soft ? Math.exp(-dt * 2.6) : 1; b.vx *= drag; b.vz *= drag; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.03) { b.y = 0.03; b.vx = b.vz = b.vy = 0; } if (b.life <= 0) continue;
      const old = b.life / b.whole; p.setXYZ(n, b.x, b.y, b.z); c.setXYZW(n, b.color.r, b.color.g, b.color.b, b.k.solid * Math.min(1, old * 2.5)); s.setXY(n, b.size * (b.k.soft ? 2 - old : 1), b.k.soft ? 1 : 0); n++;
    }
    this.points.visible = n > 0; this.shape.setDrawRange(0, n); if (n || this.alive) p.needsUpdate = c.needsUpdate = s.needsUpdate = true; this.alive = n;
  }
}

/** Keeps count of how dirty each man is: chest, back, legs and arms, from 0 to 1. */
export class Laundry {
  constructor() { this.men = new Map(); }
  of(key) { let m = this.men.get(key); if (!m) this.men.set(key, (m = new THREE.Vector4())); return m; }
  /** Rubs some in. The dirtier he is, the less shows. */
  rub(key, chest, back, legs, arms) { const m = this.of(key), add = (v, a) => v + (0.95 - v) * a; m.set(add(m.x, chest), add(m.y, back), add(m.z, legs), add(m.w, arms)); }
  clear() { for (const m of this.men.values()) m.set(0, 0, 0, 0); }
  save() { return Object.fromEntries([...this.men].filter(([, m]) => m.lengthSq() > 0.0001).map(([k, m]) => [k, m.toArray().map(round)])); }
  restore(saved) { this.clear(); for (const [k, v] of Object.entries(saved)) this.of(k).fromArray(v); }
}
