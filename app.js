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
  { name: 'Standard', min: '160px', height: '154px', emoji: '3.3rem', font: '1.25rem' },
  { name: 'Large',    min: '240px', height: '195px', emoji: '4.3rem', font: '1.55rem' },
  { name: 'Compact',  min: '120px', height: '120px', emoji: '2.4rem', font: '1.0rem' }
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
let ignoreTapsUntil = 0;

let faceLandmarker = null;
let mpLoading = false;
let camStream = null;
let lastVideoTime = -1;
let latestFeatX = 0;
let latestFeatY = 0;
let smoothFeatX = 0;
let smoothFeatY = 0;
let featVelocity = 0;
let faceDetected = false;
let initialZeroFrames = 0;
let activeCalibTrigger = null;
let calibIntervalId = null;
let calibRelaxed = true;     // true = accept unsteady eyes, take more samples

let calibData = {
  calibrated: false,
  centerX: 0,
  centerY: 0,
  leftDeltaX: -0.055,
  rightDeltaX: 0.055,
  upDeltaY: -0.040,
  downDeltaY: 0.040,
  pts: null
};

try {
  const savedCalib = localStorage.getItem('vb_gaze_calib_v5');
  if (savedCalib) calibData = JSON.parse(savedCalib);
} catch (e) {}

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

function playChime(freq = 660) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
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
}

function applyTileSize() {
  const p = SIZE_PRESETS[currentSizeIdx];
  document.documentElement.style.setProperty('--tile-min', p.min);
  document.documentElement.style.setProperty('--tile-height', p.height);
  document.documentElement.style.setProperty('--tile-emoji', p.emoji);
  document.documentElement.style.setProperty('--tile-font', p.font);
}

function cycleTileSize() {
  currentSizeIdx = (currentSizeIdx + 1) % SIZE_PRESETS.length;
  localStorage.setItem('vb_size_idx', currentSizeIdx);
  applyTileSize();
}

// 2. Render Dynamic Boards & Tiles
function renderCategories() {
  const bar = document.getElementById('categoryBar');
  bar.innerHTML = '';

  const homeBoardName = boards[0]?.name || 'Core Needs';

  if (currentCategory !== homeBoardName) {
    const homeBtn = document.createElement('button');
    homeBtn.className = 'home-jump-btn visible dwell-target';
    homeBtn.innerHTML = '⬅️ 🏠 Core';
    homeBtn.dataset.dwellKey = 'home';
    homeBtn.onclick = () => {
      currentCategory = homeBoardName;
      twoChoicePairIdx = 0;
      renderCategories();
      renderBoard();
    };
    bar.appendChild(homeBtn);
  }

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
    editBtn.onclick = async (e) => {
      e.stopPropagation();
      const newName = prompt('Rename Board:', board.name);
      if (!newName || !newName.trim() || newName.trim() === board.name) return;
      const cleanName = newName.trim();
      if (boards.some(b => b.id !== board.id && b.name.toLowerCase() === cleanName.toLowerCase())) {
        return alert('Another board already has that name.');
      }
      const oldName = board.name;
      board.name = cleanName;
      await renameBoardInDB(board, oldName, cleanName);
      if (currentCategory === oldName) currentCategory = cleanName;
      renderCategories();
      renderBoard();
    };
    btn.appendChild(editBtn);

    if (boards.length > 1) {
      const del = document.createElement('span');
      del.className = 'cat-icon-btn cat-del-btn';
      del.textContent = '✕';
      del.onclick = async (e) => {
        e.stopPropagation();
        if (confirm(`Delete board "${board.name}" and all tiles inside it?`)) {
          await deleteBoardFromDB(board.id, board.name);
          boards = boards.filter(b => b.id !== board.id);
          tiles = tiles.filter(t => t.category !== board.name);
          if (currentCategory === board.name) {
            currentCategory = boards[0].name;
          }
          twoChoicePairIdx = 0;
          renderCategories();
          renderBoard();
        }
      };
      btn.appendChild(del);
    }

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
  addBoardBtn.onclick = async () => {
    const name = prompt('Enter a name for the new Board:');
    if (!name || !name.trim()) return;
    const cleanName = name.trim();
    if (boards.some(b => b.name.toLowerCase() === cleanName.toLowerCase())) {
      return alert('A board with that name already exists.');
    }
    const newBoard = {
      id: 'b_' + Date.now(),
      name: cleanName,
      order: boards.length + 1
    };
    boards.push(newBoard);
    await saveBoardToDB(newBoard);
    currentCategory = cleanName;
    twoChoicePairIdx = 0;
    renderCategories();
    renderBoard();
  };
  bar.appendChild(addBoardBtn);
}

let lastScreenKey = '';

// New tiles just appeared under his finger or gaze, so give him a moment before anything counts
function restAfterScreenChange() {
  dwellProgress.clear();
  dwellPauseUntil = performance.now() + 1500;
  ignoreTapsUntil = performance.now() + 600;
}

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

    const editBtn = document.createElement('button');
    editBtn.className = 'tile-badge edit-badge';
    editBtn.textContent = '✏️';
    editBtn.onclick = (e) => {
      e.stopPropagation();
      openTileModal(tile);
    };
    card.appendChild(editBtn);

    const delBtn = document.createElement('button');
    delBtn.className = 'tile-badge delete-badge';
    delBtn.textContent = '✕';
    delBtn.onclick = async (e) => {
      e.stopPropagation();
      if (confirm(`Delete "${tile.label}"?`)) {
        tiles = tiles.filter(item => item.id !== tile.id);
        await deleteTileFromDB(tile.id);
        renderBoard();
      }
    };
    card.appendChild(delBtn);

    if (tile.imageDataUrl) {
      const img = document.createElement('img');
      img.src = tile.imageDataUrl;
      img.className = 'tile-visual';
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
        jumpPill.textContent = `📂 ➔ ${tile.targetBoard}`;
        metaRow.appendChild(jumpPill);
      }
      if (hasPage) {
        const pagePill = document.createElement('span');
        pagePill.className = 'tile-pill pill-page';
        pagePill.textContent = '📲 Pager';
        metaRow.appendChild(pagePill);
      }
      if (hasIot && tile.iotAction.type !== 'pager_urgent') {
        const iotPill = document.createElement('span');
        iotPill.className = 'tile-pill pill-iot';
        const iotIcon = tile.iotAction.type.startsWith('hue') ? '💡 Hue' :
                        tile.iotAction.type === 'roku_tv' ? '📺 TV' : '⚡ Smart';
        iotPill.textContent = iotIcon;
        metaRow.appendChild(iotPill);
      }
      card.appendChild(metaRow);
    }

    card.onclick = () => {
      if (performance.now() < ignoreTapsUntil) return;
      ignoreTapsUntil = performance.now() + 700; // one shaky press = one word
      handleTileTap(tile, card);
    };
    grid.appendChild(card);
  });

  if (editMode) {
    const addCard = document.createElement('div');
    addCard.className = 'tile add-tile-card';
    addCard.innerHTML = `<div class="tile-visual">➕</div><div class="tile-label">Add Tile</div>`;
    addCard.onclick = () => openTileModal(null);
    grid.appendChild(addCard);
  }
}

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

function speakText(text) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    // Some voices read "/" out loud as "slash"
    const utter = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', '));
    utter.rate = 0.95;
    const giveUp = setTimeout(resolve, 1500 + text.length * 120);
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
    showToast('⚠️ Set your Pager Channel in 💡 Smart Home & Pager!', 3000);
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
      statusEl.textContent = `✅ Found Hue Bridge at ${data[0].internalipaddress}! Now press the physical button on top of your Hue Bridge and click Pair.`;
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
      statusEl.innerHTML = `<span style="color:#fde047;">👉 Press the physical link button on top of your Philips Hue Bridge right now, then click Pair again within 30 seconds!</span>`;
    } else if (Array.isArray(data) && data[0]?.success?.username) {
      const username = data[0].success.username;
      document.getElementById('hubHueKey').value = username;
      smartHubConfig.hueIp = ip;
      smartHubConfig.hueKey = username;
      localStorage.setItem('vb_smart_hub', JSON.stringify(smartHubConfig));
      statusEl.innerHTML = `<span style="color:#22c55e;">🎉 Paired Successfully! Key saved. Click "📋 View Light IDs" to see your bulb numbers.</span>`;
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
}

async function speakStrip() {
  for (const item of [...stripItems]) {
    await playTileAudio(item);
    await new Promise(r => setTimeout(r, 150));
  }
}

function clearStrip() {
  stripItems = [];
  renderStrip();
}

// 4. Eye-Gaze Engine (With 2-Choice Left/Right Axis Lock Assist!)
function openGazeModal() {
  document.getElementById('gazeModal').classList.add('open');
}
function closeGazeModal() {
  document.getElementById('gazeModal').classList.remove('open');
}

function saveGazeSettings() {
  localStorage.setItem('vb_gaze_settings', JSON.stringify({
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
  document.getElementById('invertXCheck').checked = invertX = Boolean(g.invertX);
  document.getElementById('invertYCheck').checked = invertY = Boolean(g.invertY);
  if (g.gazeMode !== 'off') applyGazeSettings();
}

// Flipping an axis mirrors the camera signal, so the saved center has to be mirrored with it
function setInvert(newX, newY) {
  if (newX !== invertX) {
    calibData.centerX = -calibData.centerX;
    [calibData.leftDeltaX, calibData.rightDeltaX] = [-calibData.rightDeltaX, -calibData.leftDeltaX];
    smoothFeatX = -smoothFeatX;
  }
  if (newY !== invertY) {
    calibData.centerY = -calibData.centerY;
    [calibData.upDeltaY, calibData.downDeltaY] = [-calibData.downDeltaY, -calibData.upDeltaY];
    smoothFeatY = -smoothFeatY;
  }
  if ((newX !== invertX || newY !== invertY) && calibData.calibrated) {
    localStorage.setItem('vb_gaze_calib_v5', JSON.stringify(calibData));
  }
  invertX = newX;
  invertY = newY;
}

async function applyGazeSettings() {
  gazeMode = document.getElementById('gazeModeSelect').value;
  snapStrength = document.getElementById('snapSelect').value;
  const camPreview = document.getElementById('camPreviewSelect').value;
  dwellThresholdMs = parseInt(document.getElementById('dwellTimeSlider').value, 10);
  gazeSensX = parseInt(document.getElementById('sensXSlider').value, 10);
  gazeSensY = parseInt(document.getElementById('sensYSlider').value, 10);
  filterStabilization = parseInt(document.getElementById('smoothingSlider').value, 10);
  calibRelaxed = document.getElementById('calibSteadySelect').value === 'relaxed';
  setInvert(document.getElementById('invertXCheck').checked, document.getElementById('invertYCheck').checked);
  saveGazeSettings();

  document.body.classList.toggle('hide-cam-preview', camPreview === 'hidden');
  const gazeBtn = document.getElementById('gazeBtn');
  const camBox = document.getElementById('camPreviewBox');

  closeGazeModal();

  if (gazeMode === 'off') {
    document.body.classList.remove('gaze-active');
    gazeBtn.textContent = '👁️ Gaze: OFF';
    gazeBtn.classList.remove('active');
    camBox.classList.remove('active');
    stopCameraStream();
    resetAllDwellVisuals();
  } else if (gazeMode === 'cursor') {
    document.body.classList.add('gaze-active');
    gazeBtn.textContent = '👁️ Gaze: Cursor';
    gazeBtn.classList.add('active');
    camBox.classList.remove('active');
    stopCameraStream();
  } else {
    document.body.classList.add('gaze-active');
    const modeLabels = { webcam: '👁️ Gaze: Cam', eyes: '👁️ Gaze: Eyes', head: '👁️ Gaze: Head' };
    gazeBtn.textContent = modeLabels[gazeMode] || '👁️ Gaze: Cam';
    gazeBtn.classList.add('active');
    camBox.classList.add('active');
    initialZeroFrames = 0;
    const started = await initMediaPipeCamera();
    if (!started) turnGazeOff();
  }
}

function turnGazeOff() {
  document.getElementById('gazeModeSelect').value = 'off';
  applyGazeSettings();
}

function quickCenterGaze() {
  if (gazeMode !== 'off' && gazeMode !== 'cursor') {
    calibData.centerX = smoothFeatX;
    calibData.centerY = smoothFeatY;
    try {
      localStorage.setItem('vb_gaze_calib_v5', JSON.stringify(calibData));
    } catch (e) {}
  }
  rawGazeX = window.innerWidth / 2;
  rawGazeY = window.innerHeight / 2;
  smoothGazeX = rawGazeX;
  smoothGazeY = rawGazeY;
  playChime(520);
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

function stopCameraStream() {
  if (camStream) {
    camStream.getTracks().forEach(t => t.stop());
    camStream = null;
  }
}

async function initMediaPipeCamera() {
  const banner = document.getElementById('calibStatusBanner');
  try {
    if (!camStream) {
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } },
        audio: false
      });
      const videoEl = document.getElementById('camVideo');
      videoEl.srcObject = camStream;
      await videoEl.play();
    }

    if (!faceLandmarker && !mpLoading) {
      mpLoading = true;
      if (banner) banner.textContent = '⏳ Loading Google MediaPipe 3D Gaze AI...';

      const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3');
      const { FaceLandmarker, FilesetResolver } = vision;
      const filesetResolver = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm'
      );

      const opts = {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate: 'GPU'
        },
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        runningMode: 'VIDEO',
        numFaces: 1
      };

      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, opts);
      } catch (gpuErr) {
        opts.baseOptions.delegate = 'CPU';
        faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, opts);
      }
      mpLoading = false;
    }
    return true;
  } catch (err) {
    mpLoading = false;
    finishCalibration();
    showToast(`⚠️ Eye tracking could not start: ${err.message}`, 6000);
    return false;
  }
}

function rotateDeRoll(x, y, cosR, sinR) {
  return {
    x: x * cosR - y * sinR,
    y: x * sinR + y * cosR
  };
}

function processVideoFrame() {
  if ((gazeMode === 'off' || gazeMode === 'cursor') || !faceLandmarker || !camStream) return;

  const videoEl = document.getElementById('camVideo');
  if (videoEl.readyState < 2) return;

  const nowMs = performance.now();
  if (videoEl.currentTime === lastVideoTime) return;
  lastVideoTime = videoEl.currentTime;

  const results = faceLandmarker.detectForVideo(videoEl, nowMs);
  const camBox = document.getElementById('camPreviewBox');

  if (results.faceLandmarks && results.faceLandmarks.length > 0) {
    const L = results.faceLandmarks[0];
    faceDetected = true;
    lastFaceSeenAt = nowMs;
    camBox.classList.add('tracking-ok');

    const dxEye = L[263].x - L[33].x;
    const dyEye = L[263].y - L[33].y;
    const rollAngle = Math.atan2(dyEye, dxEye);
    const cosR = Math.cos(-rollAngle);
    const sinR = Math.sin(-rollAngle);
    const faceScale = Math.hypot(dxEye, dyEye) || 0.15;

    const origin = L[168];
    const rel = (idx) => rotateDeRoll(
      (L[idx].x - origin.x) / faceScale,
      (L[idx].y - origin.y) / faceScale,
      cosR,
      sinR
    );

    const noseTip = rel(1);
    const rightCheek = rel(234);
    const leftCheek = rel(454);

    const rEyeOuter = rel(33);
    const rEyeInner = rel(133);
    const rEyeTop = rel(159);
    const rIris = rel(468);

    const lEyeInner = rel(362);
    const lEyeOuter = rel(263);
    const lEyeTop = rel(386);
    const lIris = rel(473);

    const cheekMidX = (rightCheek.x + leftCheek.x) * 0.5;
    const cheekMidY = (rightCheek.y + leftCheek.y) * 0.5;
    const headYaw = cheekMidX - noseTip.x;
    const headPitch = noseTip.y - cheekMidY;

    const w1 = Math.max(0.05, rEyeInner.x - rEyeOuter.x);
    const w2 = Math.max(0.05, lEyeOuter.x - lEyeInner.x);

    const rMidX = (rEyeOuter.x + rEyeInner.x) * 0.5;
    const lMidX = (lEyeOuter.x + lEyeInner.x) * 0.5;
    const irisX = (((rMidX - rIris.x) / w1) + ((lMidX - lIris.x) / w2)) * 0.5;

    const rCornerY = (rEyeOuter.y + rEyeInner.y) * 0.5;
    const lCornerY = (lEyeOuter.y + lEyeInner.y) * 0.5;
    const irisRigidY = (((rIris.y - rCornerY) / w1) + ((lIris.y - lCornerY) / w2)) * 0.5;
    const lidPitchY = (((rEyeTop.y - rCornerY) / w1) + ((lEyeTop.y - lCornerY) / w2)) * 0.5;

    let lookUp = 0, lookDown = 0, lookRight = 0, lookLeft = 0;
    if (results.faceBlendshapes && results.faceBlendshapes.length > 0) {
      const cats = results.faceBlendshapes[0].categories;
      for (let i = 0; i < cats.length; i++) {
        const n = cats[i].categoryName;
        const s = cats[i].score;
        if (n === 'eyeLookUpLeft' || n === 'eyeLookUpRight') lookUp += s * 0.5;
        else if (n === 'eyeLookDownLeft' || n === 'eyeLookDownRight') lookDown += s * 0.5;
        else if (n === 'eyeLookOutLeft' || n === 'eyeLookInRight') lookRight += s * 0.5;
        else if (n === 'eyeLookOutRight' || n === 'eyeLookInLeft') lookLeft += s * 0.5;
      }
    }

    const blendX = lookRight - lookLeft;
    const blendY = lookDown - lookUp;

    if (gazeMode === 'head') {
      latestFeatX = (headYaw * 1.55) + (blendX * 0.25);
      latestFeatY = (headPitch * 1.65) + (blendY * 0.30);
    } else if (gazeMode === 'eyes') {
      latestFeatX = (blendX * 1.35) + (irisX * 1.75) + (headYaw * 0.35);
      latestFeatY = (blendY * 1.45) + (irisRigidY * 2.20) + (lidPitchY * 1.35) + (headPitch * 0.45);
    } else {
      latestFeatX = (headYaw * 1.05) + (blendX * 0.95) + (irisX * 1.35);
      latestFeatY = (headPitch * 1.10) + (blendY * 1.15) + (irisRigidY * 1.85) + (lidPitchY * 1.15);
    }

    if (invertX) latestFeatX = -latestFeatX;
    if (invertY) latestFeatY = -latestFeatY;

    if (!calibData.calibrated && initialZeroFrames < 12) {
      initialZeroFrames++;
      calibData.centerX = (calibData.centerX * (initialZeroFrames - 1) + latestFeatX) / initialZeroFrames;
      calibData.centerY = (calibData.centerY * (initialZeroFrames - 1) + latestFeatY) / initialZeroFrames;
      smoothFeatX = latestFeatX;
      smoothFeatY = latestFeatY;
    }

    const instVel = Math.hypot(latestFeatX - smoothFeatX, latestFeatY - smoothFeatY);
    featVelocity = (featVelocity * 0.65) + (instVel * 0.35);
    smoothFeatX += (latestFeatX - smoothFeatX) * 0.45;
    smoothFeatY += (latestFeatY - smoothFeatY) * 0.45;

    const sensScaleX = 0.35 + (gazeSensX * 0.13);
    const sensScaleY = 0.35 + (gazeSensY * 0.14);

    const dx = smoothFeatX - calibData.centerX;
    const dy = smoothFeatY - calibData.centerY;

    let du = 0;
    if (dx >= 0) {
      du = (dx / Math.max(0.010, Math.abs(calibData.rightDeltaX))) * 0.36 * sensScaleX;
    } else {
      du = (dx / Math.max(0.010, Math.abs(calibData.leftDeltaX))) * 0.36 * sensScaleX;
    }

    let dv = 0;
    if (dy >= 0) {
      dv = (dy / Math.max(0.008, Math.abs(calibData.downDeltaY))) * 0.36 * sensScaleY;
    } else {
      dv = (dy / Math.max(0.008, Math.abs(calibData.upDeltaY))) * 0.36 * sensScaleY;
    }

    // With two giant choices only one direction matters, so steady the other one
    const portrait = window.innerHeight > window.innerWidth;
    const sideBySide = talk.open ? !portrait : (twoChoiceMode && !editMode);
    const stacked = talk.open && portrait;
    const normX = stacked ? (0.5 + du * 0.35) : (0.5 + du);
    const normY = sideBySide ? (0.52 + dv * 0.35) : (0.5 + dv);

    rawGazeX = Math.max(12, Math.min(window.innerWidth - 12, normX * window.innerWidth));
    rawGazeY = Math.max(12, Math.min(window.innerHeight - 12, normY * window.innerHeight));
  } else {
    faceDetected = false;
    camBox.classList.remove('tracking-ok');
  }
}

window.addEventListener('mousemove', (e) => {
  if (gazeMode === 'cursor') {
    rawGazeX = e.clientX;
    rawGazeY = e.clientY;
  }
});

window.addEventListener('touchmove', (e) => {
  if (gazeMode === 'cursor' && e.touches.length > 0) {
    rawGazeX = e.touches[0].clientX;
    rawGazeY = e.touches[0].clientY;
  }
}, { passive: true });

window.addEventListener('touchstart', (e) => {
  if (gazeMode === 'cursor' && e.touches.length > 0) {
    rawGazeX = e.touches[0].clientX;
    rawGazeY = e.touches[0].clientY;
  }
}, { passive: true });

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
    ignoreTapsUntil = 0;
    if (targetEl.onDwell) targetEl.onDwell(); else targetEl.click();
  }
}

function runGazeDwellLoop(now) {
  const dt = Math.min(50, Math.max(4, now - lastFrameTime));
  lastFrameTime = now;

  try {
    if (gazeMode !== 'off' && gazeMode !== 'cursor') processVideoFrame();
    if (gazeMode !== 'off') moveGazePointer(now, dt);
  } catch (err) {
    console.error('Gaze frame skipped:', err); // one bad frame must not stop eye tracking for good
  }

  requestAnimationFrame(runGazeDwellLoop);
}

function moveGazePointer(now, dt) {
  const modalOpen = document.querySelector('.modal-backdrop.open, #calibrationOverlay.open');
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

  if (!modalOpen) {
    const hitEl = document.elementFromPoint(finalPt.x, finalPt.y);
    updateDwell(hitEl ? hitEl.closest('.dwell-target') : null, live, now, dt);
  }
}

function clearCalibTimers() {
  calibMagnetActive = false;
  if (calibIntervalId) {
    clearInterval(calibIntervalId);
    calibIntervalId = null;
  }
}

function startCalibration(autoMode = true) {
  clearCalibTimers();
  closeGazeModal();

  const overlay = document.getElementById('calibrationOverlay');
  const container = document.getElementById('calibTargetContainer');
  const banner = document.getElementById('calibStatusBanner');
  const subText = document.getElementById('calibSubText');
  const bottomBtn = document.getElementById('bottomCaptureBtn');

  container.innerHTML = '';
  overlay.classList.add('open');

  if (document.getElementById('gazeModeSelect').value === 'off' ||
      document.getElementById('gazeModeSelect').value === 'cursor') {
    document.getElementById('gazeModeSelect').value = 'webcam';
  }
  applyGazeSettings();

  subText.textContent = autoMode
    ? 'Look steadily at each character (or tap the green button below anytime while looking)!'
    : 'Look at the character, then tap the green button at the bottom (or press Spacebar)!';

  bottomBtn.style.display = 'block';

  const steps = [
    { id: 'c',  pctX: 0.50, pctY: 0.50, left: '50%', top: '50%', charKey: 'bluey',  bg: 'radial-gradient(circle, #e0f2fe 0%, #38bdf8 75%, #0284c7 100%)', glow: '#38bdf8', dirX: 0,  dirY: 0 },
    { id: 'tl', pctX: 0.16, pctY: 0.18, left: '16%', top: '18%', charKey: 'bingo',  bg: 'radial-gradient(circle, #ffedd5 0%, #fb923c 75%, #ea580c 100%)', glow: '#fb923c', dirX: -1, dirY: -1 },
    { id: 'tr', pctX: 0.84, pctY: 0.18, left: '84%', top: '18%', charKey: 'bandit', bg: 'radial-gradient(circle, #dbeafe 0%, #3b82f6 75%, #1d4ed8 100%)', glow: '#3b82f6', dirX: 1,  dirY: -1 },
    { id: 'bl', pctX: 0.16, pctY: 0.80, left: '16%', top: '80%', charKey: 'chilli', bg: 'radial-gradient(circle, #ffedd5 0%, #f97316 75%, #c2410c 100%)', glow: '#f97316', dirX: -1, dirY: 1 },
    { id: 'br', pctX: 0.84, pctY: 0.80, left: '84%', top: '80%', charKey: 'muffin', bg: 'radial-gradient(circle, #fae8ff 0%, #c084fc 75%, #7e22ce 100%)', glow: '#c084fc', dirX: 1,  dirY: 1 }
  ];

  let stepIdx = 0;
  const recorded = {};
  let bufX = [];
  let bufY = [];
  let stepStartTime = performance.now();
  const totalSamplesNeeded = calibRelaxed ? 45 : 18;
  let captureBusy = false;
  const circumference = 345;

  const target = document.createElement('div');
  target.className = 'calib-single-target';
  container.appendChild(target);

  const renderStepTarget = () => {
    const s = steps[stepIdx];
    bufX = [];
    bufY = [];
    calibMagnetActive = false;
    stepStartTime = performance.now();
    target.classList.remove('sampling');
    target.style.left = s.left;
    target.style.top = s.top;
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

  const commitCurrentStep = () => {
    if (stepIdx >= steps.length) return;
    calibMagnetActive = false;
    if (bufX.length < 6) {
      for (let i = 0; i < 10; i++) {
        bufX.push(smoothFeatX);
        bufY.push(smoothFeatY);
      }
    }
    const sortedX = [...bufX].sort((a, b) => a - b);
    const sortedY = [...bufY].sort((a, b) => a - b);
    // Unsteady eyes give stray readings, so keep only the middle half in relaxed mode
    const quarter = Math.floor(sortedX.length / 4);
    const trim = calibRelaxed ? quarter : Math.min(2, quarter);
    const cleanX = trim > 0 ? sortedX.slice(trim, -trim) : sortedX;
    const cleanY = trim > 0 ? sortedY.slice(trim, -trim) : sortedY;
    const avgX = cleanX.reduce((a, b) => a + b, 0) / cleanX.length;
    const avgY = cleanY.reduce((a, b) => a + b, 0) / cleanY.length;

    const s = steps[stepIdx];
    recorded[s.id] = { fx: avgX, fy: avgY };

    if (s.id === 'c') {
      calibData.centerX = avgX;
      calibData.centerY = avgY;
    }

    playBlueyFanfare();
    stepIdx++;

    if (stepIdx < steps.length) {
      renderStepTarget();
    } else {
      clearCalibTimers();
      const cx = recorded.c.fx;
      const cy = recorded.c.fy;
      const leftAvgX = (recorded.tl.fx + recorded.bl.fx) * 0.5;
      const rightAvgX = (recorded.tr.fx + recorded.br.fx) * 0.5;
      const topAvgY = (recorded.tl.fy + recorded.tr.fy) * 0.5;
      const botAvgY = (recorded.bl.fy + recorded.br.fy) * 0.5;

      if (Math.abs(rightAvgX - leftAvgX) < 0.012) {
        activeCalibTrigger = null;
        banner.textContent = '⚠️ Not enough left/right movement seen, so nothing was saved. Try again, or use Head tracking.';
        setTimeout(() => finishCalibration(), 3500);
        return;
      }

      calibData = {
        calibrated: true,
        centerX: cx,
        centerY: cy,
        leftDeltaX: -Math.max(0.014, Math.abs(cx - leftAvgX)),
        rightDeltaX: Math.max(0.014, Math.abs(rightAvgX - cx)),
        upDeltaY: -Math.max(0.010, Math.abs(cy - topAvgY)),
        downDeltaY: Math.max(0.010, Math.abs(botAvgY - cy)),
        pts: recorded
      };

      const flipX = rightAvgX < leftAvgX;
      const flipY = botAvgY < topAvgY;
      if (flipX) { calibData.centerX = -cx; smoothFeatX = -smoothFeatX; invertX = !invertX; }
      if (flipY) { calibData.centerY = -cy; smoothFeatY = -smoothFeatY; invertY = !invertY; }
      document.getElementById('invertXCheck').checked = invertX;
      document.getElementById('invertYCheck').checked = invertY;
      saveGazeSettings();

      try {
        localStorage.setItem('vb_gaze_calib_v5', JSON.stringify(calibData));
      } catch (e) {}

      banner.textContent = '🎉 Calibration Locked In!';
      activeCalibTrigger = null;
      setTimeout(() => finishCalibration(), 550);
    }
  };

  renderStepTarget();

  calibIntervalId = setInterval(() => {
    if (!faceDetected || captureBusy || stepIdx >= steps.length) return;

    const s = steps[stepIdx];
    const targetX = s.pctX * window.innerWidth;
    const targetY = s.pctY * window.innerHeight;
    const elapsed = performance.now() - stepStartTime;

    const isSteady = featVelocity < (calibRelaxed ? 0.08 : 0.018);

    let shiftedToTarget = true;
    if (s.id !== 'c' && recorded.c) {
      const dxFromCenter = smoothFeatX - recorded.c.fx;
      const dyFromCenter = smoothFeatY - recorded.c.fy;
      const rightWayX = (s.dirX * dxFromCenter) > 0.003;
      const rightWayY = (s.dirY * dyFromCenter) > 0.002;
      shiftedToTarget = rightWayX && rightWayY;
    }

    const ringBar = document.getElementById('calibRingBar');

    if (autoMode) {
      if (elapsed > 600 && isSteady && shiftedToTarget) {
        calibMagnetActive = true;
        calibMagnetX = targetX;
        calibMagnetY = targetY;

        const dotDist = Math.hypot(smoothGazeX - targetX, smoothGazeY - targetY);
        if (dotDist <= 80) {
          target.classList.add('sampling');
          bufX.push(smoothFeatX);
          bufY.push(smoothFeatY);
        }
      } else {
        calibMagnetActive = false;
        target.classList.remove('sampling');
        if (!calibRelaxed && bufX.length > 0) {
          bufX.pop();
          bufY.pop();
        }
      }

      const progress = Math.min(1, bufX.length / totalSamplesNeeded);
      if (ringBar) {
        ringBar.style.strokeDashoffset = (circumference * (1 - progress)).toFixed(1);
      }

      if (bufX.length >= totalSamplesNeeded) {
        commitCurrentStep();
      }
    }
  }, 33);

  const manualCapture = () => {
    if (captureBusy || stepIdx >= steps.length) return;
    if (!faceDetected) {
      banner.textContent = '👀 The camera can\'t see a face yet. Move closer or add light, then try again.';
      return;
    }
    captureBusy = true;
    calibMagnetActive = true;
    calibMagnetX = steps[stepIdx].pctX * window.innerWidth;
    calibMagnetY = steps[stepIdx].pctY * window.innerHeight;
    smoothGazeX = calibMagnetX;
    smoothGazeY = calibMagnetY;
    setTimeout(() => {
      for (let i = 0; i < 12; i++) {
        bufX.push(smoothFeatX);
        bufY.push(smoothFeatY);
      }
      commitCurrentStep();
      captureBusy = false;
    }, 180);
  };

  target.onclick = manualCapture;
  bottomBtn.onclick = manualCapture;
  activeCalibTrigger = manualCapture;
}

function resetDefaultCalibration() {
  clearCalibTimers();
  calibData = {
    calibrated: false,
    centerX: smoothFeatX || 0,
    centerY: smoothFeatY || 0,
    leftDeltaX: -0.055,
    rightDeltaX: 0.055,
    upDeltaY: -0.040,
    downDeltaY: 0.040,
    pts: null
  };
  localStorage.removeItem('vb_gaze_calib_v5');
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
  const lockBtn = document.getElementById('lockBtn');
  lockBtn.textContent = editMode ? '🔓 Done Editing' : '🔒 Hold to Unlock';
  lockBtn.classList.toggle('unlocked', editMode);
  renderBoard();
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
  let justUnlocked = false;
  onHold(lockBtn, 1500, () => {
    if (!editMode) { toggleEditMode(); justUnlocked = true; }
  });
  lockBtn.addEventListener('click', () => {
    if (justUnlocked) { justUnlocked = false; return; }
    if (editMode) toggleEditMode(); else showToast('🔒 Hold the button down to unlock');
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

  if (tileToEdit) {
    editingTileId = tileToEdit.id;
    document.getElementById('tileModalTitle').textContent = 'Edit Communication Tile';
    document.getElementById('tileLabel').value = tileToEdit.label;
    catSelect.value = tileToEdit.category;
    document.getElementById('tileEmoji').value = tileToEdit.emoji || '⭐';
    document.getElementById('tileColor').value = tileToEdit.color || '#38bdf8';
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
    document.getElementById('tileModalTitle').textContent = 'Add Communication Tile';
    document.getElementById('tileLabel').value = '';
    catSelect.value = currentCategory;
    document.getElementById('tileEmoji').value = '⭐';
    document.getElementById('tileColor').value = '#38bdf8';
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
  document.getElementById('tileModal').classList.add('open');
}

function updateModalMediaStatus() {
  const imgStatus = document.getElementById('imgStatus');
  const clearImgBtn = document.getElementById('clearImageBtn');
  if (currentTileImageDataUrl) {
    imgStatus.textContent = '✅ Custom photo active';
    clearImgBtn.style.display = 'inline-block';
  } else {
    imgStatus.textContent = 'Using Emoji icon';
    clearImgBtn.style.display = 'none';
  }

  const recStatus = document.getElementById('recStatus');
  const clearAudBtn = document.getElementById('clearAudioBtn');
  if (recordedAudioDataUrl) {
    recStatus.textContent = '✅ Custom Voice Recording active';
    clearAudBtn.style.display = 'inline-block';
  } else {
    recStatus.textContent = 'Using Default TTS Voice';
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
  document.getElementById('tileModal').classList.remove('open');
}

async function toggleRecording() {
  const btn = document.getElementById('recordBtn');
  const status = document.getElementById('recStatus');

  if (!mediaRecorder || mediaRecorder.state === 'inactive') {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      audioChunks = [];
      mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
      mediaRecorder.onstop = () => {
        // iPads record a different format than Chrome, so use whatever the device really made
        const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || audioChunks[0]?.type || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          recordedAudioDataUrl = reader.result;
          updateModalMediaStatus();
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach(t => t.stop());
      };
      mediaRecorder.start();
      btn.textContent = '⏹️ Stop';
      btn.classList.add('recording');
      status.textContent = 'Recording now...';
    } catch (err) {
      alert('Microphone permission is required to record custom voice clips.');
    }
  } else {
    mediaRecorder.stop();
    btn.textContent = '🎙️ Record';
    btn.classList.remove('recording');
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
  if (!label) return alert('Please enter a word or phrase.');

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
  document.getElementById('syncModal').classList.add('open');
}
function closeSyncModal() {
  document.getElementById('syncModal').classList.remove('open');
}

function exportBoardData() {
  const payload = { boards, tiles, smartHubConfig };
  const dataStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `voicebridge_backup_${new Date().toISOString().slice(0,10)}.json`;
  a.click();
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

// 6. Talk Mode: you ask out loud, he answers by touching one of two huge choices.
//    Nothing here pages anyone or controls the house. It only speaks his answer.
const TALK_YES = { label: 'Yes', emoji: '✅', color: '#22c55e' };
const TALK_NO = { label: 'No', emoji: '🛑', color: '#ef4444' };

const talkSettings = {
  style: 'touch',    // 'touch' = touch a side, 'scan' = choices take turns and any touch picks
  holdMs: 300,       // total touch time needed. Short lifts and slips are forgiven
  scanMs: 3000,      // how long each choice stays lit in scan style
  readAloud: true,
  ...JSON.parse(localStorage.getItem('vb_talk_settings') || '{}')
};

const talk = {
  open: false,
  phase: 'closed',        // 'asking' or 'answered' while open
  choices: [],
  answerIdx: -1,
  run: 0,                 // goes up with every question so old timers and speech stop themselves
  pointers: new Map(),
  touchMs: [0, 0],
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
  document.getElementById('talkSetup').classList.add('open');
}

function closeTalkSetup() {
  document.getElementById('talkSetup').classList.remove('open');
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
  const scrollTop = picker.scrollTop;
  picker.innerHTML = '';
  boards.forEach(board => {
    tiles.filter(t => t.category === board.name).forEach(tile => {
      const btn = document.createElement('button');
      btn.className = 'talk-pick' + (talkPicks.includes(tile) ? ' picked' : '');
      btn.append(choiceVisual(tile, 'talk-pick-visual'), tile.label);
      btn.onclick = () => toggleTalkPick(tile);
      picker.appendChild(btn);
    });
  });
  picker.scrollTop = scrollTop;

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
      slot.textContent = i === 0 ? 'First choice' : 'Second choice';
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
  talkSettings.style = document.getElementById('talkStyleSelect').value;
  talkSettings.holdMs = parseInt(document.getElementById('talkHoldSlider').value, 10);
  talkSettings.scanMs = parseInt(document.getElementById('talkScanSlider').value, 10);
  talkSettings.readAloud = document.getElementById('talkReadCheck').checked;
  localStorage.setItem('vb_talk_settings', JSON.stringify(talkSettings));
  showTalkSettings();
}

function showTalkSettings() {
  const scan = talkSettings.style === 'scan';
  document.getElementById('talkStyleSelect').value = talkSettings.style;
  document.getElementById('talkHoldSlider').value = talkSettings.holdMs;
  document.getElementById('talkScanSlider').value = talkSettings.scanMs;
  document.getElementById('talkReadCheck').checked = talkSettings.readAloud;
  document.getElementById('talkHoldVal').textContent =
    talkSettings.holdMs === 0 ? 'any touch counts' : `${(talkSettings.holdMs / 1000).toFixed(1)} seconds`;
  document.getElementById('talkScanVal').textContent = `${(talkSettings.scanMs / 1000).toFixed(1)} seconds`;
  document.getElementById('talkHoldField').style.display = scan ? 'none' : 'flex';
  document.getElementById('talkScanField').style.display = scan ? 'flex' : 'none';
  document.getElementById('talkStyleNow').textContent = scan ? 'one big button' : 'touch a side';
}

// ----- Asking (child) -----
function startTalk(choices) {
  document.activeElement?.blur();
  closeTalkSetup();
  if (choices[0].label !== 'Yes' || choices[1].label !== 'No') rememberTalkPair(choices);
  talk.choices = choices;
  talk.open = true;
  document.getElementById('talkScreen').classList.add('open');
  navigator.wakeLock?.request('screen').then(l => { talk.wakeLock = l; }).catch(() => {});
  askTalk();
}

function askTalk() {
  const run = ++talk.run;
  const scan = talkSettings.style === 'scan';
  talk.phase = 'asking';
  talk.pointers.clear();
  talk.touchMs = [0, 0];
  talk.litIdx = talk.prevLitIdx = -1;
  talk.acceptAt = performance.now() + 500;
  restAfterScreenChange();

  const box = document.getElementById('talkChoices');
  box.className = scan ? 'scan' : '';
  box.innerHTML = '';
  talk.choices.forEach((choice, i) => {
    const el = document.createElement('div');
    el.className = 'talk-choice' + (scan ? '' : ' dwell-target');
    el.dataset.dwellKey = `talk:${run}:${i}`;
    el.onDwell = () => talkSelect(i);
    el.style.setProperty('--choice-color', choice.color || '#38bdf8');
    const label = document.createElement('div');
    label.className = 'talk-choice-label';
    label.textContent = choice.label;
    el.append(choiceVisual(choice, 'talk-choice-visual'), label);
    box.appendChild(el);
  });
  document.getElementById('talkScreen').classList.remove('answered');

  if (scan) runTalkScan(run);
  else {
    if (talkSettings.readAloud) readTalkChoices(run);
    talk.lastTick = performance.now();
    requestAnimationFrame(() => talkTick(run));
  }
}

const talkIsAsking = (run) => talk.open && talk.run === run && talk.phase === 'asking';

function lightTalkChoice(i) {
  talk.prevLitIdx = talk.litIdx;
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

// The choices take turns lighting up. The whole screen is the button.
async function runTalkScan(run) {
  await pause(500);
  for (let turn = 0; talkIsAsking(run); turn++) {
    const i = turn % talk.choices.length;
    lightTalkChoice(i);
    const speech = (talkSettings.readAloud && turn < 6) ? playTileAudio(talk.choices[i]) : null;
    await Promise.all([speech, pause(talkSettings.scanMs)]);
  }
}

function talkScanPress() {
  const now = performance.now();
  if (talk.phase !== 'asking' || now < talk.acceptAt || talk.litIdx < 0) return;
  // Nobody reacts in under 0.3 seconds, so a press that early was meant for the choice before
  const late = now - talk.litAt < 300 && talk.prevLitIdx >= 0;
  talkSelect(late ? talk.prevLitIdx : talk.litIdx);
}

function talkSideAt(x, y) {
  return [...document.querySelectorAll('.talk-choice')].findIndex(el => {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
}

// Touch time adds up per side and drains slowly, so bouncing, sliding or lifting for a moment is fine
function talkTick(run) {
  if (!talkIsAsking(run)) return;
  const now = performance.now();
  const dt = Math.min(100, now - talk.lastTick);
  talk.lastTick = now;

  if (now > talk.acceptAt) {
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
  requestAnimationFrame(() => talkTick(run));
}

function talkSelect(i) {
  if (!talk.open || talk.phase !== 'asking') return;
  talk.phase = 'answered';
  talk.acceptAt = performance.now() + 1500;
  talk.answerIdx = i;
  document.querySelectorAll('.talk-choice').forEach((el, n) => {
    el.classList.remove('lit', 'dwell-target');
    el.classList.toggle('chosen', n === i);
    el.style.setProperty('--dwell', 0);
  });
  document.getElementById('talkScreen').classList.add('answered');
  playTileAudio(talk.choices[i]);
}

function repeatTalkAnswer() {
  if (talk.phase !== 'answered' || performance.now() < talk.acceptAt) return;
  talk.acceptAt = performance.now() + 1500;
  playTileAudio(talk.choices[talk.answerIdx]);
}

function closeTalk() {
  talk.open = false;
  talk.phase = 'closed';
  talk.run++;
  stopSpeaking();
  talk.wakeLock?.release().catch(() => {});
  talk.wakeLock = null;
  document.getElementById('talkScreen').classList.remove('open', 'answered');
  restAfterScreenChange();
  openTalkSetup();
}

function setUpTalk() {
  const screen = document.getElementById('talkScreen');
  const onBar = (e) => e.target.closest('.talk-bar');

  screen.addEventListener('pointerdown', (e) => {
    if (onBar(e)) return;
    e.preventDefault();
    if (talk.phase === 'answered') return repeatTalkAnswer();
    if (talkSettings.style === 'scan') return talkScanPress();
    talk.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  screen.addEventListener('pointermove', (e) => {
    const p = talk.pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
  });
  ['pointerup', 'pointercancel'].forEach(ev =>
    window.addEventListener(ev, (e) => talk.pointers.delete(e.pointerId)));
  screen.addEventListener('contextmenu', (e) => e.preventDefault());

  // Bluetooth switches show up as a keyboard pressing Space or Enter
  window.addEventListener('keydown', (e) => {
    if (!talk.open || (e.code !== 'Space' && e.code !== 'Enter')) return;
    e.preventDefault();
    if (e.repeat) return;
    if (talk.phase === 'answered') repeatTalkAnswer();
    else if (talkSettings.style === 'scan') talkScanPress();
  });

  onHold(document.getElementById('talkAgainBtn'), 700, askTalk);
  onHold(document.getElementById('talkDoneBtn'), 700, closeTalk);
  document.getElementById('talkWord').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addTalkWord(); }
  });
  showTalkSettings();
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
  renderCategories();
  renderBoard();
  loadGazeSettings();
  requestAnimationFrame(runGazeDwellLoop);
  // Ask the browser not to clear his boards when the device runs low on space
  navigator.storage?.persist?.();
});