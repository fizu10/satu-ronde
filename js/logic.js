// Fungsi murni. Waktu sekarang selalu diberikan sebagai parameter (Unix detik).

export const SCHEMA = 1;
export const MAX_ACTIVE = 3;
export const NAME_MAX = 40;
export const STEP_MAX = 140;
export const NORMAL_SEC = 600;
export const RETURN_SEC = 300;

const DAY_START_HOUR = 4;
const RETURN_AFTER_DAYS = 3;
const MIN_ROUND_SEC = 60;
const DONE_SCREEN_SEC = 3600;
const GAME_ASK_SEC = 3 * 3600;
const GAME_EXTEND_SEC = 1800;

export function createInitialState() {
  const focus = (id, name, next_step, sort_order, is_active) => ({
    id, name, next_step, sort_order, is_active, updated_at: 0,
  });
  return {
    schema: SCHEMA,
    focuses: [
      focus('baca', 'Baca buku', 'Buka buku dan baca 2 halaman', 1, true),
      focus('ai', 'Belajar AI/LLM', 'Lanjut week 2, hari ke-3', 2, true),
      focus('jepang', 'Bahasa Jepang', 'Latihan sapaan (aisatsu) dengan suara', 3, true),
      focus('ta', 'Proposal TA', 'Buka draft dan rapikan satu paragraf', 4, false),
    ],
    sessions: [],
    active: null,
    meta: { offer_shown_day: null, last_backup_at: null },
  };
}

// ---------- Hari logis ----------

/** Hari logis 'YYYY-MM-DD' di zona waktu perangkat, berganti pukul 04.00. */
export function logicalDay(sec) {
  const d = new Date(sec * 1000);
  const shift = d.getHours() < DAY_START_HOUR ? 1 : 0;
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - shift);
  const pad = (n) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** Jumlah hari kalender dari a ke b. */
export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

// ---------- Saran ----------

/** Fokus aktif: belum pernah dikerjakan dulu, lalu yang paling lama tidak dikerjakan. */
export function suggestFocuses(state) {
  const last = new Map();
  for (const s of state.sessions) {
    if (s.kind !== 'round') continue;
    last.set(s.focus_id, Math.max(last.get(s.focus_id) ?? 0, s.started_at));
  }
  return state.focuses
    .filter((f) => f.is_active)
    .sort((a, b) =>
      (last.get(a.id) ?? -1) - (last.get(b.id) ?? -1) || a.sort_order - b.sort_order);
}

export function isReturnMode(state, now) {
  const done = state.sessions.filter((s) => s.kind === 'round' && s.status === 'done');
  if (done.length === 0) return true;
  const last = done.reduce((max, s) => Math.max(max, s.started_at), 0);
  return daysBetween(logicalDay(last), logicalDay(now)) >= RETURN_AFTER_DAYS;
}

export function offeredSec(state, now) {
  return isReturnMode(state, now) ? RETURN_SEC : NORMAL_SEC;
}

/** Ronde `done` dan menit (`done` + `stopped`) pada hari logis ini. */
export function todaySummary(state, now) {
  const today = logicalDay(now);
  const rounds = state.sessions.filter(
    (s) => s.kind === 'round' && logicalDay(s.started_at) === today);
  return {
    rounds: rounds.filter((s) => s.status === 'done').length,
    minutes: Math.round(rounds.reduce((sum, s) => sum + s.duration_sec, 0) / 60),
  };
}

// ---------- Ringkasan 7 hari ----------

function addDays(day, n) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}

/** 7 hari logis terakhir. Sesi dihitung pada hari logis saat dimulai. */
export function weekSummary(state, now) {
  const today = logicalDay(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6);
    return { day, weekday: new Date(day).getUTCDay(), rounds: 0 };
  });
  const byDay = new Map(days.map((d) => [d.day, d]));
  let roundSec = 0;
  let gameSec = 0;
  let isEstimated = false;
  for (const s of state.sessions) {
    const day = byDay.get(logicalDay(s.started_at));
    if (!day) continue;
    if (s.kind === 'game') {
      gameSec += s.duration_sec;
      isEstimated ||= s.is_estimated;
    } else {
      roundSec += s.duration_sec;
      if (s.status === 'done') day.rounds += 1;
    }
  }
  return {
    days,
    activeDays: days.filter((d) => d.rounds > 0).length,
    minutes: Math.round(roundSec / 60),
    gameHours: Math.round(gameSec / 360) / 10,
    isEstimated,
  };
}

// ---------- Tawaran sebelum game ----------

/** Satu kali per hari logis, hanya jika belum ada ronde `done`. */
export function shouldOfferRound(state, now) {
  return state.meta.offer_shown_day !== logicalDay(now) && todaySummary(state, now).rounds === 0;
}

export function markOfferShown(state, now) {
  return { ...state, meta: { ...state.meta, offer_shown_day: logicalDay(now) } };
}

// ---------- Sesi ----------

export function elapsedSec(active, now) {
  return Math.max(0, now - active.started_at);
}

export function remainingSec(active, now) {
  return Math.max(0, active.planned_sec - elapsedSec(active, now));
}

/** Tidak mengubah apa pun jika masih ada sesi yang berjalan. */
export function startSession(state, { id, kind, focusId = null, plannedSec, now }) {
  if (state.active) return state;
  return {
    ...state,
    active: { id, kind, focus_id: focusId, started_at: now, planned_sec: plannedSec },
  };
}

function closed(active, durationSec, status = 'done', isEstimated = false) {
  return {
    id: active.id,
    kind: active.kind,
    focus_id: active.focus_id,
    started_at: active.started_at,
    planned_sec: active.planned_sec,
    duration_sec: durationSec,
    status,
    is_estimated: isEstimated,
  };
}

/**
 * Keadaan sesi aktif saat ini:
 * - running: masih berjalan
 * - ask: rencana game sudah habis, tanyakan ke pengguna
 * - close: tutup dengan `session`; `showDone` menandai layar selesai perlu tampil
 */
export function evaluateActive(active, now) {
  if (remainingSec(active, now) > 0) return { type: 'running' };
  const overdue = elapsedSec(active, now) - active.planned_sec;
  if (active.kind === 'round') {
    return {
      type: 'close',
      session: closed(active, active.planned_sec),
      showDone: overdue < DONE_SCREEN_SEC,
    };
  }
  if (overdue <= GAME_ASK_SEC) return { type: 'ask' };
  return {
    type: 'close',
    session: closed(active, active.planned_sec, 'done', true),
    showDone: false,
  };
}

/** Hasil tombol `Berhenti`. null berarti sesi dibuang. */
export function stopRound(active, now) {
  const elapsed = elapsedSec(active, now);
  if (elapsed >= active.planned_sec) return closed(active, active.planned_sec);
  if (elapsed < MIN_ROUND_SEC) return null;
  return closed(active, elapsed, 'stopped');
}

/** `Selesai main` dan `Barusan selesai`. */
export function finishGameNow(active, now) {
  return closed(active, elapsedSec(active, now));
}

/** `Sesuai rencana`. */
export function finishGameAsPlanned(active) {
  return closed(active, active.planned_sec, 'done', true);
}

/** `Masih main`: rencana baru berakhir 30 menit dari sekarang. */
export function extendGame(active, now) {
  return { ...active, planned_sec: elapsedSec(active, now) + GAME_EXTEND_SEC };
}

/** Kosongkan sesi aktif dan simpan `session` jika ada. */
export function closeActive(state, session) {
  const known = session && state.sessions.some((s) => s.id === session.id);
  return {
    ...state,
    active: null,
    sessions: session && !known ? [...state.sessions, session] : state.sessions,
  };
}

// ---------- Fokus ----------

/** Mengembalikan state yang sama jika teksnya tidak berubah. */
export function setNextStep(state, focusId, text, now) {
  const next = text.trim().slice(0, STEP_MAX);
  const current = state.focuses.find((f) => f.id === focusId);
  if (!current || current.next_step === next) return state;
  return {
    ...state,
    focuses: state.focuses.map((f) =>
      f === current ? { ...f, next_step: next, updated_at: now } : f),
  };
}

// ---------- Validasi ----------

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isId = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 100;
const uniqueIds = (list) => new Set(list.map((x) => x.id)).size === list.length;

function validFocus(f) {
  return isObject(f) && isId(f.id)
    && typeof f.name === 'string' && f.name.trim().length >= 1 && f.name.length <= NAME_MAX
    && typeof f.next_step === 'string' && f.next_step.length <= STEP_MAX
    && Number.isFinite(f.sort_order)
    && typeof f.is_active === 'boolean'
    && isCount(f.updated_at);
}

function validRunning(s, focusIds) {
  return isObject(s) && isId(s.id)
    && ((s.kind === 'round' && focusIds.has(s.focus_id))
      || (s.kind === 'game' && s.focus_id === null))
    && isCount(s.started_at)
    && isCount(s.planned_sec) && s.planned_sec > 0;
}

function validSession(s, focusIds) {
  return validRunning(s, focusIds)
    && isCount(s.duration_sec)
    && (s.status === 'done' || (s.status === 'stopped' && s.kind === 'round'))
    && typeof s.is_estimated === 'boolean';
}

/** Isi file cadangan: { schema, focuses, sessions }. */
export function isValidBackup(data) {
  if (!isObject(data) || data.schema !== SCHEMA) return false;
  if (!Array.isArray(data.focuses) || !Array.isArray(data.sessions)) return false;
  if (!data.focuses.every(validFocus) || !uniqueIds(data.focuses)) return false;
  const activeCount = data.focuses.filter((f) => f.is_active).length;
  if (activeCount < 1 || activeCount > MAX_ACTIVE) return false;
  const focusIds = new Set(data.focuses.map((f) => f.id));
  return data.sessions.every((s) => validSession(s, focusIds)) && uniqueIds(data.sessions);
}

export function isValidState(data) {
  if (!isValidBackup(data) || !isObject(data.meta)) return false;
  const focusIds = new Set(data.focuses.map((f) => f.id));
  return data.active === null || validRunning(data.active, focusIds);
}

// ---------- Cadangan dan gabung ----------

export function createBackup(state) {
  return { schema: SCHEMA, focuses: state.focuses, sessions: state.sessions };
}

const pickFocus = ({ id, name, next_step, sort_order, is_active, updated_at }) =>
  ({ id, name, next_step, sort_order, is_active, updated_at });

/**
 * Gabungkan cadangan ke state. Melempar error tanpa mengubah apa pun jika tidak valid.
 * Fokus yang diarsipkan karena batas 3 tetap memakai updated_at lamanya, supaya
 * penyesuaian di perangkat ini tidak menimpa pilihan di perangkat lain.
 */
export function mergeBackup(state, backup) {
  if (!isValidBackup(backup)) throw new Error('Cadangan tidak valid');

  const focuses = new Map(state.focuses.map((f) => [f.id, f]));
  for (const incoming of backup.focuses) {
    const local = focuses.get(incoming.id);
    if (!local || incoming.updated_at > local.updated_at) {
      focuses.set(incoming.id, pickFocus(incoming));
    }
  }

  const activeHere = new Set(state.focuses.filter((f) => f.is_active).map((f) => f.id));
  let merged = [...focuses.values()];
  const activeCount = merged.filter((f) => f.is_active).length;
  if (activeCount > MAX_ACTIVE) {
    merged = merged.map((f) => (activeHere.has(f.id) ? f : { ...f, is_active: false }));
  } else if (activeCount === 0) {
    merged = merged.map((f) => (activeHere.has(f.id) ? { ...f, is_active: true } : f));
  }

  const knownIds = new Set(state.sessions.map((s) => s.id));
  if (state.active) knownIds.add(state.active.id);
  const added = backup.sessions
    .filter((s) => !knownIds.has(s.id))
    .map((s) => closed(s, s.duration_sec, s.status, s.is_estimated));

  return {
    state: { ...state, focuses: merged, sessions: [...state.sessions, ...added] },
    added: added.length,
  };
}
