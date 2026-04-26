(() => {
  'use strict';

  // ══════════════════════════════════════════════════════════════
  // ── STATE ──
  // ══════════════════════════════════════════════════════════════
  let gameMode = 'hitori';     // 'hitori' | 'binairo'
  let gridSize = 6;
  let difficulty = 'medium';

  // Hitori: puzzle[r][c] = number 1..n (always visible). playerMarks[r][c] = 0 | 1 | 2
  //   0 = unmarked, 1 = black (shaded), 2 = white-dot (player note "definitely NOT black")
  //   solutionBlack[r][c] = true/false
  // Binairo: puzzle[r][c] = -1 (empty) | 0 | 1 (givens — cannot change).
  //   playerGrid[r][c] = -1 | 0 | 1 (current player state; overrides puzzle only where puzzle is -1).
  //   solution[r][c] = 0 | 1.
  let puzzle = [];
  let solution = [];          // Hitori: black pattern. Binairo: 0/1 grid.
  let playerMarks = [];       // Hitori only
  let playerGrid = [];        // Binairo only

  let timerStart = 0, timerRAF = 0;
  let moveCount = 0, hintsUsed = 0, maxHints = 3, checksUsed = 0;
  let moveHistory = [];
  let animateCells = new Set();
  let animType = 'pop-in';
  let gameSerial = 0;           // for invalidating deferred callbacks after navigation

  const KEY_PREFIX = 'ns5-';
  const $ = id => document.getElementById(id);
  const screens = { menu: $('menu-screen'), setup: $('setup-screen'), game: $('game-screen') };

  // ══════════════════════════════════════════════════════════════
  // ── THEME ──
  // ══════════════════════════════════════════════════════════════
  let darkMode = localStorage.getItem(KEY_PREFIX + 'theme') === 'dark';
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : '');
    $('theme-toggle').textContent = darkMode ? '🌙' : '☀️';
    localStorage.setItem(KEY_PREFIX + 'theme', darkMode ? 'dark' : 'light');
  }
  $('theme-toggle').addEventListener('click', () => { darkMode = !darkMode; applyTheme(); });
  applyTheme();

  // ══════════════════════════════════════════════════════════════
  // ── SOUND ──
  // ══════════════════════════════════════════════════════════════
  let audioCtx = null;
  let soundEnabled = localStorage.getItem(KEY_PREFIX + 'sound') !== 'off';
  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }
  document.addEventListener('touchstart', ensureAudio, { once: true });
  document.addEventListener('mousedown', ensureAudio, { once: true });
  function updateMuteBtn() { $('mute-toggle').textContent = soundEnabled ? '🔊' : '🔇'; }
  $('mute-toggle').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem(KEY_PREFIX + 'sound', soundEnabled ? 'on' : 'off');
    updateMuteBtn();
    if (soundEnabled) { ensureAudio(); sfx.tap(); }
  });
  updateMuteBtn();

  function playTone(freq, duration, type, vol, attack, decay) {
    if (!soundEnabled || !audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(0, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(vol || 0.15, audioCtx.currentTime + (attack || 0.01));
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (duration || 0.15));
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + (duration || 0.15) + 0.05);
  }
  function playNoise(duration, vol, filterFreq) {
    if (!soundEnabled || !audioCtx) return;
    const bufferSize = audioCtx.sampleRate * (duration || 0.08);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1);
    const src = audioCtx.createBufferSource(); src.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq || 2000, audioCtx.currentTime);
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(vol || 0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (duration || 0.08));
    src.connect(filter); filter.connect(gain); gain.connect(audioCtx.destination);
    src.start(audioCtx.currentTime);
    src.stop(audioCtx.currentTime + (duration || 0.08) + 0.01);
  }
  const sfx = {
    markBlack() { playTone(140, 0.1, 'square', 0.12, 0.005, 0.08); playNoise(0.05, 0.06, 500); },
    markDot() { playTone(900, 0.05, 'triangle', 0.1, 0.005, 0.04); playNoise(0.03, 0.04, 3000); },
    clearMark() { playTone(500, 0.06, 'sine', 0.08, 0.005, 0.05); },
    toggle0() { playTone(280, 0.1, 'sine', 0.14, 0.005, 0.08); },
    toggle1() { playTone(560, 0.1, 'triangle', 0.14, 0.005, 0.08); },
    hint() {
      playTone(880, 0.12, 'sine', 0.1, 0.005, 0.1);
      setTimeout(() => playTone(1100, 0.15, 'sine', 0.08, 0.005, 0.12), 60);
      setTimeout(() => playTone(1320, 0.2, 'sine', 0.06, 0.005, 0.15), 120);
    },
    clear() { playNoise(0.25, 0.12, 1200); playTone(400, 0.15, 'sawtooth', 0.04, 0.01, 0.12); },
    undo() { playTone(600, 0.06, 'triangle', 0.08, 0.005, 0.05); playTone(400, 0.08, 'triangle', 0.06, 0.02, 0.06); },
    error() { playTone(150, 0.2, 'sawtooth', 0.08, 0.01, 0.15); playTone(140, 0.2, 'sawtooth', 0.06, 0.01, 0.15); },
    tap() { playTone(700, 0.04, 'triangle', 0.08, 0.003, 0.03); },
    win() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => setTimeout(() => {
        playTone(f, 0.3, 'sine', 0.12, 0.01, 0.25);
        playTone(f * 0.5, 0.25, 'sine', 0.06, 0.01, 0.2);
      }, i * 120));
      setTimeout(() => playNoise(0.3, 0.06, 3000), 400);
    },
    star() { playTone(1200, 0.15, 'sine', 0.1, 0.005, 0.12); playNoise(0.03, 0.04, 5000); },
    unlock() {
      const notes = [440, 554, 659, 880, 1047];
      notes.forEach((f, i) => setTimeout(() => playTone(f, 0.25, 'sine', 0.1, 0.005, 0.2), i * 100));
      setTimeout(() => playNoise(0.4, 0.08, 4000), 450);
    }
  };

  // ══════════════════════════════════════════════════════════════
  // ── UNLOCKS ──
  // Hitori: 5, 6, 7, 8. Start with 5, 6 unlocked; 7 and 8 unlock via progression.
  // Binairo (must be even): 6, 8, 10. Start with 6 unlocked; 8 and 10 unlock via progression.
  // ══════════════════════════════════════════════════════════════
  const UNLOCK_SCORE = 2000;
  function getUnlocks(m) { try { return JSON.parse(localStorage.getItem(KEY_PREFIX + `unlocks-${m}`) || '{}'); } catch { return {}; } }
  function saveUnlocks(m, u) { localStorage.setItem(KEY_PREFIX + `unlocks-${m}`, JSON.stringify(u)); }

  function isGridUnlocked(m, s) {
    if (m === 'hitori') {
      if (s === 5 || s === 6) return true;
      return !!getUnlocks(m)[`grid${s}`];
    }
    if (m === 'binairo') {
      if (s === 6) return true;
      return !!getUnlocks(m)[`grid${s}`];
    }
    return false;
  }
  function checkAndUnlock(m, s, score, diff, hints) {
    const u = getUnlocks(m); let nw = null;
    if (m === 'hitori') {
      if (!u.grid7 && ((s === 6 && score >= UNLOCK_SCORE) || (s === 6 && diff === 'hard' && hints === 0))) { u.grid7 = true; nw = 7; }
      if (u.grid7 && !u.grid8 && ((s === 7 && score >= UNLOCK_SCORE) || (s === 7 && diff === 'hard' && hints === 0))) { u.grid8 = true; nw = 8; }
    } else if (m === 'binairo') {
      if (!u.grid8 && ((s === 6 && score >= UNLOCK_SCORE) || (s === 6 && diff === 'hard' && hints === 0))) { u.grid8 = true; nw = 8; }
      if (u.grid8 && !u.grid10 && ((s === 8 && score >= UNLOCK_SCORE) || (s === 8 && diff === 'hard' && hints === 0))) { u.grid10 = true; nw = 10; }
    }
    saveUnlocks(m, u); return nw;
  }
  function getNextUnlockHint(m) {
    const u = getUnlocks(m);
    if (m === 'hitori') {
      if (!u.grid7) return { size: 7, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 6×6 or beat 6×6 Hard with no hints` };
      if (!u.grid8) return { size: 8, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 7×7 or beat 7×7 Hard with no hints` };
    } else if (m === 'binairo') {
      if (!u.grid8) return { size: 8, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 6×6 or beat 6×6 Hard with no hints` };
      if (!u.grid10) return { size: 10, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 8×8 or beat 8×8 Hard with no hints` };
    }
    return null;
  }

  // ══════════════════════════════════════════════════════════════
  // ── SCORING ──
  // ══════════════════════════════════════════════════════════════
  function getModeStats(m) { try { return JSON.parse(localStorage.getItem(KEY_PREFIX + `stats-${m}`) || '{}'); } catch { return {}; } }
  function saveModeStats(m, s) { localStorage.setItem(KEY_PREFIX + `stats-${m}`, JSON.stringify(s)); }
  function getScoreKey() { return KEY_PREFIX + `score-${gameMode}-${gridSize}-${difficulty}`; }
  function getBestScore() { return parseInt(localStorage.getItem(getScoreKey()) || '0'); }
  function saveBestScore(score) { const p = getBestScore(); if (score > p) { localStorage.setItem(getScoreKey(), score.toString()); return true; } return false; }
  function recordWin(m, score, stars) {
    const s = getModeStats(m);
    s.totalWins = (s.totalWins || 0) + 1;
    s.totalStars = (s.totalStars || 0) + stars;
    s.overallBest = Math.max(s.overallBest || 0, score);
    saveModeStats(m, s);
  }

  function getBasePoints() {
    const sm = { 5: 1, 6: 1.4, 7: 1.9, 8: 2.6, 10: 3.5 };
    const dm = { easy: 1, medium: 2, hard: 3.5 };
    const modeMult = { hitori: 1.2, binairo: 1.1 };
    return Math.round(500 * (sm[gridSize] || 1) * (dm[difficulty] || 1) * (modeMult[gameMode] || 1));
  }
  function calculateScore() {
    const base = getBasePoints(), elapsed = Math.floor((performance.now() - timerStart) / 1000);
    const tp = Math.min(base, Math.floor(elapsed / 10) * Math.round(base * 0.01));
    const hp = hintsUsed * Math.round(base * 0.15);
    const cp = Math.max(0, checksUsed - 1) * Math.round(base * 0.05);
    // move penalty: excess beyond strictly needed moves
    const needed = countNeededMoves();
    const mp = Math.max(0, moveCount - needed) * Math.round(base * 0.015);
    return { base, timePenalty: tp, hintPenalty: hp, checkPenalty: cp, movePenalty: mp, total: Math.max(0, base - tp - hp - cp - mp), elapsed };
  }
  function countNeededMoves() {
    if (gameMode === 'hitori') {
      let n = 0;
      for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++) if (solution[r][c]) n++;
      return n;                  // at minimum, mark each black once
    } else {
      let n = 0;
      for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++) if (puzzle[r][c] === -1) n++;
      return n;                  // at minimum, fill each empty once
    }
  }
  function getStars(s) { const p = s / getBasePoints(); if (p >= 0.8) return 3; if (p >= 0.5) return 2; return 1; }
  function updateLiveScore() { $('live-score').textContent = calculateScore().total.toLocaleString(); }

  // ══════════════════════════════════════════════════════════════
  // ── MENU ──
  // ══════════════════════════════════════════════════════════════
  function updateMenuScores() {
    ['hitori', 'binairo'].forEach(m => {
      const s = getModeStats(m);
      $(`menu-${m}-best`).textContent = s.overallBest ? s.overallBest.toLocaleString() : '—';
      $(`menu-${m}-wins`).textContent = s.totalWins || 0;
      $(`menu-${m}-stars`).textContent = s.totalStars || 0;
    });
  }

  // ══════════════════════════════════════════════════════════════
  // ── SETUP ──
  // ══════════════════════════════════════════════════════════════
  function getSizesForMode(m) {
    if (m === 'hitori') return [5, 6, 7, 8];
    if (m === 'binairo') return [6, 8, 10];
    return [];
  }
  function renderSizeButtons() {
    const sel = $('size-selector'); sel.innerHTML = '';
    const sizes = getSizesForMode(gameMode);
    if (!sizes.includes(gridSize)) gridSize = sizes[0];
    sizes.forEach(s => {
      const btn = document.createElement('button');
      btn.className = 'size-btn'; btn.dataset.size = s; btn.textContent = `${s}×${s}`;
      if (!isGridUnlocked(gameMode, s)) btn.classList.add('locked');
      if (s === gridSize && isGridUnlocked(gameMode, s)) btn.classList.add('selected');
      btn.addEventListener('click', () => {
        if (!isGridUnlocked(gameMode, s)) return;
        sfx.tap();
        sel.querySelectorAll('.size-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected'); gridSize = s;
        updateSetupBest(); updateUnlockInfo();
      });
      sel.appendChild(btn);
    });
    if (!isGridUnlocked(gameMode, gridSize)) {
      gridSize = sizes[0];
      sel.querySelector(`[data-size="${gridSize}"]`)?.classList.add('selected');
    }
  }
  function updateUnlockInfo() {
    const h = getNextUnlockHint(gameMode);
    $('unlock-info').innerHTML = h
      ? `<span class="gold">${h.size}×${h.size} locked</span> — ${h.req}`
      : `<span class="gold">All grids unlocked!</span>`;
  }
  function updateSetupBest() {
    const b = getBestScore();
    $('setup-best').innerHTML = b > 0
      ? `<div class="setup-best-label">Best for this config</div><div class="setup-best-value">${b.toLocaleString()}</div>`
      : `<div class="setup-best-label" style="color:var(--text-muted)">No scores yet</div>`;
    $('start-btn').disabled = !isGridUnlocked(gameMode, gridSize);
  }

  // ══════════════════════════════════════════════════════════════
  // ── NAVIGATION ──
  // ══════════════════════════════════════════════════════════════
  function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
    $('win-overlay').classList.remove('active');
    $('howto-overlay').classList.remove('active');
    if (name === 'menu') updateMenuScores();
    if (name === 'setup') { renderSizeButtons(); updateSetupBest(); updateUnlockInfo(); }
  }
  const MODE_TITLES = { hitori: 'Hitori', binairo: 'Binairo' };
  const BIG_DIRECT_MODE = new URLSearchParams(location.search).get('mode');
  const BIG_DIRECT_DIFFICULTY = new URLSearchParams(location.search).get('difficulty');
  if (BIG_DIRECT_MODE) {
    document.querySelectorAll('.mode-card').forEach(card => {
      if (card.dataset.mode !== BIG_DIRECT_MODE) card.style.display = 'none';
    });
  }
  document.querySelectorAll('.mode-card').forEach(card => {
    card.addEventListener('click', () => {
      if (BIG_DIRECT_MODE && card.dataset.mode !== BIG_DIRECT_MODE) return;
      sfx.tap();
      gameMode = card.dataset.mode;
      const sizes = getSizesForMode(gameMode);
      if (!sizes.includes(gridSize)) gridSize = sizes[0];
      $('setup-title').textContent = MODE_TITLES[gameMode];
      showScreen('setup');
    });
  });
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfx.tap();
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected'); difficulty = btn.dataset.diff; updateSetupBest();
    });
  });
  $('start-btn').addEventListener('click', () => { sfx.tap(); startGame(); });
  $('back-to-menu').addEventListener('click', () => { sfx.tap(); gameSerial++; showScreen('menu'); });
  $('btn-back').addEventListener('click', () => { sfx.tap(); gameSerial++; cancelAnimationFrame(timerRAF); showScreen('setup'); });
  $('btn-howto').addEventListener('click', () => { sfx.tap(); showHowTo(); });
  $('howto-overlay').addEventListener('click', () => { $('howto-overlay').classList.remove('active'); });
  $('btn-undo').addEventListener('click', undoLastMove);
  $('btn-clear').addEventListener('click', clearPlayerCells);
  $('btn-hint').addEventListener('click', giveHint);
  $('btn-check').addEventListener('click', checkSolution);
  $('btn-new-puzzle').addEventListener('click', () => { sfx.tap(); startGame(); });
  $('btn-menu').addEventListener('click', () => { sfx.tap(); gameSerial++; cancelAnimationFrame(timerRAF); showScreen('menu'); });

  function showHowTo() {
    const content = {
      hitori: `<h3>Hitori</h3>
        <p>Start with a grid of numbers. <strong>Black out</strong> some cells so that:</p>
        <ul><li>No number appears more than once in any row or column among the remaining <em>white</em> cells.</li>
        <li>No two black cells are next to each other horizontally or vertically (diagonals are fine).</li>
        <li>All white cells stay connected in one group (you can travel between any two white cells by stepping through orthogonal neighbours).</li></ul>
        <p><strong>Tap</strong> a cell to cycle: unmarked → black → white-dot → unmarked. The dot is just a note for you — "I've decided this stays white."</p>`,
      binairo: `<h3>Binairo</h3>
        <p>Also called Takuzu. Fill the grid with only <strong>0</strong>s and <strong>1</strong>s so that:</p>
        <ul><li>Each row and each column contains the <em>same number</em> of 0s and 1s.</li>
        <li>No three identical digits appear in a row — horizontally or vertically. <strong>00</strong> is fine, <strong>000</strong> is not.</li>
        <li>No two rows are identical. No two columns are identical.</li></ul>
        <p><strong>Tap</strong> a cell to cycle: empty → 0 → 1 → empty. Given cells (from the puzzle setup) can't be changed.</p>`,
    };
    $('howto-panel').innerHTML = content[gameMode] || '';
    $('howto-overlay').classList.add('active');
  }

  // ══════════════════════════════════════════════════════════════
  // ── DYNAMIC SIZING ──
  // ══════════════════════════════════════════════════════════════
  function computeLayout() {
    const vh = window.innerHeight;
    const vw = Math.min(540, window.innerWidth);
    const n = gridSize;

    // Reserved: top bar 48 + mode label 20 + actions 44 + bottom padding 24 + gutter 30
    // No tray on NS5 — grid gets more vertical room
    const fixedH = 48 + 20 + 44 + 24 + 30;
    const availH = vh - fixedH;

    // Binairo can be 10×10 — need smaller cells; Hitori tops out at 8
    const sidePad = 48;
    const maxCellFromW = Math.floor((vw - sidePad) / n) - 2;
    const maxCellFromH = Math.floor(availH * 0.95 / n) - 2;
    const cellSize = Math.max(28, Math.min(maxCellFromW, maxCellFromH, 68));

    return { cellSize };
  }

  // ══════════════════════════════════════════════════════════════
  // ── GENERATION: LATIN SQUARE (for Hitori) ──
  // ══════════════════════════════════════════════════════════════
  function generateLatinSquare(n) {
    const g = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(((r + c) % n) + 1);
      g.push(row);
    }
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[g[i], g[j]] = [g[j], g[i]]; }
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      for (let r = 0; r < n; r++)[g[r][i], g[r][j]] = [g[r][j], g[r][i]];
    }
    const p = Array.from({ length: n }, (_, i) => i + 1);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[p[i], p[j]] = [p[j], p[i]]; }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) g[r][c] = p[g[r][c] - 1];
    return g;
  }

  // ══════════════════════════════════════════════════════════════
  // ── HITORI GENERATION ──
  // ══════════════════════════════════════════════════════════════
  // 1. Fill grid with a Latin square → trivially has no duplicates.
  // 2. Choose which cells are "black" (target count by difficulty),
  //    subject to: no two adjacent blacks, all whites remain connected.
  // 3. Replace each black cell's value with one that duplicates a white
  //    in its row or column, creating the visible motivation to black it out.
  function generateHitoriBlackPattern(n, diff) {
    const blackFrac = diff === 'easy' ? 0.20 : diff === 'medium' ? 0.25 : 0.30;
    const targetBlacks = Math.floor(n * n * blackFrac);
    const minBlacks = Math.max(1, Math.floor(targetBlacks * 0.65));

    for (let attempt = 0; attempt < 500; attempt++) {
      const black = Array.from({ length: n }, () => Array(n).fill(false));
      const candidates = [];
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) candidates.push([r, c]);
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      let placed = 0;
      for (const [r, c] of candidates) {
        if (placed >= targetBlacks) break;
        let adjacent = false;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && black[nr][nc]) { adjacent = true; break; }
        }
        if (adjacent) continue;
        black[r][c] = true;
        if (checkWhitesConnected(black, n)) placed++;
        else black[r][c] = false;
      }
      if (placed >= minBlacks) return black;
    }
    return null;
  }
  function checkWhitesConnected(black, n) {
    const visited = Array.from({ length: n }, () => Array(n).fill(false));
    let start = null;
    for (let r = 0; r < n && !start; r++) {
      for (let c = 0; c < n && !start; c++) {
        if (!black[r][c]) start = [r, c];
      }
    }
    if (!start) return true;
    const stack = [start];
    let count = 0;
    while (stack.length > 0) {
      const [r, c] = stack.pop();
      if (r < 0 || r >= n || c < 0 || c >= n) continue;
      if (visited[r][c] || black[r][c]) continue;
      visited[r][c] = true;
      count++;
      stack.push([r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]);
    }
    let totalWhites = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!black[r][c]) totalWhites++;
    return count === totalWhites;
  }
  function generateHitori(n, diff) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const latin = generateLatinSquare(n);
      const black = generateHitoriBlackPattern(n, diff);
      if (!black) continue;
      const p = latin.map(row => [...row]);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!black[r][c]) continue;
          const candidates = [];
          for (let k = 0; k < n; k++) {
            if (k !== c && !black[r][k]) candidates.push(p[r][k]);
            if (k !== r && !black[k][c]) candidates.push(p[k][c]);
          }
          if (candidates.length === 0) {
            let v; do { v = Math.floor(Math.random() * n) + 1; } while (v === p[r][c]);
            p[r][c] = v;
          } else {
            p[r][c] = candidates[Math.floor(Math.random() * candidates.length)];
          }
        }
      }
      return { solution: black, puzzle: p };
    }
    return null;
  }

  // ══════════════════════════════════════════════════════════════
  // ── BINAIRO GENERATION ──
  // ══════════════════════════════════════════════════════════════
  function generateBinairoSolution(n) {
    const grid = Array.from({ length: n }, () => Array(n).fill(-1));
    function rowOk(row) {
      for (let i = 0; i < row.length - 2; i++) {
        if (row[i] !== -1 && row[i] === row[i + 1] && row[i] === row[i + 2]) return false;
      }
      const zeros = row.filter(v => v === 0).length;
      const ones = row.filter(v => v === 1).length;
      if (zeros > n / 2 || ones > n / 2) return false;
      if (!row.includes(-1) && zeros !== n / 2) return false;
      return true;
    }
    function colOk(c) {
      const col = [];
      for (let r = 0; r < n; r++) col.push(grid[r][c]);
      for (let i = 0; i < col.length - 2; i++) {
        if (col[i] !== -1 && col[i] === col[i + 1] && col[i] === col[i + 2]) return false;
      }
      const zeros = col.filter(v => v === 0).length;
      const ones = col.filter(v => v === 1).length;
      if (zeros > n / 2 || ones > n / 2) return false;
      if (!col.includes(-1) && zeros !== n / 2) return false;
      return true;
    }
    function uniqueRows() {
      const seen = new Set();
      for (let r = 0; r < n; r++) {
        if (grid[r].includes(-1)) continue;
        const key = grid[r].join('');
        if (seen.has(key)) return false;
        seen.add(key);
      }
      return true;
    }
    function uniqueCols() {
      const seen = new Set();
      for (let c = 0; c < n; c++) {
        const col = [];
        for (let r = 0; r < n; r++) col.push(grid[r][c]);
        if (col.includes(-1)) continue;
        const key = col.join('');
        if (seen.has(key)) return false;
        seen.add(key);
      }
      return true;
    }
    function solve(r, c) {
      if (r === n) return true;
      const nextR = c === n - 1 ? r + 1 : r;
      const nextC = c === n - 1 ? 0 : c + 1;
      const tries = Math.random() < 0.5 ? [0, 1] : [1, 0];
      for (const v of tries) {
        grid[r][c] = v;
        if (!rowOk(grid[r])) { grid[r][c] = -1; continue; }
        if (!colOk(c)) { grid[r][c] = -1; continue; }
        if (!uniqueRows()) { grid[r][c] = -1; continue; }
        if (!uniqueCols()) { grid[r][c] = -1; continue; }
        if (solve(nextR, nextC)) return true;
        grid[r][c] = -1;
      }
      return false;
    }
    if (!solve(0, 0)) return null;
    return grid;
  }
  function generateBinairo(n, diff) {
    const sol = generateBinairoSolution(n);
    if (!sol) return null;
    const revealFrac = diff === 'easy' ? 0.55 : diff === 'medium' ? 0.42 : 0.30;
    const cells = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells.push([r, c]);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    const revealCount = Math.floor(n * n * revealFrac);
    const p = Array.from({ length: n }, () => Array(n).fill(-1));
    for (let i = 0; i < revealCount; i++) {
      const [r, c] = cells[i];
      p[r][c] = sol[r][c];
    }
    return { solution: sol, puzzle: p };
  }

  // ══════════════════════════════════════════════════════════════
  // ── START GAME ──
  // ══════════════════════════════════════════════════════════════
  function startGame() {
    gameSerial++;
    if (gameMode === 'hitori') {
      const g = generateHitori(gridSize, difficulty);
      if (!g) { alert('Could not generate puzzle — please try again'); return; }
      solution = g.solution;
      puzzle = g.puzzle;
      playerMarks = Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
      playerGrid = [];
    } else {
      const g = generateBinairo(gridSize, difficulty);
      if (!g) { alert('Could not generate puzzle — please try again'); return; }
      solution = g.solution;
      puzzle = g.puzzle;
      playerGrid = puzzle.map(r => [...r]);
      playerMarks = [];
    }
    moveCount = 0; hintsUsed = 0; checksUsed = 0; moveHistory = [];
    maxHints = difficulty === 'easy' ? 5 : difficulty === 'medium' ? 3 : 2;
    renderGame(); showScreen('game'); startTimer();
  }

  // ══════════════════════════════════════════════════════════════
  // ── RENDER ──
  // ══════════════════════════════════════════════════════════════
  function renderGame() {
    const n = gridSize;
    $('game-mode-label').textContent = `${MODE_TITLES[gameMode].toUpperCase()} · ${n}×${n} · ${difficulty.toUpperCase()}`;
    $('hint-count').textContent = `(${maxHints - hintsUsed})`;
    $('btn-hint').disabled = hintsUsed >= maxHints;
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); updateLiveScore();
  }

  function renderGrid() {
    const n = gridSize, grid = $('grid');
    const layout = computeLayout();
    const cs = layout.cellSize;
    grid.style.gridTemplateColumns = `repeat(${n}, ${cs}px)`;
    grid.style.gridTemplateRows = `repeat(${n}, ${cs}px)`;
    grid.innerHTML = '';
    const fs = Math.max(13, cs * 0.45);

    // Compute violations for live feedback
    const violations = computeViolations();

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell'; cell.dataset.row = r; cell.dataset.col = c;
        cell.style.fontSize = `${fs}px`;

        if (gameMode === 'hitori') {
          // Always show the number
          cell.textContent = puzzle[r][c];
          const mark = playerMarks[r][c];
          if (mark === 1) cell.classList.add('hitori-black');
          else if (mark === 2) cell.classList.add('hitori-dot');
          else cell.classList.add('hitori-unmarked');
        } else {
          // Binairo
          const isGiven = puzzle[r][c] !== -1;
          const v = playerGrid[r][c];
          if (isGiven) cell.classList.add('binairo-given');
          if (v === 0) cell.classList.add('binairo-zero');
          else if (v === 1) cell.classList.add('binairo-one');
          else cell.classList.add('binairo-empty');
          cell.textContent = v === -1 ? '' : v;
        }

        if (violations.has(`${r},${c}`)) cell.classList.add('violation');

        const key = `${r},${c}`;
        if (animateCells.has(key)) {
          cell.classList.add(`anim-${animType}`);
          cell.addEventListener('animationend', () => cell.classList.remove(`anim-${animType}`), { once: true });
        }
        grid.appendChild(cell);
      }
    }
    animateCells.clear();
  }

  // Compute violations — cells that currently break a rule. Used for live red tint.
  function computeViolations() {
    const v = new Set();
    const n = gridSize;
    if (gameMode === 'hitori') {
      // Adjacent blacks
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (playerMarks[r][c] !== 1) continue;
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n && playerMarks[nr][nc] === 1) {
              v.add(`${r},${c}`); v.add(`${nr},${nc}`);
            }
          }
        }
      }
      // Duplicate whites (among unmarked + dotted cells) in a row/col
      for (let r = 0; r < n; r++) {
        const seen = {};
        for (let c = 0; c < n; c++) {
          if (playerMarks[r][c] === 1) continue;         // blacks excluded
          const val = puzzle[r][c];
          (seen[val] = seen[val] || []).push(c);
        }
        for (const val in seen) {
          if (seen[val].length > 1) {
            for (const c of seen[val]) v.add(`${r},${c}`);
          }
        }
      }
      for (let c = 0; c < n; c++) {
        const seen = {};
        for (let r = 0; r < n; r++) {
          if (playerMarks[r][c] === 1) continue;
          const val = puzzle[r][c];
          (seen[val] = seen[val] || []).push(r);
        }
        for (const val in seen) {
          if (seen[val].length > 1) {
            for (const r of seen[val]) v.add(`${r},${c}`);
          }
        }
      }
    } else {
      // Binairo
      // Three in a row (horizontal)
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n - 2; c++) {
          const a = playerGrid[r][c], b = playerGrid[r][c + 1], cc = playerGrid[r][c + 2];
          if (a !== -1 && a === b && a === cc) {
            v.add(`${r},${c}`); v.add(`${r},${c + 1}`); v.add(`${r},${c + 2}`);
          }
        }
      }
      // Three in a column
      for (let c = 0; c < n; c++) {
        for (let r = 0; r < n - 2; r++) {
          const a = playerGrid[r][c], b = playerGrid[r + 1][c], cc = playerGrid[r + 2][c];
          if (a !== -1 && a === b && a === cc) {
            v.add(`${r},${c}`); v.add(`${r + 1},${c}`); v.add(`${r + 2},${c}`);
          }
        }
      }
      // Balance overrun (row has more than n/2 of either)
      for (let r = 0; r < n; r++) {
        let zeros = 0, ones = 0;
        for (let c = 0; c < n; c++) {
          if (playerGrid[r][c] === 0) zeros++;
          else if (playerGrid[r][c] === 1) ones++;
        }
        if (zeros > n / 2 || ones > n / 2) {
          for (let c = 0; c < n; c++) {
            if (puzzle[r][c] === -1 && playerGrid[r][c] !== -1) v.add(`${r},${c}`);
          }
        }
      }
      for (let c = 0; c < n; c++) {
        let zeros = 0, ones = 0;
        for (let r = 0; r < n; r++) {
          if (playerGrid[r][c] === 0) zeros++;
          else if (playerGrid[r][c] === 1) ones++;
        }
        if (zeros > n / 2 || ones > n / 2) {
          for (let r = 0; r < n; r++) {
            if (puzzle[r][c] === -1 && playerGrid[r][c] !== -1) v.add(`${r},${c}`);
          }
        }
      }
    }
    return v;
  }

  // ══════════════════════════════════════════════════════════════
  // ── CELL TAP ──
  // Tap cycles through the cell's states.
  // Hitori: unmarked (0) → black (1) → white-dot (2) → unmarked (0)
  // Binairo: empty (-1) → 0 → 1 → empty (-1). Given cells don't cycle.
  // ══════════════════════════════════════════════════════════════
  $('grid').addEventListener('click', e => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
    handleCellTap(r, c);
  });

  function handleCellTap(r, c) {
    if (gameMode === 'hitori') {
      const prev = playerMarks[r][c];
      const next = (prev + 1) % 3;
      playerMarks[r][c] = next;
      moveHistory.push({ type: 'hitori-mark', row: r, col: c, prev, next });
      moveCount++;
      if (next === 1) sfx.markBlack();
      else if (next === 2) sfx.markDot();
      else sfx.clearMark();
      animateCells.add(`${r},${c}`); animType = 'pop-in';
    } else {
      if (puzzle[r][c] !== -1) {
        // Given cell — small bounce/ignore
        sfx.tap();
        animateCells.add(`${r},${c}`); animType = 'shake';
        renderGrid();
        return;
      }
      const prev = playerGrid[r][c];
      // -1 → 0 → 1 → -1
      const next = prev === -1 ? 0 : prev === 0 ? 1 : -1;
      playerGrid[r][c] = next;
      moveHistory.push({ type: 'binairo-set', row: r, col: c, prev, next });
      moveCount++;
      if (next === 0) sfx.toggle0();
      else if (next === 1) sfx.toggle1();
      else sfx.clearMark();
      animateCells.add(`${r},${c}`); animType = 'pop-in';
    }
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); updateLiveScore();
    autoCheckCompletion();
  }

  // ══════════════════════════════════════════════════════════════
  // ── AUTO-CHECK / TIMER ──
  // ══════════════════════════════════════════════════════════════
  function autoCheckCompletion() {
    const result = validateGrid();
    if (!result.complete) return;
    if (result.valid) {
      cancelAnimationFrame(timerRAF);
      const startSerial = gameSerial;
      const cells = $('grid').querySelectorAll('.cell');
      cells.forEach(cell => {
        const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
        const delay = (r + c) * 60;
        setTimeout(() => {
          if (gameSerial !== startSerial) return;
          if (!cell.isConnected) return;
          cell.classList.add('anim-win-ripple');
          cell.addEventListener('animationend', () => cell.classList.remove('anim-win-ripple'), { once: true });
        }, delay);
      });
      setTimeout(() => {
        if (gameSerial !== startSerial) return;
        showWin();
      }, 1200);
    }
  }

  function startTimer() { cancelAnimationFrame(timerRAF); timerStart = performance.now(); tickTimer(); }
  function tickTimer() {
    const s = Math.floor((performance.now() - timerStart) / 1000);
    $('timer').textContent = `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
    updateLiveScore();
    timerRAF = requestAnimationFrame(tickTimer);
  }
  function getElapsedFormatted() { const s = Math.floor((performance.now() - timerStart) / 1000); return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`; }

  // ══════════════════════════════════════════════════════════════
  // ── UNDO / CLEAR / HINT ──
  // ══════════════════════════════════════════════════════════════
  function undoLastMove() {
    if (!moveHistory.length) return;
    const e = moveHistory.pop();
    if (e.type === 'hitori-mark') {
      playerMarks[e.row][e.col] = e.prev;
      moveCount = Math.max(0, moveCount - 1);
    } else if (e.type === 'binairo-set') {
      playerGrid[e.row][e.col] = e.prev;
      moveCount = Math.max(0, moveCount - 1);
    } else if (e.type === 'clear-hitori') {
      playerMarks = e.prevMarks.map(row => [...row]);
    } else if (e.type === 'clear-binairo') {
      playerGrid = e.prevGrid.map(row => [...row]);
    } else if (e.type === 'hint') {
      if (gameMode === 'hitori') playerMarks[e.row][e.col] = e.prev;
      else playerGrid[e.row][e.col] = e.prev;
      moveCount = Math.max(0, moveCount - 1);
      hintsUsed = Math.max(0, hintsUsed - 1);
      $('hint-count').textContent = `(${maxHints - hintsUsed})`;
      $('btn-hint').disabled = hintsUsed >= maxHints;
    }
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); updateLiveScore();
    sfx.undo();
  }

  function clearPlayerCells() {
    if (gameMode === 'hitori') {
      const prevMarks = playerMarks.map(row => [...row]);
      let any = false;
      for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++) if (playerMarks[r][c] !== 0) any = true;
      if (!any) return;
      moveHistory.push({ type: 'clear-hitori', prevMarks });
      playerMarks = Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
    } else {
      const prevGrid = playerGrid.map(row => [...row]);
      let any = false;
      for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++)
        if (puzzle[r][c] === -1 && playerGrid[r][c] !== -1) any = true;
      if (!any) return;
      moveHistory.push({ type: 'clear-binairo', prevGrid });
      playerGrid = puzzle.map(row => [...row]);
    }
    $('btn-undo').disabled = false;
    renderGrid(); updateLiveScore();
    sfx.clear();
  }

  function giveHint() {
    if (hintsUsed >= maxHints) return;
    const n = gridSize;
    if (gameMode === 'hitori') {
      // Find an unmarked cell where we know the correct state
      const options = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const should = solution[r][c] ? 1 : 2;  // black or "not black" (white-dot)
          if (playerMarks[r][c] !== should) options.push([r, c, should, playerMarks[r][c]]);
        }
      }
      if (!options.length) return;
      const [r, c, should, prev] = options[Math.floor(Math.random() * options.length)];
      playerMarks[r][c] = should;
      moveHistory.push({ type: 'hint', row: r, col: c, prev, next: should });
      animateCells.add(`${r},${c}`); animType = 'hint';
    } else {
      const options = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (puzzle[r][c] !== -1) continue;
          if (playerGrid[r][c] !== solution[r][c]) options.push([r, c, solution[r][c], playerGrid[r][c]]);
        }
      }
      if (!options.length) return;
      const [r, c, correct, prev] = options[Math.floor(Math.random() * options.length)];
      playerGrid[r][c] = correct;
      moveHistory.push({ type: 'hint', row: r, col: c, prev, next: correct });
      animateCells.add(`${r},${c}`); animType = 'hint';
    }
    moveCount++; hintsUsed++;
    $('hint-count').textContent = `(${maxHints - hintsUsed})`;
    $('btn-hint').disabled = hintsUsed >= maxHints;
    $('btn-undo').disabled = false;
    renderGrid(); updateLiveScore();
    sfx.hint();
    autoCheckCompletion();
  }

  // ══════════════════════════════════════════════════════════════
  // ── VALIDATION ──
  // ══════════════════════════════════════════════════════════════
  // "complete" means: every decision has been made.
  // Hitori: every cell has been decided (black OR explicitly-white via dot; unmarked cells are incomplete).
  //   ACTUALLY the usual convention is that unmarked = white, so "complete" just means the grid is valid.
  //   We'll treat unmarked as white.
  // Binairo: every cell has 0 or 1.
  function validateGrid() {
    const n = gridSize;
    if (gameMode === 'hitori') return validateHitori(n);
    return validateBinairo(n);
  }

  function validateHitori(n) {
    const errors = new Set();
    const isBlack = (r, c) => playerMarks[r][c] === 1;

    // 1. No two adjacent blacks
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!isBlack(r, c)) continue;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && isBlack(nr, nc)) {
            errors.add(`${r},${c}`); errors.add(`${nr},${nc}`);
          }
        }
      }
    }

    // 2. All whites connected — if not, find the smaller disconnected piece and flag those cells
    const blackArr = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => isBlack(r, c)));
    const connected = checkWhitesConnected(blackArr, n);
    if (!connected) {
      // Find all connected components of whites, flag all but the largest
      const components = findWhiteComponents(blackArr, n);
      if (components.length > 1) {
        components.sort((a, b) => b.length - a.length);
        for (let i = 1; i < components.length; i++) {
          for (const [r, c] of components[i]) errors.add(`${r},${c}`);
        }
      }
    }

    // 3. No duplicate whites in any row/col
    for (let r = 0; r < n; r++) {
      const seen = {};
      for (let c = 0; c < n; c++) {
        if (isBlack(r, c)) continue;
        const v = puzzle[r][c];
        (seen[v] = seen[v] || []).push(c);
      }
      for (const v in seen) if (seen[v].length > 1) for (const c of seen[v]) errors.add(`${r},${c}`);
    }
    for (let c = 0; c < n; c++) {
      const seen = {};
      for (let r = 0; r < n; r++) {
        if (isBlack(r, c)) continue;
        const v = puzzle[r][c];
        (seen[v] = seen[v] || []).push(r);
      }
      for (const v in seen) if (seen[v].length > 1) for (const r of seen[v]) errors.add(`${r},${c}`);
    }

    // "complete" means: no outstanding errors AND at least one black placed.
    // This governs auto-win triggering. Manual Check always reports errors (below)
    // regardless of complete status — the caller decides what to do.
    let hasBlack = false;
    for (let r = 0; r < n && !hasBlack; r++)
      for (let c = 0; c < n && !hasBlack; c++)
        if (isBlack(r, c)) hasBlack = true;

    const valid = errors.size === 0 && hasBlack;
    const complete = valid;          // only "complete" if the puzzle is actually solved
    return { complete, valid, errorCells: [...errors] };
  }

  // Find all connected components of white (non-black) cells
  function findWhiteComponents(black, n) {
    const visited = Array.from({ length: n }, () => Array(n).fill(false));
    const components = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (black[r][c] || visited[r][c]) continue;
        const comp = [];
        const stack = [[r, c]];
        while (stack.length > 0) {
          const [cr, cc] = stack.pop();
          if (cr < 0 || cr >= n || cc < 0 || cc >= n) continue;
          if (visited[cr][cc] || black[cr][cc]) continue;
          visited[cr][cc] = true;
          comp.push([cr, cc]);
          stack.push([cr + 1, cc], [cr - 1, cc], [cr, cc + 1], [cr, cc - 1]);
        }
        if (comp.length > 0) components.push(comp);
      }
    }
    return components;
  }

  function validateBinairo(n) {
    // Not complete if any empty cells
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (playerGrid[r][c] === -1) return { complete: false, valid: false, errorCells: [] };
    const errors = new Set();
    // Balance check
    for (let r = 0; r < n; r++) {
      let zeros = 0, ones = 0;
      for (let c = 0; c < n; c++) { if (playerGrid[r][c] === 0) zeros++; else ones++; }
      if (zeros !== n / 2 || ones !== n / 2) {
        for (let c = 0; c < n; c++) if (puzzle[r][c] === -1) errors.add(`${r},${c}`);
      }
    }
    for (let c = 0; c < n; c++) {
      let zeros = 0, ones = 0;
      for (let r = 0; r < n; r++) { if (playerGrid[r][c] === 0) zeros++; else ones++; }
      if (zeros !== n / 2 || ones !== n / 2) {
        for (let r = 0; r < n; r++) if (puzzle[r][c] === -1) errors.add(`${r},${c}`);
      }
    }
    // Three-in-a-row check
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n - 2; c++) {
        if (playerGrid[r][c] === playerGrid[r][c + 1] && playerGrid[r][c] === playerGrid[r][c + 2]) {
          for (const k of [c, c + 1, c + 2]) if (puzzle[r][k] === -1) errors.add(`${r},${k}`);
        }
      }
    }
    for (let c = 0; c < n; c++) {
      for (let r = 0; r < n - 2; r++) {
        if (playerGrid[r][c] === playerGrid[r + 1][c] && playerGrid[r][c] === playerGrid[r + 2][c]) {
          for (const k of [r, r + 1, r + 2]) if (puzzle[k][c] === -1) errors.add(`${k},${c}`);
        }
      }
    }
    // Unique rows
    const rowStrs = [];
    for (let r = 0; r < n; r++) rowStrs.push(playerGrid[r].join(''));
    for (let r1 = 0; r1 < n; r1++) {
      for (let r2 = r1 + 1; r2 < n; r2++) {
        if (rowStrs[r1] === rowStrs[r2]) {
          for (let c = 0; c < n; c++) {
            if (puzzle[r1][c] === -1) errors.add(`${r1},${c}`);
            if (puzzle[r2][c] === -1) errors.add(`${r2},${c}`);
          }
        }
      }
    }
    // Unique cols
    const colStrs = [];
    for (let c = 0; c < n; c++) {
      let s = '';
      for (let r = 0; r < n; r++) s += playerGrid[r][c];
      colStrs.push(s);
    }
    for (let c1 = 0; c1 < n; c1++) {
      for (let c2 = c1 + 1; c2 < n; c2++) {
        if (colStrs[c1] === colStrs[c2]) {
          for (let r = 0; r < n; r++) {
            if (puzzle[r][c1] === -1) errors.add(`${r},${c1}`);
            if (puzzle[r][c2] === -1) errors.add(`${r},${c2}`);
          }
        }
      }
    }
    return { complete: true, valid: errors.size === 0, errorCells: [...errors] };
  }

  // ══════════════════════════════════════════════════════════════
  // ── CHECK / WIN ──
  // ══════════════════════════════════════════════════════════════
  function checkSolution() {
    sfx.tap();
    checksUsed++;
    const result = validateGrid();
    if (!result.complete) { highlightErrors(result.errorCells); return; }
    if (result.valid) { cancelAnimationFrame(timerRAF); showWin(); }
    else highlightErrors(result.errorCells);
  }

  function highlightErrors(errorCells) {
    sfx.error();
    const errorSet = new Set(errorCells);
    $('grid').querySelectorAll('.cell').forEach(cell => {
      const key = `${cell.dataset.row},${cell.dataset.col}`;
      if (errorSet.has(key)) {
        cell.classList.add('error', 'anim-shake');
        setTimeout(() => {
          if (!cell.isConnected) return;
          cell.classList.remove('error', 'anim-shake');
        }, 1200);
      }
    });
  }

  function showWin() {
    const sc = calculateScore(), stars = getStars(sc.total), isNew = saveBestScore(sc.total);
    recordWin(gameMode, sc.total, stars);
    window.parent?.postMessage({ type: 'numberSquarez:win', gameId: 'numberSquarez5', mode: gameMode, score: sc.total, stars }, '*');
    const nw = checkAndUnlock(gameMode, gridSize, sc.total, difficulty, hintsUsed);
    $('win-time').textContent = getElapsedFormatted();
    $('win-moves').textContent = moveCount;
    document.querySelectorAll('.win-star').forEach(el => { el.classList.toggle('earned', parseInt(el.dataset.star) <= stars); });

    sfx.win();
    for (let i = 0; i < stars; i++) setTimeout(() => sfx.star(), 600 + i * 250);

    let h = `<div class="sb-row"><span class="sb-row-label">Base (${gridSize}×${gridSize} ${difficulty})</span><span class="sb-row-value positive">+${sc.base.toLocaleString()}</span></div>`;
    if (sc.timePenalty > 0) h += `<div class="sb-row"><span class="sb-row-label">Time penalty</span><span class="sb-row-value negative">\u2212${sc.timePenalty.toLocaleString()}</span></div>`;
    if (sc.hintPenalty > 0) h += `<div class="sb-row"><span class="sb-row-label">Hints (${hintsUsed})</span><span class="sb-row-value negative">\u2212${sc.hintPenalty.toLocaleString()}</span></div>`;
    if (sc.checkPenalty > 0) h += `<div class="sb-row"><span class="sb-row-label">Extra checks (${checksUsed - 1})</span><span class="sb-row-value negative">\u2212${sc.checkPenalty.toLocaleString()}</span></div>`;
    if (sc.movePenalty > 0) h += `<div class="sb-row"><span class="sb-row-label">Extra moves</span><span class="sb-row-value negative">\u2212${sc.movePenalty.toLocaleString()}</span></div>`;
    h += `<hr class="sb-divider"><div class="sb-row sb-total"><span class="sb-row-label">Total Score</span><span class="sb-row-value">${sc.total.toLocaleString()}</span></div>`;
    h += `<div class="sb-best ${isNew ? 'new-best' : ''}">${isNew ? '\uD83C\uDF89 New personal best!' : `Best: ${getBestScore().toLocaleString()}`}</div>`;
    $('score-breakdown').innerHTML = h;

    const ub = $('unlock-banner');
    if (nw) {
      ub.style.display = '';
      $('unlock-banner-text').textContent = `${nw}×${nw} Grid Unlocked!`;
      $('unlock-banner-sub').textContent = `Earned in ${MODE_TITLES[gameMode]}`;
      setTimeout(() => sfx.unlock(), 800);
    } else ub.style.display = 'none';
    $('win-overlay').classList.add('active');
  }

  // ══════════════════════════════════════════════════════════════
  // ── RESIZE ──
  // ══════════════════════════════════════════════════════════════
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (screens.game.classList.contains('active')) renderGrid();
    }, 150);
  });

  updateMenuScores();
  if (BIG_DIRECT_MODE && MODE_TITLES[BIG_DIRECT_MODE]) {
    gameMode = BIG_DIRECT_MODE;
    if (['easy', 'medium', 'hard'].includes(BIG_DIRECT_DIFFICULTY)) {
      difficulty = BIG_DIRECT_DIFFICULTY;
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('selected', b.dataset.diff === difficulty));
    }
    const sizes = getSizesForMode(gameMode);
    if (!sizes.includes(gridSize)) gridSize = sizes[0];
    $('setup-title').textContent = MODE_TITLES[gameMode];
    startGame();
  }
  document.addEventListener('contextmenu', e => e.preventDefault());

  // ══════════════════════════════════════════════════════════════
  // ── PWA SERVICE WORKER ──
  // ══════════════════════════════════════════════════════════════
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').then(reg => {
        console.log('[PWA] Service worker registered:', reg.scope);
      }).catch(err => {
        console.warn('[PWA] SW registration failed:', err);
      });
    });
  }
})();
