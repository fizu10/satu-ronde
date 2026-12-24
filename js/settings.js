// Layar `Atur`: fokus, cadangan, dan gabung data.
import * as L from './logic.js';

const $ = (id) => document.getElementById(id);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const TOAST_MS = 6000;

const TEXT = {
  full: 'Maksimal 3 fokus aktif. Arsipkan satu dulu.',
  last: 'Minimal 1 fokus aktif.',
  name: 'Nama fokus tidak boleh kosong.',
  addedToArchive: 'Disimpan di arsip, karena maksimal 3 fokus aktif.',
  broken: 'File ini bukan cadangan Satu Ronde yang utuh. Data tidak diubah.',
  notSaved: 'Cadangan tidak bisa dibuat. Coba lagi.',
  unsaved: 'Data tidak bisa disimpan di browser ini.',
};
const NOTICES = {
  old: 'Cadangan terakhir lebih dari 30 hari lalu.',
  never: 'Data ini belum pernah dicadangkan.',
};

let toastTimer = 0;

export function toast(text, isError = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').classList.toggle('error', isError);
  $('toast').hidden = !text;
  if (text) toastTimer = setTimeout(() => toast(''), TOAST_MS);
}

/** `store` dari store.js dan `nowSec` pemberi waktu. Mengembalikan fungsi render. */
export function createSettings(store, nowSec) {
  let openId = null; // fokus yang sedang dibuka untuk diubah

  /** Terapkan perubahan. Mengembalikan false jika ditolak oleh logika. */
  function apply(change) {
    let changed = false;
    store.update((s) => {
      const next = change(s);
      changed = next !== s;
      return next;
    });
    if (store.problem === 'unsaved') toast(TEXT.unsaved, true);
    return changed;
  }

  function focusRow(focus, index, count) {
    const row = $('focus-row').content.firstElementChild.cloneNode(true);
    const part = (name) => row.querySelector(`[data-part="${name}"]`);
    const act = (name, handler) => {
      part(name).addEventListener('click', () => {
        handler();
        render();
        document.querySelector(`[data-id="${CSS.escape(focus.id)}"] [data-part="${name}"]`)?.focus();
      });
    };
    const fill = () => {
      const current = store.state.focuses.find((f) => f.id === focus.id) ?? focus;
      part('title').textContent = current.name;
      part('summary').textContent = current.next_step;
      part('name').value = current.name;
      part('step').value = current.next_step;
    };

    row.dataset.id = focus.id;
    row.open = focus.id === openId;
    row.addEventListener('toggle', () => {
      if (row.open) openId = focus.id;
      else if (openId === focus.id) openId = null;
    });
    fill();

    for (const [name, key] of [['name', 'name'], ['step', 'next_step']]) {
      part(name).addEventListener('change', (event) => {
        const { value } = event.target;
        if (key === 'name' && !value.trim()) toast(TEXT.name, true);
        else if (apply((s) => L.editFocus(s, focus.id, { [key]: value }, nowSec()))) toast('Tersimpan.');
        fill();
      });
      part(name).addEventListener('keydown', (event) => {
        if (event.key === 'Enter') event.target.blur();
      });
    }

    part('up').disabled = index === 0;
    part('down').disabled = index === count - 1;
    act('up', () => apply((s) => L.moveFocus(s, focus.id, -1, nowSec())));
    act('down', () => apply((s) => L.moveFocus(s, focus.id, 1, nowSec())));
    part('toggle').textContent = focus.is_active ? 'Arsipkan' : 'Aktifkan';
    act('toggle', () => {
      const ok = apply((s) => L.setFocusActive(s, focus.id, !focus.is_active, nowSec()));
      if (!ok) toast(focus.is_active ? TEXT.last : TEXT.full, true);
      else toast(focus.is_active ? 'Diarsipkan.' : 'Diaktifkan.');
    });
    return row;
  }

  function renderTime() {
    const minutes = L.roundMinutes(store.state);
    $('time-value').textContent = `${minutes} menit`;
    $('time-less').disabled = minutes <= L.MIN_MIN;
    $('time-more').disabled = minutes >= L.MAX_MIN;
  }

  function render() {
    renderTime();
    for (const [id, isActive] of [['focus-active', true], ['focus-archived', false]]) {
      const list = L.listFocuses(store.state, isActive);
      $(id).replaceChildren(...list.map((f, i) => focusRow(f, i, list.length)));
    }
    $('archived-title').hidden = !$('focus-archived').childElementCount;
    renderNotice();
  }

  function renderNotice() {
    const notice = L.backupNotice(store.state, nowSec());
    $('backup-notice').hidden = !notice;
    $('backup-notice').textContent = notice ? NOTICES[notice] : '';
  }

  // ---------- Cadangan ----------

  function download(file) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  /** true jika terkirim, false jika dibatalkan. Beralih ke unduhan jika berbagi ditolak. */
  async function deliver(file) {
    const isPhone = !matchMedia('(pointer: fine)').matches;
    if (isPhone && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (error) {
        if (error.name === 'AbortError') return false;
      }
    }
    download(file);
    return true;
  }

  async function saveBackup() {
    try {
      const now = nowSec();
      const json = JSON.stringify(L.createBackup(store.reload()), null, 1);
      // Pola nama ini ada di .gitignore. Jangan diubah sendiri-sendiri.
      const name = `satu-ronde-cadangan-${L.logicalDay(now)}.json`;
      if (!await deliver(new File([json], name, { type: 'application/json' }))) return;
      apply((s) => L.markBackup(s, now));
      toast('Cadangan dibuat.');
      renderNotice();
    } catch {
      toast(TEXT.notSaved, true);
    }
  }

  async function mergeFile(file) {
    let added = 0;
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('Terlalu besar');
      const backup = JSON.parse(await file.text());
      store.update((s) => {
        const result = L.mergeBackup(s, backup);
        added = result.added;
        return result.state;
      });
    } catch {
      toast(TEXT.broken, true);
      return;
    }
    render();
    if (store.problem === 'unsaved') toast(TEXT.unsaved, true);
    else toast(`${added} sesi ditambahkan.`);
  }

  // ---------- Interaksi ----------

  for (const [id, step] of [['time-less', -L.STEP_MIN], ['time-more', L.STEP_MIN]]) {
    $(id).addEventListener('click', () => {
      apply((s) => L.setRoundMinutes(s, L.roundMinutes(s) + step));
      renderTime();
    });
  }

  $('add-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = crypto.randomUUID();
    const name = $('add-name').value;
    const next_step = $('add-step').value;
    if (!apply((s) => L.addFocus(s, { id, name, next_step }, nowSec()))) {
      toast(TEXT.name, true);
      $('add-name').focus();
      return;
    }
    event.target.reset();
    $('add-focus').open = false;
    render();
    const isActive = store.state.focuses.find((f) => f.id === id).is_active;
    toast(isActive ? 'Fokus ditambahkan.' : TEXT.addedToArchive);
  });

  $('btn-backup').addEventListener('click', saveBackup);
  $('btn-merge').addEventListener('click', () => $('merge-file').click());
  $('merge-file').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (file) await mergeFile(file);
    $('merge-file').value = ''; // agar file yang sama bisa dipilih lagi
  });

  return render;
}
