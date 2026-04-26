## Project
Number Squarez 3 is a PWA puzzle game with two Latin-square variants — Futoshiki (inequality constraints) and KenKen (arithmetic cages) — third in the Number Squares series.

## Stack
Vanilla HTML, CSS, JavaScript (no frameworks, no build step). Web Audio API. PWA (service worker + manifest). Google Fonts (DM Sans, DM Mono).

## Structure
- `files/` — all deliverable web app files

## Key Files
- `files/index.html` — UI structure, theming, per-mode layout
- `files/game.js` — all game logic: state, puzzle generation, validation, render, drag-and-drop, sound
- `files/manifest.json` — PWA manifest
- `files/service-worker.js` — offline cache
- `files/README.md` — full mode documentation, known limitations

## Conventions
Two-file split: `index.html` for structure/theme, `game.js` for all logic. `localStorage` prefixed `ns3-` to avoid conflicts with other series apps. Drag-and-drop tile interaction (no tap-to-cycle). Rule-based validation accepts any valid solution.

## State
Feature-complete (v0.5). Futoshiki 4×4–7×7 and KenKen 4×4–6×6 with progressive unlocks. Per-mode scoring, personal bests, live feedback, undo, hints, dark mode, sound. Deployed at `sourmilkman.github.io/numberSquarez3/`. Known: puzzles not guaranteed unique (acceptable — validator accepts any valid solution).
