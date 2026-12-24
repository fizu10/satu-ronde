import * as L from './logic.js';
import { createMusic } from './music.js';
import { createSettings, toast } from './settings.js';
import { createStore, KEY } from './store.js';

const $ = (id) => document.getElementById(id);
const nowSec = () => Math.floor(Date.now() / 1000);
const store = createStore(() => localStorage);
const music = createMusic();
const renderSettings = createSettings(store, nowSec);

const PROBLEMS = {
  broken: 'Data lama tidak bisa dibaca. Salinannya disimpan di browser ini, dan aplikasi mulai dari data awal.',
  unsaved: 'Data tidak bisa disimpan di browser ini. Ronde tetap jalan, tapi catatannya bisa hilang.',
};
const DOUBLE_TAP_MS = 400;
const CHIME_MAX_LATE_SEC = 60;

const HEADINGS = {
  home: 'home-focus', round: 'round-focus', done: 'done-title', offer: 'offer-title',
  choose: 'choose-title', game: 'game-title', ask: 'ask-title', week: 'week-title',
  settings: 'settings-title',
};
// Layar dengan navigasi, dan tab yang ditandai.
const NAV_TAB = { home: 'home', offer: 'home', choose: 'home', week: 'week', settings: 'settings' };
const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MAX_DOTS = 5;

let view = null; // salah satu kunci HEADINGS
let viewShownAt = -Infinity;
let shownFocusId = null; // pilihan `Ganti`, sengaja tidak disimpan
let useChosenTime = false; // pakai durasi pilihan walau sedang mode kembali
let runningId = null; // sesi berjalan yang sedang tampil
let doneFocusId = null;
let gameWasRunning = false; // agar pengingat hanya dikirim saat rencana baru saja habis

// ---------- Gambar ----------

const SVG = 'http://www.w3.org/2000/svg';

function addCircle(parent, attributes) {
  const circle = document.createElementNS(SVG, 'circle');
  for (const [name, value] of Object.entries(attributes)) circle.setAttribute(name, value);
  parent.append(circle);
}

// Tiap helai kuas: [jari-jari, tebal, geser x, geser y, sudut mulai, panjang %].
const BRISTLES = [
  [84, 9, 0, 0, -78, 95],
  [89.5, 4, 1, 0, -80, 92],
  [93.5, 1.6, 1.5, -0.5, -76, 84],
  [78, 4.5, -1, 1, -74, 89],
  [74, 1.8, -1.5, 1.5, -70, 78],
  [71, 0.9, -2, 2, -62, 60],
];

/** Lingkaran kuas dengan sisa `fraction` (0 sampai 1). */
function drawEnso(svg, fraction) {
  if (!svg.childElementCount) {
    for (const [r, width, dx, dy, angle] of BRISTLES) {
      addCircle(svg, {
        cx: 100 + dx, cy: 100 + dy, r, pathLength: 100,
        'stroke-width': width, transform: `rotate(${angle} 100 100)`,
      });
    }
  }
  BRISTLES.forEach(([, , , , , length], i) => {
    svg.children[i].setAttribute('stroke-dasharray', `${length * fraction} 100`);
  });
}

function drawWaves() {
  const draw = (id, centers) => {
    for (const [cx, cy] of centers) {
      for (const r of [29, 20, 11]) addCircle($(id), { cx, cy, r });
    }
  };
  draw('waves', [[0, 0], [60, 0], [30, 15], [0, 30], [60, 30], [30, 45]]);
  draw('crests', [[0, 30], [60, 30], [30, 45]]); // baris teratas, tepinya melengkung
}

// ---------- Tampilan ----------

function setText(id, text) {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

function show(name) {
  if (view === name) return;
  const first = view === null;
  view = name;
  for (const v of Object.keys(HEADINGS)) $(`view-${v}`).hidden = v !== name;
  $('nav').hidden = !NAV_TAB[name];
  for (const tab of ['home', 'week', 'settings']) {
    if (NAV_TAB[name] === tab) $(`nav-${tab}`).setAttribute('aria-current', 'page');
    else $(`nav-${tab}`).removeAttribute('aria-current');
  }
  toast('');
  scrollTo(0, 0);
  if (first) return;
  viewShownAt = performance.now();
  $(HEADINGS[name]).focus();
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

function homeSec(now) {
  return useChosenTime ? L.roundMinutes(store.state) * 60 : L.offeredSec(store.state, now);
}

/** Mode kembali menawarkan 5 menit, padahal pengguna memilih durasi lain. */
function isShortened(now) {
  return homeSec(now) !== L.roundMinutes(store.state) * 60;
}

function renderHome(now) {
  const { state, problem } = store;
  const focus = shownFocus();
  const returning = L.isReturnMode(state, now);
  setText('home-status', statusText(L.todaySummary(state, now)));
  setText('home-focus', focus.name);
  setText('home-step', focus.next_step);
  setText('btn-start', `Mulai ${homeSec(now) / 60} menit`);
  $('home-return').hidden = !returning || useChosenTime;
  setText('btn-time', isShortened(now) ? `Pakai ${L.roundMinutes(state)} menit` : 'Ubah waktu');
  $('btn-swap').hidden = L.suggestFocuses(state).length < 2;
  $('home-problem').hidden = !problem;
  $('btn-restore').hidden = problem !== 'broken';
  if (problem) setText('home-problem', PROBLEMS[problem]);
}

function renderRound(active, now) {
  const left = L.remainingSec(active, now);
  const focus = store.state.focuses.find((f) => f.id === active.focus_id);
  const pad = (n) => String(n).padStart(2, '0');
  setText('round-time', `${pad(Math.floor(left / 60))}:${pad(left % 60)}`);
  setText('round-focus', focus.name);
  setText('round-step', focus.next_step);
  drawEnso($('round-enso'), left / active.planned_sec);
}

function clockText(sec) {
  const d = new Date(sec * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

function leftText(sec) {
  const minutes = Math.ceil(sec / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return ['Sisa', h && `${h} jam`, m && `${m} menit`].filter(Boolean).join(' ');
}

function renderGame(active, now) {
  const left = L.remainingSec(active, now);
  setText('game-title', `Selamat main. Rencana selesai ${clockText(now + left)}.`);
  setText('game-left', leftText(left));
  $('btn-remind').hidden = !canRemind() || Notification.permission !== 'default';
}

function renderWeek(now) {
  const week = L.weekSummary(store.state, now);
  $('week-days').replaceChildren(...week.days.map(({ day, weekday, rounds }, i) => {
    const column = document.createElement('li');
    const dots = document.createElement('div');
    const label = document.createElement('div');
    dots.className = 'dots';
    dots.setAttribute('role', 'img');
    dots.setAttribute('aria-label', `${rounds} ronde`);
    for (let n = 0; n < Math.min(rounds, MAX_DOTS); n++) dots.append(document.createElement('i'));
    if (rounds > MAX_DOTS) dots.append(`+${rounds - MAX_DOTS}`);
    label.className = 'day';
    label.append(WEEKDAYS[weekday], document.createElement('br'), String(Number(day.slice(8))));
    column.append(dots, label);
    if (i === 6) column.setAttribute('aria-current', 'date');
    return column;
  }));
  const hours = week.gameHours.toLocaleString('id-ID');
  setText('week-active', String(week.activeDays));
  setText('week-minutes', String(week.minutes));
  setText('week-game', week.isEstimated ? `±${hours}` : hours);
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
  useChosenTime = false;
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
    runningId = active.id;
    renderRound(active, now);
    show('round');
    keepAwake();
    syncMusic();
    return;
  }

  if (active?.kind === 'game') {
    const result = L.evaluateActive(active, now);
    if (result.type === 'close') {
      closeSession(active, result.session);
      return;
    }
    runningId = active.id;
    if (result.type === 'ask') {
      if (gameWasRunning) remind();
      gameWasRunning = false;
      show('ask');
      return;
    }
    gameWasRunning = true;
    renderGame(active, now);
    show('game');
    return;
  }

  if (runningId) { // ditutup dari tab lain
    const ended = store.state.sessions.find((s) => s.id === runningId);
    leaveSession();
    if (ended?.kind === 'round' && ended.status === 'done') openDone(ended.focus_id);
    else goHome();
    return;
  }

  if (view === 'week') renderWeek(now);
  else if (view === null || view === 'home') {
    renderHome(now);
    show('home');
  }
}

/** Tutup sesi yang sedang tampil, lalu kembali ke layar utama. */
function closeSession(active, session) {
  store.update((s) => (s.active?.id === active.id ? L.closeActive(s, session) : s));
  leaveSession();
  goHome();
}

function finishRound(active, { session, showDone }, now) {
  store.update((s) => (s.active?.id === active.id ? L.closeActive(s, session) : s));
  leaveSession();
  if (now - active.started_at - active.planned_sec <= CHIME_MAX_LATE_SEC) signalEnd();
  navigator.storage?.persist?.().catch(() => {});
  if (showDone) openDone(active.focus_id);
  else goHome();
}

function leaveSession() {
  runningId = null;
  gameWasRunning = false;
  releaseAwake();
  syncMusic();
}

function startSession(kind, focusId, plannedSec) {
  const now = nowSec();
  store.update((s) => L.startSession(s, {
    id: crypto.randomUUID(),
    kind,
    focusId,
    plannedSec: plannedSec ?? L.offeredSec(s, now),
    now,
  }));
  sync();
}

function openGame() {
  const now = nowSec();
  if (store.reload().active) return sync();
  if (!L.shouldOfferRound(store.state, now)) return show('choose');
  store.update((s) => L.markOfferShown(s, now));
  const focus = shownFocus();
  setText('offer-focus', focus.next_step ? `${focus.name}: ${focus.next_step}` : focus.name);
  show('offer');
}

/** Sesi game yang sedang tampil, atau null jika sudah ditutup di tab lain. */
function currentGame() {
  const { active } = store.reload();
  if (active?.kind === 'game' && active.id === runningId) return active;
  sync();
  return null;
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
    if (!audio) {
      audio = new AudioContext();
      audio.addEventListener('statechange', syncMusic);
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch {
    // Tanpa suara, ronde tetap berjalan.
  }
}

// Menyala secara bawaan. Pilihan disimpan di `meta`.
const musicOn = () => store.state.meta.music_on !== false;

function syncMusic() {
  const inRound = runningId !== null && view === 'round';
  setText('btn-music', musicOn() ? 'Matikan musik' : 'Nyalakan musik');
  if (inRound && musicOn() && audio?.state === 'running') music.play(audio);
  else music.stop();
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

// ---------- Pengingat di laptop ----------

// Di HP browser bisa dihentikan sistem saat main, jadi pengingat tidak ditawarkan.
function canRemind() {
  return 'Notification' in window && matchMedia('(pointer: fine)').matches;
}

function remind() {
  if (!canRemind() || Notification.permission !== 'granted') return;
  try {
    new Notification('Waktu main sesuai rencana sudah habis.', {
      tag: 'satu-ronde-game', icon: 'icons/icon-192.png',
    });
  } catch {
    // Browser menolak. Pertanyaan tetap tampil di aplikasi.
  }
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

// Ketukan ganda jatuh di tombol layar berikutnya. Abaikan ketukan tepat setelah layar berganti.
document.addEventListener('click', (event) => {
  if (performance.now() - viewShownAt >= DOUBLE_TAP_MS) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

$('btn-start').addEventListener('click', () => {
  startSession('round', shownFocus().id, homeSec(nowSec()));
});

$('btn-time').addEventListener('click', () => {
  const now = nowSec();
  if (!isShortened(now)) return openSettings();
  useChosenTime = true;
  renderHome(now);
});

$('btn-swap').addEventListener('click', () => {
  const list = L.suggestFocuses(store.state);
  const index = list.findIndex((f) => f.id === shownFocus().id);
  shownFocusId = list[(index + 1) % list.length].id;
  renderHome(nowSec());
});

$('btn-music').addEventListener('click', () => {
  store.update((s) => ({ ...s, meta: { ...s.meta, music_on: s.meta.music_on === false } }));
  syncMusic();
});

$('btn-stop').addEventListener('click', () => {
  const { active } = store.reload();
  if (active?.id !== runningId) return sync();
  const now = nowSec();
  const session = L.stopRound(active, now);
  if (session?.status === 'done') return sync();
  closeSession(active, session);
});

$('btn-again').addEventListener('click', () => {
  saveNextStep();
  startSession('round', doneFocusId);
});

$('btn-enough').addEventListener('click', () => {
  saveNextStep();
  goHome();
});

$('btn-game').addEventListener('click', openGame);
$('btn-done-game').addEventListener('click', () => {
  saveNextStep();
  openGame();
});

$('btn-offer-yes').addEventListener('click', () =>
  startSession('round', shownFocus().id, L.RETURN_SEC));
$('btn-offer-no').addEventListener('click', () => show('choose'));

for (const button of document.querySelectorAll('[data-hours]')) {
  button.addEventListener('click', () =>
    startSession('game', null, Number(button.dataset.hours) * 3600));
}

for (const id of ['btn-game-stop', 'btn-ask-now']) {
  $(id).addEventListener('click', () => {
    const active = currentGame();
    if (active) closeSession(active, L.finishGameNow(active, nowSec()));
  });
}
$('btn-ask-plan').addEventListener('click', () => {
  const active = currentGame();
  if (active) closeSession(active, L.finishGameAsPlanned(active));
});
$('btn-ask-more').addEventListener('click', () => {
  if (!currentGame()) return;
  store.update((s) => ({ ...s, active: L.extendGame(s.active, nowSec()) }));
  sync();
});

$('btn-remind').addEventListener('click', async () => {
  await Notification.requestPermission();
  sync();
});

$('nav-home').addEventListener('click', goHome);
function openSettings() {
  renderSettings();
  show('settings');
}

$('nav-settings').addEventListener('click', openSettings);
$('btn-restore').addEventListener('click', () => {
  openSettings();
  $('data-title').scrollIntoView();
});

$('nav-week').addEventListener('click', () => {
  renderWeek(nowSec());
  show('week');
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
    if (view === 'settings') document.activeElement?.blur(); // simpan isian yang belum selesai
    return;
  }
  store.reload();
  sync();
});

addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  store.reload();
  sync();
  if (view === 'settings') renderSettings();
});

for (const svg of document.querySelectorAll('.enso-pale')) drawEnso(svg, 1);
drawWaves();

function tick() {
  setTimeout(tick, 1000 - (Date.now() % 1000) + 5); // dijadwalkan dulu, agar detak tidak putus jika sync gagal
  sync();
}

tick();
registerWorker();
