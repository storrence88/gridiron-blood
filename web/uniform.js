// What the players wear. Paints each man's sheet, picks his gear and gives cloth, skin and shell their own surfaces.
// The layout matches art/player.py.
import * as THREE from "three";

const SKIN = ["#eab994", "#d29a6c", "#ad7146", "#86532f", "#5f3921", "#432719"];
const WIDE = 512, HIGH = 424, SHARP = 2;
const FRONT = [0, 0, 170, 170], BACK = [170, 0, 170, 170], SLEEVE = [340, 0, 172, 84], HELMET = [340, 86, 172, 84];
const PANTS = [0, 172, 190, 112], SOCK = [192, 172, 90, 60], ARMS = [[284, 172, 112, 112], [398, 172, 112, 112]], FACE = [0, 286, 124, 124], SHOE = [126, 286, 110, 70];
const CELLS = ["skin", "sole", "stud", "glove", "palm", "mask", "strap", "eye", "white", "belt", "band", "dark", "bumper", "visor", "towel", "elbow", "knee", "hair", "cage", "card"];
const GEAR = CELLS.slice(13);
const spot = (i) => [240 + (i % 13) * 20, 288 + Math.floor(i / 13) * 20];
const DISPLAY = "'Big Shoulders Display', Impact, 'Arial Narrow', sans-serif";

const mixed = (a, b, t) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
/** Steady made-up numbers for one man, so he looks the same every time. */
function dice(who) {
  let s = who.number * 7349 + who.last.length * 911 + who.last.charCodeAt(1) * 131 + who.first.charCodeAt(0) * 17;
  return () => ((s = (s * 16807 + 11) % 2147483647) / 2147483647);
}

/** One set of cloth for a club: the home side wears its color, visitors wear white. */
export function kit(club, home) {
  return {
    jersey: home ? club.main : "#eceeec", pants: home ? club.trim : club.main, seam: home ? club.main : club.trim, helmet: club.main, stripe: club.trim,
    mask: home ? "#b9bfc4" : club.dark, shoe: home ? "#1a1c20" : "#e9ebea", sock: home ? club.main : club.dark, belt: "#16181b", glove: home ? club.trim : club.main, side: home ? club.dark : club.main,
    ink: home ? club.trim : club.main, edge: home ? club.dark : "#c4c9cc", dark: club.dark, light: home ? club.main : club.trim, letter: club.city[0], tag: club.tag, wear: new Map(),
  };
}
export function strip(k) { for (const m of k.wear.values()) { m.map.dispose(); m.dispose(); } k.wear.clear(); }

/** Decides what gear a man has on. `slot` and `offense` say what position he plays. */
export function outfit(who, slot, offense) {
  const r = dice(who), line = offense ? slot > 5 : slot < 4, quarterback = offense && slot === 0, fast = !line && !quarterback;
  const on = new Set();
  if (fast && r() < 0.5 || line && r() < 0.15) on.add("visor");
  if (quarterback || fast && r() < 0.4) on.add("towel");
  if (line ? r() < 0.75 : r() < 0.2) on.add("elbow");
  if (line && r() < 0.8) on.add("knee");
  if (!quarterback && who.tone > 1 && r() < 0.42) on.add("hair");
  if (line || (!offense && slot < 7)) on.add("cage");
  if (quarterback) on.add("card");
  const arm = () => { const q = r(); return q < 0.3 ? "sleeve" : q < 0.42 ? "half" : q < 0.62 ? "ink" : q < 0.75 ? "tape" : "bare"; };
  return { on, arms: line ? [arm(), arm()] : [arm(), arm()], gloves: !quarterback && r() < 0.88, tinted: r() < 0.55, black: r() < 0.35 && fast, beard: r(), spat: r() < 0.25, shoe: r(), sleeve: r() < 0.5, hair: r() };
}

function sheet(k, who, wear) {
  const c = document.createElement("canvas"); c.width = WIDE * SHARP; c.height = HIGH * SHARP;
  const g = c.getContext("2d"); g.scale(SHARP, SHARP); g.lineJoin = "round"; g.lineCap = "round";
  const r = dice(who), fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const within = ([x, y, w, h], draw) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore(); };
  const line = (color, wide, ...pts) => { g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const sewn = (...pts) => { g.setLineDash([1.1, 0.9]); line("rgba(0,0,0,.28)", 0.35, ...pts); g.setLineDash([]); };
  const number = (t, size, x, y, wide) => {
    g.font = `900 ${size}px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "alphabetic";
    // Tackle twill: an outline cut a little bigger than the number, both stitched down.
    g.lineWidth = size * 0.15; g.strokeStyle = k.edge; g.strokeText(t, x, y, wide); g.fillStyle = k.ink; g.fillText(t, x, y, wide);
    g.lineWidth = 0.35; g.strokeStyle = "rgba(0,0,0,.3)"; g.strokeText(t, x, y, wide);
  };
  const shade = (x0, x1, h, a) => { const s = g.createLinearGradient(x0, 0, x1, 0); s.addColorStop(0, `rgba(0,0,0,${a})`); s.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = s; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), h); };

  // Jersey, front and back: side panels, a yoke seam and the numbers.
  for (const [box, back] of [[FRONT, false], [BACK, true]]) within(box, (w, h) => {
    fill(k.jersey, 0, 0, w, h);
    for (const s of [0, 1]) { g.save(); if (s) { g.translate(w, 0); g.scale(-1, 1); }
      g.fillStyle = k.side; g.beginPath(); g.moveTo(0, 58); g.quadraticCurveTo(42, 78, 45, 118); g.quadraticCurveTo(46, 150, 40, h); g.lineTo(0, h); g.fill();
      sewn([0, 58], [18, 66], [32, 80], [42, 100], [45, 118], [45, 140], [40, h]); g.restore(); }
    if (back) sewn([20, 20], [w / 2, 24], [w - 20, 20]);
    if (back) {
      g.font = `800 15px ${DISPLAY}`; g.textAlign = "center"; g.fillStyle = k.ink; g.textBaseline = "alphabetic";
      const name = who.last.toUpperCase(), wide = Math.min(96, g.measureText(name).width + 8);
      fill(mixed(k.jersey, "#000000", 0.05), w / 2 - wide / 2, 25, wide, 17); sewn([w / 2 - wide / 2, 25], [w / 2 + wide / 2, 25], [w / 2 + wide / 2, 42], [w / 2 - wide / 2, 42], [w / 2 - wide / 2, 25]);
      g.fillStyle = k.ink; g.fillText(name, w / 2, 38.5, 90); number(who.number, 78, w / 2, 110, 100);
    } else { number(who.number, 74, w / 2, 88, 104); }
  });
  within(SLEEVE, (w, h) => {
    fill(k.jersey, 0, 0, w, h); number(who.number, 25, w / 2, 27, 40);
    fill(k.ink, 0, 40, w, 7); fill(k.side, 0, 49, w, 8); fill(k.ink, 0, 59, w, 7); fill(mixed(k.jersey, "#000000", 0.12), 0, h - 12, w, 12); sewn([0, h - 12], [w, h - 12]);
  });
  within(HELMET, (w, h) => {
    fill(k.helmet, 0, 0, w, h); const m = w / 2;
    fill(k.stripe, m - 6.5, 0, 13, h); fill(k.dark, m - 2.4, 0, 4.8, h);
    // The club's letter on each side, turned to stand upright on the shell.
    for (const s of [-1, 1]) { g.save(); g.transform(0, s, s, 0, m + s * w * 0.29, h * 0.52); g.font = `italic 900 36px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 7; g.strokeStyle = k.dark; g.strokeText(k.letter, 0, 2); g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.strokeText(k.letter, 0, 2); g.fillStyle = k.stripe; g.fillText(k.letter, 0, 2); g.restore(); }
  });
  within(PANTS, (w, h) => {
    fill(k.pants, 0, 0, w, h); const m = w / 2;
    g.fillStyle = k.seam; g.beginPath(); g.moveTo(m - 9, 0); g.lineTo(m + 9, 0); g.lineTo(m + 5, h); g.lineTo(m - 5, h); g.fill();
    g.fillStyle = k.pants; g.beginPath(); g.moveTo(m - 3, 0); g.lineTo(m + 3, 0); g.lineTo(m + 1.6, h); g.lineTo(m - 1.6, h); g.fill();
    sewn([m - 10, 0], [m - 6, h]); sewn([m + 10, 0], [m + 6, h]); fill(mixed(k.pants, "#000000", 0.2), 0, h - 5, w, 5);
  });
  within(SOCK, (w, h) => { fill(k.sock, 0, 0, w, h); fill(k.seam, 0, 12, w, 4); fill(k.seam, 0, 19, w, 4); fill("#eeeeea", 0, 37, w, h); for (let x = 0; x < w; x += 2) fill("rgba(0,0,0,.05)", x, 0, 1, h); });

  const skin = SKIN[who.tone], deep = mixed(skin, "#2a0f06", 0.42), pale = mixed(skin, "#ffd9c0", 0.14);
  ARMS.forEach((box, side) => within(box, (w, h) => {
    fill(skin, 0, 0, w, h);
    // Uneven color, darker at the elbow.
    for (let i = 0; i < 60; i++) { const x = r() * w, y = r() * h, q = 4 + r() * 12, s = g.createRadialGradient(x, y, 0, x, y, q); const tone = i % 2 ? deep : pale; s.addColorStop(0, tone + "20"); s.addColorStop(1, tone + "00"); g.fillStyle = s; g.fillRect(x - q, y - q, q * 2, q * 2); }
    const e = g.createRadialGradient(6, h * 0.42, 0, 6, h * 0.42, 14); e.addColorStop(0, deep + "70"); e.addColorStop(1, deep + "00"); g.fillStyle = e; g.fillRect(0, 0, 24, h); 
    const kind = wear.arms[side];
    if (kind === "ink") {
      // Bands, points and scrollwork.
      g.globalAlpha = who.tone > 3 ? 0.6 : 0.72; const ink = "#1c2426", top = 14 + r() * 10;
      for (let i = 0; i < 5; i++) { const y = top + i * 13 + r() * 4, n = 6 + Math.floor(r() * 7); if (r() < 0.45) { g.fillStyle = ink; for (let j = 0; j < n; j++) { const x = (j / n) * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w / n / 2, y + 9); g.lineTo(x + w / n, y); g.fill(); } } else for (let j = 0; j < n; j++) { g.strokeStyle = ink; g.lineWidth = 0.8 + r(); g.beginPath(); g.arc((j + 0.5) * (w / n), y + 4, 2 + r() * 4, r() * 6, r() * 6 + 4); g.stroke(); } if (r() < 0.6) line(ink, 1.2, [0, y - 2], [w, y - 2]); }
      g.globalAlpha = 1;
    } else if (kind === "sleeve" || kind === "half") {
      const color = wear.sleeve ? k.dark : "#1b1d20", from = kind === "half" ? 0.5 * h : 0; fill(color, 0, from, w, h); line("rgba(255,255,255,.18)", 0.5, [0, from + 2], [w, from + 2]);
    } else if (kind === "tape") { for (let y = h * 0.78; y < h; y += 3.4) { fill("#e9e8e2", 0, y, w, 3.4); fill("rgba(60,50,40,.18)", 0, y, w, 0.5); } }
  }));
  within(FACE, (w, h) => {
    fill(skin, 0, 0, w, h); const X = (m) => w * (0.5 + m / 0.19), Y = (z) => (h * (1.84 - z)) / 0.25;
    const blot = (color, a, x, z, rx, rz) => { g.save(); g.translate(X(x), Y(z)); g.scale(1, rz / rx); const q = (rx / 0.19) * w, s = g.createRadialGradient(0, 0, 0, 0, 0, q); s.addColorStop(0, color + a); s.addColorStop(1, color + "00"); g.fillStyle = s; g.fillRect(-q, -q, q * 2, q * 2); g.restore(); };
    for (const s of [-1, 1]) { blot(deep, "90", s * 0.031, 1.703, 0.024, 0.018); blot("#b04a34", "38", s * 0.045, 1.676, 0.024, 0.018); }
    blot(deep, "80", 0, 1.665, 0.02, 0.01); blot("#b04a34", "30", 0, 1.674, 0.014, 0.014);
    const hair = wear.hair < 0.2 && who.tone < 2 ? "#6b4323" : "#17100c";
    for (const s of [-1, 1]) line(hair, 2.3, [X(s * 0.015), Y(1.7165)], [X(s * 0.03), Y(1.7225)], [X(s * 0.046), Y(1.7165)]);
    if (wear.beard < 0.6) { g.globalAlpha = wear.beard < 0.3 ? 0.85 : 0.35; g.fillStyle = hair; g.beginPath(); g.moveTo(X(-0.062), Y(1.675)); g.quadraticCurveTo(X(-0.05), Y(1.65), X(-0.03), Y(1.648)); g.quadraticCurveTo(X(0), Y(1.66), X(0.03), Y(1.648)); g.quadraticCurveTo(X(0.05), Y(1.65), X(0.062), Y(1.675)); g.lineTo(X(0.07), Y(1.58)); g.lineTo(X(-0.07), Y(1.58)); g.fill(); g.globalAlpha = 1; }
    const lip = mixed(skin, "#8c3b34", 0.5); g.fillStyle = lip; g.beginPath(); g.ellipse(X(0), Y(1.6365), 10.5, 4.6, 0, 0, 7); g.fill(); line(mixed(lip, "#1b0705", 0.65), 0.9, [X(-0.021), Y(1.6355)], [X(0), Y(1.637)], [X(0.021), Y(1.6355)]);
    if (wear.black) for (const s of [-1, 1]) line("#101010", 3.4, [X(s * 0.024), Y(1.683)], [X(s * 0.046), Y(1.682)]);
  });
  within(SHOE, (w, h) => {
    const base = wear.shoe < 0.4 ? k.shoe : wear.shoe < 0.7 ? "#f0f1ef" : k.dark, other = wear.shoe < 0.4 ? k.ink : k.sock;
    fill(base, 0, 0, w, h); g.fillStyle = other; for (const x of [34, 44]) { g.beginPath(); g.moveTo(x, 62); g.lineTo(x + 6, 62); g.lineTo(x + 20, 30); g.lineTo(x + 15, 30); g.fill(); }
    fill(other, 0, 22, 9, 30); fill("rgba(0,0,0,.16)", w - 26, 34, 26, h); sewn([w - 26, 30], [w - 26, h]); for (let x = 48; x < 76; x += 5) line("#f4f4f2", 1.4, [x, 26 + (x - 48) * 0.55], [x + 4, 31 + (x - 48) * 0.55]);
    if (wear.spat) { fill("#eceae4", 0, 0, 62, 46); for (let y = 4; y < 46; y += 6) line("rgba(80,70,60,.22)", 0.6, [0, y], [62, y + 3]); }
  });
  const glove = wear.gloves ? k.glove : skin, cell = {
    skin, sole: mixed(k.ink, "#ffffff", 0.6), stud: "#c9cccd", glove, palm: wear.gloves ? mixed(k.glove, "#0c0d0f", 0.75) : mixed(skin, "#f3c8a8", 0.3), mask: k.mask, strap: "#eceeec", eye: "#160f0b", white: "#e6e0d8", belt: k.belt, band: k.ink, dark: "#121417", bumper: k.dark,
    visor: wear.tinted ? "#20262e" : "#3d5c78", towel: "#f3f3ee", elbow: wear.sleeve ? "#17191c" : "#e6e6e2", knee: "#1a1c1f", hair: wear.hair < 0.15 ? "#7a5226" : "#120d0a", cage: k.mask, card: "#15171a",
  };
  CELLS.forEach((name, i) => { const [x, y] = spot(i); fill(cell[name], x, y, 20, 20); });
  { const [x, y] = spot(CELLS.indexOf("card")); fill("#e9eef2", x + 9, y + 9, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

let finish;
/** How each part takes the light: cloth weave in red, roughness in green, metal in blue. */
function surfaces() {
  if (finish) return finish;
  const c = document.createElement("canvas"); c.width = WIDE; c.height = HIGH; const g = c.getContext("2d");
  const fill = ([x, y, w, h], weave, rough, metal = 0) => { g.fillStyle = `rgb(${weave * 255},${rough * 255},${metal * 255})`; g.fillRect(x, y, w, h); };
  fill([0, 0, WIDE, HIGH], 0, 0.8); for (const b of [FRONT, BACK, SLEEVE]) fill(b, 1, 0.72); fill(HELMET, 0, 0.13); fill(PANTS, 0.4, 0.5); fill(SOCK, 0.4, 0.85); for (const b of ARMS) fill(b, 0, 0.46); fill(FACE, 0, 0.48); fill(SHOE, 0, 0.36);
  const of = { skin: [0, 0.48], stud: [0, 0.3, 0.6], glove: [0.3, 0.55], palm: [0, 0.35], mask: [0, 0.28, 0.35], cage: [0, 0.28, 0.35], strap: [0, 0.45], eye: [0, 0.05], white: [0, 0.12], belt: [0, 0.35], dark: [0, 0.6], bumper: [0, 0.4], visor: [0, 0.04, 0.85], towel: [0.5, 0.95], elbow: [0.4, 0.8], knee: [0.3, 0.6], hair: [0, 0.6], card: [0, 0.2], sole: [0, 0.4], band: [0.5, 0.8] };
  CELLS.forEach((name, i) => fill([...spot(i), 20, 20], ...of[name]));
  finish = new THREE.CanvasTexture(c); finish.flipY = false; return finish;
}

let folds;
export function setFolds(texture) { folds = texture; }

/** A standard material that also knows about the sculpted folds, the weave of the cloth and light grazing its edge. */
// What every uniform shares: how muddy, snowy and wet the day is.
const day = { mud: { value: 0 }, frost: { value: 0 }, damp: { value: 0 } };
export function setDay(air) { day.mud.value = air.wet ? 1 : air.snow ? 0.3 : 0.38; day.frost.value = air.snow ?? 0; day.damp.value = air.wet ?? 0; }

function cloth(map, soil, sway) {
  const m = new THREE.MeshStandardMaterial({ map, roughnessMap: surfaces(), metalnessMap: surfaces(), normalMap: folds, normalScale: new THREE.Vector2(1.15, -1.15), roughness: 1, metalness: 1, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, day, { soil: { value: soil }, luck: { value: Math.random() * 40 } }, sway);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 body; varying float ahead;\nuniform float time, hop;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        body = position; ahead = normal.z;
        #ifdef USE_INSTANCING
          // The men on the sideline shift their weight, and jump when there's something to jump about.
          float mine = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);
          transformed.x += sin(time * (0.8 + mine) + mine * 40.0) * 0.035 * position.y; transformed.z += sin(time * (0.5 + mine * 0.7) + mine * 17.0) * 0.03 * position.y;
          transformed.y += abs(sin(time * (6.0 + mine * 2.5) + mine * 40.0)) * hop * step(0.15, mine) * 0.34;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 body; varying float ahead; uniform vec4 soil; uniform float mud, frost, damp, luck; float caked;
        float dice3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float cloud3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
          return mix(mix(mix(dice3(i), dice3(i + e.yxx), f.x), mix(dice3(i + e.xyx), dice3(i + e.yyx), f.x), f.y), mix(mix(dice3(i + e.xxy), dice3(i + e.yxy), f.x), mix(dice3(i + e.xyy), dice3(i + e.yyy), f.x), f.y), f.z); }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        float weave = texture2D(roughnessMap, vRoughnessMapUv).r;
        float crease = texture2D(normalMap, vNormalMapUv).b;
        vec2 knit = vNormalMapUv * 560.0; knit.x += 0.5 * floor(mod(knit.y, 2.0));
        float seen = 1.0 - smoothstep(0.25, 0.7, max(fwidth(knit.x), fwidth(knit.y)));
        float hole = 1.0 - smoothstep(0.12, 0.34, length(fract(knit) - 0.5));
        diffuseColor.rgb *= 1.0 - hole * weave * seen * 0.5;
        // Grass and mud: most where he lands, streaked down the cloth, and patchy.
        float front = smoothstep(-0.35, 0.45, ahead), arm = smoothstep(0.26, 0.34, abs(body.x)), leg = smoothstep(1.0, 0.86, body.y) * (1.0 - arm), trunk = (1.0 - leg) * (1.0 - arm);
        float land = trunk * mix(soil.y, soil.x, front) * (0.8 + 0.35 * smoothstep(1.62, 1.3, body.y)) + arm * soil.w + leg * soil.z * (0.72 + 0.5 * exp(-pow((body.y - 0.5) * 6.5, 2.0)) * front + 0.4 * smoothstep(0.35, 0.05, body.y));
        vec3 spotty = body * vec3(9.0, 5.5, 9.0) + luck; float patchy = cloud3(spotty) * 0.6 + cloud3(spotty * 2.7) * 0.28 + cloud3(spotty * 7.0) * 0.12;
        caked = land > 0.004 ? smoothstep(0.86 - land * 0.62, 1.06 - land * 0.55, patchy) : 0.0; float earthy = smoothstep(0.35, 0.65, cloud3(body * 5.0 + luck * 1.7) * 0.6 + mud * 0.45);
        vec3 stain = mix(diffuseColor.rgb * vec3(0.38, 0.5, 0.2) + vec3(0.015, 0.03, 0.004), vec3(0.085, 0.055, 0.03), earthy); stain = mix(stain, vec3(0.8, 0.85, 0.92), frost * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - damp * 0.22 * max(weave, 0.3)), stain, caked * mix(0.72, 0.9, earthy));`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * (1.0 - damp * 0.3), 0.85 - damp * 0.35, caked);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - caked;")
      .replace("#include <normal_fragment_maps>", `vec3 bump = vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 0.0);
        bump.z = sqrt(max(0.05, 1.0 - dot(bump.xy, bump.xy))); bump.xy *= normalScale; normal = normalize(tbn * bump);`)
      .replace("#include <aomap_fragment>", `reflectedLight.indirectDiffuse *= crease; reflectedLight.indirectSpecular *= crease * crease; reflectedLight.directDiffuse *= 0.45 + 0.55 * crease;
        float graze = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * graze * (0.12 + 0.5 * weave) * crease;`);
  };
  m.customProgramCacheKey = () => "cloth";
  return m;
}

const still = { time: { value: 0 }, hop: { value: 0 } };
/** `soil` is a live count of how dirty he is. `sway` moves a row of men who share one suit. */
export function suit(k, who, wear, soil = new THREE.Vector4(), sway = still) {
  const key = who.number + "/" + who.last; let m = k.wear.get(key);
  if (!m) k.wear.set(key, (m = cloth(sheet(k, who, wear), soil, sway)));
  return m;
}

const bodies = new Map();
/** The player's shape without the gear this man left in his locker. */
export function body(geometry, on) {
  const key = GEAR.filter((g) => on.has(g)).join(); let made = bodies.get(key);
  if (made) return made;
  const uv = geometry.attributes.uv, from = geometry.index.array, keep = [];
  const gear = (i) => { const x = uv.getX(i) * WIDE, y = uv.getY(i) * HIGH; if (x < 240 || y < 288 || y > 328) return null; return CELLS[Math.floor((x - 240) / 20) + 13 * Math.floor((y - 288) / 20)]; };
  for (let i = 0; i < from.length; i += 3) { const g = gear(from[i]); if (!GEAR.includes(g) || on.has(g)) keep.push(from[i], from[i + 1], from[i + 2]); }
  made = new THREE.BufferGeometry(); Object.assign(made.attributes, geometry.attributes); made.morphAttributes = geometry.morphAttributes; made.morphTargetsRelative = geometry.morphTargetsRelative; made.setIndex(keep);
  bodies.set(key, made); return made;
}
