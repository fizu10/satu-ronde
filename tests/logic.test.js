import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

// Waktu lokal, agar test lulus di zona waktu mana pun.
const at = (y, m, d, h = 12, min = 0, s = 0) =>
  Math.floor(new Date(y, m - 1, d, h, min, s).getTime() / 1000);

let counter = 0;
const round = (focus_id, started_at, extra = {}) => ({
  id: `s${++counter}`, kind: 'round', focus_id, started_at,
  planned_sec: 600, duration_sec: 600, status: 'done', is_estimated: false, ...extra,
});
const withSessions = (...sessions) => ({ ...L.createInitialState(), sessions });
const active = (kind, started_at, planned_sec) => ({
  id: 'a1', kind, focus_id: kind === 'round' ? 'baca' : null, started_at, planned_sec,
});
const NOW = at(2026, 12, 24);

describe('data awal', () => {
  test('valid, 3 fokus aktif, ID tetap', () => {
    const s = L.createInitialState();
    assert.ok(L.isValidState(s));
    assert.deepEqual(s.focuses.map((f) => [f.id, f.is_active]),
      [['baca', true], ['ai', true], ['jepang', true], ['ta', false]]);
  });
});

describe('hari logis', () => {
  test('berganti pukul 04.00', () => {
    assert.equal(L.logicalDay(at(2026, 12, 24, 3, 59, 59)), '2026-12-23');
    assert.equal(L.logicalDay(at(2026, 12, 24, 4, 0, 0)), '2026-12-24');
  });
  test('pukul 01.00 masuk hari sebelumnya, juga lintas tahun', () => {
    assert.equal(L.logicalDay(at(2026, 12, 24, 1)), '2026-12-23');
    assert.equal(L.logicalDay(at(2027, 1, 1, 1)), '2026-12-31');
  });
  test('selisih hari', () => {
    assert.equal(L.daysBetween('2026-12-30', '2027-01-02'), 3);
    assert.equal(L.daysBetween('2026-12-24', '2026-12-24'), 0);
  });
});

describe('pemilihan fokus', () => {
  const ids = (state) => L.suggestFocuses(state).map((f) => f.id);
  test('tanpa riwayat memakai urutan pengaturan, tanpa arsip', () => {
    assert.deepEqual(ids(L.createInitialState()), ['baca', 'ai', 'jepang']);
  });
  test('belum pernah didahulukan, lalu yang paling lama', () => {
    assert.deepEqual(ids(withSessions(round('baca', 200), round('ai', 100))),
      ['jepang', 'ai', 'baca']);
  });
  test('memakai sesi terakhir tiap fokus dan mengabaikan game', () => {
    const s = withSessions(
      round('baca', 100), round('ai', 200), round('jepang', 300), round('baca', 400),
      { ...round(null, 900), kind: 'game' });
    assert.deepEqual(ids(s), ['ai', 'jepang', 'baca']);
  });
  test('ronde yang dihentikan juga dihitung sebagai dikerjakan', () => {
    assert.deepEqual(ids(withSessions(round('baca', 100, { status: 'stopped' }))),
      ['ai', 'jepang', 'baca']);
  });
});

describe('mode kembali', () => {
  test('5 menit jika belum pernah ada ronde done', () => {
    assert.equal(L.offeredSec(L.createInitialState(), NOW), 300);
    assert.equal(L.offeredSec(withSessions(round('baca', NOW, { status: 'stopped' })), NOW), 300);
  });
  test('2 hari logis masih normal, 3 hari logis menjadi 5 menit', () => {
    assert.equal(L.offeredSec(withSessions(round('baca', at(2026, 12, 22, 5))), NOW), 600);
    assert.equal(L.offeredSec(withSessions(round('baca', at(2026, 12, 21, 23))), NOW), 300);
  });
  test('memakai hari logis, bukan tanggal kalender', () => {
    const s = withSessions(round('baca', at(2026, 12, 22, 1))); // hari logis 21
    assert.equal(L.offeredSec(s, NOW), 300);
    assert.equal(L.offeredSec(s, at(2026, 12, 24, 3)), 600);
  });
  test('game tidak dihitung', () => {
    assert.equal(L.isReturnMode(withSessions({ ...round(null, NOW), kind: 'game' }), NOW), true);
  });
});

describe('durasi pilihan', () => {
  const done = () => withSessions(round('baca', NOW));
  test('bawaan 10 menit, lalu mengikuti pilihan', () => {
    assert.equal(L.offeredSec(done(), NOW), 600);
    const s = L.setRoundMinutes(done(), 25);
    assert.equal(L.offeredSec(s, NOW), 1500);
    assert.ok(L.isValidState(s));
  });
  test('mode kembali tetap 5 menit', () => {
    assert.equal(L.offeredSec(L.setRoundMinutes(L.createInitialState(), 25), NOW), 300);
  });
  test('di luar 5 sampai 90 menit ditolak, nilai aneh diabaikan', () => {
    const s = done();
    for (const bad of [0, 4, 91, 7.5, NaN, '20']) assert.equal(L.setRoundMinutes(s, bad), s);
    assert.equal(L.roundMinutes({ ...s, meta: { ...s.meta, round_min: 9999 } }), 10);
  });
});

describe('ringkasan hari ini', () => {
  test('ronde hanya done, menit termasuk stopped, hari lain diabaikan', () => {
    const s = withSessions(
      round('baca', at(2026, 12, 24, 9)),
      round('ai', at(2026, 12, 24, 10), { status: 'stopped', duration_sec: 240 }),
      round('ai', at(2026, 12, 24, 1)),
      { ...round(null, NOW), kind: 'game' });
    assert.deepEqual(L.todaySummary(s, NOW), { rounds: 1, minutes: 14 });
  });
});

describe('durasi', () => {
  const a = active('round', 1000, 600);
  test('sisa waktu dihitung dari started_at', () => {
    assert.equal(L.remainingSec(a, 1000), 600);
    assert.equal(L.remainingSec(a, 1599), 1);
    assert.equal(L.remainingSec(a, 5000), 0);
  });
  test('jam mundur: sisa tidak melebihi rencana, durasi tidak negatif', () => {
    assert.equal(L.remainingSec(a, 10), 600);
    assert.equal(L.stopRound(a, 10), null);
    assert.equal(L.finishGameNow(active('game', 1000, 3600), 10).duration_sec, 0);
  });
});

describe('sesi ronde', () => {
  const a = active('round', 1000, 600);
  test('mulai tidak menimpa sesi yang berjalan', () => {
    const first = L.startSession(L.createInitialState(),
      { id: 'x', kind: 'round', focusId: 'baca', plannedSec: 600, now: 1 });
    assert.equal(first.active.id, 'x');
    assert.ok(L.isValidState(first));
    assert.equal(L.startSession(first,
      { id: 'y', kind: 'round', focusId: 'ai', plannedSec: 600, now: 2 }), first);
  });
  test('berhenti: 30 dan 59 detik dibuang, 60 dan 240 detik disimpan', () => {
    assert.equal(L.stopRound(a, 1030), null);
    assert.equal(L.stopRound(a, 1059), null);
    assert.equal(L.stopRound(a, 1060).duration_sec, 60);
    const s = L.stopRound(a, 1240);
    assert.deepEqual([s.duration_sec, s.status], [240, 'stopped']);
  });
  test('berhenti tepat saat habis tetap done', () => {
    assert.equal(L.stopRound(a, 1600).status, 'done');
  });
  test('ditutup done dengan durasi rencana', () => {
    assert.equal(L.evaluateActive(a, 1599).type, 'running');
    const r = L.evaluateActive(a, 1600);
    assert.deepEqual([r.type, r.session.status, r.session.duration_sec, r.showDone],
      ['close', 'done', 600, true]);
  });
  test('layar selesai hanya jika habis kurang dari 1 jam lalu', () => {
    assert.equal(L.evaluateActive(a, 1600 + 3599).showDone, true);
    const late = L.evaluateActive(a, 1600 + 3600);
    assert.deepEqual([late.showDone, late.session.duration_sec], [false, 600]);
  });
  test('menutup dua kali tidak menggandakan sesi', () => {
    const { session } = L.evaluateActive(a, 1600);
    const once = L.closeActive({ ...L.createInitialState(), active: a }, session);
    assert.equal(once.active, null);
    assert.equal(L.closeActive(once, session).sessions.length, 1);
    assert.ok(L.isValidState(once));
  });
  test('sesi yang dibuang tidak tersimpan', () => {
    const s = L.closeActive({ ...L.createInitialState(), active: a }, null);
    assert.deepEqual([s.active, s.sessions.length], [null, 0]);
  });
});

describe('sesi game', () => {
  const g = active('game', 1000, 3600);
  const end = 4600;
  test('berjalan, bertanya sampai 3 jam, lalu ditutup sebagai perkiraan', () => {
    assert.equal(L.evaluateActive(g, end - 1).type, 'running');
    assert.equal(L.evaluateActive(g, end).type, 'ask');
    assert.equal(L.evaluateActive(g, end + 10800).type, 'ask');
    const r = L.evaluateActive(g, end + 10801);
    assert.deepEqual([r.type, r.session.duration_sec, r.session.is_estimated, r.showDone],
      ['close', 3600, true, false]);
  });
  test('barusan selesai, sesuai rencana, masih main', () => {
    const now = L.finishGameNow(g, end + 900);
    assert.deepEqual([now.duration_sec, now.is_estimated, now.status], [4500, false, 'done']);
    const plan = L.finishGameAsPlanned(g);
    assert.deepEqual([plan.duration_sec, plan.is_estimated], [3600, true]);
    assert.equal(L.remainingSec(L.extendGame(g, end + 900), end + 900), 1800);
  });
});

describe('ringkasan 7 hari', () => {
  const game = (started_at, duration_sec, is_estimated = false) =>
    ({ ...round(null, started_at), kind: 'game', duration_sec, is_estimated });

  test('kosong: 7 hari berurutan sampai hari ini', () => {
    const w = L.weekSummary(L.createInitialState(), NOW);
    assert.deepEqual([w.days.length, w.days[0].day, w.days[6].day],
      [7, '2026-12-18', '2026-12-24']);
    assert.equal(w.days[6].weekday, 4); // Kamis
    assert.deepEqual([w.activeDays, w.minutes, w.gameHours, w.isEstimated], [0, 0, 0, false]);
  });
  test('hari aktif hanya done, menit termasuk stopped, di luar 7 hari diabaikan', () => {
    const w = L.weekSummary(withSessions(
      round('baca', at(2026, 12, 24, 9)), round('ai', at(2026, 12, 24, 10)),
      round('ai', at(2026, 12, 23, 10), { status: 'stopped', duration_sec: 240 }),
      round('ai', at(2026, 12, 18, 4)), round('ai', at(2026, 12, 18, 3))), NOW);
    assert.deepEqual(w.days.map((d) => d.rounds), [1, 0, 0, 0, 0, 0, 2]);
    assert.deepEqual([w.activeDays, w.minutes], [2, 34]);
  });
  test('jam game dan tanda perkiraan', () => {
    const exact = L.weekSummary(withSessions(game(NOW, 5400)), NOW);
    assert.deepEqual([exact.gameHours, exact.isEstimated, exact.activeDays], [1.5, false, 0]);
    const s = withSessions(game(NOW, 5400), game(at(2026, 12, 24, 1), 3600, true));
    assert.deepEqual([L.weekSummary(s, NOW).gameHours, L.weekSummary(s, NOW).isEstimated],
      [2.5, true]);
    const old = withSessions(game(at(2026, 12, 10), 3600, true));
    assert.equal(L.weekSummary(old, NOW).isEstimated, false);
  });
});

describe('tawaran sebelum game', () => {
  test('sekali per hari logis', () => {
    const s = L.createInitialState();
    assert.equal(L.shouldOfferRound(s, NOW), true);
    const shown = L.markOfferShown(s, NOW);
    assert.ok(L.isValidState(shown));
    assert.equal(L.shouldOfferRound(shown, NOW), false);
    assert.equal(L.shouldOfferRound(shown, at(2026, 12, 25, 3)), false);
    assert.equal(L.shouldOfferRound(shown, at(2026, 12, 25, 4)), true);
  });
  test('tidak muncul jika hari ini sudah ada ronde done', () => {
    assert.equal(L.shouldOfferRound(withSessions(round('baca', NOW)), NOW), false);
    assert.equal(L.shouldOfferRound(
      withSessions(round('baca', NOW, { status: 'stopped' })), NOW), true);
  });
});

describe('langkah berikutnya', () => {
  test('hanya berubah jika teksnya berubah', () => {
    const s = L.createInitialState();
    assert.equal(L.setNextStep(s, 'baca', ' Buka buku dan baca 2 halaman ', 5), s);
    const f = L.setNextStep(s, 'baca', 'Halaman 45', 5).focuses[0];
    assert.deepEqual([f.next_step, f.updated_at], ['Halaman 45', 5]);
    assert.equal(s.focuses[0].updated_at, 0);
  });
  test('maksimal 140 karakter', () => {
    const s = L.setNextStep(L.createInitialState(), 'baca', 'x'.repeat(200), 5);
    assert.equal(s.focuses[0].next_step.length, 140);
  });
});

describe('pengaturan fokus', () => {
  const S = () => L.createInitialState();
  const ids = (s, on) => L.listFocuses(s, on).map((f) => f.id);
  const get = (s, id) => s.focuses.find((f) => f.id === id);

  test('ubah nama dan langkah, nama kosong ditolak', () => {
    const s = L.editFocus(S(), 'ai', { name: ' LLM ', next_step: '' }, 9);
    assert.deepEqual([get(s, 'ai').name, get(s, 'ai').next_step, get(s, 'ai').updated_at], ['LLM', '', 9]);
    assert.equal(L.editFocus(s, 'ai', { name: '   ' }, 10), s);
    assert.equal(get(L.editFocus(s, 'ai', { name: 'x'.repeat(60) }, 10), 'ai').name.length, 40);
  });
  test('updated_at selalu maju walau jam mundur', () => {
    const s = L.editFocus(S(), 'ai', { name: 'A' }, 100);
    assert.equal(get(L.editFocus(s, 'ai', { name: 'B' }, 50), 'ai').updated_at, 101);
  });
  test('aktif keempat ditolak, dan minimal 1 aktif', () => {
    let s = S();
    assert.equal(L.setFocusActive(s, 'ta', true, 1), s);
    s = L.setFocusActive(s, 'baca', false, 1);
    s = L.setFocusActive(s, 'ta', true, 1);
    assert.deepEqual([ids(s, true), ids(s, false)], [['ai', 'jepang', 'ta'], ['baca']]);
    s = L.setFocusActive(L.setFocusActive(s, 'ai', false, 1), 'jepang', false, 1);
    assert.equal(L.setFocusActive(s, 'ta', false, 1), s);
  });
  test('fokus baru aktif jika ada tempat, selain itu masuk arsip', () => {
    const extra = { id: 'g', name: 'Gitar', next_step: '' };
    assert.equal(get(L.addFocus(S(), extra, 1), 'g').is_active, false);
    const s = L.addFocus(L.setFocusActive(S(), 'ai', false, 1), extra, 1);
    assert.deepEqual(ids(s, true), ['baca', 'jepang', 'g']);
    assert.ok(L.isValidState(s));
    assert.equal(L.addFocus(s, { ...extra, name: ' ' }, 1), s);
  });
  test('urutan pindah satu tempat di kelompoknya', () => {
    const s = L.moveFocus(S(), 'jepang', -1, 1);
    assert.deepEqual(ids(s, true), ['baca', 'jepang', 'ai']);
    assert.deepEqual(L.suggestFocuses(s).map((f) => f.id), ['baca', 'jepang', 'ai']);
    assert.equal(get(s, 'baca').updated_at, 0);
    assert.equal(L.moveFocus(s, 'baca', -1, 1), s);
    assert.equal(L.moveFocus(s, 'ta', -1, 1), s);
  });
  test('urutan kembar setelah gabung data tetap bisa dipindah', () => {
    const twin = { ...S(), focuses: S().focuses.map((f) => ({ ...f, sort_order: 1 })) };
    assert.deepEqual(ids(L.moveFocus(twin, 'ai', -1, 1), true), ['ai', 'baca', 'jepang']);
  });
});

describe('pemberitahuan cadangan', () => {
  const DAY = 86400;
  test('hanya setelah lebih dari 30 hari', () => {
    const s = L.markBackup(L.createInitialState(), NOW);
    assert.equal(L.backupNotice(s, NOW + 30 * DAY), null);
    assert.equal(L.backupNotice(s, NOW + 30 * DAY + 1), 'old');
    assert.ok(L.isValidState(s));
  });
  test('belum pernah mencadangkan', () => {
    assert.equal(L.backupNotice(L.createInitialState(), NOW), null);
    assert.equal(L.backupNotice(withSessions(round('baca', NOW - DAY)), NOW), null);
    assert.equal(L.backupNotice(withSessions(round('baca', NOW - 31 * DAY)), NOW), 'never');
  });
});

describe('gabung data', () => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const newFocus = (id, extra = {}) => ({
    id, name: id, next_step: '', sort_order: 9, is_active: true, updated_at: 5, ...extra,
  });

  test('cadangan tidak memuat sesi aktif', () => {
    const s = { ...L.createInitialState(), active: active('round', 1, 600) };
    assert.deepEqual(Object.keys(L.createBackup(s)), ['schema', 'focuses', 'sessions']);
  });
  test('impor dua kali tidak menggandakan', () => {
    const file = clone(L.createBackup(withSessions(round('baca', 1), round('ai', 2))));
    const one = L.mergeBackup(L.createInitialState(), file);
    const two = L.mergeBackup(one.state, file);
    assert.deepEqual([one.added, two.added, two.state.sessions.length], [2, 0, 2]);
    assert.deepEqual(two.state, one.state);
    assert.ok(L.isValidState(two.state));
  });
  test('fokus memakai updated_at terbaru', () => {
    const local = L.setNextStep(L.createInitialState(), 'baca', 'lokal', 100);
    const older = L.createBackup(L.setNextStep(L.createInitialState(), 'baca', 'lama', 50));
    const newer = L.createBackup(L.setNextStep(L.createInitialState(), 'baca', 'baru', 150));
    const step = (r) => r.state.focuses.find((f) => f.id === 'baca').next_step;
    assert.equal(step(L.mergeBackup(local, older)), 'lokal');
    assert.equal(step(L.mergeBackup(local, newer)), 'baru');
  });
  test('lebih dari 3 aktif: yang aktif di perangkat ini dipertahankan', () => {
    const file = {
      schema: 1, sessions: [],
      focuses: [newFocus('gitar'), newFocus('ta', { name: 'Proposal TA' })],
    };
    const { state } = L.mergeBackup(L.createInitialState(), file);
    assert.deepEqual(state.focuses.filter((f) => f.is_active).map((f) => f.id),
      ['baca', 'ai', 'jepang']);
    assert.ok(L.isValidState(state));
  });
  test('selalu tersisa minimal 1 fokus aktif', () => {
    const local = {
      ...L.createInitialState(),
      focuses: [newFocus('a', { updated_at: 1 }), newFocus('b', { is_active: false, updated_at: 9 })],
    };
    const file = {
      schema: 1, sessions: [],
      focuses: [newFocus('a', { is_active: false }), newFocus('b')],
    };
    const { state } = L.mergeBackup(local, file);
    assert.deepEqual(state.focuses.filter((f) => f.is_active).map((f) => f.id), ['a']);
  });
  test('file rusak ditolak tanpa mengubah data', () => {
    const state = withSessions(round('baca', 1));
    const before = clone(state);
    const good = clone(L.createBackup(withSessions(round('baca', 2), round('ai', 3))));
    const broken = [
      null, [], 'teks', {},
      { ...good, schema: 2 },
      { ...good, focuses: [] },
      { ...good, sessions: [good.sessions[0], { ...good.sessions[1], duration_sec: -1 }] },
      { ...good, sessions: [{ ...good.sessions[0], focus_id: 'tidak-ada' }] },
      { ...good, sessions: [{ ...good.sessions[0], status: 'skip' }] },
      { ...good, sessions: [good.sessions[0], good.sessions[0]] },
      { ...good, focuses: [{ ...good.focuses[0], name: '' }, ...good.focuses.slice(1)] },
      { ...good, focuses: [{ ...good.focuses[0], name: 'x'.repeat(41) }, ...good.focuses.slice(1)] },
    ];
    for (const file of broken) assert.throws(() => L.mergeBackup(state, file));
    assert.deepEqual(state, before);
  });
});
