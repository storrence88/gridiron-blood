# Gridiron Blood

An original 11-on-11 football game for one person against the computer. The football
is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly.
The browser draws it with [three.js](https://threejs.org). Every team, player, play
and sound is made up for this game.

## Run it

You need Blood 0.0.24, Clang 16 or newer, `wasm-ld`, and Python 3 for a local web server.

```sh
./build.sh                               # check, test, lint, compile, fill dist/
python3 -m http.server -d dist 8000      # then open http://localhost:8000
```

`./build.sh --fast` skips the checks. three.js 0.187.0 is included in `web/three/`. The fonts load from the web.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Move | WASD or arrows | Left stick |
| Snap, dive, kick meter | Space | A |
| Sprint | Shift | RT |
| Throw to receiver 1 to 5 | 1 to 5 | X, Y, B, RB, LB |
| Lob (hold while throwing) | Q | LT |
| Throw it away | X | |
| Juke, or switch defender | E | B |
| Timeout, camera, pause, sound | T, C, P, M | Start pauses |

On defense, let go of the stick and the computer plays your man's assignment.

## Where things are

| Path | What's there |
|---|---|
| `sim/types.blood` | The game state, in yards and seconds |
| `sim/playbook.blood` | Plays, formations, routes, defenses, player and club ratings |
| `sim/lineup.blood` | Where men line up, and their jobs at the snap |
| `sim/mind.blood` | What each man wants to do this instant |
| `sim/action.blood` | Movement, blocking, tackling, passing, kicking |
| `sim/coach.blood` | The computer's play calls and quarterback reads |
| `sim/rules.blood` | Downs, clock, scoring, penalties |
| `sim/api.blood` | The functions the page calls |
| `web/` | Drawing, sound, menus and input |
| `tools/season.mjs` | Computer against computer, with averages, for balance |
| `tools/pilot.mjs` | A scripted person against the computer, for fairness and hangs |

The state is one flat struct that the page owns and passes in by pointer. The game
runs 60 ticks a second from a seed, so the same seed and buttons replay the same game.

Enum order in `sim/types.blood` is mirrored in `sim/codes.blood` and `web/sim.js`, and
the lists in `web/clubs.js` follow `PLAYS`, `SHELLS` and `CLUBS`. Change them together.

## House rules

Teams don't switch ends between quarters, so you always attack up the screen. Penalties
are accepted or declined automatically. Overtime is sudden death. There are no onside
kicks, blocked kicks or injuries.
