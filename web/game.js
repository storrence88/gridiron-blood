// Ties it together: input in, sixty ticks a second of Blood, one picture out.
import { loadSim, S, Phase, Kind, CUES, NONE, Button } from "./sim.js";
import { Stage, THROW_KEYS } from "./scene.js";
import { loadPlayer } from "./figures.js";
import { loadStadium } from "./stadium.js";
import { Hud, $, fillKeys } from "./hud.js";
import { CLUBS, roster, passes } from "./clubs.js";
import * as sound from "./sound.js";

const STEP = 1 / 60, SAVE = "gridiron-blood-save-5", PREFS = "gridiron-blood-prefs", MIX = "gridiron-blood-mix";
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
const fail = (e) => { console.error(e); $("fail").hidden = false; $("fail").textContent = "The game couldn't start: " + (e?.message ?? e); };

const down = new Set(); let tapped = 0;
const THROW = Object.fromEntries(THROW_KEYS.map(([k, slot]) => ["Digit" + k, Button.Throw << (slot - 1)]));
const BITS = { Space: Button.Action, ShiftLeft: Button.Sprint, ShiftRight: Button.Sprint, KeyE: Button.Trick, KeyQ: Button.Lob, KeyX: Button.Away, ...THROW };
const PAD_THROW = [[2, "1"], [3, "2"], [1, "3"], [5, "4"], [4, "5"]].map(([b, k]) => [b, THROW["Digit" + k]]);
let padWas = [];

function readInput() {
  let bits = 0, x = 0, y = 0;
  for (const k of down) bits |= BITS[k] ?? 0;
  if (down.has("KeyD") || down.has("ArrowRight")) x++; if (down.has("KeyA") || down.has("ArrowLeft")) x--;
  if (down.has("KeyW") || down.has("ArrowUp")) y++; if (down.has("KeyS") || down.has("ArrowDown")) y--;
  const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (pad) {
    const [ax, ay] = pad.axes; if (Math.hypot(ax, ay) > 0.2) { x = ax; y = -ay; }
    const b = pad.buttons.map((q) => q.pressed || q.value > 0.4), hit = (i) => b[i] && !padWas[i];
    if (b[0]) bits |= Button.Action; if (b[1]) bits |= Button.Trick; if (b[7]) bits |= Button.Sprint; if (b[6]) bits |= Button.Lob;
    for (const [i, t] of PAD_THROW) if (b[i]) bits |= t;
    if (hud.open) { if (hit(4)) hud.turn(-1); if (hit(5)) hud.turn(1); if (hit(14)) hud.move(-1, 0); if (hit(15)) hud.move(1, 0); if (hit(12)) hud.move(0, -1); if (hit(13)) hud.move(0, 1); if (hit(0)) { hud.choose(); hold = true; } }
    if (hit(9)) togglePause(); padWas = b;
  }
  bits |= tapped; tapped = 0;
  // The press that picked a play shouldn't also snap the ball.
  if (hold) { if (bits & Button.Action) bits &= ~Button.Action; else hold = false; }
  if (hud.open) { bits = 0; x = y = 0; }
  // Up is always up the screen, so when the camera is turned around, so is the stick.
  return [bits, x * stage.turn, y * stage.turn];
}

let sim, stage, hud, setup, mode = "menu", now, was, left = 0, seen = 0, speed = 1, hold = false, lastTime = 0, lastPhase = -1;
const choice = { home: 0, away: 3, level: 1, minutes: 3, air: 0, look: 2, ...store.get(PREFS) };

function showChoice() {
  for (const side of [0, 1]) { const c = CLUBS[side ? choice.away : choice.home], box = $("crest" + side); box.style.setProperty("--c", side ? "#eef0ee" : c.main); box.style.setProperty("--t", side ? c.main : c.trim); const mk = (t, s) => { const e = document.createElement(t); e.textContent = s; return e; }; box.replaceChildren(mk("small", side ? "Against" : "You play as"), mk("strong", c.city + " " + c.name), mk("em", c.line)); }
  $("level" + choice.level).checked = true; $("min" + choice.minutes).checked = true; $("air" + choice.air).checked = true; showLook();
}
function showLook() { for (const i of document.querySelectorAll("input[data-look]")) i.checked = +i.value === choice.look; }
function dress() { stage.setClubs(CLUBS[choice.home], CLUBS[choice.away], [roster(choice.home), roster(choice.away)], choice.air); }

/** How far along the game is, from 0 at kickoff to 1 at the end. */
const hour = () => { const m = setup.minutes * 60; return Math.min(1, Math.max(0, (now[S.quarter] - now[S.clock] / m) / 4)); };

function begin(human, saved) {
  setup = saved?.setup ?? { ...choice, human, seed: (Math.random() * 2 ** 31) | 0 };
  Object.assign(choice, { home: setup.home, away: setup.away, air: setup.air ?? 0 }); dress();
  if (!(saved && sim.restore(saved.state))) sim.start(setup);
  sim.read(now); was.set(now); stage.bringWear(saved?.wear); stage.setHour(hour(), true); seen = now[S.cueCount]; left = 0; speed = 1; lastPhase = -1; hold = true; tapped = 0;
  hud.begin(setup, stage.rosters); stage.snapCamera(); sound.wake(); sound.music(false); sound.begin(now); mode = "play"; document.activeElement?.blur();
}
function toMenu() { mode = "menu"; if ($("pause").open) $("pause").close(); hud.end(); $("resume").hidden = !store.get(SAVE); showChoice(); sound.quiet(); sound.music(true); }
function togglePause() {
  if (mode === "play") { mode = "pause"; $("again").hidden = true; $("back").hidden = false; $("keys2").hidden = false; hud.showStats(now, "Paused"); $("pause").showModal(); $("pause").scrollTop = 0; }
  else if (mode === "pause") { mode = "play"; $("pause").close(); down.clear(); hold = true; lastTime = 0; }
}
function finish() {
  mode = "over"; sound.over(now); store.set(SAVE, null); const [a, b] = [now[S.score0], now[S.score1]];
  $("again").hidden = false; $("back").hidden = true; $("keys2").hidden = true;
  hud.showStats(now, a === b ? "Final: a tie" : setup.human === NONE ? "Final" : a > b ? "You win" : "You lose"); $("pause").showModal(); $("pause").scrollTop = 0;
}

function tick(input) {
  [was, now] = [now, was]; sim.tick(...input); sim.read(now);
  for (; seen < now[S.cueCount]; seen++) { const c = CUES[now[S.cues + (seen % 8)]]; if (seen >= now[S.cueCount] - 8) { sound.play(c, now); if (c === "score" || c === "big") { const side = stage.joyful(now); stage.delight(side === NONE ? now[S.poss] : side); } } }
  // The lines meet a moment after the snap.
  if (now[S.phase] === Phase.Live && now[S.kind] === Kind.Scrimmage && now[S.t] >= 0.22 && was[S.t] < 0.22) sound.play("pads", now);
  const p = now[S.phase]; if (p === lastPhase) return; lastPhase = p; sound.turnTo(now);
  if (p === Phase.Dead) { const side = stage.joyful(now); if (side !== NONE) stage.delight(side); }
  if (p === Phase.PlayCall) stage.setHour(hour());
  if (p === Phase.PlayCall || (p === Phase.PreSnap && now[S.kind] !== Kind.Scrimmage)) { stage.regroup(was, now); was.set(now); }
  if (p === Phase.PlayCall || (p === Phase.PreSnap && now[S.kind] === Kind.Kickoff)) { store.set(SAVE, { setup, state: sim.save(), wear: stage.keepWear() }); }
  const mine = setup.human === now[S.poss], call = now[S.offCall];
  stage.showRoutes(p === Phase.PreSnap && mine && now[S.kind] === Kind.Scrimmage && passes(call) ? sim.diagram(false, call) : null, now);
  if (p === Phase.Final) setTimeout(finish, 900);
}

function frame(ms) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ms - (lastTime || ms)) / 1000); lastTime = ms;
  if (mode === "menu") { stage.orbit(dt, now); return; }
  const input = readInput();
  if (mode === "play") {
    left += dt * speed;
    // A tap has to reach a tick even when this frame has none to give it.
    if (left < STEP) tapped |= input[0] & ~(Button.Sprint | Button.Lob);
    while (left >= STEP) { left -= STEP; tick(input); }
  }
  sound.follow(now, was, dt, stage.turn, setup.air ?? 0, mode === "play");
  hud.update(now); stage.pace(dt); stage.render(mode === "play" ? dt * speed : 0, was, now, Math.min(1, left / STEP));
}

addEventListener("keydown", (e) => {
  if (mode === "menu" || mode === "over") return;
  const k = e.code; if (k === "KeyP" || k === "Escape") { e.preventDefault(); if (!e.repeat) togglePause(); return; }
  if (mode !== "play" || e.metaKey || e.ctrlKey) return;
  if (k === "Space" || k.startsWith("Arrow") || k === "Enter") e.preventDefault();
  if (hud.open) { const m = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] }[k]; if (m) hud.move(...m); if ((k === "Space" || k === "Enter") && !e.repeat) { hud.choose(); hold = true; down.add(k); } if (!e.repeat && k === "KeyQ") hud.turn(-1); if (!e.repeat && (k === "KeyE" || k === "Tab")) { e.preventDefault(); hud.turn(1); } if (k === "KeyT" && sim.timeout()) sound.wake(); return; }
  if (!e.repeat) { tapped |= BITS[k] ?? 0; if (k === "KeyC") stage.high = !stage.high; if (k === "KeyT") sim.timeout(); if (k === "KeyF" && setup.human === NONE) speed = speed === 1 ? 4 : 1; if (k === "KeyM") toggleSound(); }
  down.add(k);
});
addEventListener("keyup", (e) => down.delete(e.code));
addEventListener("blur", () => { down.clear(); if (mode === "play" && setup.human !== NONE) togglePause(); });
function toggleSound() { sound.setSound(!sound.isOn()); $("mute").textContent = "Sound: " + (sound.isOn() ? "on" : "off"); }
/** The volume sliders, on the menu and in the pause box, move together. */
function mixers() {
  const all = document.querySelectorAll("input[data-mix]"), saved = store.get(MIX) ?? {};
  for (const k of ["sound", "music"]) if (saved[k] !== undefined) sound.setVolume(k, saved[k]);
  const show = () => { const v = sound.volumes(); for (const i of all) i.value = v[i.dataset.mix] * 100; }; show();
  for (const i of all) i.addEventListener("input", (e) => { e.stopPropagation(); sound.wake(); sound.setVolume(i.dataset.mix, i.value / 100); store.set(MIX, sound.volumes()); show(); });
}
// The band can only strike up once the person has clicked or pressed something.
for (const kind of ["pointerdown", "keydown"]) addEventListener(kind, () => { sound.wake(); if (mode === "menu") sound.music(true); });
$("pause").addEventListener("cancel", (e) => { e.preventDefault(); togglePause(); });

async function boot() {
  fillKeys($("keys")); fillKeys($("keys2")); showChoice(); mixers();
  [sim] = await Promise.all([loadSim(), loadPlayer(), loadStadium()]); hud = new Hud(sim); hud.onCall = (p) => { sim.call(p); sound.play("click"); };
  now = sim.blank(); was = sim.blank();
  await Promise.race([Promise.all(["900 40px 'Big Shoulders Display'", "800 40px Barlow"].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  stage = new Stage($("view")); stage.setLook(choice.look); dress(); sim.start({ ...choice, human: NONE, seed: 5 }); sim.read(now); was.set(now);
  const fit = () => stage.resize(innerWidth, innerHeight); addEventListener("resize", fit); fit(); stage.render(0, was, now, 1);
  for (const b of document.querySelectorAll(".turn")) b.onclick = () => { const k = b.dataset.side === "0" ? "home" : "away", o = k === "home" ? "away" : "home"; do choice[k] = (choice[k] + +b.dataset.step + 8) % 8; while (choice[k] === choice[o]); store.set(PREFS, choice); showChoice(); dress(); stage.render(0, was, now, 1); };
  for (const i of document.querySelectorAll("input[data-look]")) i.addEventListener("change", (e) => { e.stopPropagation(); choice.look = +i.value; store.set(PREFS, choice); showLook(); stage.setLook(choice.look); stage.render(0, was, now, 1); });
  $("setup").addEventListener("change", (e) => { if (!e.target.name) return; choice[e.target.name] = +e.target.value; store.set(PREFS, choice); if (e.target.name === "air") { dress(); stage.render(0, was, now, 1); } });
  $("setup").addEventListener("submit", (e) => { e.preventDefault(); begin(0); });
  $("watch").onclick = () => begin(NONE); $("resume").onclick = () => begin(0, store.get(SAVE));
  $("back").onclick = togglePause; $("quit").onclick = toMenu; $("mute").onclick = toggleSound; $("again").onclick = () => { $("pause").close(); begin(setup.human); };
  $("resume").hidden = !store.get(SAVE); $("play").disabled = $("watch").disabled = false; $("play").textContent = "Kick off";
  globalThis.gridiron = { sim, sound, get view() { return now; }, get mode() { return mode; }, hud, stage };
  requestAnimationFrame(frame); sound.prepare();
}
boot().catch(fail);
