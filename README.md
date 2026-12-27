# Grand Theft Avocado

A single-player 3D driving sandbox built with Babylon.js for desktop and mobile browsers, set across all 22 districts of Tehran. Start on Shariati Street with 2,500,000 Toman and follow the yellow route to earn 1,000,000 Toman at each checkpoint. The first four stops are Tajrish Square, Valiasr Street, Darband Street and Shariati Street. The circuit continues through Sadr, Imam Ali, Ajudaniyeh, Jamshidieh, Qeytarieh, Darband Square, Velenjak, Evin and Parkway. From Parkway the route visits one checkpoint in each of the 22 districts and loops back to Tajrish. Press H or tap Pause for the city map. The numbered circles identify districts, the green arrow shows your position and the yellow line leads to the next stop. Choose North map for a closer look when the car and the route are both in the original area.

## Map and fast travel

Press H or Escape, or tap Pause. Drag the map or swipe sideways with two fingers on a trackpad to pan. Zoom with vertical scrolling, a pinch or the + and − buttons. Center on player zooms to your location. Fit whole map restores the full view. With the map focused, use the arrow keys to pan, + and − to zoom, Home to fit and Enter to mark the center.

Click or tap a location to set a waypoint on the nearest connected street. Mark another spot to replace it. The cyan route appears on the pause map and radar. Resume to follow it on foot or by car. Reach the waypoint or choose Clear to return to the yellow checkpoint route.

Choose Fast travel to arrive on a clear stretch of road near your waypoint in your current car or on foot. Cancel or resume during loading to stay where you are. Travel costs nothing and keeps your health, vehicle condition and wanted level. To earn a checkpoint reward you still need to cover the final stretch yourself.

Use the four shortcuts below the map to start on the upper deck of Sadr or inside Niayesh, Tohid or Resalat Tunnel. On the detailed map, green marks bridges and ramps, dashed purple marks underground roads and orange marks footbridges. Ordinary waypoint pins and checkpoint rewards remain at street level. At Sadr and Parkway the stops have moved to a ramp entrance and the street below the bridge respectively. Existing checkpoint indices are unchanged.

Follow the ramp to change levels. You can also leave a parked car on a deck or in a tunnel and walk back to it. Approach a pedestrian bridge on foot from the bottom of its stairs. The orange paths include Tabiat Bridge.

## Run locally

Play in a hardware-accelerated browser with WebGL 2. Phones and tablets need multi-touch support for simultaneous steering and acceleration. Local development requires Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. All gameplay runs in the browser. The static files need an HTTP server for the road dataset, HDR sky lighting, materials and glTF models. Only the optional live radio uses an external service.

## Install the game

Open the [live game](https://mkay1375.github.io/grand-theft-avocado/) and choose **Install game** in the pause menu when your browser offers it. You can also use the browser's install command. On iPhone and iPad, use **Share → Add to Home Screen** in Safari.

The installed app opens in its own window. Keep an internet connection to load the game and stream Tehran as you travel. If you launch offline, reconnect and choose **Try again**.

## Full screen and camera

Choose **Full screen** in the pause menu or press **G** during play. Move the mouse to look around without holding a button or hitting the edge of the screen. The map and radio dial release the cursor while open. Press **G** again to leave full screen.

If you see **Click to lock mouse**, click the game to recapture the mouse. That click won't fire your weapon. If the browser blocks pointer lock, hold the right mouse button and drag to look around.

Choose **Close**, **Normal** or **Far** under **Camera distance** in the pause menu, or press **V** to cycle while playing. The same choice applies on foot and in a vehicle. The browser remembers it between visits. Aiming still brings the camera over your shoulder.

## Touch controls

Play in portrait or landscape. Swipe the scene to look around. Tap Pause for the map, sound and car recovery.

- **Driving** — Steer with the left stick while holding Gas. Hold Nitro to accelerate with boost and steer with your other thumb. Hold Brake to stop and reverse, or use Drift for the handbrake. Tap or hold Horn to clear the way. Tap Exit at low speed. If the car overturns, wait for it to stop and tap Flip.
- **Services** — Tap the offer near a shop or garage. Tap the first aid kit on foot to use it.
- **On foot** — Move with the stick and push to the edge to sprint. Tap Swap to switch pistols. Hold Fire and drag to aim while firing. Tap Enter near a car.

## Keyboard, mouse and trackpad

Swipe with two fingers over the game to look around without clicking. While driving, the camera eases back behind the car after you stop swiping. On foot, your aim stays where you left it.

| Input | Action |
| --- | --- |
| W / S | Accelerate and reverse, or walk forward and back |
| A / D | Steer or sidestep |
| Space | Handbrake |
| B | Tap or hold the horn while driving |
| F | Exit at low speed, enter a nearby vehicle or flip a stopped car upright |
| Shift | Hold with W for nitro while driving. Left Shift sprints on foot. |
| G | Enter or leave full screen |
| V | Cycle camera distance |
| Mouse movement in full screen | Look around |
| Two-finger swipe or right mouse drag | Look around and aim |
| 1 / 2 | Select Pulse or Nova on foot |
| Left click | Fire on foot |
| E | Buy at a shop on foot or repair a stopped car at a garage |
| Q | Tap to change radio stations or hold to choose while driving. Use a first aid kit on foot. |
| R | Recover in the original car on Shariati Street |
| M | Toggle sound |
| H / Escape | Map, graphics, controls, save reset and pause |

## Nitro

Hold **Shift + W** in any car or hold **Nitro** on touch screens. The touch button also applies gas. Blue exhaust flames, a rush of air and a wider camera view accompany the boost. Nitro adds 60% to engine thrust and raises the speed limit from 187 to 234 km/h. The car, slope and available road still determine the speed you can reach. Braking, drifting and jumping interrupt the boost.

The blue meter under the speedometer holds five seconds of boost. Release the control after emptying the tank to use it again. A full recharge takes 20 seconds of game time, even on foot. Changing cars and recovering keep the same charge. Drift with the handbrake at speed to recharge four times as fast. Pass close alongside moving traffic in the same direction without contact to earn another 10% of the tank.

## Live car radio

Tap Q in a car to cycle through Ava, Payam, Javan, Tehran, Saba, Varzesh, Iran, Quran and Off. Hold Q to slow the drive and open the wheel. Point at a station or use the arrow keys, then release Q to tune in. Escape cancels. You can also click or tap the radio icon and choose a station. The center button turns the radio off.

The radio starts off. Your browser remembers the last selection and waits for input before playing it on a later visit. When you get out, the sound comes from the parked car and fades as you walk away. Muting, pausing or leaving earshot stops streaming.

The browser connects directly to [Sepehr](https://sepehrtv.ir/live) for the selected station. Live audio uses internet data and depends on the broadcaster's availability in your region. If a station is unavailable, you can keep driving, pick another station or select it again to retry.

## Tehran dialogue

Honk near traffic, pass close to a pedestrian, bring a damaged car to a garage or walk past a bakery to hear Persian dialogue. Nearby voices follow the camera and fade with distance. Police chatter follows pursuits. The radio dips while someone speaks. **M** or **Sound off** mutes dialogue along with the other game sounds.

The 150 lines in [the recording sheet](dialogue/tehran-fa-IR.csv) were synthesized with Gemini 3.8 Flash TTS. The game requests one local MP3 when a line is chosen. No dialogue audio downloads at launch. A standalone file uses its line ID. Each of the six conversations uses its shared ID prefix and combines the turns in order. The 130 mono files in `public/voices/` total about 1.53 MB at 24 kHz and 40 kbps.

## Day and night

A full day takes 20 minutes of game time. The sun rises in the east at 06:00 and sets in the west at 18:00. At dusk the shop displays, apartment windows and streetlights brighten, and the car you drive lights up the road. Pausing stops the clock. The radio dial slows it along with the rest of the simulation.

Each session starts in the early afternoon. Append `?hour=17.5` to the URL to start just before sunset, or `?hour=0` for midnight. The hour can be any number from 0 up to 24 exclusive. It only sets the starting time and never changes the save.

## Graphics settings

Press H or Escape, or tap Pause, then open **Graphics**. **Show FPS** toggles the frame counter immediately. To switch quality, choose a preset and select **Apply & restart**. The drive restarts at Shariati Street with your saved progress. Resetting game data leaves graphics preferences intact.

| Quality | Pixel limit | Sun shadow map | Scenery range |
| --- | ---: | --- | ---: |
| Low | 450,000 | Contact shadows only | 200 m |
| Medium | 1,000,000 | 1024 × 1024 | 300 m |
| High | 2,350,000 | 2048 × 2048 | 390 m |

**Auto** is the default. It starts with Medium effects and changes the 3D resolution, scenery range and model detail one step at a time. Three consecutive seconds below 30 FPS lower detail. Six above 55 FPS raise it. On coarse-pointer devices Auto tops out at Medium detail and 800,000 pixels. These are limits on the drawing buffer. The map, touch controls and HUD keep their normal size.

If the game struggles to start, select **Restart with Low graphics** on the loading screen. You can also append `?quality=low` to the game URL. The URL accepts `auto`, `low`, `medium` and `high`, overriding the saved choice until you remove it or apply another preset.

## Gameplay and saves

Pulse is a compact pistol with a quick follow-up shot. Nova has a longer slide, heavier recoil and more damage per hit. Drag or swipe with two fingers to bring the camera over your shoulder. The crosshair shows where you're aiming, but cover in front of the barrel can block a shot. The camera settles back after firing.

Honk to make nearby civilian drivers give you room and pedestrians run away along their sidewalks. Nearby pedestrians scream as they start to flee. Drivers need space to pull aside or back up. Parked cars stay put and police keep pursuing. Honking works with sound off and never adds wanted stars.

The lime bar shows player health and the blue bar shows vehicle condition while driving. Both hold 200 HP at full strength. Pedestrians, traffic and police have 100 HP. Driving into a pedestrian is fatal to the pedestrian, including in reverse. A fresh car starts at full strength. If you hit or shoot a car before taking it, it keeps that damage. Getting in or out preserves the health percentage. After 10 seconds without taking damage, the player heals 10 HP per second up to 60 HP. Cars need repairs.

At zero HP, a car explodes once, throwing off sparks and two wheels. The smoke clears in a few seconds. The blast leaves nearby people, vehicles and scenery unharmed.

Use the radar to find nearby services. Approach a storefront from the street and press E or tap the offer.

| Radar | Service | Cost |
| --- | --- | --- |
| Orange cup | Walk to a juice bar for an avocado shake that restores up to 60 HP. | 400,000 Toman |
| Green cross | Buy one first aid kit at a pharmacy. Use it later on foot to restore up to 100 HP. | 600,000 Toman |
| Blue wrench | Lose any wanted stars and stop by a garage for a three-second repair. Pay only when it finishes. | Up to 2,000,000 Toman, proportional to damage |

After a wreck or knockout, you respawn on foot at full health outside the nearest accessible pharmacy. Your original car is parked nearby when there is room. If no pharmacy is available, you respawn near where you went down. The fee is 500,000 Toman or your remaining balance, whichever is less.

Manual recovery returns you to Shariati Street in the original car. If you or your car need healing or repairs, it costs 2,000,000 Toman or your remaining balance, whichever is less.

Crashing into cars or destroying scenery in a collision still causes damage but leaves your wanted level unchanged.

Stealing a vehicle, firing a shot or hitting a pedestrian raises your wanted level up to five stars. Police track your position for 10 seconds after each crime. After that, only patrols within 50 meters can track you. Keep clear of patrols and avoid new crimes to lose stars. The stars disappear when your wanted level reaches zero.

Local storage keeps your active waypoint, checkpoint progress, your balance, your first aid kit and destroyed scenery for this browser origin. Open Save data in the pause menu to reset them.

One checkpoint pays for a shake and a first aid kit. Two cover a full repair. Garage quotes round up to the next 10,000 tomans.

Older saves keep the same number of checkpoint rewards, including partial rewards. On first load, the game converts every 500,000 rials (or 500 original units) to 1,000,000 tomans to match the new payout.

The green percentage under the speedometer shows the local grade in the direction of travel. Positive values indicate a climb. At rest it reads the slope ahead, and in reverse it reads the slope behind. A 6% climb gains 6 m per 100 horizontal metres. Gravity affects acceleration, coasting and braking. A stopped car holds its position.

Carry speed over a crest to jump. Slow passes and dips keep the tyres on the road. Once all four wheels lift, the car keeps its momentum. Steering, throttle and braking have no effect until a tyre touches down. The same rules apply to traffic and patrol cars. Each tyre loads the suspension as it touches down. A rear-first landing tips the nose down, and a banked landing rolls the car toward the slope. Steering, braking and drive return over about a tenth of a second as the wheels regain contact.

The first contact gives a single thump. Tyres closing faster on the road make a louder, deeper sound and kick up dust around the player’s car. The chase camera follows a small part of the spring movement unless the system requests reduced motion. The springs absorb a hard landing and settle without kicking the car back into the air.

A hard glancing collision or an uneven landing at speed can tip a car onto its side or roof. A stronger hit can carry it all the way back onto its wheels. Steering, braking and boost stop working while it tumbles. Once an overturned car stops sliding, press **F** or tap **Flip** to right it in place for free. Damage, money and wanted level stay the same. If there is too little room, use **Recover** from the pause menu to return to Shariati Street at the usual recovery cost.

The Airtime meter fills one segment for every tenth of a second with all four wheels off the ground. Stay airborne for at least 0.3 seconds to earn 20,000 tomans per complete tenth, counting from takeoff. A half-second jump pays 100,000 tomans. Each jump tops out at 600,000 tomans after three seconds. The bonus goes into your saved balance when you land. Wrecking the car, recovering or using fast travel mid-jump cancels it.

## Build and test

```sh
npm run build
npm test
node tools/health.mjs
node tools/servicePoints.mjs
node tools/services.mjs
node tools/loading.mjs
node tools/curves.mjs
node tools/suspension.mjs
node tools/rollover.mjs
node tools/rideCamera.mjs
node tools/pacing.mjs
node tools/view.mjs
node tools/network.mjs
node tools/blocks.mjs
node tools/routing.mjs
node tools/districts.mjs
node tools/cityData.mjs
node tools/cityRouter.mjs
node tools/localTraffic.mjs
node tools/streaming.mjs
node tools/travel.mjs
node tools/map.mjs
node tools/tehranDrive.mjs
node tools/structuresCheck.mjs
node tools/levelClearance.mjs
node tools/levelDrive.mjs
node tools/mobile.mjs
node tools/radio.mjs
node tools/horn.mjs
node tools/dialogue.mjs
node tools/nitro.mjs
node tools/police.mjs
node tools/pedestrians.mjs
node tools/shadows.mjs
node tools/solar.mjs
node tools/fades.mjs
node tools/destruction.mjs
node tools/gunfire.mjs
node tools/visuals.mjs
node tools/quality.mjs
node tools/graphics.mjs
node tools/drive.mjs
node tools/drive.mjs --quality low
node tools/drive.mjs --mobile
node tools/architecture.mjs
node tools/icons.mjs
node tools/footprints.mjs
node tools/footprintPhysics.mjs
node tools/footprintRendering.mjs
node tools/mapBuildings.mjs
node tools/mappedFront.mjs
node tools/mappedSigns.mjs
node tools/shopViews.mjs
node tools/finishes.mjs
node tools/finishes.mjs --mobile
npm run preview
```

The build runs the TypeScript checker and creates a static site in `dist/`. The large JavaScript chunk includes the Rapier WebAssembly runtime. The smoke test uses installed Google Chrome with Playwright, starts a temporary Vite preview under a project subpath, and checks driving, changing modes, wanted stars, pause, recovery, destruction, reload and reset. It uses an isolated profile.

The curve, suspension and camera tests cover steady climbs, crests, dips, individual tyre contact, mirrored banks, uphill landings, grip recovery, hard landings, spring settling and terrain seams. The rollover test uses Rapier collisions to check head-on and glancing impacts, side and roof landings, a full rotation and keyboard and touch recovery. Add `--screenshots` to save desktop and touch views in `releases/verification/`. The pacing test drives over a grade change on Shariati Street at a simulated 120 Hz and checks the rendered tyres, cabin and camera between 60 Hz physics ticks. It also checks uneven display intervals, an airborne pass over a second Shariati crest, mid-air controls, landing compression and recovery during the jump. It verifies the Airtime meter, minimum and maximum bonuses, and a single saved payout on landing.

The view test checks the production site under the GitHub Pages subpath with a temporary Chrome profile. It verifies installability, offline launch and retry, full screen with and without pointer lock, menu interaction and camera preference persistence.

Production builds append a per-file content hash (`?v=…`) to model, texture, lighting and startup map URLs. The loading screen, game and download links share the same versions. Replacing a file changes its URL on the next build. Unchanged files keep their URLs. Street and terrain pages use the shared map edition. Each building page has its own content hash.

The loading test delays required files and simulates a failed download before a reload. The progress bar reflects completed map, model, physics and rendering work. It reaches 100% when the scene is playable. Additional traffic downloads in the background.

The mobile test uses Chrome touch emulation against the production build in portrait and landscape. The horn test checks traffic clearance, pedestrian screams, keyboard input and audio levels using the browser's offline audio renderer. The police test checks collision penalties, pursuit range, tracking time and wanted level decay. The pedestrian, shadow and fade tests use temporary Vite development servers to check sidewalk clearance, shadow alignment through turns, and spawn and recovery transitions.

The gunfire test checks both pistols, recoil, shot timing, mute and pause, cover, terrain impacts, and the reuse of smoke, flashes, sparks and casings.

The destruction test runs in desktop and touch browser contexts. It checks impact direction, original materials, collider removal, geometry reuse, and the number of active pieces during repeated collapses. It also checks vehicle explosions, visible flames, effect reuse and cleanup. The fades test also verifies wheel detachment and recovery.

The visuals test checks sky coverage from the horizon to overhead, metallic paint across all detail levels, eight traffic variants, steering and wheel rotation, braking and reverse lamps, the seated driver, gait transitions, foot shadows, character detail switching, building and roof streaming, the two original Tajrish landmarks, destruction and stable save IDs. The drive test measures nine seconds of acceleration in the production build at 1280 × 720, with a 2.2 second warmup. It reports the drawing buffer dimensions and browser frame intervals in milliseconds. Use `--quality low`, `--quality medium`, `--quality high` or `--quality auto` to compare presets on the same device. To compare against an earlier production build on the same GPU, run `node tools/drive.mjs --compare path/to/previous/dist`. It alternates the starting order over three pairs and reports medians for loading time, FPS, frame intervals, long frames and V8 heap usage. Heap usage excludes GPU and native allocations. Use a physical phone for mobile performance measurements.

To compare builds under CPU throttling, run `node tools/drive.mjs --mobile --quality low --cpu-rate 4 --compare path/to/previous/dist`. Chrome applies the fourfold CPU slowdown after warmup. The test uses a mobile viewport and touch input with the host GPU.

The solar test checks the orbit, pause, sky brightness, city lighting and headlight contribution on Low, Medium and High. To measure the cycle against a previous build on a fixed preset, run `node tools/drive.mjs --quality medium --cycle --compare path/to/previous/dist`. This rotates the order of the baseline, afternoon and midnight drives for three rounds. Add `--uncapped` to request that Chrome disable the frame limit and GPU vsync. Check the reported renderer and frame intervals before interpreting small differences near a display cap.

Add `--mobile` to the drive test to exercise the touch rendering path at 844 × 390 with a scale factor of two. It records transferred decimal MB at the Ready event and after driving, checks that the initial transfer stays under 40 MB and rejects premature district art requests. The finishes test checks a 200 MB build budget, both texture inventories, and GPU texture retention across fast travel. Use `--screenshots` to save views in `releases/streets/`.

The network, blocks and routing tests check the shipped OSM network, park coverage, lot clearance, route search and graph connectivity. The district test samples elevations and grades along five roads, checks the rendered asphalt and nearby collisions, and verifies that destroyed buildings stay gone after leaving an area and reloading.

The city checks validate the complete tile inventory, matching elevation samples at seams, connected checkpoints and the packed routing graph. The streaming test simulates missing, corrupt and late responses and checks cache eviction. The travel test checks safe placement near all 35 stops and interrupted downloads. The map test exercises desktop and touch input, waypoint saves, route changes, trip cancellation and travel by car and on foot. The Tehran drive test builds an instrumented copy under `releases/` and visits all 35 stops in Chrome. It checks the production workers, elevation, asphalt, collision bodies, traffic and navigation. The test jumps between checkpoints to cover the city quickly.

The structure checks validate the shipped elevation profiles, coverage above tunnel roofs, joins, road replacements and access to both Sadr carriageways. The clearance test sweeps a full-size Rapier car along drivable structures and nearby ground streets, including the outer lanes of raised roads and major surface streets. It checks headroom between unconnected decks and compares clearance over retained street lanes with the original elevation profiles. It also checks approaches at 42 m/s and joins between consecutive segments. A capsule checks pedestrian decks and stairs. The browser test drives from Niayesh onto Sadr, checks the two levels independently, exits and re-enters a car, checks impact damage and shots over a railing, and walks up and down a footbridge. It also coasts a car from 112 km/h through two stacked interchanges, along the outer lanes of Sadr, and above and below the Sayyad Shirazi crossing with scenery collisions enabled. Review its captures under `releases/verification/`.

## GitHub Pages

[Play the live game](https://mkay1375.github.io/grand-theft-avocado/) · [Deployment history](https://github.com/mkay1375/grand-theft-avocado/actions/workflows/deploy.yml)

Every push to `main` triggers [Deploy game](.github/workflows/deploy.yml). GitHub Actions installs the locked dependencies with Node.js 24, type-checks and builds the game, then publishes only `dist/` to GitHub Pages. Keep the Pages source set to **GitHub Actions**. The workflow can also be started manually on `main`.

Commit source changes from the project root and push to `main`. Generated files in `dist/` and local releases stay out of Git. After deployment, run `npm test -- --live` and `node tools/mobile.mjs --live` to check the published game in fresh Chrome profiles.

## World and limits

The playable footprint comprises 206 squares of 2 × 2 km. It covers all 22 OpenStreetMap district polygons, the original northern map and some land beyond the municipal boundary along the edges. The 311,660 base street segments use approximate local metres. The imported road classes include highways, arterial, residential, unclassified and living streets. The building layer adds 49,356 local service segments for driving and close map views. The route graph excludes service lanes and footpaths. A separate structure file supplies graded roads, the upper Sadr carriageways, underground tunnels, pedestrian decks and stairs. Road widths are assigned by street class. The traffic graph uses one-way tags when present. The yellow route uses a bidirectional game graph and is unsuitable for real navigation. Dense junctions can still lead to traffic jams. The city combines procedural scenery, elevation data and local 3D models. The original scenery order preserves saved damage. The game uses a fixed 60 Hz simulation, Rapier collisions with simplified planar steering, and nearby actors. At zero health, buildings shed textured wall sections and roof assemblies, trees split into wood and leaf clusters, and street fixtures come apart at their joints. Two wheels detach from a wrecked car until recovery or recycling. Scenery fragments move independently of the static district batches and use terrain height for landing without extra physics bodies. A shared pool limits temporary scenery pieces to 32 on High or 16 on other settings. Roads, the ground and background stay intact.

The terrain rises about 40 m from the starting car on Shariati Street to Tajrish Square. Ordinary streets, sidewalks and buildings follow the terrain height field. Each actor tracks its own current road surface. The game keeps the original elevations at real scale and joins adjacent grades with short parabolic curves along each grid axis. Each transition spans 6–12 m depending on the change in grade. This rounds sharp crests and dips locally while preserving steady slopes. Gravity and the speedometer use the height difference between points one metre ahead and behind the vehicle. The source measures terrain at roughly 25 × 31 m intervals here. Raised decks and tunnels interpolate between separate road elevations. Through lanes keep a continuous width across bridge approaches. Where opposite carriageways overlap, the road profiles converge and barriers leave the travel lanes open. The road mesh, wheel contacts and rail colliders use the same cross-sections along bends. The heights, grades, clearances, stair landings and pier positions are estimates, and local terrain can be steeper than real pavement. Very short crossings without room for a ramp, disconnected geometry and some minor footbridges are omitted. Close merges and steep approaches can still have uneven transitions. Rapier resolves horizontal movement and the game sets each actor's elevation after each physics step.

Each wheel samples the road at its own contact point. Damped springs control vertical movement, pitch and roll at 60 Hz. All levels of detail share the same four samples. The suspension compares the grades under the wheels along the actual displacement each tick. Where the ground drops away faster than gravity, the vehicle carries its vertical speed into free fall under 9.81 m/s². Rapier resolves horizontal motion first. During jumps the game also sweeps the car’s collision box vertically to catch low obstacles and overhead surfaces. The wheels extend to their travel limits. Each returning tyre contributes a quarter of the spring response based on its speed toward the local surface, including pitch and roll. The first wheel can compress the suspension before the centre of the car reaches the road. The springs dissipate the impact within their travel limits. Only the road profile can launch another jump. Tyre grip limits how quickly the car can shed lateral speed after a skid or impact. The chase camera smooths its height and aim independently along the line of sight, so changing cars, recovering and fast travel never carry over motion from the previous location.

Rollovers use the sideways collision impulse from Rapier and the difference in load across the first tyres to touch down. A simplified box based on each model’s track and roof height rotates about its supporting edge under gravity. The car loses angular speed each time another side strikes the road. The collision box, cabin and wheels turn together while the camera stays level and the contact shadow stays on the road.

The structure index holds 13,490 segments across the city. Of these, 10,189 carry vehicles and 3,301 form pedestrian decks and stairs. These counts describe sections of structures, not individual bridges. A total of 7,764 links replace flattened street segments without changing the saved scenery order. The renderer builds the visible sections with the surrounding 200 m street tiles. Nearby walls and piers block movement. Camera and collision sweeps also test the decks and ceilings. Tunnel lighting, headlights and road sound reflections change at portals.

## Map streaming

The original northern streets, elevation crop and four building pages around Tajrish stay resident for recovery on Shariati Street. A worker loads up to three 2 km pages at a time, pairing road and elevation files with the matching building data. It looks 1.9 km ahead in each direction. Pages farther than 3.2 km from the player are evicted. A one-page margin around the playable footprint supplies terrain at the perimeter. A slow or failed download can hold the car at the last safe position while the game retries. Press R or use Recover car to return to Shariati.

Local AI uses a small road graph around the car outside the starting area. The first route beyond the original network loads a compressed graph of connected roads in a separate worker. That worker reuses its search while the destination stays the same. The city overview loads on pause and reuses the district boundaries bundled with the architecture profiles. Zoom in or use Locate on either pause map to see mapped buildings, courtyards, local alleys and names. They load independently of the live driving area. Fast travel keeps the current area loaded until the destination is ready. There are no runtime calls to OpenStreetMap or an elevation API.

## Buildings and shops

The map includes 322,175 building footprints across the 22 districts. OpenStreetMap supplies 68,112 of them. Microsoft imagery detections via Overture supply 254,063. Outlines follow the local street coordinates, with simplification and clipping for road clearance. Roofs, collisions and the pause map use the same geometry, including concave walls and courtyards. Small rectangular buildings use an oriented box. In sparsely mapped areas the game still fills some gaps with generated buildings. Surviving procedural objects retain their damage IDs. Mapped buildings use separate stable IDs.

7,712 buildings have tagged heights and 1,548 have storey counts. The game estimates other heights from district, use and lot size. See [data sources, limitations and rebuild instructions](tools/footprints/README.md).

`src/architecture.ts` chooses one of five compositions for each lot using the district polygons and a stable position hash. All 22 districts have their own skyline, trim, palette and shop mix. Outlying lots use the nearest district. The profiles are artistic interpretations. For example, the bazaar streets use low masonry and turquoise ornament, while Chitgar combines taller glass towers and projecting fins.

The 50 featured sites include the original two Tajrish facades, scaled interpretations of landmarks such as Azadi and Milad, and fictional local venues. Thirty represent specific sites and twenty fictional venues occupy nearby mapped lots. All use simplified rectangular collisions. Buildings are exterior sets. The 330 Persian shop designs use illustrated interiors and shared 3D fittings. 10,197 mapped buildings have names from recorded buildings or nearby businesses within the outline. Shop services and unlabelled signs are game content. Residential entrances and shutters break up the retail frontage.

The full static site is about 196 MB. It includes both full and compact assets. The game starts with shared facades. After the first playable frame it adds nearby storefronts and streams the local wall finishes one image at a time. Other districts' wall maps are released on departure. If optional files fail, the fallback stays visible during retries.

| Building detail | High | Medium | Low |
| --- | --- | --- | --- |
| Wall colour and normal map edge | 2048 px | 512 px | 512 px |
| Storefront sheet | 2304 × 2016 | 1152 × 1008 | 1152 × 1008 |
| Maximum active shop sheets | 3 | 2 | 2 |
| Close fittings / trim / roof range | 30 / 80 / 180 m | 23 / 62 / 138 m | 15 / 40 / 90 m |

## Rendering

Babylon.js runs the entire playable scene. Rapier and the controls, routing, economy and saves stay in the original simulation. Materials use HDR image-based lighting, a directional sun, atmospheric fog and ACES tone mapping. Low disables antialiasing, sun shadows and tree movement. High adds screen-space ambient occlusion on compatible GPUs and a local cubemap of the surrounding buildings, pavement and trees. The cubemap updates after 12 metres of travel or two degrees of sky motion and includes only nearby pavement. Other presets use the HDR environment for reflections and skip the additional screen-space pass.

The game loads the initial actor set first and fills the remaining traffic and pedestrian slots in the background. Geometry and materials are shared. Static meshes are grouped into districts and rendered with Babylon thin instances. Distance is measured from the controlled actor and scenery updates every 2.5 metres or during a collapse. The game prepares distant road meshes in small batches, with a target of 1.5 ms of work per frame. At rendering time it interpolates actors and camera between physics ticks and samples the actual terrain at the displayed position.

| Range on High | Typical detail |
| --- | --- |
| Under 30 m | Detailed vehicles with occupants and glazing, detailed faces, eyewear and hands, full crowns, recessed glazing, shelves, awnings and building fixtures |
| 30–80 m | Lower polygon vehicles, original pedestrian rigs with less frequent pose updates, reduced foliage and architectural trim |
| 80–180 m | Simplified traffic, sparse tree clusters and textured facades with roofs. AI recycles by 145 m |
| 180–390 m | Distant facades and light canopy meshes, then fog and the mountain panorama |

Car paint uses a shared metallic flake texture under a clear coat. The HDR environment lights the paint while glass and mirrors pick up sharper local reflections on High. Older models have a softer finish.

Each model has its own mass, power, grip and wheelbase. Steering lock decreases with speed. The inside front wheel turns more sharply and each tyre spins according to its own radius and path through a corner. The handbrake locks the rear wheels. Holding the opposite pedal brakes to a stop before changing direction.

Vehicle contact shadows follow the road even during a jump. They spread and soften as the car rises, including on Low graphics. The renderer aligns sunlight to the shadow map grid to reduce shimmer during turns. Portrait mode widens the camera view.

- `src/main.ts` runs the game loop, physics, input, AI, HUD and saves. The scene fades in on arrival and recovery while controls stay active.
- `src/audio.ts` synthesizes the two-note horn, engine, tyres, passing traffic, sirens, impacts, gunshots and footsteps with Web Audio. Engine pitch follows the gear shown on the dashboard. Patrol sirens switch from a slow wail to a fast yelp at close range. The mixer decodes `src/street.mp3` once for six pedestrian screams and the vehicle explosion. Cars share one decoded `src/landing.wav` sample with distance attenuation for nearby traffic.
- `src/dialogue.ts` selects reactions and conversations by event, location and time of day. `src/speech.ts` plays one clip at a time, gives urgent reactions priority over background chatter and cancels stale downloads. Each file has its own content hash for browser caching.
- `src/mobile.ts` handles simultaneous touches, stick movement and context-sensitive buttons.
- `src/fades.ts` fades pedestrians, traffic, patrols and their shadows in at spawn and out as they move into the distance.
- `src/graphics.ts` selects the rendering budget and adjusts Auto from frame timings. `src/graphicsMenu.ts` connects it to the loading screen and pause menu.
- `src/solar.ts` tracks the sun, twilight and city lights. `src/render.ts` shares a single directional light and shadow map between sun and moon, blends the fog and adjusts the intensity of the HDR environment.
- `src/cityGlow.ts` shades windows, shops and lamps within their existing batches. `src/beams.ts` lights asphalt, markings and pavement from the current car and up to two nearby intact streetlights. These local lights do not cast shadows or illuminate other vehicles and buildings.
- `src/city.ts` preserves the original scenery order. `src/world.ts` indexes roads, parks and scenery. `src/blocks.ts` generates reproducible infill in 200 m cells. `src/lotLayout.ts` reserves mapped lots and alleys, then places buildings on the terrain. `src/districts.ts`, `src/batches.ts`, `src/buildings.ts`, `src/streets.ts`, `src/landmarks.ts` and `src/trees.ts` create and stream the scenery.
- `src/art.ts` draws Persian storefronts, the license plate atlas and paving.
- `src/streets.ts` wraps a panoramic texture around the camera. `src/panorama.ts` shares its projection and reference light with the offline renderer. `src/sky.frag.glsl` covers the photographed sun with clouds from elsewhere in the panorama and draws the moving sun, moon and stars.
- `src/terrain.ts` computes the shared curved surface and its gradients in one pass. The renderer streams 200 m tiles and splits pavement, roads and markings along the source grid lines.
- `src/carPaint.ts` and `src/carTrim.ts` create vehicle finishes, lamps, badges and roof fittings.
- `src/suspension.ts` handles tyre contact and the sprung chassis. `src/rideCamera.ts` samples the road for the chase camera.
- `src/models.ts` instantiates the glTF assets, samples skeletal clips, and drives the steering, suspension, wheels, lights and passengers.
- `src/portraits.ts` adds facial shading, hair detail, glasses and relaxed hands. `src/tailoring.ts` adjusts the shared clothing and hair meshes before the game creates individual characters.
- `src/routes.ts` defines the stops. `src/roadGraph.ts` indexes junctions and uses A* to find connected routes. `src/overview.ts` and `src/tehranMap.ts` draw the maps on pause. `src/mapViewport.ts` handles map gestures and picking. `src/travel.ts` finds a clear arrival point on a loaded road.
- `src/sidewalks.ts` finds walkable stretches beside the roads, excluding junctions and scenery. Pedestrians turn back at the ends of these stretches.

## Asset workflow and scope

The eight regular traffic variants are the Sepehr taxi, Shabnam hatchback, Arya older sedan, Darvan S sports sedan, Saba compact, Nilou pickup, Alborz SUV and Sepehr saloon. The Azar GT and patrol vehicles remain available. These are fictional interpretations with simplified physics. The Tajrish Bazaar and Imamzadeh Saleh facades are individually modeled approximations on existing lots. Brick apartments, limestone facades, timber-screened terraces and glass offices share window layouts between their textures and 3D trim. Street-facing shops combine real geometry and illustrated interiors behind glass. Side entrances, rooftop stairwells, coolers and parapets vary by building style. Buildings are exterior sets. The Valiasr plane trees use reshaped oak crowns and scanned sycamore bark.

The game-ready files are in `public/art/`, `public/shops/` and `public/walls/`. Rebuild storefronts with `node tools/shops.mjs` using Chrome and the bundled fonts. To rebuild wall textures, place the 2K diffuse and OpenGL normal JPEGs listed in [the credits](public/licenses.txt) in one directory with their original filenames. Run `node tools/wallMaps.mjs <directory>` with Chrome installed.

The optional offline tools use Three.js as a development dependency. To regenerate traffic, run `node tools/fleet.mjs <directory>` with the original vinish.dev `executive-sedan.glb`, `sport-sedan.glb`, `hot-hatchback.glb` and `luxury-suv.glb` in that directory. To regenerate close-up anatomy, run `node tools/portraits.mjs <directory>` with MakeHuman's `base.obj` and the three `caucasian-{male-young,male-old,female-young}.target` files in that directory.

The sky dome uses one 4096 × 1024 WebP. The view faces the Alborz range to the north, with a lower, hazier horizon to the south. The panorama stays fixed as you drive. To rebuild it, download the [N35E051 terrain tile](https://s3.amazonaws.com/elevation-tiles-prod/skadi/N35/N35E051.hgt.gz) and [Kloofendal 48d Partly Cloudy (Pure Sky) 4K HDR](https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/kloofendal_48d_partly_cloudy_puresky_4k.hdr). With Chrome installed, run `node tools/alborz.mjs path/to/N35E051.hgt.gz path/to/kloofendal_48d_partly_cloudy_puresky_4k.hdr`. The renderer exaggerates relief slightly, shades snow and rock by slope and sunlight, and aligns the photographed sun with the initial afternoon light.

## Credits and data

The playable terrain uses the same [Mapzen Skadi N35E051 tile](https://s3.amazonaws.com/elevation-tiles-prod/skadi/N35/N35E051.hgt.gz) as the panorama. Rebuild `public/terrain.bin` with `node tools/terrain.mjs path/to/N35E051.hgt.gz`. The tool copies a 540 × 310 window starting at zero-based column 1320, row 550 and checks every elevation against the source. The crop retains the [Skadi format](https://github.com/tilezen/joerd/blob/master/docs/formats.md#skadi) of signed big-endian 16-bit metres on a one-arc-second grid, with no filtering or resampling. The game uses the road map's origin and scale and subtracts 1,600 m for local Y coordinates. Only the distant panorama uses exaggerated relief.

The [building database](public/footprints) includes © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://docs.overturemaps.org/attribution/#buildings) and [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived street and park database in [public/roads.json](public/roads.json), [public/north.json](public/north.json), [public/tehran](public/tehran/index.json) and [public/structures.json](public/structures.json) is provided under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each base street segment stores start X/Z, end X/Z, game road width, street label and a one-way flag. The original 4,207 sections in `roads.json` retain their ordering for saved damage. They were built with `node tools/roads.mjs path/to/map.json` using an OSM extract with bounds 51.415,35.791,51.444,35.814.

The northern extension adds 24,487 sections and 124 park and garden polygons. Its source is an Overpass snapshot from 2026-12-15 UTC. To refresh, run the query in [tools/north.mjs](tools/north.mjs), save the JSON response and run `node tools/north.mjs path/to/overpass.json` followed by `node tools/network.mjs path/to/overpass.json`. The importer clips ways, removes duplicate sections and aligns the added streets with the original coordinate system. Changing the source or generation order can change object IDs in affected cells.

The city expansion adds 282,966 road segments. The OSM ways came from the 2026-12-16 UTC Overpass responses listed in [tools/tehran.mjs](tools/tehran.mjs). The 22 district relations came from a 2026-07-28 UTC snapshot using the query in [tools/boundaries.mjs](tools/boundaries.mjs). To rebuild, run the northern query with each listed strip's bounds for both highways and green spaces. Save full geometry and the district query result separately. With the Skadi file above, run the following commands in order.

```sh
node tools/tehran.mjs path/to/strips/*.json
node tools/packCity.mjs path/to/districts.json path/to/N35E051.hgt.gz
node tools/overview.mjs path/to/districts.json path/to/N35E051.hgt.gz
node tools/heightTiles.mjs path/to/N35E051.hgt.gz
node tools/cityData.mjs path/to/N35E051.hgt.gz
```

The crossing data came from OpenStreetMap via Overpass on 2026-12-26 UTC. To update it against the packaged terrain and streets, save the two query responses from [tools/structures.mjs](tools/structures.mjs) as separate JSON files. Run `node tools/structures.mjs ways.json steps.json`, then `node tools/structuresCheck.mjs` and `node tools/cityData.mjs --rebuild-routes`. The last step updates the route graph and map edition together. The structure records store endpoint offsets in metres, the type of crossing and shared junction IDs. Zero marks a connection to a ground street. The OSM layer helps estimate the order at crossings and does not specify the deck height.

The importer runs [tools/bridgeProfiles.mjs](tools/bridgeProfiles.mjs) after placing pedestrian bridges. Run `node tools/bridgeProfiles.mjs` directly to refit the packaged `public/structures.json` against the shipped streets and terrain without downloading the source files. The optional `roadWidth` keeps the original road class for routing when a through lane widens. The optional `lift` array contains vertical corrections in metres, evenly spaced along the span including its endpoints. Where a deck crosses a retained street, the fitter aims for 4.5 m between road surfaces while keeping the existing grade joins and room beneath pedestrian bridges. Short approaches near fixed joins can still leave too little headroom. Repeating the fit preserves node IDs and the route graph. Run `node tools/structuresCheck.mjs`, `node tools/levelClearance.mjs` and `node tools/levelDrive.mjs` to check the result.

Each page stores original big-endian elevations in base64 with two extra samples at the edges. The 100 m relief image is used only for the pause map. The [manifest](public/tehran/index.json) lists every page, the district rings and the compressed route graph. Road ownership is by segment midpoint. Parks crossing a page edge appear in every affected page.

Model attribution, sound and material sources, and software and font licenses are in [public/licenses.txt](public/licenses.txt).
