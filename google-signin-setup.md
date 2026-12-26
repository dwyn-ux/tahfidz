# Panduan Setup Login Admin via Google (Gmail)

Panduan ini menjelaskan cara mengaktifkan tombol "Masuk dengan Gmail (Admin)" di halaman login, serta catatan sisa.

## 1. Prasyarat

- `api/.env` harus ada (salin dari `api/.env.example`).
- Akun Google harus memiliki email yang dapat dipakai.

## 2. Dapatkan Google Client ID

1. Buka Google Cloud Console (console.cloud.google.com).
2. Buat project atau pilih project yang ada.
3. Buka APIs & Services, lalu Credentials, Create Credentials, OAuth client ID.
4. Pilih Application type: Web application.
5. Isi Authorized JavaScript origins dengan origin tempat aplikasi (tombol login) berjalan, persis scheme + host + port-nya. Untuk deployment saat ini: `https://demo.tahfidzku.site` — BUKAN `https://tahfidzku.site`, karena landing page di apex tidak punya login Google; ia hanya menautkan ke aplikasi di `demo.` (env `APP_DEMO_URL` di repo tahfidzku-web). Host `www.demo.tahfidzku.site` juga terbukti melayani aplikasi yang sama persis, jadi daftarkan juga `https://www.demo.tahfidzku.site` bila varian itu dipakai. Origin `http://` (selain localhost) tidak diterima Google — pastikan hosting memaksa HTTPS. Satu OAuth client boleh punya beberapa origin; deployment lembaga lain wajib menambahkan origin domainnya sendiri.
6. Buat consent screen (External) jika diperlukan.
7. Copy Client ID (format xxxx.apps.googleusercontent.com).

## 3. Isi api/.env

Tambah baris berikut, lalu simpan:

GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
GOOGLE_ADMIN_EMAILS=anda@gmail.com

`GOOGLE_ADMIN_EMAILS` adalah allowlist auto-buat akun: hanya email di daftar ini yang dibuatkan akun `admin` baru saat pertama login via Google (pisahkan dengan koma bila lebih dari satu). Kosongkan bila tidak ingin ada auto-buat akun — hanya akun yang sudah ada dengan username = email dan role admin/superuser yang bisa login via Google.

## 4. Verifikasi

- Panggil `GET api/index.php?action=google_config`. Respons harus berisi clientId.
- Buka halaman aplikasi, form login, klik "Masuk dengan Gmail (Admin)".
- Jika client id kosong, tombol menampilkan pesan "Google sign-in belum dikonfigurasi.".

## 5. Alur login

1. Aplikasi memuat skrip Google Identity Services dari https://accounts.google.com/gsi/client.
2. Aplikasi membuat token client dengan client id dan scope `openid email profile`.
3. `requestAccessToken` membuka dialog pilih akun Google.
4. Access token dikirim ke aksi `google_login` di `api/index.php`.
5. Server menukar access token lewat endpoint `https://oauth2.googleapis.com/tokeninfo`, lalu memverifikasi: token diterbitkan untuk `GOOGLE_CLIENT_ID` aplikasi ini (`audience`/`issued_to`), `email_verified` true, dan token belum kedaluwarsa. Token dari aplikasi/client lain ditolak.
6. Jika belum ada akun dengan username sama dengan email, akun baru hanya dibuat bila email termasuk `GOOGLE_ADMIN_EMAILS` (role admin, username = email, password acak). Email lain ditolak.
7. Jika ada akun dengan username sama dengan email, akses hanya untuk role admin atau superuser.
8. Setelah token sesi dibuat, data dimuat dan aplikasi mulai, sama seperti login biasa.

## 6. Catatan perilaku

- Akun baru dari Google tidak memiliki password; login berikutnya tetap memakai tombol "Masuk dengan Gmail (Admin)".
- Email di luar `GOOGLE_ADMIN_EMAILS` tidak dibuatkan akun admin otomatis. Untuk memberi akses orang lain, tambahkan emailnya ke allowlist (atau buat akunnya manual dengan username = email, lalu ia bisa login via Google).
- Akun yang cocok tapi bukan admin akan ditolak dengan pesan akses hanya untuk akun admin.
- Wali dan pengguna lain tetap memakai form username/password.

## 7. Yang masih tertunda

- Registrasi admin via OTP ke email (butuh konfigurasi SMTP).

## 8. Sinkronisasi lisensi dari landing

Pendaftaran dari landing (`tahfidzku.site` → Masuk dengan Google → lengkapi data) menerbitkan license key dan mengirim email informasi login ke admin lembaga. Pasang license key itu di `api/.env` instance aplikasi lembaga ini (`LICENSE_KEY`), samakan `LICENSE_SYNC_SECRET` dengan landing, dan aplikasi akan menarik flags modul + masa aktif dari `LICENSE_SYNC_URL` berkala (maks. 1x/jam, fail-safe). Fitur dasar gratis (Tahsin, Ziyadah, Al-Qur'an, Import/Export Excel, Notifikasi) selalu terbuka; modul pro mengikuti flags lisensi. Origin Google untuk subdomain aplikasi (mis. `https://app.tahfidzku.site`) wajib didaftarkan juga di Google Cloud Console seperti pada langkah 2.

## 9. Status branch

Branch `monet`. Kode login Google dan pengamanannya (verifikasi audience + email_verified + allowlist `GOOGLE_ADMIN_EMAILS`) sudah ada; aktivasi tinggal mengisi `GOOGLE_CLIENT_ID` dan `GOOGLE_ADMIN_EMAILS` di `api/.env` server produksi, lalu verifikasi seperti di bagian 4.
