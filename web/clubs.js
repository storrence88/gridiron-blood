// The league. Everything here is made up. Order matches CLUBS in sim/playbook.blood.
export const CLUBS = [
  { city: "Duluth", name: "Icebreakers", tag: "DUL", main: "#0f5c8c", trim: "#f2f7fa", dark: "#0a3550", line: "Quick and steady" },
  { city: "Tulsa", name: "Derricks", tag: "TUL", main: "#23262b", trim: "#f0a92e", dark: "#15171a", line: "Built to run the ball" },
  { city: "Reno", name: "Comets", tag: "REN", main: "#5b2a86", trim: "#ffd84a", dark: "#351850", line: "The fastest team in the league" },
  { city: "Mobile", name: "Ironclads", tag: "MOB", main: "#7a1f2b", trim: "#d9d3c4", dark: "#4a1019", line: "Strong up front, big leg" },
  { city: "Boise", name: "Kestrels", tag: "BOI", main: "#c4511c", trim: "#1d2b45", dark: "#7a2f0d", line: "No weak spots" },
  { city: "Dayton", name: "Flywheels", tag: "DAY", main: "#1f6b4a", trim: "#f4e9c9", dark: "#0f3d29", line: "Slow, strong and precise" },
  { city: "El Paso", name: "Dust Devils", tag: "ELP", main: "#c99a2e", trim: "#5a1f12", dark: "#7d5c12", line: "All speed" },
  { city: "Savannah", name: "Night Herons", tag: "SAV", main: "#1c2f66", trim: "#7fd1c7", dark: "#101b3d", line: "Balanced and disciplined" },
];

// Order matches PLAYS in sim/playbook.blood.
export const OFFENSE = [
  { name: "Freight Inside", kind: "run", note: "Straight ahead behind the center" },
  { name: "Sidewinder", kind: "run", note: "Stretch it wide right" },
  { name: "Lasso Toss", kind: "run", note: "Toss left with a lead back" },
  { name: "Battering Ram", kind: "run", note: "Power off right tackle" },
  { name: "Slow Fuse", kind: "run", note: "Draw from the shotgun" },
  { name: "Burrow", kind: "run", note: "Quarterback sneak, for a yard" },
  { name: "Quick Knives", kind: "pass", note: "Slants, out fast" },
  { name: "Porch Swing", kind: "pass", note: "Curls outside, flats under" },
  { name: "Four Chimneys", kind: "pass", note: "Everybody deep" },
  { name: "Crosscut", kind: "pass", note: "Post over a dig and a drag" },
  { name: "Trapdoor", kind: "pass", note: "Fake the run, throw deep" },
  { name: "Side Porch", kind: "pass", note: "Screen to the halfback" },
  { name: "Floodgate", kind: "pass", note: "Three receivers right" },
  { name: "Kneel", kind: "special", note: "Run out the clock" },
  { name: "Punt", kind: "special", note: "Give it up, far away" },
  { name: "Field goal", kind: "special", note: "Three points" },
];

// Order matches SHELLS in sim/playbook.blood.
export const DEFENSE = [
  { name: "Two Lanterns", note: "Two deep, five under. Safe against most things" },
  { name: "Three Lanterns", note: "Three deep. Good against long throws" },
  { name: "Padlock", note: "Man to man with one deep safety" },
  { name: "Padlock Blitz", note: "Man to man, and a linebacker rushes" },
  { name: "Smoke Blitz", note: "Zone behind a five-man rush" },
  { name: "Stone Wall", note: "Goal line. Stops short runs" },
  { name: "Umbrella", note: "Everyone deep. Protects a late lead" },
];

const FIRST = "Amos Beck Cato Dre Elio Fitz Gus Hollis Ike Jonah Kip Lorne Milo Nash Otis Pax Quill Rafe Silas Tuck Uriah Vance Wes Xavi York Zeke Abel Boone Cruz Dash".split(" ");
const LAST = "Abara Bellweather Castellan Drummond Eastlake Farrow Garrity Holloway Ingram Juarez Kowalczyk Lindqvist Marchetti Nwosu Okafor Pemberton Quigley Rosales Stavros Thackeray Underhill Vandermeer Whitlock Ximenez Yarborough Zielinski Ashdown Brightwell Coppersmith Delacroix Fontaine Greaves Hathaway".split(" ");
const OFF_NUMBERS = [[3, 18], [20, 39], [80, 89], [10, 19], [11, 88], [81, 89], [70, 79], [60, 69], [50, 59], [60, 69], [70, 79]];
const DEF_NUMBERS = [[90, 99], [91, 98], [90, 97], [92, 99], [50, 59], [52, 58], [40, 57], [21, 29], [22, 39], [30, 38], [31, 43]];

/** Two units of eleven for a club, the same every time. */
export function roster(club) {
  let s = club * 7919 + 13;
  const next = (n) => ((s = (s * 1103515245 + 12345) % 2147483648), Math.floor((s / 2147483648) * n));
  const unit = (ranges) => {
    const used = new Set();
    return ranges.map(([lo, hi]) => {
      let number = lo + next(hi - lo + 1);
      while (used.has(number)) number++;
      used.add(number);
      return { number, first: FIRST[next(FIRST.length)], last: LAST[next(LAST.length)], tone: next(6), build: next(100) / 100 };
    });
  };
  return { offense: unit(OFF_NUMBERS), defense: unit(DEF_NUMBERS) };
}
