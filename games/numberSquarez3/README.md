# Number Squarez 3 v0.5

A PWA puzzle game with two Latin-square variants that add constraint and arithmetic layers. Third in the Number Squares series, sibling to [Number Squares](https://github.com/sourmilkman/numberSquares) and [Number Squarez 2](https://github.com/sourmilkman/numberSquarez2).

**Live:** `https://sourmilkman.github.io/numberSquarez3/`

---

## Modes

### Futoshiki — *inequality*

A Latin square with inequality constraints between adjacent cells.

- Each number 1..n appears exactly once in every row and column.
- Scattered between some adjacent cells are `<`, `>`, `∧`, and `∨` signs. Every one of these must be satisfied by the numbers on either side.

Sizes 4×4 through 7×7 (6×6 and 7×7 unlock via progression). Difficulty controls how many inequality signs appear *and* how many cells start pre-filled — harder puzzles give you both fewer clues and fewer cell hints.

### KenKen — *arithmetic*

Also called Calcudoku. A Latin square divided into **cages** — small groups of cells outlined by thick black borders, each with a target and an operator.

- Each number 1..n appears exactly once in every row and column.
- The numbers inside a cage must combine (using the cage's operator: `+`, `−`, `×`, `÷`) to reach its target.
- Single-cell cages just show their value directly.
- Two-cell subtraction/division cages take the absolute difference / the larger-over-smaller quotient — so `3−` is satisfied by any two cells whose difference is 3.
- **Numbers can repeat inside a cage**, but still cannot repeat in the same row or column.

Sizes 4×4 through 6×6 (5×5 and 6×6 unlock via progression). Difficulty controls average cage size — harder puzzles have bigger, more interconnected cages.

---

## Features

- **PWA** — installable, works offline, service-worker cached.
- **Drag and drop** tiles from tray to grid, or cell to cell, or cell back to tray.
- **Per-mode scoring** with time, hint, check, and extra-move penalties. Mode-complexity multipliers (Futoshiki 1.1×, KenKen 1.3×).
- **Per-config personal bests** stored in `localStorage` under the `ns3-` namespace (doesn't conflict with the other two apps in the series if you have all three installed).
- **Rule-based validation** — accepts any valid solution.
- **Auto-check** on last tile placed.
- **Live feedback** — inequality symbols turn green when satisfied, red when violated; cage labels turn green when the cage's target is met.
- **Undo, clear, hint** (hints limited per difficulty).
- **How-to-play** button (`?` in the top bar) explains the active mode's rules.
- **Dark mode** and **sound toggle** persist across sessions.
- **ASMR-style SFX** via Web Audio API.

---

## Tech

- Single-page vanilla HTML / CSS / JS. No frameworks.
- `index.html` + `game.js` + `manifest.json` + `service-worker.js` + two icon PNGs.
- DM Sans + DM Mono via Google Fonts.
- All persistence via `localStorage` (prefixed `ns3-` throughout).

---

## Files

```
index.html         — structure, theming, per-mode UI
game.js            — state, generation, validation, render, drag/drop, sound
manifest.json      — PWA manifest
service-worker.js  — offline cache
icon192.png
icon512.png
```

---

## Deploying to GitHub Pages

1. Create and push to `github.com/sourmilkman/numberSquarez3` (or similar).
2. Repo Settings → Pages → Source: `main` branch, `/` root.
3. Done.

No build step.

---

## Known limitations

- **Neither puzzle is guaranteed to have a unique solution.** Both generators pick a random Latin square as the solution, then derive clues from it — so the shown solution always satisfies the clues, but the same clue set may occasionally admit other valid solutions. In practice this is rare for Futoshiki even on Hard, and for KenKen on Easy/Medium. For KenKen Hard with its largest cages, a small percentage of puzzles may have 2+ solutions. Any valid arrangement passes validation, so you're never penalized for finding an "other" solution.

- **KenKen Hard with large cages can be genuinely difficult.** A 4- or 5-cell multiplication cage with a high target has many possible combinations. This is what "Hard" is supposed to feel like, but if you find it too brutal, Medium caps cage size at 4 cells.
