# ASCII Garden

A top-down koi pond and water garden, drawn in ASCII or pixel art, that runs as a live desktop
wallpaper across all of your monitors. Plant a garden, stock it with fish and wildlife, and
watch it live on its own.

> **Heads up:** this project is heavily vibe coded. Most of the code was written with AI
> assistance (Claude and Gemini models).

Two render styles, switchable any time in settings:

| ASCII | Pixel art |
|:-:|:-:|
| <img src="docs/pond.gif" alt="Animated ASCII pond" width="420"> | <img src="docs/pond-pixel.gif" alt="Animated pixel-art pond" width="420"> |
| ![Day, ASCII](docs/day.png) | ![Day, pixel art](docs/day-pixel.png) |
| ![Night, ASCII](docs/night.png) | ![Night, pixel art](docs/night-pixel.png) |
| ![Streams and rocks, ASCII](docs/streams.png) | ![Streams and rocks, pixel art](docs/streams-pixel.png) |

![Multi-monitor](docs/multi-monitor.png)

![Interact mode](docs/interact.png)

**[Species gallery](docs/GALLERY.md)**: every fish, animal and plant in both styles.

## Features

- **Two styles:** classic ASCII, or pixel art with finer detail (adjustable pixel size)
- **Live wallpaper** on Windows, macOS and Linux, plus a web version for Lively Wallpaper and Wallpaper Engine
- **Multi-monitor:** one continuous pond; fish and animals swim from screen to screen
- **Smooth animation:** fish bend as they turn, with swaying tails, flapping fins and shadows
- **Shape your pond:** dig water or raise land, change the depth, place rocks, and draw streams; pick a small,
  medium, large or full-screen pond
- **Flowing water:** streams push currents through the pond that follow the banks and swirl around rocks;
  fish face into the current and food, bugs and ripples drift with it
- **ASCII water:** depth colours, current streaks, whitewater behind rocks, light patterns on the shallow bottom,
  lapping at the shore, and wobble on everything below the surface
- **11 fish:** seven koi varieties, goldfish, comet, shubunkin and golden orfe
- **14 plants:** lilies, lotus, duckweed, cattails, reeds, papyrus, iris, eelgrass, stones and more
- **Wildlife:** turtles, frogs, water striders, whirligig beetles, dragonflies, snails and tadpoles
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
| `2` | Touch | Tap to startle fish, drag to make ripples |
| `3` | Plant | Pick a plant, click or drag to place it |
| `4` | Fish | Pick a variety, click to release it |
| `5` | Wildlife | Pick an animal, click to release it |
| `6` | Inspect | Click a fish or animal to rename, edit or release it |
| `7` | Remove | Click a plant, fish or animal |
| `8` | Shape | Dig water, fill land, deepen, make shallower, draw streams, add or remove rocks |
| `S` / `?` / `H` | | Settings / help / hide toolbar |

**Every hotkey can be rebound** in the settings menu: select one, press Enter, then press the new combo
(Del clears it). Global hotkeys (open menu, interact, pause, feed, cycle time of day) work anywhere;
the tool keys work inside the pond.

Leave the cursor still and curious fish will swim over.

## License

MIT
