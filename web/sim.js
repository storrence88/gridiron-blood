// Loads the Blood simulation and reads its view. All the football is in there.
import { WASM } from "./sim.wasm.js";

export const Phase = { PlayCall: 0, PreSnap: 1, Live: 2, Dead: 3, Final: 4 };
export const Kind = { Scrimmage: 0, Kickoff: 1, Punt: 2, FieldGoal: 3 };
export const Flow = { Pocket: 0, Run: 1, Air: 2, Kicked: 3 };
export const Job = { Idle: 0, Quarterback: 1, Carry: 2, Block: 3, Route: 4, Rush: 5, Man: 6, Zone: 7, Return: 8, Cover: 9 };
export const OUTCOMES = ["Nothing", "Tackle", "OutOfBounds", "Incomplete", "Touchdown", "Safety", "Sack", "Interception", "Fumble", "FieldGoalGood", "FieldGoalMissed", "Touchback", "FairCatch", "TryGood", "TryFailed", "Downs", "Kneel", "DeadBallFoul", "KickOutOfBounds"];
export const FOULS = ["", "False start", "Delay of game", "Offside", "Holding", "Pass interference"];
export const CUES = ["", "snap", "throw", "catch", "hit", "whistle", "kick", "score", "flag", "big", "handoff", "juke"];
export const Button = { Action: 1, Sprint: 2, Trick: 4, Throw: 8, Lob: 256, Away: 512 };
export const NONE = 99, HEAD = 80, MAN = 11, WIDTH = 53.33, MID = 26.665;
/** The size of the first save this version can still read. */
const OLDEST = 6248;
const STATS = ["rush", "pass", "attempts", "completions", "firsts", "turnovers", "sacks", "flags", "carries", "plays"];

export async function loadSim() {
  const bytes = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
  const e = (await WebAssembly.instantiate(bytes, {})).instance.exports;
  e.__wasm_call_ctors?.();
  const size = e.gb_game_size(), len = e.gb_view_len();
  const game = e.blood_alloc(size, 16) >>> 0, spare = e.blood_alloc(size, 16) >>> 0;
  const out = e.blood_alloc(len * 8, 16) >>> 0;
  const view = () => new Float64Array(e.memory.buffer, out, len);
  return {
    start: (o) => e.gb_start(game, o.seed, o.human, o.level, o.minutes, o.home, o.away),
    tick: (buttons, x, y) => e.gb_tick(game, buttons, x, y),
    call: (play) => e.gb_call(game, play),
    timeout: () => e.gb_timeout(game) === 1,
    /** Copies the current state into `into`, an array of `len` numbers. */
    read(into) { e.gb_view(game, out, len); into.set(view()); return into; },
    blank: () => new Float64Array(len),
    diagram(defense, play) {
      e.gb_diagram(spare, defense ? 1 : 0, play, out, 88);
      const v = view();
      const lane = e.gb_lane(play);
      return { lane, men: Array.from({ length: 11 }, (_, i) => ({ up: v[i * 8], right: v[i * 8 + 1], job: v[i * 8 + 2], a: [v[i * 8 + 3], v[i * 8 + 4]], b: [v[i * 8 + 5], v[i * 8 + 6]], who: v[i * 8 + 7] })) };
    },
    save: () => btoa(String.fromCharCode(...new Uint8Array(e.memory.buffer, game, size))),
    restore(text) {
      const b = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      // A game saved by an older version is shorter. What it lacks starts at zero, which means "nothing yet".
      if (b.length > size || b.length < OLDEST) return false;
      const to = new Uint8Array(e.memory.buffer, game, size); to.fill(0); to.set(b);
      return true;
    },
  };
}

export const stats = (v, side) => Object.fromEntries(STATS.map((k, i) => [k, v[58 + side * 10 + i]]));

/** Names for the header of a view, so nothing else needs the offsets. */
export const S = {
  phase: 0, kind: 1, flow: 2, outcome: 3, foul: 4, next: 5, t: 6, poss: 7, score0: 8, score1: 9, quarter: 10, clock: 11,
  playClock: 12, running: 13, down: 14, los: 15, first: 16, spotY: 17, trying: 18, offCall: 19, defCall: 20, offReady: 21,
  defReady: 22, controlled: 23, gain: 24, star: 25, wasFirst: 26, endSide: 27, foulSide: 28, foulAccepted: 29, meterStage: 30,
  meter: 31, power: 32, aim: 33, stamina: 34, timeouts0: 35, timeouts1: 36, bx: 37, by: 38, bz: 39, bvx: 40, bvy: 41, bvz: 42,
  tx: 43, ty: 44, holder: 45, target: 46, cueCount: 47, cues: 48, caught: 56, thrown: 57, flowT: 78, human: 79,
  // After the 22 men: how the computer coach leans, and how often the person blitzes or plays man to man.
  stack: 322, tilt: 323, key: 324, blitzes: 325, mans: 326,
};
