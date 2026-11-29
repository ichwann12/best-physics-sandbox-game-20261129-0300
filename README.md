# Tumbleworks — a physics sandbox game

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![make.fun · rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ichwann12/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![make.fun · reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ichwann12/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Tumbleworks** is an original 2D physics sandbox that runs entirely offline in a desktop browser. It ships its own tiny verlet particle/constraint physics engine (points, distance constraints, circle and ground collision — no libraries), so beams flex and snap, towers topple, balls bounce, and carts roll, fly, or fall apart depending on how well you built them.

## Play

Serve `game/` with any static server and open `game/index.html`:

```sh
cd game && python3 -m http.server 8080
```

Build with the mouse: drag to place wood beams, steel beams, springs and ropes (grid snap, `R` rotates the ghost), click to drop wheels, balloons, rockets, weight blocks and balls. Drop a wheel, balloon or rocket close to a beam and it ties itself on — build carts, cranes, and flying machines. `SPACE` ignites rockets, `P` pauses, `S` is slow motion, `G` flips gravity, `E` erases, `Ctrl+Z` undoes.

## Modes

- **Free Play** — no budget, no goal: build anything and watch it tumble.
- **Bridge the Gap** — span a chasm so the cart rolls across to the flag (budget 12).
- **Topple the Tower** — knock the golden block off its perch with 6 parts.
- **Fly the Cart** — tie balloons and rockets to the cart and reach the high flag (budget 10).

Each challenge rates your build with 1–3 stars: fewer parts, more stars.

## How it is built

All original code, art and sounds; every sound is synthesized with WebAudio (thuds, snaps, chimes — no audio files), every texture is drawn on canvas (wood grain, steel rivets, rope), and the game makes no network requests.

- `game/src/physics.js` — the verlet engine: points, constraints, collision, stepping
- `game/src/parts.js` — part definitions and behaviours (beam snap, rocket thrust, balloon lift, spring)
- `game/src/levels.js` — the three challenges plus free play, with goals and star rules
- `game/src/render.js` — canvas drawing: materials, effects, particles, screen shake
- `game/src/input.js` — mouse/keyboard build controls, snap, rotate, erase, undo
- `game/src/audio.js` — WebAudio synth sounds
- `game/src/shots.js` — deterministic screenshot scenes built by the game's own code
- `game/src/main.js` — game loop, modes, UI wiring, `?shot=` presets
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`

## License

MIT — see [LICENSE](LICENSE).
