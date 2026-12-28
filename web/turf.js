// The grass: blades close up, mowing stripes from far away, paint that sits on the blades, wear, rain and snow.
import * as THREE from "three";
import { MID, WIDTH } from "./sim.js";

const DISPLAY = "'Big Shoulders Display', Impact, 'Arial Narrow', sans-serif";
const ACROSS = 60, LONG = 128, SHARP = 30; // the painted part, in yards, and pixels to a yard
export const LAWN = [160, 220];

function paper(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d", { willReadFrequently: w <= 512 })]; }
const texture = (c, color) => { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };

/** Everything painted on the field, on nothing. */
function paintwork(home, away) {
  const k = SHARP, [c, g] = paper(ACROSS * k, LONG * k), X = (y) => (y + (ACROSS - WIDTH) / 2) * k, Y = (x) => (124 - x) * k;
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const end = (from, club) => {
    g.save(); g.beginPath(); g.rect(X(0), Y(from + 10), WIDTH * k, 10 * k); g.clip(); g.fillStyle = club.main; g.fillRect(X(0), Y(from + 10), WIDTH * k, 10 * k);
    g.strokeStyle = club.dark; g.lineWidth = 1.1 * k; g.globalAlpha = 0.55; for (let i = -12; i < 60; i += 3.2) { g.beginPath(); g.moveTo(X(i), Y(from)); g.lineTo(X(i + 10), Y(from + 10)); g.stroke(); } g.globalAlpha = 1;
    // Each end reads the right way up for a team driving toward it.
    g.translate(X(MID), Y(from + 5)); if (!from) g.rotate(Math.PI);
    g.font = `900 ${6.9 * k}px ${DISPLAY}`; g.lineWidth = 0.9 * k; g.strokeStyle = club.dark; g.fillStyle = club.trim; const name = club.name.toUpperCase();
    g.strokeText(name, 0, 0.4 * k, 48 * k); g.lineWidth = 0.35 * k; g.strokeStyle = "#ffffff"; g.strokeText(name, 0, 0.4 * k, 48 * k); g.fillText(name, 0, 0.4 * k, 48 * k); g.restore();
  };
  end(0, home); end(110, away);
  g.save(); g.translate(X(MID), Y(60)); g.fillStyle = home.main; g.beginPath(); g.arc(0, 0, 6.2 * k, 0, 7); g.fill(); g.lineWidth = 0.55 * k; g.strokeStyle = home.trim; g.beginPath(); g.arc(0, 0, 5.8 * k, 0, 7); g.stroke();
  g.font = `italic 900 ${5.6 * k}px ${DISPLAY}`; g.lineWidth = 0.7 * k; g.strokeStyle = home.dark; g.strokeText(home.tag, 0, 0.3 * k); g.fillStyle = home.trim; g.fillText(home.tag, 0, 0.3 * k); g.restore();
  g.fillStyle = "#f6f7f2";
  g.fillRect(X(-2), Y(122), (WIDTH + 4) * k, 2 * k); g.fillRect(X(-2), Y(0), (WIDTH + 4) * k, 2 * k); g.fillRect(X(-2), Y(122), 2 * k, 124 * k); g.fillRect(X(WIDTH), Y(122), 2 * k, 124 * k);
  for (let x = 10; x <= 110; x += 5) { const w = (x % 100 === 10 ? 0.26 : 0.13) * k; g.fillRect(X(0), Y(x) - w / 2, WIDTH * k, w); }
  for (let x = 11; x < 110; x++) for (const y of [0.4, 23.2, 29.45, WIDTH - 1.1]) g.fillRect(X(y), Y(x) - 0.06 * k, 0.7 * k, 0.12 * k);
  g.font = `800 ${3.6 * k}px ${DISPLAY}`;
  for (let x = 20; x <= 100; x += 10) {
    const n = String(x <= 60 ? x - 10 : 110 - x), to = x < 60 ? -1 : x > 60 ? 1 : 0;
    for (const [y, turn] of [[9, Math.PI / 2], [WIDTH - 9, -Math.PI / 2]]) {
      g.save(); g.translate(X(y), Y(x)); g.rotate(turn); g.fillText(n[0], -1.5 * k, 0); g.fillText(n[1], 1.5 * k, 0);
      // An arrow toward the nearer goal.
      if (to) { const s = turn > 0 ? to : -to; g.beginPath(); g.moveTo(s * 3.9 * k, -0.95 * k); g.lineTo(s * 3.1 * k, -0.95 * k - 0.35 * k); g.lineTo(s * 3.1 * k, -0.95 * k + 0.35 * k); g.fill(); }
      g.restore();
    }
  }
  return texture(c, true);
}

/** One patch of grass two yards square that repeats without a seam: color, and which way each blade leans. */
function blades() {
  const n = 512, [c, g] = paper(n, n), [d, h] = paper(n, n); let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "#1f3a17"; g.fillRect(0, 0, n, n); h.fillStyle = "#000"; h.fillRect(0, 0, n, n); g.lineCap = h.lineCap = "round";
  for (let i = 0; i < 15000; i++) {
    const x = r() * n, y = r() * n, a = -Math.PI / 2 + (r() - 0.5) * 2.1, l = 9 + r() * 17, lift = i / 15000, bend = (r() - 0.5) * 9, dry = r() < 0.035, hue = dry ? 52 : 92 + r() * 24;
    g.strokeStyle = `hsl(${hue} ${dry ? 36 : 40 + r() * 18}% ${(dry ? 34 : 15) + lift * 15 + r() * 7}%)`; h.strokeStyle = `rgb(${40 + lift * 190},0,0)`; g.lineWidth = h.lineWidth = 1.2 + r() * 1.3;
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
      const px = x + ox, py = y + oy; if (px < -30 || px > n + 30 || py < -30 || py > n + 30) continue;
      for (const q of [g, h]) { q.beginPath(); q.moveTo(px, py); q.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + bend, py + Math.sin(a) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); q.stroke(); }
    }
  }
  const high = h.getImageData(0, 0, n, n), out = h.createImageData(n, n), H = (x, y) => high.data[(((y + n) % n) * n + ((x + n) % n)) * 4];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; out.data[i] = 128 + (H(x - 1, y) - H(x + 1, y)) * 0.4; out.data[i + 1] = 128 + (H(x, y + 1) - H(x, y - 1)) * 0.4; out.data[i + 2] = H(x, y); out.data[i + 3] = 255; }
  h.putImageData(out, 0, 0);
  const color = texture(c, true), lean = texture(d, false); for (const t of [color, lean]) t.wrapS = t.wrapT = THREE.RepeatWrapping; return [color, lean];
}

/** Slow cloudy noise in three sizes, for wear, drifts and puddles. It repeats too. */
function clouds() {
  const n = 256, [c, g] = paper(n, n), out = g.createImageData(n, n); let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let ch = 0; ch < 3; ch++) {
    const sum = new Float32Array(n * n); let amp = 1;
    for (let cells = [4, 9, 20][ch]; cells < 129; cells *= 2, amp *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, r), step = cells / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const gx = x * step, gy = y * step, x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), G = (i, j) => grid[((y0 + j) % cells) * cells + ((x0 + i) % cells)]; sum[y * n + x] += amp * ((G(0, 0) * (1 - a) + G(1, 0) * a) * (1 - b) + (G(0, 1) * (1 - a) + G(1, 1) * a) * b); }
    }
    let lo = 1e9, hi = -1e9; for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < n * n; i++) out.data[i * 4 + ch] = ((sum[i] - lo) / (hi - lo)) * 255;
  }
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255; g.putImageData(out, 0, 0);
  const t = texture(c, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

let shared;
/** The lawn from wall to wall. */
export function turf(home, away, air, marks, mirror) {
  shared ??= { blades: blades(), clouds: clouds() };
  const paint = paintwork(home, away), [color, lean] = shared.blades;
  const m = new THREE.MeshStandardMaterial({ map: paint, roughness: 0.92, metalness: 0 });
  const u = { grass: { value: color }, lean: { value: lean }, clouds: { value: shared.clouds }, wet: { value: air.wet ?? 0 }, snow: { value: air.snow ?? 0 }, marks: { value: marks }, mirror: { value: mirror.target.texture }, glass: { value: mirror.matrix }, mirrored: { value: 0 }, rim: { value: new THREE.Color(home.dark).lerp(new THREE.Color("#22262a"), 0.45) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 ground;").replace("#include <begin_vertex>", "#include <begin_vertex>\nground = position.xy;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 ground; uniform sampler2D grass, lean, clouds; uniform float wet, snow, mirrored; uniform vec3 rim; uniform sampler2D marks, mirror; uniform mat4 glass; float slick, drift, tuft, gouge; vec3 leaned;`)
      .replace("#include <map_fragment>", `
        vec2 g = ground, field = vec2(g.x / ${ACROSS}.0 + 0.5, g.y / ${LONG}.0 + 0.5);
        float far = smoothstep(9.0, 48.0, length(vViewPosition));
        vec3 broad = texture2D(clouds, g / 61.0).rgb, fine = texture2D(clouds, g / 13.0 + 0.3).rgb;
        // Two layers of blades at different angles hide the repeat.
        vec2 p1 = g / 2.0, p2 = mat2(0.8, -0.6, 0.6, 0.8) * g / 2.9; float pick = smoothstep(0.42, 0.58, fine.g);
        vec3 blade = mix(texture2D(grass, p1).rgb, texture2D(grass, p2).rgb, pick); leaned = mix(texture2D(lean, p1).rgb, texture2D(lean, p2).rgb, pick); tuft = leaned.b;
        blade *= 1.2; blade = mix(vec3(dot(blade, vec3(0.3, 0.6, 0.1))) * vec3(0.92, 1.0, 0.7), blade, 0.72); blade = mix(blade, blade * vec3(1.14, 1.03, 0.76), broad.g * 0.5); blade *= 0.82 + 0.4 * broad.r;
        // Mown in five-yard bands. A band bent away from you looks pale; one bent toward you looks dark.
        float band = sin((g.y + 2.5) * 3.14159265 / 5.0 ), away = normalize(cameraPosition.zxy - vec3(-g.y, g.x, 0.0)).x > 0.0 ? 1.0 : -1.0;
        blade *= 1.0 + 0.15 * smoothstep(-0.25, 0.25, band) * away - 0.075 * away;
        // The middle of the field gets the traffic.
        float trod = smoothstep(17.0, 2.0, abs(g.x)) * smoothstep(58.0, 38.0, abs(g.y)); float worn = smoothstep(0.5, 0.95, fine.r * 0.6 + broad.b * 0.35 + trod * 0.32) * trod;
        vec3 earth = vec3(0.17, 0.12, 0.065) * (0.6 + 0.7 * tuft); blade = mix(blade, mix(blade * vec3(1.25, 1.05, 0.7), earth, 0.55), worn * 0.75);
        // What the game has torn up so far, broken along the blades.
        vec3 mark = field.x > 0.0 && field.x < 1.0 && field.y > 0.0 && field.y < 1.0 ? texture2D(marks, field).rgb : vec3(0.0); float grit = (1.0 - tuft) * 0.45 + fine.b * 0.4;
        gouge = smoothstep(0.42, 0.8, mark.r * 0.95 + grit * 0.55 * step(0.02, mark.r)); float scuff = smoothstep(0.35, 0.95, mark.g + grit * 0.4 * step(0.02, mark.g));
        blade = mix(blade, blade * vec3(1.22, 1.02, 0.68) * 0.94, scuff * 0.6); blade = mix(blade, mix(vec3(0.15, 0.1, 0.055), vec3(0.24, 0.17, 0.1), fine.g) * (0.45 + 0.85 * tuft), gouge * 0.88);
        // Paint lies on the tops of the blades and thins where it's trodden.
        vec4 dye = texture2D(map, field); if (field.x < 0.0 || field.x > 1.0 || field.y < 0.0 || field.y > 1.0) dye = vec4(0.0);
        dye.rgb /= max(dye.a, 0.01);
        float cover = dye.a * smoothstep(-0.02, 0.32, tuft + dye.a * 0.62 - 0.34 - worn * 0.3 - scuff * 0.3 - gouge * 0.75 + far * 0.25 * (1.0 - gouge));
        blade = mix(blade, dye.rgb * (0.62 + 0.42 * mix(tuft, 0.62, far)), cover * 0.93);
        // Past the sidelines the ground turns to rubber in the home club's dark color.
        float out1 = smoothstep(35.4, 35.6, max(abs(g.x), abs(g.y) - 34.5)); blade = mix(blade, rim * (0.85 + 0.3 * fine.b), out1); tuft = mix(tuft, 0.5, out1);
        float bank = max(smoothstep(24.0, 30.0, abs(g.x)), smoothstep(58.0, 63.0, abs(g.y)));
        drift = snow * smoothstep(0.46, 0.72, broad.r * 0.45 + fine.b * 0.35 + (1.0 - tuft) * 0.22 + bank * 0.34 - trod * 0.08 - cover * 0.42) * (1.0 - 0.85 * clamp(mark.b * 1.1 + mark.g * 0.8 + mark.r, 0.0, 1.0));
        blade = mix(blade, vec3(0.86, 0.9, 0.96) * (0.88 + 0.12 * fine.g), drift * 0.94);
        slick = wet * smoothstep(0.35, 0.75, fine.g * 0.55 + broad.b * 0.5 + trod * 0.14 + gouge * 0.35);
        blade *= 1.0 - wet * 0.3 - slick * 0.22;
        diffuseColor.rgb = blade;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(roughness, 0.62, wet), 0.14, slick * 0.85); roughnessFactor = mix(roughnessFactor, 0.7, drift);")
      .replace("#include <normal_fragment_maps>", `
        vec2 tip = (leaned.xy * 2.0 - 1.0) * (1.0 - far) * (1.0 - slick * 0.85) * (1.0 - drift * 0.7) * (1.0 - out1);
        vec3 lie = normalize(vec3(tip.x, 1.6, -tip.y)); normal = normalize((viewMatrix * vec4(lie, 0.0)).xyz);`)
      .replace("#include <aomap_fragment>", `float deep = mix(0.55 + 0.6 * tuft, 1.0, max(far * 0.6, drift)); reflectedLight.indirectDiffuse *= deep; reflectedLight.directDiffuse *= deep; reflectedLight.indirectSpecular *= mix(0.25, 1.0, max(slick, wet * 0.4));
        float skim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0); reflectedLight.indirectDiffuse += diffuseColor.rgb * skim * 0.25;
        if (mirrored > 0.0) {
          // Standing water shows the lights and the players, smeared toward the eye by the ripples.
          vec4 q = glass * vec4(ground.x, 0.0, -ground.y, 1.0); vec2 p = q.xy / q.w + (leaned.xy - 0.5) * 0.03 * (1.0 - far * 0.6); vec3 shine = vec3(0.0);
          for (int i = 0; i < 6; i++) { float k = float(i) / 5.0; shine += min(texture2D(mirror, p + vec2(0.0, (k - 0.35) * 0.05), 1.0 + k * 1.5).rgb, vec3(5.0)); }
          float glance = 0.05 + 0.95 * pow(1.0 - saturate(normalize(vViewPosition).y * viewMatrix[1].y + normalize(vViewPosition).z * viewMatrix[1].z), 3.2);
          reflectedLight.indirectSpecular += shine / 6.0 * glance * mirrored * (0.1 + 0.66 * slick) * (1.0 - out1);
        }`);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...LAWN), m); mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true; mesh.reflecting = u.mirrored; return mesh;
}
