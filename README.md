# Starlight Cartographer

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/blacksky2301/starlight-cartographer/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/blacksky2301/starlight-cartographer/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

A 2D canvas space exploration game for the [make.fun bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200): pilot the survey ship **Kestrel** through the Veyla Reach, chart six uncharted worlds, and dock home at Solace Anchorage before the 8:00 survey window closes.

## How to play

- **WASD / arrow keys** — thrust (the ship drifts, so fly like it matters)
- **Click** — set an autopilot waypoint; the Kestrel flies there and brakes itself in
- **Hold E** — survey a planet in range (4 seconds to chart it)
- **P** — pause · **R** — restart · **M** — mute

The Veyla Chart (top right) maps the whole Reach — star, flare ring, belt, every world, home and the Kestrel — so each route is a decision you can see. Chart all 6 planets, then dock at the station at docking speed. Watch your fuel (thrust drinks, idling sips), your hull (the star's flare burns, the asteroid belt bites), and the clock. Each survey logs a discovery and banks cargo: Ignis Ore, Tideglass Pearls, Spire Alloy, Bloom Spores, Frostmere Ice, Ring Shards.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network: `game/` is plain static files and all art and sound are generated in code (canvas + WebAudio).

## Layout

- `game/index.html` — the page, one canvas
- `game/src/data.js` — the Veyla Reach: star, station, six planets, pods, belt, balance
- `game/src/sim.js` — the simulation: physics, autopilot, survey, fuel/hull, win/lose
- `game/src/render.js` — everything drawn: space, planets, ship, HUD, log, overlays
- `game/src/audio.js` — synthesised WebAudio: drone, thrust rumble, survey blips
- `game/src/game.js` — input, the fixed-step loop, deterministic screenshot states
- `main.ts` — the hand-in program (Node 22): copies `game/` and the screenshots named in `shots.json` to `/output` and writes `dossier.json`
- `screenshots/` — four real renders of the game (cover, title, surveying, mission complete)

## License

MIT — see [LICENSE](LICENSE).
