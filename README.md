# emberwick-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/valen-build/emberwick-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/valen-build/emberwick-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Emberwick** is an original maze game for the desktop browser. You are Wick, a living candle
flame, sinking through six lightless floors of a warren to reach the Dawn Door on each one.

![Emberwick: the flame finds the Dawn Door on The Kiln](screenshots/1-cover.jpg)

- **You see only what your flame lights.** Sight is cast tile by tile and stops at stone; every
  tile you have seen stays on the map, so the map fills as you go (corner minimap, full map on `M`).
- **Every step burns wax**, and less wax means a smaller light. Wax waits in dead ends, so exploring
  one costs wax to win wax. Run dry and the flame is snuffed: a spark is lost, the clock takes
  +15 s, and you rekindle at the last gate you opened.
- **Timed and counted.** The floor clock, the run clock, and your steps against par (the fewest
  steps that clear the floor) are always on screen. Each floor earns up to three stars, and your
  best times are kept.
- **Floors that get harder for a reason.** The Cellar teaches the light; Root Tunnels hands you a
  pick; Drip Galleries bars the way with rune gates; Echo Halls opens loops for shades to drift
  through; Hollow Deep links far dead ends with mirror pools; The Kiln has all of it with the least light.
- **Tools that change the route.** The pick (`E`) breaks the wall you face; the flare (`F`) maps a
  wide circle through the stone and scatters shades; chalk (`C` or right-click) marks a choice;
  rune keys open their gates; mirror pools carry you across the warren.
- **Dead ends you can feel coming.** Pockets that lead nowhere hang with cobwebs, thickest at
  the back wall, and they show before your flame reaches the end.

All art is drawn in code on a canvas, and every sound is synthesised live with Web Audio. There
are no image, sound or font files, no libraries, and no network requests.

## Controls

| Key | Does |
| --- | --- |
| Arrows / WASD | glide one tile; hold to keep going |
| Click a mapped tile (in the world or on the map) | walk there by the known way |
| `E` | pick: break the thin wall you face |
| `F` | flare: map the dark around you, scatter shades |
| `C` / right-click | chalk mark |
| `M` / Tab | full map |
| `P` / Esc | pause |
| `N` (title) | new warren seed |
| `Q` | sound on or off |

## Run it

```sh
node serve.ts            # then open http://localhost:8080
# or serve game/ with any static file server; ?seed=1234 fixes the warren
```

The entry program copies the game and its screenshots to the output folder and writes the dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How it is built

`game/src/`, one job per file:

- `config.js`: floors, tunables, palette
- `rng.js`: seeded randomness
- `maze-generator.js`: growing-tree carving, braiding, cobweb pockets
- `pathfinding.js`: BFS, chokepoints, click-to-walk routes
- `floor-builder.js`: entrance, Dawn Door, gates and keys, wax, pools, par
- `floor-state.js`: the rules in play
- `fog-of-war.js`: sight and the mapped tiles
- `shades.js`: the hunters
- `run-stats.js`: stars, totals, records
- `render-maze.js`, `render-hud.js`, `render-screens.js`, `map-view.js`: drawing
- `particles.js`, `audio.js`, `input.js`, `main.js`: effects, sound, controls, the loop
- `shots.js`: the screenshot scenes, played forward by an autopilot with the real rules

`node tools/take-shots.mjs` retakes the screenshots in headless Chrome, and
`node tools/playtest.mjs` plays the live game with real key and mouse events.

---

<sub>Entered on [make.fun](https://make.fun/?ref=r8ja31m7&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
