import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, KEY, BROKEN_PREFIX } from '../js/store.js';
import { createInitialState, setNextStep } from '../js/logic.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    full: false,
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) {
      if (this.full) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
  };
}
const edit = (text) => (s) => setNextStep(s, 'baca', text, 5);
const step = (s) => s.focuses[0].next_step;

test('mulai dari data awal, lalu tersimpan dan terbaca lagi', () => {
  const storage = fakeStorage();
  const store = createStore(() => storage);
  assert.deepEqual(store.state, createInitialState());
  store.update(edit('Halaman 45'));
  assert.equal(step(createStore(() => storage).state), 'Halaman 45');
});

test('membaca ulang sebelum mengubah, agar tab lain tidak tertimpa', () => {
  const storage = fakeStorage();
  const a = createStore(() => storage);
  const b = createStore(() => storage);
  a.update(edit('dari tab A'));
  b.update((s) => ({ ...s, meta: { ...s.meta, offer_shown_day: '2026-12-24' } }));
  assert.equal(step(b.state), 'dari tab A');
});

for (const raw of ['{rusak', '{"schema":9}']) {
  test(`data tidak terbaca disalin mentah dahulu: ${raw}`, () => {
    const storage = fakeStorage({ [KEY]: raw });
    const store = createStore(() => storage, () => 123);
    assert.equal(store.problem, 'broken');
    assert.equal(storage.data.get(BROKEN_PREFIX + 123), raw);
    assert.deepEqual(store.state, createInitialState());
  });
}

test('jika salinan gagal dibuat, data rusak tidak pernah ditimpa', () => {
  const storage = fakeStorage({ [KEY]: '{rusak' });
  storage.full = true;
  const store = createStore(() => storage);
  storage.full = false;
  store.update(edit('baru'));
  assert.equal(storage.data.get(KEY), '{rusak');
  assert.equal(store.problem, 'unsaved');
  assert.equal(step(store.state), 'baru');
});

test('penyimpanan penuh: perubahan bertahan di memori dan tersimpan saat bisa', () => {
  const storage = fakeStorage();
  const store = createStore(() => storage);
  storage.full = true;
  store.update(edit('satu'));
  assert.equal(store.problem, 'unsaved');
  assert.equal(step(store.reload()), 'satu');
  storage.full = false;
  store.update(edit('dua'));
  assert.equal(store.problem, null);
  assert.equal(step(createStore(() => storage).state), 'dua');
});

test('localStorage diblokir: aplikasi tetap berjalan', () => {
  const store = createStore(() => { throw new Error('SecurityError'); });
  assert.equal(store.problem, 'unsaved');
  store.update(edit('baru'));
  assert.equal(step(store.state), 'baru');
});
