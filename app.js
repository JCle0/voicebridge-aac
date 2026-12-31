const DB_NAME = 'VoiceBridgeDB';
const DB_VERSION = 2;

const DEFAULT_BOARDS = [
  { id: 'b1', name: 'Core Needs', order: 1 },
  { id: 'b2', name: 'Mealtime', order: 2 },
  { id: 'b3', name: 'Play & Fun', order: 3 },
  { id: 'b4', name: 'Comfort & Body', order: 4 },
  { id: 'b5', name: 'My Room & TV', order: 5 }
];

const DEFAULT_TILES = [
  { id: '1', category: 'Core Needs', label: 'Yes', emoji: '✅', color: '#22c55e' },
  { id: '2', category: 'Core Needs', label: 'No', emoji: '🛑', color: '#ef4444' },
  { id: '21', category: 'Core Needs', label: 'All Done', emoji: '🏁', color: '#f97316' },
  { id: '3', category: 'Core Needs', label: 'Help Me', emoji: '🤝', color: '#eab308', sendPage: true, iotAction: { type: 'pager_urgent' } },
  { id: '4', category: 'Core Needs', label: 'Drink / Thirsty', emoji: '🥤', color: '#38bdf8', targetBoard: 'Mealtime', sendPage: true },
  { id: '5', category: 'Core Needs', label: 'Hungry', emoji: '🍎', color: '#eab308', targetBoard: 'Mealtime', sendPage: true },
  { id: '6', category: 'Core Needs', label: 'Bathroom', emoji: '🚽', color: '#38bdf8', sendPage: true },
  { id: '15', category: 'Core Needs', label: 'My Room & TV', emoji: '📺', color: '#f97316', targetBoard: 'My Room & TV' },
  { id: '20', category: 'Core Needs', label: 'Page Mom & Dad', emoji: '📲', color: '#ec4899', sendPage: true, iotAction: { type: 'pager_urgent' } },
  { id: '7', category: 'Mealtime', label: 'More Please', emoji: '➕', color: '#22c55e' },
  { id: '8', category: 'Mealtime', label: 'Water', emoji: '💧', color: '#38bdf8', sendPage: true },
  { id: '9', category: 'Mealtime', label: 'Favorite Snack', emoji: '🥨', color: '#eab308', sendPage: true },
  { id: '10', category: 'Play & Fun', label: 'Outside', emoji: '🌳', color: '#22c55e' },
  { id: '11', category: 'Play & Fun', label: 'Watch Bluey', emoji: '🐾', color: '#a855f7', iotAction: { type: 'roku_tv', rokuCmd: 'launch/291097', customIp: '' } },
  { id: '12', category: 'Comfort & Body', label: 'Too Loud', emoji: '🙉', color: '#ef4444', sendPage: true },
  { id: '13', category: 'Comfort & Body', label: 'Tired / Rest', emoji: '😴', color: '#a855f7' },
  { id: '14', category: 'Comfort & Body', label: 'Something Hurts', emoji: '🩹', color: '#ef4444', sendPage: true, iotAction: { type: 'pager_urgent' } },
  { id: '16', category: 'My Room & TV', label: 'Room Lights On/Off', emoji: '💡', color: '#eab308', iotAction: { type: 'hue_light', targetId: '1', command: 'toggle', colorPreset: 'warm', bri: 220 } },
  { id: '17', category: 'My Room & TV', label: 'Calm Blue Light', emoji: '🔵', color: '#38bdf8', iotAction: { type: 'hue_light', targetId: '1', command: 'color', colorPreset: 'blue', bri: 180 } },
  { id: '18', category: 'My Room & TV', label: 'Put On Bluey', emoji: '📺', color: '#a855f7', iotAction: { type: 'roku_tv', rokuCmd: 'launch/291097', customIp: '' } },
  { id: '19', category: 'My Room & TV', label: 'Play / Pause TV', emoji: '⏯️', color: '#22c55e', iotAction: { type: 'roku_tv', rokuCmd: 'keypress/Play', customIp: '' } }
];

let db;
let boards = [];
let tiles = [];
let currentCategory = 'Core Needs';
let stripItems = [];
let editMode = false;
let showSentenceBar = localStorage.getItem('vb_show_sentence') === 'true';

// 2-Choice "This or That" Split-Screen State
let twoChoiceMode = localStorage.getItem('vb_two_choice') === 'true';
let twoChoicePairIdx = 0;

// On ntfy.sh anyone who knows the channel name can read it, so it has to be unguessable
function makePrivateTopic() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => alphabet[b % alphabet.length]).join('');
  return `vb-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

// Smart Home & Family Pager Hub Config
let smartHubConfig = {
  pagerTopic: makePrivateTopic(),
  hueIp: '',
  hueKey: '',
  rokuIp: ''
};
try {
  const savedHub = localStorage.getItem('vb_smart_hub');
  if (savedHub) {
    const parsed = JSON.parse(savedHub);
    smartHubConfig = { ...smartHubConfig, ...parsed };
  }
  localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
} catch (e) {}

const SIZE_PRESETS = [
  { name: 'Standard', min: '160px', height: '154px', emoji: '3.3rem', font: '1.25rem', rows: 2 },
  { name: 'Large',    min: '240px', height: '195px', emoji: '4.3rem', font: '1.55rem', rows: 1 },
  { name: 'Compact',  min: '120px', height: '120px', emoji: '2.4rem', font: '1.0rem', rows: 2 }
];
let currentSizeIdx = parseInt(localStorage.getItem('vb_size_idx') || '0', 10) % SIZE_PRESETS.length || 0;

let editingTileId = null;
let currentTileImageDataUrl = null;
let recordedAudioDataUrl = null;
let mediaRecorder = null;
let audioChunks = [];

// Eye Tracking & 1€ Velocity Filter State
let gazeMode = 'off';
let snapStrength = 'medium';
let dwellThresholdMs = 1100;
let filterStabilization = 6;
let gazeSensX = 7;
let gazeSensY = 9;
let invertX = false;
let invertY = false;

let rawGazeX = window.innerWidth / 2;
let rawGazeY = window.innerHeight / 2;
let smoothGazeX = rawGazeX;
let smoothGazeY = rawGazeY;

let calibMagnetActive = false;
let calibMagnetX = 0;
let calibMagnetY = 0;

// Each target keeps its own progress, so a quick flick of the eyes to a neighbor and back
// does not throw away the time already spent looking at the right one.
const dwellProgress = new Map();
let lastFrameTime = performance.now();
let dwellPauseUntil = 0;     // short rest after the screen changes
let dwellLockedKey = null;   // the last thing chosen cannot repeat until he looks away
let dwellAwayMs = 0;
const LOOK_AWAY_MS = 600;
const FACE_LOST_MS = 400;
let lastFaceSeenAt = -Infinity;

let faceLandmarker = null;
let camStream = null;
let lastVideoTime = -1;
let faceDetected = false;
let activeCalibTrigger = null;
let calibIntervalId = null;
let calibRelaxed = true;     // true = accept unsteady eyes, take more samples

// What calibration learned: { mode, x: { head, eye, zero }, y: { head, eye, zero } }, or null
let calibData = null;
try { calibData = JSON.parse(localStorage.getItem('vb_gaze_calib_v7')); } catch (e) {}
['vb_gaze_calib_v5', 'vb_gaze_calib_v6'].forEach(k => localStorage.removeItem(k)); // learned from older signals

// Built-in Vector Illustrations for Bluey, Bingo, Bandit, Chilli & Muffin
function getBlueyCharacterSVG(charKey) {
  const configs = {
    bluey: {
      base: '#7ec8f8', patch: '#365899', muzzle: '#e8c382', brow: '#b6e3ff',
      innerEar: '#d4a373', mask: 'left', stubble: false
    },
    bingo: {
      base: '#f6a055', patch: '#b34e24', muzzle: '#fde6be', brow: '#ffd1a3',
      innerEar: '#f3c69f', mask: 'right', stubble: false
    },
    bandit: {
      base: '#7ec8f8', patch: '#253659', muzzle: '#e8c382', brow: '#b6e3ff',
      innerEar: '#d4a373', mask: 'both', stubble: true
    },
    chilli: {
      base: '#e57c3c', patch: '#9e3f19', muzzle: '#fde6be', brow: '#f9b98c',
      innerEar: '#eab892', mask: 'right', stubble: false
    },
    muffin: {
      base: '#e2e8f0', patch: '#475569', muzzle: '#ffffff', brow: '#cbd5e1',
      innerEar: '#f4a2b8', mask: 'both', stubble: false
    }
  };

  const c = configs[charKey] || configs.bluey;

  let patchesSVG = '';
  if (c.mask === 'left') {
    patchesSVG = `<ellipse cx="34" cy="46" rx="15" ry="18" fill="${c.patch}" />`;
  } else if (c.mask === 'right') {
    patchesSVG = `<ellipse cx="66" cy="46" rx="15" ry="18" fill="${c.patch}" />`;
  } else {
    patchesSVG = `
      <ellipse cx="35" cy="46" rx="16" ry="19" fill="${c.patch}" />
      <ellipse cx="65" cy="46" rx="16" ry="19" fill="${c.patch}" />
      <rect x="30" y="28" width="40" height="22" rx="8" fill="${c.patch}" />
    `;
  }

  const stubbleSVG = c.stubble
    ? `<circle cx="34" cy="76" r="1.4" fill="#475569"/><circle cx="42" cy="80" r="1.4" fill="#475569"/><circle cx="58" cy="80" r="1.4" fill="#475569"/><circle cx="66" cy="76" r="1.4" fill="#475569"/>`
    : '';

  return `
    <svg viewBox="0 0 100 100" width="80" height="80" xmlns="http://www.w3.org/2000/svg">
      <polygon points="16,34 8,6 38,22" fill="${c.patch}" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="18,30 13,12 33,23" fill="${c.innerEar}"/>
      <polygon points="84,34 92,6 62,22" fill="${c.base}" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="82,30 87,12 67,23" fill="${c.innerEar}"/>
      <rect x="18" y="20" width="64" height="68" rx="26" fill="${c.base}" stroke="#0f172a" stroke-width="2.5"/>
      ${patchesSVG}
      <rect x="25" y="24" width="14" height="6" rx="3" transform="rotate(-10 32 27)" fill="${c.brow}" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="61" y="24" width="14" height="6" rx="3" transform="rotate(10 68 27)" fill="${c.brow}" stroke="#0f172a" stroke-width="1.5"/>
      <ellipse cx="35" cy="46" rx="8.5" ry="10.5" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
      <ellipse cx="65" cy="46" rx="8.5" ry="10.5" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
      <circle cx="37" cy="46" r="4.5" fill="#0f172a"/>
      <circle cx="63" cy="46" r="4.5" fill="#0f172a"/>
      <circle cx="38.5" cy="44" r="1.6" fill="#ffffff"/>
      <circle cx="64.5" cy="44" r="1.6" fill="#ffffff"/>
      <ellipse cx="50" cy="69" rx="24" ry="17" fill="${c.muzzle}" stroke="#0f172a" stroke-width="2"/>
      <ellipse cx="50" cy="61" rx="8" ry="5.5" fill="#0f172a"/>
      <ellipse cx="48" cy="59.5" rx="2.5" ry="1.2" fill="#ffffff" opacity="0.65"/>
      <path d="M 39 71 Q 50 80 61 71" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
      ${stubbleSVG}
    </svg>
  `;
}

let chimeCtx = null;

function playChime(freq = 660) {
  try {
    chimeCtx = chimeCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = chimeCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  } catch (e) {}
}

function playBlueyFanfare() {
  const notes = [523.25, 587.33, 659.25, 783.99];
  notes.forEach((n, idx) => {
    setTimeout(() => playChime(n), idx * 90);
  });
}

function showToast(msg, duration = 2400) {
  const t = document.getElementById('iotToast');
  if (!t) return;
  t.textContent = msg;
  t.style.display = 'flex';
  clearTimeout(window._iotToastTimer);
  window._iotToastTimer = setTimeout(() => {
    t.style.display = 'none';
  }, duration);
}

// 1. Database Setup
function initDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains('tiles')) {
        database.createObjectStore('tiles', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('boards')) {
        database.createObjectStore('boards', { keyPath: 'id' });
      }
    };
    req.onsuccess = (e) => {
      db = e.target.result;
      resolve();
    };
    req.onerror = (e) => reject(e);
  });
}

function readAll(storeName) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// IndexedDB returns tiles sorted by id text ("1", "15", "2"...), so position is stored explicitly.
// Tiles saved before v13 have no position: defaults go first in their original order, then his own by age.
function withTileOrder(list) {
  if (list.every(t => typeof t.order === 'number')) {
    return { tiles: [...list].sort((a, b) => a.order - b.order), changed: false };
  }
  const upgraded = list.map(t => ({ ...t }));
  const yes = upgraded.find(t => t.id === '1' && t.label === 'Yes / Please');
  const no = upgraded.find(t => t.id === '2' && t.label === 'No / All Done');
  if (yes) yes.label = 'Yes';
  if (no) {
    no.label = 'No';
    if (!upgraded.some(t => t.id === '21')) {
      upgraded.push({ ...DEFAULT_TILES.find(t => t.id === '21'), category: no.category });
    }
  }
  const rank = (t) => {
    const i = DEFAULT_TILES.findIndex(d => d.id === t.id);
    return i === -1 ? 1000 : i;
  };
  upgraded.sort((a, b) => rank(a) - rank(b) || Number(a.id) - Number(b.id) || 0);
  upgraded.forEach((t, i) => { t.order = i + 1; });
  return { tiles: upgraded, changed: true };
}

function nextTileOrder() {
  return tiles.reduce((max, t) => Math.max(max, t.order || 0), 0) + 1;
}

function replaceAllData(newBoards, newTiles) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['boards', 'tiles'], 'readwrite');
    tx.objectStore('boards').clear();
    tx.objectStore('tiles').clear();
    newBoards.forEach(b => tx.objectStore('boards').put(b));
    newTiles.forEach(t => tx.objectStore('tiles').put(t));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function loadDataFromDB() {
  const savedBoards = await readAll('boards');
  const savedTiles = await readAll('tiles');

  if (savedBoards.length === 0) {
    // First launch only. Anything renamed or deleted later stays that way.
    boards = DEFAULT_BOARDS.map(b => ({ ...b }));
    tiles = withTileOrder(savedTiles.length ? savedTiles : DEFAULT_TILES).tiles;
    await replaceAllData(boards, tiles);
  } else {
    boards = savedBoards.sort((a, b) => a.order - b.order);
    const ordered = withTileOrder(savedTiles);
    tiles = ordered.tiles;
    if (ordered.changed) await replaceAllData(boards, tiles);
  }
  currentCategory = boards[0]?.name || 'Core Needs';
}

function saveBoardToDB(board) {
  return new Promise((resolve) => {
    const tx = db.transaction('boards', 'readwrite');
    tx.objectStore('boards').put(board);
    tx.oncomplete = () => resolve();
  });
}

function renameBoardInDB(board, oldName, newName) {
  return new Promise((resolve) => {
    const tx = db.transaction(['boards', 'tiles'], 'readwrite');
    tx.objectStore('boards').put(board);
    const tileStore = tx.objectStore('tiles');
    tiles.forEach(t => {
      let changed = false;
      if (t.category === oldName) {
        t.category = newName;
        changed = true;
      }
      if (t.targetBoard === oldName) {
        t.targetBoard = newName;
        changed = true;
      }
      if (changed) tileStore.put(t);
    });
    tx.oncomplete = () => resolve();
  });
}

function deleteBoardFromDB(boardId, boardName) {
  return new Promise((resolve) => {
    const tx = db.transaction(['boards', 'tiles'], 'readwrite');
    tx.objectStore('boards').delete(boardId);
    const tileStore = tx.objectStore('tiles');
    tiles.forEach(t => {
      if (t.category === boardName) {
        tileStore.delete(t.id);
      } else if (t.targetBoard === boardName) {
        t.targetBoard = '';
        tileStore.put(t);
      }
    });
    tx.oncomplete = () => resolve();
  });
}

function saveTileToDB(tile) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tiles', 'readwrite');
    tx.objectStore('tiles').put(tile);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function deleteTileFromDB(id) {
  return new Promise((resolve) => {
    const tx = db.transaction('tiles', 'readwrite');
    tx.objectStore('tiles').delete(id);
    tx.oncomplete = () => resolve();
  });
}

// 2-Choice Split-Screen Mode Toggle & Pagination
function applyTwoChoiceState() {
  document.body.classList.toggle('two-choice-mode', twoChoiceMode);
  const btn = document.getElementById('twoChoiceBtn');
  if (btn) {
    btn.textContent = twoChoiceMode ? '⚖️ 2-Choice: ON' : '⚖️ 2-Choice: OFF';
    btn.classList.toggle('active', twoChoiceMode);
  }
}

function toggleTwoChoiceMode() {
  twoChoiceMode = !twoChoiceMode;
  twoChoicePairIdx = 0;
  localStorage.setItem('vb_two_choice', twoChoiceMode);
  applyTwoChoiceState();
  renderBoard();
}

function stepTwoChoicePair(delta) {
  const filtered = tiles.filter(t => t.category === currentCategory);
  const totalPairs = Math.max(1, Math.ceil(filtered.length / 2));
  twoChoicePairIdx = (twoChoicePairIdx + delta + totalPairs) % totalPairs;
  renderBoard();
}

function applySentenceBarState() {
  document.body.classList.toggle('show-sentence', showSentenceBar);
  const btn = document.getElementById('sentenceToggleBtn');
  if (btn) {
    btn.textContent = showSentenceBar ? '💬 Sentence: ON' : '💬 Sentence: OFF';
    btn.classList.toggle('active', showSentenceBar);
  }
}

function toggleSentenceBar() {
  showSentenceBar = !showSentenceBar;
  localStorage.setItem('vb_show_sentence', showSentenceBar);
  applySentenceBarState();
  fitBoard();
}

function applyTileSize() {
  const p = SIZE_PRESETS[currentSizeIdx];
  document.documentElement.style.setProperty('--tile-min', p.min);
  document.documentElement.style.setProperty('--tile-height', p.height);
  document.documentElement.style.setProperty('--tile-emoji', p.emoji);
  document.documentElement.style.setProperty('--tile-font', p.font);
  document.documentElement.style.setProperty('--tile-rows', p.rows);
  document.getElementById('sizeBtn').textContent = `📐 Size: ${p.name}`;
}

function cycleTileSize() {
  currentSizeIdx = (currentSizeIdx + 1) % SIZE_PRESETS.length;
  localStorage.setItem('vb_size_idx', currentSizeIdx);
  applyTileSize();
  fitBoard();
}

// 2. Render Dynamic Boards & Tiles
function renderCategories() {
  const bar = document.getElementById('categoryBar');
  const scrolled = bar.scrollLeft;
  bar.innerHTML = '';

  boards.forEach(board => {
    const btn = document.createElement('button');
    btn.className = `cat-tab dwell-target ${board.name === currentCategory ? 'active' : ''}`;
    btn.dataset.dwellKey = 'board:' + board.id;

    const titleSpan = document.createElement('span');
    titleSpan.textContent = board.name;
    btn.appendChild(titleSpan);

    const editBtn = document.createElement('span');
    editBtn.className = 'cat-icon-btn cat-edit-btn';
    editBtn.textContent = '✏️';
    editBtn.setAttribute('role', 'button');
    editBtn.setAttribute('aria-label', `Change the ${board.name} board`);
    editBtn.onclick = (e) => { e.stopPropagation(); openBoardModal(board); };
    btn.appendChild(editBtn);

    btn.onclick = () => {
      currentCategory = board.name;
      twoChoicePairIdx = 0;
      renderCategories();
      renderBoard();
    };
    bar.appendChild(btn);
  });

  const addBoardBtn = document.createElement('button');
  addBoardBtn.className = 'add-board-btn';
  addBoardBtn.textContent = '➕ New Board';
  addBoardBtn.onclick = () => openBoardModal(null);
  bar.appendChild(addBoardBtn);

  bar.scrollLeft = scrolled;
  bar.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

let lastScreenKey = '';

let screenChangedAt = -Infinity;

// New tiles just appeared under his finger or gaze, so give him a moment before anything counts
function restAfterScreenChange() {
  dwellProgress.clear();
  dwellPauseUntil = performance.now() + 1500;
  screenChangedAt = performance.now();
}

// A shaky hand often lands twice in the same spot. That counts once.
// A tap anywhere else goes through right away, so moving quickly never feels stuck.
let lastTap = { x: 0, y: 0, at: -Infinity };
window.addEventListener('click', (e) => {
  if (!e.isTrusted || editMode) return;
  const now = performance.now();
  const sameSpot = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 80;
  e.isBounce = sameSpot && (now - lastTap.at < 700 || now - screenChangedAt < 600);
  if (!e.isBounce) lastTap = { x: e.clientX, y: e.clientY, at: now };
}, true);

function renderBoard() {
  const grid = document.getElementById('boardGrid');
  grid.innerHTML = '';

  const allCategoryTiles = tiles.filter(t => t.category === currentCategory);
  const totalPairs = Math.max(1, Math.ceil(allCategoryTiles.length / 2));
  if (twoChoicePairIdx >= totalPairs) twoChoicePairIdx = 0;

  const pairIndicator = document.getElementById('pairIndicator');
  if (pairIndicator) {
    pairIndicator.textContent = `Pair ${twoChoicePairIdx + 1} of ${totalPairs}`;
  }

  // If 2-Choice Mode is ON (and not in Edit Mode), show only the active pair of giant tiles
  const screenKey = [currentCategory, twoChoiceMode, twoChoicePairIdx, editMode].join('|');
  if (screenKey !== lastScreenKey) {
    movingTileId = null;
    grid.scrollTop = 0;
    lastScreenKey = screenKey;
    restAfterScreenChange();
  }

  const visibleTiles = (twoChoiceMode && !editMode)
    ? allCategoryTiles.slice(twoChoicePairIdx * 2, twoChoicePairIdx * 2 + 2)
    : allCategoryTiles;

  visibleTiles.forEach(tile => {
    const card = document.createElement('div');
    card.className = 'tile dwell-target';
    card.dataset.dwellKey = 'tile:' + tile.id;
    card.style.borderColor = tile.color || '#38bdf8';

    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', tile.label);
    card.tabIndex = 0;
    card.classList.toggle('moving', tile.id === movingTileId);

    if (editMode) {
      const moveBtn = document.createElement('button');
      moveBtn.className = 'tile-badge move-badge';
      moveBtn.textContent = '⇄';
      moveBtn.setAttribute('aria-label', `Move ${tile.label}`);
      moveBtn.onclick = (e) => { e.stopPropagation(); startMove(tile); };
      card.appendChild(moveBtn);

      const delBtn = document.createElement('button');
      delBtn.className = 'tile-badge delete-badge';
      delBtn.textContent = '✕';
      delBtn.setAttribute('aria-label', `Delete ${tile.label}`);
      delBtn.onclick = (e) => { e.stopPropagation(); askDeleteTile(tile); };
      card.appendChild(delBtn);
    }

    if (tile.imageDataUrl) {
      const img = document.createElement('img');
      img.src = tile.imageDataUrl;
      img.className = 'tile-visual';
      img.alt = '';
      img.draggable = false;
      card.appendChild(img);
    } else {
      const emoji = document.createElement('div');
      emoji.className = 'tile-visual';
      emoji.textContent = tile.emoji || '⭐';
      card.appendChild(emoji);
    }

    const label = document.createElement('div');
    label.className = 'tile-label';
    label.textContent = tile.label;
    card.appendChild(label);

    // Bottom Indicator Pills for Board Jump, Pager, or Smart Home Action
    const hasJump = tile.targetBoard && tile.targetBoard.trim() !== '';
    const hasIot = tile.iotAction && tile.iotAction.type && tile.iotAction.type !== 'none';
    const hasPage = Boolean(tile.sendPage) || (hasIot && tile.iotAction.type === 'pager_urgent');

    if (hasJump || hasIot || hasPage) {
      const metaRow = document.createElement('div');
      metaRow.className = 'tile-meta-row';
      if (hasJump) {
        const jumpPill = document.createElement('span');
        jumpPill.className = 'tile-pill pill-jump';
        setPill(jumpPill, '📂', ` ➔ ${tile.targetBoard}`);
        metaRow.appendChild(jumpPill);
      }
      if (hasPage) {
        const pagePill = document.createElement('span');
        pagePill.className = 'tile-pill pill-page';
        setPill(pagePill, '📲', ' Pager');
        metaRow.appendChild(pagePill);
      }
      if (hasIot && tile.iotAction.type !== 'pager_urgent') {
        const iotPill = document.createElement('span');
        iotPill.className = 'tile-pill pill-iot';
        if (tile.iotAction.type.startsWith('hue')) setPill(iotPill, '💡', ' Hue');
        else if (tile.iotAction.type === 'roku_tv') setPill(iotPill, '📺', ' TV');
        else setPill(iotPill, '⚡', ' Smart');
        metaRow.appendChild(iotPill);
      }
      card.appendChild(metaRow);
    }

    card.onclick = (e) => {
      if (e.isBounce) return;
      if (!editMode) return handleTileTap(tile, card);
      if (movingTileId) return finishMove(tile);
      openTileModal(tile); // while unlocked a touch changes the tile, so nothing pages or switches lights by accident
    };
    card.onkeydown = (e) => { if (e.key === 'Enter' && e.target === card) card.click(); };
    grid.appendChild(card);
  });

  if (editMode) {
    const addCard = document.createElement('div');
    addCard.className = 'tile add-tile-card';
    addCard.innerHTML = `<div class="tile-visual">➕</div><div class="tile-label">Add Tile</div>`;
    addCard.onclick = () => openTileModal(null);
    grid.appendChild(addCard);
  }
  updateEditHint();
  fitBoard();
}

function setPill(pill, icon, words) {
  const text = document.createElement('span');
  text.className = 'pill-text';
  text.textContent = words;
  pill.append(icon, text);
}

// On an upright phone, shrink the tiles a little when that puts the whole board on one screen.
// A word he has to scroll to find is a word he may not know is there.
const SNUG_MIN = 88;
const SNUG_MAX = 154;

function fitBoard() {
  const grid = document.getElementById('boardGrid');
  grid.classList.remove('snug', 'fits');
  const phone = matchMedia('(max-width: 700px) and (orientation: portrait)').matches;
  if (phone && !editMode && !twoChoiceMode && SIZE_PRESETS[currentSizeIdx].name === 'Standard') {
    const css = getComputedStyle(grid);
    const columns = css.gridTemplateColumns.split(' ').length;
    const rows = Math.ceil(grid.children.length / columns);
    const gap = parseFloat(css.rowGap) || 0;
    const room = grid.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - gap * (rows - 1);
    const height = Math.floor(room / rows);
    if (height >= SNUG_MIN) {
      grid.style.setProperty('--snug-h', Math.min(height, SNUG_MAX) + 'px');
      grid.classList.add('snug');
    }
  }
  grid.classList.toggle('fits', grid.scrollHeight <= grid.clientHeight + 1);
}

// ----- Touches that are not a clean tap -----
// Phones ignore a touch that slides or rests too long. If it started and ended on the same tile, he meant it.
function setUpForgivingTouch() {
  const grid = document.getElementById('boardGrid');
  let start = null;
  let clickedAt = -Infinity;
  grid.addEventListener('click', () => { clickedAt = performance.now(); }, true);
  grid.addEventListener('contextmenu', (e) => { if (!editMode) e.preventDefault(); });
  grid.addEventListener('dragstart', (e) => e.preventDefault());
  grid.addEventListener('pointerdown', (e) => {
    // A second finger or a resting palm does not cancel the first touch
    if (editMode || start || e.pointerType === 'mouse') return;
    const card = e.target.closest('.tile');
    if (card) start = { id: e.pointerId, card, at: performance.now() };
  });
  window.addEventListener('pointercancel', (e) => { if (start?.id === e.pointerId) start = null; });
  window.addEventListener('pointerup', (e) => {
    if (start?.id !== e.pointerId) return;
    const { card, at } = start;
    start = null;
    if (document.elementFromPoint(e.clientX, e.clientY)?.closest('.tile') !== card) return;
    const { clientX: x, clientY: y } = e;
    setTimeout(() => {
      if (clickedAt >= at || editMode || !card.isConnected) return; // the phone already counted it
      if (document.querySelector('.modal-backdrop.open') || talk.open) return;
      const now = performance.now();
      const bounce = Math.hypot(x - lastTap.x, y - lastTap.y) < 80 && (now - lastTap.at < 700 || now - screenChangedAt < 600);
      if (bounce) return;
      lastTap = { x, y, at: now };
      card.click();
    }, 80);
  });
}

// ----- Moving and deleting tiles -----
let movingTileId = null;

function updateEditHint() {
  const moving = tiles.find(t => t.id === movingTileId);
  document.body.classList.toggle('moving-tile', Boolean(moving));
  document.getElementById('moveCancelBtn').hidden = !moving;
  document.getElementById('editHintText').textContent = moving
    ? `Tap the tile that should trade places with "${moving.label}"`
    : 'Tap a tile to change it. ⇄ moves it.';
}

function startMove(tile) {
  movingTileId = tile.id;
  renderBoard();
}

function cancelMove() {
  movingTileId = null;
  renderBoard();
}

// Two tiles trade places and every other tile stays put, so the spots he has learned do not shift
async function finishMove(tile) {
  const moving = tiles.find(t => t.id === movingTileId);
  movingTileId = null;
  if (moving && moving !== tile) {
    [moving.order, tile.order] = [tile.order, moving.order];
    tiles.sort((a, b) => a.order - b.order);
    try {
      await Promise.all([saveTileToDB(moving), saveTileToDB(tile)]);
    } catch (e) {
      showToast('⚠️ The new places could not be saved');
    }
  }
  renderBoard();
}

async function askDeleteTile(tile) {
  if (!confirm(`Delete "${tile.label}"?`)) return false;
  tiles = tiles.filter(item => item.id !== tile.id);
  await deleteTileFromDB(tile.id);
  renderBoard();
  return true;
}

async function deleteEditingTile() {
  const tile = tiles.find(t => t.id === editingTileId);
  if (tile && await askDeleteTile(tile)) closeTileModal();
}

// ----- Adding and changing boards -----
let editingBoard = null; // null while adding a new one

function openBoardModal(board) {
  editingBoard = board;
  document.getElementById('boardModalTitle').textContent = board ? 'Change board' : 'New board';
  document.getElementById('boardName').value = board ? board.name : '';
  document.getElementById('boardMoveRow').hidden = !board;
  document.getElementById('boardDeleteBtn').hidden = !board || boards.length < 2;
  showBoardPlace();
  document.getElementById('boardModal').classList.add('open');
  if (!board) document.getElementById('boardName').focus();
}

function closeBoardModal() {
  document.getElementById('boardModal').classList.remove('open');
}

function showBoardPlace() {
  if (!editingBoard) return;
  const at = boards.indexOf(editingBoard);
  document.getElementById('boardLeftBtn').disabled = at === 0;
  document.getElementById('boardRightBtn').disabled = at === boards.length - 1;
  document.getElementById('boardPlace').textContent =
    `Number ${at + 1} of ${boards.length}.` + (at === 0 ? ' This one opens first.' : '');
}

async function moveBoard(step) {
  const at = boards.indexOf(editingBoard);
  const to = at + step;
  if (to < 0 || to >= boards.length) return;
  [boards[at], boards[to]] = [boards[to], boards[at]];
  boards.forEach((b, i) => { b.order = i + 1; });
  showBoardPlace();
  renderCategories();
  await Promise.all(boards.map(saveBoardToDB));
}

async function saveBoardModal() {
  const name = document.getElementById('boardName').value.trim();
  if (!name) return showToast('Type a name first');
  if (boards.some(b => b !== editingBoard && b.name.toLowerCase() === name.toLowerCase())) {
    return showToast('Another board already has that name');
  }
  if (editingBoard) {
    const oldName = editingBoard.name;
    if (name !== oldName) {
      editingBoard.name = name;
      await renameBoardInDB(editingBoard, oldName, name);
      if (currentCategory === oldName) currentCategory = name;
    }
  } else {
    const board = { id: 'b_' + Date.now(), name, order: Math.max(0, ...boards.map(b => b.order || 0)) + 1 };
    boards.push(board);
    await saveBoardToDB(board);
    currentCategory = name;
    twoChoicePairIdx = 0;
  }
  closeBoardModal();
  renderCategories();
  renderBoard();
}

async function deleteEditingBoard() {
  const board = editingBoard;
  const count = tiles.filter(t => t.category === board.name).length;
  if (!confirm(`Delete the "${board.name}" board and the ${count} tiles on it?`)) return;
  await deleteBoardFromDB(board.id, board.name);
  boards = boards.filter(b => b.id !== board.id);
  tiles = tiles.filter(t => t.category !== board.name);
  if (currentCategory === board.name) currentCategory = boards[0].name;
  twoChoicePairIdx = 0;
  closeBoardModal();
  renderCategories();
  renderBoard();
}

// ----- Keeping the screen on -----
let stayAwake = localStorage.getItem('vb_stay_awake') === 'true';
let awakeLock = null;

async function applyStayAwake() {
  document.getElementById('awakeBtn').textContent = `☀️ Stay awake: ${stayAwake ? 'ON' : 'OFF'}`;
  if (!stayAwake) {
    awakeLock?.release().catch(() => {});
    awakeLock = null;
  } else if (document.visibilityState === 'visible' && (!awakeLock || awakeLock.released)) {
    try { awakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
}

function toggleStayAwake() {
  if (!stayAwake && !navigator.wakeLock) return showToast('This browser cannot keep the screen on');
  stayAwake = !stayAwake;
  localStorage.setItem('vb_stay_awake', stayAwake);
  applyStayAwake();
}

// Phones drop the lock whenever another app is opened, so take it again on the way back
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  applyStayAwake();
  if (talk.open) navigator.wakeLock?.request('screen').then(l => {
    if (talk.open) talk.wakeLock = l; else l.release();
  }).catch(() => {});
});

// 3. Speech, Board Jump, Phone Pager & Smart Home Execution Engine
let currentAudio = null;
let currentUtterance = null;

function stopSpeaking() {
  if (currentAudio) {
    currentAudio.onended = currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) {
    speechSynthesis.cancel();
  }
}

// The voice, speed and pitch chosen in Settings. Voices differ on every device, so this is not part of a backup.
const voiceSettings = { uri: '', rate: 0.95, pitch: 1 };
try { Object.assign(voiceSettings, JSON.parse(localStorage.getItem('vb_voice'))); } catch (e) {}

function listVoices() {
  const all = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
  const language = navigator.language.slice(0, 2).toLowerCase();
  const own = all.filter(v => v.lang.toLowerCase().startsWith(language));
  return own.length ? own : all;
}

function fillVoiceList() {
  const select = document.getElementById('voiceSelect');
  select.innerHTML = '<option value="">This device\'s usual voice</option>';
  listVoices().forEach(v => {
    const place = v.lang.split(/[-_]/)[1];
    select.add(new Option(v.name + (place && !v.name.includes('(') ? ` (${place})` : ''), v.voiceURI));
  });
  select.value = voiceSettings.uri;
  if (select.selectedIndex === -1) select.value = '';
}

function showVoiceValues() {
  document.getElementById('voiceRateVal').textContent = `${Math.round(voiceSettings.rate * 100)}%`;
  document.getElementById('voicePitchVal').textContent = `${Math.round(voiceSettings.pitch * 100)}%`;
}

function openVoiceModal() {
  fillVoiceList();
  document.getElementById('voiceRate').value = voiceSettings.rate;
  document.getElementById('voicePitch').value = voiceSettings.pitch;
  showVoiceValues();
  document.getElementById('voiceModal').classList.add('open');
}

function closeVoiceModal() {
  stopSpeaking();
  document.getElementById('voiceModal').classList.remove('open');
}

function saveVoice() {
  voiceSettings.uri = document.getElementById('voiceSelect').value;
  voiceSettings.rate = parseFloat(document.getElementById('voiceRate').value);
  voiceSettings.pitch = parseFloat(document.getElementById('voicePitch').value);
  localStorage.setItem('vb_voice', JSON.stringify(voiceSettings));
  showVoiceValues();
}

function tryVoice() {
  stopSpeaking();
  speakText('I want to go outside, please.');
}

// Phones load their voices a moment after the page opens
window.speechSynthesis?.addEventListener?.('voiceschanged', () => {
  if (document.getElementById('voiceModal')?.classList.contains('open')) fillVoiceList();
});

function speakText(text) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    // Some voices read "/" out loud as "slash"
    const utter = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', '));
    const voice = voiceSettings.uri && speechSynthesis.getVoices().find(v => v.voiceURI === voiceSettings.uri);
    if (voice) { utter.voice = voice; utter.lang = voice.lang; }
    utter.rate = voiceSettings.rate;
    utter.pitch = voiceSettings.pitch;
    const giveUp = setTimeout(resolve, 1500 + text.length * 120 / voiceSettings.rate);
    utter.onend = utter.onerror = () => { clearTimeout(giveUp); resolve(); };
    currentUtterance = utter; // keep a reference or some browsers never fire onend
    window.speechSynthesis.speak(utter);
  });
}

// Resolves when the word has finished. A recording that will not play falls back to the spoken voice.
function playTileAudio(tile) {
  stopSpeaking();
  if (!tile.audioDataUrl) return speakText(tile.label);
  return new Promise((resolve) => {
    const audio = new Audio(tile.audioDataUrl);
    currentAudio = audio;
    let settled = false;
    const finish = () => { if (!settled) { settled = true; resolve(); } };
    const fallBack = () => {
      if (settled) return;
      settled = true;
      if (currentAudio !== audio) return resolve(); // something newer is already talking
      currentAudio = null;
      speakText(tile.label).then(resolve);
    };
    audio.onended = finish;
    audio.onpause = finish;
    audio.onerror = fallBack;
    audio.play().catch(fallBack);
  });
}

async function handleTileTap(tile, cardEl) {
  if (cardEl) {
    cardEl.classList.add('dwell-triggered');
    setTimeout(() => cardEl.classList.remove('dwell-triggered'), 240);
  }

  // 1. Speak the Tile
  stripRun++;
  playTileAudio(tile);

  // 2. Add to Sentence Strip if enabled
  if (showSentenceBar) {
    stripItems.push(tile);
    renderStrip();
  }

  // 3. Send Instant Family Pager Push Notification if enabled on this tile
  const isUrgentPage = tile.iotAction && tile.iotAction.type === 'pager_urgent';
  if (tile.sendPage || isUrgentPage) {
    sendFamilyPagerAlert(tile.label, isUrgentPage);
  }

  // 4. Trigger Smart Home Action (Philips Hue / Smart TV / Webhook) if configured
  if (tile.iotAction && tile.iotAction.type && tile.iotAction.type !== 'none' && tile.iotAction.type !== 'pager_urgent') {
    executeSmartHomeAction(tile.iotAction, tile.label);
  }

  // 5. Switch to Target Board if configured
  if (tile.targetBoard && boards.some(b => b.name === tile.targetBoard)) {
    setTimeout(() => {
      currentCategory = tile.targetBoard;
      twoChoicePairIdx = 0;
      renderCategories();
      renderBoard();
    }, 420);
  }
}

// Instant push notification to a parent's phone via ntfy.sh (HTTPS, no account required)
const lastPageAt = {};
const PAGE_REPEAT_MS = 15000;

async function sendFamilyPagerAlert(tileLabel, isUrgent = false) {
  const topic = (smartHubConfig.pagerTopic || '').trim();
  if (!topic) {
    showToast('⚠️ Set your channel in Pager & Smart Home first', 3000);
    return false;
  }

  // Pressing the same tile over and over sends one page, not twenty
  const now = Date.now();
  if (now - (lastPageAt[tileLabel] || 0) < PAGE_REPEAT_MS) {
    showToast(`📲 Already paged: "${tileLabel}"`);
    return true;
  }
  lastPageAt[tileLabel] = now;

  try {
    // Sent as JSON because browsers refuse emoji in request headers
    const res = await fetch('https://ntfy.sh/', {
      method: 'POST',
      body: JSON.stringify({
        topic,
        title: isUrgent ? `URGENT: ${tileLabel}` : `VoiceBridge: ${tileLabel}`,
        message: `"${tileLabel}" was pressed on the ${currentCategory} board.`,
        priority: isUrgent ? 5 : 4,
        tags: isUrgent ? ['rotating_light', 'sos'] : ['bell', 'speech_balloon']
      })
    });
    if (!res.ok) throw new Error(`pager service answered ${res.status}`);
    showToast(`📲 Paged Family: "${tileLabel}"`);
    return true;
  } catch (err) {
    delete lastPageAt[tileLabel]; // it did not go out, so the next press should try again
    showToast(`⚠️ Page NOT sent (${navigator.onLine ? err.message : 'no internet'})`, 4000);
    return false;
  }
}

function newPagerTopic() {
  document.getElementById('hubPagerTopic').value = makePrivateTopic();
}

// Sends the channel name to the parent's phone, so nobody has to copy it by hand
async function sharePagerTopic() {
  const topic = document.getElementById('hubPagerTopic').value.trim();
  if (!topic) return showToast('Type a channel name first');
  const text = `VoiceBridge alerts: install the free ntfy app, tap +, and enter this channel name: ${topic}`;
  smartHubConfig.pagerTopic = topic;
  localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
  if (navigator.share) {
    try { return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied. Paste it into a message to the other phone');
  } catch (e) {
    showToast('Could not copy. Please type the name on the other phone', 4000);
  }
}

async function sendTestPage() {
  const inputTopic = document.getElementById('hubPagerTopic').value.trim();
  if (!inputTopic) return alert('Please enter a Pager Channel name first.');
  smartHubConfig.pagerTopic = inputTopic;
  localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
  delete lastPageAt['Test Alert'];
  await sendFamilyPagerAlert('Test Alert', true);
}

// Execute Philips Hue, Roku Smart TV, or Webhook Locally over Home Wi-Fi
async function executeSmartHomeAction(iot, label) {
  try {
    if (iot.type === 'hue_light' || iot.type === 'hue_group') {
      const ip = (smartHubConfig.hueIp || '').trim();
      const key = (smartHubConfig.hueKey || '').trim();
      if (!ip || !key) {
        showToast('⚠️ Pair Philips Hue in 💡 Smart Home first!', 3000);
        return;
      }

      const id = (iot.targetId || '1').trim();
      const isGroup = iot.type === 'hue_group';
      const baseUrl = `http://${ip}/api/${key}/${isGroup ? 'groups' : 'lights'}/${id}`;
      const stateEndpoint = `${baseUrl}/${isGroup ? 'action' : 'state'}`;

      let bodyPayload = { on: true };

      if (iot.command === 'off') {
        bodyPayload = { on: false };
      } else if (iot.command === 'on') {
        bodyPayload = { on: true, bri: 254 };
      } else if (iot.command === 'toggle') {
        try {
          const statusRes = await fetch(baseUrl);
          const statusData = await statusRes.json();
          const currentlyOn = isGroup
            ? (statusData.state && statusData.state.any_on)
            : (statusData.state && statusData.state.on);
          bodyPayload = { on: !currentlyOn };
        } catch (e) {
          bodyPayload = { on: true };
        }
      } else if (iot.command === 'color') {
        const presets = {
          warm:   { ct: 400, sat: 200 },
          blue:   { hue: 45000, sat: 254 },
          purple: { hue: 50000, sat: 254 },
          green:  { hue: 25500, sat: 254 },
          red:    { hue: 0, sat: 254 }
        };
        const chosen = presets[iot.colorPreset] || presets.warm;
        bodyPayload = {
          on: true,
          bri: Math.min(254, Math.max(1, parseInt(iot.bri || 200, 10))),
          ...chosen
        };
      }

      await fetch(stateEndpoint, {
        method: 'PUT',
        body: JSON.stringify(bodyPayload)
      });
      showToast(`💡 Hue: ${label}`);
    } else if (iot.type === 'roku_tv') {
      const tvIp = (iot.customIp || smartHubConfig.rokuIp || '').trim();
      if (!tvIp) {
        showToast('⚠️ Set your Roku TV IP in 💡 Smart Home first!', 3000);
        return;
      }
      const cmd = iot.rokuCmd || 'keypress/Home';
      if (cmd.startsWith('launch/')) {
        fetch(`http://${tvIp}:8060/keypress/PowerOn`, { method: 'POST', mode: 'no-cors' }).catch(() => {});
      }
      await fetch(`http://${tvIp}:8060/${cmd}`, {
        method: 'POST',
        mode: 'no-cors'
      });
      // The browser is not allowed to see the TV's answer, so this only means it was sent
      showToast(`📺 Sent to TV: ${label}`);
    } else if (iot.type === 'webhook') {
      const url = (iot.url || '').trim();
      if (!url) return;
      const method = iot.method || 'POST';
      const opts = { method };
      if (method !== 'GET' && iot.body && iot.body.trim()) {
        opts.body = iot.body.trim();
      }
      await fetch(url, opts).catch(() => fetch(url, { ...opts, mode: 'no-cors' }));
      showToast(`⚡ Sent: ${label}`);
    }
  } catch (err) {
    showToast(`⚠️ Check Wi-Fi / Hub Settings (${err.message || 'Network Blocked'})`, 3200);
  }
}

// Smart Home Hub Setup & Philips Hue Bridge Pairing Functions
function openSmartHubModal() {
  document.getElementById('hubPagerTopic').value = smartHubConfig.pagerTopic || '';
  document.getElementById('hubHueIp').value = smartHubConfig.hueIp || '';
  document.getElementById('hubHueKey').value = smartHubConfig.hueKey || '';
  document.getElementById('hubRokuIp').value = smartHubConfig.rokuIp || '';
  document.getElementById('huePairStatus').textContent = '';
  document.getElementById('smartHubModal').classList.add('open');
}

function closeSmartHubModal() {
  document.getElementById('smartHubModal').classList.remove('open');
}

function saveSmartHubSettings() {
  smartHubConfig.pagerTopic = document.getElementById('hubPagerTopic').value.trim();
  smartHubConfig.hueIp = document.getElementById('hubHueIp').value.trim();
  smartHubConfig.hueKey = document.getElementById('hubHueKey').value.trim();
  smartHubConfig.rokuIp = document.getElementById('hubRokuIp').value.trim();
  try {
    localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
  } catch (e) {}
  closeSmartHubModal();
  showToast('✅ Pager & Smart Home Settings Saved!');
}

async function discoverHueBridge() {
  const statusEl = document.getElementById('huePairStatus');
  statusEl.textContent = '🔍 Searching local network via Hue Discovery...';
  try {
    const res = await fetch('https://discovery.meethue.com/');
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0 && data[0].internalipaddress) {
      document.getElementById('hubHueIp').value = data[0].internalipaddress;
      statusEl.textContent = `✅ Found Hue Bridge at ${data[0].internalipaddress}! Now press the physical button on top of your Hue Bridge and tap Pair.`;
    } else {
      statusEl.textContent = '⚠️ Could not auto-detect. Please type your Hue Bridge IP from your router or Hue app.';
    }
  } catch (err) {
    statusEl.textContent = '⚠️ Discovery blocked or offline. Type your Hue Bridge IP manually (e.g., 192.168.1.x).';
  }
}

async function pairHueBridge() {
  const ip = document.getElementById('hubHueIp').value.trim();
  const statusEl = document.getElementById('huePairStatus');
  if (!ip) return alert('Please enter your Philips Hue Bridge IP address first.');

  statusEl.textContent = '⏳ Connecting to Hue Bridge...';
  try {
    const res = await fetch(`http://${ip}/api`, {
      method: 'POST',
      body: JSON.stringify({ devicetype: 'voicebridge_aac#tablet' })
    });
    const data = await res.json();
    if (Array.isArray(data) && data[0]?.error?.type === 101) {
      statusEl.innerHTML = `<span style="color:#fde047;">👉 Press the physical link button on top of your Philips Hue Bridge right now, then tap Pair again within 30 seconds!</span>`;
    } else if (Array.isArray(data) && data[0]?.success?.username) {
      const username = data[0].success.username;
      document.getElementById('hubHueKey').value = username;
      smartHubConfig.hueIp = ip;
      smartHubConfig.hueKey = username;
      localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
      statusEl.innerHTML = `<span style="color:#22c55e;">🎉 Paired Successfully! Key saved. Tap "Show my light numbers" to see your bulbs.</span>`;
    } else {
      statusEl.textContent = 'Unexpected response: ' + JSON.stringify(data);
    }
  } catch (err) {
    statusEl.innerHTML = `<span style="color:#f87171;">⚠️ Could not reach the bridge. If the browser asked to find devices on your local network, choose Allow and try again. Safari and Firefox may block this completely.</span>`;
  }
}

async function listHueLights() {
  const ip = document.getElementById('hubHueIp').value.trim();
  const key = document.getElementById('hubHueKey').value.trim();
  const statusEl = document.getElementById('huePairStatus');
  if (!ip || !key) return alert('Pair your Hue Bridge first so IP and Key are filled in.');

  try {
    const res = await fetch(`http://${ip}/api/${key}/lights`);
    const lights = await res.json();
    const lines = Object.keys(lights).map(id => `<b>ID ${id}:</b> ${lights[id].name} (${lights[id].state?.on ? 'ON' : 'OFF'})`);
    statusEl.innerHTML = lines.length ? lines.join('<br/>') : 'No lights found.';
  } catch (err) {
    statusEl.textContent = 'Could not fetch lights: ' + err.message;
  }
}

function renderStrip() {
  const strip = document.getElementById('sentenceStrip');
  strip.innerHTML = '';
  stripItems.forEach((item) => {
    const chip = document.createElement('div');
    chip.className = 'strip-chip';
    chip.style.borderColor = item.color;
    chip.textContent = `${item.emoji || ''} ${item.label}`;
    strip.appendChild(chip);
  });
  strip.scrollLeft = strip.scrollWidth; // the newest word is the one to see
}

function undoStrip() {
  stripRun++;
  stripItems.pop();
  renderStrip();
}

let stripRun = 0; // a new press, or clearing, stops the sentence that is still being read

async function speakStrip() {
  const run = ++stripRun;
  for (const item of [...stripItems]) {
    if (run !== stripRun) return;
    await playTileAudio(item);
    await new Promise(r => setTimeout(r, 150));
  }
}

function clearStrip() {
  stripRun++;
  stopSpeaking();
  stripItems = [];
  renderStrip();
}

// 4. Eye gaze
function openGazeModal() {
  document.getElementById('gazeModal').classList.add('open');
}
function closeGazeModal() {
  document.getElementById('gazeModal').classList.remove('open');
}

function saveGazeSettings() {
  localStorage.setItem('vb_gaze_settings', JSON.stringify({
    signalVersion: 3,
    gazeMode, snapStrength, dwellThresholdMs, gazeSensX, gazeSensY, filterStabilization,
    invertX, invertY, calibRelaxed, camPreview: document.getElementById('camPreviewSelect').value
  }));
}

function loadGazeSettings() {
  let g;
  try { g = JSON.parse(localStorage.getItem('vb_gaze_settings')); } catch (e) {}
  if (!g) return;
  const set = (id, value) => { if (value !== undefined) document.getElementById(id).value = value; };
  set('gazeModeSelect', g.gazeMode);
  set('snapSelect', g.snapStrength);
  set('camPreviewSelect', g.camPreview);
  set('dwellTimeSlider', g.dwellThresholdMs);
  set('sensXSlider', g.gazeSensX);
  set('sensYSlider', g.gazeSensY);
  set('smoothingSlider', g.filterStabilization);
  set('calibSteadySelect', g.calibRelaxed === false ? 'steady' : 'relaxed');
  document.getElementById('dwellTimeVal').textContent = (g.dwellThresholdMs / 1000).toFixed(1);
  document.getElementById('sensXVal').textContent = g.gazeSensX;
  document.getElementById('sensYVal').textContent = g.gazeSensY;
  document.getElementById('smoothVal').textContent = g.filterStabilization;
  // Older versions sometimes switched the flips on to make up for a backwards signal
  document.getElementById('invertXCheck').checked = g.signalVersion === 3 && Boolean(g.invertX);
  document.getElementById('invertYCheck').checked = g.signalVersion === 3 && Boolean(g.invertY);
  if (g.gazeMode !== 'off') applyGazeSettings();
}

// Resolves to true once the chosen way of tracking is running
async function applyGazeSettings() {
  gazeMode = document.getElementById('gazeModeSelect').value;
  snapStrength = document.getElementById('snapSelect').value;
  const camPreview = document.getElementById('camPreviewSelect').value;
  dwellThresholdMs = parseInt(document.getElementById('dwellTimeSlider').value, 10);
  gazeSensX = parseInt(document.getElementById('sensXSlider').value, 10);
  gazeSensY = parseInt(document.getElementById('sensYSlider').value, 10);
  filterStabilization = parseInt(document.getElementById('smoothingSlider').value, 10);
  calibRelaxed = document.getElementById('calibSteadySelect').value === 'relaxed';
  invertX = document.getElementById('invertXCheck').checked;
  invertY = document.getElementById('invertYCheck').checked;
  saveGazeSettings();

  document.body.classList.toggle('hide-cam-preview', camPreview === 'hidden');
  document.body.classList.toggle('gaze-active', gazeMode !== 'off');
  const labels = { off: 'OFF', cursor: 'Cursor', webcam: 'Cam', eyes: 'Eyes', head: 'Head' };
  const gazeBtn = document.getElementById('gazeBtn');
  gazeBtn.textContent = `👁️ Gaze: ${labels[gazeMode] || 'Cam'}`;
  gazeBtn.classList.toggle('active', gazeMode !== 'off');
  const usesCamera = gazeMode !== 'off' && gazeMode !== 'cursor';
  document.getElementById('camPreviewBox').classList.toggle('active', usesCamera);

  closeGazeModal();
  if (gazeMode === 'off') resetAllDwellVisuals();
  if (!cameraWanted()) stopCameraStream();
  startGazeLoop();
  if (!usesCamera) return true;

  gaze.fresh = true;
  zeroFrames = 0;
  if (await initMediaPipeCamera()) return true;
  document.getElementById('gazeModeSelect').value = 'off';
  applyGazeSettings();
  return false;
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !talk.open && document.activeElement.tagName !== 'INPUT') {
    const calibOpen = document.getElementById('calibrationOverlay').classList.contains('open');
    if (calibOpen && typeof activeCalibTrigger === 'function') {
      e.preventDefault();
      activeCalibTrigger();
    } else if (gazeMode !== 'off') {
      e.preventDefault();
      quickCenterGaze();
    }
  }
});

// ----- Camera and face tracker -----
const TRACKER = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3';
const TRACKER_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
let trackerLoading = null;
let cameraStarting = null;

function loadFaceTracker() {
  if (!trackerLoading) {
    trackerLoading = (async () => {
      const { FaceLandmarker, FilesetResolver } = await import(TRACKER);
      const files = await FilesetResolver.forVisionTasks(`${TRACKER}/wasm`);
      const make = (delegate) => FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: TRACKER_MODEL, delegate },
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        runningMode: 'VIDEO',
        numFaces: 1
      });
      try { faceLandmarker = await make('GPU'); } catch (e) { faceLandmarker = await make('CPU'); }
    })();
    trackerLoading.catch(() => { trackerLoading = null; }); // so the next try starts over
  }
  return trackerLoading;
}

function startCamera() {
  if (camStream) return Promise.resolve();
  if (!cameraStarting) {
    cameraStarting = (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('the camera only works from a secure (https) address');
      // 30 pictures a second instead of 60, so each one gets twice the light in a dim room
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false
      });
      if (!cameraWanted()) return stream.getTracks().forEach(t => t.stop()); // closed while it was starting
      camStream = stream;
      const video = document.getElementById('camVideo');
      video.srcObject = stream;
      await video.play();
    })().finally(() => { cameraStarting = null; });
  }
  return cameraStarting;
}

function stopCameraStream() {
  if (camStream) {
    camStream.getTracks().forEach(t => t.stop());
    camStream = null;
  }
}

async function initMediaPipeCamera() {
  try {
    await Promise.all([startCamera(), loadFaceTracker()]);
    return true;
  } catch (err) {
    finishCalibration();
    showToast(`⚠️ Eye tracking could not start: ${err.message}`, 6000);
    return false;
  }
}

function cameraWanted() {
  return look.active || (gazeMode !== 'off' && gazeMode !== 'cursor');
}

// ----- Reading the face -----
// Everything comes out in degrees, from the child's point of view: + is their right, + is down.
const DEG = 180 / Math.PI;
const PER_DEGREE = {
  iris: 0.0067,    // the iris slides this much of the eye's width
  look: 0.031,     // the tracker's own "looking sideways" score
  irisDown: 0.0026, // eyelids hide most of the up and down movement
  lookDown: 0.018
};

function readFace(results, aspect) {
  const L = results.faceLandmarks?.[0];
  const m = results.facialTransformationMatrixes?.[0]?.data;
  if (!L || !m) return null;

  // Landmarks are fractions of the picture. Without undoing its shape, a tilted head looks like a moved eye.
  const at = (i) => ({ x: L[i].x * aspect, y: L[i].y });
  const outerR = at(33), outerL = at(263);
  const tilt = Math.atan2(outerL.y - outerR.y, outerL.x - outerR.x);
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  const level = (i) => { const p = at(i); return { x: p.x * cos + p.y * sin, y: p.y * cos - p.x * sin }; };
  const eye = (cornerA, cornerB, irisAt) => {
    const a = level(cornerA), b = level(cornerB), iris = level(irisAt);
    const width = Math.abs(b.x - a.x) || 1e-6;
    return { x: ((a.x + b.x) / 2 - iris.x) / width, y: (iris.y - (a.y + b.y) / 2) / width };
  };
  const right = eye(33, 133, 468), left = eye(362, 263, 473);

  const score = {};
  results.faceBlendshapes?.[0]?.categories.forEach(c => { score[c.categoryName] = c.score; });
  const s = (name) => score[name] || 0;
  // "Left" and "Right" here are the child's own. Their right eye turning out, or left eye turning in, is a look to their right.
  const lookR = s('eyeLookOutRight') - s('eyeLookInRight');
  const lookL = s('eyeLookInLeft') - s('eyeLookOutLeft');
  const lookDown = (s('eyeLookDownLeft') + s('eyeLookDownRight') - s('eyeLookUpLeft') - s('eyeLookUpRight')) / 2;

  const face = {
    headX: -Math.atan2(m[8], m[10]) * DEG,
    headY: Math.asin(Math.max(-1, Math.min(1, -m[9] / Math.hypot(m[8], m[9], m[10])))) * DEG,
    tilt: tilt * DEG,
    irisR: right.x / PER_DEGREE.iris,
    irisL: left.x / PER_DEGREE.iris,
    lookR: lookR / PER_DEGREE.look,
    lookL: lookL / PER_DEGREE.look,
    eyeY: ((right.y + left.y) / 2 / PER_DEGREE.irisDown + lookDown / PER_DEGREE.lookDown) / 2,
    blink: (s('eyeBlinkLeft') + s('eyeBlinkRight')) / 2,
    size: Math.hypot(outerL.x - outerR.x, outerL.y - outerR.y) / Math.max(1, aspect), // part of the picture's long side
    box: { left: L[234].x, right: L[454].x, top: L[10].y, bottom: L[152].y }
  };
  face.eyeX = (face.irisR + face.irisL) * 0.3 + (face.lookR + face.lookL) * 0.2;
  return face;
}

let usualBlink = 0.1; // some children's lids sit low, so a blink is judged against their own normal

function processVideoFrame() {
  if (!cameraWanted() || !faceLandmarker || !camStream) return;
  const video = document.getElementById('camVideo');
  if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;

  const now = performance.now();
  const face = readFace(faceLandmarker.detectForVideo(video, now), (video.videoWidth / video.videoHeight) || 4 / 3);
  faceDetected = Boolean(face);
  document.getElementById('camPreviewBox').classList.toggle('tracking-ok', faceDetected);
  if (document.body.classList.contains('look-teaching')) showCameraView(face, video, now);
  if (!face) return;
  lastFaceSeenAt = now;

  const blinking = face.blink > usualBlink + 0.3;
  usualBlink += (face.blink - usualBlink) * 0.01;
  if (blinking) return; // closed eyes point nowhere

  if (look.active) followLook(face, now);
  if (gazeMode !== 'off' && gazeMode !== 'cursor') trackPointer(face);
}

// ----- Gaze pointer: where on the screen are they looking? -----
const GAZE_MIX = { webcam: [1, 1], eyes: [0, 1], head: [1, 0] }; // how much head and eyes count
const SCREEN_DEG = { x: 26, y: 18 }; // a tablet at arm's length, until calibration learns the real size
const roughMap = {
  x: { head: 1 / SCREEN_DEG.x, eye: 1 / SCREEN_DEG.x, zero: 0.5 },
  y: { head: 1 / SCREEN_DEG.y, eye: 1 / SCREEN_DEG.y, zero: 0.5 }
};
const gaze = { hx: 0, ex: 0, hy: 0, ey: 0, jitter: 0, fresh: true }; // smoothed head and eye angles
let zeroFrames = 0;

const gazeMap = () => (calibData && calibData.mode === gazeMode ? calibData : roughMap);

function gazePlace(axis, head, eye) { // 0 = left or top edge, 1 = right or bottom edge
  const [h, e] = GAZE_MIX[gazeMode], m = gazeMap()[axis];
  return m.zero + m.head * h * head + m.eye * e * eye;
}

const gazeAngleX = () => { const [h, e] = GAZE_MIX[gazeMode]; return gaze.hx * h + gaze.ex * e; };

function trackPointer(face) {
  const next = { hx: face.headX, ex: face.eyeX, hy: face.headY, ey: face.eyeY };
  if (gaze.fresh) Object.assign(gaze, next, { fresh: false });
  gaze.jitter = gaze.jitter * 0.65 + Math.hypot(next.hx + next.ex - gaze.hx - gaze.ex, next.hy + next.ey - gaze.hy - gaze.ey) * 0.35;
  Object.keys(next).forEach(k => { gaze[k] += (next[k] - gaze[k]) * 0.45; });

  // Without a calibration, take wherever they look first as the middle
  if (gazeMap() === roughMap && zeroFrames < 12) {
    zeroFrames++;
    roughMap.x.zero += (0.5 - gazePlace('x', gaze.hx, gaze.ex)) / zeroFrames;
    roughMap.y.zero += (0.5 - gazePlace('y', gaze.hy, gaze.ey)) / zeroFrames;
  }

  // The sliders stretch the movement around the middle. 7 and 9 leave it as calibrated.
  let dx = (gazePlace('x', gaze.hx, gaze.ex) - 0.5) * (0.35 + gazeSensX * 0.13) / 1.26;
  let dy = (gazePlace('y', gaze.hy, gaze.ey) - 0.5) * (0.35 + gazeSensY * 0.14) / 1.61;
  if (invertX) dx = -dx;
  if (invertY) dy = -dy;

  // With two giant choices only one direction matters, so steady the other one
  const portrait = window.innerHeight > window.innerWidth;
  if (talk.open ? !portrait : (twoChoiceMode && !editMode)) dy *= 0.35;
  if (talk.open && portrait) dx *= 0.35;

  rawGazeX = Math.max(12, Math.min(window.innerWidth - 12, (0.5 + dx) * window.innerWidth));
  rawGazeY = Math.max(12, Math.min(window.innerHeight - 12, (0.5 + dy) * window.innerHeight));
}

function quickCenterGaze() {
  if (gazeMode !== 'off' && gazeMode !== 'cursor') {
    const map = gazeMap();
    map.x.zero += 0.5 - gazePlace('x', gaze.hx, gaze.ex);
    map.y.zero += 0.5 - gazePlace('y', gaze.hy, gaze.ey);
    if (map === calibData) saveCalibration();
  }
  smoothGazeX = rawGazeX = window.innerWidth / 2;
  smoothGazeY = rawGazeY = window.innerHeight / 2;
  playChime(520);
}

window.addEventListener('mousemove', (e) => {
  if (gazeMode === 'cursor') {
    rawGazeX = e.clientX;
    rawGazeY = e.clientY;
  }
});

['touchstart', 'touchmove'].forEach(type => window.addEventListener(type, (e) => {
  if (gazeMode === 'cursor' && e.touches.length > 0) {
    rawGazeX = e.touches[0].clientX;
    rawGazeY = e.touches[0].clientY;
  }
}, { passive: true }));

function resetAllDwellVisuals() {
  document.querySelectorAll('.dwell-target').forEach(el => el.style.setProperty('--dwell', 0));
  dwellProgress.clear();
}

function applyMagneticTileSnap(x, y) {
  if (snapStrength === 'off') return { x, y };
  const pull = (talk.open || (twoChoiceMode && !editMode)) ? 0.48 : (snapStrength === 'strong' ? 0.42 : 0.25);

  const hitEl = document.elementFromPoint(x, y);
  const targetEl = hitEl ? hitEl.closest('.dwell-target') : null;
  if (!targetEl) return { x, y };

  const rect = targetEl.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;

  return {
    x: x + (cx - x) * pull,
    y: y + (cy - y) * pull
  };
}

function computeOneEuroAlpha(dtMs, speedPxPerSec) {
  const minAlpha = Math.max(0.03, (10 - filterStabilization) * 0.015);
  const beta = 0.00055;
  const dynamicAlpha = minAlpha + beta * speedPxPerSec;
  return Math.min(0.65, dynamicAlpha * (dtMs / 16.67));
}

function dwellKeyOf(el) {
  return el.dataset.dwellKey || el.id || el.textContent;
}

function updateDwell(targetEl, live, now, dt) {
  // After a choice, the same thing cannot fire again until he has looked away from it
  if (dwellLockedKey !== null) {
    const stillOnIt = live && targetEl && dwellKeyOf(targetEl) === dwellLockedKey;
    dwellAwayMs = stillOnIt ? 0 : dwellAwayMs + dt;
    if (dwellAwayMs >= LOOK_AWAY_MS) dwellLockedKey = null;
  }

  const usable = live && targetEl && now > dwellPauseUntil && dwellKeyOf(targetEl) !== dwellLockedKey;
  if (usable) dwellProgress.set(targetEl, (dwellProgress.get(targetEl) || 0) + dt);

  for (const [el, ms] of dwellProgress) {
    const next = (usable && el === targetEl) ? ms : ms - dt * 0.8;
    if (next <= 0 || !el.isConnected) {
      el.style.setProperty('--dwell', 0);
      dwellProgress.delete(el);
      continue;
    }
    dwellProgress.set(el, next);
    el.style.setProperty('--dwell', Math.min(100, (next / dwellThresholdMs) * 100).toFixed(1));
  }

  if (usable && dwellProgress.get(targetEl) >= dwellThresholdMs) {
    resetAllDwellVisuals();
    dwellLockedKey = dwellKeyOf(targetEl);
    dwellAwayMs = 0;
    if (targetEl.onDwell) targetEl.onDwell(); else targetEl.click();
  }
}

let gazeLoopRunning = false;

function startGazeLoop() {
  if (gazeLoopRunning || (gazeMode === 'off' && !look.active)) return;
  gazeLoopRunning = true;
  lastFrameTime = performance.now();
  requestAnimationFrame(runGazeDwellLoop);
}

function runGazeDwellLoop(now) {
  if (gazeMode === 'off' && !look.active) { // nothing to follow, so let the phone rest
    gazeLoopRunning = false;
    return;
  }
  const dt = Math.min(50, Math.max(4, now - lastFrameTime));
  lastFrameTime = now;

  try {
    if (cameraWanted()) processVideoFrame();
    if (gazeMode !== 'off') moveGazePointer(now, dt);
  } catch (err) {
    console.error('Gaze frame skipped:', err); // one bad frame must not stop eye tracking for good
  }

  requestAnimationFrame(runGazeDwellLoop);
}

function moveGazePointer(now, dt) {
  const modalOpen = document.querySelector('.modal-backdrop.open, #calibrationOverlay.open, #lookTeach.open');
  // If the camera has lost his face, the dot is only a guess, so nothing may be chosen
  const live = gazeMode === 'cursor' || (now - lastFaceSeenAt) < FACE_LOST_MS;

  let targetRawX = rawGazeX;
  let targetRawY = rawGazeY;
  if (calibMagnetActive) {
    targetRawX = rawGazeX * 0.15 + calibMagnetX * 0.85;
    targetRawY = rawGazeY * 0.15 + calibMagnetY * 0.85;
  }

  const distDelta = Math.hypot(targetRawX - smoothGazeX, targetRawY - smoothGazeY);
  const speedPxPerSec = (distDelta / dt) * 1000;
  const alpha = computeOneEuroAlpha(dt, speedPxPerSec);

  smoothGazeX += (targetRawX - smoothGazeX) * alpha;
  smoothGazeY += (targetRawY - smoothGazeY) * alpha;

  const finalPt = !modalOpen
    ? applyMagneticTileSnap(smoothGazeX, smoothGazeY)
    : { x: smoothGazeX, y: smoothGazeY };

  const pointer = document.getElementById('gazePointer');
  pointer.style.left = `${finalPt.x}px`;
  pointer.style.top = `${finalPt.y}px`;
  pointer.classList.toggle('gaze-lost', !live);

  if (!modalOpen && !editMode) { // while unlocked, only a parent's touch changes things
    const hitEl = document.elementFromPoint(finalPt.x, finalPt.y);
    updateDwell(hitEl ? hitEl.closest('.dwell-target') : null, live, now, dt);
  }
}

// ----- Calibrating the pointer -----
function saveCalibration() {
  try { localStorage.setItem('vb_gaze_calib_v7', JSON.stringify(calibData)); } catch (e) {}
}

// Learns how this child's head and eyes sweep across the screen. It starts with one scale for both,
// then lets each drift from it, because some children mostly turn the head and some eyes read weakly.
function fitAxis(rows, places) { // rows: [head, eye] in degrees. places: 0 to 1 across the screen
  const n = rows.length;
  const mean = (f) => rows.reduce((sum, r, i) => sum + f(r, i), 0) / n;
  const midH = mean(r => r[0]), midE = mean(r => r[1]), midP = mean((_, i) => places[i]);
  const h = (r) => r[0] - midH, e = (r) => r[1] - midE, both = (r) => h(r) + e(r);
  const scale = mean((r, i) => both(r) * (places[i] - midP)) / mean(r => both(r) ** 2);
  const missed = (r, i) => places[i] - midP - scale * both(r);
  const HOLD_BACK = 0.3;
  const hh = mean(r => h(r) ** 2) + HOLD_BACK, ee = mean(r => e(r) ** 2) + HOLD_BACK, he = mean(r => h(r) * e(r));
  const hm = mean((r, i) => h(r) * missed(r, i)), em = mean((r, i) => e(r) * missed(r, i));
  const det = hh * ee - he * he;
  const head = scale + (ee * hm - he * em) / det;
  const eye = scale + (hh * em - he * hm) / det;
  return { head, eye, zero: midP - head * midH - eye * midE };
}

// samples: smoothed angles plus where the target was (px, py). Returns null if they never followed it sideways.
function learnPointer(samples) {
  const [h, e] = GAZE_MIX[gazeMode];
  const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const learn = (headKey, eyeKey, placeKey, enough) => {
    const rows = samples.map(s => [s[headKey] * h, s[eyeKey] * e]);
    const places = samples.map(s => s[placeKey]);
    const angle = (want) => average(rows.filter((_, i) => want(places[i])).map(r => r[0] + r[1]));
    return angle(p => p > 0.6) - angle(p => p < 0.4) >= enough ? fitAxis(rows, places) : null;
  };
  const x = learn('hx', 'ex', 'px', 2.5);
  if (!x) return null;
  let y = learn('hy', 'ey', 'py', 1.5);
  if (!y) { // up and down is hard to read on some faces, so keep the rough scale and just center it
    const k = 1 / SCREEN_DEG.y;
    y = { head: k, eye: k, zero: average(samples.map(s => s.py - k * (s.hy * h + s.ey * e))) };
  }
  const place = (axis, a, b) => axis.zero + axis.head * h * a + axis.eye * e * b;
  const miss = average(samples.map(s => Math.hypot(
    place(x, s.hx, s.ex) - s.px,
    (place(y, s.hy, s.ey) - s.py) * window.innerHeight / window.innerWidth)));
  return { map: { mode: gazeMode, x, y }, miss };
}

function clearCalibTimers() {
  calibMagnetActive = false;
  if (calibIntervalId) {
    clearInterval(calibIntervalId);
    calibIntervalId = null;
  }
}

async function startCalibration(autoMode = true) {
  clearCalibTimers();
  closeGazeModal();

  const overlay = document.getElementById('calibrationOverlay');
  const container = document.getElementById('calibTargetContainer');
  const banner = document.getElementById('calibStatusBanner');
  const subText = document.getElementById('calibSubText');
  const bottomBtn = document.getElementById('bottomCaptureBtn');

  container.innerHTML = '';
  bottomBtn.style.display = 'none';
  subText.textContent = 'The first time needs internet and can take a minute.';
  banner.textContent = '⏳ Starting the camera...';
  overlay.classList.add('open');

  const modeSelect = document.getElementById('gazeModeSelect');
  if (modeSelect.value === 'off' || modeSelect.value === 'cursor') modeSelect.value = 'webcam';
  const started = await applyGazeSettings();
  if (!started || !overlay.classList.contains('open')) return;

  subText.textContent = autoMode
    ? 'Look at each character until the ring fills. You can also tap the green button while they look.'
    : 'While they look at the character, tap the green button (or press Spacebar).';
  bottomBtn.style.display = 'block';

  const steps = [
    { px: 0.50, py: 0.50, charKey: 'bluey',  bg: 'radial-gradient(circle, #e0f2fe 0%, #38bdf8 75%, #0284c7 100%)', glow: '#38bdf8', side: 0 },
    { px: 0.16, py: 0.18, charKey: 'bingo',  bg: 'radial-gradient(circle, #ffedd5 0%, #fb923c 75%, #ea580c 100%)', glow: '#fb923c', side: -1 },
    { px: 0.84, py: 0.18, charKey: 'bandit', bg: 'radial-gradient(circle, #dbeafe 0%, #3b82f6 75%, #1d4ed8 100%)', glow: '#3b82f6', side: 1 },
    { px: 0.16, py: 0.80, charKey: 'chilli', bg: 'radial-gradient(circle, #ffedd5 0%, #f97316 75%, #c2410c 100%)', glow: '#f97316', side: -1 },
    { px: 0.84, py: 0.80, charKey: 'muffin', bg: 'radial-gradient(circle, #fae8ff 0%, #c084fc 75%, #7e22ce 100%)', glow: '#c084fc', side: 1 }
  ];

  const needed = calibRelaxed ? 45 : 18;
  const circumference = 345;
  const samples = [];   // everything seen so far, with where the target was
  let stepIdx = 0;
  let current = [];     // this step only
  let middle = null;    // the angle that looks at the first, centered target
  let stepStartTime = 0;
  let captureBusy = false;

  const target = document.createElement('div');
  target.className = 'calib-single-target';
  container.appendChild(target);

  const showStep = () => {
    const s = steps[stepIdx];
    current = [];
    calibMagnetActive = false;
    stepStartTime = performance.now();
    target.classList.remove('sampling');
    target.style.left = `${s.px * 100}%`;
    target.style.top = `${s.py * 100}%`;
    target.style.background = s.bg;
    target.style.boxShadow = `0 0 34px ${s.glow}`;
    target.innerHTML = `
      <svg class="calib-progress-svg" viewBox="0 0 120 120">
        <circle class="calib-progress-bg" cx="60" cy="60" r="55"></circle>
        <circle class="calib-progress-bar" id="calibRingBar" cx="60" cy="60" r="55"></circle>
      </svg>
      <div class="calib-char-wrap">${getBlueyCharacterSVG(s.charKey)}</div>
    `;
    banner.textContent = `🐾 Step ${stepIdx + 1} of 5: Look at the character`;
  };

  const sample = () => { const { px, py } = steps[stepIdx]; current.push({ hx: gaze.hx, ex: gaze.ex, hy: gaze.hy, ey: gaze.ey, px, py }); };

  const finishStep = () => {
    if (stepIdx >= steps.length) return;
    calibMagnetActive = false;
    if (stepIdx === 0) middle = gazeAngleX();
    samples.push(...current);
    playBlueyFanfare();
    stepIdx++;
    if (stepIdx < steps.length) return showStep();

    clearCalibTimers();
    activeCalibTrigger = null;
    const learned = learnPointer(samples);
    if (!learned) {
      banner.textContent = '⚠️ The camera did not see them look left and right, so nothing was saved. Add light, move closer, or try Head tracking.';
      setTimeout(finishCalibration, 4500);
      return;
    }
    calibData = learned.map;
    saveCalibration();
    const pct = Math.max(1, Math.round(learned.miss * 100));
    banner.textContent = `🎉 Saved! The dot was off by about ${pct}% of the screen width.`;
    setTimeout(finishCalibration, 1800);
  };

  showStep();

  calibIntervalId = setInterval(() => {
    if (!autoMode || !faceDetected || captureBusy || stepIdx >= steps.length) return;
    const s = steps[stepIdx];
    const steady = gaze.jitter < (calibRelaxed ? 8 : 1.5);
    const turned = s.side === 0 || middle === null || s.side * (gazeAngleX() - middle) > 1; // at least a degree the right way

    if (performance.now() - stepStartTime > 600 && steady && turned) {
      calibMagnetActive = true;
      calibMagnetX = s.px * window.innerWidth;
      calibMagnetY = s.py * window.innerHeight;
      target.classList.add('sampling');
      sample();
    } else {
      calibMagnetActive = false;
      target.classList.remove('sampling');
      if (!calibRelaxed) current.pop();
    }

    const ringBar = document.getElementById('calibRingBar');
    if (ringBar) ringBar.style.strokeDashoffset = (circumference * (1 - Math.min(1, current.length / needed))).toFixed(1);
    if (current.length >= needed) finishStep();
  }, 33);

  // The button takes a second of looking, however far the ring had got
  const capture = () => {
    if (captureBusy || stepIdx >= steps.length) return;
    if (!faceDetected) {
      banner.textContent = '👀 The camera can\'t see a face yet. Move closer or add light, then try again.';
      return;
    }
    captureBusy = true;
    calibMagnetActive = true;
    calibMagnetX = steps[stepIdx].px * window.innerWidth;
    calibMagnetY = steps[stepIdx].py * window.innerHeight;
    target.classList.add('sampling');
    current = [];
    const timer = setInterval(() => {
      sample();
      if (current.length < 20) return;
      clearInterval(timer);
      if (overlay.classList.contains('open')) finishStep();
      captureBusy = false;
    }, 40);
  };

  target.onclick = capture;
  bottomBtn.onclick = capture;
  activeCalibTrigger = capture;
}

function resetDefaultCalibration() {
  calibData = null;
  localStorage.removeItem('vb_gaze_calib_v7');
  gaze.fresh = true;
  zeroFrames = 0;
  finishCalibration();
}

function finishCalibration() {
  clearCalibTimers();
  activeCalibTrigger = null;
  document.getElementById('calibrationOverlay').classList.remove('open');
}

// 5. Parent Edit Mode, Tile Add/Edit Modal, & Backup
function toggleEditMode() {
  editMode = !editMode;
  document.body.classList.toggle('edit-mode', editMode);
  closeTools();
  const lockBtn = document.getElementById('lockBtn');
  lockBtn.innerHTML = editMode ? '🔓 Done' : '🔒<span class="wide-label"> Hold to Unlock</span>';
  lockBtn.classList.toggle('unlocked', editMode);
  renderCategories();
  renderBoard();
}

// On a small screen the settings open as a sheet instead of a row of buttons
function openTools() {
  document.body.classList.add('tools-open');
}

function closeTools() {
  document.body.classList.remove('tools-open');
}

// Installing removes the address bar and makes this open like any other app
let installPrompt = null;
const onApple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
if (onApple && !navigator.standalone) document.documentElement.classList.add('can-install');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  document.documentElement.classList.add('can-install');
});
window.addEventListener('appinstalled', () => document.documentElement.classList.remove('can-install'));

function installApp() {
  closeTools();
  if (installPrompt) installPrompt.prompt();
  else alert('In Safari, tap the Share button, then "Add to Home Screen".');
}

// Runs fn only after the button has been held down, so a stray touch does nothing
function onHold(btn, ms, fn) {
  let timer = null;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    btn.classList.remove('holding');
  };
  btn.style.setProperty('--hold-ms', ms + 'ms');
  btn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    cancel();
    btn.classList.add('holding');
    timer = setTimeout(() => { cancel(); fn(); }, ms);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, cancel));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

function setUpLockButton() {
  const lockBtn = document.getElementById('lockBtn');
  let justUnlocked = false; // true from the unlock until the finger lifts
  onHold(lockBtn, 1500, () => {
    if (!editMode) { toggleEditMode(); justUnlocked = true; }
  });
  window.addEventListener('pointerup', () => setTimeout(() => { justUnlocked = false; }, 50));
  lockBtn.addEventListener('click', () => {
    if (justUnlocked) return;
    if (editMode) toggleEditMode(); else showToast('🔒 Hold the lock down to open settings');
  });
}

function updateIotFieldsUI() {
  const type = document.getElementById('tileIotType').value;
  document.getElementById('iotHueFields').style.display =
    (type === 'hue_light' || type === 'hue_group') ? 'flex' : 'none';
  document.getElementById('iotRokuFields').style.display =
    type === 'roku_tv' ? 'flex' : 'none';
  document.getElementById('iotWebhookFields').style.display =
    type === 'webhook' ? 'flex' : 'none';

  if (type === 'pager_urgent') {
    document.getElementById('tileSendPageCheck').checked = true;
  }

  if (type === 'hue_light' || type === 'hue_group') {
    document.getElementById('hueTargetLabel').textContent =
      type === 'hue_group' ? 'Hue Room / Group ID #' : 'Hue Light Bulb ID #';
    const cmd = document.getElementById('hueCommand').value;
    document.getElementById('hueColorRow').style.display = cmd === 'color' ? 'flex' : 'none';
  }
}

const TILE_COLORS = {
  '#22c55e': 'Green (Yes, go)', '#38bdf8': 'Blue (Needs, water)', '#eab308': 'Yellow (Food, play)',
  '#ef4444': 'Red (Stop, help)', '#a855f7': 'Purple (Shows, fun)', '#f97316': 'Orange (Smart home)', '#ec4899': 'Pink (Pager)'
};

function setTileColor(color) {
  document.getElementById('tileColor').value = color;
  const row = document.getElementById('tileSwatches');
  row.innerHTML = '';
  Object.entries(TILE_COLORS).forEach(([value, name]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.style.setProperty('--c', value);
    btn.title = name;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', name);
    btn.setAttribute('aria-checked', value === color);
    btn.onclick = () => setTileColor(value);
    row.appendChild(btn);
  });
}

// Plays the tile the way it will sound once saved
async function hearTile() {
  await stopRecording();
  const label = document.getElementById('tileLabel').value.trim();
  if (!label && !recordedAudioDataUrl) return showToast('Type a word first');
  playTileAudio({ label, audioDataUrl: recordedAudioDataUrl });
}

function openTileModal(tileToEdit = null) {
  const catSelect = document.getElementById('tileCategorySelect');
  const targetBoardSelect = document.getElementById('tileTargetBoardSelect');
  catSelect.innerHTML = '';
  targetBoardSelect.innerHTML = '<option value="">-- Stay on Current Board --</option>';

  boards.forEach(b => {
    const opt = document.createElement('option');
    opt.value = b.name;
    opt.textContent = b.name;
    catSelect.appendChild(opt);

    const jumpOpt = document.createElement('option');
    jumpOpt.value = b.name;
    jumpOpt.textContent = `📂 Switch to "${b.name}" Board`;
    targetBoardSelect.appendChild(jumpOpt);
  });

  document.getElementById('tileImage').value = '';
  document.getElementById('tileDeleteBtn').hidden = !tileToEdit;

  if (tileToEdit) {
    editingTileId = tileToEdit.id;
    document.getElementById('tileModalTitle').textContent = 'Edit Tile';
    document.getElementById('tileLabel').value = tileToEdit.label;
    catSelect.value = tileToEdit.category;
    document.getElementById('tileEmoji').value = tileToEdit.emoji || '⭐';
    setTileColor(tileToEdit.color || '#38bdf8');
    targetBoardSelect.value = tileToEdit.targetBoard || '';
    document.getElementById('tileSendPageCheck').checked = Boolean(tileToEdit.sendPage);

    const iot = tileToEdit.iotAction || { type: 'none' };
    document.getElementById('tileIotType').value = iot.type || 'none';
    document.getElementById('hueTargetId').value = iot.targetId || '1';
    document.getElementById('hueCommand').value = iot.command || 'toggle';
    document.getElementById('hueColorPreset').value = iot.colorPreset || 'warm';
    document.getElementById('hueBri').value = iot.bri || 200;
    document.getElementById('rokuCommand').value = iot.rokuCmd || 'launch/291097';
    document.getElementById('rokuCustomIp').value = iot.customIp || '';
    document.getElementById('webhookMethod').value = iot.method || 'POST';
    document.getElementById('webhookUrl').value = iot.url || '';
    document.getElementById('webhookBody').value = iot.body || '';

    currentTileImageDataUrl = tileToEdit.imageDataUrl || null;
    recordedAudioDataUrl = tileToEdit.audioDataUrl || null;
  } else {
    editingTileId = null;
    document.getElementById('tileModalTitle').textContent = 'Add Tile';
    document.getElementById('tileLabel').value = '';
    catSelect.value = currentCategory;
    document.getElementById('tileEmoji').value = '⭐';
    setTileColor('#38bdf8');
    targetBoardSelect.value = '';
    document.getElementById('tileSendPageCheck').checked = false;

    document.getElementById('tileIotType').value = 'none';
    document.getElementById('hueTargetId').value = '1';
    document.getElementById('hueCommand').value = 'toggle';
    document.getElementById('hueColorPreset').value = 'warm';
    document.getElementById('hueBri').value = 200;
    document.getElementById('rokuCommand').value = 'launch/291097';
    document.getElementById('rokuCustomIp').value = '';
    document.getElementById('webhookMethod').value = 'POST';
    document.getElementById('webhookUrl').value = '';
    document.getElementById('webhookBody').value = '';

    currentTileImageDataUrl = null;
    recordedAudioDataUrl = null;
  }

  updateIotFieldsUI();
  updateModalMediaStatus();
  // The extras stay folded away unless this tile already uses them
  document.getElementById('tileExtras').open = Boolean(tileToEdit &&
    (tileToEdit.targetBoard || tileToEdit.sendPage || (tileToEdit.iotAction?.type || 'none') !== 'none'));
  document.getElementById('tileModal').classList.add('open');
  document.querySelector('#tileModal .modal').scrollTop = 0;
}

function updateModalMediaStatus() {
  const imgStatus = document.getElementById('imgStatus');
  const preview = document.getElementById('tilePreview');
  const picked = document.getElementById('tileImage').files[0];
  if (preview.src.startsWith('blob:')) URL.revokeObjectURL(preview.src);
  preview.hidden = !picked && !currentTileImageDataUrl;
  if (preview.hidden) preview.removeAttribute('src');
  else preview.src = picked ? URL.createObjectURL(picked) : currentTileImageDataUrl;
  const clearImgBtn = document.getElementById('clearImageBtn');
  if (currentTileImageDataUrl || document.getElementById('tileImage').files.length > 0) {
    imgStatus.textContent = 'Using your photo';
    clearImgBtn.style.display = 'inline-block';
  } else {
    imgStatus.textContent = 'Using the emoji';
    clearImgBtn.style.display = 'none';
  }

  const recStatus = document.getElementById('recStatus');
  const clearAudBtn = document.getElementById('clearAudioBtn');
  if (recordedAudioDataUrl) {
    recStatus.textContent = '✅ Using your recording';
    clearAudBtn.style.display = 'inline-block';
  } else {
    recStatus.textContent = 'Using the computer voice';
    clearAudBtn.style.display = 'none';
  }
}

function clearTilePhoto() {
  currentTileImageDataUrl = null;
  document.getElementById('tileImage').value = '';
  updateModalMediaStatus();
}

function clearTileAudio() {
  recordedAudioDataUrl = null;
  updateModalMediaStatus();
}

function closeTileModal() {
  recordingFor++; // a clip still being recorded belongs to the tile that was just closed, so drop it
  stopRecording();
  stopSpeaking();
  document.getElementById('tileModal').classList.remove('open');
}

let recordingFor = 0;
let recordingDone = Promise.resolve();
let micOpening = false;

function stopRecording() {
  if (mediaRecorder?.state === 'recording') mediaRecorder.stop();
  return recordingDone;
}

async function toggleRecording() {
  const btn = document.getElementById('recordBtn');
  const status = document.getElementById('recStatus');
  if (micOpening) return;
  if (mediaRecorder?.state === 'recording') return stopRecording();

  stopSpeaking();
  const forTile = recordingFor;
  let stream;
  micOpening = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (forTile !== recordingFor) return stream.getTracks().forEach(t => t.stop()); // closed while the phone was asking
    const recorder = new MediaRecorder(stream);
    mediaRecorder = recorder;
    audioChunks = [];
    const chunks = audioChunks;
    recorder.ondataavailable = e => chunks.push(e.data);
    recordingDone = new Promise(resolve => {
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        btn.textContent = '🎙️ Record';
        btn.classList.remove('recording');
        // iPads record a different format than Chrome, so use whatever the device really made
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (forTile === recordingFor) {
            if (blob.size) recordedAudioDataUrl = reader.result;
            updateModalMediaStatus();
          }
          resolve();
        };
        reader.readAsDataURL(blob);
      };
    });
    recorder.start();
    btn.textContent = '⏹️ Stop';
    btn.classList.add('recording');
    status.textContent = 'Recording now...';
  } catch (err) {
    stream?.getTracks().forEach(t => t.stop());
    alert('VoiceBridge needs permission to use the microphone. You can allow it in the browser or phone settings.');
  } finally {
    micOpening = false;
  }
}

// Phone photos are huge. Shrinking them keeps the boards fast and the backup file small.
async function photoToDataUrl(file, maxSide = 900) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function saveNewTile() {
  const label = document.getElementById('tileLabel').value.trim();
  if (!label) {
    document.getElementById('tileLabel').focus();
    return showToast('Type a word or phrase first');
  }
  await stopRecording(); // saving in the middle of a recording keeps it

  const selectedCategory = document.getElementById('tileCategorySelect').value || currentCategory;
  const emoji = document.getElementById('tileEmoji').value.trim() || '⭐';
  const color = document.getElementById('tileColor').value;
  const targetBoard = document.getElementById('tileTargetBoardSelect').value || '';
  const sendPage = document.getElementById('tileSendPageCheck').checked;
  const imgInput = document.getElementById('tileImage');

  const iotType = document.getElementById('tileIotType').value;
  let iotAction = { type: 'none' };
  if (iotType === 'pager_urgent') {
    iotAction = { type: 'pager_urgent' };
  } else if (iotType === 'hue_light' || iotType === 'hue_group') {
    iotAction = {
      type: iotType,
      targetId: document.getElementById('hueTargetId').value.trim() || '1',
      command: document.getElementById('hueCommand').value,
      colorPreset: document.getElementById('hueColorPreset').value,
      bri: parseInt(document.getElementById('hueBri').value || '200', 10)
    };
  } else if (iotType === 'roku_tv') {
    iotAction = {
      type: 'roku_tv',
      rokuCmd: document.getElementById('rokuCommand').value,
      customIp: document.getElementById('rokuCustomIp').value.trim()
    };
  } else if (iotType === 'webhook') {
    iotAction = {
      type: 'webhook',
      method: document.getElementById('webhookMethod').value,
      url: document.getElementById('webhookUrl').value.trim(),
      body: document.getElementById('webhookBody').value.trim()
    };
  }

  let finalImageDataUrl = currentTileImageDataUrl;
  if (imgInput.files && imgInput.files[0]) {
    try {
      finalImageDataUrl = await photoToDataUrl(imgInput.files[0]);
    } catch (e) {
      return alert('That photo could not be opened. Please try a JPG or PNG.');
    }
  }

  const tileData = {
    id: editingTileId ? editingTileId : Date.now().toString(),
    order: tiles.find(t => t.id === editingTileId)?.order ?? nextTileOrder(),
    category: selectedCategory,
    label,
    emoji,
    color,
    targetBoard,
    sendPage,
    iotAction,
    imageDataUrl: finalImageDataUrl,
    audioDataUrl: recordedAudioDataUrl
  };

  try {
    await saveTileToDB(tileData);
  } catch (e) {
    return alert('This tile could not be saved. The device may be out of storage space.');
  }
  if (editingTileId) {
    const idx = tiles.findIndex(t => t.id === editingTileId);
    if (idx !== -1) tiles[idx] = tileData;
  } else {
    tiles.push(tileData);
  }
  currentCategory = selectedCategory;
  closeTileModal();
  renderCategories();
  renderBoard();
}

function openSyncModal() {
  const at = Number(localStorage.getItem('vb_last_backup'));
  document.getElementById('lastBackup').textContent = at
    ? `Last backup from this device: ${new Date(at).toLocaleDateString()}`
    : 'No backup saved from this device yet.';
  document.getElementById('syncModal').classList.add('open');
}
function closeSyncModal() {
  document.getElementById('syncModal').classList.remove('open');
}

async function exportBoardData() {
  const dataStr = JSON.stringify({ boards, tiles, smartHubConfig }, null, 2);
  const name = `voicebridge_backup_${new Date().toISOString().slice(0,10)}.json`;
  const file = new File([dataStr], name, { type: 'application/json' });
  // An app on the iPhone Home Screen cannot download files, but it can hand one to Files, Mail or AirDrop
  if (onApple && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name !== 'AbortError') showToast('⚠️ The backup could not be saved');
      return;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  localStorage.setItem('vb_last_backup', Date.now());
  openSyncModal();
}

function readBackup(text) {
  const parsed = JSON.parse(text);
  const newBoards = Array.isArray(parsed) ? DEFAULT_BOARDS : parsed.boards;
  const newTiles = Array.isArray(parsed) ? parsed : parsed.tiles;
  const boardsOk = Array.isArray(newBoards) && newBoards.length > 0 && newBoards.every(b => b && b.id && b.name);
  const tilesOk = Array.isArray(newTiles) && newTiles.length > 0 && newTiles.every(t => t && t.id && t.label && t.category);
  if (!boardsOk || !tilesOk) throw new Error('not a VoiceBridge backup');
  return { newBoards, newTiles: withTileOrder(newTiles).tiles, hub: parsed.smartHubConfig };
}

async function importBoardData(event) {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  let backup;
  try {
    backup = readBackup(await file.text());
  } catch (err) {
    input.value = '';
    return alert('That is not a VoiceBridge backup file. Nothing was changed.');
  }
  input.value = '';
  const ok = confirm(`Replace the ${tiles.length} tiles on this device with the ${backup.newTiles.length} tiles in this backup?`);
  if (!ok) return;

  try {
    await replaceAllData(backup.newBoards, backup.newTiles);
  } catch (err) {
    return alert('The backup could not be saved on this device. Your current boards were kept.');
  }
  if (backup.hub) {
    smartHubConfig = { ...smartHubConfig, ...backup.hub };
    localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
  }
  boards = [...backup.newBoards].sort((a, b) => a.order - b.order);
  tiles = backup.newTiles;
  currentCategory = boards[0].name;
  twoChoicePairIdx = 0;
  renderCategories();
  renderBoard();
  closeSyncModal();
  alert(`Restored ${boards.length} boards and ${tiles.length} tiles.`);
}

// 6. Talk Mode: you ask out loud, he answers by touching, pressing a switch, or looking.
//    Nothing here pages anyone or controls the house. It only speaks his answer.
const TALK_YES = { label: 'Yes', emoji: '✅', color: '#22c55e' };
const TALK_NO = { label: 'No', emoji: '🛑', color: '#ef4444' };
const PRACTICE = [{ label: '', emoji: '🎈', color: '#38bdf8' }, { label: '', emoji: '🐥', color: '#eab308' }];

const TALK_STYLES = {
  scan: 'one at a time',
  look: 'by looking',
  touch: 'touching a side'
};

const talkSettings = {
  style: 'scan',
  holdMs: 300,       // touch: total touch time needed. Short lifts and slips are forgiven
  scanMs: 5000,      // one at a time: how long each choice stays up
  lookMs: 1500,      // look: how much looking adds up to an answer
  swap: true,        // trade places between questions so a favorite side can't pass for a favorite thing
  readAloud: true,
  ...JSON.parse(localStorage.getItem('vb_talk_settings') || '{}')
};
const SCAN_ROUNDS = 3;
const LOOK_GIVE_UP_MS = 25000;
const PRACTICE_MS = 600;

const talk = {
  open: false,
  phase: 'closed',        // 'asking', 'answered' or 'noanswer' while open
  style: 'scan',
  practice: false,
  choices: [],
  answerIdx: -1,
  lastAnswer: null,       // what he picked the last time this same question was asked
  run: 0,                 // goes up with every question so old timers and speech stop themselves
  pointers: new Map(),
  touchMs: [0, 0],
  balance: 0,             // looking: below zero leans left, above zero leans right
  pushed: 0,              // looking: total leaning either way, to tell a clear look from a close call
  acceptAt: 0,
  litIdx: -1,
  prevLitIdx: -1,
  litAt: 0,
  lastTick: 0,
  wakeLock: null
};
let talkPicks = [];

const pause = (ms) => new Promise(r => setTimeout(r, ms));

function choiceVisual(choice, className) {
  const el = document.createElement(choice.imageDataUrl ? 'img' : 'div');
  el.className = className;
  if (choice.imageDataUrl) { el.src = choice.imageDataUrl; el.alt = ''; } else el.textContent = choice.emoji || '⭐';
  return el;
}

// ----- Setting up the question (parent) -----
function openTalkSetup() {
  talkPicks = [];
  document.getElementById('talkWord').value = '';
  document.getElementById('talkPhoto').value = '';
  updateTalkPhotoLabel();
  renderTalkPicker();
  renderTalkRecent();
  showTalkSettings();
  showTalkView('talkAsk');
  document.getElementById('talkSetup').classList.add('open');
}

// The setup is three short screens: ask, pick two, and how they answer
function showTalkView(id) {
  document.querySelectorAll('#talkSetup .talk-view').forEach(v => { v.hidden = v.id !== id; });
  document.querySelector('#talkSetup .modal').scrollTop = 0;
}

function closeTalkSetup() {
  document.getElementById('talkSetup').classList.remove('open');
}

function leaveTalk() {
  closeTalkSetup();
  look.active = false;
  if (!cameraWanted()) stopCameraStream();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

// In a phone or tablet browser, hide the address bar while he is answering
function goFullScreen(sideways) {
  const installed = ['standalone', 'fullscreen'].some(m => matchMedia(`(display-mode: ${m})`).matches);
  const phoneOrTablet = matchMedia('(pointer: coarse)').matches && !/iPad|iPhone|Macintosh/.test(navigator.userAgent);
  const ready = !installed && phoneOrTablet && document.fullscreenEnabled && !document.fullscreenElement
    ? document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    : Promise.resolve();
  ready.then(() => sideways && screen.orientation?.lock?.('landscape')).catch(() => {});
}

function toggleTalkPick(choice) {
  const at = talkPicks.indexOf(choice);
  if (at !== -1) talkPicks.splice(at, 1);
  else if (talkPicks.length < 2) talkPicks.push(choice);
  else talkPicks[1] = choice;
  renderTalkPicker();
}

function renderTalkPicker() {
  const picker = document.getElementById('talkPicker');
  picker.innerHTML = '';
  const find = document.getElementById('talkWord').value.trim().toLowerCase();
  boards.forEach(board => {
    tiles.filter(t => t.category === board.name && t.label.toLowerCase().includes(find)).forEach(tile => {
      const btn = document.createElement('button');
      btn.className = 'talk-pick' + (talkPicks.includes(tile) ? ' picked' : '');
      btn.append(choiceVisual(tile, 'talk-pick-visual'), tile.label);
      btn.onclick = () => {
        document.getElementById('talkWord').value = '';
        toggleTalkPick(tile);
      };
      picker.appendChild(btn);
    });
  });

  const slots = document.getElementById('talkSlots');
  slots.innerHTML = '';
  [0, 1].forEach(i => {
    const slot = document.createElement('button');
    slot.className = 'talk-slot';
    const choice = talkPicks[i];
    if (choice) {
      slot.classList.add('filled');
      slot.style.borderColor = choice.color;
      slot.append(choiceVisual(choice, 'talk-pick-visual'), choice.label);
      slot.onclick = () => toggleTalkPick(choice);
    } else {
      slot.textContent = i === 0 ? 'First' : 'Second';
      slot.disabled = true;
    }
    slots.appendChild(slot);
    if (i === 0) slots.append('or');
  });
  document.getElementById('talkStartBtn').disabled = talkPicks.length !== 2;
}

function updateTalkPhotoLabel() {
  const has = document.getElementById('talkPhoto').files.length > 0;
  document.getElementById('talkPhotoLabel').classList.toggle('has-photo', has);
  document.getElementById('talkPhotoText').textContent = has ? '✅ Photo' : '📷 Photo';
}

async function addTalkWord() {
  const wordInput = document.getElementById('talkWord');
  const photoInput = document.getElementById('talkPhoto');
  const label = wordInput.value.trim();
  if (!label) {
    wordInput.focus();
    return showToast('Type the word to say first');
  }
  const choice = { label, emoji: '💬', color: talkPicks.length === 0 ? '#38bdf8' : '#eab308' };
  if (photoInput.files[0]) {
    try {
      choice.imageDataUrl = await photoToDataUrl(photoInput.files[0]);
    } catch (e) {
      return showToast('⚠️ That photo could not be opened');
    }
  }
  wordInput.value = '';
  photoInput.value = '';
  updateTalkPhotoLabel();
  toggleTalkPick(choice);
}

function yesNoChoices() {
  // Use his own Yes and No tiles when they exist, so a recorded voice or photo carries over
  return [
    tiles.find(t => /^yes\b/i.test(t.label)) || TALK_YES,
    tiles.find(t => /^no\b/i.test(t.label)) || TALK_NO
  ];
}

function getTalkRecent() {
  try { return JSON.parse(localStorage.getItem('vb_talk_recent')) || []; } catch (e) { return []; }
}

function rememberTalkPair(choices) {
  if (choices.some(c => !c.id && c.imageDataUrl)) return; // one-off photos are not kept
  const pair = choices.map(c => c.id ? { id: c.id } : { label: c.label, emoji: c.emoji, color: c.color });
  const key = JSON.stringify(pair);
  const rest = getTalkRecent().filter(p => JSON.stringify(p) !== key);
  localStorage.setItem('vb_talk_recent', JSON.stringify([pair, ...rest].slice(0, 4)));
}

function renderTalkRecent() {
  const row = document.getElementById('talkRecent');
  row.innerHTML = '';
  getTalkRecent().forEach(pair => {
    const choices = pair.map(p => p.id ? tiles.find(t => t.id === p.id) : p);
    if (choices.some(c => !c)) return; // tile was deleted
    const btn = document.createElement('button');
    btn.className = 'talk-recent-btn';
    btn.textContent = `${choices[0].label} or ${choices[1].label}`;
    btn.onclick = () => startTalk(choices);
    row.appendChild(btn);
  });
  row.style.display = row.children.length ? 'flex' : 'none';
}

function saveTalkSettings() {
  talkSettings.style = document.querySelector('input[name="talkStyle"]:checked').value;
  talkSettings.holdMs = parseInt(document.getElementById('talkHoldSlider').value, 10);
  talkSettings.scanMs = parseInt(document.getElementById('talkScanSlider').value, 10);
  talkSettings.lookMs = parseInt(document.getElementById('talkLookSlider').value, 10);
  talkSettings.swap = document.getElementById('talkSwapCheck').checked;
  talkSettings.readAloud = document.getElementById('talkReadCheck').checked;
  localStorage.setItem('vb_talk_settings', JSON.stringify(talkSettings));
  showTalkSettings();
}

function showTalkSettings() {
  const seconds = (ms) => `${(ms / 1000).toFixed(1)} seconds`;
  const { style, holdMs, scanMs, lookMs, swap, readAloud } = talkSettings;
  document.querySelector(`input[name="talkStyle"][value="${style}"]`).checked = true;
  document.getElementById('talkHoldSlider').value = holdMs;
  document.getElementById('talkScanSlider').value = scanMs;
  document.getElementById('talkLookSlider').value = lookMs;
  document.getElementById('talkSwapCheck').checked = swap;
  document.getElementById('talkReadCheck').checked = readAloud;
  document.getElementById('talkHoldVal').textContent = holdMs === 0 ? 'any touch counts' : seconds(holdMs);
  document.getElementById('talkScanVal').textContent = seconds(scanMs);
  document.getElementById('talkLookVal').textContent = seconds(lookMs);
  document.getElementById('talkHoldField').hidden = style !== 'touch';
  document.getElementById('talkScanField').hidden = style !== 'scan';
  document.getElementById('talkLookField').hidden = style !== 'look';
  document.getElementById('talkStyleNow').textContent = TALK_STYLES[style];
  document.getElementById('lookTaught').textContent = look.model
    ? `Taught ${new Date(look.model.at).toLocaleDateString()}. The camera was right ${Math.round(look.model.accuracy * 100)}% of the time.`
    : 'Not taught yet. It takes about a minute.';
  document.getElementById('lookPracticeBtn').hidden = !look.model;
  if (style === 'look') loadFaceTracker().catch(() => {}); // get it ready while the question is being set up
}

// ----- Answer history: is it a choice, or just the easy side? -----
const isYesNo = (choices) => choices.map(c => c.label).sort().join('|') === 'No|Yes';
const pairOf = (choices) => choices.map(c => c.label).sort();
const samePair = (a, b) => a[0] === b[0] && a[1] === b[1];

function getTalkLog() {
  try { return JSON.parse(localStorage.getItem('vb_talk_log')) || []; } catch (e) { return []; }
}

function logTalkAnswer(i) {
  const pair = pairOf(talk.choices);
  if (isYesNo(talk.choices) || pair[0] === pair[1]) return;
  const entry = { at: Date.now(), pair, picked: talk.choices[i].label, place: i, style: talkSettings.style };
  localStorage.setItem('vb_talk_log', JSON.stringify([...getTalkLog(), entry].slice(-500)));
}

// Each thing gets the first place equally often. Yes and No never move, so they can be learned.
function placeChoices(choices) {
  if (!talkSettings.swap || isYesNo(choices)) return choices;
  const pair = pairOf(choices);
  let lead = 0; // how many more times choices[0] has been in the first place
  getTalkLog().forEach(e => {
    if (e.style !== talkSettings.style || !samePair(e.pair, pair)) return;
    const firstLabel = e.place === 0 ? e.picked : e.pair.find(l => l !== e.picked);
    lead += firstLabel === choices[0].label ? 1 : -1;
  });
  const swap = lead > 0 || (lead === 0 && Math.random() < 0.5);
  return swap ? [choices[1], choices[0]] : choices;
}

// How often luck alone would give a split at least this lopsided
function chanceOfSplit(k, n) {
  const most = Math.max(k, n - k);
  let term = Math.pow(0.5, n), sum = 0;
  for (let i = 0; i <= n; i++) {
    if (i >= most) sum += term;
    term *= (n - i) / (i + 1);
  }
  return Math.min(1, sum * 2);
}

function readChoices(entries) {
  const n = entries.length;
  const [a, b] = entries[0].pair;
  const pickedA = entries.filter(e => e.picked === a).length;
  const first = entries.filter(e => e.place === 0).length;
  const byThing = chanceOfSplit(pickedA, n) < 0.05;
  const byPlace = chanceOfSplit(first, n) < 0.05;
  const favorite = pickedA >= n - pickedA ? a : b;
  let kind, text;
  if (byThing && !byPlace) {
    kind = 'choice';
    text = `Looks like a real choice. ${favorite} keeps winning wherever it is.`;
  } else if (byPlace && !byThing) {
    kind = 'place';
    text = 'Looks like the place is deciding, not the thing. Try another way to answer.';
  } else if (n < 10) {
    kind = 'early';
    text = `Too early to tell. Ask about ${10 - n} more ${10 - n === 1 ? 'time' : 'times'}.`;
  } else {
    kind = 'unclear';
    text = 'No clear pattern. Both may be fine, or the answers may be chance.';
  }
  return { n, a, b, pickedA, pickedB: n - pickedA, first, second: n - first, kind, text };
}

function openChoiceCheck() {
  const list = document.getElementById('choiceCheckList');
  list.innerHTML = '';
  const groups = new Map();
  getTalkLog().forEach(e => {
    const key = JSON.stringify([e.pair, e.style]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });
  const places = { scan: ['Shown first', 'shown second'], look: ['Left', 'right'], touch: ['Left or top', 'right or bottom'] };
  [...groups.values()].sort((x, y) => y[y.length - 1].at - x[x.length - 1].at).forEach(all => {
    const r = readChoices(all.slice(-20));
    const style = all[0].style;
    const row = document.createElement('div');
    row.className = 'check-row ' + r.kind;
    [['b', `${r.a} or ${r.b}`],
     ['span', `Answered ${TALK_STYLES[style]}`],
     ['span', `Picked: ${r.a} ${r.pickedA}, ${r.b} ${r.pickedB}`],
     ['span', `${places[style][0]} ${r.first}, ${places[style][1]} ${r.second}`],
     ['strong', r.text]].forEach(([tag, text]) => {
      const el = document.createElement(tag);
      el.textContent = text;
      row.appendChild(el);
    });
    list.appendChild(row);
  });
  if (!list.children.length) list.textContent = 'No answers yet. Yes and No questions are not counted here.';
  document.getElementById('choiceCheck').classList.add('open');
}

function closeChoiceCheck() {
  document.getElementById('choiceCheck').classList.remove('open');
}

function clearChoiceCheck() {
  if (!confirm('Erase all saved answers?')) return;
  localStorage.removeItem('vb_talk_log');
  openChoiceCheck();
}

// ----- Look to answer: learn what "left" and "right" look like for this child -----
// A normal eye tracker waits for the eyes to hold still. This one never does: it only asks which
// way the head and eyes lean on average, and trusts whichever signal is steadiest for this child.
const look = {
  active: false,
  model: null,      // { w, b, accuracy, at }. Score is about -1 looking left and +1 looking right
  trusted: false,   // has it proved itself since the app was opened?
  missed: 0,        // questions in a row where they did not look at both choices as they appeared
  smooth: null,     // running average of the signals, so a jerk of the eyes washes out
  smoothAt: 0,
  onFrame: null,
  waiting: null     // the question to ask once teaching is done
};
try { look.model = JSON.parse(localStorage.getItem('vb_look_model')); } catch (e) {}

const LOOK_FRAMES = 45;
const LOOK_SETTLE = 6; // frames for the average to catch up with a new direction
const LOOK_STEPS = ['left', 'right', 'left', 'right'];
const lookSignals = (face) => [face.headX, face.tilt, face.irisR, face.irisL, face.lookR, face.lookL];
const LOOK_DOUBT = [1, 4, 1.5, 1.5, 1.5, 1.5]; // degrees of doubt each keeps, however steady it seemed while teaching

function followLook(face, now) {
  const next = lookSignals(face);
  const a = look.smooth ? 1 - Math.exp(-Math.min(200, now - look.smoothAt) / 250) : 1;
  look.smooth = look.smooth ? look.smooth.map((v, i) => v + (next[i] - v) * a) : next;
  look.smoothAt = now;
  look.onFrame?.(now);
}

function fitLook(leftRows, rightRows) {
  const stats = (rows) => rows[0].map((_, i) => {
    const mean = rows.reduce((sum, r) => sum + r[i], 0) / rows.length;
    return { mean, spread: rows.reduce((sum, r) => sum + (r[i] - mean) ** 2, 0) / rows.length };
  });
  const L = stats(leftRows), R = stats(rightRows);
  const w = L.map((l, i) => (R[i].mean - l.mean) / ((l.spread + R[i].spread) / 2 + LOOK_DOUBT[i] ** 2));
  const total = (side) => side.reduce((sum, s, i) => sum + s.mean * w[i], 0);
  const half = (total(R) - total(L)) / 2;
  if (half < 1e-6) return null;
  return { w: w.map(v => v / half), b: (total(L) + total(R)) / 2 / half };
}

const scoreLook = (model, row) => row.reduce((sum, v, i) => sum + v * model.w[i], 0) - model.b;

// Learns from all four looks. The accuracy comes from testing each half on the other half.
function learnLook([L1, R1, L2, R2]) {
  const share = (model, left, right) => {
    if (!model) return 0.5;
    const l = left.filter(r => scoreLook(model, r) < 0).length / left.length;
    const r = right.filter(q => scoreLook(model, q) > 0).length / right.length;
    return (l + r) / 2;
  };
  const accuracy = (share(fitLook(L1, R1), L2, R2) + share(fitLook(L2, R2), L1, R1)) / 2;
  const model = fitLook([...L1, ...L2], [...R1, ...R2]);
  return { model: model && { ...model, accuracy, at: Date.now() }, accuracy };
}

function saveLookModel() {
  localStorage.setItem('vb_look_model', JSON.stringify(look.model));
}

// seen: averaged signals while only the left choice was up, and while only the right one was.
// If they looked at both, the middle is set again, so moving the child or the device does not matter.
function recenterLook([left, right]) {
  const average = (rows) => rows.reduce((sum, r) => sum + scoreLook(look.model, r), 0) / rows.length;
  const l = average(left), r = average(right), apart = (r - l) / 2; // about 1 when they looked at each
  const saw = left.length > 5 && right.length > 5 && apart > 0.5 && apart < 2.5;
  look.missed = saw ? 0 : look.missed + 1;
  if (saw) {
    look.model.b += (l + r) / 2 * (look.trusted ? 0.8 : 1);
    look.trusted = true;
    saveLookModel();
  }
  return saw;
}

// Which way are they leaning right now? -1 is clearly left, 1 is clearly right, 0 is neither
function lookPush(now) {
  if (!look.smooth || now - lastFaceSeenAt > FACE_LOST_MS) return 0;
  const score = scoreLook(look.model, look.smooth), size = Math.abs(score);
  if (size > 3.5) return 0; // far past either side, so they are looking away from the screen
  return Math.sign(score) * Math.max(0, Math.min(1, (size - 0.25) / 0.5));
}

// ----- Teaching the camera -----
async function openLookTeach(choices = null) {
  goFullScreen(true);
  closeTalkSetup();
  look.waiting = choices;
  look.active = true;
  look.onFrame = null;
  document.getElementById('lookTeach').classList.add('open');
  document.body.classList.add('look-teaching');
  showLookPart('lookStep');
  setLookText('Starting the camera...', 'The first time needs internet and can take a minute.');
  document.getElementById('lookView').textContent = '';
  document.getElementById('lookHoldBtn').disabled = true;
  document.getElementById('lookStar').style.display = 'none';
  startGazeLoop();
  const started = await initMediaPipeCamera();
  if (!document.getElementById('lookTeach').classList.contains('open')) return;
  if (!started) return closeLookTeach();
  startLookSteps();
}

function setLookText(title, hint) {
  document.getElementById('lookTitle').textContent = title;
  document.getElementById('lookHint').textContent = hint;
}

function showLookPart(id) {
  ['lookStep', 'lookResult'].forEach(part => { document.getElementById(part).hidden = part !== id; });
}

function startLookSteps() {
  const passes = LOOK_STEPS.map(() => []);
  const btn = document.getElementById('lookHoldBtn');
  const star = document.getElementById('lookStar');
  let step = 0;
  let holding = false;
  let settle = 0;
  showLookPart('lookStep');

  const showStep = () => {
    const sideways = window.innerHeight > window.innerWidth ? 'Turn the device sideways first. ' : '';
    setLookText(`Step ${step + 1} of 4: get them to look at the star`,
      `${sideways}A favorite toy next to it helps, and turning the head counts. Hold the button only while they look.`);
    star.className = LOOK_STEPS[step];
    star.style.display = 'block';
    btn.disabled = false;
    btn.style.setProperty('--fill', 0);
    playChime(LOOK_STEPS[step] === 'left' ? 523 : 659);
  };

  btn.onpointerdown = (e) => {
    e.preventDefault();
    holding = true;
    settle = LOOK_SETTLE;
    look.smooth = null;
  };
  btn.onpointerup = btn.onpointerleave = btn.onpointercancel = () => { holding = false; };
  btn.oncontextmenu = (e) => e.preventDefault();

  look.onFrame = () => {
    if (!holding || step >= 4 || settle-- > 0) return;
    passes[step].push(look.smooth);
    btn.style.setProperty('--fill', Math.min(100, passes[step].length / LOOK_FRAMES * 100));
    if (passes[step].length < LOOK_FRAMES) return;
    holding = false;
    step++;
    if (step < 4) showStep(); else finishLookTeach(passes);
  };
  showStep();
}

function finishLookTeach(passes) {
  const { model, accuracy } = learnLook(passes);
  const usable = Boolean(model) && accuracy >= 0.7;
  look.onFrame = null;
  if (usable) {
    look.model = model;
    look.trusted = true;
    look.missed = 0;
    saveLookModel();
  }
  playChime(784);
  document.getElementById('lookStar').style.display = 'none';
  document.getElementById('lookView').textContent = '';
  showLookPart('lookResult');
  const pct = Math.round(accuracy * 100);
  const [title, hint] = accuracy >= 0.85
    ? [`The camera can read them well (${pct}% right)`, 'It re-centers itself on every question, so small moves are fine.']
    : usable
      ? [`The camera can partly read them (${pct}% right)`, 'Worth trying, but ask twice before trusting an answer. More light, or sitting closer, usually helps.']
      : [`The camera can't read them yet (${pct}% right, and guessing gets 50%)`, 'That is the camera\'s limit, not your child\'s. Try more light on the face, sit closer, or answer one at a time instead.'];
  setLookText(title, hint);
  document.getElementById('lookUseBtn').hidden = !usable;
  document.getElementById('lookTryBtn').hidden = !usable;
}

function closeLookTeach() {
  look.onFrame = null;
  document.getElementById('lookTeach').classList.remove('open');
  document.body.classList.remove('look-teaching');
  openTalkSetup();
}

function useLookTeach() {
  const choices = look.waiting;
  closeLookTeach();
  if (choices) startTalk(choices);
}

// Shows whose face is being followed, and what would help the camera see it better
let lookViewAt = 0;
const viewSample = document.createElement('canvas');
viewSample.width = 48;
viewSample.height = 36;

function showCameraView(face, video, now) {
  const boxEl = document.getElementById('faceBox');
  boxEl.hidden = !face;
  if (face) {
    // The preview is mirrored and cropped to fill its frame
    const frame = document.getElementById('camPreviewBox');
    const vw = video.videoWidth || 4, vh = video.videoHeight || 3;
    const scale = Math.max(frame.clientWidth / vw, frame.clientHeight / vh);
    const w = vw * scale, h = vh * scale;
    const { left, right, top, bottom } = face.box;
    boxEl.style.width = `${(right - left) * w}px`;
    boxEl.style.height = `${(bottom - top) * h}px`;
    boxEl.style.left = `${frame.clientWidth - (right * w - (w - frame.clientWidth) / 2)}px`;
    boxEl.style.top = `${top * h - (h - frame.clientHeight) / 2}px`;
  }
  if (now - lookViewAt < 500 || document.getElementById('lookStep').hidden) return;
  lookViewAt = now;
  document.getElementById('lookView').textContent = cameraAdvice(face, video);
}

function cameraAdvice(face, video) {
  if (!face) return '🔍 Looking for a face';
  if (face.size < 0.08) return '↔️ Move closer to the camera';
  const { left, right, top, bottom } = face.box;
  if (left < 0.01 || right > 0.99 || top < 0.01 || bottom > 0.99) return '🎯 Get the whole face in the picture';
  const ctx = viewSample.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, 48, 36);
  const light = (x, y, w, h) => {
    const d = ctx.getImageData(Math.floor(x * 48), Math.floor(y * 36), Math.max(1, Math.round(w * 48)), Math.max(1, Math.round(h * 36))).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    return sum / (d.length / 4);
  };
  const onFace = light(left, top, right - left, bottom - top);
  if (onFace < 70) return light(0, 0, 1, 1) - onFace > 40 ? '💡 The light is behind them. Turn so it shines on the face' : '💡 Add light on the face';
  return '✅ Good view. The box should be on your child';
}

// ----- Asking (child) -----
async function startTalk(choices) {
  document.activeElement?.blur();
  const looking = talkSettings.style === 'look';
  if (looking && !look.model) return openLookTeach(choices);
  goFullScreen(looking);
  if (looking) {
    look.active = true;
    startGazeLoop();
    if (!(await initMediaPipeCamera())) return;
  }
  if (!isYesNo(choices)) rememberTalkPair(choices);
  talk.practice = false;
  talk.choices = choices;
  openTalkScreen();
}

// Whatever they look at pops and chimes. No right answer, just "looking makes things happen".
async function startPractice() {
  goFullScreen(true);
  look.active = true;
  startGazeLoop();
  if (!(await initMediaPipeCamera())) return;
  if (document.getElementById('lookTeach').classList.contains('open')) closeLookTeach();
  talk.practice = true;
  talk.choices = PRACTICE;
  openTalkScreen();
}

function openTalkScreen() {
  closeTalkSetup();
  talk.open = true;
  talk.lastAnswer = null;
  document.getElementById('talkScreen').classList.add('open');
  document.getElementById('talkDoneBtn').textContent = talk.practice ? 'Hold: done' : 'Hold: new question';
  navigator.wakeLock?.request('screen').then(l => { talk.wakeLock = l; }).catch(() => {});
  askTalk();
}

function setTalkNote(text) {
  const note = document.getElementById('talkNote');
  if (note.textContent !== text) note.textContent = text;
}

function askTalk() {
  const run = ++talk.run;
  const style = talk.practice ? 'look' : talkSettings.style;
  if (!talk.practice) talk.choices = placeChoices(talk.choices);
  talk.style = style;
  talk.phase = 'asking';
  talk.pointers.clear();
  talk.touchMs = [0, 0];
  talk.balance = talk.pushed = 0;
  talk.litIdx = talk.prevLitIdx = -1;
  talk.acceptAt = style === 'look' ? Infinity : performance.now() + 500;
  restAfterScreenChange();
  setTalkNote('');

  const box = document.getElementById('talkChoices');
  box.className = style;
  box.innerHTML = '';
  talk.choices.forEach((choice, i) => {
    const el = document.createElement('div');
    el.className = 'talk-choice' + (style === 'touch' ? ' dwell-target' : '');
    el.dataset.dwellKey = `talk:${run}:${i}`;
    el.onDwell = () => talkSelect(i);
    el.style.setProperty('--choice-color', choice.color || '#38bdf8');
    el.append(choiceVisual(choice, 'talk-choice-visual'));
    if (choice.label) {
      const label = document.createElement('div');
      label.className = 'talk-choice-label';
      label.textContent = choice.label;
      el.append(label);
    }
    box.appendChild(el);
  });
  document.getElementById('talkScreen').classList.remove('answered');

  if (style === 'scan') return runTalkScan(run);
  if (style === 'look') startLooking(run);
  else if (talkSettings.readAloud) readTalkChoices(run);
  talk.lastTick = performance.now();
  requestAnimationFrame(() => talkTick(run));
}

const talkIsAsking = (run) => talk.open && talk.run === run && talk.phase === 'asking';

async function startLooking(run) {
  look.onFrame = null;
  if (!talk.practice) {
    const sure = await showEachAlone(run);
    if (!talkIsAsking(run)) return;
    if (!sure) return talkNoAnswer('The camera can\'t tell where they are looking.', true);
    lightTalkChoice(-1);
    document.getElementById('talkChoices').classList.remove('alone');
  }
  talk.acceptAt = performance.now() + 500;
}

// Each choice comes up by itself first. The eyes go to the only thing on the screen, which shows the
// app what left and right look like right now. It never guesses: if it can't tell the two apart, it says so.
async function showEachAlone(run) {
  document.getElementById('talkChoices').classList.add('alone');
  for (let round = 0; round < (look.trusted ? 1 : 3); round++) {
    const seen = [[], []];
    look.smooth = null;
    lightTalkChoice(-1);
    await pause(300);
    for (const i of Math.random() < 0.5 ? [0, 1] : [1, 0]) {
      if (!talkIsAsking(run)) return false;
      lightTalkChoice(i);
      const from = performance.now() + 650; // time for the eyes to get there
      look.onFrame = (now) => { if (now > from) seen[i].push(look.smooth); };
      await Promise.all([talkSettings.readAloud ? playTileAudio(talk.choices[i]) : null, pause(1600)]);
      look.onFrame = null;
    }
    if (!talkIsAsking(run)) return false;
    if (recenterLook(seen)) return true;
  }
  return look.trusted; // already proved itself today, so one distracted moment is fine
}

function lightTalkChoice(i) {
  if (talk.litIdx >= 0) talk.prevLitIdx = talk.litIdx;
  talk.litIdx = i;
  talk.litAt = performance.now();
  document.querySelectorAll('.talk-choice').forEach((el, n) => el.classList.toggle('lit', n === i));
}

async function readTalkChoices(run) {
  await pause(350);
  for (let i = 0; i < talk.choices.length; i++) {
    if (!talkIsAsking(run)) return;
    lightTalkChoice(i);
    await playTileAudio(talk.choices[i]);
    await pause(350);
  }
  if (talkIsAsking(run)) lightTalkChoice(-1);
}

// Only one choice is on the screen at a time, so there is nothing to aim at.
// Any touch anywhere, or a switch by his head, knee or foot, picks it.
async function runTalkScan(run) {
  await pause(500);
  for (let turn = 0; turn < SCAN_ROUNDS * talk.choices.length; turn++) {
    if (!talkIsAsking(run)) return;
    const i = turn % talk.choices.length;
    lightTalkChoice(i);
    await Promise.all([talkSettings.readAloud ? playTileAudio(talk.choices[i]) : null, pause(talkSettings.scanMs)]);
    if (!talkIsAsking(run)) return;
    lightTalkChoice(-1); // a short blank so the change is easy to notice
    await pause(500);
  }
  if (talkIsAsking(run)) talkNoAnswer();
}

function talkScanPress() {
  const now = performance.now();
  if (talk.phase !== 'asking' || now < talk.acceptAt) return;
  // Nobody reacts in under 0.3 seconds, so a press in the blank or right after it was meant for the one before
  const late = talk.litIdx < 0 || now - talk.litAt < 300;
  const i = late && talk.prevLitIdx >= 0 ? talk.prevLitIdx : talk.litIdx;
  if (i >= 0) talkSelect(i);
}

function talkNoAnswer(text = 'No answer this time. That\'s okay.', offerTeach = false) {
  talk.phase = 'noanswer';
  look.onFrame = null;
  setTalkNote('');
  const box = document.getElementById('talkChoices');
  box.className = 'none';
  box.textContent = text;
  if (offerTeach) {
    const btn = document.createElement('button');
    btn.className = 'action-btn btn-speak';
    btn.textContent = 'Teach the camera again';
    btn.onclick = () => { const choices = talk.choices; closeTalk(); openLookTeach(choices); };
    box.append(btn);
  }
  document.getElementById('talkScreen').classList.add('answered');
}

function talkSideAt(x, y) {
  return [...document.querySelectorAll('.talk-choice')].findIndex(el => {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
}

function talkTick(run) {
  if (!talkIsAsking(run)) return;
  const now = performance.now();
  const dt = Math.min(100, now - talk.lastTick);
  talk.lastTick = now;
  if (talk.style === 'look') setTalkNote(now - lastFaceSeenAt < FACE_LOST_MS ? '👀 Watching' : '🔍 Can\'t see the face');

  if (now > talk.acceptAt) {
    if (talk.style === 'look') lookTick(now, dt); else touchTick(dt);
  }
  requestAnimationFrame(() => talkTick(run));
}

// Touch time adds up per side and drains slowly, so bouncing, sliding or lifting for a moment is fine
function touchTick(dt) {
  const touched = [false, false];
  talk.pointers.forEach(p => {
    const side = talkSideAt(p.x, p.y);
    if (side !== -1) touched[side] = true;
  });
  const els = document.querySelectorAll('.talk-choice');
  for (let i = 0; i < 2; i++) {
    const before = talk.touchMs[i];
    talk.touchMs[i] = Math.max(0, before + (touched[i] ? dt : -dt * 0.35));
    if (before > 0 || talk.touchMs[i] > 0) {
      els[i].style.setProperty('--dwell', Math.min(100, talk.touchMs[i] / Math.max(1, talkSettings.holdMs) * 100));
    }
    if (touched[i] && talk.touchMs[i] >= talkSettings.holdMs) return talkSelect(i);
  }
}

// Looking is a tug-of-war. Eyes that swing back and forth cancel out, and only a steady lean wins.
function lookTick(now, dt) {
  const push = lookPush(now);
  if (push) talk.balance += push * dt;
  else talk.balance -= Math.sign(talk.balance) * Math.min(Math.abs(talk.balance), dt * 0.2);
  talk.pushed += Math.abs(push) * dt;

  const needed = talk.practice ? PRACTICE_MS : talkSettings.lookMs;
  const side = talk.balance > 0 ? 1 : 0;
  const share = Math.min(1, Math.abs(talk.balance) / needed);
  document.querySelectorAll('.talk-choice').forEach((el, i) => el.style.setProperty('--dwell', i === side ? share * 100 : 0));

  if (share >= 1) return talk.practice ? popPractice(side) : talkSelect(side);
  if (!talk.practice && now - talk.acceptAt > LOOK_GIVE_UP_MS) talkNoAnswer();
}

function popPractice(i) {
  talk.balance = 0;
  talk.acceptAt = performance.now() + 1100;
  const el = document.querySelectorAll('.talk-choice')[i];
  el.style.setProperty('--dwell', 0);
  el.classList.add('popped');
  setTimeout(() => el.classList.remove('popped'), 900);
  playChime(i ? 880 : 660);
}

function talkSelect(i) {
  if (!talk.open || talk.phase !== 'asking') return;
  talk.phase = 'answered';
  talk.acceptAt = performance.now() + 1500;
  talk.answerIdx = i;
  look.onFrame = null;
  logTalkAnswer(i);
  document.querySelectorAll('.talk-choice').forEach((el, n) => {
    el.classList.remove('lit', 'dwell-target');
    el.classList.toggle('chosen', n === i);
    el.style.setProperty('--dwell', 0);
  });
  document.getElementById('talkScreen').classList.add('answered');
  setTalkNote(answerNote(talk.choices[i].label));
  talk.lastAnswer = talk.choices[i].label;
  playTileAudio(talk.choices[i]);
}

// A quiet line for the parent: how far to trust this answer
function answerNote(label) {
  if (talk.lastAnswer) return label === talk.lastAnswer ? '✅ Same answer twice' : 'Different answer this time';
  if (talk.style !== 'look') return '';
  if (look.missed >= 3) return 'The camera may have lost track. Teach it again soon';
  const clear = Math.abs(talk.balance) / talk.pushed > 0.8 && look.missed === 0;
  return clear ? '👀 Clear look' : 'Close call. Ask again to be sure';
}

function repeatTalkAnswer() {
  if (talk.phase !== 'answered' || performance.now() < talk.acceptAt) return;
  talk.acceptAt = performance.now() + 1500;
  playTileAudio(talk.choices[talk.answerIdx]);
}

function closeTalk() {
  talk.open = false;
  talk.phase = 'closed';
  talk.practice = false;
  talk.run++;
  look.onFrame = null;
  stopSpeaking();
  talk.wakeLock?.release().catch(() => {});
  talk.wakeLock = null;
  document.getElementById('talkScreen').classList.remove('open', 'answered');
  document.getElementById('talkChoices').className = '';
  restAfterScreenChange();
  openTalkSetup();
}

function setUpTalk() {
  const screenEl = document.getElementById('talkScreen');

  screenEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    if (talk.phase === 'answered') return repeatTalkAnswer();
    if (talk.style === 'scan') return talkScanPress();
    if (talk.style === 'look') return; // a swinging arm must not answer for his eyes
    talk.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  screenEl.addEventListener('pointermove', (e) => {
    const p = talk.pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
  });
  ['pointerup', 'pointercancel'].forEach(ev =>
    window.addEventListener(ev, (e) => talk.pointers.delete(e.pointerId)));
  screenEl.addEventListener('contextmenu', (e) => e.preventDefault());

  // Bluetooth switches show up as a keyboard pressing Space or Enter
  window.addEventListener('keydown', (e) => {
    if (!talk.open || (e.code !== 'Space' && e.code !== 'Enter')) return;
    e.preventDefault();
    if (e.repeat) return;
    if (talk.phase === 'answered') repeatTalkAnswer();
    else if (talk.style === 'scan') talkScanPress();
  });

  onHold(document.getElementById('talkAgainBtn'), 700, askTalk);
  onHold(document.getElementById('talkDoneBtn'), 700, closeTalk);
  document.getElementById('talkWord').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addTalkWord(); }
  });
}

// 7. The phone's Back button or swipe closes whatever is open. It never drops him out of the app by accident.
function closeTopThing() {
  const isOpen = (id) => document.getElementById(id).classList.contains('open');
  if (isOpen('calibrationOverlay')) return finishCalibration();
  if (isOpen('lookTeach')) return closeLookTeach();
  if (talk.open) return; // he is answering, so a stray swipe does nothing
  if (isOpen('choiceCheck')) return closeChoiceCheck();
  if (isOpen('talkSetup')) return document.getElementById('talkAsk').hidden ? showTalkView('talkAsk') : leaveTalk();
  if (isOpen('tileModal')) return closeTileModal();
  if (isOpen('smartHubModal')) return closeSmartHubModal();
  if (isOpen('boardModal')) return closeBoardModal();
  if (isOpen('voiceModal')) return closeVoiceModal();
  if (isOpen('gazeModal')) return closeGazeModal();
  if (isOpen('syncModal')) return closeSyncModal();
  if (document.body.classList.contains('tools-open')) return closeTools();
  if (movingTileId) return cancelMove();
  showToast('Go back once more to leave');
}

function setUpBackButton() {
  let guarded = false; // one spare step in the page history for Back to use up
  window.addEventListener('pointerup', () => {
    if (guarded) return;
    history.pushState(null, '');
    guarded = true;
  }, true);
  window.addEventListener('popstate', () => {
    guarded = false;
    closeTopThing();
  });
}

// Boot Application
window.addEventListener('DOMContentLoaded', async () => {
  await initDB();
  await loadDataFromDB();
  applyTileSize();
  applyTwoChoiceState();
  applySentenceBarState();
  setUpLockButton();
  setUpTalk();
  setUpForgivingTouch();
  applyStayAwake();
  new ResizeObserver(() => fitBoard()).observe(document.getElementById('boardGrid')); // turning the phone, or the address bar sliding away
  setUpBackButton();
  renderCategories();
  renderBoard();
  loadGazeSettings();
  // Ask the browser not to clear his boards when the device runs low on space
  navigator.storage?.persist?.();
});