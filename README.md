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
- **Kirim laporan via WhatsApp (manual)**: tombol WhatsApp pada Laporan Capaian, Raport, SPP, dan
  setelah simpan setoran membuka WhatsApp dengan teks laporan yang sudah terisi otomatis (template);
  pengguna menekan kirim sendiri di WhatsApp. Tidak ada bridge, QR pairing, atau pengiriman terjadwal.

---

## Kirim Laporan via WhatsApp (Manual)

Pengiriman WhatsApp **otomatis** (WA Bridge/cron) sudah dihapus. Sebagai gantinya ada tombol
WhatsApp manual dengan template teks otomatis:

- **Laporan Capaian**: per baris santri ada tautan "Kirim via WA" berisi ringkasan capaian
  (setoran awal-akhir, total hafalan, nilai, kehadiran).
- **Raport**: modal "Kirim Raport ke WhatsApp" berisi teks raport yang bisa diedit, tombol
  salin teks, dan unduh JPG/PDF untuk dilampirkan manual; tombol utamanya membuka WhatsApp.
- **SPP**: tombol Struk WA / Tagih WA membuka WhatsApp ke wali dengan teks struk/tagihan terisi.
- **Setelah simpan setoran** (ustadz): aplikasi menawarkan membuka WhatsApp ke wali dengan teks
  capaian setoran tersebut.

Tombol membuka `https://wa.me/<nomor-wali>?text=<teks-terisi>` memakai nomor wali dari data
santri/record wali (dinormalisasi ke format 62...). Isi teks (komponen yang ditampilkan) diatur
di Admin -> Settings -> WhatsApp -> "Komponen Isi Pesan Laporan". Setiap pembukaan dicatat
di riwayat `logWa` (status `opened`). Fitur ini termasuk fitur dasar gratis (flag `whatsapp`
selalu aktif) — tidak ada lagi modul/langganan WhatsApp terpisah, bridge Node, atau cron.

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
   PROVISION_KEY=<string acak yang sama dengan landing>  # landing membuat akun admin pendaftar otomatis
   ```

   **Provisioning akun dari landing:** sesudah aktivasi pendaftaran, landing memanggil `action=provision_admin` (header `X-Provision-Key`) dan aplikasi membuat user admin dengan username = email pendaftar (idempoten). Login Google pertama email tersebut langsung cocok dengan akun yang sudah ada, tanpa perlu mendaftarnya di `GOOGLE_ADMIN_EMAILS` satu per satu. Tujuan provisioning: `subdomain_url` klien bila diisi admin, selain itu env `APP_INSTANCE_URL` di landing.

   **Multi-tenant satu instance:** instance ini bisa melayani banyak lembaga sekaligus. Database utama hanya berisi registry `tenants` + akun superuser/legacy; tiap lembaga hasil provisioning mendapat database sendiri (`api/tenants/<id>.sqlite` untuk driver sqlite, atau database `<DB_NAME>_<id>` untuk MySQL) dengan skema aplikasi yang sama. Token login membawa `tid` sehingga seluruh request pengguna otomatis diarahkan ke database lembaganya — data antarlembaga terisolasi penuh. Folder `api/tenants/` harus bisa ditulis server. License key per-tenant tersimpan di settings tenant (`_licenseKey`) dan dipakai untuk license sync tenant tersebut. Tiap tenant juga punya **kode login** (`tenant_code`, slug unik dari nama lembaga, mis. `ashidiq`) untuk login password ustadz/wali: isi field "Kode Lembaga" di form login, atau format `ashidiq-<username>` pada field username — tanpa kode, sistem tetap mencari tenant seperti sebelumnya (backward compatible). Admin yang login via Gmail tidak butuh kode.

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

Untuk development atau pemakaian lokal ada skrip yang menjaga layanan tetap
hidup (memulai ulang otomatis kalau prosesnya berhenti):

```bash
# API PHP
./run-api.sh                 # default 0.0.0.0:8000, ubah lewat API_HOST/API_PORT
```

Bisa dijalankan di belakang layar:

```bash
setsid nohup ./run-api.sh > /tmp/tahfidz-api.log 2>&1 &
```

Butuh PHP 8 dengan ekstensi `pdo_sqlite` (atau `pdo_mysql`).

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
