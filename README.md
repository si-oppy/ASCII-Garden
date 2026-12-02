# ASCII Garden

A top-down koi pond and water garden, drawn in ASCII or pixel art, that runs as a live desktop
wallpaper across all of your monitors. It's also a pond-keeping sim: restore a neglected pond, balance the
water chemistry, stock it with fish and wildlife, then watch it live on its own.

> **Heads up:** this project is heavily vibe coded. Most of the code was written with AI
> assistance (Claude and Gemini models).

Two render styles, switchable any time in settings (along with matching pixel-art or terminal-style menus and top toolbars):

| ASCII | Pixel art |
|:-:|:-:|
| <img src="docs/pond.gif" alt="Animated ASCII pond" width="420"> | <img src="docs/pond-pixel.gif" alt="Animated pixel-art pond" width="420"> |
| ![Day, ASCII](docs/day.png) | ![Day, pixel art](docs/day-pixel.png) |
| ![Night, ASCII](docs/night.png) | ![Night, pixel art](docs/night-pixel.png) |
| ![Streams and rocks, ASCII](docs/streams.png) | ![Streams and rocks, pixel art](docs/streams-pixel.png) |

### Fish & wildlife in action

Watch fish bend along their spines, rush to eat floating food, leap out of the water at low-flying
dragonflies, breed fry and hatch tadpoles, or sicken and get skimmed out before fouling the water:

| Swimming & wakes | Feeding & eating | Leaping & hunting |
|:-:|:-:|:-:|
| <img src="docs/gif-swimming.gif" alt="Fish swimming and wakes" width="275"> | <img src="docs/gif-eating.gif" alt="Fish and turtle eating pellets" width="275"> | <img src="docs/gif-jumping.gif" alt="Trout leaping after a dragonfly" width="275"> |

| Breeding & life cycle | Stress, death & netting |
|:-:|:-:|
| <img src="docs/gif-breeding.gif" alt="Koi breeding fry and frogs laying spawn" width="420"> | <img src="docs/gif-dying.gif" alt="Fish sickening, floating and netted out" width="420"> |

### Every variety & morph in motion

18 fish varieties (seven koi patterns, goldfish, comet, shubunkin, golden orfe, minnows, shiners,
pumpkinseed sunfish, dace, chub, brown & rainbow trout) and 12 wildlife species (turtles, three frogs,
dragonflies, striders, whirligig beetles, snails, tadpoles, frogspawn, and crawfish):

| Continuous fish color/species cycle | Moving turtle, frog & dragonfly variants |
|:-:|:-:|
| <img src="docs/gif-fish-morphs.gif" alt="Single swimming fish cycling across varieties" width="420"> | <img src="docs/gif-animal-morphs.gif" alt="Turtle, frog and dragonfly cycling morphs in motion" width="420"> |

**[Species gallery](docs/GALLERY.md)**: every fish (18), plant (13), stone & wood decor (9), animal (12), and pond item (7) in both ASCII and Pixel Art.

### Pond conditions & day-night cycle

New ponds start neglected. A step-by-step guide walks you through testing the water, netting debris,
vacuuming sludge, adding an aerator, filter and UV clarifier, planting, and stocking fish:

| Changing pond conditions | Day, dusk & night cycle |
|:-:|:-:|
| <img src="docs/gif-conditions.gif" alt="Neglected pond to aerated pond to clear stream" width="420"> | <img src="docs/gif-day-night.gif" alt="Day, dusk and night with fireflies" width="420"> |

![Setup guide and water tests](docs/setup-guide.png)

Keep it healthy: net out leaves, twigs and dead fish, clean the filter, top up evaporated water and
watch the water tests. Turtles bask on driftwood and stones.

| Pond care, ASCII | Pond care, pixel art |
|:-:|:-:|
| ![Pond care, ASCII](docs/care.png) | ![Pond care, pixel art](docs/care-pixel.png) |

### Aquascaping, terrain tools & camera zoom

Dig water, fill land, deepen, sculpt streams, place rocks and wood, or remove items with **per-tool custom hand cursors**,
**scroll-to-switch tools**, **`Shift+Scroll`** brush resizing, **`Ctrl+Scroll`** cursor zoom, and **`Shift+Drag`** panning:

| Aquascaping & removing terrain | Top toolbar, tool scroll, zoom & pan |
|:-:|:-:|
| <img src="docs/gif-aquascape.gif" alt="Digging water, placing stones and lilies, removing items" width="420"> | <img src="docs/gif-zoom-ui.gif" alt="Top pixel toolbar, tool scrolling, Ctrl+Scroll zoom and Shift+Drag pan" width="420"> |

| Terrain shaping, ASCII | Terrain shaping, pixel art |
|:-:|:-:|
| ![Terrain shaping, ASCII](docs/terrain.png) | ![Terrain shaping, pixel art](docs/terrain-pixel.png) |
| ![Decor, ASCII](docs/decor.png) | ![Decor, pixel art](docs/decor-pixel.png) |

### Across all your monitors

![Multi-monitor](docs/multi-monitor.png)

### Mode-aware top toolbar & settings menu

Both the top toolbar (moved to the top so it never covers your pond work) and the tabbed settings menu
automatically adapt between **Pixel Art** sprites/sliders and **ASCII** terminal chrome to match your render style:

| Top pixel-art toolbar & custom cursor | Top ASCII toolbar & picker |
|:-:|:-:|
| ![Interact mode, pixel art](docs/interact.png) | ![Interact mode, ASCII](docs/interact-ascii.png) |
| ![Settings menu, pixel art](docs/settings-menu-pixel.png) | ![Settings menu, ASCII](docs/settings-menu-ascii.png) |

## Features

- **Two styles with matching UI:** classic ASCII terminal UI, or pixel art with pixel-stacked 3D shapes, pixel-art toolbar sprites, mode-aware tabbed menus, and species color swatches.
- **Pond or stream:** on first start, choose a pond, a stream winding across your screens, or no preference (a pond with a creek through it); each has its own terrain, fish and temperature.
- **Pond management sim:** a new pond starts neglected (green water, sludge, low water, rotting leaves, two struggling goldfish) and a step-by-step guide walks you through fixing it and explains what everything does.
- **Water chemistry:** temperature, oxygen, CO2, ammonia (and its toxic free form), nitrite, nitrate, phosphate, pH, KH buffer, GH minerals, algae, cloudiness, hydrogen sulfide from sludge, chlorine from tap water, water level and the nitrogen-cycle bacteria that keep it all in balance.
- **Health and hunger:** every species has its own tolerances; stressed animals sicken and can die, and dead fish float, drift, get scavenged and foul the water until netted out.
- **Debris and erosion:** leaves, twigs and driftwood fall in, drift with the current and sink into sludge (turtles bask on driftwood); unplanted banks erode and cloud the water.
- **Equipment and care:** aerators, filters (which clog and need cleaning), UV clarifiers, water changes, top-ups, dechlorinator, bacteria starter, pH buffer, minerals, barley straw, and a time-speed control.
- **Live wallpaper** on Windows, macOS and Linux, plus a web version for Lively Wallpaper and Wallpaper Engine.
- **Multi-monitor:** one continuous pond; fish and animals swim from screen to screen.
- **Smooth camera & per-tool cursors:** mouse wheel cycles tools, `Shift+Scroll` resizes brush/net circles, `Ctrl+Scroll` smoothly zooms right where the cursor points, `Shift+Left Drag` pans while zoomed in, and a held tool sprite tracks your pointer.
- **Shape your pond:** dig water or raise land, change the depth, place rocks, and draw streams; pick a small, medium, large or full-screen pond.
- **Flowing water:** streams push currents through the pond that follow the banks and swirl around rocks; fish face into the current and food, bugs and ripples drift with it.
- **Real water:** freshly dug ground starts as a dry, muddy bed and fills from the connected water, spreading outward. Current only runs where water has a way through.
- **Wary & tame wildlife:** trout, minnows, dace, shiners, orfe and chub bolt from splashes or sudden cursor moves and hide under cover; koi and goldfish swim over to a resting cursor.
- **18 fish, 13 plants, 9 stones/wood & 12 wildlife species** with full frog life cycles, fish breeding, predators/scavengers, and plant grazing.
- **Day, dusk, night or auto** (follows your clock).

## Install

Requires [Node.js](https://nodejs.org) (v18 or newer). [Git](https://git-scm.com) is needed to clone and update.

### Windows (quick)

Clone or download the repo, then double-click `run.bat`. It checks for updates, installs what's needed and launches.

### Manual install (any OS)

First-time setup:

```bash
git clone https://github.com/si-oppy/ascii-garden.git
cd ascii-garden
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
(starts with the pond in front and the top toolbar open)

```bash
npm run web
```
(serves the browser version at http://localhost:8080)

Update to the latest version (close the app first; your pond is saved separately and is kept):

```bash
git pull
npm install
```

**Troubleshooting:** if `npm start` says *"Electron failed to install correctly"*, fetch it manually then start again:

```bash
node node_modules/electron/install.js
```

### Lively Wallpaper / Wallpaper Engine / browser

The `web/` folder is a standalone web wallpaper (also attached to each release as a zip).
In Lively, add the `web` folder (use *Span across screens* for multiple monitors). In Wallpaper Engine,
import `web/index.html`. Or just open `web/index.html` in a browser.

## Usage

The pond sits behind your desktop icons, and the app lives in the **system tray**.

- **Click the tray icon** (or press **Alt+X**) to open the tabbed settings menu (with live Pixel Art or ASCII styling, sliders, water chemistry meters, and hotkey rebinding).
- **Interact with pond** (from the menu, or **Alt+Shift+X**) brings the pond to the front with the top toolbar and custom hand cursors; **Esc** sends it back.

### Mouse & Camera Controls

| Input | What it does |
|---|---|
| `Mouse Scroll` | Cycle smoothly through tools on the top toolbar |
| `Shift + Scroll` | Adjust brush / net / vacuum size when holding `Shape` or `Net` |
| `Ctrl + Scroll` | Smoothly zoom in/out (`1.0x` – `5.0x`) centered on the mouse cursor |
| `Shift + Left Drag` | Pan smoothly across the pond while zoomed in |
| `Ctrl + 0` (or zoom pill) | Reset zoom back to `1.0x` |

### Hotkeys

| Key | Tool | What it does |
|---|---|---|
| `1` | Feed | Click or drag to drop food |
| `2` | Touch | Tap to startle fish, drag to make ripples; drag a stone or limb to move it, or drag on brush, roots, weeds or lily pads to jiggle them |
| `3` | Plant | Pick a plant, stone or piece of wood, click or drag to place it |
| `4` | Fish | Pick a variety, click to release it |
| `5` | Wildlife | Pick an animal, click to release it |
| `6` | Inspect | Click a fish or animal to rename, edit or release it |
| `7` | Remove | Click a plant, stone, fish or animal |
| `8` | Shape | Dig water, fill land, deepen, make shallower, draw streams, add or remove rocks (`20px`–`600px`) |
| `9` | Net | Skim out leaves, twigs, dead fish and excess duckweed, or vacuum sludge |
| `0` | Equipment | Place aerators, filters, UV clarifiers or driftwood; click a filter to clean it |
| `W` / `G` | | Water panel (tests, treatments, time speed) / show the setup guide |
| `S` / `?` / `H` | | Settings / help / hide top toolbar |

**Every hotkey can be rebound** in the settings menu (Controls tab): select or click one, then press the new combo (`Del` clears it).

Leave the cursor still and curious fish will swim over.

### Pond care basics

- **Oxygen** is the big one: fish need 5+ mg/L (orfe 6.5+). Aerators, streams and filter returns add it; rot, crowding, warm water and algae at night use it up.
- **Nitrogen cycle:** fish waste becomes ammonia, filter bacteria turn it into nitrite and then nitrate, and plants and water changes remove the nitrate.
- **pH** depends on the KH buffer, which the nitrogen cycle slowly uses up; add pH buffer or change water.
- **Tap water** contains chlorine; keep "dechlorinate" ticked when topping up or changing water.
- **Algae** feeds on nitrate and phosphate in sunlight. Plants, shade, barley straw and UV clarifiers keep it down.

## License

MIT
