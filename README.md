# Photo Selection Platform

Platform pemilihan foto klien berbasis web statis (**GitHub Pages**) yang terintegrasi langsung dengan **Google Drive** (penyimpanan foto/video), **Google Sheets** (database), dan **Google Apps Script** (serverless API).

---

## Struktur Proyek

- `index.html` — Halaman **Galeri Klien** untuk melihat preview foto/video, memilih foto, memberi catatan edit, dan mengirim pilihan ke editor.
- `gallery.html` — Halaman **Galeri Tamu (View & Download Only)** khusus tamu acara/wedding untuk melihat dan mengunduh foto tanpa fitur pemilihan/catatan.
- `qr.html` — Halaman **Generator QR Galeri Tamu** untuk membuat QR Code dan poster siap cetak yang mengarah ke `gallery.html`.
- `admin.html` — Halaman **Dashboard Editor** untuk mengelola Master Project, menyalin link galeri khusus klien, memantau metrik status pengerjaan (`Pending`, `In Progress`, `Done`), dan mengunduh file asli dari Google Drive.
- `Code.gs` — Referensi kode backend **Google Apps Script** (tidak dieksekusi di GitHub Pages; dipasang pada Google Sheets Anda).
- `.nojekyll` — Penanda agar GitHub Pages menyajikan file statis secara langsung tanpa pemrosesan Jekyll.

---

## Panduan Setup Backend (Google Sheets & Apps Script)

> **Catatan:** Jika Anda sudah memiliki Google Apps Script yang berjalan, pembaruan pada `index.html` dan `admin.html` tetap **100% kompatibel** tanpa harus men-deploy ulang Apps Script. Gunakan `Code.gs` jika ingin membuat setup baru atau memperbarui backend.

1. Buat spreadsheet baru di **Google Sheets**.
2. Klik menu **Extensions** > **Apps Script**.
3. Salin seluruh isi file `Code.gs` ke editor Apps Script, lalu klik **Save**.
   *(Sheet `Selections` dan `Projects` beserta kolom headernya akan dibuat otomatis saat pertama kali dijalankan).*
4. Klik **Deploy** > **New deployment**:
   - **Select type:** `Web app`
   - **Execute as:** `Me` (Akun Google Anda)
   - **Who has access:** `Anyone` *(Wajib diatur ke Anyone agar halaman GitHub Pages dapat mengakses API tanpa terblokir halaman login Google)*
5. Klik **Deploy**, berikan izin akses Google Drive & Sheets, lalu salin **Web App URL** (`https://script.google.com/macros/s/.../exec`).

---

## Panduan Menjalankan di GitHub Pages

1. Push seluruh perubahan ke branch `main` di repository GitHub Anda.
2. Buka **Settings** > **Pages** pada repository GitHub:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)`
3. Setelah aktif, halaman Anda dapat diakses melalui:
   - **Dashboard Editor:** `https://<username>.github.io/<nama-repo>/admin.html`
   - **Galeri Klien:** `https://<username>.github.io/<nama-repo>/index.html?session=<PROJECT_ID>&api=<APPS_SCRIPT_URL>` *(dibuat otomatis lewat tombol **Copy Link** di `admin.html`)*.

---

## Persiapan Folder Foto di Google Drive

Agar thumbnail dan preview foto/video tampil lancar di perangkat klien (termasuk browser HP dalam mode tanpa login Google):
- Pastikan folder project di Google Drive diatur aksesnya ke **Anyone with the link > Viewer** (*Siapa saja yang memiliki link dapat melihat*).
- Saat membuat project baru di `admin.html` (**Tab Master Projects**), Anda cukup menempelkan link folder Google Drive secara utuh—sistem akan otomatis mengekstrak Folder ID-nya.
