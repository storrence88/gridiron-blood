// Plays every offensive call against every defense and writes what happened to sim/matchups.blood,
// which is what the computer coach knows about which calls beat which.
// Usage: node tools/scout.mjs [plays a pairing]   (then ./build.sh)
import { readFileSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
const PLAYS = 28, SHELLS = 13, reps = +(process.argv[2] ?? 200);

if (isMainThread) {
  const n = Math.min(availableParallelism(), 4), rows = [];
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { k, n, reps } });
    w.on("message", ([play, row]) => { rows[play] = row; }).on("error", fail).on("exit", done);
  })));
  const table = (name, what, i) => `/// ${what}\npub const ${name}: [[i32; ${SHELLS}]; ${PLAYS}] = [\n${rows.map((r) => `    [${r.map((c) => c[i]).join(", ")}],`).join("\n")}\n]\n`;
  writeFileSync(new URL("../sim/matchups.blood", import.meta.url), `namespace gridiron

// Written by tools/scout.mjs. Don't edit it: run the tool again after changing how plays work.
// Rows follow PLAYS and columns follow SHELLS, from ${reps} plays each.

${table("WORTH", "Tenths of a yard a call is worth: the average gain, counting a long one as 25 and a lost ball as 40 the other way.", 0)}
${table("SHORT_OF", "How many in a hundred gain at least three yards.", 1)}
${table("LONG_OF", "How many in a hundred gain at least ten.", 2)}`);
  const mean = (r, i) => r.reduce((a, c) => a + c[i], 0) / SHELLS;
  rows.forEach((r, p) => console.log(String(p).padStart(2), "worth", (mean(r, 0) / 10).toFixed(1), "3+", mean(r, 1).toFixed(0), "10+", mean(r, 2).toFixed(0), " by defense", r.map((c) => (c[0] / 10).toFixed(1)).join(" ")));
} else {
  const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL("../dist/sim.wasm", import.meta.url))), {}).exports;
  e.__wasm_call_ctors?.();
  const g = e.blood_alloc(e.gb_game_size(), 16) >>> 0, out = e.blood_alloc(24, 16) >>> 0;
  for (let play = workerData.k; play < PLAYS; play += workerData.n) {
    const row = [];
    for (let shell = 0; shell < SHELLS; shell++) {
      let worth = 0, three = 0, ten = 0, n = 0;
      for (let s = 1; n < workerData.reps; s++) {
        e.gb_scout(g, s * 7919 + play * 131 + shell, play, shell, out, 3);
        const [gain, lost, flagged] = new Float64Array(e.memory.buffer, out, 3);
        if (flagged) continue;
        n++; worth += lost ? -40 : Math.min(gain, 25); three += !lost && gain >= 3; ten += !lost && gain >= 10;
      }
      row.push([Math.round(worth / n * 10), Math.round(three / n * 100), Math.round(ten / n * 100)]);
    }
    parentPort.postMessage([play, row]);
  }
}
