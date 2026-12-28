// Plays as a person would, through the same buttons, to check the game is fair and never hangs.
// Usage: node tools/pilot.mjs [games] [level 0-2] [fuzz]
import { readFileSync } from "node:fs";
const games = +(process.argv[2] ?? 12), level = +(process.argv[3] ?? 1), fuzz = process.argv[4] === "fuzz", idle = process.argv[4] === "idle";
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL("../dist/sim.wasm", import.meta.url))), {}).exports;
e.__wasm_call_ctors?.();
const g = e.blood_alloc(e.gb_game_size(), 16) >>> 0, n = e.gb_view_len(), out = e.blood_alloc(n * 10, 16) >>> 0;
const see = () => (e.gb_view(g, out, n), new Float64Array(e.memory.buffer, out, n));
let us = 0, them = 0, won = 0, hung = 0; const tot = Array(20).fill(0);
for (let s = 1; s <= games; s++) {
  let r = s * 99991; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  e.gb_start(g, s, 0, level, 3, s % 8, (s + 3) % 8);
  let v = see(), k = 0, x = 0, y = 0, b = 0, plan = 2, same = 0, lastPhase = -1;
  for (; k < 60 * 60 * 90 && v[0] !== 4; k++) {
    const mine = v[7] === 0, me = 80 + v[23] * 11;
    if (v[0] !== lastPhase) { lastPhase = v[0]; same = 0; plan = 1.7 + rnd(); }
    if (++same > 60 * 60) { hung++; console.log("hung", s, [...v.slice(0, 8)]); break; }
    b = 0; x = y = 0;
    if (fuzz) { if (rnd() < 0.2) b = Math.floor(rnd() * 1024); x = rnd() * 2 - 1; y = rnd() * 2 - 1; if (v[0] === 1 && k % 7) b &= ~1; if (v[0] === 0 && rnd() < 0.05) e.gb_call(g, Math.floor(rnd() * 34)); if (rnd() < 0.002) e.gb_timeout(g); }
    else if (v[0] === 0) {
      if (!mine) e.gb_call(g, Math.floor(rnd() * 13));
      else { const far = 110 - v[15]; e.gb_call(g, v[18] ? 30 : v[14] === 4 ? (far < 36 ? 30 : 29) : rnd() < 0.45 ? Math.floor(rnd() * 12) : 12 + Math.floor(rnd() * 16)); }
    } else if (v[0] === 1 && mine) {
      if (v[1] === 0) b = v[6] > 1 && k % 2 ? 1 : 0;
      else if (v[30] === 0) b = v[6] > 0.8 && k % 2 ? 1 : 0; else if (v[30] === 1) b = v[31] > 0.93 ? 1 : 0; else b = v[31] < 0.1 * rnd() ? 1 : 0;
    } else if (v[0] === 2) {
      if (mine && v[2] === 0 && v[19] > 11) {
        if (v[6] > plan) { let best = -1, top = -9; for (let q = 1; q < 6; q++) { const m = 80 + q * 11; if (v[m + 7] !== 4) continue; let near = 9; for (let d = 11; d < 22; d++) near = Math.min(near, Math.hypot(v[80 + d * 11] - v[m], v[81 + d * 11] - v[m + 1])); if (near > top) { top = near; best = q; } } if (best > 0) b = 8 << (best - 1); }
      } else if (v[45] === v[23]) {
        y = 1; b = 2; for (let d = 11; d < 22; d++) { const dx = v[me] - v[80 + d * 11], dy = v[me + 1] - v[81 + d * 11], q = Math.hypot(dx, dy); if (q < 6) x += dy / (q * q); if (q < 2 && k % 40 === 0) b |= 4; }
      } else if (!mine && !idle) { const q = Math.hypot(v[37] - v[me], v[38] - v[me + 1]) || 1; if (v[2] === 1 || v[2] === 2) { y = (v[37] - v[me]) / q; x = (v[38] - v[me + 1]) / q; b = 2; if (q > 9 && k % 30 === 0) b |= 4; } }
    }
    e.gb_tick(g, b, x, y); v = see();
    if (!v.every(Number.isFinite)) throw Error("not finite in game " + s);
  }
  us += v[8]; them += v[9]; won += v[8] > v[9] ? 1 : 0; for (let i = 0; i < 20; i++) tot[i] += v[58 + i];
}
console.log(`level ${level}${fuzz ? " fuzz" : ""}: person ${(us / games).toFixed(1)}, computer ${(them / games).toFixed(1)}, won ${won} of ${games}, hung ${hung}, person rush ${(tot[0] / tot[8]).toFixed(1)} a carry, pass ${tot[3]}/${tot[2]} for ${tot[1]}, int+fum ${tot[5]}, computer rush ${(tot[10] / tot[18]).toFixed(1)}, pass ${tot[13]}/${tot[12]} for ${tot[11]}`);
