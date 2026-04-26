(() => {
  'use strict';

  const STORAGE_KEY = 'big-number-squarez-progress-v2';
  const PREF_KEY = 'big-number-squarez-preferences-v1';
  const UNLOCK_COSTS = [0, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65];
  const SOUND_KEYS = ['ns-sound', 'ns2-sound', 'ns3-sound', 'ns4-sound', 'ns5-sound', 'ns6-sound'];
  const THEME_KEYS = ['ns-theme', 'ns2-theme', 'ns3-theme', 'ns4-theme', 'ns5-theme', 'ns6-theme'];

  const GAMES = [
    { id: 'magic', hostId: 'numberSquarez1', mode: 'magic', title: 'Magic Squares', subtitle: 'Rows, columns, and diagonals all pull toward the same total.', path: 'games/numberSquarez1/index.html', accent: '#22684d' },
    { id: 'latin', hostId: 'numberSquarez1', mode: 'latin', title: 'Latin Squares', subtitle: 'Place every number once in each row and column.', path: 'games/numberSquarez1/index.html', accent: '#4f6d9d' },
    { id: 'suko', hostId: 'numberSquarez2', mode: 'suko', title: 'Suko', subtitle: 'Balance region totals and circle clues in a tight 3x3 grid.', path: 'games/numberSquarez2/index.html', accent: '#2b7a78' },
    { id: 'greco', hostId: 'numberSquarez2', mode: 'greco', title: 'Greco-Latin', subtitle: 'Pair numbers and symbols without repeating either constraint.', path: 'games/numberSquarez2/index.html', accent: '#6f55a3' },
    { id: 'futoshiki', hostId: 'numberSquarez3', mode: 'futoshiki', title: 'Futoshiki', subtitle: 'Use inequality signs to find the one possible ordering.', path: 'games/numberSquarez3/index.html', accent: '#8d5a2b' },
    { id: 'kenken', hostId: 'numberSquarez3', mode: 'kenken', title: 'KenKen', subtitle: 'Arithmetic cages meet Latin-square placement.', path: 'games/numberSquarez3/index.html', accent: '#b38424' },
    { id: 'kakuro', hostId: 'numberSquarez4', mode: 'kakuro', title: 'Kakuro', subtitle: 'Build crossing sums without repeating digits in each run.', path: 'games/numberSquarez4/index.html', accent: '#b66a1d' },
    { id: 'suguru', hostId: 'numberSquarez4', mode: 'suguru', title: 'Suguru', subtitle: 'Fill irregular regions while keeping neighbours distinct.', path: 'games/numberSquarez4/index.html', accent: '#527f5f' },
    { id: 'hitori', hostId: 'numberSquarez5', mode: 'hitori', title: 'Hitori', subtitle: 'Shade duplicates while keeping the white cells connected.', path: 'games/numberSquarez5/index.html', accent: '#b43f52' },
    { id: 'binairo', hostId: 'numberSquarez5', mode: 'binairo', title: 'Binairo', subtitle: 'Balance binary rows and columns with no triples.', path: 'games/numberSquarez5/index.html', accent: '#2f7c9f' },
    { id: 'shikaku', hostId: 'numberSquarez6', mode: 'shikaku', title: 'Shikaku', subtitle: 'Divide the board into rectangles that match their clue areas.', path: 'games/numberSquarez6/index.html', accent: '#2e735c' },
    { id: 'alphamagic', hostId: 'numberSquarez6', mode: 'alphamagic', title: 'Alphanametics', subtitle: 'Make number value and word length agree in a magic square.', path: 'games/numberSquarez6/index.html', accent: '#884f8c' }
  ];

  const CHALLENGE_ROUTE = Array.from({ length: 20 }, (_, i) => {
    const game = GAMES[i % GAMES.length];
    return { level: i + 1, gameId: game.id };
  });

  const $ = id => document.getElementById(id);
  const state = loadState();
  const prefs = loadPrefs();
  let playContext = { type: 'free', gameId: null, challengeLevel: null };
  let timer = { remaining: 600, running: false, lastTick: 0, raf: 0 };
  let audioCtx = null;

  function defaultState() {
    return {
      starBank: 0,
      totalEarned: 0,
      unlocked: { magic: true },
      gameStats: {},
      challenge: { completed: 0, bestLevel: 0 },
      time: { bestSolves: 0 },
      difficulty: 'medium'
    };
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return Object.assign(defaultState(), saved || {});
    } catch {
      return defaultState();
    }
  }

  function loadPrefs() {
    try {
      return Object.assign({ theme: 'light', sound: true }, JSON.parse(localStorage.getItem(PREF_KEY) || '{}'));
    } catch {
      return { theme: 'light', sound: true };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function savePrefs() {
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  }

  function unlockedGames() {
    return GAMES.filter(game => state.unlocked[game.id]);
  }

  function nextUnlockCost() {
    const count = unlockedGames().length;
    return UNLOCK_COSTS[count] || null;
  }

  function applyPrefs() {
    document.documentElement.dataset.theme = prefs.theme;
    $('theme-toggle').textContent = prefs.theme === 'dark' ? 'Light' : 'Dark';
    $('sound-toggle').textContent = prefs.sound ? 'Sound On' : 'Sound Off';
    THEME_KEYS.forEach(key => localStorage.setItem(key, prefs.theme));
    SOUND_KEYS.forEach(key => localStorage.setItem(key, prefs.sound ? 'on' : 'off'));
    savePrefs();
  }

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }

  function playClick(freq = 560) {
    if (!prefs.sound) return;
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audioCtx.currentTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function showHubSection(name) {
    $('app').classList.remove('is-playing');
    $('hub-view').classList.remove('menu-active');
    $('menu-screen').classList.add('collapsed');
    document.querySelector('.topbar').classList.remove('menu-state');
    $('back-home').style.display = '';
    switchTab(name);
    $('hub-view').scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showMenu() {
    $('game-frame').src = 'about:blank';
    $('app').classList.remove('is-playing');
    $('play-view').classList.remove('active');
    $('hub-view').classList.add('active');
    $('hub-view').classList.add('menu-active');
    $('menu-screen').classList.remove('collapsed');
    document.querySelector('.topbar').classList.add('menu-state');
    $('back-home').style.display = 'none';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function render() {
    const openCount = unlockedGames().length;
    const nextCost = nextUnlockCost();
    $('star-bank').textContent = state.starBank;
    $('collection-progress').textContent = `${openCount} / ${GAMES.length}`;
    $('collection-meter').style.width = `${Math.round(openCount / GAMES.length * 100)}%`;
    $('next-unlock-copy').textContent = nextCost ? `Next unlock: ${nextCost} Star Points` : 'Full collection unlocked';
    renderDifficulty();
    renderGameGrid($('game-grid'), false);
    renderGameGrid($('time-game-grid'), true);
    renderChallenge();
    saveState();
  }

  function renderDifficulty() {
    document.querySelectorAll('.difficulty-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.difficulty === state.difficulty);
    });
  }

  function renderGameGrid(container, compact) {
    const cost = nextUnlockCost();
    container.innerHTML = GAMES.map(game => {
      const locked = !state.unlocked[game.id];
      const stats = state.gameStats[game.id] || { wins: 0, stars: 0 };
      const action = locked ? `Unlock for ${cost || 0}` : (compact ? 'Play Timed' : 'Play');
      return `
        <button class="game-card ${locked ? 'locked' : ''}" data-game="${game.id}" style="--card-accent:${game.accent}">
          <span class="card-topline">
            <span class="card-mark"></span>
            <span class="badge ${locked ? 'lock' : 'open'}">${locked ? 'Locked' : 'Open'}</span>
          </span>
          <span>
            <h4>${game.title}</h4>
            <p>${game.subtitle}</p>
          </span>
          <span class="card-actions">
            <span>${stats.wins || 0} wins / ${stats.stars || 0} Star Points earned</span>
            <strong>${action}</strong>
          </span>
        </button>`;
    }).join('');
  }

  function renderChallenge() {
    $('challenge-list').innerHTML = CHALLENGE_ROUTE.map(item => {
      const game = GAMES.find(g => g.id === item.gameId);
      const done = item.level <= state.challenge.completed;
      const unlocked = state.unlocked[item.gameId];
      return `
        <div class="level-row">
          <strong>${done ? 'Done' : `Level ${item.level}`}</strong>
          <p>${game.title}</p>
          <button class="secondary-btn" data-level="${item.level}" ${unlocked ? '' : 'disabled'}>
            ${unlocked ? 'Play' : 'Locked'}
          </button>
        </div>`;
    }).join('');
  }

  function switchTab(name) {
    document.querySelectorAll('.tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.toggle('active', panel.id === `${name}-tab`));
  }

  function unlockGame(gameId) {
    if (state.unlocked[gameId]) {
      openGame(gameId, 'free');
      return;
    }
    const cost = nextUnlockCost();
    const game = GAMES.find(g => g.id === gameId);
    if (!cost || !game) return;
    if (state.starBank < cost) {
      toast(`You need ${cost - state.starBank} more Star Points.`);
      return;
    }
    state.starBank -= cost;
    state.unlocked[gameId] = true;
    render();
    playClick(820);
    toast(`${game.title} unlocked.`);
  }

  function openGame(gameId, contextType, challengeLevel) {
    const game = GAMES.find(g => g.id === gameId);
    if (!game || !state.unlocked[gameId]) {
      unlockGame(gameId);
      return;
    }
    playClick(620);
    playContext = { type: contextType || 'free', gameId: game.id, challengeLevel: challengeLevel || null };
    $('play-title').textContent = game.title;
    $('play-context').textContent = playContext.type === 'challenge'
      ? `Challenge Level ${challengeLevel}`
      : playContext.type === 'time' ? 'Time Challenge' : 'Free Play';
    $('game-frame').src = `${game.path}?big=1&direct=1&gameId=${encodeURIComponent(game.hostId)}&mode=${encodeURIComponent(game.mode)}&difficulty=${encodeURIComponent(state.difficulty)}`;
    $('app').classList.add('is-playing');
    $('hub-view').classList.remove('active');
    $('play-view').classList.add('active');
    document.querySelector('.topbar').classList.remove('menu-state');
    $('back-home').style.display = '';
  }

  function creditTimeTile() {
    if (timer.remaining <= 0) return;
    timer.remaining += 2;
    drawTimer();
    $('time-status').textContent = 'Tile placed. +2 seconds.';
  }

  $('game-frame').addEventListener('load', () => {
    if (playContext.type !== 'time') return;
    try {
      const doc = $('game-frame').contentDocument;
      let lastCredit = 0;
      const maybeCredit = event => {
        const target = event.target;
        const placementTarget = target.closest('.tray-number, .cell, .shikaku-tile, .number-tile');
        if (!placementTarget) return;
        const now = performance.now();
        if (now - lastCredit < 650) return;
        lastCredit = now;
        creditTimeTile();
      };
      doc.addEventListener('click', maybeCredit, true);
      doc.addEventListener('pointerup', maybeCredit, true);
    } catch {
      $('time-status').textContent = 'Use + Tile when a placement lands.';
    }
  });

  function closePlayer() {
    $('game-frame').src = 'about:blank';
    $('play-view').classList.remove('active');
    $('hub-view').classList.add('active');
    render();
  }

  function gameFromWin(payload) {
    if (payload.mode) {
      const exact = GAMES.find(game => game.hostId === payload.gameId && game.mode === payload.mode);
      if (exact) return exact;
    }
    return GAMES.find(game => game.id === playContext.gameId)
      || GAMES.find(game => game.hostId === payload.gameId)
      || GAMES[0];
  }

  function awardWin(payload) {
    const game = gameFromWin(payload);
    const stars = Math.max(1, Math.min(3, Number(payload.stars) || 1));
    const score = Number(payload.score) || 0;
    const bonus = Math.min(2, Math.floor(score / 2500));
    const earned = stars + bonus;
    const stats = state.gameStats[game.id] || { wins: 0, stars: 0, best: 0 };
    stats.wins += 1;
    stats.stars += earned;
    stats.best = Math.max(stats.best || 0, score);
    state.gameStats[game.id] = stats;
    state.starBank += earned;
    state.totalEarned += earned;

    if (playContext.type === 'challenge' && playContext.challengeLevel === state.challenge.completed + 1) {
      state.challenge.completed += 1;
      state.challenge.bestLevel = Math.max(state.challenge.bestLevel || 0, state.challenge.completed);
    }
    if (playContext.type === 'time') state.time.bestSolves = (state.time.bestSolves || 0) + 1;

    render();
    playClick(980);
    toast(`+${earned} Star Points from ${game.title}.`);
  }

  function startNextChallenge() {
    const next = CHALLENGE_ROUTE[Math.min(state.challenge.completed, CHALLENGE_ROUTE.length - 1)];
    if (!next) return toast('Challenge Mode complete.');
    if (!state.unlocked[next.gameId]) return toast('Unlock the next challenge game first.');
    openGame(next.gameId, 'challenge', next.level);
  }

  function formatTime(seconds) {
    const clamped = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(clamped / 60)}:${String(clamped % 60).padStart(2, '0')}`;
  }

  function drawTimer() {
    $('time-readout').textContent = formatTime(timer.remaining);
    if (!timer.running) return;
    const now = performance.now();
    if (timer.lastTick) timer.remaining -= (now - timer.lastTick) / 1000;
    timer.lastTick = now;
    if (timer.remaining <= 0) {
      timer.remaining = 0;
      timer.running = false;
      $('time-status').textContent = 'Time is up.';
      return;
    }
    timer.raf = requestAnimationFrame(drawTimer);
  }

  function startClock() {
    if (timer.running) return;
    timer.running = true;
    timer.lastTick = performance.now();
    $('time-status').textContent = 'Clock running. Add 2 seconds for every tile you place.';
    timer.raf = requestAnimationFrame(drawTimer);
    playClick(720);
  }

  function pauseClock() {
    timer.running = !timer.running;
    $('pause-time').textContent = timer.running ? 'Pause' : 'Resume';
    timer.lastTick = performance.now();
    if (timer.running) timer.raf = requestAnimationFrame(drawTimer);
    playClick(420);
  }

  function resetClock() {
    timer.running = false;
    timer.remaining = 600;
    timer.lastTick = 0;
    $('pause-time').textContent = 'Pause';
    cancelAnimationFrame(timer.raf);
    drawTimer();
    $('time-status').textContent = 'Choose a game below, start the clock, and play freely.';
    playClick(360);
  }

  document.addEventListener('click', event => {
    const menuChoice = event.target.closest('[data-menu-mode]');
    if (menuChoice) {
      playClick(600);
      showHubSection(menuChoice.dataset.menuMode);
      return;
    }

    const tab = event.target.closest('.tab');
    if (tab) {
      playClick(520);
      showHubSection(tab.dataset.tab);
    }

    const gameCard = event.target.closest('.game-card');
    if (gameCard) {
      const activePanel = document.querySelector('.tab-panel.active');
      const context = activePanel && activePanel.id === 'time-tab' ? 'time' : 'free';
      const gameId = gameCard.dataset.game;
      if (!state.unlocked[gameId]) unlockGame(gameId);
      else openGame(gameId, context);
    }

    const levelButton = event.target.closest('[data-level]');
    if (levelButton) {
      const level = Number(levelButton.dataset.level);
      const item = CHALLENGE_ROUTE[level - 1];
      openGame(item.gameId, 'challenge', level);
    }
  });

  document.querySelectorAll('.difficulty-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.difficulty = btn.dataset.difficulty;
      renderDifficulty();
      saveState();
      playClick(540);
    });
  });

  $('close-player').addEventListener('click', showMenu);
  $('back-home').addEventListener('click', showMenu);
  $('theme-toggle').addEventListener('click', () => {
    prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark';
    applyPrefs();
    playClick(700);
  });
  $('sound-toggle').addEventListener('click', () => {
    prefs.sound = !prefs.sound;
    applyPrefs();
    playClick(760);
  });
  $('start-next-challenge').addEventListener('click', startNextChallenge);
  $('start-time-challenge').addEventListener('click', startClock);
  $('pause-time').addEventListener('click', pauseClock);
  $('reset-time').addEventListener('click', resetClock);
  $('add-tile').addEventListener('click', () => {
    creditTimeTile();
    playClick(900);
  });

  window.addEventListener('message', event => {
    if (!event.data || event.data.type !== 'numberSquarez:win') return;
    awardWin(event.data);
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }

  applyPrefs();
  $('hub-view').classList.add('menu-active');
  document.querySelector('.topbar').classList.add('menu-state');
  $('back-home').style.display = 'none';
  drawTimer();
  render();
})();
