import * as L from './logic.js';
import { createStore, KEY } from './store.js';

const $ = (id) => document.getElementById(id);
const nowSec = () => Math.floor(Date.now() / 1000);
const store = createStore(() => localStorage);

const PROBLEMS = {
  broken: 'Data lama tidak bisa dibaca. Salinannya disimpan di browser ini, dan aplikasi mulai dari data awal.',
  unsaved: 'Data tidak bisa disimpan di browser ini. Ronde tetap jalan, tapi catatannya bisa hilang.',
};
const DOUBLE_TAP_MS = 700;
const CHIME_MAX_LATE_SEC = 60;

let view = null; // 'home' | 'round' | 'done'
let shownFocusId = null; // pilihan `Ganti`, sengaja tidak disimpan
let runningId = null; // sesi yang sedang tampil di layar ronde
let doneFocusId = null;
let roundShownAt = 0;

// ---------- Tampilan ----------

function setText(id, text) {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

function show(name) {
  if (view === name) return;
  const first = view === null;
  view = name;
  for (const v of ['home', 'round', 'done']) $(`view-${v}`).hidden = v !== name;
  scrollTo(0, 0);
  if (!first) $({ home: 'home-focus', round: 'round-focus', done: 'done-title' }[name]).focus();
}

function shownFocus() {
  const list = L.suggestFocuses(store.state);
  return list.find((f) => f.id === shownFocusId) ?? list[0];
}

function statusText({ rounds, minutes }) {
  if (rounds > 0) return `Hari ini: ${rounds} ronde, ${minutes} menit`;
  if (minutes > 0) return `Hari ini: ${minutes} menit`;
  return 'Belum ada ronde hari ini. Satu saja cukup.';
}

function renderHome(now) {
  const { state, problem } = store;
  const focus = shownFocus();
  const returning = L.isReturnMode(state, now);
  setText('home-status', statusText(L.todaySummary(state, now)));
  setText('home-focus', focus.name);
  setText('home-step', focus.next_step);
  setText('btn-start', `Mulai ${L.offeredSec(state, now) / 60} menit`);
  $('home-return').hidden = !returning;
  $('btn-swap').hidden = L.suggestFocuses(state).length < 2;
  $('home-problem').hidden = !problem;
  if (problem) setText('home-problem', PROBLEMS[problem]);
}

function renderRound(active, now) {
  const left = L.remainingSec(active, now);
  const focus = store.state.focuses.find((f) => f.id === active.focus_id);
  const pad = (n) => String(n).padStart(2, '0');
  setText('round-time', `${pad(Math.floor(left / 60))}:${pad(left % 60)}`);
  setText('round-focus', focus.name);
  setText('round-step', focus.next_step);
  $('dial-left').setAttribute('stroke-dashoffset', 100 - (left / active.planned_sec) * 100);
}

function openDone(focusId) {
  const focus = store.state.focuses.find((f) => f.id === focusId);
  doneFocusId = focusId;
  setText('done-focus', focus.name);
  $('done-step').value = focus.next_step;
  show('done');
}

function goHome() {
  shownFocusId = null;
  renderHome(nowSec());
  show('home');
}

// ---------- Siklus sesi ----------

/** Samakan layar dengan data dan waktu. Aman dipanggil kapan saja. */
function sync() {
  const now = nowSec();
  const { active } = store.state;

  if (active?.kind === 'round') {
    const result = L.evaluateActive(active, now);
    if (result.type === 'close') {
      finishRound(active, result, now);
      return;
    }
    if (runningId !== active.id) {
      runningId = active.id;
      roundShownAt = performance.now();
    }
    renderRound(active, now);
    show('round');
    keepAwake();
    return;
  }

  if (runningId) { // ditutup dari tab lain
    const ended = store.state.sessions.find((s) => s.id === runningId);
    endRoundView();
    if (ended?.status === 'done') openDone(ended.focus_id);
    else goHome();
    return;
  }

  if (view === 'done') return;
  renderHome(now);
  show('home');
}

function finishRound(active, { session, showDone }, now) {
  store.update((s) => (s.active?.id === active.id ? L.closeActive(s, session) : s));
  endRoundView();
  if (now - active.started_at - active.planned_sec <= CHIME_MAX_LATE_SEC) signalEnd();
  navigator.storage?.persist?.().catch(() => {});
  if (showDone) openDone(active.focus_id);
  else goHome();
}

function endRoundView() {
  runningId = null;
  releaseAwake();
}

function startRound(focusId) {
  const now = nowSec();
  store.update((s) => L.startSession(s, {
    id: crypto.randomUUID(),
    kind: 'round',
    focusId,
    plannedSec: L.offeredSec(s, now),
    now,
  }));
  sync();
}

function saveNextStep() {
  if (view !== 'done') return;
  store.update((s) => L.setNextStep(s, doneFocusId, $('done-step').value, nowSec()));
}

// ---------- Layar tetap menyala ----------

let wakeLock = null;
let wakePending = false;

async function keepAwake() {
  if (wakeLock || wakePending || document.hidden || !navigator.wakeLock) return;
  wakePending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    wakeLock = lock;
    if (!runningId) releaseAwake();
  } catch {
    // Ditolak, misalnya karena baterai lemah. Ronde tetap berjalan.
  } finally {
    wakePending = false;
  }
}

function releaseAwake() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

// ---------- Suara dan getar ----------

let audio = null;

// Browser hanya mengizinkan suara setelah ada ketukan.
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch {
    // Tanpa suara, ronde tetap berjalan.
  }
}

function signalEnd() {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([200, 100, 200]);
  if (audio?.state !== 'running') return;
  [660, 880].forEach((frequency, i) => {
    const start = audio.currentTime + i * 0.22;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.25, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.5);
  });
}

// ---------- Offline dan versi baru ----------

let waitingWorker = null;

function offerUpdate(worker) {
  waitingWorker = worker;
  $('home-update').hidden = false;
}

async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    const watch = (worker) => worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
    });
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
  } catch {
    // Tanpa service worker, aplikasi tetap berjalan selama ada koneksi.
  }
}

// ---------- Interaksi ----------

$('btn-start').addEventListener('click', () => startRound(shownFocus().id));

$('btn-swap').addEventListener('click', () => {
  const list = L.suggestFocuses(store.state);
  const index = list.findIndex((f) => f.id === shownFocus().id);
  shownFocusId = list[(index + 1) % list.length].id;
  renderHome(nowSec());
});

$('btn-stop').addEventListener('click', () => {
  // Ketukan ganda pada `Mulai` jatuh di tombol ini. Jangan langsung menghentikan.
  if (performance.now() - roundShownAt < DOUBLE_TAP_MS) return;
  const { active } = store.reload();
  if (active?.id !== runningId) return sync();
  const now = nowSec();
  const session = L.stopRound(active, now);
  if (session?.status === 'done') return sync();
  store.update((s) => (s.active?.id === active.id ? L.closeActive(s, session) : s));
  endRoundView();
  goHome();
});

$('btn-again').addEventListener('click', () => {
  saveNextStep();
  startRound(doneFocusId);
});

$('btn-enough').addEventListener('click', () => {
  saveNextStep();
  goHome();
});

$('done-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('done-step').blur();
});
$('done-step').addEventListener('change', saveNextStep);

$('btn-update').addEventListener('click', () => {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  waitingWorker.postMessage('skip-waiting');
});

document.addEventListener('click', unlockAudio);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    saveNextStep();
    return;
  }
  store.reload();
  sync();
});

addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  store.reload();
  sync();
});

function tick() {
  sync();
  setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
}

tick();
registerWorker();
