(() => {
  'use strict';

  // ══════════════════════════════════════════════════════════════
  // ── STATE ──
  // ══════════════════════════════════════════════════════════════
  let gameMode = 'suko';          // 'suko' | 'greco'
  let gridSize = 3;               // suko=3, greco=4 or 5
  let difficulty = 'medium';
  let solution = [], puzzle = [], playerGrid = [];
  let timerStart = 0, timerRAF = 0;
  let moveCount = 0, hintsUsed = 0, maxHints = 3, checksUsed = 0;
  let moveHistory = [];
  let animateCells = new Set();
  let animType = 'pop-in';

  // Suko-specific state
  let sukoCircles = [];
  let sukoZones = [];
  let sukoZoneTargets = [0, 0, 0];

  // Greco-Latin: pair code = num*10 + symIdx  (num 1..n, symIdx 0..n-1)
  const GREEK = ['α', 'β', 'γ', 'δ', 'ε'];

  // Storage keys prefixed with 'ns2-' so they don't clash with the original Number Squares app
  const KEY_PREFIX = 'ns2-';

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
  // Suko is fixed 3×3. Greco has 4→5 unlock.
  // ══════════════════════════════════════════════════════════════
  const GRECO_UNLOCK_SCORE = 1800;
  function getUnlocks(m) { try { return JSON.parse(localStorage.getItem(KEY_PREFIX + `unlocks-${m}`) || '{}'); } catch { return {}; } }
  function saveUnlocks(m, u) { localStorage.setItem(KEY_PREFIX + `unlocks-${m}`, JSON.stringify(u)); }
  function isGridUnlocked(m, s) {
    if (m === 'suko') return s === 3;
    if (m === 'greco') { if (s === 4) return true; return !!getUnlocks('greco').grid5; }
    return false;
  }
  function checkAndUnlock(m, s, score, diff, hints) {
    if (m !== 'greco') return null;
    const u = getUnlocks(m); let nw = null;
    if (!u.grid5 && (score >= GRECO_UNLOCK_SCORE || (s === 4 && diff === 'hard' && hints === 0))) { u.grid5 = true; nw = 5; }
    saveUnlocks(m, u); return nw;
  }
  function getNextUnlockHint(m) {
    if (m === 'suko') return null;
    const u = getUnlocks(m);
    if (!u.grid5) return { size: 5, req: `Score ${GRECO_UNLOCK_SCORE.toLocaleString()}+ or beat 4×4 Hard with no hints` };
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
    const sm = { 3: 1, 4: 1.2, 5: 2 };
    const dm = { easy: 1, medium: 2, hard: 3.5 };
    const modeMult = { suko: 1.3, greco: 1.5 };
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
    ['suko', 'greco'].forEach(m => {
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
    if (m === 'suko') return [3];
    if (m === 'greco') return [4, 5];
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
      : (gameMode === 'suko' ? '<span class="gold">Fixed 3×3 grid</span>' : `<span class="gold">All grids unlocked!</span>`);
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
  const MODE_TITLES = { suko: 'Suko', greco: 'Greco-Latin' };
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
  $('back-to-menu').addEventListener('click', () => { sfx.tap(); showScreen('menu'); });
  $('btn-back').addEventListener('click', () => { sfx.tap(); cancelAnimationFrame(timerRAF); showScreen('setup'); });
  $('btn-howto').addEventListener('click', () => { sfx.tap(); showHowTo(); });
  $('howto-overlay').addEventListener('click', () => { $('howto-overlay').classList.remove('active'); });
  $('btn-undo').addEventListener('click', undoLastMove);
  $('btn-clear').addEventListener('click', clearPlayerCells);
  $('btn-hint').addEventListener('click', giveHint);
  $('btn-check').addEventListener('click', checkSolution);
  $('btn-new-puzzle').addEventListener('click', () => { sfx.tap(); startGame(); });
  $('btn-menu').addEventListener('click', () => { sfx.tap(); showScreen('menu'); });

  function showHowTo() {
    const content = {
      suko: `<h3>Suko</h3>
        <p>A 3×3 grid using the numbers 1–9, each exactly once. Two types of clues constrain the solution:</p>
        <ul><li><strong>Circles</strong> at the four inner intersections show the sum of the four cells around them.</li>
        <li><strong>Colour zones</strong> — each of the three colours has a target sum shown above the grid. All cells of the same colour must sum to that target.</li></ul>
        <p>Small grid, deep logic. Every circle and zone must be satisfied.</p>`,
      greco: `<h3>Greco-Latin Squares</h3>
        <p>Each cell contains a <strong>number + Greek letter</strong> pair. Two constraints stacked:</p>
        <ul><li>Each number (1–n) appears exactly once per row and column.</li>
        <li>Each Greek letter (α, β, γ…) appears exactly once per row and column.</li>
        <li>Every possible number+letter combination appears exactly <strong>once in the whole grid</strong>.</li></ul>
        <p>Euler famously conjectured no solution exists for 6×6 — he was right. 4×4 and 5×5 are available here.</p>`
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
    if (gameMode === 'suko') fixedH += 40;
    const availH = vh - fixedH;

    const gridBudgetH = Math.floor(availH * 0.50);
    const trayBudgetH = availH - gridBudgetH;

    let sidePad = 48;
    if (gameMode === 'suko') sidePad += 24;
    let maxCellFromW = Math.floor((vw - sidePad) / n) - 2;
    let maxCellFromH = Math.floor((gridBudgetH - (gameMode === 'suko' ? 24 : 0)) / n) - 2;
    let minCell = 24, maxCell = 64;
    if (gameMode === 'greco') { minCell = 44; maxCell = 84; }
    if (gameMode === 'suko') { minCell = 60; maxCell = 100; }
    const cellSize = Math.max(minCell, Math.min(maxCellFromW, maxCellFromH, maxCell));

    const trayGap = 4, trayPadding = 8;
    const availTrayW = vw - 48 - trayPadding * 2;
    let itemCount;
    if (gameMode === 'suko') itemCount = 9;
    else itemCount = n * n;

    const perRow = Math.min(itemCount, Math.max(5, Math.floor(Math.sqrt(itemCount * 2)) || 6));
    let traySize = Math.floor((availTrayW - (perRow - 1) * trayGap) / perRow);
    traySize = Math.max(32, Math.min(traySize, gameMode === 'greco' ? 60 : 54));
    const rowsNeeded = Math.ceil(itemCount / perRow);
    const maxSize = Math.floor((trayBudgetH - 40) / rowsNeeded) - trayGap;
    if (maxSize > 20 && maxSize < traySize) traySize = maxSize;

    const trayFont = Math.max(11, Math.floor(traySize * (gameMode === 'greco' ? 0.42 : 0.45)));

    return { cellSize, traySize, trayFont };
  }

  // ══════════════════════════════════════════════════════════════
  // ── SUKO GENERATION ──
  // ══════════════════════════════════════════════════════════════
  function generateSuko() {
    const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    for (let i = nums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    const g = [[nums[0], nums[1], nums[2]], [nums[3], nums[4], nums[5]], [nums[6], nums[7], nums[8]]];

    const circles = [];
    for (let ir = 0; ir < 2; ir++) for (let ic = 0; ic < 2; ic++) {
      const target = g[ir][ic] + g[ir][ic + 1] + g[ir + 1][ic] + g[ir + 1][ic + 1];
      circles.push({ r: ir + 0.5, c: ic + 0.5, target });
    }

    const zoneArr = Array.from({ length: 3 }, () => Array(3).fill(0));
    const cellIdx = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cellIdx.push([r, c]);
    for (let i = cellIdx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cellIdx[i], cellIdx[j]] = [cellIdx[j], cellIdx[i]];
    }
    const options = [[3,3,3],[2,3,4],[4,3,2],[2,4,3],[3,2,4],[3,4,2],[4,2,3],[2,2,5],[5,2,2]];
    const sizes = options[Math.floor(Math.random() * options.length)];
    let idx = 0;
    for (let z = 0; z < 3; z++) for (let k = 0; k < sizes[z]; k++) {
      const [r, c] = cellIdx[idx++];
      zoneArr[r][c] = z;
    }
    const zoneTargets = [0, 0, 0];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) zoneTargets[zoneArr[r][c]] += g[r][c];

    return { solution: g, circles, zones: zoneArr, zoneTargets };
  }
  function createSukoPuzzle(sol, diff) {
    const p = sol.map(r => [...r]);
    const revealCount = diff === 'easy' ? 3 : diff === 'medium' ? 1 : 0;
    const cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push([r, c]);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) p[r][c] = 0;
    for (let i = 0; i < revealCount; i++) {
      const [r, c] = cells[i];
      p[r][c] = sol[r][c];
    }
    return p;
  }

  // ══════════════════════════════════════════════════════════════
  // ── GRECO-LATIN GENERATION ──
  // ══════════════════════════════════════════════════════════════
  function encodePair(num, symIdx) { return num * 10 + symIdx; }
  function decodePair(code) { return { num: Math.floor(code / 10), symIdx: code % 10 }; }
  function isPairCode(code) { return code >= 10; }

  function generateGrecoLatin(n) {
    let L1, L2;
    if (n === 4) {
      // Known Greco-Latin square for n=4 (orthogonality pre-verified)
      L1 = [[0, 1, 2, 3], [1, 0, 3, 2], [2, 3, 0, 1], [3, 2, 1, 0]];
      L2 = [[0, 1, 2, 3], [2, 3, 0, 1], [3, 2, 1, 0], [1, 0, 3, 2]];
    } else {
      // For n=5: L1[r][c] = (r+c)%5, L2[r][c] = (r+2c)%5 are orthogonal
      L1 = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (r + c) % n));
      L2 = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (r + 2 * c) % n));
    }

    const permNum = Array.from({ length: n }, (_, i) => i);
    const permSym = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[permNum[i], permNum[j]] = [permNum[j], permNum[i]]; }
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[permSym[i], permSym[j]] = [permSym[j], permSym[i]]; }

    const g = Array.from({ length: n }, () => Array(n).fill(0));
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const num = permNum[L1[r][c]] + 1;
      const sym = permSym[L2[r][c]];
      g[r][c] = encodePair(num, sym);
    }
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[g[i], g[j]] = [g[j], g[i]]; }
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      for (let r = 0; r < n; r++)[g[r][i], g[r][j]] = [g[r][j], g[r][i]];
    }
    return g;
  }
  function createGrecoPuzzle(sol, n, diff) {
    const p = sol.map(r => [...r]);
    const total = n * n;
    const hide = diff === 'easy' ? 0.45 : diff === 'medium' ? 0.6 : 0.72;
    let count = Math.floor(total * hide);
    while (count > 0) {
      const r = Math.floor(Math.random() * n), c = Math.floor(Math.random() * n);
      if (p[r][c] !== 0) { p[r][c] = 0; count--; }
    }
    return p;
  }

  // ══════════════════════════════════════════════════════════════
  // ── START GAME ──
  // ══════════════════════════════════════════════════════════════
  function startGame() {
    if (gameMode === 'suko') {
      gridSize = 3;
      const sk = generateSuko();
      solution = sk.solution;
      sukoCircles = sk.circles;
      sukoZones = sk.zones;
      sukoZoneTargets = sk.zoneTargets;
      puzzle = createSukoPuzzle(solution, difficulty);
    } else {
      solution = generateGrecoLatin(gridSize);
      puzzle = createGrecoPuzzle(solution, gridSize, difficulty);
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

    $('suko-clues').style.display = 'none';
    $('suko-intersections').style.display = 'none';
    $('tray-label').textContent = 'Drag numbers into the grid';

    if (gameMode === 'suko') {
      renderSukoClueBar();
      $('suko-clues').style.display = '';
      $('suko-intersections').style.display = '';
    } else if (gameMode === 'greco') {
      $('tray-label').textContent = 'Drag pairs into the grid';
    }

    $('hint-count').textContent = `(${maxHints - hintsUsed})`;
    $('btn-hint').disabled = hintsUsed >= maxHints;
    $('btn-undo').disabled = moveHistory.length === 0;
    renderGrid(); renderTray(); updateLiveScore();
  }

  function renderSukoClueBar() {
    const bar = $('suko-clues'); bar.innerHTML = '';
    const zoneNames = ['a', 'b', 'c'];
    const actual = [0, 0, 0];
    const zoneCellCount = [0, 0, 0];
    const filledCount = [0, 0, 0];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      zoneCellCount[sukoZones[r][c]]++;
      if (playerGrid[r][c] > 0) {
        actual[sukoZones[r][c]] += playerGrid[r][c];
        filledCount[sukoZones[r][c]]++;
      }
    }
    for (let z = 0; z < 3; z++) {
      const el = document.createElement('div');
      el.className = `suko-clue zone-${zoneNames[z]}`;
      const isFull = filledCount[z] === zoneCellCount[z];
      const satisfied = isFull && actual[z] === sukoZoneTargets[z];
      if (satisfied) el.classList.add('satisfied');
      el.textContent = `Zone ${String.fromCharCode(65 + z)}: ${sukoZoneTargets[z]}`;
      bar.appendChild(el);
    }
  }

  function renderGrid() {
    const n = gridSize, grid = $('grid');
    const layout = computeLayout();
    const cs = layout.cellSize;

    grid.style.gridTemplateColumns = `repeat(${n}, ${cs}px)`;
    grid.style.gridTemplateRows = `repeat(${n}, ${cs}px)`;
    grid.innerHTML = '';

    let fs;
    if (gameMode === 'greco') fs = Math.max(13, cs * 0.36);
    else fs = Math.max(20, cs * 0.48);

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell'; cell.dataset.row = r; cell.dataset.col = c;
        cell.style.fontSize = `${fs}px`;

        if (gameMode === 'suko') {
          const zoneName = ['a', 'b', 'c'][sukoZones[r][c]];
          cell.classList.add(`zone-${zoneName}`);
        }

        if (puzzle[r][c] !== 0) {
          cell.classList.add('given');
          cell.appendChild(renderCellValue(puzzle[r][c]));
        } else if (playerGrid[r][c] !== 0) {
          cell.classList.add('filled');
          cell.appendChild(renderCellValue(playerGrid[r][c]));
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

    renderSukoIntersections(n, cs);

    const tray = $('tray-section');
    tray.style.setProperty('--tray-size', layout.traySize + 'px');
    tray.style.setProperty('--tray-font', layout.trayFont + 'px');
  }

  function renderCellValue(code) {
    if (gameMode === 'greco' && isPairCode(code)) {
      const { num, symIdx } = decodePair(code);
      const wrap = document.createElement('span');
      wrap.className = 'pair';
      const n = document.createElement('span'); n.textContent = num;
      const s = document.createElement('span'); s.className = 'sym'; s.textContent = GREEK[symIdx];
      wrap.appendChild(n); wrap.appendChild(s);
      return wrap;
    }
    const span = document.createElement('span');
    span.textContent = code;
    return span;
  }

  function renderSukoIntersections(n, cs) {
    const host = $('suko-intersections');
    host.innerHTML = '';
    if (gameMode !== 'suko') return;

    const gridEl = $('grid');
    const gridW = gridEl.offsetWidth, gridH = gridEl.offsetHeight;
    host.style.width = gridW + 'px';
    host.style.height = gridH + 'px';
    host.style.left = '0'; host.style.top = '0';

    const circleSize = Math.max(30, Math.min(44, cs * 0.55));
    const circleFont = Math.max(12, circleSize * 0.42);

    // Position via pixel offsets that account for the 2px border + 2px gap between cells
    // Interior boundary between cells r and r+1 sits at: 2(border) + (r+1)*cs + r*gap + gap/2
    // Since there are (n-1) interior boundaries in each axis, loop them.
    const border = 2, gap = 2;
    sukoCircles.forEach((circle) => {
      const el = document.createElement('div');
      el.className = 'suko-circle';
      el.style.setProperty('--circle-size', circleSize + 'px');
      el.style.setProperty('--circle-font', circleFont + 'px');

      const ir = Math.floor(circle.r), ic = Math.floor(circle.c);
      const xPx = border + (ic + 1) * cs + (ic + 0.5) * gap;
      const yPx = border + (ir + 1) * cs + (ir + 0.5) * gap;
      el.style.left = xPx + 'px';
      el.style.top = yPx + 'px';

      const vals = [playerGrid[ir][ic], playerGrid[ir][ic + 1], playerGrid[ir + 1][ic], playerGrid[ir + 1][ic + 1]];
      const filled = vals.filter(v => v > 0).length;
      const actual = vals.reduce((a, b) => a + (b > 0 ? b : 0), 0);

      el.textContent = circle.target;
      if (filled === 4) {
        el.classList.add(actual === circle.target ? 'satisfied' : 'wrong');
      }
      host.appendChild(el);
    });
  }

  function renderTray() {
    const tray = $('number-tray'); tray.innerHTML = '';
    const needed = getNeededNumbers();
    needed.forEach((val, idx) => {
      const el = document.createElement('div');
      el.className = 'tray-number';
      el.dataset.value = val; el.dataset.index = idx;
      el.appendChild(renderCellValue(val));
      tray.appendChild(el);
    });
  }

  function getNeededNumbers() {
    const n = gridSize;
    const placed = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (playerGrid[r][c] !== 0) placed.push(playerGrid[r][c]);

    if (gameMode === 'suko') {
      const used = new Set(placed);
      const rem = [];
      for (let i = 1; i <= 9; i++) if (!used.has(i)) rem.push(i);
      return rem.sort((a, b) => a - b);
    }

    // greco: compare against solution multiset
    const all = solution.flat(), pc = {}, ac = {};
    placed.forEach(v => { pc[v] = (pc[v] || 0) + 1; });
    all.forEach(v => { ac[v] = (ac[v] || 0) + 1; });
    const rem = [];
    for (const [num, count] of Object.entries(ac)) {
      const r = count - (pc[num] || 0);
      for (let i = 0; i < r; i++) rem.push(parseInt(num));
    }
    return rem.sort((a, b) => a - b);
  }

  // ══════════════════════════════════════════════════════════════
  // ── DRAG & DROP ──
  // ══════════════════════════════════════════════════════════════
  let ghostEl = null, dragValue = null, dragSourceIdx = null;
  let dragSourceCell = null, dragSourceEl = null;

  function createGhost(v, x, y) {
    ghostEl = document.createElement('div');
    ghostEl.className = 'drag-ghost';
    ghostEl.appendChild(renderCellValue(v));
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
    if (gameMode === 'suko') renderSukoClueBar();
    autoCheckCompletion();
  }

  $('number-tray').addEventListener('touchstart', e => {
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

  $('number-tray').addEventListener('mousedown', e => {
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
      const cells = $('grid').querySelectorAll('.cell');
      cells.forEach(cell => {
        const r = parseInt(cell.dataset.row), c = parseInt(cell.dataset.col);
        const delay = (r + c) * 60;
        setTimeout(() => {
          cell.classList.add('anim-win-ripple');
          cell.addEventListener('animationend', () => cell.classList.remove('anim-win-ripple'), { once: true });
        }, delay);
      });
      setTimeout(() => showWin(), 1200);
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
    if (gameMode === 'suko') renderSukoClueBar();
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
    if (gameMode === 'suko') renderSukoClueBar();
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
    if (gameMode === 'suko') renderSukoClueBar();
    sfx.hint();
    autoCheckCompletion();
  }

  // ══════════════════════════════════════════════════════════════
  // ── VALIDATION ──
  // ══════════════════════════════════════════════════════════════
  function validateGrid() {
    const n = gridSize, g = playerGrid;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (g[r][c] === 0) return { complete: false, valid: false, errorCells: [] };
    if (gameMode === 'suko') return validateSuko(g);
    if (gameMode === 'greco') return validateGrecoLatin(n, g);
    return { complete: true, valid: false, errorCells: [] };
  }

  function validateSuko(g) {
    const errors = new Set();
    const seen = {};
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const v = g[r][c];
      if (v < 1 || v > 9) errors.add(`${r},${c}`);
      seen[v] = (seen[v] || 0) + 1;
    }
    for (const [v, count] of Object.entries(seen)) {
      if (count > 1) {
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (g[r][c] === parseInt(v) && puzzle[r][c] === 0) errors.add(`${r},${c}`);
      }
    }
    sukoCircles.forEach(circle => {
      const ir = Math.floor(circle.r), ic = Math.floor(circle.c);
      const sum = g[ir][ic] + g[ir][ic + 1] + g[ir + 1][ic] + g[ir + 1][ic + 1];
      if (sum !== circle.target) {
        [[ir, ic], [ir, ic + 1], [ir + 1, ic], [ir + 1, ic + 1]].forEach(([r, c]) => {
          if (puzzle[r][c] === 0) errors.add(`${r},${c}`);
        });
      }
    });
    for (let z = 0; z < 3; z++) {
      let sum = 0;
      const cells = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (sukoZones[r][c] === z) { sum += g[r][c]; cells.push([r, c]); }
      if (sum !== sukoZoneTargets[z]) {
        cells.forEach(([r, c]) => { if (puzzle[r][c] === 0) errors.add(`${r},${c}`); });
      }
    }
    return { complete: true, valid: errors.size === 0, errorCells: [...errors] };
  }

  function validateGrecoLatin(n, g) {
    const errors = new Set();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!isPairCode(g[r][c])) { errors.add(`${r},${c}`); continue; }
      const { num, symIdx } = decodePair(g[r][c]);
      if (num < 1 || num > n || symIdx < 0 || symIdx >= n) errors.add(`${r},${c}`);
    }
    for (let r = 0; r < n; r++) {
      const numSeen = {}, symSeen = {};
      for (let c = 0; c < n; c++) {
        const { num, symIdx } = decodePair(g[r][c]);
        numSeen[num] = (numSeen[num] || 0) + 1;
        symSeen[symIdx] = (symSeen[symIdx] || 0) + 1;
      }
      for (let c = 0; c < n; c++) {
        const { num, symIdx } = decodePair(g[r][c]);
        if (numSeen[num] > 1 || symSeen[symIdx] > 1) if (puzzle[r][c] === 0) errors.add(`${r},${c}`);
      }
    }
    for (let c = 0; c < n; c++) {
      const numSeen = {}, symSeen = {};
      for (let r = 0; r < n; r++) {
        const { num, symIdx } = decodePair(g[r][c]);
        numSeen[num] = (numSeen[num] || 0) + 1;
        symSeen[symIdx] = (symSeen[symIdx] || 0) + 1;
      }
      for (let r = 0; r < n; r++) {
        const { num, symIdx } = decodePair(g[r][c]);
        if (numSeen[num] > 1 || symSeen[symIdx] > 1) if (puzzle[r][c] === 0) errors.add(`${r},${c}`);
      }
    }
    const pairSeen = {};
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      pairSeen[g[r][c]] = (pairSeen[g[r][c]] || 0) + 1;
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (pairSeen[g[r][c]] > 1 && puzzle[r][c] === 0) errors.add(`${r},${c}`);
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
        setTimeout(() => { cell.classList.remove('error', 'anim-shake'); }, 1200);
      });
      return;
    }
    const errorSet = new Set(errorCells);
    $('grid').querySelectorAll('.cell').forEach(cell => {
      const key = `${cell.dataset.row},${cell.dataset.col}`;
      if (errorSet.has(key)) {
        cell.classList.add('error', 'anim-shake');
        setTimeout(() => { cell.classList.remove('error', 'anim-shake'); }, 1200);
      }
    });
  }

  function showWin() {
    const sc = calculateScore(), stars = getStars(sc.total), isNew = saveBestScore(sc.total);
    recordWin(gameMode, sc.total, stars);
    window.parent?.postMessage({ type: 'numberSquarez:win', gameId: 'numberSquarez2', mode: gameMode, score: sc.total, stars }, '*');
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
