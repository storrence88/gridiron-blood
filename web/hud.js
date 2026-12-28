// Everything drawn over the field: the score, the call sheet, messages and stats.
import { HEAD, MAN, S, Phase, Kind, Flow, Job, NONE, OUTCOMES, FOULS, stats } from "./sim.js";
import { CLUBS, OFFENSE, DEFENSE, KNEEL, PUNT, KICK, passes } from "./clubs.js";

export const $ = (id) => document.getElementById(id);
const ORD = ["", "1st", "2nd", "3rd", "4th", "OT"];
/** The sections of the call sheet, for each side of the ball. */
const TABS = { offense: [["run", "Runs"], ["pass", "Passes"], ["special", "Kicks and kneel"]], defense: [["zone", "Zone"], ["man", "Man to man"], ["blitz", "Blitz"]] };
export const KEYS = [
  ["Everywhere", [["WASD", "or arrow keys: move"], ["Shift", "sprint"], ["T", "timeout"], ["C", "camera height"], ["P", "pause"], ["M", "sound"]]],
  ["With the ball", [["Space", "snap, then dive"], ["1–5", "throw to that man"], ["Q", "hold for a lob"], ["X", "throw it away"], ["E", "juke"], ["Space E", "tap fast to fight out of a tackle"]]],
  ["Calling a play", [["WASD", "or arrows: pick"], ["Q E", "runs, passes, kicks"], ["Space", "call it"]]],
  ["Option runs", [["E", "keep it, or pitch it"]]],
  ["On defense", [["E", "switch to the nearest man"], ["Space", "dive, or fight off a block"]]],
  ["Kicking", [["A D", "aim"], ["Space", "start, then set power, then accuracy"]]],
  ["Gamepad", [["A", "snap, dive"], ["RT", "sprint"], ["B", "juke, switch"], ["X Y B RB LB", "throw to 1 to 5"], ["LT", "lob"]]],
];

const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
export function fillKeys(box) {
  box.replaceChildren(...KEYS.map(([title, rows]) => { const s = el("section"); s.append(el("h3", title)); for (const [k, t] of rows) { const p = el("p"); p.append(el("kbd", k), t); s.append(p); } return s; }));
}
export const clockText = (s) => { s = Math.ceil(s); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

export function spotText(x, setup) {
  const y = Math.round(x - 10); if (y === 50) return "midfield";
  return y < 50 ? `the ${CLUBS[setup.home].city} ${Math.max(1, y)}` : `the ${CLUBS[setup.away].city} ${Math.max(1, 100 - y)}`;
}
export function downText(v) {
  if (v[S.kind] === Kind.Kickoff) return "Kickoff"; if (v[S.trying]) return "Try";
  const d = v[S.poss] ? -1 : 1, togo = d * (v[S.first] - v[S.los]), goal = v[S.first] >= 109.9 || v[S.first] <= 10.1;
  return `${ORD[v[S.down]]} & ${goal ? "goal" : togo < 0.95 ? "inches" : Math.round(togo)}`;
}

export class Hud {
  constructor(sim) { this.sim = sim; this.cards = []; this.pick = 0; this.last = [12, 0]; this.text = {}; }

  begin(setup, rosters) {
    this.setup = setup; this.rosters = rosters;
    [setup.home, setup.away].forEach((c, i) => { const b = $("bug" + i), k = CLUBS[c]; b.style.setProperty("--c", i ? "#eef0ee" : k.main); b.style.setProperty("--t", i ? k.main : k.trim); b.querySelector("b").textContent = k.tag; });
    if (setup.home === setup.away) $("bug1").querySelector("b").textContent += "2";
    $("bug").hidden = false; $("menu").hidden = true; this.phase = -1;
  }
  end() { for (const id of ["bug", "banner", "hint", "meter", "sheet", "stamina"]) $(id).hidden = true; $("menu").hidden = false; }

  put(id, text) { if (this.text[id] !== text) { this.text[id] = text; $(id).textContent = text; } }

  update(v) {
    const human = v[S.human], phase = v[S.phase], mine = human === v[S.poss];
    for (const i of [0, 1]) {
      const b = $("bug" + i), s = String(v[S.score0 + i]); if (this.text["s" + i] !== s) { this.text["s" + i] = s; b.querySelector("strong").textContent = s; }
      b.classList.toggle("ball", v[S.poss] === i); b.querySelector("i").style.setProperty("--n", v[S.timeouts0 + i]);
    }
    this.put("quarter", ORD[v[S.quarter]]); this.put("clock", clockText(v[S.clock])); this.put("down", phase === Phase.Final ? "Final" : downText(v));
    const pc = Math.max(0, Math.ceil(v[S.playClock])), waiting = phase === Phase.PlayCall || phase === Phase.PreSnap;
    this.put("playclock", waiting ? String(pc) : ""); $("playclock").hidden = !waiting; $("playclock").classList.toggle("low", waiting && pc <= 5);
    if (phase !== this.phase) {
      this.phase = phase;
      $("banner").hidden = phase !== Phase.Dead; if (phase === Phase.Dead) this.announce(v);
      if (phase === Phase.PlayCall && human !== NONE) this.openSheet(v, mine); else $("sheet").hidden = true;
    }
    this.hints(v, human, phase, mine); this.meter(v, phase, mine && human !== NONE);
    const run = phase === Phase.Live && human !== NONE; $("stamina").hidden = !run; if (run) $("stamina").firstElementChild.style.width = v[S.stamina] * 100 + "%";
  }

  /** Is a defender hanging on to the runner? */
  wrapped(v) {
    for (let i = 0; i < 22; i++) if (v[HEAD + i * MAN + 10] === v[S.holder] + 1) return true;
    return false;
  }
  hints(v, human, phase, mine) {
    let h = "";
    if (human === NONE) h = "F:Speed|P:Pause|C:Camera";
    else if (phase === Phase.PlayCall) h = "";
    else if (phase === Phase.PreSnap && v[S.kind] === Kind.Scrimmage) h = mine ? "Space:Snap" + (v[S.running] ? "|T:Timeout" : "") : "WASD:Move your man before the snap";
    else if (phase === Phase.Live && mine && v[S.flow] === Flow.Pocket && passes(v[S.offCall])) h = "1–5:Throw|Q:Hold for a lob|X:Throw it away|WASD:Move";
    else if (phase === Phase.Live && mine && v[S.flow] === Flow.Pocket && OFFENSE[v[S.offCall]].option) h = OFFENSE[v[S.offCall]].option === "keep" ? "E:Keep it|WASD:Then run" : "E:Pitch to the back|WASD:Run|Shift:Sprint";
    else if (phase === Phase.Live && v[S.holder] === v[S.controlled] && v[S.flow] === Flow.Run && this.wrapped(v)) h = "Space:Tap fast to break free";
    else if (phase === Phase.Live && v[S.holder] === v[S.controlled] && v[S.flow] === Flow.Run) h = "WASD:Run|Shift:Sprint|E:Juke|Space:Dive";
    else if (phase === Phase.Live && !mine && v[S.kind] !== Kind.FieldGoal && v[S.flow] !== Flow.Kicked) h = "WASD:Chase|Shift:Sprint|E:Switch|Space:Dive";
    else if (phase === Phase.Dead) h = "Space:Continue";
    if (this.text.hint === h) return; this.text.hint = h; $("hint").hidden = !h;
    $("hint").replaceChildren(...h.split("|").filter(Boolean).map((p) => { const [k, t] = p.split(":"), s = el("span"); s.append(el("kbd", k), t); return s; }));
  }

  meter(v, phase, mine) {
    const show = mine && phase === Phase.PreSnap && v[S.kind] !== Kind.Scrimmage; $("meter").hidden = !show; if (!show) return;
    const st = v[S.meterStage], yards = Math.round((v[S.poss] ? v[S.los] - 10 : 110 - v[S.los]) + 17);
    const what = v[S.kind] === Kind.FieldGoal ? (v[S.trying] ? "Extra point" : `${yards}-yard field goal`) : v[S.kind] === Kind.Punt ? "Punt" : "Kickoff";
    this.put("meterText", `${what}: ${["aim, then press Space", "Space to set the power", "Space when the line is in the green"][Math.min(st, 2)]}`);
    $("power").style.width = (st === 1 ? v[S.meter] : v[S.power]) * 100 + "%"; $("drift").style.left = 50 + (st === 2 ? v[S.meter] : st ? 1 : 1) * 48 + "%";
  }

  // --- the call sheet ---
  openSheet(v, mine) {
    this.mine = mine; this.trying = !!v[S.trying]; $("sheet").hidden = false; $("sheet").className = mine ? "" : "d";
    $("sheetTitle").textContent = mine ? "Your ball" : "Your defense";
    let want = this.last[mine ? 0 : 1]; const togoal = 110 - v[S.los];
    if (mine) want = this.trying ? KICK : v[S.down] === 4 ? (togoal <= 38 ? KICK : PUNT) : want >= KNEEL ? 12 : want;
    this.where = this.trying ? "Two yards out for two, or kick for one" : `${downText(v)} at ${spotText(v[S.los], this.setup)}`;
    const word = this.trying ? "" : this.scouting(v, mine); $("scout").textContent = word; $("scout").hidden = !word;
    this.openTab((mine ? OFFENSE : DEFENSE)[want].kind, want);
  }
  /** What the other coach has picked up on, if anything. */
  scouting(v, mine) {
    const them = "Their coach";
    if (!mine) return v[S.blitzes] > 0.5 ? `${them} expects you to blitz` : v[S.mans] > 0.55 ? `${them} expects man to man` : "";
    const stack = v[S.stack], tilt = v[S.tilt], key = v[S.key];
    if (key) return `${them} is watching ${this.man(v, v[S.poss] * 11 + key)}`;
    if (Math.abs(tilt) > 0.4 && stack > -0.2) return `${them} expects you to run ${tilt > 0 ? "right" : "left"}`;
    return stack > 0.35 ? `${them} is stacking up against the run` : stack < -0.35 ? `${them} is sitting back for the pass` : "";
  }
  /** Shows one section of the call sheet, on a given play or its first one. */
  openTab(kind, want) {
    const list = this.mine ? OFFENSE : DEFENSE, tabs = this.mine ? TABS.offense : TABS.defense; this.tab = kind;
    $("tabs").replaceChildren(...tabs.map(([k, name]) => { const b = el("button", name, "tab " + k + (k === kind ? " on" : "")); b.type = "button"; b.tabIndex = -1; b.onclick = () => this.openTab(k); return b; }));
    this.cards = list.flatMap((p, play) => {
      if (p.kind !== kind) return [];
      const b = el("button", undefined, "card " + p.kind); b.type = "button"; b.play = play; b.note = p.note; b.tabIndex = -1;
      b.append(el("b", play === KICK && this.trying ? "Extra point" : p.name)); const c = document.createElement("canvas"); c.width = 284; c.height = 200; b.append(c); this.draw(c, this.mine, play);
      b.disabled = this.mine && this.trying && (play === KNEEL || play === PUNT); b.onclick = () => this.choose(b); b.onpointerenter = () => this.select(this.cards.indexOf(b)); return [b];
    });
    $("cards").replaceChildren(...this.cards);
    const i = this.cards.findIndex((c) => c.play === want); this.pick = 0; this.select(i >= 0 ? i : this.cards.findIndex((c) => !c.disabled));
  }
  /** Turns to the next section, or the one before. */
  turn(step) { const t = this.mine ? TABS.offense : TABS.defense, i = t.findIndex(([k]) => k === this.tab); this.openTab(t[(i + step + t.length) % t.length][0]); }
  get open() { return !$("sheet").hidden; }
  select(i) {
    const n = this.cards.length; i = (i + n) % n; if (this.cards[i].disabled) return;
    this.pick = i; this.cards.forEach((c, k) => c.classList.toggle("on", k === i)); $("sheetNote").textContent = `${this.where}. ${this.cards[i].note}.`;
    this.cards[i].scrollIntoView({ block: "nearest" });
  }
  move(dx, dy) {
    const w = getComputedStyle($("cards")).gridTemplateColumns.split(" ").length, n = this.cards.length; let i = this.pick + dx + dy * w;
    // Off either end is the next section. Down from a full row reaches a short last one.
    if (dx && (i < 0 || i >= n)) return this.turn(dx);
    if (dy > 0 && i >= n && Math.floor(this.pick / w) < Math.floor((n - 1) / w)) i = n - 1;
    if (i >= 0 && i < n && !this.cards[i].disabled) this.select(i);
  }
  choose(card = this.cards[this.pick]) { if (!card || card.disabled || !this.open) return; this.last[this.mine ? 0 : 1] = card.play; $("sheet").hidden = true; this.onCall?.(card.play); }

  draw(c, offense, play) {
    const g = c.getContext("2d"), W = c.width, H = c.height; g.lineCap = g.lineJoin = "round";
    const deep = offense ? 21 : 27, k = Math.min(W / 46, H / (deep + 9)), X = (r) => W / 2 + r * (W / 47), Y = (u) => H - (offense ? 8.6 : 4) * k - u * k;
    g.strokeStyle = "#14181d22"; g.lineWidth = 2; for (let u = 0; u <= deep; u += 5) { g.beginPath(); g.moveTo(0, Y(u)); g.lineTo(W, Y(u)); g.stroke(); }
    g.strokeStyle = "#14181d"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(W, Y(0)); g.stroke();
    const kick = offense && play > KNEEL; if (kick) {
      g.lineWidth = 7; g.strokeStyle = "#14181d"; const m = W / 2;
      if (play === KICK) { g.beginPath(); g.moveTo(m, 172); g.lineTo(m, 112); g.moveTo(m - 46, 30); g.lineTo(m - 46, 112); g.lineTo(m + 46, 112); g.lineTo(m + 46, 30); g.stroke(); }
      else { g.setLineDash([12, 12]); g.beginPath(); g.moveTo(60, 160); g.quadraticCurveTo(130, -60, 226, 130); g.stroke(); g.setLineDash([]); g.beginPath(); g.ellipse(226, 134, 16, 10, 0.7, 0, 7); g.fillStyle = "#7b3f1d"; g.fill(); }
      return;
    }
    const d = this.sim.diagram(!offense, play), arrow = (x1, y1, x2, y2) => { const a = Math.atan2(y2 - y1, x2 - x1); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 13 * Math.cos(a - 0.5), y2 - 13 * Math.sin(a - 0.5)); g.moveTo(x2, y2); g.lineTo(x2 - 13 * Math.cos(a + 0.5), y2 - 13 * Math.sin(a + 0.5)); g.stroke(); };
    g.lineWidth = 4.5;
    for (const m of d.men) {
      const x = X(m.right), y = Y(m.up);
      if (offense && m.job === Job.Route) {
        g.strokeStyle = "#1f5fa8"; const ax = X(m.a[1]), ay = Y(m.a[0]); let bx = X(m.b[1]), by = Y(m.b[0]);
        if (by < 8) { const t = (ay - 8) / (ay - by); bx = ax + (bx - ax) * t; by = 8; }
        g.beginPath(); g.moveTo(x, y); g.lineTo(ax, ay); g.lineTo(bx, by); g.stroke(); arrow(ax, ay, bx, by);
      } else if (offense && m.job === Job.Carry || ((play === 5 || OFFENSE[play].option === "pitch") && offense && m.job === Job.Quarterback)) {
        g.strokeStyle = "#a8451a"; const lx = X(d.lane), ly = Y(1), ex = X(d.lane * 1.12), ey = Y(8); g.beginPath(); g.moveTo(x, y); g.lineTo(lx, ly); g.lineTo(ex, ey); g.stroke(); arrow(lx, ly, ex, ey);
      } else if (!offense && m.job === Job.Rush) { g.strokeStyle = "#c22f1e"; g.beginPath(); g.moveTo(x, y); g.lineTo(x, Y(-2.6)); g.stroke(); arrow(x, y, x, Y(-2.6)); }
      else if (!offense && m.job === Job.Zone) { const zx = X(m.a[1]), zy = Math.max(13, Y(m.a[0])); g.fillStyle = m.a[0] > 14 ? "#1f5fa833" : "#e0a81d44"; g.beginPath(); g.ellipse(zx, zy, 34, 20, 0, 0, 7); g.fill(); g.strokeStyle = "#14181d55"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(zx, zy); g.stroke(); g.lineWidth = 4.5; }
      else if (!offense && m.job === Job.Man) { g.strokeStyle = "#14181d88"; g.setLineDash([5, 8]); g.beginPath(); g.moveTo(x, y); g.lineTo(x, Y(0.4)); g.stroke(); g.setLineDash([]); }
    }
    for (const m of d.men) {
      const x = X(m.right), y = Math.max(9, Y(m.up)); g.strokeStyle = g.fillStyle = "#14181d"; g.lineWidth = 4;
      if (offense) { g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fillStyle = "#fffef8"; g.fill(); g.stroke(); } else { g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke(); }
    }
  }

  // --- what just happened ---
  man(v, i) { if (i === NONE) return ""; const s = Math.floor(i / 11); return this.rosters[s][s === v[S.poss] ? "offense" : "defense"][i % 11].last; }

  describe(v) {
    const o = OUTCOMES[v[S.outcome]], g = v[S.gain], who = this.man(v, v[S.star]), club = (i) => CLUBS[i ? this.setup.away : this.setup.home].name, side = v[S.endSide];
    const pl = (n) => (Math.abs(n) === 1 ? "1 yard" : `${Math.abs(n)} yards`), gained = g > 0 ? `for ${pl(g)}` : g < 0 ? `for a loss of ${pl(g)}` : "for no gain";
    if (v[S.foul] && v[S.foulAccepted]) return ["Flag: " + FOULS[v[S.foul]].toLowerCase(), `Against the ${club(v[S.foulSide])}${["", ". Five yards", ". Five yards", ". Five yards", ". Ten yards, repeat the down", ". Ball at the spot, first down"][v[S.foul]]}.`, v[S.foulSide] ? 0 : 1];
    const kick = v[S.kind] !== Kind.Scrimmage, act = v[S.caught] ? `${who} catches it` : `${who} runs`, tail = v[S.foul] ? " Penalty declined." : "";
    const first = v[S.wasFirst] ? "First down" : "";
    const t = {
      Tackle: [first || (kick ? "Returned" : g >= 15 ? "Big gain" : g <= 0 ? "Stuffed" : pl(g)), kick ? `${who} brings it back to ${spotText(v[S.los] === 0 ? 60 : this.endX ?? 60, this.setup)}.` : `${act} ${gained}.`],
      OutOfBounds: [first || "Out of bounds", kick ? `${who} steps out.` : `${act} ${gained}.`], Incomplete: ["Incomplete", v[S.star] === NONE ? "Thrown away." : Math.floor(v[S.star] / 11) === v[S.poss] ? `Intended for ${who}.` : `${who} knocks it down.`],
      Touchdown: ["Touchdown", `${who} scores for the ${club(side)}.`], Safety: ["Safety", `Two points for the ${club(1 - side)}.`], Sack: ["Sacked", `${who} gets there, ${gained}.`],
      Interception: ["Intercepted", `${who} picks it off for the ${club(side)}.`], Fumble: ["Fumble", `The ${club(side)} fall on it.`], FieldGoalGood: ["It's good", `${who} makes it. Three points for the ${club(side)}.`], FieldGoalMissed: ["No good", `${who} misses.`],
      Touchback: ["Touchback", `${club(side)} ball.`], FairCatch: ["Fair catch", `${club(side)} ball.`], TryGood: v[S.kind] === Kind.FieldGoal ? ["Extra point is good", ""] : ["Two points", `${who} gets in.`], TryFailed: ["No good", "The try fails."],
      Downs: ["Turnover on downs", `The ${club(1 - v[S.poss])} take over.`], Kneel: ["Kneel", "The clock keeps running."], KickOutOfBounds: ["Out of bounds", `${club(side)} ball.`],
    }[o] ?? ["", ""];
    const mineSide = { Incomplete: 1 - v[S.poss], Sack: 1 - v[S.poss], Downs: 1 - v[S.poss], FieldGoalMissed: 1 - v[S.poss], TryFailed: 1 - v[S.poss], Safety: 1 - side }[o] ?? side;
    return [t[0], t[1] + tail, mineSide];
  }
  announce(v) {
    this.endX = v[S.bx]; const [a, b, side] = this.describe(v), k = CLUBS[side ? this.setup.away : this.setup.home], box = $("banner");
    box.style.setProperty("--b", side ? "#eef0ee" : k.main); box.style.setProperty("--bt", side ? k.main : k.trim);
    box.firstElementChild.textContent = a; box.lastElementChild.textContent = b; box.hidden = !a; this.lastCall = a + ". " + b;
  }

  showStats(v, title) {
    $("pauseTitle").textContent = title; const a = stats(v, 0), b = stats(v, 1), c0 = CLUBS[this.setup.home], c1 = CLUBS[this.setup.away];
    const rows = [["Total yards", (s) => s.rush + s.pass], ["Rushing", (s) => `${s.carries} for ${s.rush}`], ["Passing", (s) => `${s.completions} of ${s.attempts} for ${s.pass}`], ["First downs", (s) => s.firsts], ["Sacks", (s) => s.sacks], ["Turnovers", (s) => s.turnovers], ["Penalties", (s) => s.flags]];
    const line = (tag, cells) => { const r = el("tr"); r.append(...cells.map((x) => el(tag, x))); return r; };
    $("stats").replaceChildren(line("th", [`${c0.name} ${v[S.score0]}`, "", `${c1.name} ${v[S.score1]}`]), ...rows.map(([n, f]) => line("td", [f(a), n, f(b)])));
  }
}
