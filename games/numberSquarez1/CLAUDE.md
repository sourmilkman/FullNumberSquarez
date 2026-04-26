## Project
Number Squares is a mobile-first PWA puzzle game featuring Magic Squares and Latin Squares with drag-and-drop input, scoring, and offline support.

## Stack
Vanilla HTML, CSS, JavaScript (no frameworks, no build step). Web Audio API. PWA (service worker + manifest).

## Structure
- `files02/` — all deliverable files for the web app

## Key Files
- `files02/index.html` — complete application: all game code, styles, and logic in one file; Magic and Latin Square modes, grid sizes 4×4–8×8, drag-and-drop, undo, scoring, animations, sound
- `files02/manifest.json` — PWA manifest
- `files02/service-worker.js` — offline caching
- `files02/README.md` — full feature and technical documentation

## Conventions
Single-file app: all JS, CSS, and game logic inline in `index.html`. `localStorage` for scores, stats, unlocks, theme, sound preferences. No external dependencies. Custom drag implementation (no native drag API).

## State
Feature-complete. Implements Magic Squares (Siamese/diagonal-flip/Strachey generation), Latin Squares (cyclic + shuffle). Unlockable 7×7 and 8×8 grids. Rule-based validation (accepts any valid solution). MIT licensed.
