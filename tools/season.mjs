// Plays whole games with the computer on both sides and prints the averages.
// Usage: node tools/season.mjs [games] [minutes a quarter] [wasm file]
import { readFileSync } from "node:fs";
const games = +(process.argv[2] ?? 40), minutes = +(process.argv[3] ?? 5);
const wasm = readFileSync(process.argv[4] ?? new URL("../dist/sim.wasm", import.meta.url));
const e = new WebAssembly.Instance(new WebAssembly.Module(wasm), {}).exports;
e.__wasm_call_ctors?.();
const g = e.blood_alloc(e.gb_game_size(), 16) >>> 0, n = e.gb_view_len(), v = e.blood_alloc(n * 8, 16) >>> 0;
const OUT = "Nothing Tackle OutOfBounds Incomplete Touchdown Safety Sack Interception Fumble FieldGoalGood FieldGoalMissed Touchback FairCatch TryGood TryFailed Downs Kneel DeadBallFoul KickOutOfBounds".split(" ");
const sum = {}, outs = {}, byCall = {}, add = (k, x) => (sum[k] = (sum[k] ?? 0) + x);
let ticks = 0, stuck = 0, live = 0;
const scores = [], t0 = performance.now();
for (let s = 1; s <= games; s++) {
  e.gb_start(g, s, 99, 1, minutes, s % 8, (s * 3 + 1) % 8);
  let last = -1, k = 0;
  for (; k < 60 * 60 * 200; k++) {
    e.gb_tick(g, 0, 0, 0);
    if (k % 6) continue;
    e.gb_view(g, v, n);
    const a = new Float64Array(e.memory.buffer, v, n);
    if (!a.every(Number.isFinite)) throw Error("not finite, game " + s + " tick " + k);
    if (a[0] === 2) live += 0.1;
    if (a[0] === 3 && last !== 3) {
      outs[OUT[a[3]]] = (outs[OUT[a[3]]] ?? 0) + 1;
      if (a[1] === 0 && !a[18] && !a[29]) { const c = (byCall[a[19]] ??= [0, 0, 0]); c[0]++; c[1] += a[24]; c[2] += a[57] ? a[56] : 0; }
      if (a[1] === 3 && !a[18]) add("fg tries", 1);
      if (a[1] === 2) add("punts", 1);
    }
    last = a[0];
    if (a[0] === 4) {
      scores.push([a[8], a[9]]);
      for (const b of [58, 68]) "rush pass att comp firsts turnovers sacks flags carries plays".split(" ").forEach((w, i) => add(w, a[b + i]));
      add("points", a[8] + a[9]); if (a[10] === 5) add("overtime", 2);
      break;
    }
  }
  if (last !== 4) stuck++;
  ticks += k;
}
const per = Object.fromEntries(Object.entries(sum).map(([k, x]) => [k, +(x / games / 2).toFixed(2)]));
console.log("per team per game", per);
console.log("yards a carry", (sum.rush / sum.carries).toFixed(2), " completion %", (100 * sum.comp / sum.att).toFixed(1), " yards an attempt", (sum.pass / sum.att).toFixed(2));
console.log("outcomes a game", Object.fromEntries(Object.entries(outs).map(([k, x]) => [k, +(x / games).toFixed(2)])));
console.log("by call [n, average, caught %]", Object.fromEntries(Object.entries(byCall).map(([k, c]) => [k, [c[0], +(c[1] / c[0]).toFixed(1), Math.round(100 * c[2] / c[0])]])));
console.log("scores", scores.slice(0, 12).map((x) => x.join("-")).join(" "), " unfinished", stuck, " live s/play", (live / (sum.plays || 1)).toFixed(1));
console.log("microseconds a tick", ((performance.now() - t0) * 1000 / ticks).toFixed(1));
