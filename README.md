# Cubix

A 3D colour-block sliding puzzle for phones, in a single HTML file.

240 levels. Swipe a brick and it slides until something stops it. Send every block out through the gate of its own colour. Red, yellow and blue blocks fuse into a new colour when one slides into another, numbered gates seal once they are full, and some blocks carry a core inside a shell.

## Play

Open `index.html` in a browser. On an iPhone, open it in Safari and use Share → Add to Home Screen to run it full screen.

## Build

`index.html` is assembled from the files in `src/`:

```bash
node tools/build.js
```

- `src/engine.js`: game rules and the solver
- `src/render3d.js`: WebGL renderer
- `src/audio.js`: synthesised sound
- `src/template.html`: page, interface and game flow
- `src/levels.json`: levels, generated and solver-checked by `node tools/gen.js` (`pool` then `select`)
- `tools/icon.js`: renders the home-screen icon (needs Playwright)
