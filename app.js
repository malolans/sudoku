/* ==========================================================================
   Sudoku — Pure Vanilla JS Engine & Application Controller
   No dependencies, no build step required.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'sudoku_state_v1';
  const ALL_MASK = 0x1ff; // 9 bits: digits 1..9 mapped to bit 0..8
  const MAX_HISTORY = 120;

  const DIFFICULTIES = {
    easy: { key: 'easy', label: 'Easy', targetClues: 42, maxAttempts: 3 },
    medium: { key: 'medium', label: 'Medium', targetClues: 34, maxAttempts: 5 },
    hard: { key: 'hard', label: 'Hard', targetClues: 29, maxAttempts: 8 },
    expert: { key: 'expert', label: 'Expert', targetClues: 25, maxAttempts: 12 }
  };

  /* ------------------------------------------------------------------------
     Precomputed Peer Table (20 peers per cell: row, col, 3x3 box)
     ------------------------------------------------------------------------ */

  const PEERS = Array.from({ length: 81 }, (_, idx) => {
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    const set = new Set();
    for (let i = 0; i < 9; i++) {
      set.add(r * 9 + i);
      set.add(i * 9 + c);
      set.add((br + Math.floor(i / 3)) * 9 + (bc + (i % 3)));
    }
    set.delete(idx);
    return Array.from(set);
  });

  function boxOf(idx) {
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    return Math.floor(r / 3) * 3 + Math.floor(c / 3);
  }

  function rowOf(idx) {
    return Math.floor(idx / 9);
  }

  function colOf(idx) {
    return idx % 9;
  }

  function popcount(mask) {
    let n = mask;
    let count = 0;
    while (n) {
      n &= n - 1;
      count++;
    }
    return count;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /* ------------------------------------------------------------------------
     Bitmask Sudoku Generator & Unique-Solution Solver
     ------------------------------------------------------------------------ */

  function computeMasks(grid) {
    const rows = new Int32Array(9);
    const cols = new Int32Array(9);
    const boxes = new Int32Array(9);

    for (let i = 0; i < 81; i++) {
      const val = grid[i];
      if (val === 0) continue;
      if (val < 1 || val > 9) return null;
      const bit = 1 << (val - 1);
      const r = rowOf(i);
      const c = colOf(i);
      const b = boxOf(i);
      if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) {
        return null;
      }
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
    }

    return { rows, cols, boxes };
  }

  function isValidSolvedGrid(grid) {
    if (!Array.isArray(grid) || grid.length !== 81) return false;
    const masks = computeMasks(grid);
    if (!masks) return false;
    for (let i = 0; i < 9; i++) {
      if (masks.rows[i] !== ALL_MASK || masks.cols[i] !== ALL_MASK || masks.boxes[i] !== ALL_MASK) {
        return false;
      }
    }
    return true;
  }

  function generateSolvedGrid() {
    const grid = new Int8Array(81);
    const rows = new Int32Array(9);
    const cols = new Int32Array(9);
    const boxes = new Int32Array(9);

    function solve() {
      let bestIdx = -1;
      let bestMask = 0;
      let bestCount = 10;

      for (let i = 0; i < 81; i++) {
        if (grid[i] !== 0) continue;
        const used = rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)];
        const avail = ALL_MASK & ~used;
        const cnt = popcount(avail);
        if (cnt === 0) return false;
        if (cnt < bestCount) {
          bestCount = cnt;
          bestIdx = i;
          bestMask = avail;
          if (cnt === 1) break;
        }
      }

      if (bestIdx === -1) return true;

      const r = rowOf(bestIdx);
      const c = colOf(bestIdx);
      const b = boxOf(bestIdx);

      const candidates = [];
      for (let d = 1; d <= 9; d++) {
        if (bestMask & (1 << (d - 1))) candidates.push(d);
      }
      shuffle(candidates);

      for (let k = 0; k < candidates.length; k++) {
        const d = candidates[k];
        const bit = 1 << (d - 1);
        grid[bestIdx] = d;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;

        if (solve()) return true;

        grid[bestIdx] = 0;
        rows[r] &= ~bit;
        cols[c] &= ~bit;
        boxes[b] &= ~bit;
      }

      return false;
    }

    solve();
    return Array.from(grid);
  }

  /**
   * Counts solutions for `grid` using MRV + bitmasks, stopping as soon as `limit` is reached.
   * Passing `limit = 2` is a fast, exact uniqueness check.
   */
  function countSolutions(grid, limit = 2) {
    const masks = computeMasks(grid);
    if (!masks) return 0;

    const work = Int8Array.from(grid);
    const { rows, cols, boxes } = masks;
    let count = 0;

    function search() {
      let bestIdx = -1;
      let bestMask = 0;
      let bestCount = 10;

      for (let i = 0; i < 81; i++) {
        if (work[i] !== 0) continue;
        const used = rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)];
        const avail = ALL_MASK & ~used;
        const cnt = popcount(avail);
        if (cnt === 0) return;
        if (cnt < bestCount) {
          bestCount = cnt;
          bestIdx = i;
          bestMask = avail;
          if (cnt === 1) break;
        }
      }

      if (bestIdx === -1) {
        count++;
        return;
      }

      const r = rowOf(bestIdx);
      const c = colOf(bestIdx);
      const b = boxOf(bestIdx);

      let avail = bestMask;
      while (avail) {
        const bit = avail & -avail;
        avail ^= bit;
        const d = Math.clz32(bit) ^ 31; // 0..8
        work[bestIdx] = d + 1;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;

        search();

        work[bestIdx] = 0;
        rows[r] &= ~bit;
        cols[c] &= ~bit;
        boxes[b] &= ~bit;

        if (count >= limit) return;
      }
    }

    search();
    return count;
  }

  /**
   * Generates a valid Sudoku puzzle with a guaranteed single unique solution.
   * Uses rotational symmetric pair removal first, then single-cell refinement
   * if needed to reach harder clue targets cleanly.
   */
  function generatePuzzle(difficultyKey) {
    const config = DIFFICULTIES[difficultyKey] || DIFFICULTIES.easy;
    const targetClues = config.targetClues;
    const maxAttempts = config.maxAttempts;

    let best = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const solution = generateSolvedGrid();
      const puzzle = solution.slice();
      let clues = 81;

      // Pass 1: Remove symmetric pairs (gives balanced, classic-looking puzzles).
      const pairs = [];
      for (let i = 0; i < 40; i++) {
        pairs.push([i, 80 - i]);
      }
      shuffle(pairs);
      // Include center cell randomly
      const order = pairs.slice();
      order.splice(Math.floor(Math.random() * (order.length + 1)), 0, [40]);

      const skipped = [];

      for (let k = 0; k < order.length && clues > targetClues; k++) {
        const pair = order[k];
        if (pair.length === 2 && clues - 2 < targetClues) {
          skipped.push(pair[0], pair[1]);
          continue;
        }

        const saved = pair.map((idx) => puzzle[idx]);
        for (let p = 0; p < pair.length; p++) {
          puzzle[pair[p]] = 0;
        }

        if (countSolutions(puzzle, 2) === 1) {
          clues -= pair.length;
        } else {
          for (let p = 0; p < pair.length; p++) {
            puzzle[pair[p]] = saved[p];
            skipped.push(pair[p]);
          }
        }
      }

      // Pass 2: If still above targetClues (common for Hard/Expert), try single-cell removals.
      if (clues > targetClues) {
        shuffle(skipped);
        for (let k = 0; k < skipped.length && clues > targetClues; k++) {
          const idx = skipped[k];
          if (puzzle[idx] === 0) continue;
          const saved = puzzle[idx];
          puzzle[idx] = 0;
          if (countSolutions(puzzle, 2) === 1) {
            clues--;
          } else {
            puzzle[idx] = saved;
          }
        }
      }

      if (!best || clues < best.clues) {
        best = { puzzle, solution, clues };
      }

      if (clues <= targetClues) {
        break;
      }
    }

    return best;
  }

  function findConflicts(board) {
    const conflicts = new Set();

    // Check rows, cols, and boxes in a single pass helper
    function markGroup(indices) {
      const seen = new Map();
      for (let i = 0; i < 9; i++) {
        const idx = indices[i];
        const val = board[idx];
        if (val === 0) continue;
        if (seen.has(val)) {
          conflicts.add(idx);
          conflicts.add(seen.get(val));
        } else {
          seen.set(val, idx);
        }
      }
    }

    for (let k = 0; k < 9; k++) {
      const row = [];
      const col = [];
      const box = [];
      const br = Math.floor(k / 3) * 3;
      const bc = (k % 3) * 3;
      for (let j = 0; j < 9; j++) {
        row.push(k * 9 + j);
        col.push(j * 9 + k);
        box.push((br + Math.floor(j / 3)) * 9 + (bc + (j % 3)));
      }
      markGroup(row);
      markGroup(col);
      markGroup(box);
    }

    return conflicts;
  }

  const Engine = {
    DIFFICULTIES,
    PEERS,
    generateSolvedGrid,
    countSolutions,
    generatePuzzle,
    findConflicts,
    isValidSolvedGrid
  };

  // Expose pure engine for Node.js verification scripts without polluting browser window.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Engine;
    return;
  }

  /* ------------------------------------------------------------------------
     Browser Application Controller
     ------------------------------------------------------------------------ */

  const els = {
    board: document.getElementById('board'),
    numpad: document.getElementById('numpad'),
    diffTabs: Array.from(document.querySelectorAll('.diff-tab')),
    mistakes: document.getElementById('mistakes-display'),
    timer: document.getElementById('timer-display'),
    pauseBtn: document.getElementById('pause-btn'),
    pauseOverlay: document.getElementById('pause-overlay'),
    resumeBtn: document.getElementById('resume-btn'),
    loadingOverlay: document.getElementById('loading-overlay'),
    feedbackToast: document.getElementById('feedback-toast'),
    themeToggle: document.getElementById('theme-toggle'),
    colorModeBtns: Array.from(document.querySelectorAll('.color-mode-btn')),
    newGameBtn: document.getElementById('new-game-btn'),
    undoBtn: document.getElementById('undo-btn'),
    eraseBtn: document.getElementById('erase-btn'),
    notesBtn: document.getElementById('notes-btn'),
    notesBadge: document.getElementById('notes-badge'),
    hintBtn: document.getElementById('hint-btn'),
    winModal: document.getElementById('win-modal'),
    winDifficulty: document.getElementById('win-difficulty'),
    winTime: document.getElementById('win-time'),
    winMistakes: document.getElementById('win-mistakes'),
    winPlayAgain: document.getElementById('win-play-again'),
    winDiffBtns: Array.from(document.querySelectorAll('.win-diff-btn')),
    confirmModal: document.getElementById('confirm-modal'),
    confirmDesc: document.getElementById('confirm-desc'),
    confirmCancel: document.getElementById('confirm-cancel'),
    confirmOk: document.getElementById('confirm-ok')
  };

  const cellEls = [];
  const cellValueEls = [];
  const cellNoteEls = []; // [81][9]
  const numBtnEls = [];
  const numCountEls = [];

  let state = {
    puzzle: new Array(81).fill(0),
    solution: new Array(81).fill(0),
    board: new Array(81).fill(0),
    notes: new Array(81).fill(0),
    difficulty: 'easy',
    selected: -1,
    notesMode: false,
    mistakes: 0,
    elapsedSeconds: 0,
    paused: false,
    autoPaused: false,
    completed: false,
    darkMode: getInitialDarkMode(),
    colorMode: getInitialColorMode(),
    history: []
  };

  let timerHandle = null;
  let pendingDifficulty = null;
  let winModalTimer = null;
  let feedbackTimer = null;

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */

  function getInitialDarkMode() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.darkMode === 'boolean') return parsed.darkMode;
      }
    } catch (_) {
      // Ignore storage errors
    }
    return Boolean(
      global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches
    );
  }

  function getInitialColorMode() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.colorMode === 'color' || parsed.colorMode === 'bw') {
          return parsed.colorMode;
        }
      }
    } catch (_) {
      // Ignore storage errors
    }
    return 'bw';
  }

  function formatTime(totalSeconds) {
    const secs = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function hasProgress() {
    if (state.completed) return false;
    for (let i = 0; i < 81; i++) {
      if (state.puzzle[i] === 0 && (state.board[i] !== 0 || state.notes[i] !== 0)) {
        return true;
      }
    }
    return false;
  }

  function triggerCellAnim(idx, className) {
    const cell = cellEls[idx];
    if (!cell) return;
    cell.classList.remove(className);
    // Force reflow so re-applying restarts animation cleanly
    void cell.offsetWidth;
    cell.classList.add(className);
    global.setTimeout(() => cell.classList.remove(className), 750);
  }

  function showFeedback(message) {
    if (!els.feedbackToast) return;
    if (feedbackTimer) {
      global.clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    els.feedbackToast.textContent = message;
    els.feedbackToast.hidden = false;
    // Restart entrance animation cleanly on repeated mistakes
    els.feedbackToast.style.animation = 'none';
    void els.feedbackToast.offsetWidth;
    els.feedbackToast.style.animation = '';
    feedbackTimer = global.setTimeout(() => {
      els.feedbackToast.hidden = true;
      feedbackTimer = null;
    }, 1800);
  }

  function hideFeedback() {
    if (feedbackTimer) {
      global.clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    if (els.feedbackToast) {
      els.feedbackToast.hidden = true;
    }
  }

  /* ------------------------------------------------------------------------
     Theme & Meta Sync
     ------------------------------------------------------------------------ */

  function applyTheme(dark) {
    state.darkMode = Boolean(dark);
    if (state.darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', state.darkMode ? '#0d1117' : '#f3f5f9');
    }
    const statusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (statusMeta) {
      statusMeta.setAttribute('content', state.darkMode ? 'black-translucent' : 'default');
    }
    if (els.themeToggle) {
      els.themeToggle.setAttribute(
        'aria-label',
        state.darkMode ? 'Switch to light mode' : 'Switch to dark mode'
      );
    }
  }

  function applyColorMode(mode) {
    state.colorMode = mode === 'color' ? 'color' : 'bw';
    document.documentElement.setAttribute('data-color-mode', state.colorMode);
    if (els.colorModeBtns) {
      els.colorModeBtns.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.colorMode === state.colorMode));
      });
    }
  }

  /* ------------------------------------------------------------------------
     localStorage Persistence
     ------------------------------------------------------------------------ */

  function saveState() {
    try {
      const payload = {
        version: 1,
        puzzle: state.puzzle,
        solution: state.solution,
        board: state.board,
        notes: state.notes,
        difficulty: state.difficulty,
        selected: state.selected,
        notesMode: state.notesMode,
        mistakes: state.mistakes,
        elapsedSeconds: state.elapsedSeconds,
        paused: state.paused,
        completed: state.completed,
        darkMode: state.darkMode,
        colorMode: state.colorMode,
        history: state.history.slice(-MAX_HISTORY)
      };
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Gracefully ignore quota or private-mode restrictions
    }
  }

  function isValidBoardArray(arr, allowZero) {
    if (!Array.isArray(arr) || arr.length !== 81) return false;
    const min = allowZero ? 0 : 1;
    for (let i = 0; i < 81; i++) {
      const v = arr[i];
      if (!Number.isInteger(v) || v < min || v > 9) return false;
    }
    return true;
  }

  function isValidSavedState(data) {
    if (!data || typeof data !== 'object') return false;
    if (!Object.prototype.hasOwnProperty.call(DIFFICULTIES, data.difficulty)) return false;
    if (!isValidBoardArray(data.puzzle, true)) return false;
    if (!isValidBoardArray(data.solution, false)) return false;
    if (!isValidBoardArray(data.board, true)) return false;
    if (!isValidSolvedGrid(data.solution)) return false;
    if (!Array.isArray(data.notes) || data.notes.length !== 81) return false;
    for (let i = 0; i < 81; i++) {
      const n = data.notes[i];
      if (!Number.isInteger(n) || n < 0 || n > ALL_MASK) return false;
      if (data.puzzle[i] !== 0 && data.puzzle[i] !== data.solution[i]) return false;
      if (data.puzzle[i] !== 0 && data.board[i] !== data.puzzle[i]) return false;
    }
    return true;
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!isValidSavedState(data)) return false;

      state.puzzle = data.puzzle.slice();
      state.solution = data.solution.slice();
      state.board = data.board.slice();
      state.notes = data.notes.slice();
      state.difficulty = data.difficulty;
      state.selected =
        Number.isInteger(data.selected) && data.selected >= 0 && data.selected < 81
          ? data.selected
          : -1;
      state.notesMode = Boolean(data.notesMode);
      state.mistakes =
        Number.isInteger(data.mistakes) && data.mistakes >= 0 ? data.mistakes : 0;
      state.elapsedSeconds =
        typeof data.elapsedSeconds === 'number' && Number.isFinite(data.elapsedSeconds) && data.elapsedSeconds >= 0
          ? Math.floor(data.elapsedSeconds)
          : 0;
      state.paused = Boolean(data.paused);
      state.autoPaused = false;
      state.completed = Boolean(data.completed);
      if (typeof data.darkMode === 'boolean') {
        state.darkMode = data.darkMode;
      }
      if (data.colorMode === 'color' || data.colorMode === 'bw') {
        state.colorMode = data.colorMode;
      }
      state.history = Array.isArray(data.history)
        ? data.history
            .filter(
              (entry) =>
                entry &&
                Array.isArray(entry.changes) &&
                entry.changes.every(
                  (c) =>
                    c &&
                    Number.isInteger(c.idx) &&
                    c.idx >= 0 &&
                    c.idx < 81 &&
                    Number.isInteger(c.prevVal) &&
                    c.prevVal >= 0 &&
                    c.prevVal <= 9 &&
                    Number.isInteger(c.prevNote) &&
                    c.prevNote >= 0 &&
                    c.prevNote <= ALL_MASK
                )
            )
            .slice(-MAX_HISTORY)
        : [];
      return true;
    } catch (_) {
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     DOM Construction (built once, updated incrementally)
     ------------------------------------------------------------------------ */

  function buildBoardDOM() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 81; i++) {
      const r = rowOf(i);
      const c = colOf(i);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.setAttribute('role', 'gridcell');
      cell.dataset.index = String(i);
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);

      const valueSpan = document.createElement('span');
      valueSpan.className = 'cell-value';
      cell.appendChild(valueSpan);

      const notesGrid = document.createElement('span');
      notesGrid.className = 'notes-grid';
      const notesForCell = [];
      for (let d = 1; d <= 9; d++) {
        const nd = document.createElement('span');
        nd.className = 'note-digit is-hidden';
        nd.dataset.note = String(d);
        nd.textContent = String(d);
        notesGrid.appendChild(nd);
        notesForCell.push(nd);
      }
      cell.appendChild(notesGrid);

      cell.addEventListener('click', () => selectCell(i));

      cellEls.push(cell);
      cellValueEls.push(valueSpan);
      cellNoteEls.push(notesForCell);
      frag.appendChild(cell);
    }
    els.board.appendChild(frag);
  }

  function buildNumpadDOM() {
    const frag = document.createDocumentFragment();
    for (let d = 1; d <= 9; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'num-btn';
      btn.dataset.digit = String(d);
      btn.setAttribute('aria-label', `Digit ${d}`);

      const digitSpan = document.createElement('span');
      digitSpan.className = 'num-digit';
      digitSpan.textContent = String(d);

      const countSpan = document.createElement('span');
      countSpan.className = 'num-count';
      countSpan.textContent = '9';

      btn.appendChild(digitSpan);
      btn.appendChild(countSpan);

      btn.addEventListener('click', () => handleDigitInput(d));

      numBtnEls.push(btn);
      numCountEls.push(countSpan);
      frag.appendChild(btn);
    }
    els.numpad.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     Rendering
     ------------------------------------------------------------------------ */

  function render() {
    const sel = state.selected;
    const selRow = sel >= 0 ? rowOf(sel) : -1;
    const selCol = sel >= 0 ? colOf(sel) : -1;
    const selBox = sel >= 0 ? boxOf(sel) : -1;
    const selVal = sel >= 0 ? state.board[sel] : 0;
    // Never reveal matching digits or peers when the selected cell holds a wrong number.
    const isSelError =
      sel >= 0 &&
      state.puzzle[sel] === 0 &&
      selVal !== 0 &&
      selVal !== state.solution[sel];
    const highlightDigit = isSelError ? 0 : selVal;

    // Count correctly placed occurrences of each digit for number pad badges
    const placedCounts = new Int32Array(10);
    for (let i = 0; i < 81; i++) {
      const v = state.board[i];
      if (v >= 1 && v <= 9 && v === state.solution[i]) {
        placedCounts[v]++;
      }
    }

    for (let i = 0; i < 81; i++) {
      const cell = cellEls[i];
      const valEl = cellValueEls[i];
      const notesArr = cellNoteEls[i];
      const val = state.board[i];
      const isGiven = state.puzzle[i] !== 0;
      const isSelected = i === sel;
      const isPeer =
        sel >= 0 &&
        !isSelected &&
        (rowOf(i) === selRow || colOf(i) === selCol || boxOf(i) === selBox);
      const isSame = highlightDigit !== 0 && val === highlightDigit && !isSelected;
      const isError = !isGiven && val !== 0 && val !== state.solution[i];

      cell.classList.toggle('is-given', isGiven);
      cell.classList.toggle('is-selected', isSelected);
      cell.classList.toggle('is-peer', isPeer);
      cell.classList.toggle('is-same', isSame);
      cell.classList.remove('is-conflict');
      cell.classList.toggle('is-error', isError);

      if (val !== 0) {
        cell.dataset.value = String(val);
        valEl.textContent = String(val);
        for (let d = 0; d < 9; d++) {
          notesArr[d].classList.add('is-hidden');
          notesArr[d].classList.remove('is-note-match');
        }
      } else {
        delete cell.dataset.value;
        valEl.textContent = '';
        const noteMask = state.notes[i];
        const activeNotes = [];
        for (let d = 0; d < 9; d++) {
          const hasNote = Boolean(noteMask & (1 << d));
          notesArr[d].classList.toggle('is-hidden', !hasNote);
          notesArr[d].classList.toggle('is-note-match', hasNote && highlightDigit === d + 1);
          if (hasNote) activeNotes.push(d + 1);
        }
        cell.setAttribute(
          'aria-label',
          `Row ${rowOf(i) + 1}, Column ${colOf(i) + 1}, empty${
            activeNotes.length ? `, notes ${activeNotes.join(' ')}` : ''
          }`
        );
        continue;
      }

      const roleText = isGiven ? 'given' : isError ? 'incorrect' : 'filled';
      cell.setAttribute(
        'aria-label',
        `Row ${rowOf(i) + 1}, Column ${colOf(i) + 1}, ${val}, ${roleText}`
      );
    }

    // Update Difficulty Tabs
    els.diffTabs.forEach((tab) => {
      const active = tab.dataset.difficulty === state.difficulty;
      tab.setAttribute('aria-selected', String(active));
    });

    // Update Stats & Pause UI
    els.mistakes.textContent = String(state.mistakes);
    els.timer.textContent = formatTime(state.elapsedSeconds);
    const isEffectivelyPaused = state.paused && !state.completed;
    els.board.classList.toggle('is-paused', isEffectivelyPaused);
    els.pauseOverlay.hidden = !isEffectivelyPaused;
    els.pauseBtn.classList.toggle('is-paused', isEffectivelyPaused);
    els.pauseBtn.setAttribute('aria-label', isEffectivelyPaused ? 'Resume timer' : 'Pause timer');
    els.pauseBtn.disabled = state.completed;

    // Update Tool States
    els.undoBtn.disabled = state.history.length === 0 || state.completed || state.paused;
    const canErase =
      !state.completed &&
      !state.paused &&
      sel >= 0 &&
      state.puzzle[sel] === 0 &&
      (state.board[sel] !== 0 || state.notes[sel] !== 0);
    els.eraseBtn.disabled = !canErase;
    els.notesBtn.classList.toggle('is-active', state.notesMode);
    els.notesBtn.setAttribute('aria-pressed', String(state.notesMode));
    els.notesBadge.textContent = state.notesMode ? 'ON' : 'OFF';
    els.hintBtn.disabled = state.completed || state.paused;

    // Update Number Pad
    for (let d = 1; d <= 9; d++) {
      const remaining = Math.max(0, 9 - placedCounts[d]);
      const btn = numBtnEls[d - 1];
      const countEl = numCountEls[d - 1];
      btn.classList.toggle('is-complete', remaining === 0 && !state.notesMode);
      btn.classList.toggle('is-notes-mode', state.notesMode);
      countEl.textContent = remaining === 0 ? '✓' : String(remaining);
    }
  }

  /* ------------------------------------------------------------------------
     Timer Management
     ------------------------------------------------------------------------ */

  function stopTimer() {
    if (timerHandle !== null) {
      global.clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    stopTimer();
    if (state.paused || state.autoPaused || state.completed) return;
    timerHandle = global.setInterval(() => {
      if (state.paused || state.autoPaused || state.completed) return;
      state.elapsedSeconds++;
      els.timer.textContent = formatTime(state.elapsedSeconds);
      if (state.elapsedSeconds % 5 === 0) {
        saveState();
      }
    }, 1000);
  }

  function setPaused(nextPaused) {
    if (state.completed) return;
    state.paused = Boolean(nextPaused);
    if (state.paused) {
      stopTimer();
    } else {
      state.autoPaused = false;
      startTimer();
    }
    saveState();
    render();
  }

  /* ------------------------------------------------------------------------
     Gameplay Actions
     ------------------------------------------------------------------------ */

  function selectCell(idx) {
    if (state.paused) return;
    if (idx < 0 || idx >= 81) return;
    state.selected = idx;
    saveState();
    render();
  }

  function moveSelection(dr, dc) {
    if (state.paused || state.completed) return;
    if (state.selected < 0) {
      selectCell(0);
      return;
    }
    const r = Math.min(8, Math.max(0, rowOf(state.selected) + dr));
    const c = Math.min(8, Math.max(0, colOf(state.selected) + dc));
    selectCell(r * 9 + c);
  }

  function pushHistory(changes) {
    if (!changes.length) return;
    state.history.push({ changes });
    if (state.history.length > MAX_HISTORY) {
      state.history.shift();
    }
  }

  function checkCompletion() {
    for (let i = 0; i < 81; i++) {
      if (state.board[i] !== state.solution[i]) return false;
    }
    state.completed = true;
    state.paused = false;
    stopTimer();
    saveState();
    render();

    if (winModalTimer) global.clearTimeout(winModalTimer);
    winModalTimer = global.setTimeout(() => {
      showWinModal();
    }, 180);
    return true;
  }

  function handleDigitInput(digit) {
    if (state.completed || state.paused || state.selected < 0) return;
    const idx = state.selected;
    if (state.puzzle[idx] !== 0) return; // Given clue is immutable

    if (state.notesMode) {
      // Notes only apply to empty cells
      if (state.board[idx] !== 0) return;
      const bit = 1 << (digit - 1);
      const prevNote = state.notes[idx];
      const nextNote = prevNote ^ bit;
      state.notes[idx] = nextNote;
      pushHistory([{ idx, prevVal: 0, prevNote }]);
      saveState();
      render();
      return;
    }

    const prevVal = state.board[idx];
    const prevNote = state.notes[idx];

    // Re-tapping the same digit clears the cell (fast toggle UX)
    if (prevVal === digit) {
      state.board[idx] = 0;
      pushHistory([{ idx, prevVal, prevNote }]);
      saveState();
      render();
      return;
    }

    const changes = [{ idx, prevVal, prevNote }];
    state.board[idx] = digit;
    state.notes[idx] = 0;

    if (digit === state.solution[idx]) {
      // Clear matching pencil marks from row, column, and 3x3 box peers
      const bit = 1 << (digit - 1);
      const peers = PEERS[idx];
      for (let i = 0; i < peers.length; i++) {
        const p = peers[i];
        if (state.notes[p] & bit) {
          changes.push({ idx: p, prevVal: state.board[p], prevNote: state.notes[p] });
          state.notes[p] &= ~bit;
        }
      }
      pushHistory(changes);
      hideFeedback();
      triggerCellAnim(idx, 'pop');
      saveState();
      render();
      checkCompletion();
    } else {
      state.mistakes++;
      pushHistory(changes);
      triggerCellAnim(idx, 'shake');
      showFeedback('Wrong number');
      saveState();
      render();
    }
  }

  function handleErase() {
    if (state.completed || state.paused || state.selected < 0) return;
    const idx = state.selected;
    if (state.puzzle[idx] !== 0) return;

    const prevVal = state.board[idx];
    const prevNote = state.notes[idx];
    if (prevVal === 0 && prevNote === 0) return;

    state.board[idx] = 0;
    state.notes[idx] = 0;
    pushHistory([{ idx, prevVal, prevNote }]);
    hideFeedback();
    saveState();
    render();
  }

  function handleUndo() {
    if (state.completed || state.paused || state.history.length === 0) return;
    const entry = state.history.pop();
    if (!entry || !entry.changes.length) return;

    for (let i = 0; i < entry.changes.length; i++) {
      const c = entry.changes[i];
      if (state.puzzle[c.idx] === 0) {
        state.board[c.idx] = c.prevVal;
        state.notes[c.idx] = c.prevNote;
      }
    }
    state.selected = entry.changes[0].idx;
    hideFeedback();
    saveState();
    render();
  }

  function toggleNotesMode() {
    if (state.completed || state.paused) return;
    state.notesMode = !state.notesMode;
    saveState();
    render();
  }

  function handleHint() {
    if (state.completed || state.paused) return;

    let target = -1;
    if (
      state.selected >= 0 &&
      state.puzzle[state.selected] === 0 &&
      state.board[state.selected] !== state.solution[state.selected]
    ) {
      target = state.selected;
    } else {
      const candidates = [];
      for (let i = 0; i < 81; i++) {
        if (state.puzzle[i] === 0 && state.board[i] !== state.solution[i]) {
          candidates.push(i);
        }
      }
      if (!candidates.length) return;
      target = candidates[Math.floor(Math.random() * candidates.length)];
    }

    const answer = state.solution[target];
    const changes = [
      { idx: target, prevVal: state.board[target], prevNote: state.notes[target] }
    ];
    state.board[target] = answer;
    state.notes[target] = 0;
    state.selected = target;

    const bit = 1 << (answer - 1);
    const peers = PEERS[target];
    for (let i = 0; i < peers.length; i++) {
      const p = peers[i];
      if (state.notes[p] & bit) {
        changes.push({ idx: p, prevVal: state.board[p], prevNote: state.notes[p] });
        state.notes[p] &= ~bit;
      }
    }

    pushHistory(changes);
    hideFeedback();
    triggerCellAnim(target, 'hint-flash');
    saveState();
    render();
    checkCompletion();
  }

  /* ------------------------------------------------------------------------
     New Game & Modals
     ------------------------------------------------------------------------ */

  function startNewGame(difficultyKey) {
    const diff = DIFFICULTIES[difficultyKey] ? difficultyKey : state.difficulty;
    hideModals();
    hideFeedback();
    stopTimer();
    els.loadingOverlay.hidden = false;

    // Defer generation by a frame so the spinner paints cleanly on harder puzzles
    global.setTimeout(() => {
      const generated = generatePuzzle(diff);
      state.difficulty = diff;
      state.puzzle = generated.puzzle;
      state.solution = generated.solution;
      state.board = generated.puzzle.slice();
      state.notes = new Array(81).fill(0);
      state.selected = state.puzzle.indexOf(0);
      state.notesMode = false;
      state.mistakes = 0;
      state.elapsedSeconds = 0;
      state.paused = false;
      state.autoPaused = false;
      state.completed = false;
      state.history = [];

      els.loadingOverlay.hidden = true;
      saveState();
      render();
      startTimer();
    }, 20);
  }

  function requestNewGame(difficultyKey) {
    const targetDiff = DIFFICULTIES[difficultyKey] ? difficultyKey : state.difficulty;
    if (hasProgress()) {
      pendingDifficulty = targetDiff;
      const isSwitch = targetDiff !== state.difficulty;
      els.confirmDesc.textContent = isSwitch
        ? `Switch to ${DIFFICULTIES[targetDiff].label}? Your current progress will be replaced.`
        : 'Your current progress will be replaced.';
      els.confirmModal.hidden = false;
      els.confirmOk.focus();
    } else {
      startNewGame(targetDiff);
    }
  }

  function showWinModal() {
    els.winDifficulty.textContent = DIFFICULTIES[state.difficulty].label;
    els.winTime.textContent = formatTime(state.elapsedSeconds);
    els.winMistakes.textContent = String(state.mistakes);
    els.winModal.hidden = false;
    els.winPlayAgain.focus();
  }

  function hideModals() {
    if (winModalTimer) {
      global.clearTimeout(winModalTimer);
      winModalTimer = null;
    }
    els.winModal.hidden = true;
    els.confirmModal.hidden = true;
    pendingDifficulty = null;
  }

  /* ------------------------------------------------------------------------
     Event Binding
     ------------------------------------------------------------------------ */

  function bindEvents() {
    // Difficulty tabs
    els.diffTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const diff = tab.dataset.difficulty;
        if (diff === state.difficulty && !state.completed) return;
        requestNewGame(diff);
      });
    });

    // Header actions
    els.colorModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.colorMode;
        if (nextMode === state.colorMode) return;
        applyColorMode(nextMode);
        saveState();
      });
    });

    els.themeToggle.addEventListener('click', () => {
      applyTheme(!state.darkMode);
      saveState();
    });

    els.newGameBtn.addEventListener('click', () => requestNewGame(state.difficulty));

    // Pause / Resume
    els.pauseBtn.addEventListener('click', () => setPaused(!state.paused));
    els.resumeBtn.addEventListener('click', () => setPaused(false));

    // Tool buttons
    els.undoBtn.addEventListener('click', handleUndo);
    els.eraseBtn.addEventListener('click', handleErase);
    els.notesBtn.addEventListener('click', toggleNotesMode);
    els.hintBtn.addEventListener('click', handleHint);

    // Win modal actions
    els.winPlayAgain.addEventListener('click', () => startNewGame(state.difficulty));
    els.winDiffBtns.forEach((btn) => {
      btn.addEventListener('click', () => startNewGame(btn.dataset.difficulty));
    });

    // Confirm modal actions
    els.confirmCancel.addEventListener('click', hideModals);
    els.confirmOk.addEventListener('click', () => {
      const target = pendingDifficulty || state.difficulty;
      startNewGame(target);
    });
    els.confirmModal.addEventListener('click', (e) => {
      if (e.target === els.confirmModal) hideModals();
    });

    // Keyboard controls
    document.addEventListener('keydown', (e) => {
      const key = e.key;

      // Close confirmation modal with Escape
      if (key === 'Escape') {
        if (!els.confirmModal.hidden) {
          e.preventDefault();
          hideModals();
          return;
        }
        if (state.paused && !state.completed) {
          e.preventDefault();
          setPaused(false);
          return;
        }
      }

      // Block game hotkeys when a modal is visible
      if (!els.winModal.hidden || !els.confirmModal.hidden) return;

      // Undo: Ctrl+Z / Cmd+Z (or plain U)
      if ((e.metaKey || e.ctrlKey) && key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }

      // Ignore remaining shortcuts while holding browser modifier keys
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (key === 'ArrowUp') {
        e.preventDefault();
        moveSelection(-1, 0);
      } else if (key === 'ArrowDown') {
        e.preventDefault();
        moveSelection(1, 0);
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        moveSelection(0, -1);
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        moveSelection(0, 1);
      } else if (key >= '1' && key <= '9') {
        e.preventDefault();
        handleDigitInput(Number(key));
      } else if (key === 'Backspace' || key === 'Delete' || key === '0') {
        e.preventDefault();
        handleErase();
      } else if (key.toLowerCase() === 'n') {
        e.preventDefault();
        toggleNotesMode();
      } else if (key.toLowerCase() === 'h') {
        e.preventDefault();
        handleHint();
      } else if (key.toLowerCase() === 'c') {
        e.preventDefault();
        applyColorMode(state.colorMode === 'color' ? 'bw' : 'color');
        saveState();
      } else if (key.toLowerCase() === 'u') {
        e.preventDefault();
        handleUndo();
      } else if (key.toLowerCase() === 'p' || key === ' ') {
        e.preventDefault();
        setPaused(!state.paused);
      }
    });

    // Save state & auto-pause timer on tab switch / background
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        state.autoPaused = true;
        stopTimer();
        saveState();
      } else {
        state.autoPaused = false;
        if (!state.paused && !state.completed) {
          startTimer();
        }
      }
    });

    global.addEventListener('pagehide', saveState);
    global.addEventListener('beforeunload', saveState);

    // Extra iOS Safari guard against accidental pinch-zoom gestures during rapid play
    ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
      document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */

  function init() {
    buildBoardDOM();
    buildNumpadDOM();
    bindEvents();

    const restored = loadState();
    applyTheme(state.darkMode);
    applyColorMode(state.colorMode);

    if (restored) {
      render();
      if (state.completed) {
        showWinModal();
      } else if (!state.paused) {
        startTimer();
      }
    } else {
      startNewGame('easy');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
