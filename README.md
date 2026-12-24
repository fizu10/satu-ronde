# Satu Ronde

Sebelum main game, kerjakan satu ronde 10 menit. Semua data tersimpan di perangkat yang dipakai.

## Menjalankan di laptop

Butuh [Node.js](https://nodejs.org) versi 22.7 atau lebih baru.

1. Klik dua kali `start.bat`. Browser membuka `http://localhost:4310`.
2. Setelah kunjungan pertama, aplikasi tetap terbuka walau server dimatikan.

Test: buka terminal di folder ini, lalu jalankan `node --test`.

## Memasang di HP

Pilih **satu** jalur. Data jalur A dan B terpisah karena alamatnya berbeda.

Alamat seperti `http://192.168.x.x` tidak bisa dipakai, karena browser hanya mengizinkan mode offline lewat HTTPS atau `localhost`.

### Jalur A: GitHub Pages (utama)

GitHub hanya mengirimkan file aplikasi. Data pemakaian tidak pernah dikirim ke sana. Pada akun GitHub gratis repo harus publik, jadi kode aplikasi bisa dilihat orang lain.

1. Di GitHub, buat repo baru bernama `satu-ronde`, pilih **Public**.
2. Di halaman repo, pilih **uploading an existing file**.
3. Buka folder `satu-ronde` di laptop, pilih semua **isinya**, lalu seret ke halaman itu. `index.html` harus berada di tingkat teratas repo.
4. Tekan **Commit changes**.
5. Buka **Settings > Pages**. Pada **Branch**, pilih `main` dan `/ (root)`, lalu **Save**.
6. Tunggu beberapa menit sampai alamatnya muncul, misalnya `https://namamu.github.io/satu-ronde/`.
7. Buka alamat itu di Chrome HP, lalu pilih menu **⋮ > Tambahkan ke layar utama > Instal**.
8. Buka aplikasi dari ikonnya sekali selagi ada internet. Setelah itu aplikasi berfungsi offline.

Jangan pernah mengunggah file cadangan (`satu-ronde-cadangan-*.json`) ke repo.

### Jalur B: kabel USB (Android, tanpa hosting)

Butuh `adb` di laptop, bagian dari [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools).

1. Di HP, buka **Setelan > Tentang ponsel** dan ketuk **Nomor build** 7 kali. Lalu aktifkan **USB debugging** di **Opsi developer**.
2. Jalankan `start.bat` di laptop dan biarkan terbuka.
3. Hubungkan HP dengan kabel USB, lalu izinkan USB debugging di layar HP.
4. Di terminal laptop, jalankan `adb reverse tcp:4310 tcp:4310`.
5. Di Chrome HP, buka `http://localhost:4310`, lalu pilih menu **⋮ > Tambahkan ke layar utama**.
6. Buka aplikasi dari ikonnya sekali selagi kabel terpasang. Setelah itu kabel boleh dilepas.
7. Matikan lagi **USB debugging** jika tidak dipakai.

Jika `adb` tidak dikenali, pakai lokasi lengkapnya. Dengan Android Studio biasanya:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:4310 tcp:4310
```

### Setelah terpasang

Taruh ikonnya tepat di sebelah game yang paling sering kamu buka.

## Durasi ronde

Bawaannya 10 menit. Ubah di **Atur > Durasi ronde**, dari 5 sampai 90 menit. Pilihan ini tersimpan per perangkat.

## Musik latar

Musik menyala otomatis saat ronde dan bisa dimatikan di layar ronde. Pilihannya diingat. Musik dibuat langsung oleh aplikasi (`js/music.js`), jadi tetap jalan offline.

## Memperbarui aplikasi

1. Setelah mengubah file, naikkan `VERSION` di `sw.js`. Tanpa ini, HP tetap memakai versi lama.
2. Jalur A: `git add -A`, `git commit -m "pesan"`, lalu `git push` dari folder ini (atau unggah ulang file lewat halaman repo). Jalur B: ulangi langkah 2 sampai 4, lalu buka aplikasi di HP.
3. Saat aplikasi dibuka, versi baru diunduh di latar belakang. Ketuk **Muat ulang** ketika muncul `Versi baru siap.`

Data tidak hilang saat memperbarui.

## Mencadangkan data

Data HP dan laptop terpisah, dan hanya tersimpan di perangkat masing-masing. Menghapus data situs di Chrome juga menghapus catatan ronde.

1. Buka **Atur**, lalu tekan **Simpan cadangan**. Hasilnya satu file `satu-ronde-cadangan-....json`.
2. Untuk memulihkan atau menggabungkan, pindahkan file itu ke perangkat tujuan, buka **Atur**, lalu tekan **Gabungkan data**.

Menggabungkan file yang sama dua kali tidak menggandakan catatan. File yang rusak ditolak tanpa mengubah data. File ini berisi data pribadi, jadi jangan diunggah ke repo.
