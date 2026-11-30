# ASCII Garden

A top-down koi pond and water garden, drawn entirely in ASCII, that runs as a live desktop
wallpaper across all of your monitors. Plant a garden, stock it with fish and wildlife, and
watch it live on its own.

> **Heads up:** this project is heavily vibe coded. Most of the code was written with AI
> assistance (Claude and Gemini models).

<p align="center">
  <img src="docs/pond.gif" alt="Animated ASCII koi pond" width="720">
</p>

| Day | Night |
|---|---|
| ![Day](docs/day.png) | ![Night](docs/night.png) |

![Multi-monitor](docs/multi-monitor.png)

![Interact mode](docs/interact.png)

**[Species gallery](docs/GALLERY.md)**: every fish, animal and plant.

## Features

- **Live wallpaper** on Windows, macOS and Linux, plus a web version for Lively Wallpaper and Wallpaper Engine
- **Multi-monitor:** one continuous pond; fish and animals swim from screen to screen
- **Smooth animation:** fish bend as they turn, with swaying tails, flapping fins and shadows
- **11 fish:** seven koi varieties, goldfish, comet, shubunkin and golden orfe
- **14 plants:** lilies, lotus, duckweed, cattails, reeds, papyrus, iris, eelgrass, stones and more
- **Wildlife:** turtles, frogs, water striders, whirligig beetles, dragonflies, snails and tadpoles
- **Living ecosystem:** frogs lay spawn that becomes tadpoles and then frogs, well-fed fish breed,
  predators hunt prey, plants spread and get grazed (can be turned off)
- **Interactive:** feed, startle, plant, add or remove animals, rename and edit fish
- **Day, dusk, night or auto** (follows your clock)
- Saves automatically; frame-rate cap to save battery

## Install

Requires [Node.js](https://nodejs.org). [Git](https://git-scm.com) is needed for updates.

**Windows:** double-click `run.bat`. It checks for updates, installs what's needed and launches.

**macOS / Linux:**

```bash
npm install
```

```bash
npm start
```

**Lively Wallpaper / Wallpaper Engine / browser:** the `web/` folder is a standalone web wallpaper.
In Lively, add the `web` folder (use *Span across screens* for multiple monitors). In Wallpaper Engine,
import `web/index.html`. Or just open `web/index.html` in a browser.

## Usage

The pond sits behind your desktop icons. Press **Alt+X** (or click the tray icon) to bring it to the
front and interact; press **Esc** to send it back. The tray menu also has pause, time of day and quit.

| Key | Tool | What it does |
|---|---|---|
| `1` | Feed | Click or drag to drop food |
| `2` | Touch | Tap to startle fish, drag to make ripples |
| `3` | Plant | Pick a plant, click or drag to place it |
| `4` | Fish | Pick a variety, click to release it |
| `5` | Wildlife | Pick an animal, click to release it |
| `6` | Inspect | Click a fish or animal to rename, edit or release it |
| `7` | Remove | Click a plant, fish or animal |
| `S` / `?` | | Settings / help |

Leave the cursor still and curious fish will swim over.

## License

MIT
