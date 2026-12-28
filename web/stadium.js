// The place they play in: field, stands, crowd, sideline and scoreboard. The models come from art/stadium.py.
import * as THREE from "three";
import { unpack } from "./figures.js";
import { MID, WIDTH } from "./sim.js";
import { turf } from "./turf.js";
import { kit, outfit, suit } from "./uniform.js";

const DISPLAY = "'Big Shoulders Display', Impact, sans-serif";
export const at = (x, y, h = 0, v = new THREE.Vector3()) => v.set(y - MID, h, 60 - x);

const shapes = {};
export async function loadStadium() {
  const [file, men] = await Promise.all([unpack("stadium"), unpack("bench")]);
  for (const o of [...file.scene.children, ...men.scene.children]) {
    const parts = o.isMesh ? [o] : o.children;
    shapes[o.name] = parts.map((m) => ({ geometry: m.geometry, finish: m.material.name }));
  }
}
export const shape = (name) => shapes[name][0].geometry;

function canvas(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// The stands follow a rounded rectangle. These numbers match art/stadium.py.
const WIDE = 40, LONG = 76, CURVE = 24, ROWS = 15, TREAD = 1.04, RISE = 0.66;
/** Calls `put(x, z, turn)` every `gap` yards along a row, going around from the far right corner. */
function around(out, gap, open, put) {
  const x = WIDE - CURVE, y = LONG - CURVE, r = CURVE + out, q = Math.PI / 2;
  const runs = [[2 * y, (d) => [WIDE + out, d - y, 0]], [r * q, (d) => [x + Math.cos(d / r) * r, y + Math.sin(d / r) * r, d / r]], [2 * x, (d) => [x - d, LONG + out, q]], [r * q, (d) => [-x - Math.sin(d / r) * r, y + Math.cos(d / r) * r, q + d / r]], [2 * y - 8, (d) => [-WIDE - out, y - d, 2 * q]], [8, (d) => [-WIDE - out, 8 - y - d, 2 * q]], [r * q, (d) => [-x - Math.cos(d / r) * r, -y - Math.sin(d / r) * r, 2 * q + d / r]], [2 * x, (d) => [d - x, -LONG - out, 3 * q]], [r * q, (d) => [x + Math.sin(d / r) * r, -y - Math.cos(d / r) * r, 3 * q + d / r]]];
  runs.forEach(([len, where], i) => { if (open && i > 4) return; const n = Math.floor(len / gap); for (let k = 0; k < n; k++) { const d = (k + 0.5) * (len / n); if (len > 20 && d % 18 < 1.5) continue; put(...where(d)); } });
}

/** Points along the front of the stands, `out` yards back, with how far around each one is. */
function rim(out, open) {
  const x = WIDE - CURVE, y = LONG - CURVE, r = CURVE + out, pts = [], arc = (cx, cz, from) => { for (let i = 0; i < 8; i++) { const a = from + (i / 8) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  const line = (ax, az, bx, bz) => { for (let i = 0; i < 12; i++) pts.push([ax + ((bx - ax) * i) / 12, az + ((bz - az) * i) / 12]); };
  line(WIDE + out, -y, WIDE + out, y); arc(x, y, 0); line(x, LONG + out, -x, LONG + out); arc(-x, y, Math.PI / 2); line(-WIDE - out, y, -WIDE - out, -y);
  if (open) pts.push([-WIDE - out, -y]); else { arc(-x, -y, Math.PI); line(-x, -LONG - out, x, -LONG - out); arc(x, -y, Math.PI * 1.5); pts.push(pts[0]); }
  let far = 0; return pts.map((p, i) => { if (i) far += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return [...p, far]; });
}

/** A long sign that follows the stands. Its picture repeats every `wide` yards. */
function sign(out, low, high, open, wide, map, material) {
  const pts = rim(out, open), at = [], uv = [], index = [];
  pts.forEach(([x, z, d], i) => { at.push(x, low, z, x, high, z); uv.push(d / wide, 0, d / wide, 1); if (i) { const o = i * 2; index.push(o - 2, o, o - 1, o, o + 1, o - 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  map.wrapS = THREE.RepeatWrapping; material.map = map; material.side = THREE.DoubleSide; return new THREE.Mesh(g, material);
}

// Shops and drinks that don't exist.
const SPONSORS = [["LANTERN OIL CO.", "#f4c542", "#1b1b1b"], ["Moonrise Diner", "#101f3c", "#ffe9b0"], ["PELL & DODD HARDWARE", "#b3261e", "#ffffff"], ["Big Fern Soda", "#0c6b45", "#f3f7d9"], ["HATCHET COFFEE", "#2b1a12", "#f0d8b0"], ["Cobb River Bank", "#e9edf0", "#12406b"], ["TUMBLEWEED TIRES", "#e2701e", "#141414"]];

const crowdTime = { value: 0 }, crowdJoy = { value: 0 }, crowdFlash = { value: 0 };
/** Cloth takes each fan's color; faces, hair and trousers keep their own. */
function crowdMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = crowdTime; s.uniforms.joy = crowdJoy; s.uniforms.flash = crowdFlash;
    s.vertexShader = "uniform float time, joy, flash;\nvarying float pop;\n" + s.vertexShader
      .replace("#include <color_vertex>", `#include <color_vertex>
        float tint = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b));
        float odd = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
        if (tint > 0.015) vColor.rgb = color.rgb * (0.45 + 0.9 * odd);`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float mine = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);
        // Now and then somebody takes a picture.
        pop = flash * step(0.9975 - 0.004 * joy, fract(sin(floor(time * 9.0) * 3.17 + float(gl_InstanceID) * 0.731) * 9731.7)) * step(0.7, position.y);
        transformed.y += abs(sin(time * (6.5 + mine * 3.0) + mine * 40.0)) * joy * step(0.2, mine) * 0.42;
        transformed.x += sin(time * (0.7 + mine) + mine * 30.0) * 0.03 * position.y;`);
    s.fragmentShader = "varying float pop;\n" + s.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight += vec3(pop * 14.0);\n#include <opaque_fragment>");
  };
  return m;
}

function people(group, name, spots, coats, material) {
  spots.sort(() => Math.random() - 0.5); // so thinning the crowd leaves gaps everywhere, not in one corner
  // Sorted into blocks by direction, so the ones behind the camera cost nothing.
  const blocks = new Map(); for (const p of spots) { const k = Math.floor((Math.atan2(p[2], p[0]) + Math.PI) * 2.54); (blocks.get(k) ?? blocks.set(k, []).get(k)).push(p); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), size = new THREE.Vector3(), col = new THREE.Color();
  for (const list of blocks.values()) {
    const mesh = new THREE.InstancedMesh(shape(name), material, list.length); group.add(mesh);
    list.forEach(([x, y, z, turn, coat], i) => {
      const s = 1.02 + Math.random() * 0.2;
      mesh.setMatrixAt(i, m.compose(pos.set(x, y, z), q.setFromAxisAngle(up, turn), size.set(s, s, s)));
      mesh.setColorAt(i, col.set(coat ?? coats[Math.floor(Math.random() * coats.length)]).multiplyScalar(0.7 + Math.random() * 0.4));
    });
    mesh.computeBoundingSphere();
  }
}

/** The rest of each team, dressed like the men on the field. */
function sideline(group, spots, home, away) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), size = new THREE.Vector3();
  [[-1, kit(home, true)], [1, kit(away, false)]].forEach(([side, k]) => {
    const men = spots.filter((p) => Math.sign(p[0]) === side), names = 4;
    for (let n = 0; n < names; n++) {
      const list = men.filter((_, i) => i % names === n), who = { number: [12, 44, 63, 85][n] + (side > 0 ? 3 : 0), last: ["Bench", "Reserve", "Second", "Relief"][n], first: "A", tone: (n * 2 + (side > 0 ? 1 : 0)) % 6, build: 0.6 };
      const mesh = new THREE.InstancedMesh(shape("bench"), suit(k, who, outfit(who, 3, true)), list.length); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
      list.forEach(([x, y, z, turn], i) => { const s = 1.1 + Math.random() * 0.1; mesh.setMatrixAt(i, m.compose(pos.set(x, y, z), q.setFromAxisAngle(up, turn), size.set(s * (1 + Math.random() * 0.12), s, s * (1 + Math.random() * 0.12)))); });
      mesh.computeBoundingSphere();
    }
  });
}

/** Builds the whole place for two clubs. */
export function stadium(home, away, air) {
  const group = new THREE.Group(), std = (color, roughness = 0.85, more) => new THREE.MeshStandardMaterial({ color, roughness, vertexColors: true, ...more });
  const finish = {
    bowl_concrete: std("#a9aba8", 0.95, { side: THREE.DoubleSide }), bowl_steel: std("#59616a", 0.6), bowl_club: std(home.main, 0.6, { side: THREE.DoubleSide }), bowl_glass: std("#16242e", 0.12), bowl_white: std("#eef1f0", 0.5), bowl_lamp: new THREE.MeshStandardMaterial({ color: "#f4f6f4", roughness: 0.4, emissive: "#eef4ff", emissiveIntensity: air.lamps }),
    post_gold: std("#f5c52a", 0.35), post_pad: std(home.main, 0.6), post_flag: std("#e8542c"), side_steel: std("#8d949a", 0.4), side_white: std("#e9ecec", 0.5), side_club: std(home.main, 0.6),
  };
  const put = (name, x, z, turn, swap = {}, shadow = true) => { const g = new THREE.Group(); for (const p of shapes[name]) { const m = new THREE.Mesh(p.geometry, swap[p.finish] ?? finish[p.finish]); m.castShadow = shadow; m.receiveShadow = true; g.add(m); } g.position.set(x, 0, z); g.rotation.y = turn; group.add(g); return g; };
  const field = turf(home, away, air); group.add(field);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: air.snow ? "#aeb8be" : air.night ? "#1c2a20" : "#47704a", roughness: 1 })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.08; group.add(apron);
  // Signs: painted boards on the wall by the field, and a lit ribbon across the front of the upper deck.
  const boards = canvas(4096, 96, (g, w, h) => { const each = w / 8; g.textAlign = "center"; g.textBaseline = "middle"; for (let i = 0; i < 8; i++) { const [words, back, ink] = i === 7 ? [home.city.toUpperCase() + " " + home.name.toUpperCase(), home.main, home.trim] : SPONSORS[i]; g.fillStyle = back; g.fillRect(i * each, 0, each, h); g.fillStyle = ink; g.font = /[a-z]/.test(words) ? "italic 700 58px Georgia, serif" : `900 62px ${DISPLAY}`; g.fillText(words, (i + 0.5) * each, h * 0.54, each - 50); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(i * each, 0, 3, h); } });
  const wall = sign(-0.06, 0.12, 1.42, false, 92, boards, new THREE.MeshStandardMaterial({ roughness: 0.55 })); wall.receiveShadow = true; group.add(wall);
  const words = canvas(2048, 64, (g, w, h) => { g.fillStyle = home.dark; g.fillRect(0, 0, w, h); g.textBaseline = "middle"; g.font = `900 46px ${DISPLAY}`; let x = 20; for (const [t, c] of [[home.city.toUpperCase(), "#ffffff"], [home.name.toUpperCase(), home.trim], ["MAKE SOME NOISE", "#ffffff"], [home.tag, home.trim], ["VS", "#ffffff"], [away.city.toUpperCase() + " " + away.name.toUpperCase(), away.trim]]) { g.fillStyle = c; g.fillText(t, x, h * 0.54); x += g.measureText(t).width + 50; g.fillRect(x - 34, h / 2 - 5, 10, 10); if (x > w - 260) break; } });
  const ribbon = sign(12.93, 12.35, 13.95, true, 74, words, new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffffff").multiplyScalar(air.night ? 2.2 : 1.15) })); group.add(ribbon);
  put("bowl", 0, 0, 0, {}, false); const near = put("post", 0, 60, 0); const far = put("post", 0, -60, Math.PI, { post_pad: std(away.main, 0.6) });
  const theirs = { side_club: std(away.main, 0.6) };
  put("side", -35, 0, 0); put("side", 35, 0, Math.PI, theirs);
  for (const x of [0, 120]) for (const y of [0, WIDTH]) for (const px of [x, x ? 110 : 10]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), new THREE.MeshStandardMaterial({ color: "#f07b22" })); at(px, y, 0.45, p.position); p.castShadow = true; group.add(p); }

  // Fill the seats, mostly with home colors, and stand the rest of each team on its sideline.
  const seats = [], material = crowdMaterial();
  for (let r = 0; r < ROWS; r++) for (const [out, base, open] of [[0.6, 1.4, false], [13.6, 13.5, true]]) {
    around(out + (r + 0.55) * TREAD, 1.12, open, (x, z, turn) => { if (Math.random() > 0.1) seats.push([x + Math.random() * 0.2, base + r * RISE, z + Math.random() * 0.2, -turn - Math.PI / 2]); });
  }
  people(group, "sitter", seats, [home.main, home.main, home.main, home.trim, home.main, "#e8e4da", "#3a4250", "#b8bcc0", away.main, "#93583c"], material);
  const bench = [];
  for (const [side, coat] of [[-1, home.main], [1, "#e6e8e6"]]) for (let i = 0; i < 26; i++) { const z = (Math.random() - 0.5) * 42; bench.push([side * (30.6 + Math.random() * 2.6), 0, z, -side * Math.PI / 2 + (Math.random() - 0.5) * 1.1, i % 7 ? coat : "#20242a"]); }
  sideline(group, bench, home, away);

  // The scoreboard.
  let shown = ""; const face = document.createElement("canvas"); face.width = 1024; face.height = 304; const g = face.getContext("2d"), tex = new THREE.CanvasTexture(face); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(45, 13.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false })); screen.position.set(0, 24.2, -104.5); group.add(screen);
  const score = (a, b, clock, quarter) => {
    const key = [a, b, clock, quarter].join(); if (key === shown) return; shown = key;
    g.fillStyle = "#0b0f14"; g.fillRect(0, 0, 1024, 304); g.textAlign = "center"; g.textBaseline = "middle";
    for (const [club, x, n] of [[home, 0, a], [away, 704, b]]) { g.fillStyle = club.main; g.fillRect(x + 14, 14, 292, 276); g.fillStyle = club.trim; g.font = `900 70px ${DISPLAY}`; g.fillText(club.tag, x + 160, 62); g.font = `900 180px ${DISPLAY}`; g.fillText(n, x + 160, 196); }
    g.fillStyle = "#ffcf5a"; g.font = `900 128px ${DISPLAY}`; g.fillText(clock, 512, 188, 360); g.fillStyle = "#e9ecee"; g.font = `800 58px ${DISPLAY}`; g.fillText(quarter, 512, 74); tex.needsUpdate = true;
  };
  return { group, near, far, score, thin() { group.traverse((o) => { if (o.isInstancedMesh && o.count > 60) o.count >>= 1; }); }, joy: (time, much) => { crowdTime.value = time; crowdJoy.value = much; crowdFlash.value = air.night ? 1 : 0; words.offset.x = (time * 0.012) % 1; }, dispose() { group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); } };
}
