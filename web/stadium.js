// The place they play in: field, stands, crowd, sideline and scoreboard. The models come from art/stadium.py.
import * as THREE from "three";
import { unpack } from "./figures.js";
import { MID, WIDTH } from "./sim.js";
import { turf } from "./turf.js";
import { crowd, feel, flags, Sideline } from "./life.js";
import { haze } from "./light.js";

const DISPLAY = "'Big Shoulders Display', Impact, sans-serif";
export const at = (x, y, h = 0, v = new THREE.Vector3()) => v.set(y - MID, h, 60 - x);

const shapes = {};
export async function loadStadium() {
  const files = await Promise.all(["stadium", "bench", "people"].map(unpack));
  for (const o of files.flatMap((f) => f.scene.children)) {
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

/** Builds the whole place for two clubs. */
export function stadium(home, away, air, marks, mirror) {
  const group = new THREE.Group(), std = (color, roughness = 0.85, more) => new THREE.MeshStandardMaterial({ color, roughness, vertexColors: true, ...more });
  const finish = {
    bowl_concrete: std("#a9aba8", 0.95, { side: THREE.DoubleSide }), bowl_steel: std("#59616a", 0.6), bowl_club: std(home.main, 0.6, { side: THREE.DoubleSide }), bowl_glass: std("#16242e", 0.12), bowl_white: std("#eef1f0", 0.5), bowl_lamp: new THREE.MeshStandardMaterial({ color: "#f4f6f4", roughness: 0.4, emissive: "#eef4ff", emissiveIntensity: air.lamps }),
    post_gold: std("#f5c52a", 0.35), post_pad: std(home.main, 0.6), post_flag: new THREE.MeshBasicMaterial({ visible: false }), side_steel: std("#8d949a", 0.4), side_white: std("#e9ecec", 0.5), side_club: std(home.main, 0.6),
  };
  const put = (name, x, z, turn, swap = {}, shadow = true) => { const g = new THREE.Group(); for (const p of shapes[name]) { const m = new THREE.Mesh(p.geometry, swap[p.finish] ?? finish[p.finish]); m.castShadow = shadow; m.receiveShadow = true; g.add(m); } g.position.set(x, 0, z); g.rotation.y = turn; group.add(g); return g; };
  const field = turf(home, away, air, marks, mirror); group.add(field);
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
  const seats = [];
  for (let r = 0; r < ROWS; r++) for (const [out, base, open] of [[0.6, 1.4, false], [13.6, 13.5, true]]) {
    around(out + (r + 0.55) * TREAD, 1.12, open, (x, z, turn) => { if (Math.random() > 0.1) seats.push([x + Math.random() * 0.2, base + r * RISE, z + Math.random() * 0.2, -turn - Math.PI / 2]); });
  }
  crowd(group, seats, home, away); const side = new Sideline(group, home, away); flags(group, home, away, [near, far]); const mist = haze(air); group.add(mist.group);

  // The scoreboard.
  let shown = ""; const face = document.createElement("canvas"); face.width = 1024; face.height = 304; const g = face.getContext("2d"), tex = new THREE.CanvasTexture(face); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(45, 13.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false })); screen.position.set(0, 24.2, -104.5); group.add(screen);
  const score = (a, b, clock, quarter) => {
    const key = [a, b, clock, quarter].join(); if (key === shown) return; shown = key;
    g.fillStyle = "#0b0f14"; g.fillRect(0, 0, 1024, 304); g.textAlign = "center"; g.textBaseline = "middle";
    for (const [club, x, n] of [[home, 0, a], [away, 704, b]]) { g.fillStyle = club.main; g.fillRect(x + 14, 14, 292, 276); g.fillStyle = club.trim; g.font = `900 70px ${DISPLAY}`; g.fillText(club.tag, x + 160, 62); g.font = `900 180px ${DISPLAY}`; g.fillText(n, x + 160, 196); }
    g.fillStyle = "#ffcf5a"; g.font = `900 128px ${DISPLAY}`; g.fillText(clock, 512, 188, 360); g.fillStyle = "#e9ecee"; g.font = `800 58px ${DISPLAY}`; g.fillText(quarter, 512, 74); tex.needsUpdate = true;
  };
  /** Draws a share of the crowd, from 0 to 1. */
  const fill = (share) => group.traverse((o) => { if (o.fans) o.count = Math.max(1, Math.round((o.whole ??= o.count) * share)); });
  /** Turns the lamps up or down, and moves everything that moves by itself. */
  const live = (time, dt, lamps, ball, chains, cheer, rise, wave) => { feel(time, cheer, rise, wave, air); mist.set(lamps, time); finish.bowl_lamp.emissiveIntensity = lamps; side.watch(dt, ball, chains); words.offset.x = (time * 0.012) % 1; };
  return { group, near, far, field, apron, mist: mist.group, score, fill, live, dispose() { mist.dispose(); group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.fans) o.geometry.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); } };
}
