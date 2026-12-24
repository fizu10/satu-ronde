import { createInitialState, isValidState } from './logic.js';

export const KEY = 'satu-ronde:v1';
export const BROKEN_PREFIX = 'satu-ronde:rusak:';

/**
 * Data di memori yang selalu mengikuti localStorage.
 * `problem`: null, 'broken' (data lama rusak dan sudah disalin),
 * atau 'unsaved' (penyimpanan gagal, data hanya ada di memori).
 */
export function createStore(getStorage, nowMs = Date.now) {
  let state = createInitialState();
  let problem = null;
  let memoryOnly = false; // jangan baca ulang: isi memori lebih baru dari penyimpanan
  let locked = false; // data rusak gagal disalin: jangan pernah menimpanya

  function write(next) {
    if (locked) return;
    try {
      getStorage().setItem(KEY, JSON.stringify(next));
      if (problem === 'unsaved') problem = null;
      memoryOnly = false;
    } catch {
      problem = 'unsaved';
      memoryOnly = true;
    }
  }

  function parse(raw) {
    try {
      const data = JSON.parse(raw);
      return isValidState(data) ? data : null;
    } catch {
      return null;
    }
  }

  function reload() {
    if (memoryOnly) return state;
    let raw;
    try {
      raw = getStorage().getItem(KEY);
    } catch {
      problem = 'unsaved';
      memoryOnly = true;
      return state;
    }
    if (raw === null) {
      state = createInitialState();
      return state;
    }
    const data = parse(raw);
    if (data) {
      state = data;
      return state;
    }
    state = createInitialState();
    try {
      getStorage().setItem(BROKEN_PREFIX + nowMs(), raw);
      problem = 'broken';
    } catch {
      problem = 'unsaved';
      memoryOnly = true;
      locked = true;
      return state;
    }
    write(state);
    return state;
  }

  reload();

  return {
    get state() { return state; },
    get problem() { return problem; },
    reload,
    /** Baca ulang, terapkan fn(state), lalu simpan jika hasilnya berbeda. */
    update(fn) {
      const current = reload();
      const next = fn(current);
      if (next !== current) {
        state = next;
        write(next);
      }
      return state;
    },
  };
}
