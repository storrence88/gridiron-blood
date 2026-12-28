// Plays the sounds made by art/sound.py, and makes the crowd and the band follow the game.
import { S, Phase, Kind, Flow, OUTCOMES, NONE, HEAD, MAN, MID } from "./sim.js";

const LOOPS = { crowd_murmur: 11, crowd_roar: 9, chant_defense: 4, chant_hey: 3.68, rain: 7, wind: 11, music_theme: 77.142 };
const HOME = 0, bufs = {}, volume = { sound: 0.8, music: 0.6 };
let ctx, out, buses, on = true, loading, bed, theme, wantTheme = false, song, chant;

/** Starts the audio. A browser only allows it after a click or a key. */
export function wake() {
  if (ctx) { if (ctx.state !== "running") ctx.resume(); return; }
  try { ctx = new AudioContext({ latencyHint: "interactive" }); } catch { return; }
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 8; limit.attack.value = 0.003; limit.release.value = 0.2; limit.connect(ctx.destination);
  out = ctx.createGain(); out.gain.value = on ? 1 : 0; out.connect(limit);
  buses = Object.fromEntries(["field", "crowd", "music"].map((n) => { const g = ctx.createGain(); g.connect(out); return [n, g]; })); level();
  prepare();
}
/** Unpacks the sounds, a few at a time. This doesn't need a click, so the page does it while the person is on the menu. */
export function prepare() {
  return loading ??= import("./sounds.js").then(async ({ SOUNDS }) => {
    const desk = new OfflineAudioContext(2, 1, 44100), left = Object.entries(SOUNDS).sort((a, b) => a[1].length - b[1].length);
    const work = async () => { for (let next; (next = left.shift());) { bufs[next[0]] = await desk.decodeAudioData(Uint8Array.from(atob(next[1]), (c) => c.charCodeAt(0)).buffer); if (next[0] === "music_theme" && wantTheme) music(true); } };
    await Promise.all([work(), work(), work()]);
  }).catch((e) => console.error("Sound:", e));
}
const level = () => { if (!buses) return; const t = ctx.currentTime, s = volume.sound ** 1.6 * 1.5; buses.field.gain.setTargetAtTime(s, t, 0.03); buses.crowd.gain.setTargetAtTime(s, t, 0.03); buses.music.gain.setTargetAtTime(volume.music ** 1.6 * 1.6, t, 0.03); };
export const setVolume = (what, v) => { volume[what] = v; level(); };
export const volumes = () => ({ ...volume });
export const setSound = (v) => { on = v; if (out) out.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.05); };
export const isOn = () => on;

/** Plays one sound once. Returns a handle that can fade it out. */
function one(name, gain = 1, { bus = "field", pan = 0, when = 0, rate = 1, loop = false, rise = 0 } = {}) {
  const buffer = bufs[name]; if (!ctx || !buffer) return null;
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(), t = ctx.currentTime + when;
  s.buffer = buffer; s.playbackRate.value = rate; p.pan.value = Math.max(-1, Math.min(1, pan)); if (rise) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + rise); } else g.gain.value = gain;
  // A loop has a tenth of a second to spare at each end, because an mp3 doesn't start or stop cleanly.
  if (loop) { s.loop = true; s.loopStart = 0.13; s.loopEnd = 0.13 + LOOPS[name]; }
  s.connect(g).connect(p).connect(buses[bus]); s.start(t, loop ? 0.13 : 0);
  return { name, gain: g.gain, ends: loop ? Infinity : t + buffer.duration, stop(fade = 0.4) { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); s.stop(ctx.currentTime + fade * 1.6); } };
}
const some = (name, n) => `${name}_${1 + Math.floor(Math.random() * n)}`, vary = (d = 0.06) => 1 + (Math.random() * 2 - 1) * d;

/** The menu's march. */
export function music(play) {
  wantTheme = play; if (!play) { theme?.stop(0.8); theme = null; return; }
  quiet(); if (!theme) theme = one("music_theme", 0.8, { bus: "music", loop: true, rise: 0.3 });
}
/** Starts a tune from the band. A new one replaces the last. */
function strike(name, gain = 1, when = 0) { song?.stop(0.3); song = one(name, gain, { bus: "music", when }); }
function start(name, gain) { if (chant?.name === name) return; chant?.stop(0.5); chant = one(name, gain, { bus: "crowd", loop: true, rise: 0.8 }); }
function hush(fade = 0.5) { chant?.stop(fade); chant = null; if (song && ctx.currentTime < song.ends) song.stop(fade); song = null; }
/** Everything that belongs to a game stops. */
export function quiet() { if (!ctx) return; hush(); for (const b of Object.values(bed ?? {})) b?.stop(0.6); bed = null; }

const mind = { heat: 0, roll: 0, quarter: 1, foot: 0, side: 0, strain: 0, shove: 0 };
export function begin(v) { Object.assign(mind, { heat: 0, roll: 0, quarter: v[S.quarter], strain: 0 }); }
const across = (v, y) => ((y - MID) / 34) * mind.side;

/** Something the simulation says just happened. */
export function play(cue, v) {
  if (!ctx) return; const pan = v ? across(v, v[S.by]) : 0;
  switch (cue) {
    case "snap": one("snap", 0.8, { pan, rate: vary() }); one("shout_hut", 0.8, { pan, rate: vary(0.05) }); break;
    case "pads": one(some("clash", 2), 0.85, { pan: pan * 0.5, rate: vary() }); break;
    case "throw": one("throw", 0.8, { pan, rate: vary() }); break;
    case "catch": one("catch", 1, { pan, rate: vary() }); break;
    case "hit": {
      const h = v[S.holder], fast = h === NONE ? 4 : v[HEAD + h * MAN + 3], big = fast > 6.2 || Math.random() < 0.15; one(big ? some("hit", 2).replace(/\d/, (d) => +d + 2) : some("hit", 2), big ? 1 : 0.85, { pan, rate: vary(0.09) });
      if (big && fast > 7.4) one("crowd_ooh", 0.55, { bus: "crowd", when: 0.12, rate: vary(0.03) }); break;
    }
    case "whistle": { const what = OUTCOMES[v[S.outcome]], long = what === "Touchdown" || what === "Safety" || v[S.clock] <= 0; one(v[S.phase] === Phase.Dead && v[S.foul] ? "whistle_flag" : long ? "whistle_long" : "whistle_short", 0.6, { when: 0.12, pan: pan * 0.5 }); break; }
    case "kick": one("kick", 1, { pan, rate: vary(0.03) }); break;
    case "handoff": one("handoff", 0.9, { pan, rate: vary() }); break;
    case "juke": one("juke", 0.9, { pan, rate: vary() }); break;
    case "click": one("handoff", 0.6, { rate: 1.5 }); break;
  }
}

const cheer = (g, when = 0.1) => one("crowd_cheer", g, { bus: "crowd", when, rate: vary(0.03) }), groan = (g, when = 0.1) => one("crowd_groan", g, { bus: "crowd", when, rate: vary(0.03) });

/** The stands and the band answer the end of a play. The crowd is the home side's, and it isn't neutral. */
function answer(v) {
  const what = OUTCOMES[v[S.outcome]], poss = v[S.poss], star = v[S.star] === NONE ? v[S.endSide] : v[S.star] < 11 ? 0 : 1, gain = v[S.gain], ours = poss === HOME, kick = v[S.kind] !== Kind.Scrimmage;
  if (v[S.foul] && v[S.foulAccepted]) { if (v[S.foulSide] === HOME) one("crowd_boo", 0.9, { bus: "crowd", when: 0.4 }); else cheer(0.45, 0.4); return; }
  if (what === "Touchdown") { if (star === HOME) { cheer(1.15, 0); cheer(0.8, 1.6); strike("music_touchdown", 1, 0.7); mind.roll += 2; } else { groan(1, 0); strike("music_away", 0.8, 0.9); mind.roll = 0; } return; }
  if (what === "Interception" || what === "Fumble" || what === "Safety" || what === "Downs" || what === "Sack") {
    const good = what === "Interception" || what === "Fumble" ? v[S.endSide] === HOME : !ours; if (what === "Fumble" && v[S.endSide] === poss) return;
    if (good) { cheer(what === "Sack" ? 0.8 : 1); if (what !== "Sack") strike("music_big", 0.9, 0.5); } else { groan(what === "Sack" ? 0.6 : 0.95); mind.roll = 0; } return;
  }
  if (what === "FieldGoalGood" || what === "TryGood") { if (ours) { cheer(what === "TryGood" ? 0.5 : 0.85); if (what !== "TryGood") strike("music_big", 0.85, 0.6); } else groan(0.4); return; }
  if (what === "FieldGoalMissed" || what === "TryFailed") { if (ours) groan(0.9); else cheer(0.85); return; }
  if (kick) return;
  if (ours) {
    if (gain >= 20) { cheer(1); strike("music_big", 0.9, 0.4); mind.roll++; } else if (v[S.wasFirst]) { cheer(0.45 + Math.min(0.3, gain * 0.02)); mind.roll++; } else if (v[S.down] === 3) { groan(0.7); mind.roll = 0; }
    else if (what === "Incomplete" && Math.abs(v[S.tx] - v[S.los]) > 18) one("crowd_ooh", 0.7, { bus: "crowd" }); else if (gain >= 7) cheer(0.3);
  } else if (gain >= 20) groan(0.8); else if (!v[S.wasFirst] && v[S.down] === 3) cheer(0.85); else if (gain < 0) cheer(0.4);
}

/** What the band and the stands do between plays. */
function between(v) {
  const theirs = v[S.poss] !== HOME, late = v[S.down] >= 3 && theirs && !v[S.trying] && v[S.kind] === Kind.Scrimmage, busy = song && ctx.currentTime < song.ends - 0.6;
  if (v[S.quarter] !== mind.quarter) { mind.quarter = v[S.quarter]; strike("music_cadence", 0.85, 0.4); return; }
  if (late) { start("chant_defense", 0.8); if (!busy && v[S.down] === 3) strike("music_third", 0.7, 0.2); }
  else if (!theirs && mind.roll >= 2 && !v[S.trying]) { start("chant_hey", 0.7); mind.roll = 0; }
  else if (!busy && Math.random() < 0.3) strike(some("music_huddle", 3), 0.65, 0.5);
}

/** Once a frame: how loud the stands are, the runner's feet, the pushing and shoving. */
export function follow(v, was, dt, turn, air, playing) {
  if (!ctx || !bufs.crowd_roar) return; const phase = v[S.phase], live = phase === Phase.Live, theirs = v[S.poss] !== HOME, flow = v[S.flow], scrim = v[S.kind] === Kind.Scrimmage; mind.side = turn;
  bed ??= { murmur: one("crowd_murmur", 0, { bus: "crowd", loop: true }), roar: one("crowd_roar", 0, { bus: "crowd", loop: true }), air: air === 2 ? one("rain", 0.9, { bus: "field", loop: true, rise: 1 }) : air === 3 ? one("wind", 0.9, { bus: "field", loop: true, rise: 1 }) : null };
  const at = theirs ? -1 : 1, past = (v[S.bx] - v[S.los]) * at, togo = theirs ? v[S.bx] - 10 : 110 - v[S.bx], close = v[S.quarter] >= 4 && Math.abs(v[S.score0] - v[S.score1]) <= 8 ? 0.12 : 0;
  let want = 0.06 + close;
  if (!live && scrim && phase < Phase.Live) want = theirs ? 0.12 + close + (v[S.down] >= 3 ? 0.3 : 0) + (phase === Phase.PreSnap ? 0.1 : 0) : 0.04;
  if (live && !scrim) want = 0.25;
  if (live && scrim) {
    const holder = v[S.holder], mine = holder === NONE ? !theirs : holder < 11;
    if (flow === Flow.Air) want = 0.3 + Math.min(0.25, Math.abs(v[S.tx] - v[S.los]) * 0.01);
    else if (flow === Flow.Run) want = mine ? 0.18 + Math.max(0, Math.min(0.75, (theirs ? 8 : past) * 0.035)) + (togo < 20 && !theirs ? 0.15 : 0) : 0.14;
    else want = 0.16 + close + Math.min(0.2, v[S.t] * 0.04);
  }
  // It gets louder quicker than it settles down.
  mind.heat += (want - mind.heat) * Math.min(1, dt * (want > mind.heat ? 3.2 : 0.9)); const t = ctx.currentTime, calm = playing ? 1 : 0.35;
  bed.murmur?.gain.setTargetAtTime((0.75 - mind.heat * 0.4) * calm, t, 0.1); bed.roar?.gain.setTargetAtTime(mind.heat * 1.05 * calm, t, 0.1);
  if (!playing || dt <= 0) return;
  // Feet, for whoever has the ball.
  const h = v[S.holder];
  if (live && h !== NONE) { const b = HEAD + h * MAN, speed = v[b + 3]; mind.foot += dt * (speed > 1.5 ? 1.4 + speed * 0.36 : 0); if (mind.foot > 1) { mind.foot = 0; one(some("step", 2), Math.min(1, speed * 0.1), { pan: across(v, v[b + 1]), rate: vary(0.12) }); } }
  // Linemen keep at it for as long as they're locked up.
  if (live && scrim) { let n = 0; for (let i = 0; i < 11; i++) if (v[HEAD + i * MAN + 5]) n++; mind.strain += dt * n * 0.35 * Math.random(); if (mind.strain > 1) { mind.strain = 0; one(some("struggle", 2), 0.4 + Math.random() * 0.3, { pan: across(v, v[S.spotY]) + Math.random() * 0.5 - 0.25, rate: vary(0.12) }); } }
  if (phase === Phase.PreSnap && scrim && v[S.t] >= 0.85 && was[S.t] < 0.85) one("shout_set", 0.7, { pan: across(v, v[S.spotY]), rate: vary(0.05) });
}

/** The game moved on to a new phase. */
export function turnTo(v) {
  if (!ctx) return; const p = v[S.phase];
  if (p === Phase.Live) hush(0.35); else if (p === Phase.Dead) answer(v); else if (p === Phase.PlayCall || (p === Phase.PreSnap && v[S.kind] === Kind.Kickoff)) between(v);
}
/** The last whistle. */
export function over(v) { hush(); const d = v[S.score0] - v[S.score1]; if (d > 0) { cheer(1.15, 0); cheer(0.9, 1.8); } else groan(0.9, 0); strike(d > 0 ? "music_won" : "music_lost", 1, 0.8); }

/** For tests: what's loaded and playing. */
export const state = () => ({ loaded: Object.keys(bufs).length, heat: mind.heat, song: song?.name, chant: chant?.name, theme: !!theme, running: ctx?.state });
