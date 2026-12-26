# Tahfidzku — Aplikasi Manajemen Tahfidz Al-Qur'an

Aplikasi web untuk mengelola pembelajaran tahfidz (hafalan) Al-Qur'an:
pendataan santri, pencatatan ziyadah & tahsin, kehadiran, penilaian,
dan laporan untuk Admin, Ustadz, dan Wali santri.

**Stack:** Frontend vanilla HTML/CSS/JS (tanpa build step) + Backend PHP + MySQL (PDO).
Sangat mudah di-deploy di shared hosting.

---

## Fitur (sesuai PRD)

- **Admin**: dashboard, manajemen santri/ustadz/wali/halaqah (satu halaqah dapat diampu beberapa ustadz), perpindahan santri antar-halaqah,
  rekap setoran mingguan per ustadz, pengaturan lembaga, reset data.
- **Ustadz**: input ziyadah hafalan, tahsin, murojaah, kehadiran, catatan, serta rekap setoran mingguan dan laporan per santri.
- **Wali**: pantau progress hafalan & kehadiran anak (termasuk murojaah), lihat notifikasi, edit profil & ganti password.
- **Perhitungan otomatis**: total hafalan (juz/halaman/ayat), rata-rata nilai, kehadiran bulanan,
  konversi ayat ↔ halaman ↔ juz berdasarkan peta mushaf 604 halaman.
  **Satu halaman hanya dihitung setelah seluruh ayat di halaman itu selesai disetor** — boleh
  terkumpul dari beberapa kali setoran; setoran yang baru sebagian tidak menambah angka halaman.
- **Murojaah bebas**: tersedia untuk semua santri tanpa terikat program/urutan hafalan, boleh
  beberapa kali sehari, nilai opsional. Cara hitung halamannya sama dengan ziyadah (cakupan ayat
  penuh), tetapi **tidak menambah total hafalan** dan punya **menu laporan tersendiri** yang
  terpisah dari rekap setoran. Mutqin tetap dipertahankan apa adanya.
- **WhatsApp otomatis**: laporan capaian (tahsin/ziyadah/mutqin) terkirim otomatis ke WhatsApp wali
  via WA Bridge (sesi WA admin, aman dari banned dengan delay antar pesan).

---

## WA Bridge (Laporan WhatsApp ke Wali)

Aplikasi bisa mengirim laporan capaian hafalan otomatis ke WhatsApp wali lewat
sesi WhatsApp admin (bukan nomor wali). Bridge berjalan sebagai service Node.js
terpisah; aplikasi PHP/JS tinggal POST pesan ke bridge.

**Cara pasang di server yang punya Node.js:**

```bash
cd wa-bridge
npm install
npm start                 # default port 3210
./run.sh                  # sama, tapi otomatis dijalankan ulang kalau crash
```

`WA_KEY` dibaca dari `wa-bridge/.env` ( sudah di-`.gitignore`). Buat sekali:

```bash
printf 'WA_KEY=%s\nPORT=3210\n' "$(openssl rand -hex 16)" > .env
```

Nilai `WA_KEY` yang sama wajib diisi di aplikasi pada *Key Bridge*. Environment
variable sistem tetap menang atas isi `.env` bila service dijalankan lewat
service manager.

**Scan QR sekali (sesi admin):** di aplikasi, Admin → Settings → WhatsApp →
*Cek Status*, lalu scan QR yang tampil (atau buka `http://SERVER:3210/qr?key=WA_KEY`).
Sesi tersimpan di `wa-bridge/session/`, tidak perlu scan ulang.

**Endpoint bridge:**
| Method | Path      | Fungsi |
|--------|-----------|--------|
| GET    | `/status` | status koneksi WA |
| GET    | `/qr`     | QR PNG untuk scan |
| POST   | `/send`   | kirim pesan `{to: "628xxx", message}` |

Semua endpoint (termasuk `/qr`) mewajibkan header `X-WA-Key`, atau query
`?key=` untuk `/qr` yang dibuka langsung di tab browser.

Browser tidak pernah memegang `WA_KEY`: aplikasi mengirim `?action=wa&op=…`
(`status` / `qr` / `send` / `log`) ke API, lalu PHP meneruskannya ke bridge
memakai nilai yang tersimpan di server. `status`, `qr`, dan `log` hanya untuk
admin; `send` juga punya ustadz, namun hanya untuk laporan otomatis ke wali
saat `waAuto` aktif.

Pesan antri dengan delay acak 8–20 detik antar pesan (anti-banned).
Bisa diubah lewat env `WA_MIN_DELAY` / `WA_MAX_DELAY`.

**Hubungkan ke aplikasi:** Admin → Settings → *WhatsApp* → isi URL bridge
(`http://localhost:3210` atau `https://wa.example.com:3210`) dan Key bridge,
tekan *Simpan Pengaturan*, lalu *Cek Status* untuk melihat QR dan *Kirim Tes*.
Laporan tahsin/ziyadah/mutqin otomatis terkirim ke nomor wali saat setoran disimpan.

### Pemicu otomatis

Ada dua jenis pemicu, keduanya bisa dinyalakan bersamaan:

| Pemicu | Kapan dikirim | Periode rekap |
|--------|---------------|----------------|
| Saat Setoran | langsung, saat ustadz menyimpan setoran | laporan capaian |
| Rekap Harian | setiap hari setelah jam yang disetel | kemarin |
| Rekap Mingguan | setelah minggu berjalan (dari Senin) | minggu sebelumnya (Sen–Min) |
| Rekap Bulanan | setelah tanggal 1 | bulan sebelumnya |

Rekap berjadwal **dijalankan di server** (`api/wa_service.php`), bukan di
browser. Alasannya:

- bisa dipanggil cron, sehingga terkirim tepat waktu tanpa perlu ada orang
  yang membuka aplikasi;
- penanda "sudah terkirim" tersimpan di database (`wa_auto_log`) dengan kunci
  per *periode*, sehingga cron dan aplikasi yang dibuka manual tidak mengirim
  pesan dobel, dan rekap untuk periode yang sama tidak pernah terulang;
- bila server sempat mati, periode yang terlewat tetap dikirim saat server
  hidup kembali (batas 7 periode harian / 3 mingguan-bulanan per pemanggilan).

Tanpa cron, rekap tetap terkirim saat admin atau ustadz membuka aplikasi
setelah jam yang disetel.

**Cron harian** (butuh token admin, bisa dibuat lewat `api/index.php?action=login`):

```cron
15 7 * * * curl -s -H "Authorization: Bearer <TOKEN_ADMIN>" "https://domain-anda.com/api/index.php?action=wa_auto_reminder"
```

Nomor wali diambil dari record wali (bisa diperbarui sendiri oleh wali lewat
halaman Profil); `noHpWali` pada data Santri dipakai sebagai cadangan untuk
data lama.

**Zona waktu:** server sering berjalan di UTC sedangkan browser memakai zona
waktu setempat. Setel `APP_TIMEZONE=Asia/Jakarta` di `api/.env` supaya "hari
ini" dan "jam kirim" sama dengan yang dilihat pengguna.

> Keamanan: pasang reverse-proxy dengan HTTPS + jangan ekspos port bridge ke publik
> tanpa proteksi (pakai `X-WA-Key` dan batasi akses).

---

## Cara Deploy ke Shared Hosting

1. **Siapkan database MySQL** di hosting (cPanel → MySQL Databases):
   - Buat database, mis. `tahfidzku`
   - Buat user dan berikan hak akses penuh ke database tersebut.

2. **Edit konfigurasi** `api/.env` (copy dari `api/.env.example`):
   ```bash
   DB_DRIVER=mysql
   DB_HOST=localhost
   DB_NAME=tahfidzku            # ganti dengan nama DB Anda
   DB_USER=user_db              # ganti dengan user DB
   DB_PASS=password_db          # ganti dengan password DB
   APP_SECRET=<string acak >= 32 karakter>   # WAJIB diisi, contoh: php -r "echo bin2hex(random_bytes(32));"
   CORS_ALLOW_ORIGIN=https://domain-anda.com
   APP_TIMEZONE=Asia/Jakarta  # zona waktu lembaga; server sering UTC
   INSTALL_TOKEN=<string acak>  # dipakai sekali untuk menjalankan installer
   ADMIN_PASSWORD=<password admin awal>
   GOOGLE_CLIENT_ID=<client id dari Google Cloud Console>  # untuk login admin via Gmail
   GOOGLE_ADMIN_EMAILS=anda@gmail.com  # email yang boleh auto-buat akun admin via Google (kosong = tidak ada)
   LICENSE_KEY=THZ-XXXX-XXXX-XXXX        # dari panel admin landing (kosong = atur modul manual via superuser)
   LICENSE_SYNC_URL=https://tahfidzku.site/api/license_sync.php
   LICENSE_SYNC_SECRET=<string acak yang sama dengan landing>
   ```

   **Lisensi dari landing:** bila `LICENSE_KEY` diisi, aplikasi berkala (maks. 1x/jam saat settings dibaca) menarik flags modul & masa aktif dari server landing, memverifikasi signature bila `LICENSE_SYNC_SECRET` diisi, lalu menerapkan ke `settings.features`/`settings.subscription` (fail-safe: gagal jaringan mempertahankan pengaturan terakhir). Fitur dasar gratis — Tahsin, Ziyadah, Al-Qur'an Digital, Import/Export Excel, Notifikasi — selalu terbuka; modul pro mengikuti lisensi. Paksa sinkronisasi sekarang lewat `api/index.php?action=license_sync` (role admin/superuser). Pendaftaran akun gratis & email informasi login dikelola repo `tahfidzku-web` (Masuk dengan Google di landing → lengkapi data → aktivasi).

3. **Upload semua file** ke `public_html` (atau subfolder) hosting Anda.

4. **Jalankan installer sekali saja** lewat browser:
   ```
   https://domain-anda.com/api/install.php?token=ISI_INSTALL_TOKEN
   ```
   Ini akan membuat tabel dan mengisi data demo, lalu menghapus `install.php` otomatis.

5. **HAPUS `api/install.php`** jika masih ada (untuk keamanan).

6. **Buka aplikasi**: `https://domain-anda.com/index.html`

### Menjalankan di server sendiri (bukan shared hosting)

Untuk development atau pemakaian lokal ada dua skrip yang menjaga layanan tetap
hidup (memulai ulang otomatis kalau prosesnya berhenti):

```bash
# API PHP
./run-api.sh                 # default 0.0.0.0:8000, ubah lewat API_HOST/API_PORT

# WA Bridge
cd wa-bridge && ./run.sh     # default port 3210
```

Keduanya bisa dijalankan di belakang layar:

```bash
setsid nohup ./run-api.sh > /tmp/tahfidz-api.log 2>&1 &
cd wa-bridge && setsid nohup ./run.sh > /tmp/wa-bridge.log 2>&1 &
```

Butuh PHP 8 dengan ekstensi `pdo_sqlite` (atau `pdo_mysql`) dan Node.js 18+.

> File `api/.htaccess` ikut ter-upload dan akan melindungi `api/.env`, `api/.secret`,
> dan file database dari akses web, serta meneruskan header `Authorization`
> (diperlukan untuk login di PHP-FPM/FastCGI).

### Migrasi database lama

Versi lama menyimpan seluruh data operasional di tabel `records` sebagai JSON.
Versi ini memisahkannya ke tabel per entitas (`santri`, `wali`, `ustadz`,
`halaqah`, `kehadiran`, `jurnal_talim`, tabel setoran, notifikasi, dan log).

Migrasi **tidak menghapus atau mengubah** tabel lama `records`, `users`, atau
`settings`. Tabel `records` tetap disimpan sebagai arsip rollback. Aplikasi baru
baru akan menggunakan tabel terstruktur setelah seluruh penyalinan tervalidasi.

1. Backup database dari cPanel/phpMyAdmin seperti biasa.
2. Upload rilis aplikasi ini. Sebelum migrasi dijalankan, aplikasi tetap membaca
   tabel lama sehingga tidak ada downtime data.
3. Jalankan salah satu cara berikut:

   ```bash
   php api/migrate.php
   ```

   Atau, untuk shared hosting tanpa SSH, tambahkan nilai acak `MIGRATION_TOKEN`
   pada `api/.env`, lalu buka sekali:

   ```
   https://domain-anda.com/api/migrate.php?token=ISI_MIGRATION_TOKEN
   ```

4. Pastikan respons menyatakan `"status":"migrated"` beserta jumlah data tiap
   jenis. Menjalankan script lagi aman dan hanya mengembalikan
   `"status":"already_migrated"`.

Jika ditemukan absensi lama yang ganda untuk santri, tanggal, dan sesi yang sama,
migrasi dibatalkan tanpa perubahan pada tabel lama. Rapikan duplikat tersebut
terlebih dahulu, kemudian jalankan lagi.

---

## Demo Login

| Role   | Username    | Password   |
|--------|-------------|------------|
| Admin  | `admin`     | `admin123` |
| Ustadz | `ustadz1`   | `12345678` |
| Wali   | `0812111111`| `12345678` |

> Password default wali = nomor HP wali (sesuai `defaultPasswordFormat` di settings).

---

## Struktur Folder

```
tahfidzku/
├── index.html              # Entry point frontend
├── assets/
│   ├── css/style.css       # Tema Claymorphism Islami
│   └── js/
│       ├── surah.js        # Data 114 surat + kalkulasi hafalan
│       ├── store.js        # State + komunikasi API (fetch ke api/index.php)
│       ├── ui.js           # Komponen UI & helper render
│       ├── auth.js         # Login & sesi (JWT stateless)
│       ├── views_shared.js # Dashboard & layout bersama
│       ├── views_admin.js  # Modul admin
│       ├── views_ustadz.js # Modul ustadz
│       ├── views_wali.js   # Modul wali
│       └── app.js          # Router & bootstrap
└── api/
    ├── config.php          # Koneksi DB + helper (EDIT DI SINI)
    ├── index.php           # REST API (login, bootstrap, records, save, settings)
    └── install.php         # Installer DB (HAPUS setelah dipakai)
```

---

## Catatan Teknis

- **Penyimpanan**: tabel per-entitas untuk data akademik dan operasional, dengan
  index pada relasi dan tanggal yang sering dipakai laporan. `users` menangani
  autentikasi dan `settings` menyimpan konfigurasi lembaga. Instalasi lama
  mempertahankan tabel `records` sebagai arsip setelah migrasi berhasil.
- **Autentikasi**: token HMAC-SHA256 (gaya JWT) di header `Authorization: Bearer`.
  Password di-hash dengan `password_hash()`. Kunci token dari `APP_SECRET` di `.env`
  (jika kosong, otomatis dibuat dan disimpan di `api/.secret`; folder `api/` harus bisa ditulis).
- **CORS**: konfigurasi lewat `CORS_ALLOW_ORIGIN` di `api/.env` (daftar origin, pisah koma).
  Kosongkan untuk same-origin only (rekomendasi).
- **Backup**: cukup ekspor database MySQL secara berkala.

---

## Pengembangan Lokal (tanpa MySQL)

Backend mendukung dua driver lewat konstanta `DB_DRIVER` di `api/config.php`:

- `'sqlite'` (default) — tidak perlu MySQL, cukup PHP. Database disimpan di
  `api/tahfidzku.sqlite`. Cocok untuk testing lokal.
- `'mysql'` — untuk production di shared hosting (lihat cara deploy di atas).

```bash
# 1. Pastikan DB_DRIVER = 'sqlite' di api/config.php (sudah default)
# 2. Seed database (buat tabel + data demo) sekali saja:
php api/install.php

# 3. Jalankan server PHP bawaan dari root project:
php -S localhost:8080

# 4. Buka di browser:
#    http://localhost:8080/index.html
```

> File `api/tahfidzku.sqlite` akan otomatis dibuat saat pertama kali diakses.
> Hapus file tersebut lalu jalankan `php api/install.php` lagi untuk reset data demo.
