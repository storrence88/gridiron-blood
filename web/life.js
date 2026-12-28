// Everyone and everything that moves around the field without playing: the crowd, the sidelines, the chains and the flags.
import * as THREE from "three";
import { shape } from "./stadium.js";
import { kit, outfit, suit } from "./uniform.js";

const DISPLAY = "'Big Shoulders Display', Impact, sans-serif";
/** What moves the crowd. `joy` and `gloom` hold the home fans' and the visitors' moods; `rise` is how many stand; `wave` is where a wave is, in turns. */
const mood = { time: { value: 0 }, joy: { value: new THREE.Vector2() }, rise: { value: new THREE.Vector2() }, flash: { value: 0 }, wave: { value: -9 }, wind: { value: 1 } };
const sway = [0, 1].map(() => ({ time: mood.time, hop: { value: 0 } }));

/** Marks which points of a fan are arms (1) and which are the lap (2), by finding the separate pieces he's made of. */
function limbs(g) {
  if (g.attributes.limb) return g;
  const p = g.attributes.position, n = p.count, up = Array.from({ length: n }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seen = new Map();
  for (let i = 0; i < n; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(); if (seen.has(k)) up[root(i)] = root(seen.get(k)); else seen.set(k, i); }
  for (let i = 0; i < g.index.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => root(g.index.getX(i + k))); up[b] = a; up[root(c)] = root(a); }
  const box = new Map(); for (let i = 0; i < n; i++) { const r = root(i), b = box.get(r) ?? box.set(r, new THREE.Box3()).get(r); b.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i)); }
  const kind = (b) => (b.min.x > 0.12 || b.max.x < -0.12 ? 1 : b.max.y < 0.62 && b.max.z > 0.3 ? 2 : 0);
  g.setAttribute("limb", new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => kind(box.get(root(i)))), 1)); return g;
}

/** Cloth takes each person's color; faces, hair and trousers keep their own. `seated` people can stand up and throw their arms in the air. */
function folk(seated) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, mood);
    s.vertexShader = `uniform float time, flash, wave; uniform vec2 joy, rise; varying float pop; ${seated ? "attribute float limb; attribute vec2 fan;" : ""}\n` + s.vertexShader
      .replace("#include <color_vertex>", `#include <color_vertex>
        float tint = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b)), odd = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
        ${seated ? "if (tint > 0.015) vColor.rgb = color.rgb * (0.45 + 0.9 * odd);" : "if (tint > 0.004 || color.r < 0.3) vColor.rgb = color.rgb * (tint > 0.05 ? 0.5 + odd : 1.0);"}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float mine = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453), yours = fract(mine * 57.31); pop = 0.0;
        ${seated ? `
        // Whose side he's on decides when he's happy. A wave lifts everyone it passes.
        float glad = fan.x < 0.0 ? 0.35 * max(joy.x, joy.y) : fan.x < 0.5 ? joy.x : joy.y, eager = fan.x < 0.0 ? 0.0 : fan.x < 0.5 ? rise.x : rise.y;
        float near = abs(fract(fan.y - wave + 0.5) - 0.5), swell = wave > -2.0 ? smoothstep(0.045, 0.012, near) : 0.0;
        glad *= step(0.12, mine); float stands = clamp(max(max(smoothstep(yours * 0.7, yours * 0.7 + 0.3, glad), smoothstep(yours, yours + 0.12, eager * 1.1)), swell), 0.0, 1.0);
        float arms = clamp(max(glad * step(0.3, yours), swell) + eager * step(0.82, mine) * 0.6, 0.0, 1.0), beat = sin(time * (6.5 + mine * 3.0) + mine * 40.0);
        if (limb > 1.5) { float out1 = max(0.0, position.z); transformed.z = mix(position.z, position.z * 0.12, stands); transformed.y -= out1 * 1.05 * stands; }
        else if (limb > 0.5) {
          // Swing the arm at the shoulder: clapping at first, then straight up and waving.
          float bend = -(arms * (2.35 + 0.35 * beat)), c1 = cos(bend), s1 = sin(bend); vec2 q = position.yz - vec2(0.88, 0.0); transformed.yz = vec2(q.x * c1 - q.y * s1, q.x * s1 + q.y * c1) + vec2(0.88, 0.0); transformed.x += sign(position.x) * arms * 0.09 * (position.y < 0.7 ? 1.0 : 0.0);
        }
        transformed.y += stands * 0.4 + abs(beat) * glad * 0.3;
        pop = flash * step(0.9975 - 0.004 * max(joy.x, joy.y), fract(sin(floor(time * 9.0) * 3.17 + float(gl_InstanceID) * 0.731) * 9731.7)) * step(0.7, position.y);
        transformed.x += sin(time * (0.7 + mine) + mine * 30.0) * 0.03 * position.y;`
        : "transformed.x += sin(time * (0.6 + mine * 0.7) + mine * 30.0) * 0.022 * position.y; transformed.z += sin(time * (0.45 + mine * 0.5) + mine * 11.0) * 0.02 * position.y;"}`);
    s.fragmentShader = "varying float pop;\n" + s.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight += vec3(pop * 14.0);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => (seated ? "fans" : "staff"); return m;
}

const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), size = new THREE.Vector3(), col = new THREE.Color();
const place = (mesh, i, x, y, z, turn, sx, sy = sx) => mesh.setMatrixAt(i, m4.compose(pos.set(x, y, z), q4.setFromAxisAngle(up, turn), size.set(sx, sy, sx)));

/** Fills the seats. Each spot is [x, y, z, turn]. */
export function crowd(group, spots, home, away) {
  const coats = [[home.main, 0], [home.main, 0], [home.main, 0], [home.trim, 0], [home.main, 0], ["#e8e4da", 0], ["#3a4250", -1], ["#b8bcc0", -1], [away.main, 1], ["#93583c", -1]], material = folk(true), sitter = limbs(shape("sitter"));
  spots.sort(() => Math.random() - 0.5); // so thinning the crowd leaves gaps everywhere, not in one corner
  // Sorted into blocks by direction, so the ones behind the camera cost nothing.
  const blocks = new Map(); for (const p of spots) { const k = Math.floor((Math.atan2(p[2], p[0]) + Math.PI) * 2.54); (blocks.get(k) ?? blocks.set(k, []).get(k)).push(p); }
  for (const list of blocks.values()) {
    const g = new THREE.BufferGeometry(); Object.assign(g.attributes, sitter.attributes); g.setIndex(sitter.index); const fan = new Float32Array(list.length * 2); g.setAttribute("fan", new THREE.InstancedBufferAttribute(fan, 2));
    const mesh = new THREE.InstancedMesh(g, material, list.length); group.add(mesh); mesh.fans = true;
    list.forEach(([x, y, z, turn], i) => {
      // The visitors' fans sit together, in the corner behind their own bench.
      const theirs = x > 30 && z < -18, [coat, side] = theirs && Math.random() < 0.8 ? [Math.random() < 0.7 ? away.main : away.trim, 1] : coats[Math.floor(Math.random() * coats.length)];
      place(mesh, i, x, y, z, turn, 1.02 + Math.random() * 0.2); fan[i * 2] = side; fan[i * 2 + 1] = Math.atan2(z, x) / (Math.PI * 2) + 0.5; mesh.setColorAt(i, col.set(coat).multiplyScalar(0.7 + Math.random() * 0.4));
    });
    mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 1;
  }
}

/** The rest of each team, and the people who work there. They all watch the ball. */
export class Sideline {
  constructor(group, home, away) {
    this.rows = []; const near = () => Math.random() - 0.5;
    [[-1, kit(home, true)], [1, kit(away, false)]].forEach(([side, k], team) => {
      for (let n = 0; n < 4; n++) {
        const who = { number: [12, 44, 63, 85][n] + (side > 0 ? 3 : 0), last: ["Bench", "Reserve", "Second", "Relief"][n], first: "A", tone: (n * 2 + (side > 0 ? 1 : 0)) % 6, build: 0.6 };
        const men = Array.from({ length: 8 }, (_, i) => ({ x: side * (29.9 + Math.random() * 3), z: ((i * 4 + n + Math.random() * 0.8) / 32 - 0.5) * 42 + near(), s: 1.1 + Math.random() * 0.1, slack: near() * 0.8, turn: 0 }));
        this.add(group, new THREE.InstancedMesh(shape("bench"), suit(k, who, outfit(who, 3, true), undefined, sway[team]), men.length), men);
      }
    });
    const cloth = folk(false), staff = (name, men) => { const mesh = new THREE.InstancedMesh(shape(name), cloth, men.length); men.forEach((p, i) => mesh.setColorAt(i, col.set(p.coat))); this.add(group, mesh, men); };
    const crew = (side, club, spots) => spots.map((z, i) => ({ x: side * (29.1 + (i % 3) * 0.7), z: z + near(), s: 1.1 + Math.random() * 0.07, slack: near() * 0.4, coat: i % 3 === 2 ? "#e6e8e8" : club, turn: 0 }));
    const dark = (c) => "#" + new THREE.Color(c).lerp(new THREE.Color("#15181c"), 0.2).getHexString();
    staff("coach", [...crew(-1, dark(home.main), [-9, 1, 11]), ...crew(1, dark(away.main), [-10, 0, 9])]);
    staff("watcher", [...crew(-1, dark(home.main), [-16, -4, 6, 17]), ...crew(1, dark(away.main), [-15, -5, 5, 15])]);
    // Photographers kneel behind the end lines and along the ends of the sidelines.
    const spots = [[-14, -63.4], [-6, -63.9], [9, -63.6], [17, -63.2], [-29.4, -44], [29.6, -47], [-12, 63.5], [8, 63.8], [15, 63.3], [-29.5, 46], [29.4, 41]];
    staff("photographer", spots.map(([x, z], i) => ({ x, z, s: 1.12, slack: near() * 0.3, coat: ["#d9c23a", "#3b4550", "#b34a2c", "#56636b"][i % 4], turn: 0 })));
    // The chain crew works the home side. They walk their poles to the new spots between plays.
    this.chain = [0, 1, 2].map((i) => ({ x: -28.1 - (i === 1 ? 0.5 : 0), z: 0, s: 1.1, slack: 0, coat: "#e8762c", turn: Math.PI / 2, fixed: true })); staff("chainman", this.chain);
    this.signs = new THREE.Group(); group.add(this.signs); const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    for (const color of ["#f07b22", "#14181c", "#f07b22"]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20).rotateZ(Math.PI / 2), paint(color)); s.castShadow = true; this.signs.add(s); }
    this.down = document.createElement("canvas"); this.down.width = this.down.height = 64; this.downMap = new THREE.CanvasTexture(this.down); this.downMap.colorSpace = THREE.SRGBColorSpace; const face = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: this.downMap, side: THREE.DoubleSide })); this.face = face; this.signs.add(face);
    this.links = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 1), paint("#c9ced2")); this.signs.add(this.links);
  }

  add(group, mesh, men) { mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.rows.push({ mesh, men }); }

  /** Everybody turns to follow the ball. `marks` is where the chains belong: [line of scrimmage, start, first down, down]. */
  watch(dt, ball, marks) {
    if (marks) {
      const [los, from, to, down] = marks; [from, los, to].forEach((want, i) => { const c = this.chain[i]; if (c.goal === undefined) c.z = want; c.goal = want; const d = c.goal - c.z, step = Math.sign(d) * Math.min(Math.abs(d), dt * 4.6); c.z += step; c.turn = Math.abs(d) > 0.4 ? (d > 0 ? 0 : Math.PI) : Math.PI / 2; });
      if (down !== this.shown) { this.shown = down; const g = this.down.getContext("2d"); g.fillStyle = "#14181c"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#ffcf2e"; g.font = `900 58px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(down || "1", 32, 35); this.downMap.needsUpdate = true; }
    }
    for (const { mesh, men } of this.rows) {
      men.forEach((p, i) => {
        const want = p.fixed ? p.turn : Math.atan2(ball.x - p.x, ball.z - p.z) + p.slack; let d = (want - (p.now ?? want)) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
        p.now = (p.now ?? want) + d * Math.min(1, dt * 2.2); place(mesh, i, p.x, p.fixed && Math.abs(p.goal - p.z) > 0.4 ? Math.abs(Math.sin(p.z * 2.4)) * 0.06 : 0, p.z, p.now, p.s);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    const tip = (c, y) => { const a = c.now ?? 0, x = 0.165, z = 0.385; return this.p1.set(c.x + x * Math.cos(a) + z * Math.sin(a), y, c.z - x * Math.sin(a) + z * Math.cos(a)); }; this.p1 ??= new THREE.Vector3();
    this.chain.forEach((c, i) => this.signs.children[i].position.copy(tip(c, 2.62))); this.face.position.copy(this.signs.children[1].position); this.face.position.x += 0.035; this.face.rotation.y = Math.PI / 2;
    const a = tip(this.chain[0], 0.05).clone(), b = tip(this.chain[2], 0.05); this.links.position.set((a.x + b.x) / 2, 0.05, (a.z + b.z) / 2); this.links.scale.z = Math.max(0.01, Math.hypot(a.x - b.x, a.z - b.z)); this.links.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  }
}

/** Flags on the rim of the stands and small ribbons on the goalposts, all in the same wind. */
export function flags(group, home, away, posts) {
  const cloth = (map, color) => { const m = new THREE.MeshStandardMaterial({ map, color, roughness: 0.8, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => { s.uniforms.time = mood.time; s.uniforms.wind = mood.wind;
      s.vertexShader = "uniform float time, wind; varying float fold;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        float along = uv.x, luck = float(gl_InstanceID) * 1.7, t1 = time * (4.0 + wind * 3.0) - along * 7.0 + luck; float w = sin(t1) + 0.45 * sin(t1 * 1.9 + uv.y * 2.0);
        transformed.z += w * along * 0.2 * (0.5 + wind * 0.5); transformed.y -= along * along * (0.5 - 0.3 * wind); transformed.x *= 0.96; fold = cos(t1) * along;`);
      s.fragmentShader = "varying float fold;\n" + s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= 0.88 + 0.22 * fold;"); };
    m.customProgramCacheKey = () => "flag"; return m; };
  const face = (club) => { const c = document.createElement("canvas"); c.width = 256; c.height = 160; const g = c.getContext("2d"); g.fillStyle = club.main; g.fillRect(0, 0, 256, 160); g.fillStyle = club.trim; g.fillRect(0, 118, 256, 14); g.fillRect(0, 28, 256, 14); g.font = `900 84px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 12; g.strokeStyle = club.dark; g.strokeText(club.tag, 128, 84); g.fillStyle = "#fff"; g.fillText(club.tag, 128, 84); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const sheet = new THREE.PlaneGeometry(3.6, 2.2, 14, 2).translate(1.8, 0, 0), pole = new THREE.CylinderGeometry(0.06, 0.08, 5.4, 6).translate(0, -1.5, 0), spots = [[], []];
  for (const x of [-50, 50]) for (let z = -48; z <= 48; z += 12) spots[x > 0 && z < 0 ? 1 : 0].push([x, 40.6, z]);
  for (let i = 0; i < 12; i++) { const x = -44 + i * 8; if (Math.abs(x) > 24) spots[x > 0 ? 1 : 0].push([x, 15.6, -92.4]); }
  const poles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: "#c9ced2", roughness: 0.4 }), spots.flat().length); group.add(poles); let n = 0;
  [home, away].forEach((club, k) => { const m = new THREE.InstancedMesh(sheet, cloth(face(club), "#ffffff"), spots[k].length); group.add(m); spots[k].forEach(([x, y, z], i) => { place(m, i, x, y, z, -0.35 + Math.random() * 0.25, 1); place(poles, n++, x, y, z, 0, 1); }); m.frustumCulled = false; }); poles.frustumCulled = false;
  // Each goalpost carries its own, so they disappear with it when the camera stands behind it.
  const strip = new THREE.PlaneGeometry(0.95, 0.13, 10, 1).translate(0.475, 0, 0), orange = cloth(null, "#ee5a26");
  for (const post of posts) { const m = new THREE.InstancedMesh(strip, orange, 2); post.add(m); m.frustumCulled = false; [-3.08, 3.08].forEach((x, i) => place(m, i, x, 13.35, 0, -0.3 - post.rotation.y, 1)); }
}

/** Lets the feelings of each side rise and fall. `cheer`, `rise` are [home, visitors], from 0 to 1. */
export function feel(time, cheer, rise, wave, air) {
  mood.time.value = time; mood.joy.value.set(...cheer); mood.rise.value.set(...rise); mood.wave.value = wave; mood.flash.value = air.night ? 1 : 0; mood.wind.value = (air.wet ? 0.9 : air.snow ? 0.8 : 0.45) + 0.25 * Math.sin(time * 0.31) + 0.15 * Math.sin(time * 0.83);
  sway.forEach((s, i) => { s.hop.value = cheer[i]; });
}
