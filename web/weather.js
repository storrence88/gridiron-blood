// The hour and the weather: what the sky looks like, how the light falls, and what comes down.
import * as THREE from "three";

/** Order matches the choices on the menu. Colors and strengths are for the light on the field.
 * `dusk` is what the same day looks like at the final whistle. `tint` is the color of dark parts, of bright parts, contrast and color. */
export const AIRS = [
  { name: "Afternoon", sun: ["#ffe6bd", 3.5, [-46, 58, 34]], fill: ["#d5e6f5", "#4c6138", 0.42], ambient: 0.75, fog: ["#c9d6d4", 150, 460], exposure: 1.02, lamps: 0, bloom: 0.12, tint: ["#edf4ff", "#fff5e6", 1.08, 1.08],
    dusk: { sun: ["#ffbd85", 4.7, [-66, 30, 40]], fill: ["#b9c8ee", "#4c5238", 0.75], ambient: 0.8, fog: ["#d9b79c"], exposure: 1.12, lamps: 5 } },
  { name: "Night", sun: ["#eef4ff", 4.3, [-52, 60, 40]], fill: ["#b4c4e0", "#33452f", 0.7], ambient: 1.0, fog: ["#0d1524", 170, 620], exposure: 1.12, lamps: 9, bloom: 0.36, tint: ["#dfeaff", "#fbfaff", 1.12, 1.1], night: true },
  { name: "Rain", sun: ["#e6eefb", 3.1, [-40, 66, 34]], fill: ["#aebed0", "#34423a", 1.1], ambient: 1.25, fog: ["#2a3440", 60, 330], exposure: 1.2, lamps: 7, bloom: 0.42, tint: ["#dbe8f8", "#f6f8ff", 1.1, 1.0], wet: 1, night: true },
  { name: "Snow", sun: ["#f2f4ff", 1.35, [-36, 70, 30]], fill: ["#d9e3ee", "#8f9ba0", 0.85], ambient: 0.9, fog: ["#c3ccd4", 50, 280], exposure: 1.0, lamps: 4, bloom: 0.22, tint: ["#e6efff", "#f8f9ff", 1.06, 1.0], snow: 1,
    dusk: { sun: ["#dfe6ff", 1.5, [-36, 70, 30]], fill: ["#9fb0cc", "#66727e", 0.7], ambient: 0.62, fog: ["#7d8a9c"], exposure: 1.06, lamps: 9 } },
];

function canvas(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

const DUSK = { Afternoon: [[0, "#23406f"], [0.3, "#6f7fae"], [0.42, "#d89a86"], [0.5, "#ffc070"], [0.502, "#5a5a50"], [1, "#3d4238"]], Snow: [[0, "#48566c"], [0.3, "#5d6b82"], [0.45, "#7d8a9c"], [0.5, "#8b96a5"], [0.502, "#76828e"], [1, "#66717c"]] };
const blend = (a, b, t) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

/** A sky for the hour, with hills past the open end. `late` runs from 0 at kickoff to 1 at the end. */
export function sky(air = AIRS[0], late = 0) {
  const night = air.night && !air.wet, grey = air.wet || air.snow;
  const stops = night ? [[0, "#050914"], [0.3, "#0a1428"], [0.45, "#1b2b48"], [0.5, "#3a4560"], [0.502, "#0c1210"], [1, "#080c0a"]]
    : air.wet ? [[0, "#1d2631"], [0.3, "#2b3743"], [0.47, "#43515e"], [0.5, "#53606c"], [0.502, "#1a211f"], [1, "#141a18"]]
      : air.snow ? [[0, "#98a5b2"], [0.3, "#adb9c4"], [0.47, "#c8d1d9"], [0.5, "#d3dbe1"], [0.502, "#b9c2c8"], [1, "#a8b2b8"]]
        : [[0, "#2f6fb0"], [0.3, "#6ba6d2"], [0.45, "#c6dce6"], [0.5, "#f6e3c2"], [0.502, "#6d7f6a"], [1, "#4b5b48"]];
  const dusk = DUSK[air.name]; if (dusk && late) stops.forEach((s, i) => { s[0] += (dusk[i][0] - s[0]) * late; s[1] = blend(s[1], dusk[i][1], late); });
  const lit = !night && !grey ? blend("#fffaf0", "#ffb489", late) : null;
  const t = canvas(2048, 1024, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); stops.forEach(([p, c]) => s.addColorStop(p, c)); g.fillStyle = s; g.fillRect(0, 0, w, h);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    if (night) for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.6})`; g.fillRect(rnd() * w, rnd() * h * 0.42, 1.3, 1.3); }
    const puff = night ? "120,140,180" : air.wet ? "20,26,34" : air.snow ? (late > 0.5 ? "150,160,176" : "230,236,242") : [1, 3, 5].map((i) => parseInt(lit.slice(i, i + 2), 16)).join(), n = grey ? 110 : 52, weight = night ? 0.035 : grey ? 0.09 : 0.13;
    for (let i = 0; i < n; i++) { const x = rnd() * w, y = h * (grey ? rnd() * 0.46 : 0.22 + rnd() * 0.22), m = 14 + rnd() * 22; for (let j = 0; j < m; j++) { const px = x + (rnd() - 0.5) * (grey ? 320 : 200), py = y + (rnd() - 0.5) * (grey ? 40 : 13), r = 10 + rnd() * (grey ? 60 : 28), c = g.createRadialGradient(px, py, 0, px, py, r); c.addColorStop(0, `rgba(${puff},${weight})`); c.addColorStop(1, `rgba(${puff},0)`); g.fillStyle = c; g.fillRect(px - r, py - r, r * 2, r * 2); } }
    const hills = night ? ["#0c1422", "#070c12"] : air.wet ? ["#2b363f", "#1a2226"] : air.snow ? ["#b4c0ca", "#8c9aa2"] : [blend("#8fa6ad", "#8d7484", late), blend("#5f7f6d", "#4c4a50", late)]; if (air.snow) hills.forEach((c, i) => { hills[i] = blend(c, ["#6c788a", "#566272"][i], late); });
    [[22, 0.011], [13, 0.023]].forEach(([high, rough], k) => { g.fillStyle = hills[k]; g.beginPath(); g.moveTo(0, h / 2 + 2); for (let x = 0; x <= w; x += 4) { const a = (x / w) * Math.PI * 2; g.lineTo(x, h / 2 - high * (0.55 + 0.25 * Math.sin(a * 5 + high) + 0.2 * Math.sin(a * 13 + rough * 90) + 0.06 * Math.sin(a * 60))); } g.lineTo(w, h / 2 + 2); g.fill(); });
    if (air.night) for (let i = 0; i < 420; i++) { g.fillStyle = ["#ffd9a0", "#fff1d6", "#ffb46a", "#cfe2ff"][i % 4]; g.globalAlpha = 0.3 + rnd() * 0.6; g.fillRect(rnd() * w, h / 2 - rnd() * 9, 1.6, 1.6); } g.globalAlpha = 1;
  });
  t.mapping = THREE.EquirectangularReflectionMapping; return t;
}

const BOX = [56, 26, 60];
/** Rain or snow in a box that travels with the camera. */
export function falling(air) {
  if (!air.wet && !air.snow) return null;
  const n = air.wet ? 5200 : 6500, seeds = new Float32Array(n * (air.wet ? 6 : 3)), ends = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    if (air.wet) { seeds.set(p, i * 6); seeds.set(p, i * 6 + 3); ends[i * 2 + 1] = 1; } else seeds.set(p, i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(seeds, 3)); if (air.wet) g.setAttribute("end", new THREE.BufferAttribute(ends, 1));
  const uniforms = { time: { value: 0 }, middle: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(...BOX) }, dots: { value: 900 } };
  const wrap = "vec3 q = fract(position + drift - middle / box) - 0.5; vec3 w = middle + q * box; float edge = 1.0 - smoothstep(0.36, 0.5, max(abs(q.x), abs(q.z)));";
  const m = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    vertexShader: air.wet
      ? `attribute float end; uniform float time; uniform vec3 middle, box; varying float a; void main() { vec3 drift = vec3(time * 0.045, -time * 1.05 * (0.85 + 0.3 * position.x), 0.0); ${wrap} w.y += end * 0.85; w.x -= end * 0.09; a = edge * (0.35 + 0.65 * end) * step(0.0, w.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`
      : `uniform float time, dots; uniform vec3 middle, box; varying float a; void main() { vec3 drift = vec3(time * 0.02 + 0.012 * sin(time * 1.3 + position.y * 40.0), -time * 0.075 * (0.7 + 0.6 * position.z), 0.01 * cos(time + position.x * 50.0)); ${wrap} a = edge * step(0.0, w.y); vec4 v = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(dots * (0.05 + 0.05 * position.x) / -v.z, 1.0, 14.0); }`,
    fragmentShader: air.wet ? "varying float a; void main() { gl_FragColor = vec4(0.62, 0.7, 0.82, a * 0.17); }" : "varying float a; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.95), a * smoothstep(0.5, 0.15, d) * 0.85); }" });
  const o = air.wet ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6;
  const front = new THREE.Vector3();
  o.move = (time, camera, dots) => { camera.getWorldDirection(front); uniforms.time.value = time; uniforms.middle.value.copy(camera.position).addScaledVector(front, BOX[2] * 0.42); uniforms.middle.value.y = BOX[1] / 2; uniforms.dots.value = dots; };
  return o;
}
