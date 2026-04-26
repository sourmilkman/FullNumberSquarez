## Project
Number Squarez 5 is a PWA puzzle game with two elimination/binary-logic puzzles — Hitori (cell blacking) and Binairo (binary grid) — fifth in the Number Squares series.

## Stack
Vanilla HTML, CSS, JavaScript (no frameworks, no build step). Web Audio API. PWA (service worker + manifest). Google Fonts (DM Sans, DM Mono).

## Structure
- `files/` — all deliverable web app files
- `files.zip` — archived copy of the deliverables

## Key Files
- `files/index.html` — structure, theming, per-mode UI
- `files/game.js` — all game logic: state, generation, validation, render, tap handling, sound
- `files/manifest.json` — PWA manifest
- `files/service-worker.js` — offline cache
- `files/README.md` — full mode documentation, testing summary, known limitations

## Conventions
Two-file split: `index.html` for structure, `game.js` for all logic. Tap-to-cycle interaction model (distinct from drag-and-drop in NS/NS3). `localStorage` prefixed `ns5-`. Live violation highlighting without needing a Check button. Rule-based validation.

## State
Feature-complete (v0.5). Hitori 5×5–8×8 and Binairo 6×6–10×10 with progressive unlocks. 4,200 generated puzzles validated in test suite. Deployed at `sourmilkman.github.io/numberSquarez5/`. Known: puzzles not guaranteed unique (validator accepts any valid solution).
