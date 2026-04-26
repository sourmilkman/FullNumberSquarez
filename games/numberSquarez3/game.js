(() => {
  'use strict';

  // ══════════════════════════════════════════════════════════════
  // ── STATE ──
  // ══════════════════════════════════════════════════════════════
  let gameMode = 'futoshiki';     // 'futoshiki' | 'kenken'
  let gridSize = 4;
  let difficulty = 'medium';
  let solution = [], puzzle = [], playerGrid = [];
  let timerStart = 0, timerRAF = 0;
  let moveCount = 0, hintsUsed = 0, maxHints = 3, checksUsed = 0;
  let moveHistory = [];
  let animateCells = new Set();
  let animType = 'pop-in';
  // Bumped on every startGame() / screen change that ends a game. Any setTimeout
  // scheduled mid-game captures the serial at schedule time and no-ops if it has
  // changed by the time the callback fires. Prevents the win overlay appearing
  // over a fresh puzzle, ripples hitting detached cells, etc.
  let gameSerial = 0;

  // Futoshiki: inequalities are stored as edges between adjacent cells.
  // Each edge: {r1, c1, r2, c2, op} where op is '<' meaning grid[r1][c1] < grid[r2][c2].
  // We only store edges for directly adjacent cells.
  let futoshikiEdges = [];

  // KenKen: cages. Each cage: {id, cells: [[r,c],...], op: '+'|'-'|'*'|'/'|'=', target: number}
  // '=' means single cell (just show target).
  let kenkenCages = [];
  let kenkenCellCage = []; // 2D array: which cage index each cell belongs to

  const KEY_PREFIX = 'ns3-';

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
    pickUp() { playTone(800, 0.06, 'triangle', 0.12, 0.005, 0.05); playNoise(0.04, 0.06, 3500); },
    place() { playTone(180, 0.18, 'sine', 0.2, 0.005, 0.15); playTone(120, 0.12, 'sine', 0.1, 0.01, 0.1); playNoise(0.06, 0.08, 800); },
    returnToTray() { playTone(500, 0.08, 'triangle', 0.1, 0.005, 0.06); playNoise(0.03, 0.04, 2500); },
    snapBack() { playTone(200, 0.1, 'sine', 0.08, 0.01, 0.08); playNoise(0.05, 0.04, 600); },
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
  // Futoshiki: 4,5,6,7. Start with 4,5 unlocked; 6 and 7 unlock via progression.
  // KenKen: 4,5,6. Start with 4 unlocked; 5 and 6 unlock via progression.
  // ══════════════════════════════════════════════════════════════
  const UNLOCK_SCORE = 2000;
  function getUnlocks(m) { try { return JSON.parse(localStorage.getItem(KEY_PREFIX + `unlocks-${m}`) || '{}'); } catch { return {}; } }
  function saveUnlocks(m, u) { localStorage.setItem(KEY_PREFIX + `unlocks-${m}`, JSON.stringify(u)); }

  function isGridUnlocked(m, s) {
    if (m === 'futoshiki') {
      if (s === 4 || s === 5) return true;
      return !!getUnlocks(m)[`grid${s}`];
    }
    if (m === 'kenken') {
      if (s === 4) return true;
      return !!getUnlocks(m)[`grid${s}`];
    }
    return false;
  }
  function checkAndUnlock(m, s, score, diff, hints) {
    const u = getUnlocks(m); let nw = null;
    if (m === 'futoshiki') {
      if (!u.grid6 && ((s === 5 && score >= UNLOCK_SCORE) || (s === 5 && diff === 'hard' && hints === 0))) { u.grid6 = true; nw = 6; }
      if (u.grid6 && !u.grid7 && ((s === 6 && score >= UNLOCK_SCORE) || (s === 6 && diff === 'hard' && hints === 0))) { u.grid7 = true; nw = 7; }
    } else if (m === 'kenken') {
      if (!u.grid5 && ((s === 4 && score >= UNLOCK_SCORE) || (s === 4 && diff === 'hard' && hints === 0))) { u.grid5 = true; nw = 5; }
      if (u.grid5 && !u.grid6 && ((s === 5 && score >= UNLOCK_SCORE) || (s === 5 && diff === 'hard' && hints === 0))) { u.grid6 = true; nw = 6; }
    }
    saveUnlocks(m, u); return nw;
  }
  function getNextUnlockHint(m) {
    const u = getUnlocks(m);
    if (m === 'futoshiki') {
      if (!u.grid6) return { size: 6, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 5×5 or beat 5×5 Hard with no hints` };
      if (!u.grid7) return { size: 7, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 6×6 or beat 6×6 Hard with no hints` };
    } else if (m === 'kenken') {
      if (!u.grid5) return { size: 5, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 4×4 or beat 4×4 Hard with no hints` };
      if (!u.grid6) return { size: 6, req: `Score ${UNLOCK_SCORE.toLocaleString()}+ on 5×5 or beat 5×5 Hard with no hints` };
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
    const sm = { 4: 1, 5: 1.5, 6: 2.2, 7: 3 };
    const dm = { easy: 1, medium: 2, hard: 3.5 };
    const modeMult = { futoshiki: 1.1, kenken: 1.3 };
    return Math.round(500 * (sm[gridSize] || 1) * (dm[difficulty] || 1) * (modeMult[gameMode] || 1));
  }
  function calculateScore() {
    const base = getBasePoints(), elapsed = Math.floor((performance.now() - timerStart) / 1000);
    const tp = Math.min(base, Math.floor(elapsed / 10) * Math.round(base * 0.01));
    const hp = hintsUsed * Math.round(base * 0.15);
    const cp = Math.max(0, checksUsed - 1) * Math.round(base * 0.05);
    const ec = gridSize * gridSize - countGivenCells();
    const mp = Math.max(0, moveCount - ec) * Math.round(base * 0.02);
    return { base, timePenalty: tp, hintPenalty: hp, checkPenalty: cp, movePenalty: mp, total: Math.max(0, base - tp - hp - cp - mp), elapsed };
  }
  function countGivenCells() { let c = 0; for (let r = 0; r < gridSize; r++) for (let cc = 0; cc < gridSize; cc++) if (puzzle[r][cc] !== 0) c++; return c; }
  function getStars(s) { const p = s / getBasePoints(); if (p >= 0.8) return 3; if (p >= 0.5) return 2; return 1; }
  function updateLiveScore() { $('live-score').textContent = calculateScore().total.toLocaleString(); }

  // ══════════════════════════════════════════════════════════════
  // ── MENU ──
  // ══════════════════════════════════════════════════════════════
  function updateMenuScores() {
    ['futoshiki', 'kenken'].forEach(m => {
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
    if (m === 'futoshiki') return [4, 5, 6, 7];
    if (m === 'kenken') return [4, 5, 6];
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
  const MODE_TITLES = { futoshiki: 'Futoshiki', kenken: 'KenKen' };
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
  $('btn-back').addEventListener('click', () => { sfx.tap(); gameSerial++; cancelAnimationFrame(timerRAF); cancelDrag(); showScreen('setup'); });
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
      futoshiki: `<h3>Futoshiki</h3>
        <p>A Latin square with inequality constraints. Fill the grid so:</p>
        <ul><li>Each number from 1 to n appears exactly once in every row.</li>
        <li>Each number from 1 to n appears exactly once in every column.</li>
        <li>Every <strong>&lt;</strong> and <strong>&gt;</strong> sign between adjacent cells must be satisfied.</li></ul>
        <p>Tip: look for cells that can only hold one value given the Latin-square rule combined with their surrounding inequalities.</p>`,
      kenken: `<h3>KenKen</h3>
        <p>Also called Calcudoku. The grid is divided into <strong>cages</strong> — small groups of cells outlined by thick borders.</p>
        <ul><li>Each number from 1 to n appears exactly once in every row and column.</li>
        <li>Each cage shows a target and an operator (e.g. <code>12×</code> or <code>7+</code>). The numbers inside the cage must combine using that operator to make the target.</li>
        <li>Single-cell cages just show the number directly.</li>
        <li>For subtraction and division cages (always 2 cells), the result is taken as the positive value: e.g. <code>3−</code> is satisfied by 5 and 2 in any order.</li>
        <li><strong>Numbers can repeat inside a cage</strong>, but still cannot repeat in the same row or column.</li></ul>`,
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

    let fixedH = 48 + 20 + 44 + 24 + 30;
    const availH = vh - fixedH;
    const gridBudgetH = Math.floor(availH * 0.52);
    const trayBudgetH = availH - gridBudgetH;

    // Inequality symbols need 14-16px of visual breathing room around grid.
    // Cage labels tuck into cell corners so no extra padding.
    const sidePad = gameMode === 'futoshiki' ? 56 : 48;
    const topPad = gameMode === 'futoshiki' ? 20 : 0;
    const maxCellFromW = Math.floor((vw - sidePad) / n) - 2;
    const maxCellFromH = Math.floor((gridBudgetH - topPad) / n) - 2;
    const cellSize = Math.max(30, Math.min(maxCellFromW, maxCellFromH, 72));

    // Tray — always 1..n numbers
    const trayGap = 6, trayPadding = 8;
    const availTrayW = vw - 48 - trayPadding * 2;
    const itemCount = n;
    const perRow = Math.min(itemCount, 7);
    let traySize = Math.floor((availTrayW - (perRow - 1) * trayGap) / perRow);
    traySize = Math.max(40, Math.min(traySize, 64));
    const rowsNeeded = Math.ceil(itemCount / perRow);
    const maxSize = Math.floor((trayBudgetH - 40) / rowsNeeded) - trayGap;
    if (maxSize > 20 && maxSize < traySize) traySize = maxSize;

    const trayFont = Math.max(13, Math.floor(traySize * 0.46));

    return { cellSize, traySize, trayFont };
  }

  // ══════════════════════════════════════════════════════════════
  // ── SHARED: LATIN SQUARE GENERATION ──
  // ══════════════════════════════════════════════════════════════
  function generateLatinSquare(n) {
    const g = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(((r + c) % n) + 1);
      g.push(row);
    }
    return shuffleLatinSquare(g, n);
  }
  function shuffleLatinSquare(g, n) {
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
  // ── FUTOSHIKI GENERATION ──
  // ══════════════════════════════════════════════════════════════
  // Generate inequality edges from the Latin-square solution.
  // Difficulty controls: (a) fraction of cells revealed, (b) fraction of edges revealed.
  // Easy: more cells + more edges. Hard: fewer cells + fewer edges.
  function generateFutoshiki(n, diff) {
    const sol = generateLatinSquare(n);
    const edges = [];
    // Consider every adjacent pair (horizontal and vertical).
    const candidates = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n - 1; c++) candidates.push({ r1: r, c1: c, r2: r, c2: c + 1 });
      if (r < n - 1) for (let c = 0; c < n; c++) candidates.push({ r1: r, c1: c, r2: r + 1, c2: c });
    }
    // Shuffle candidates
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    // Pick a fraction of edges
    const edgeFrac = diff === 'easy' ? 0.45 : diff === 'medium' ? 0.30 : 0.22;
    const edgeCount = Math.max(n, Math.floor(candidates.length * edgeFrac));
    for (let i = 0; i < edgeCount; i++) {
      const e = candidates[i];
      const v1 = sol[e.r1][e.c1], v2 = sol[e.r2][e.c2];
      edges.push({ r1: e.r1, c1: e.c1, r2: e.r2, c2: e.c2, op: v1 < v2 ? '<' : '>' });
    }

    // Puzzle: reveal some cells
    const revealFrac = diff === 'easy' ? 0.35 : diff === 'medium' ? 0.20 : 0.10;
    const p = Array.from({ length: n }, () => Array(n).fill(0));
    const cellIdx = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cellIdx.push([r, c]);
    for (let i = cellIdx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cellIdx[i], cellIdx[j]] = [cellIdx[j], cellIdx[i]];
    }
    const revealCount = Math.max(0, Math.floor(n * n * revealFrac));
    for (let i = 0; i < revealCount; i++) {
      const [r, c] = cellIdx[i];
      p[r][c] = sol[r][c];
    }
    return { solution: sol, puzzle: p, edges };
  }

  // ══════════════════════════════════════════════════════════════
  // ── KENKEN GENERATION ──
  // ══════════════════════════════════════════════════════════════
  // Algorithm:
  // 1. Generate a Latin square as the solution.
  // 2. Partition grid into cages via a flood-fill: pick random seeds, grow them.
  // 3. For each cage, pick an operator appropriate to its size and values.
  //    - size 1: op '=', target = value
  //    - size 2: 50% +, 30% −, 15% ×, 5% ÷ (if integer division works)
  //    - size >= 3: 60% +, 40% ×
  // 4. Difficulty controls cage size distribution (harder = larger cages) and cells revealed.
  function generateKenKen(n, diff) {
    const sol = generateLatinSquare(n);

    // Target average cage size by difficulty
    const targetAvgCageSize = diff === 'easy' ? 2.0 : diff === 'medium' ? 2.6 : 3.2;
    const numCages = Math.round((n * n) / targetAvgCageSize);

    // Partition grid into cages using a random flood-fill approach
    const cellCage = Array.from({ length: n }, () => Array(n).fill(-1));
    const cages = [];
    const seeds = [];
    const allCells = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) allCells.push([r, c]);
    // Shuffle
    for (let i = allCells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allCells[i], allCells[j]] = [allCells[j], allCells[i]];
    }
    // First pass: place numCages seeds
    for (let i = 0; i < numCages && i < allCells.length; i++) {
      const [r, c] = allCells[i];
      cellCage[r][c] = i;
      cages.push({ id: i, cells: [[r, c]] });
      seeds.push(i);
    }

    // Flood-fill: iterate until all cells are assigned.
    // At each step, pick a random unassigned cell adjacent to an assigned one, join it to that cage
    // (respecting max-size limits).
    const MAX_CAGE_SIZE = diff === 'easy' ? 3 : diff === 'medium' ? 4 : 5;
    let assigned = numCages;
    let iterLimit = n * n * 10;
    while (assigned < n * n && iterLimit-- > 0) {
      // Find any unassigned cell
      let targetCell = null;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (cellCage[r][c] === -1) { targetCell = [r, c]; break; }
        }
        if (targetCell) break;
      }
      if (!targetCell) break;
      const [tr, tc] = targetCell;
      // Look at neighbours: if any is assigned, join that cage (if it has room)
      const neighbours = [[tr - 1, tc], [tr + 1, tc], [tr, tc - 1], [tr, tc + 1]]
        .filter(([r, c]) => r >= 0 && r < n && c >= 0 && c < n && cellCage[r][c] !== -1);
      // Shuffle neighbours for randomness
      for (let i = neighbours.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [neighbours[i], neighbours[j]] = [neighbours[j], neighbours[i]];
      }
      let joined = false;
      for (const [nr, nc] of neighbours) {
        const cageId = cellCage[nr][nc];
        if (cages[cageId].cells.length < MAX_CAGE_SIZE) {
          cellCage[tr][tc] = cageId;
          cages[cageId].cells.push([tr, tc]);
          assigned++;
          joined = true;
          break;
        }
      }
      if (!joined) {
        // All neighbour cages are full; start a new singleton cage
        const newId = cages.length;
        cellCage[tr][tc] = newId;
        cages.push({ id: newId, cells: [[tr, tc]] });
        assigned++;
      }
    }

    // Assign operators + targets to each cage
    for (const cage of cages) {
      const vals = cage.cells.map(([r, c]) => sol[r][c]);
      if (cage.cells.length === 1) {
        cage.op = '=';
        cage.target = vals[0];
      } else if (cage.cells.length === 2) {
        // Two-cell cage: pick op
        const [a, b] = vals;
        const rand = Math.random();
        if (rand < 0.45) {
          cage.op = '+'; cage.target = a + b;
        } else if (rand < 0.75) {
          cage.op = '-'; cage.target = Math.abs(a - b);
        } else if (rand < 0.92) {
          cage.op = '*'; cage.target = a * b;
        } else {
          // Division only if one divides the other cleanly
          const hi = Math.max(a, b), lo = Math.min(a, b);
          if (hi % lo === 0) {
            cage.op = '/'; cage.target = hi / lo;
          } else {
            cage.op = '+'; cage.target = a + b;
          }
        }
      } else {
        // 3+ cells: use + or ×
        if (Math.random() < 0.55) {
          cage.op = '+'; cage.target = vals.reduce((a, b) => a + b, 0);
        } else {
          cage.op = '*'; cage.target = vals.reduce((a, b) => a * b, 1);
        }
      }
    }

    // Puzzle: for KenKen, typically NO cells are revealed (cages do the work).
    // For easy, we reveal a few to give a leg up.
    const revealFrac = diff === 'easy' ? 0.12 : diff === 'medium' ? 0.04 : 0.0;
    const p = Array.from({ length: n }, () => Array(n).fill(0));
    if (revealFrac > 0) {
      const cellIdx = [];
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cellIdx.push([r, c]);
      for (let i = cellIdx.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [cellIdx[i], cellIdx[j]] = [cellIdx[j], cellIdx[i]];
      }
      const revealCount = Math.max(0, Math.floor(n * n * revealFrac));
      for (let i = 0; i < revealCount; i++) {
        const [r, c] = cellIdx[i];
        p[r][c] = sol[r][c];
      }
    }

    return { solution: sol, puzzle: p, cages, cellCage };
  }

  // ══════════════════════════════════════════════════════════════
  // ── START GAME ──
  // ══════════════════════════════════════════════════════════════
  function startGame() {
    gameSerial++;              // invalidates any in-flight deferred callbacks from a previous game
    cancelDrag();              // belt-and-braces: kill any lingering drag state
    if (gameMode === 'futoshiki') {
      const g = generateFutoshiki(gridSize, difficulty);
      solution = g.solution;
      puzzle = g.puzzle;
      futoshikiEdges = g.edges;
      kenkenCages = []; kenkenCellCage = [];
    } else {
      const g = generateKenKen(gridSize, difficulty);
      solution = g.solution;
      puzzle = g.puzzle;
      kenkenCages = g.cages;
      kenkenCellCage = g.cellCage;
      futoshikiEdges = [];
    }
    playerGrid = puzzle.map(r => [...r]);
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

    $('ineq-layer').style.display = 'none';
    $('cage-layer').style.display = 'none';
    $('tray-label').textContent = 'Drag numbers into the grid';

    if (gameMode === 'futoshiki') $('ineq-layer').style.display = '';
    if (gameMode === 'kenken') $('cage-layer').style.display = '';

    $('hint-count').textContent = `(${maxHints - hintsUsed})`;
    $('btn-hint').disabled = hintsUsed >= maxHints;
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); renderTray(); updateLiveScore();
  }

  function renderGrid() {
    const n = gridSize, grid = $('grid');
    const layout = computeLayout();
    const cs = layout.cellSize;

    grid.style.gridTemplateColumns = `repeat(${n}, ${cs}px)`;
    grid.style.gridTemplateRows = `repeat(${n}, ${cs}px)`;
    grid.innerHTML = '';

    const fs = Math.max(14, cs * 0.45);

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell'; cell.dataset.row = r; cell.dataset.col = c;
        cell.style.fontSize = `${fs}px`;

        if (puzzle[r][c] !== 0) {
          cell.classList.add('given');
          cell.textContent = puzzle[r][c];
        } else if (playerGrid[r][c] !== 0) {
          cell.classList.add('filled');
          cell.textContent = playerGrid[r][c];
          cell.style.cursor = 'grab';
        } else {
          cell.classList.add('empty');
        }

        const key = `${r},${c}`;
        if (animateCells.has(key)) {
          cell.classList.add(`anim-${animType}`);
          cell.addEventListener('animationend', () => cell.classList.remove(`anim-${animType}`), { once: true });
        }

        grid.appendChild(cell);
      }
    }
    animateCells.clear();

    if (gameMode === 'futoshiki') renderInequalities(n, cs);
    if (gameMode === 'kenken') renderCages(n, cs);

    const tray = $('tray-section');
    tray.style.setProperty('--tray-size', layout.traySize + 'px');
    tray.style.setProperty('--tray-font', layout.trayFont + 'px');
  }

  // ── Futoshiki inequality rendering ──
  function renderInequalities(n, cs) {
    const host = $('ineq-layer');
    host.innerHTML = '';
    const gridEl = $('grid');
    host.style.width = gridEl.offsetWidth + 'px';
    host.style.height = gridEl.offsetHeight + 'px';

    const border = 2, gap = 2;
    const ineqSize = Math.max(16, Math.min(24, cs * 0.32));
    const ineqFont = Math.max(11, ineqSize * 0.65);

    for (const edge of futoshikiEdges) {
      const el = document.createElement('div');
      el.className = 'ineq-symbol';
      el.style.setProperty('--ineq-size', ineqSize + 'px');
      el.style.setProperty('--ineq-font', ineqFont + 'px');

      // Position at midpoint of the shared edge
      const isHorizontal = edge.r1 === edge.r2; // side-by-side cells
      let cx, cy, symbol;
      if (isHorizontal) {
        // Edge between (r, c1) and (r, c2=c1+1) — vertical gap, use < or >
        cx = border + (edge.c1 + 1) * cs + (edge.c1 + 0.5) * gap;
        cy = border + edge.r1 * cs + (edge.r1 + 0.5) * cs / cs + cs / 2 + edge.r1 * gap;
        // Simpler: centre of row r1
        cy = border + edge.r1 * (cs + gap) + cs / 2;
        symbol = edge.op; // '<' or '>'
      } else {
        // Vertical edge: cells stacked. Use ∧ (less-than upward) or ∨ (greater-than downward).
        cx = border + edge.c1 * (cs + gap) + cs / 2;
        cy = border + (edge.r1 + 1) * cs + (edge.r1 + 0.5) * gap;
        // For vertical: op '<' means top < bottom, render as ∧ (peak up-point means "this is less")
        // op '>' means top > bottom, render as ∨
        symbol = edge.op === '<' ? '∧' : '∨';
      }

      el.style.left = cx + 'px';
      el.style.top = cy + 'px';
      el.textContent = symbol;

      // Live feedback: highlight satisfied/violated when both cells are filled
      const v1 = playerGrid[edge.r1][edge.c1];
      const v2 = playerGrid[edge.r2][edge.c2];
      if (v1 !== 0 && v2 !== 0) {
        const satisfied = (edge.op === '<') ? v1 < v2 : v1 > v2;
        el.classList.add(satisfied ? 'satisfied' : 'violated');
      }

      host.appendChild(el);
    }
  }

  // ── KenKen cage rendering ──
  // Draw thick borders ONLY on edges where adjacent cells belong to different cages
  // (and on the outer perimeter). Draw cage labels in the top-left cell of each cage.
  function renderCages(n, cs) {
    const host = $('cage-layer');
    host.innerHTML = '';
    const gridEl = $('grid');
    host.style.width = gridEl.offsetWidth + 'px';
    host.style.height = gridEl.offsetHeight + 'px';

    const border = 2, gap = 2;
    const thickness = Math.max(2, Math.floor(cs * 0.06));

    // Compute per-cage satisfaction for live visual feedback
    const cageSat = {};
    for (const cage of kenkenCages) {
      const vals = cage.cells.map(([r, c]) => playerGrid[r][c]);
      const allFilled = vals.every(v => v !== 0);
      if (!allFilled) { cageSat[cage.id] = null; continue; }
      cageSat[cage.id] = evalCage(cage, vals);
    }

    // For each cell boundary inside the grid, if the two adjacent cells belong to different cages,
    // draw a thick border line between them.
    // Also draw the outer perimeter as thick border for the whole grid (cage 0, 1, etc. all border outside).
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const thisCage = kenkenCellCage[r][c];
        const thisSat = cageSat[thisCage];

        // Top edge
        if (r === 0) {
          addBorderLine(host, border + c * (cs + gap) - thickness / 2, border - thickness, cs + thickness, thickness, thisSat);
        } else if (kenkenCellCage[r - 1][c] !== thisCage) {
          const y = border + r * cs + (r - 0.5) * gap; // the gap between row r-1 and row r
          addBorderLine(host, border + c * (cs + gap) - thickness / 2, y - thickness / 2, cs + thickness, thickness, thisSat);
        }
        // Left edge
        if (c === 0) {
          addBorderLine(host, border - thickness, border + r * (cs + gap) - thickness / 2, thickness, cs + thickness, thisSat);
        } else if (kenkenCellCage[r][c - 1] !== thisCage) {
          const x = border + c * cs + (c - 0.5) * gap;
          addBorderLine(host, x - thickness / 2, border + r * (cs + gap) - thickness / 2, thickness, cs + thickness, thisSat);
        }
        // Right edge (only on rightmost column)
        if (c === n - 1) {
          addBorderLine(host, border + n * cs + (n - 1) * gap, border + r * (cs + gap) - thickness / 2, thickness, cs + thickness, thisSat);
        }
        // Bottom edge (only on bottom row)
        if (r === n - 1) {
          addBorderLine(host, border + c * (cs + gap) - thickness / 2, border + n * cs + (n - 1) * gap, cs + thickness, thickness, thisSat);
        }
      }
    }

    // Cage labels: place in top-left cell of each cage (earliest in row-major order)
    const labelFont = Math.max(8, Math.floor(cs * 0.22));
    for (const cage of kenkenCages) {
      // Sort cells: topmost row, then leftmost col
      const sorted = [...cage.cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const [lr, lc] = sorted[0];
      const label = document.createElement('div');
      label.className = 'cage-label';
      label.style.setProperty('--cage-label-font', labelFont + 'px');
      const opStr = cage.op === '=' ? '' : (cage.op === '*' ? '×' : cage.op === '/' ? '÷' : cage.op);
      label.textContent = `${cage.target}${opStr}`;
      // Offset a few px from the cell's top-left
      label.style.left = (border + lc * (cs + gap) + 3) + 'px';
      label.style.top = (border + lr * (cs + gap) + 2) + 'px';
      if (cageSat[cage.id] === true) label.classList.add('satisfied');
      host.appendChild(label);
    }
  }
  function addBorderLine(host, left, top, width, height, satisfied) {
    const el = document.createElement('div');
    el.className = 'cage-border';
    if (satisfied === true) el.classList.add('satisfied');
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = width + 'px';
    el.style.height = height + 'px';
    host.appendChild(el);
  }

  // Evaluate whether a cage's values satisfy its target. Returns true/false.
  function evalCage(cage, vals) {
    switch (cage.op) {
      case '=': return vals[0] === cage.target;
      case '+': return vals.reduce((a, b) => a + b, 0) === cage.target;
      case '*': return vals.reduce((a, b) => a * b, 1) === cage.target;
      case '-': {
        if (vals.length !== 2) return false;
        return Math.abs(vals[0] - vals[1]) === cage.target;
      }
      case '/': {
        if (vals.length !== 2) return false;
        const hi = Math.max(vals[0], vals[1]), lo = Math.min(vals[0], vals[1]);
        if (lo === 0) return false;
        return hi % lo === 0 && hi / lo === cage.target;
      }
    }
    return false;
  }

  function renderTray() {
    const tray = $('number-tray'); tray.innerHTML = '';
    const needed = getNeededNumbers();
    needed.forEach((val, idx) => {
      const el = document.createElement('div');
      el.className = 'tray-number';
      el.dataset.value = val; el.dataset.index = idx;
      el.textContent = val;
      tray.appendChild(el);
    });
  }

  // Both modes: tray shows 1..n, always available. Unlike Magic Squares, there's no multiset
  // constraint on totals — KenKen allows repeats inside a cage, and even a "used" number is still
  // valid to place elsewhere (e.g. another row). So tray is a fixed palette.
  function getNeededNumbers() {
    const n = gridSize;
    const rem = [];
    for (let i = 1; i <= n; i++) rem.push(i);
    return rem;
  }

  // ══════════════════════════════════════════════════════════════
  // ── DRAG & DROP ──
  // ══════════════════════════════════════════════════════════════
  let ghostEl = null, dragValue = null, dragSourceIdx = null;
  let dragSourceCell = null, dragSourceEl = null;

  function createGhost(v, x, y) {
    // Defensive: if a previous ghost somehow survived, remove it before creating a new one.
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
    ghostEl = document.createElement('div');
    ghostEl.className = 'drag-ghost';
    ghostEl.textContent = v;
    ghostEl.style.left = x + 'px'; ghostEl.style.top = y + 'px';
    document.body.appendChild(ghostEl);
  }
  function moveGhost(x, y) { if (ghostEl) { ghostEl.style.left = x + 'px'; ghostEl.style.top = y + 'px'; } }
  function removeGhost() { if (ghostEl) { ghostEl.remove(); ghostEl = null; } }
  function getCellUnderPoint(x, y) {
    for (const el of document.elementsFromPoint(x, y)) if (el.classList.contains('cell') && !el.classList.contains('given')) return el;
    return null;
  }
  function isOverTray(x, y) {
    const trayRect = $('tray-section').getBoundingClientRect();
    return y >= trayRect.top && y <= trayRect.bottom && x >= trayRect.left && x <= trayRect.right;
  }

  // Cancel any in-flight drag without committing a move. Restores the source
  // cell's visual state, removes the ghost, clears hover/dragging classes.
  // Safe to call unconditionally.
  function cancelDrag() {
    if (dragValue === null) return;
    if (dragSourceEl) {
      dragSourceEl.style.opacity = '';
      dragSourceEl = null;
    }
    document.querySelectorAll('.cell.drop-hover').forEach(c => c.classList.remove('drop-hover'));
    document.querySelectorAll('.tray-number.dragging').forEach(t => t.classList.remove('dragging'));
    removeGhost();
    dragValue = null; dragSourceIdx = null; dragSourceCell = null;
    // Re-render so any cell whose innerHTML was cleared mid-drag is restored.
    renderGrid(); renderTray();
  }

  function startDragFromCell(r, c, x, y, cellEl) {
    const val = playerGrid[r][c];
    if (val === 0 || puzzle[r][c] !== 0) return false;
    dragValue = val;
    dragSourceCell = { row: r, col: c };
    dragSourceEl = cellEl;
    cellEl.innerHTML = '';
    cellEl.classList.remove('filled');
    cellEl.classList.add('empty');
    cellEl.style.opacity = '0.3';
    createGhost(dragValue, x, y);
    sfx.pickUp();
    return true;
  }

  function handleDragEnd(x, y) {
    const cell = getCellUnderPoint(x, y);
    let placed = false;
    const droppedOnTray = isOverTray(x, y);

    if (cell && !droppedOnTray) {
      const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
      const sameCell = dragSourceCell && dragSourceCell.row === r && dragSourceCell.col === c;
      if (puzzle[r][c] === 0 && !sameCell) {
        const prev = playerGrid[r][c];
        playerGrid[r][c] = dragValue;
        placed = true;

        if (dragSourceCell) {
          playerGrid[dragSourceCell.row][dragSourceCell.col] = 0;
          moveHistory.push({
            type: 'grid-move',
            fromRow: dragSourceCell.row, fromCol: dragSourceCell.col,
            toRow: r, toCol: c,
            movedValue: dragValue, displacedValue: prev
          });
          moveCount++;
        } else {
          moveHistory.push({ type: 'place', row: r, col: c, prevValue: prev, newValue: dragValue });
          moveCount++;
        }
        sfx.place();
        animateCells.add(`${r},${c}`); animType = 'pop-in';
      }
    }

    if (dragSourceCell) {
      if (droppedOnTray) {
        playerGrid[dragSourceCell.row][dragSourceCell.col] = 0;
        moveHistory.push({ type: 'remove', row: dragSourceCell.row, col: dragSourceCell.col, prevValue: dragValue, newValue: 0 });
        placed = true;
        sfx.returnToTray();
      } else if (!placed) {
        sfx.snapBack();
      }
    }

    document.querySelectorAll('.cell.drop-hover').forEach(c => c.classList.remove('drop-hover'));
    document.querySelectorAll('.tray-number.dragging').forEach(t => t.classList.remove('dragging'));
    if (dragSourceEl) { dragSourceEl.style.opacity = ''; dragSourceEl = null; }
    removeGhost();
    dragValue = null; dragSourceIdx = null; dragSourceCell = null;
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); renderTray(); updateLiveScore();
    autoCheckCompletion();
  }

  $('number-tray').addEventListener('touchstart', e => {
    if (dragValue !== null) return;              // guard: don't clobber an in-flight drag
    const t = e.target.closest('.tray-number'); if (!t) return;
    e.preventDefault();
    dragValue = parseInt(t.dataset.value); dragSourceIdx = parseInt(t.dataset.index);
    dragSourceCell = null; dragSourceEl = null;
    t.classList.add('dragging');
    createGhost(dragValue, e.touches[0].clientX, e.touches[0].clientY);
    sfx.pickUp();
  }, { passive: false });

  $('grid').addEventListener('touchstart', e => {
    if (dragValue !== null) return;
    const cell = e.target.closest('.cell');
    if (!cell || cell.classList.contains('given') || cell.classList.contains('empty')) return;
    const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
    if (playerGrid[r][c] === 0 || puzzle[r][c] !== 0) return;
    e.preventDefault();
    startDragFromCell(r, c, e.touches[0].clientX, e.touches[0].clientY, cell);
  }, { passive: false });

  document.addEventListener('touchmove', e => {
    if (dragValue === null) return; e.preventDefault();
    moveGhost(e.touches[0].clientX, e.touches[0].clientY);
    document.querySelectorAll('.cell.drop-hover').forEach(c => c.classList.remove('drop-hover'));
    const cell = getCellUnderPoint(e.touches[0].clientX, e.touches[0].clientY);
    if (cell) cell.classList.add('drop-hover');
  }, { passive: false });
  document.addEventListener('touchend', e => {
    if (dragValue === null) return;
    handleDragEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
  });
  // If the OS/browser cancels the touch (pull-to-refresh, notification shade,
  // system gesture, app backgrounded), abandon the drag cleanly instead of
  // leaking a ghost and leaving the source cell dimmed.
  document.addEventListener('touchcancel', () => { cancelDrag(); });
  window.addEventListener('blur', () => { cancelDrag(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelDrag(); });

  $('number-tray').addEventListener('mousedown', e => {
    if (dragValue !== null) return;              // guard: don't clobber an in-flight drag
    const t = e.target.closest('.tray-number'); if (!t) return; e.preventDefault();
    dragValue = parseInt(t.dataset.value); dragSourceIdx = parseInt(t.dataset.index);
    dragSourceCell = null; dragSourceEl = null;
    t.classList.add('dragging');
    createGhost(dragValue, e.clientX, e.clientY);
    sfx.pickUp();
  });
  $('grid').addEventListener('mousedown', e => {
    if (dragValue !== null) return;
    const cell = e.target.closest('.cell');
    if (!cell || cell.classList.contains('given') || cell.classList.contains('empty')) return;
    const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
    if (playerGrid[r][c] === 0 || puzzle[r][c] !== 0) return;
    e.preventDefault();
    startDragFromCell(r, c, e.clientX, e.clientY, cell);
  });
  document.addEventListener('mousemove', e => {
    if (dragValue === null) return; moveGhost(e.clientX, e.clientY);
    document.querySelectorAll('.cell.drop-hover').forEach(c => c.classList.remove('drop-hover'));
    const cell = getCellUnderPoint(e.clientX, e.clientY);
    if (cell) cell.classList.add('drop-hover');
  });
  document.addEventListener('mouseup', e => {
    if (dragValue === null) return;
    handleDragEnd(e.clientX, e.clientY);
  });

  // ══════════════════════════════════════════════════════════════
  // ── AUTO-CHECK / TIMER ──
  // ══════════════════════════════════════════════════════════════
  function autoCheckCompletion() {
    const result = validateGrid();
    if (!result.complete) return;
    if (result.valid) {
      cancelAnimationFrame(timerRAF);
      const startSerial = gameSerial;           // capture at win-detection time
      const cells = $('grid').querySelectorAll('.cell');
      cells.forEach(cell => {
        const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
        const delay = (r + c) * 60;
        setTimeout(() => {
          if (gameSerial !== startSerial) return;   // user navigated away / started new puzzle
          if (!cell.isConnected) return;            // cell detached from DOM
          cell.classList.add('anim-win-ripple');
          cell.addEventListener('animationend', () => cell.classList.remove('anim-win-ripple'), { once: true });
        }, delay);
      });
      setTimeout(() => {
        if (gameSerial !== startSerial) return;     // abort if a new game has begun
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
    if (e.type === 'place') { playerGrid[e.row][e.col] = e.prevValue; moveCount = Math.max(0, moveCount - 1); }
    else if (e.type === 'remove') { playerGrid[e.row][e.col] = e.prevValue; }
    else if (e.type === 'grid-move') {
      playerGrid[e.fromRow][e.fromCol] = e.movedValue;
      playerGrid[e.toRow][e.toCol] = e.displacedValue;
      moveCount = Math.max(0, moveCount - 1);
    }
    else if (e.type === 'hint') {
      playerGrid[e.row][e.col] = e.prevValue;
      moveCount = Math.max(0, moveCount - 1);
      hintsUsed = Math.max(0, hintsUsed - 1);
      $('hint-count').textContent = `(${maxHints - hintsUsed})`;
      $('btn-hint').disabled = hintsUsed >= maxHints;
    }
    else if (e.type === 'clear') { for (const c of e.cells) playerGrid[c.row][c.col] = c.value; }
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); renderTray(); updateLiveScore();
    sfx.undo();
  }

  function clearPlayerCells() {
    const cl = [];
    for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++)
      if (puzzle[r][c] === 0 && playerGrid[r][c] !== 0) cl.push({ row: r, col: c, value: playerGrid[r][c] });
    if (!cl.length) return;
    moveHistory.push({ type: 'clear', cells: cl });
    for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++)
      if (puzzle[r][c] === 0) playerGrid[r][c] = 0;
    $('btn-undo').disabled = false;
    renderGrid(); renderTray(); updateLiveScore();
    sfx.clear();
  }

  function giveHint() {
    if (hintsUsed >= maxHints) return;
    const em = [];
    for (let r = 0; r < gridSize; r++) for (let c = 0; c < gridSize; c++) if (playerGrid[r][c] === 0) em.push([r, c]);
    if (!em.length) return;
    const [r, c] = em[Math.floor(Math.random() * em.length)];
    playerGrid[r][c] = solution[r][c]; moveCount++; hintsUsed++;
    moveHistory.push({ type: 'hint', row: r, col: c, prevValue: 0, newValue: solution[r][c] });
    $('hint-count').textContent = `(${maxHints - hintsUsed})`;
    $('btn-hint').disabled = hintsUsed >= maxHints;
    animateCells.add(`${r},${c}`); animType = 'hint';
    $('btn-undo').disabled = false;
    renderGrid(); renderTray(); updateLiveScore();
    sfx.hint();
    autoCheckCompletion();
  }

  // ══════════════════════════════════════════════════════════════
  // ── VALIDATION ──
  // ══════════════════════════════════════════════════════════════
  function validateGrid() {
    const n = gridSize, g = playerGrid;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (g[r][c] === 0) return { complete: false, valid: false, errorCells: [] };
    if (gameMode === 'futoshiki') return validateFutoshiki(n, g);
    if (gameMode === 'kenken') return validateKenKen(n, g);
    return { complete: true, valid: false, errorCells: [] };
  }

  function validateFutoshiki(n, g) {
    const errors = new Set();
    // Latin square rules
    for (let r = 0; r < n; r++) {
      const seen = {};
      for (let c = 0; c < n; c++) { const v = g[r][c]; seen[v] = (seen[v] || 0) + 1; }
      for (let c = 0; c < n; c++) if (seen[g[r][c]] > 1 && puzzle[r][c] === 0) errors.add(`${r},${c}`);
    }
    for (let c = 0; c < n; c++) {
      const seen = {};
      for (let r = 0; r < n; r++) { const v = g[r][c]; seen[v] = (seen[v] || 0) + 1; }
      for (let r = 0; r < n; r++) if (seen[g[r][c]] > 1 && puzzle[r][c] === 0) errors.add(`${r},${c}`);
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (g[r][c] < 1 || g[r][c] > n) if (puzzle[r][c] === 0) errors.add(`${r},${c}`);
    // Inequalities
    for (const edge of futoshikiEdges) {
      const v1 = g[edge.r1][edge.c1], v2 = g[edge.r2][edge.c2];
      const ok = edge.op === '<' ? v1 < v2 : v1 > v2;
      if (!ok) {
        if (puzzle[edge.r1][edge.c1] === 0) errors.add(`${edge.r1},${edge.c1}`);
        if (puzzle[edge.r2][edge.c2] === 0) errors.add(`${edge.r2},${edge.c2}`);
      }
    }
    return { complete: true, valid: errors.size === 0, errorCells: [...errors] };
  }

  function validateKenKen(n, g) {
    const errors = new Set();
    // Latin square rules
    for (let r = 0; r < n; r++) {
      const seen = {};
      for (let c = 0; c < n; c++) { const v = g[r][c]; seen[v] = (seen[v] || 0) + 1; }
      for (let c = 0; c < n; c++) if (seen[g[r][c]] > 1 && puzzle[r][c] === 0) errors.add(`${r},${c}`);
    }
    for (let c = 0; c < n; c++) {
      const seen = {};
      for (let r = 0; r < n; r++) { const v = g[r][c]; seen[v] = (seen[v] || 0) + 1; }
      for (let r = 0; r < n; r++) if (seen[g[r][c]] > 1 && puzzle[r][c] === 0) errors.add(`${r},${c}`);
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (g[r][c] < 1 || g[r][c] > n) if (puzzle[r][c] === 0) errors.add(`${r},${c}`);
    // Cages
    for (const cage of kenkenCages) {
      const vals = cage.cells.map(([r, c]) => g[r][c]);
      if (!evalCage(cage, vals)) {
        for (const [r, c] of cage.cells) if (puzzle[r][c] === 0) errors.add(`${r},${c}`);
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
    if (!errorCells || errorCells.length === 0) {
      $('grid').querySelectorAll('.cell.empty').forEach(cell => {
        cell.classList.add('error', 'anim-shake');
        setTimeout(() => {
          if (!cell.isConnected) return;
          cell.classList.remove('error', 'anim-shake');
        }, 1200);
      });
      return;
    }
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
    window.parent?.postMessage({ type: 'numberSquarez:win', gameId: 'numberSquarez3', mode: gameMode, score: sc.total, stars }, '*');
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
