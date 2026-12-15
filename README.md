# Grand Theft Avocado

A single-player 3D driving sandbox for desktop and mobile browsers, set around Tajrish in northern Tehran. Start on Shariati Street with 1,250,000 IRR and follow the yellow route to earn 500,000 IRR at each checkpoint. The route loops through Tajrish Square, Valiasr Street, Darband Street and Shariati Street. Press H or tap Pause for the district map.

## Run locally

Play in a hardware-accelerated browser with WebGL 2. Phones and tablets need multi-touch support for simultaneous steering and acceleration. Local development requires Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. All gameplay runs in the browser. The static files need an HTTP server because the game loads a JSON road dataset.

## Touch controls

Play in portrait or landscape. Swipe the scene to look around. Tap Pause for the map, sound and car recovery.

- **Driving** — Steer with the left stick while holding Gas. Hold Brake to stop and reverse, or use Drift for the handbrake. Tap Exit at low speed.
- **On foot** — Move with the stick and push to the edge to sprint. Tap Swap to switch blasters. Hold Fire and drag to aim while firing. Tap Enter near a car.

## Keyboard and mouse

| Input | Action |
| --- | --- |
| W / S | Accelerate and reverse, or walk forward and back |
| A / D | Steer or sidestep |
| Space | Handbrake |
| F | Exit at low speed or enter a nearby vehicle |
| Left Shift | Sprint on foot |
| Right mouse drag | Look around and aim |
| 1 / 2 | Select Pulse or Nova on foot |
| Left click | Fire on foot |
| R | Recover in the original car on Shariati Street |
| M | Toggle sound |
| H / Escape | Map, controls, save reset and pause |

## Gameplay and saves

The lime bar shows player health and the blue bar shows vehicle condition while driving. Collisions and combat can raise the wanted level. Police pressure builds up to five stars. Stay clear of patrols and avoid new incidents to let stars decay. Local storage keeps checkpoint progress, the rial balance and destroyed scenery for this browser origin. Open Save data in the pause menu to reset them.

The HUD, checkpoint rewards and pause menu show Iranian rials with English digits and the IRR currency code. Existing saves automatically receive 1,000 game rials per old currency unit once, preserving the number of checkpoints earned.

## Build and test

```sh
npm run build
npm test
node tools/mobile.mjs
node tools/pedestrians.mjs
node tools/shadows.mjs
node tools/fades.mjs
npm run preview
```

The build runs the TypeScript checker and creates a static site in `dist/`. The large JavaScript chunk includes the Rapier WebAssembly runtime. The smoke test uses installed Google Chrome with Playwright, starts a temporary Vite preview under a project subpath, and checks driving, changing modes, wanted stars, pause, recovery, destruction, reload and reset. It uses an isolated profile.

The mobile test uses Chrome touch emulation against the production build in portrait and landscape. The pedestrian, shadow and fade tests use temporary Vite development servers to check sidewalk clearance, shadow alignment through turns, and spawn and recovery transitions.

## GitHub Pages

[Play the live game](https://mkay1375.github.io/grand-theft-avocado/) · [Deployment history](https://github.com/mkay1375/grand-theft-avocado/actions/workflows/deploy.yml)

Every push to `main` triggers [Deploy game](.github/workflows/deploy.yml). GitHub Actions installs the locked dependencies with Node.js 24, type-checks and builds the game, then publishes only `dist/` to GitHub Pages. Keep the Pages source set to **GitHub Actions**. The workflow can also be started manually on `main`.

Commit source changes from the project root and push to `main`. Generated files in `dist/` and local releases stay out of Git. After deployment, run `npm test -- --live` and `node tools/mobile.mjs --live` to check the published game in fresh Chrome profiles.

## World and limits

The playable area measures roughly 2.55 × 2.49 km. Roads use 4,207 segments from OpenStreetMap in approximate local meters. The traffic graph uses one-way tags when present. The yellow route uses a bidirectional game graph and is unsuitable for real navigation. Dense junctions can still lead to traffic jams. The flat terrain, skyline, facades, buildings, signage, vehicles and characters are procedural. The game uses a fixed 60 Hz simulation, Rapier collisions with simplified planar steering, and nearby actors. Destruction uses damage thresholds, animated collapse and temporary debris. Roads, the ground and background stay intact.

Vehicle contact shadows stay level as the chassis leans. The renderer aligns sunlight to the shadow map grid to reduce shimmer during turns. On devices with a coarse primary pointer, it caps the drawing buffer at 800,000 pixels and uses a 1024 × 1024 shadow map. Portrait mode widens the camera view.

- `src/main.ts` runs the game loop, physics, input, AI, audio, HUD and saves. The scene fades in on arrival and recovery while controls stay active.
- `src/mobile.ts` handles simultaneous touches, stick movement and context-sensitive buttons.
- `src/fades.ts` fades pedestrians, traffic, patrols and their shadows in at spawn and out as they move into the distance.
- `src/city.ts` batches roads, street furniture, buildings and foliage into visible districts.
- `src/art.ts` generates textures, mountain scenery and the sky.
- `src/models.ts` constructs original vehicles and characters.
- `src/routes.ts` builds the road graph and calculates routes.
- `src/sidewalks.ts` finds walkable stretches beside the roads, excluding junctions and scenery. Pedestrians turn back at the ends of these stretches.

## Credits and data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived street database in [public/roads.json](public/roads.json) is provided under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each segment stores start X/Z, end X/Z, game road width, street label and a one-way flag. Rebuild with `node tools/roads.mjs path/to/map.json` using an OSM JSON extract with bounds 51.415,35.791,51.444,35.814. Reset stored damage when changing the map or procedural generation order.

Third-party notices for Three.js, Rapier and the bundled Inter, Barlow Condensed and Vazirmatn fonts are in [public/licenses.txt](public/licenses.txt).
