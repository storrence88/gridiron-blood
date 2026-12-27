// The place they play in: field, stands, crowd, sideline and scoreboard. The models come from art/stadium.py.
import * as THREE from "three";
import { unpack } from "./figures.js";
import { MID, WIDTH } from "./sim.js";

const DISPLAY = "'Big Shoulders Display', Impact, sans-serif";
export const at = (x, y, h = 0, v = new THREE.Vector3()) => v.set(y - MID, h, 60 - x);

const shapes = {};
export async function loadStadium() {
  const file = await unpack("stadium");
  for (const o of file.scene.children) {
    const parts = o.isMesh ? [o] : o.children;
    shapes[o.name] = parts.map((m) => ({ geometry: m.geometry, finish: m.material.name }));
  }
}
export const shape = (name) => shapes[name][0].geometry;

function canvas(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function fieldTexture(home, away) {
  const k = 24, W = 60 * k, H = 128 * k; // 60 yards across, 128 long, so the borders fit
  return canvas(W, H, (g) => {
    const X = (y) => (y + (60 - WIDTH) / 2) * k, Y = (x) => (124 - x) * k;
    g.fillStyle = "#2c5f33"; g.fillRect(0, 0, W, H);
    for (let x = 10; x < 110; x += 5) { g.fillStyle = (x / 5) % 2 ? "#35703b" : "#417f45"; g.fillRect(X(0), Y(x + 5), WIDTH * k, 5 * k); }
    const end = (from, club) => {
      g.fillStyle = club.main; g.fillRect(X(0), Y(from + 10), WIDTH * k, 10 * k);
      g.font = `900 ${6.6 * k}px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 0.5 * k; g.strokeStyle = club.dark; g.fillStyle = club.trim;
      // Each end reads the right way up for a team driving toward it.
      g.save(); g.translate(X(MID), Y(from + 5)); if (!from) g.rotate(Math.PI);
      g.strokeText(club.name.toUpperCase(), 0, 0.4 * k, 48 * k); g.fillText(club.name.toUpperCase(), 0, 0.4 * k, 48 * k); g.restore();
    };
    end(0, home); end(110, away);
    g.save(); g.translate(X(MID), Y(60)); g.fillStyle = home.main; g.beginPath(); g.arc(0, 0, 5.4 * k, 0, 7); g.fill();
    g.lineWidth = 0.5 * k; g.strokeStyle = home.trim; g.stroke(); g.fillStyle = home.trim; g.font = `900 ${5 * k}px ${DISPLAY}`; g.fillText(home.tag, 0, 0.3 * k); g.restore();
    // Blades of grass, then worn patches between the hashes, where the big men stand.
    for (let i = 0; i < 90000; i++) { g.fillStyle = i % 2 ? "rgba(255,255,230,.05)" : "rgba(0,18,0,.075)"; g.fillRect(Math.random() * W, Math.random() * H, 1.6, 4 + Math.random() * 6); }
    for (let i = 0; i < 260; i++) {
      const x = X(MID + (Math.random() + Math.random() - 1) * 11), y = Y(12 + Math.random() * 96), r = (0.6 + Math.random() * 1.8) * k, s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, "rgba(120,105,62,.13)"); s.addColorStop(1, "rgba(120,105,62,0)"); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.fillStyle = "#f3f5ef";
    g.fillRect(X(-2), Y(122), (WIDTH + 4) * k, 2 * k); g.fillRect(X(-2), Y(0), (WIDTH + 4) * k, 2 * k);
    g.fillRect(X(-2), Y(122), 2 * k, 124 * k); g.fillRect(X(WIDTH), Y(122), 2 * k, 124 * k);
    for (let x = 10; x <= 110; x += 5) { const w = x % 100 === 10 ? 0.24 * k : 0.12 * k; g.fillRect(X(0), Y(x) - w / 2, WIDTH * k, w); }
    for (let x = 11; x < 110; x++) for (const y of [0.4, 23.2, 29.45, WIDTH - 1.1]) g.fillRect(X(y), Y(x) - 0.055 * k, 0.7 * k, 0.11 * k);
    g.font = `800 ${3.6 * k}px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle";
    for (let x = 20; x <= 100; x += 10) {
      const n = String(x <= 60 ? x - 10 : 110 - x);
      for (const [y, turn] of [[9, Math.PI / 2], [WIDTH - 9, -Math.PI / 2]]) { g.save(); g.translate(X(y), Y(x)); g.rotate(turn); g.fillText(n[0], -1.5 * k, 0); g.fillText(n[1], 1.5 * k, 0); g.restore(); }
    }
  });
}

// The stands follow a rounded rectangle. These numbers match art/stadium.py.
const WIDE = 40, LONG = 76, CURVE = 24, ROWS = 15, TREAD = 1.04, RISE = 0.66;
/** Calls `put(x, z, turn)` every `gap` yards along a row, going around from the far right corner. */
function around(out, gap, open, put) {
  const x = WIDE - CURVE, y = LONG - CURVE, r = CURVE + out, q = Math.PI / 2;
  const runs = [[2 * y, (d) => [WIDE + out, d - y, 0]], [r * q, (d) => [x + Math.cos(d / r) * r, y + Math.sin(d / r) * r, d / r]], [2 * x, (d) => [x - d, LONG + out, q]], [r * q, (d) => [-x - Math.sin(d / r) * r, y + Math.cos(d / r) * r, q + d / r]], [2 * y - 8, (d) => [-WIDE - out, y - d, 2 * q]], [8, (d) => [-WIDE - out, 8 - y - d, 2 * q]], [r * q, (d) => [-x - Math.cos(d / r) * r, -y - Math.sin(d / r) * r, 2 * q + d / r]], [2 * x, (d) => [d - x, -LONG - out, 3 * q]], [r * q, (d) => [x + Math.sin(d / r) * r, -y - Math.cos(d / r) * r, 3 * q + d / r]]];
  runs.forEach(([len, where], i) => { if (open && i > 4) return; const n = Math.floor(len / gap); for (let k = 0; k < n; k++) { const d = (k + 0.5) * (len / n); if (len > 20 && d % 18 < 1.5) continue; put(...where(d)); } });
}

const crowdTime = { value: 0 }, crowdJoy = { value: 0 };
/** Cloth takes each fan's color; faces, hair and trousers keep their own. */
function crowdMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = crowdTime; s.uniforms.joy = crowdJoy;
    s.vertexShader = "uniform float time, joy;\n" + s.vertexShader
      .replace("#include <color_vertex>", `#include <color_vertex>
        float tint = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b));
        float odd = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
        if (tint > 0.015) vColor.rgb = color.rgb * (0.45 + 0.9 * odd);`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float mine = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);
        transformed.y += abs(sin(time * (6.5 + mine * 3.0) + mine * 40.0)) * joy * step(0.2, mine) * 0.42;
        transformed.x += sin(time * (0.7 + mine) + mine * 30.0) * 0.03 * position.y;`);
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

/** Builds the whole place for two clubs. */
export function stadium(home, away) {
  const group = new THREE.Group(), std = (color, roughness = 0.85, more) => new THREE.MeshStandardMaterial({ color, roughness, vertexColors: true, ...more });
  const finish = {
    bowl_concrete: std("#a9aba8", 0.95, { side: THREE.DoubleSide }), bowl_steel: std("#59616a", 0.6), bowl_club: std(home.main, 0.6, { side: THREE.DoubleSide }), bowl_glass: std("#16242e", 0.12), bowl_white: std("#eef1f0", 0.5),
    post_gold: std("#f5c52a", 0.35), post_pad: std(home.main, 0.6), post_flag: std("#e8542c"), side_steel: std("#8d949a", 0.4), side_white: std("#e9ecec", 0.5), side_club: std(home.main, 0.6),
  };
  const put = (name, x, z, turn, swap = {}, shadow = true) => { const g = new THREE.Group(); for (const p of shapes[name]) { const m = new THREE.Mesh(p.geometry, swap[p.finish] ?? finish[p.finish]); m.castShadow = shadow; m.receiveShadow = true; g.add(m); } g.position.set(x, 0, z); g.rotation.y = turn; group.add(g); return g; };
  const field = new THREE.Mesh(new THREE.PlaneGeometry(60, 128), new THREE.MeshStandardMaterial({ map: fieldTexture(home, away), roughness: 0.95 })); field.rotation.x = -Math.PI / 2; field.receiveShadow = true; group.add(field);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: "#47704a", roughness: 1 })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.06; apron.receiveShadow = true; group.add(apron);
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
  people(group, "stander", bench, [], material);

  // The scoreboard.
  let shown = ""; const face = document.createElement("canvas"); face.width = 1024; face.height = 304; const g = face.getContext("2d"), tex = new THREE.CanvasTexture(face); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(45, 13.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false })); screen.position.set(0, 24.2, -104.5); group.add(screen);
  const score = (a, b, clock, quarter) => {
    const key = [a, b, clock, quarter].join(); if (key === shown) return; shown = key;
    g.fillStyle = "#0b0f14"; g.fillRect(0, 0, 1024, 304); g.textAlign = "center"; g.textBaseline = "middle";
    for (const [club, x, n] of [[home, 0, a], [away, 704, b]]) { g.fillStyle = club.main; g.fillRect(x + 14, 14, 292, 276); g.fillStyle = club.trim; g.font = `900 70px ${DISPLAY}`; g.fillText(club.tag, x + 160, 62); g.font = `900 180px ${DISPLAY}`; g.fillText(n, x + 160, 196); }
    g.fillStyle = "#ffcf5a"; g.font = `900 128px ${DISPLAY}`; g.fillText(clock, 512, 188, 360); g.fillStyle = "#e9ecee"; g.font = `800 58px ${DISPLAY}`; g.fillText(quarter, 512, 74); tex.needsUpdate = true;
  };
  return { group, near, far, score, thin() { group.traverse((o) => { if (o.isInstancedMesh && o.count > 60) o.count >>= 1; }); }, joy: (time, much) => { crowdTime.value = time; crowdJoy.value = much; }, dispose() { group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); } };
}

/** Late afternoon: a sky that brightens toward the sun, thin clouds, and hills past the open end. */
export function sky() {
  const paint = (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); [[0, "#3f7fb8"], [0.3, "#79aed2"], [0.455, "#cfe0e4"], [0.5, "#f3e2c4"], [0.502, "#6d7f6a"], [1, "#4b5b48"]].forEach(([p, c]) => s.addColorStop(p, c)); g.fillStyle = s; g.fillRect(0, 0, w, h);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) { const x = rnd() * w, y = h * (0.24 + rnd() * 0.2), n = 14 + rnd() * 20; for (let j = 0; j < n; j++) { const px = x + (rnd() - 0.5) * 190, py = y + (rnd() - 0.5) * 12, r = 10 + rnd() * 26, c = g.createRadialGradient(px, py, 0, px, py, r); c.addColorStop(0, "rgba(255,250,240,.13)"); c.addColorStop(1, "rgba(255,250,240,0)"); g.fillStyle = c; g.fillRect(px - r, py - r, r * 2, r * 2); } }
    for (const [color, high, rough] of [["#8fa6ad", 22, 0.011], ["#5f7f6d", 13, 0.023]]) { g.fillStyle = color; g.beginPath(); g.moveTo(0, h / 2 + 2); for (let x = 0; x <= w; x += 4) { const a = (x / w) * Math.PI * 2; g.lineTo(x, h / 2 - high * (0.55 + 0.25 * Math.sin(a * 5 + high) + 0.2 * Math.sin(a * 13 + rough * 90) + 0.06 * Math.sin(a * 60))); } g.lineTo(w, h / 2 + 2); g.fill(); }
  };
  const t = canvas(2048, 1024, paint); t.mapping = THREE.EquirectangularReflectionMapping; return t;
}
