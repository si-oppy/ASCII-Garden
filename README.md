# ASCII Garden

A top-down koi pond and water garden, drawn in ASCII or pixel art, that runs as a live desktop
wallpaper across all of your monitors. It's also a pond-keeping sim: restore a neglected pond, balance the
water chemistry, stock it with fish and wildlife, then watch it live on its own.

> **Heads up:** this project is heavily vibe coded. Most of the code was written with AI
> assistance (Claude and Gemini models).

Two render styles, switchable any time in settings:

| ASCII | Pixel art |
|:-:|:-:|
| <img src="docs/pond.gif" alt="Animated ASCII pond" width="420"> | <img src="docs/pond-pixel.gif" alt="Animated pixel-art pond" width="420"> |
| ![Day, ASCII](docs/day.png) | ![Day, pixel art](docs/day-pixel.png) |
| ![Night, ASCII](docs/night.png) | ![Night, pixel art](docs/night-pixel.png) |
| ![Streams and rocks, ASCII](docs/streams.png) | ![Streams and rocks, pixel art](docs/streams-pixel.png) |

### A pond to look after

New ponds start neglected. A step-by-step guide walks you through testing the water, netting debris,
vacuuming sludge, adding an aerator and filter, planting, letting the pond cycle and stocking fish.

![Setup guide and water tests](docs/setup-guide.png)

Keep it healthy: net out leaves, twigs and dead fish, clean the filter, top up evaporated water and
watch the water tests. Turtles bask on driftwood.

| ASCII | Pixel art |
|:-:|:-:|
| ![Pond care, ASCII](docs/care.png) | ![Pond care, pixel art](docs/care-pixel.png) |

### Shape the land

Dig, fill, deepen and add rocks or streams with the Shape tool. Newly dug ground starts as a muddy bed and fills
from the connected water; here a lagoon with an island is filling from the stream.

| ASCII | Pixel art |
|:-:|:-:|
| ![Terrain shaping, ASCII](docs/terrain.png) | ![Terrain shaping, pixel art](docs/terrain-pixel.png) |

### Stones and wood

Fallen trees, roots, brush piles, boulders, stones, flagstones, pebble beds, limbs and shrubs. Turtles bask on
them, crawfish hide under them and wary fish shelter in them.

| ASCII | Pixel art |
|:-:|:-:|
| ![Decor, ASCII](docs/decor.png) | ![Decor, pixel art](docs/decor-pixel.png) |

### Across all your monitors

![Multi-monitor](docs/multi-monitor.png)

### Interact mode and settings

| Toolbar and pickers | Terminal-style settings menu (tray icon or Alt+X) |
|:-:|:-:|
| ![Interact mode](docs/interact.png) | <img src="docs/settings-menu.png" alt="Settings menu" width="420"> |

**[Species gallery](docs/GALLERY.md)**: every fish, animal, plant and pond item in both styles.

## Features

- **Two styles:** classic ASCII, or pixel art with finer detail (adjustable pixel size). Pixel art uses **pixel stacking**:
  banks rise above the water, and rocks, logs, fallen trees, shrubs and tall plants are built from stacked layers with
  cast shadows, so they read as solid 3D shapes
- **Pond or stream:** on first start, choose a pond, a stream winding across your screens, or no preference (a pond
  with a creek through it); each has its own terrain, fish and temperature
- **Pond management sim:** a new pond starts neglected (green water, sludge, low water, rotting leaves, two
  struggling goldfish) and a step-by-step guide walks you through fixing it and explains what everything does
- **Water chemistry:** temperature, oxygen, CO2, ammonia (and its toxic free form), nitrite, nitrate, phosphate,
  pH, KH buffer, GH minerals, algae, cloudiness, hydrogen sulfide from sludge, chlorine from tap water, water level
  and the nitrogen-cycle bacteria that keep it all in balance
- **Health and hunger:** every species has its own tolerances; stressed animals sicken and can die, and dead fish
  float, drift, get scavenged and foul the water until netted out
- **Debris and erosion:** leaves, twigs and driftwood fall in, drift with the current and sink into sludge (turtles
  bask on driftwood); unplanted banks erode and cloud the water
- **Equipment and care:** aerators, filters (which clog and need cleaning), UV clarifiers, water changes, top-ups,
  dechlorinator, bacteria starter, pH buffer, minerals, barley straw, and a time-speed control
- **Live wallpaper** on Windows, macOS and Linux, plus a web version for Lively Wallpaper and Wallpaper Engine
- **Multi-monitor:** one continuous pond; fish and animals swim from screen to screen
- **Smooth animation:** fish bend as they turn, with swaying tails, flapping fins and shadows
- **Shape your pond:** dig water or raise land, change the depth, place rocks, and draw streams; pick a small,
  medium, large or full-screen pond
- **Flowing water:** streams push currents through the pond that follow the banks and swirl around rocks;
  fish face into the current and food, bugs and ripples drift with it
- **Real water:** freshly dug ground starts as a dry, muddy bed and fills from the connected water, spreading
  outward. Current only runs where water has a way through: a channel that rejoins the stream carries flow, a dead
  end stays calm, and filling across a stream dams it, so the water above backs up and goes still while the stretch
  below drains down to its deepest pools
- **ASCII water:** depth colours, current streaks, whitewater behind rocks, light patterns on the shallow bottom,
  lapping at the shore, and wobble on everything below the surface
- **A reactive surface:** stones, boulders, logs, fallen trees and reed clumps block and bend the current, throwing
  bow waves and foamy wakes; fish leap (trout and orfe snatch low-flying dragonflies), sip at the surface and splash
  back down; frogs plunge in, turtles splash off logs and surface for air, falling branches and leaves hit the water,
  and whirligigs and water striders dimple it
- **18 fish:** seven koi varieties, goldfish, comet, shubunkin, golden orfe, rosy red minnows, golden shiners and
  pumpkinseed sunfish, plus stream fish (blacknose dace, creek chub, brown and rainbow trout) that seek out the current
- **13 plants:** lilies, lotus, duckweed, cattails, reeds, papyrus, iris, eelgrass, hornwort and more
- **Stones and wood:** stones, boulders, flagstones, pebble beds, tree roots, brush piles, shrubs, fallen trees and
  fallen limbs; turtles bask on the big ones and roots and shrubs hold the banks
- **Wary fish:** trout, minnows, dace, shiners, orfe and chub are skittish like the real thing. They bolt from splashes,
  sudden cursor movements, big fish and turtles, and hide under brush, roots, fallen wood, lily pads and boulders;
  koi and goldfish are tame and come to a resting cursor
- **Wildlife:** turtles, frogs, crawfish, water striders, whirligig beetles, dragonflies, snails and tadpoles;
  crawfish move in by themselves once the water is clean and there are rocks or wood to hide under
- **Living ecosystem:** frogs lay spawn that becomes tadpoles and then frogs, well-fed fish breed,
  predators hunt prey, plants spread and get grazed (can be turned off)
- **Interactive:** feed, startle, plant, add or remove animals, rename and edit fish
- **Day, dusk, night or auto** (follows your clock)
- Saves automatically; frame-rate cap to save battery

## Install

Requires [Node.js](https://nodejs.org) (v18 or newer). [Git](https://git-scm.com) is needed to clone and update.

### Windows (quick)

Clone or download the repo, then double-click `run.bat`. It checks for updates, installs what's needed and launches.

### Manual install (any OS)

First-time setup:

```bash
git clone https://github.com/si-oppy/ascii-garden.git
```

```bash
cd ascii-garden
```

```bash
npm install
```

Launch:

```bash
npm start
```

Other ways to launch:

```bash
npm run interact
```
(starts with the pond in front and the toolbar open)

```bash
npm run web
```
(serves the browser version at http://localhost:8080)

Update to the latest version (close the app first; your pond is saved separately and is kept):

```bash
git pull
```

```bash
npm install
```

**Troubleshooting:** if `npm start` says *"Electron failed to install correctly"*, your npm version blocked
Electron's download step. Fetch it manually, then start again:

```bash
node node_modules/electron/install.js
```

### Lively Wallpaper / Wallpaper Engine / browser

The `web/` folder is a standalone web wallpaper (also attached to each release as a zip).
In Lively, add the `web` folder (use *Span across screens* for multiple monitors). In Wallpaper Engine,
import `web/index.html`. Or just open `web/index.html` in a browser.

## Usage

The pond sits behind your desktop icons, and the app lives in the **system tray**.

- **Click the tray icon** (or press **Alt+X**) to open the settings menu: a terminal-style panel with every
  pond setting, pause, feed, start-with-system, reset, and all hotkeys. Use the arrow keys, Enter and Esc, or the mouse.
- **Interact with pond** (from the menu, or **Alt+Shift+X**) brings the pond to the front with a toolbar;
  **Esc** sends it back.

| Key | Tool | What it does |
|---|---|---|
| `1` | Feed | Click or drag to drop food |
| `2` | Touch | Tap to startle fish, drag to make ripples; drag a stone or limb to move it (see what hides under it), or drag on brush, roots, weeds or lily pads to jiggle them and flush out hiding fish |
| `3` | Plant | Pick a plant, stone or piece of wood, click or drag to place it (fallen trees and roots grow out from the nearest bank) |
| `4` | Fish | Pick a variety, click to release it |
| `5` | Wildlife | Pick an animal, click to release it |
| `6` | Inspect | Click a fish or animal to rename, edit or release it |
| `7` | Remove | Click a plant, fish or animal |
| `8` | Shape | Dig water, fill land, deepen, make shallower, draw streams, add or remove rocks (brushes up to 600px) |
| `9` | Net | Skim out leaves, twigs, dead fish and excess duckweed, or vacuum sludge |
| `0` | Equipment | Place aerators, filters, UV clarifiers or driftwood; click a filter to clean it |
| `W` / `G` | | Water panel (tests, treatments, time speed) / show the setup guide |
| `S` / `?` / `H` | | Settings / help / hide toolbar |

**Every hotkey can be rebound** in the settings menu: select one, press Enter, then press the new combo
(Del clears it). Global hotkeys (open menu, interact, pause, feed, cycle time of day) work anywhere;
the tool keys work inside the pond.

Leave the cursor still and curious fish will swim over.

### Pond care basics

- **Oxygen** is the big one: fish need 5+ mg/L (orfe 6.5+). Aerators, streams and filter returns add it; rot, crowding,
  warm water and algae at night use it up.
- **Nitrogen cycle:** fish waste becomes ammonia, filter bacteria turn it into nitrite and then nitrate, and plants and
  water changes remove the nitrate. A new pond needs time (and bacteria starter) before it can handle many fish.
- **pH** depends on the KH buffer, which the nitrogen cycle slowly uses up; add pH buffer or change water.
- **Tap water** contains chlorine; keep "dechlorinate" ticked when topping up or changing water.
- **Algae** feeds on nitrate and phosphate in sunlight. Plants, shade, barley straw and UV clarifiers keep it down.
- Hover any reading in the Water panel for an explanation.

## License

MIT
