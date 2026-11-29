# DOCKYARD — Rig, Lift & Topple

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/albar30/dockyard-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/albar30/dockyard-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

A harbour physics sandbox game — an entry for make.fun's
**best physics sandbox game** bounty. Build beam bridges across the water
gap, rig the gantry crane to lift containers, swing the wrecking ball at the
container tower, and fire the cannon at the barge target.

## Play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and open
http://localhost:8080). No network, no build step — every file the game
loads lives under `game/`.

- **Tools (toolbar, keys 1–0):** Steel Beam, Wood Plank, Crate, Ball, Rope,
  Crane Hook, Wrecking Ball, Cannon, Eraser, Grab.
- **Crane:** `A`/`D` move the trolley, `W`/`S` raise and lower the hook,
  `Space` grabs or releases a crate or container.
- **Other keys:** `P` pause, `G` toggle gravity (earth/moon), `R` reset.
- **Budget:** steel pays for beams, planks, crates, balls and ropes. Erasing
  a part refunds a little steel.

## Challenges (verified in-game)

1. **Span the Gap** — bridge the water gap so a crate rolls from the left
   quay to the right quay.
2. **Topple the Tower** — bring the three-container tower down.
3. **Cargo Drop** — land a crate inside the target painted on the barge.
4. **Lift Test** — hold a load on the crane hook clear of the quay for
   2 seconds (shown live in the HUD).

Beams blush from steel grey to red as their strain climbs, so you can see a
structure about to fail and rebuild it stronger before it snaps.

## How it works

A custom Verlet physics engine (`game/src/physics.js`): particles joined by
breakable beams and ropes, colliding with quay segments, each other and the
water. Crates, containers, the barge and the wrecking ball are all bodies
built from the same particles and constraints, so anything the player builds
and anything that breaks follows the same rules. The game is split into
one-job files: `physics.js` (engine), `world.js` (the yard), `tools.js`
(toolbar and budget), `input.js` (mouse and keyboard), `render.js`
(drawing), `challenges.js` (verified goals), `shots.js` (scripted
screenshot scenes) and `main.js` (wiring and loop).

Screenshots are real renders of the game running its scripted scenes
(`?shot=build`, `?shot=collapse`, `?shot=launch`, seeded).

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `/output/dossier.json` with the kit's vendored
`vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.
