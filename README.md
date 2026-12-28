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
| Keep it, or pitch it, on an option run | E | B |
| Fight out of a tackle (tap fast) | Space or E | A or B |
| Change section on the call sheet | Q, E | LB, RB |
| Timeout, camera, pause, sound | T, C, P, M | Start pauses |

The camera sits behind the offense on every scrimmage play, whoever has the ball, and the stick
always follows the screen. On defense a yellow arrow marks your man. Let go of the stick and the computer plays your man's assignment.

## Where things are

| Path | What's there |
|---|---|
| `sim/types.blood` | The game state, in yards and seconds |
| `sim/playbook.blood` | Plays, formations, routes, defenses, player and club ratings |
| `sim/lineup.blood` | Where men line up, and their jobs at the snap |
| `sim/mind.blood` | What each man wants to do this instant |
| `sim/action.blood` | Movement, blocking, tackling, passing, kicking |
| `sim/coach.blood` | The computer's play calls, clock management and quarterback reads |
| `sim/matchups.blood` | What each play gains against each defense, measured by `tools/scout.mjs` |
| `sim/rules.blood` | Downs, clock, scoring, penalties |
| `sim/api.blood` | The functions the page calls |
| `web/` | Drawing, sound, menus and input |
| `web/uniform.js`, `web/figures.js` | Uniforms, skin and gear for each man, and how his moves blend |
| `web/weather.js` | The four skies: afternoon, night, rain and snow, and what each looks like by the end of the game. They change the look, not the football |
| `web/light.js` | The sun, the floodlights and their shadows, haze, and the reflection in a wet field |
| `web/wear.js` | Torn grass, dirty uniforms, tracks in snow and the bits that fly up |
| `web/life.js` | The crowd, sidelines, chain crew and flags |
| `web/sound.js` | Mixes the crowd, field and music, and picks what to play from the state |
| `web/turf.js`, `web/lens.js` | The grass with its paint, wear and wet, and what happens to the finished picture: contact shade, motion blur, soft backgrounds, glow and color |
| `art/` | Blender scripts for the players, their moves, the ball and the stadium, with the `.blend` files they make |
| `tools/season.mjs` | Computer against computer, with averages, for balance |
| `tools/scout.mjs` | Runs every play against every defense and writes `sim/matchups.blood` |
| `tools/pilot.mjs` | A scripted person against the computer, for fairness and hangs |

The state is one flat struct that the page owns and passes in by pointer. The game
runs 60 ticks a second from a seed, so the same seed and buttons replay the same game.

Blocking lives in `grapple` in `sim/action.blood`. Two men who lock up push in surges, work around
each other, and break apart with a swim, a rip or one of them on his back. The page only draws what
the view says: whom a man is locked with, how fast he's winning and which move ended it.

A tackle starts as a hit in `tackles` and becomes a hold in `wrap`. Each man who holds on drains the
runner's `fight`, which falls faster with help. The runner drags them for extra yards until it runs out,
or breaks loose. In `sim/mind.blood`, `pursue` sends defenders to where the runner will be, and `edge`
picks the widest free man to stay outside of him.

The computer's coach keeps a `Book` on each side: what it has called, by down and distance, with recent
calls counting most. It weighs that against the matchup table, so a play you lean on brings the defense that
stops it. The call sheet says when that's happening. After changing how plays work, build, run
`node tools/scout.mjs`, and build again so the table is right.

In `web/figures.js`, `swivel` points a man's hips where he's going and `plant` keeps a foot where it landed
until the stride picks it up, so nobody slides.

The Graphics setting picks a row of `LOOKS` in `web/scene.js`. If the computer can't keep up, `pace` steps
down from there by itself. `web/light.js` and the shaders lean on the exact text of three.js 0.187, and the
page says so at startup if a newer three.js changes it.

New fields go at the end of `Game`, and zero has to mean "nothing yet". That way older saved games still load.

Enum order in `sim/types.blood` is mirrored in `sim/codes.blood` and `web/sim.js`, and
the lists in `web/clubs.js` follow `PLAYS`, `SHELLS` and `CLUBS`. Change them together.

## The Blender models

Open `art/player.blend` or `art/stadium.blend` in Blender 5.3 to look around. The scripts are the
source, though: a rebuild overwrites the `.blend` files, so make lasting changes in `art/player.py`
(the body), `art/moves.py` (every move, posed by hips, feet and hands), `art/stadium.py` or `art/people.py` (coaches,
photographers and the chain crew).

```sh
pip install bpy==5.3.1                   # Blender as a Python 3.13 module
art/build.sh && ./build.sh               # models, then the game
```

The sounds and music are made from scratch by `art/sound.py`, which needs `numpy`, `scipy` and `ffmpeg`.
Run it with a name such as `music` to redo only those. Loop lengths are repeated in `web/sound.js`.

`./build.sh` alone uses the finished models in `art/out/`, so you only need Blender to change them.
The page paints each uniform itself, on the layout listed near the top of `art/player.py`.

## House rules

Teams don't switch ends between quarters. The offense always attacks up the screen. Penalties
are accepted or declined automatically. Overtime is sudden death. There are no onside
kicks, blocked kicks or injuries.
