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
5. Isi Authorized JavaScript origins dengan origin aplikasi (mis. http://localhost:8080 atau domain hasil deploy).
6. Buat consent screen (External) jika diperlukan.
7. Copy Client ID (format xxxx.apps.googleusercontent.com).

## 3. Isi api/.env

Tambah baris berikut, lalu simpan:

GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com

## 4. Verifikasi

- Panggil `GET api/index.php?action=google_config`. Respons harus berisi clientId.
- Buka halaman aplikasi, form login, klik "Masuk dengan Gmail (Admin)".
- Jika client id kosong, tombol menampilkan pesan "Google sign-in belum dikonfigurasi.".

## 5. Alur login

1. Aplikasi memuat skrip Google Identity Services dari https://accounts.google.com/gsi/client.
2. Aplikasi membuat token client dengan client id dan scope `openid email profile`.
3. `requestAccessToken` membuka dialog pilih akun Google.
4. Access token dikirim ke aksi `google_login` di `api/index.php`.
5. Server menukar access token lewat endpoint `https://oauth2.googleapis.com/tokeninfo` untuk mendapatkan email.
6. Jika belum ada akun dengan username sama dengan email, akun baru dibuat dengan role admin (username = email, password acak).
7. Jika ada akun dengan username sama dengan email, akses hanya untuk role admin atau superuser.
8. Setelah token sesi dibuat, data dimuat dan aplikasi mulai, sama seperti login biasa.

## 6. Catatan perilaku

- Akun baru dari Google tidak memiliki password; login berikutnya tetap memakai tombol "Masuk dengan Gmail (Admin)".
- Akun yang cocok tapi bukan admin akan ditolak dengan pesan akses hanya untuk akun admin.
- Wali dan pengguna lain tetap memakai form username/password.

## 7. Yang masih tertunda

- Enforcemen tier berbayar untuk fitur raport dan SPP. Label sudah menampilkan rentang mulai Rp 50.000 per bulan sampai Rp 200.000 per bulan.
- Registrasi admin via OTP ke email (butuh konfigurasi SMTP).

## 8. Status branch

Branch `monet`, commit terakhir: "Tambahkan login admin via Google sign-in (Gmail) dengan auto-buat akun admin".
