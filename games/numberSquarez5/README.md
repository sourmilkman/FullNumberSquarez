# Number Squarez 5 v0.5

A PWA puzzle game with two elimination/binary-logic puzzles. Fifth in the Number Squares series, sibling to [Number Squares](https://github.com/sourmilkman/numberSquares), Number Squarez 2, and Number Squarez 3.

**Live:** `https://sourmilkman.github.io/numberSquarez5/`

---

## Modes

### Hitori — *elimination*

Start with a grid of numbers. **Black out** some cells so that:

- No number appears more than once in any row or column among the remaining (*white*) cells.
- No two black cells are next to each other horizontally or vertically (diagonals are fine).
- All white cells stay connected in one group.

Sizes 5×5 through 8×8 (7×7 and 8×8 unlock via progression). Difficulty controls target black-cell density: easy ~20%, medium ~25%, hard ~30%.

**Tap a cell to cycle its state:**

| State | Meaning |
|---|---|
| Unmarked | White by default (hasn't been decided) |
| Black (filled) | Marked as shaded |
| Dot (small marker) | Player-note: "definitely stays white" |

### Binairo — *binary*

Also called Takuzu. Fill the grid with only **0**s and **1**s so that:

- Each row and each column contains the *same number* of 0s and 1s.
- No three identical digits appear consecutively — horizontally or vertically. `00` is fine; `000` is not.
- No two rows are identical. No two columns are identical.

Sizes 6×6, 8×8, 10×10 (8×8 and 10×10 unlock via progression). Grid size must be even for the balance rule to work. Difficulty controls how many cells are pre-filled — easy shows ~55%, medium ~42%, hard ~30%.

**Tap a cell to cycle:** empty → 0 → 1 → empty. Given cells (subtly marked with a small dot in the corner) cannot be changed.

---

## Features

- **PWA** — installable, works offline, service-worker cached.
- **Tap-to-cycle** cell state — no drag-and-drop, no number tray (different interaction model from NS, NS2, NS3).
- **Live violation feedback** — cells breaking a rule get a subtle red outline as soon as the violation is created. No need to hit Check.
- **Per-mode scoring** with time, hint, check, and extra-move penalties. Mode-complexity multipliers (Hitori 1.2×, Binairo 1.1×).
- **Per-config personal bests** stored in `localStorage` under the `ns5-` namespace (doesn't conflict with other apps in the series).
- **Auto-check** on completion — detects win without needing a button press.
- **Rule-based validation** — accepts any valid solution, not just the generated one.
- **Undo, clear, hint** (hints limited per difficulty).
- **How-to-play** button (`?` in the top bar) explains the active mode's rules.
- **Dark mode** and **sound toggle** persist across sessions.
- **ASMR-style SFX** via Web Audio API — distinct tones for black vs. dot vs. 0 vs. 1 vs. clear.

---

## Tech

- Single-page vanilla HTML / CSS / JS. No frameworks.
- `index.html` + `game.js` + `manifest.json` + `service-worker.js` + two icon PNGs.
- DM Sans + DM Mono via Google Fonts.
- All persistence via `localStorage` (prefixed `ns5-` throughout).

---

## Files

```
index.html         — structure, theming, per-mode UI
game.js            — state, generation, validation, render, tap handling, sound
manifest.json      — PWA manifest
service-worker.js  — offline cache
icon192.png
icon512.png
```

---

## Deploying to GitHub Pages

1. Create and push to `github.com/sourmilkman/numberSquarez5`.
2. Repo Settings → Pages → Source: `main` branch, `/` root.
3. Done.

No build step.

---

## Testing summary

Before shipping, 4,200 generated puzzles passed the full roundtrip check (generate → apply the known solution → validate as a player would):

- Hitori: 200 puzzles × 4 sizes × 3 difficulties = **2,400 passes**
- Binairo: 200 puzzles × 3 sizes × 3 difficulties = **1,800 passes**

Also verified:
- Hitori "dot" state behaves equivalently to unmarked for validation purposes.
- Tap-cycle sequence correct for both modes.
- Violation highlighting runs in ~2µs even on a 10×10 Binairo grid — negligible.

---

## Known limitations

- **Hitori puzzles are not guaranteed to have a unique solution.** The generator starts from a Latin square and masks a random subset of cells as "black" — the resulting puzzle always has *at least* the generated solution, but may occasionally admit alternatives. Validation accepts any valid solution, so the player is never penalized for finding one.

- **Binairo puzzles aren't guaranteed unique either**, but in practice uniqueness is very common on these grid sizes since Binairo's constraints (balance + no-three-in-a-row + unique rows/cols) are tight. If a player finds an alternate valid solution it will validate normally.

- **Whites-disconnected violations in Hitori** flag the smaller disconnected component as errors when Check is pressed. This is a heuristic — if the player's intended interpretation is different, they may need to experiment.
