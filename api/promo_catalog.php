<?php
/**
 * Tahfidzku — Server-Side Promo Catalog, Pricing Authority & Security Helpers
 *
 * Pure library file (no automatic output or Content-Type side effects).
 * Used by promo.php, request-fitur.php, and api/index.php.
 */

function promoEsc($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function promoFormatRp(int $amount): string {
    return 'Rp ' . number_format($amount, 0, ',', '.');
}

/**
 * Load APP_SECRET identically to api/config.php without triggering JSON headers.
 */
function promoAppSecret(): string {
    static $cached = null;
    if ($cached !== null) return $cached;

    $envFile = __DIR__ . '/.env';
    if (file_exists($envFile)) {
        $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (is_array($lines)) {
            foreach ($lines as $line) {
                $line = trim($line);
                if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
                [$k, $v] = explode('=', $line, 2);
                if (trim($k) === 'APP_SECRET') {
                    $val = trim($v);
                    $len = strlen($val);
                    if ($len >= 2 && (($val[0] === '"' && $val[$len - 1] === '"') || ($val[0] === "'" && $val[$len - 1] === "'"))) {
                        $val = substr($val, 1, -1);
                    }
                    if (strlen($val) >= 32) {
                        $cached = $val;
                        return $cached;
                    }
                }
            }
        }
    }

    $secretFile = __DIR__ . '/.secret';
    if (file_exists($secretFile)) {
        $sec = trim((string)@file_get_contents($secretFile));
        if (strlen($sec) >= 32) {
            $cached = $sec;
            return $cached;
        }
    }

    $generated = bin2hex(random_bytes(32));
    if (@file_put_contents($secretFile, $generated, LOCK_EX) !== false) {
        $cached = $generated;
        return $cached;
    }

    $cached = hash('sha256', __DIR__ . '|' . php_uname());
    return $cached;
}

/**
 * Production security headers for server-rendered PHP pages.
 */
function promoSendHtmlSecurityHeaders(bool $noStore = false): void {
    header('Content-Type: text/html; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
    if ($noStore) {
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        header('Pragma: no-cache');
    }
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
}

function promoClientUaHash(): string {
    return substr(hash('sha256', (string)($_SERVER['HTTP_USER_AGENT'] ?? '')), 0, 16);
}

/**
 * Stateless HMAC-SHA256 CSRF token (shared-hosting friendly, no session lock).
 */
function promoMakeCsrfToken(int $ttlSeconds = 7200): string {
    $payload = [
        'n' => bin2hex(random_bytes(12)),
        'ua' => promoClientUaHash(),
        'exp' => time() + $ttlSeconds,
    ];
    $b = rtrim(strtr(base64_encode((string)json_encode($payload)), '+/', '-_'), '=');
    $sig = hash_hmac('sha256', 'csrf:' . $b, promoAppSecret());
    return $b . '.' . $sig;
}

function promoVerifyCsrfToken(?string $token): bool {
    if (!is_string($token) || $token === '' || strpos($token, '.') === false) return false;
    $parts = explode('.', $token, 2);
    if (count($parts) !== 2) return false;
    [$b, $sig] = $parts;
    $expected = hash_hmac('sha256', 'csrf:' . $b, promoAppSecret());
    if (!hash_equals($expected, $sig)) return false;
    $decoded = base64_decode(strtr($b, '-_', '+/'), true);
    if ($decoded === false) return false;
    $payload = json_decode($decoded, true);
    if (!is_array($payload)) return false;
    if (($payload['exp'] ?? 0) < time()) return false;
    if (!hash_equals((string)($payload['ua'] ?? ''), promoClientUaHash())) return false;
    return true;
}

function promoCoreFeatures(): array {
    return [
        [
            'title' => 'Dashboard & Ringkasan Harian',
            'desc' => 'Tampilan KPI lembaga dan halaqah hari ini, ringkasan setoran terbaru, dan navigasi cepat sesuai peran pengguna.',
        ],
        [
            'title' => 'Manajemen Santri, Ustadz & Halaqah',
            'desc' => 'Pendataan santri multi-program, data ustadz, halaqah dengan dukungan lebih dari satu pengampu, serta mutasi halaqah.',
        ],
        [
            'title' => 'Master Surat & Peta Mushaf 604 Halaman',
            'desc' => 'Database 114 surat Al-Qur\'an beserta pemetaan ayat ke 604 halaman mushaf standar untuk kalkulasi capaian akurat.',
        ],
        [
            'title' => 'Multi-Role Auth & Keamanan Data',
            'desc' => 'Akses terpisah untuk Admin, Ustadz, Wali, dan Pengawas dengan token HMAC-SHA256, rate-limit login, serta backup JSON.',
        ],
        [
            'title' => 'Pengaturan Lembaga & Sesi Dinamis',
            'desc' => 'Kustomisasi nama, alamat, logo, tanda tangan & cap pimpinan, tahun ajaran, standar nilai, serta jam sesi halaqah.',
        ],
    ];
}

function promoFeatureCatalog(): array {
    return [
        [
            'key' => 'whatsapp',
            'name' => 'WhatsApp Otomatis (WA Bridge)',
            'category' => 'Integrasi',
            'importance' => 'Kritis',
            'importanceRank' => 4,
            'price' => 150000,
            'tagline' => 'Kirim laporan hafalan, rekap terjadwal, dan info SPP langsung ke WA wali.',
            'desc' => 'Terhubung dengan sesi WhatsApp admin melalui WA Bridge Node.js yang aman. Mendukung pengiriman instan saat setoran disimpan, rekap terjadwal harian/mingguan/bulanan dari server (anti-dobel), antrian delay acak 8–20 detik agar aman dari banned, serta struk & pengingat SPP.',
            'highlights' => [
                'Kirim otomatis saat ustadz menyimpan setoran',
                'Rekap terjadwal harian, mingguan & bulanan di server',
                'Antrian jeda acak 8–20 detik anti-banned + Log WA',
            ],
        ],
        [
            'key' => 'ziyadah',
            'name' => 'Program Ziyadah (Tahfidz Al-Qur\'an)',
            'category' => 'Program',
            'importance' => 'Kritis',
            'importanceRank' => 4,
            'price' => 125000,
            'tagline' => 'Pencatatan hafalan baru dengan perhitungan halaman mushaf penuh otomatis.',
            'desc' => 'Modul inti untuk program tahfidz. Ustadz mencatat setoran awal–akhir surat & ayat beserta nilai dan catatan. Sistem mengonversi capaian ayat ke juz, halaman, dan ayat secara akurat: 1 halaman hanya dihitung setelah seluruh ayat pada halaman tersebut tuntas disetor.',
            'highlights' => [
                'Aturan halaman penuh (cicilan ayat tetap diakumulasi)',
                'Grafik progres & peta warna 604 halaman mushaf',
                'Mendukung setoran multi-rentang dalam satu sesi',
            ],
        ],
        [
            'key' => 'portalWali',
            'name' => 'Portal Wali Santri',
            'category' => 'Portal',
            'importance' => 'Kritis',
            'importanceRank' => 4,
            'price' => 100000,
            'tagline' => 'Dashboard khusus orang tua untuk memantau hafalan, absensi, catatan & SPP anak.',
            'desc' => 'Orang tua login langsung dengan nomor HP untuk memantau perkembangan anak secara transparan. Jika wali memiliki lebih dari satu anak di lembaga, tersedia pengalih profil anak (multi-santri switcher) dalam satu akun.',
            'highlights' => [
                'Satu akun wali bisa memantau beberapa anak sekaligus',
                'Tampilan grafik hafalan, peta mushaf & catatan ustadz',
                'Wali bisa memperbarui nomor HP & password mandiri',
            ],
        ],
        [
            'key' => 'spp',
            'name' => 'Pembayaran SPP & Jatuh Tempo',
            'category' => 'Keuangan',
            'importance' => 'Kritis',
            'importanceRank' => 4,
            'price' => 100000,
            'tagline' => 'Kelola tagihan SPP bulanan, nominal khusus santri, status jatuh tempo & struk WA.',
            'desc' => 'Pencatatan administrasi SPP bulanan yang terintegrasi dengan data santri. Mendukung nominal default lembaga maupun nominal khusus per santri (termasuk bebas biaya), penentuan tanggal jatuh tempo otomatis, metode bayar (Tunai/Transfer/QRIS), dan status tagihan di Portal Wali.',
            'highlights' => [
                'Deteksi otomatis status Lunas, Belum Bayar & Jatuh Tempo',
                'Kirim tagihan & struk lunas lewat WA (jika modul WA aktif)',
                'Ringkasan pemasukan di dashboard & export Excel',
            ],
        ],
        [
            'key' => 'presensi',
            'name' => 'Presensi Multi-Sesi & Kalender Libur',
            'category' => 'Operasional',
            'importance' => 'Penting',
            'importanceRank' => 3,
            'price' => 85000,
            'tagline' => 'Absensi santri per sesi, absensi wajib ustadz, libur halaqah & kalender libur lembaga.',
            'desc' => 'Catat kehadiran santri berdasarkan sesi dinamis (misal Subuh, Ashar, Maghrib, Isya) dengan pemilihan sesi otomatis sesuai jam perangkat. Ustadz wajib absen terlebih dahulu sebelum mengabsen santri. Dilengkapi fitur libur per halaqah maupun kalender libur seluruh lembaga.',
            'highlights' => [
                'Absensi ustadz terkunci rapi sebelum input kehadiran santri',
                'Status Hadir, Izin, Sakit, Alfa, dan Libur dengan keterangan',
                'Rekap kehadiran bulanan & persentase per sesi',
            ],
        ],
        [
            'key' => 'raport',
            'name' => 'Raport Santri & Cetak',
            'category' => 'Laporan',
            'importance' => 'Penting',
            'importanceRank' => 3,
            'price' => 80000,
            'tagline' => 'Evaluasi semester lengkap dengan 3 model desain, TTD & cap lembaga digital.',
            'desc' => 'Menyusun raport akhir semester santri berdasarkan rekap tahfidz, tahsin, nilai rata-rata, kehadiran, serta input adab/sikap & catatan pembimbing. Mendukung 3 pilihan template cetak (termasuk identitas dwi-bahasa Arab) lengkap dengan tanda tangan dan stempel lembaga.',
            'highlights' => [
                '3 model template raport siap cetak & unduh',
                'Input nilai sikap/adab & catatan semester oleh ustadz',
                'Langsung dapat dilihat oleh wali melalui Portal Wali',
            ],
        ],
        [
            'key' => 'liveMonitor',
            'name' => 'Live Monitor & Akun Pengawas',
            'category' => 'Monitoring',
            'importance' => 'Penting',
            'importanceRank' => 3,
            'price' => 75000,
            'tagline' => 'Pantau aktivitas guru, absensi & setoran hari ini secara real-time + peran Pengawas.',
            'desc' => 'Menghadirkan widget Live Glance di dashboard Admin dan halaman Live Monitor khusus untuk melihat halaqah mana yang sudah berjalan, guru yang hadir, dan santri yang sudah menyetor hari ini. Termasuk hak akses akun khusus Pengawas / Mudir.',
            'highlights' => [
                'Monitoring langsung kehadiran guru & progres setoran harian',
                'Akun Pengawas khusus pantau tanpa risiko ubah data master',
                'Deteksi cepat halaqah yang belum memulai sesi',
            ],
        ],
        [
            'key' => 'laporanPdf',
            'name' => 'Laporan Capaian & Unduh PDF',
            'category' => 'Laporan',
            'importance' => 'Penting',
            'importanceRank' => 3,
            'price' => 70000,
            'tagline' => 'Laporan komprehensif per santri atau halaqah dengan ekspor PDF siap cetak.',
            'desc' => 'Menyajikan rincian capaian tahsin, ziyadah, mutqin, rata-rata nilai, serta kehadiran dalam rentang tanggal fleksibel. Dilengkapi format cetak & unduh PDF beridentitas kop lembaga.',
            'highlights' => [
                'Filter berdasarkan halaqah, santri, program & rentang tanggal',
                'Opsi menyertakan atau menyembunyikan rekap kehadiran',
                'Siap cetak dan unduh PDF untuk arsip lembaga',
            ],
        ],
        [
            'key' => 'tahsin',
            'name' => 'Program Tahsin / Bacaan',
            'category' => 'Program',
            'importance' => 'Penting',
            'importanceRank' => 3,
            'price' => 60000,
            'tagline' => 'Pencatatan setoran perbaikan bacaan, jilid, halaman tilawah & penilaian.',
            'desc' => 'Dirancang khusus untuk santri jenjang dasar (TPQ/Iqro/Tilawah) atau kelas tahsin sebelum masuk program hafalan. Mencatat rentang halaman awal–akhir, nilai bacaan, dan catatan tajwid dari ustadz.',
            'highlights' => [
                'Cocok untuk TPQ, rumah tahsin, atau kelas pra-tahfidz',
                'Santri bisa ikut Tahsin sekaligus Ziyadah di halaqah berbeda',
                'Tercatat rapi di riwayat, laporan & portal wali',
            ],
        ],
        [
            'key' => 'murojaah',
            'name' => 'Program & Laporan Murojaah Bebas',
            'category' => 'Program',
            'importance' => 'Menengah',
            'importanceRank' => 2,
            'price' => 55000,
            'tagline' => 'Setoran pengulangan hafalan fleksibel dengan rekap halaman terpisah.',
            'desc' => 'Memfasilitasi santri menyetor murojaah bebas tanpa terikat urutan program ziyadah, bahkan beberapa kali dalam sehari dengan nilai opsional. Perhitungan cakupan halaman tetap akurat namun tidak menggandakan angka total hafalan baru, dan memiliki menu laporan tersendiri.',
            'highlights' => [
                'Bebas lintas surat/juz & bisa beberapa kali sehari',
                'Tidak mencampur/menambah total hafalan ziyadah',
                'Halaman Laporan Murojaah tersendiri untuk Admin & Ustadz',
            ],
        ],
        [
            'key' => 'rekapSetoran',
            'name' => 'Rekap Setoran & Kartu JPG',
            'category' => 'Laporan',
            'importance' => 'Menengah',
            'importanceRank' => 2,
            'price' => 50000,
            'tagline' => 'Rekap setoran mingguan/periodik per ustadz serta kartu gambar JPG siap bagikan.',
            'desc' => 'Memantau konsistensi setoran santri dan performa pengampu secara mingguan atau periode tertentu, melacak santri yang belum menyetor, dan menghasilkan kartu capaian berformat gambar JPG yang praktis dibagikan ke grup wali.',
            'highlights' => [
                'Rekap performa setoran mingguan per ustadz & halaqah',
                'Unduh kartu ringkasan capaian dalam format gambar JPG',
                'Memudahkan evaluasi kedisiplinan setoran santri',
            ],
        ],
        [
            'key' => 'mutqin',
            'name' => 'Program Mutqin',
            'category' => 'Program',
            'importance' => 'Menengah',
            'importanceRank' => 2,
            'price' => 45000,
            'tagline' => 'Pencatatan ujian penguatan hafalan mutqin untuk santri tingkat lanjut.',
            'desc' => 'Tab dan formulir khusus untuk mencatat ujian atau sima\'an hafalan mutqin (penguatan hafalan 30 juz atau juz tertentu) lengkap dengan penilaian kualitas hafalan serta riwayat terstruktur.',
            'highlights' => [
                'Memisahkan pencatatan ujian mutqin dari setoran harian',
                'Menjaga riwayat pencapaian hafalan santri senior tetap rapi',
                'Tampil di dashboard & grafik perkembangan santri',
            ],
        ],
        [
            'key' => 'talim',
            'name' => 'Kajian & Kitab PDF',
            'category' => 'Operasional',
            'importance' => 'Menengah',
            'importanceRank' => 2,
            'price' => 40000,
            'tagline' => 'Jadwal & penugasan mapel kajian, pembaca kitab PDF, absensi & jurnal ustadz.',
            'desc' => 'Mengelola sesi kajian kitab/materi diniyah di luar setoran Al-Qur\'an. Admin dapat mengatur mata pelajaran kajian dan mengunggah file kitab PDF; ustadz mengisi absensi sesi Kajian (centang semua hadir praktis) dan jurnal materi yang diajarkan.',
            'highlights' => [
                'Absensi sesi Kajian terpisah berbasis kelas pendidikan',
                'Upload & baca materi kitab PDF langsung di aplikasi',
                'Jurnal materi kajian ustadz untuk arsip kurikulum',
            ],
        ],
        [
            'key' => 'notifikasi',
            'name' => 'Notifikasi Aplikasi & PWA Push',
            'category' => 'Integrasi',
            'importance' => 'Pendukung',
            'importanceRank' => 1,
            'price' => 35000,
            'tagline' => 'Pengingat setoran terlewat, notifikasi in-app, dan push notification perangkat.',
            'desc' => 'Memberikan peringatan otomatis di dalam aplikasi bagi admin, ustadz, dan wali saat ada setoran terlewat atau aktivitas penting. Mendukung notifikasi perangkat melalui instalasi PWA (Progressive Web App) tanpa harus membuka browser terus-menerus.',
            'highlights' => [
                'Deteksi otomatis setoran terlewat harian',
                'Batas frekuensi notifikasi per hari dapat diatur Admin',
                'Dukungan push notification PWA di HP & desktop',
            ],
        ],
        [
            'key' => 'importExcel',
            'name' => 'Import Excel Massal',
            'category' => 'Data',
            'importance' => 'Pendukung',
            'importanceRank' => 1,
            'price' => 30000,
            'tagline' => 'Input ratusan data santri, wali, dan ustadz sekaligus dalam hitungan detik.',
            'desc' => 'Mempercepat onboarding lembaga baru atau tahun ajaran baru dengan fitur impor massal data Santri, akun Wali otomatis, dan data Ustadz dari file Excel/CSV atau salin-tempel langsung dari spreadsheet.',
            'highlights' => [
                'Mendukung upload CSV/HTML-table & copy-paste dari Excel',
                'Otomatis membuat relasi akun wali & format password awal',
                'Menghemat jam kerja admin saat awal pendaftaran santri',
            ],
        ],
        [
            'key' => 'exportExcel',
            'name' => 'Export Excel (.xlsx / .xls)',
            'category' => 'Data',
            'importance' => 'Pendukung',
            'importanceRank' => 1,
            'price' => 25000,
            'tagline' => 'Unduh data master, rekap kehadiran, setoran & SPP ke format spreadsheet.',
            'desc' => 'Menambahkan tombol Export Excel di berbagai halaman master dan laporan admin sehingga data santri, rekap kehadiran, dan laporan keuangan SPP mudah diolah lebih lanjut di Microsoft Excel atau Google Sheets.',
            'highlights' => [
                'Ekspor cepat data master santri & ustadz',
                'Ekspor laporan SPP & rekap kehadiran bulanan',
                'Format tabel rapi siap olah untuk laporan yayasan',
            ],
        ],
        [
            'key' => 'quran',
            'name' => 'Al-Qur\'an Digital (Mushaf 604 Hal)',
            'category' => 'Utilitas',
            'importance' => 'Pendukung',
            'importanceRank' => 1,
            'price' => 20000,
            'tagline' => 'Pembaca Mushaf Uthmani standar Madani + terjemahan Indonesia & Inggris.',
            'desc' => 'Mushaf Al-Qur\'an digital terintegrasi dengan tampilan halaman mushaf 604 halaman maupun mode terjemahan (Indonesia & Inggris). Bisa diakses langsung dari halaman login tanpa akun, dilengkapi mode layar penuh, pengaturan ukuran font Arab, serta cache offline per surat.',
            'highlights' => [
                'Mode Mushaf 604 halaman atau mode ayat + terjemah',
                'Mode baca layar penuh & pengaturan ukuran huruf Arab',
                'Bisa diakses tanpa login sebagai fasilitas publik lembaga',
            ],
        ],
    ];
}

function promoPresets(): array {
    $allKeys = array_map(fn($f) => $f['key'], promoFeatureCatalog());
    return [
        [
            'id' => 'tahsinOnly',
            'name' => 'TPQ / Tahsin Dasar',
            'badge' => 'Hemat',
            'desc' => 'Fokus program tahsin/tilawah untuk TPQ atau kelas baca Al-Qur\'an pemula.',
            'keys' => ['tahsin'],
        ],
        [
            'id' => 'tahfidzCore',
            'name' => 'Rumah Tahfidz Inti',
            'badge' => 'Populer',
            'desc' => 'Ziyadah hafalan, presensi multi-sesi, rekap setoran & laporan PDF.',
            'keys' => ['ziyadah', 'presensi', 'rekapSetoran', 'laporanPdf'],
        ],
        [
            'id' => 'pro',
            'name' => 'Paket Lembaga Pro',
            'badge' => 'Terlaris',
            'desc' => 'Semua program hafalan, presensi, live monitor, raport, SPP, Excel & Portal Wali.',
            'keys' => ['tahsin', 'ziyadah', 'mutqin', 'murojaah', 'presensi', 'liveMonitor', 'rekapSetoran', 'laporanPdf', 'raport', 'importExcel', 'exportExcel', 'portalWali', 'notifikasi', 'quran', 'spp'],
        ],
        [
            'id' => 'lengkap',
            'name' => 'Full Ekosistem (17 Fitur)',
            'badge' => 'Lengkap',
            'desc' => 'Seluruh modul termasuk Kajian & Kitab PDF serta WhatsApp Otomatis (WA Bridge).',
            'keys' => $allKeys,
        ],
    ];
}

function promoRoles(): array {
    return [
        [
            'id' => 'admin',
            'name' => 'Admin Lembaga',
            'badge' => 'Kendali Penuh',
            'summary' => 'Pusat pengelolaan data induk, kurikulum tahfidz, keuangan SPP, hingga integrasi WhatsApp.',
            'capabilities' => [
                'Dashboard KPI operasional, status absensi halaqah per sesi & ringkasan SPP',
                'Kelola data Santri, Ustadz, Wali, Halaqah (bisa multi-pengampu) & mutasi antar-halaqah',
                'Atur tahun ajaran, semester, jam sesi pertemuan custom, logo, TTD & cap lembaga',
                'Kelola Kalender Libur Lembaga, pembayaran SPP, raport semester & backup database JSON',
            ],
        ],
        [
            'id' => 'ustadz',
            'name' => 'Ustadz / Pengampu',
            'badge' => 'Praktis di Halaqah',
            'summary' => 'Alur kerja harian yang cepat di HP untuk absensi sesi dan input setoran santri.',
            'capabilities' => [
                'Absensi ustadz sekali ketuk lalu buka absensi santri otomatis sesuai jam sesi aktif',
                'Input setoran Tahsin, Ziyadah, Mutqin, dan Murojaah dengan pencarian surat & ayat cepat',
                'Fitur liburkan halaqah per sesi jika berhalangan atau ada kegiatan lembaga',
                'Isi jurnal kajian, lihat rekap setoran, laporan capaian & input sikap untuk raport',
            ],
        ],
        [
            'id' => 'wali',
            'name' => 'Wali / Orang Tua',
            'badge' => 'Transparan',
            'summary' => 'Memantau amanah hafalan putra-putri langsung dari HP tanpa perlu menunggu akhir semester.',
            'capabilities' => [
                'Login memakai nomor HP & dukungan pindah profil anak dalam satu akun (jika punya >1 anak)',
                'Lihat total hafalan (juz/halaman/ayat), grafik perkembangan & peta warna 604 halaman mushaf',
                'Cek kehadiran per sesi, status tagihan/lunas SPP bulanan & catatan langsung dari ustadz',
                'Unduh/lihat raport semester digital serta update nomor HP sendiri untuk laporan WhatsApp',
            ],
        ],
        [
            'id' => 'pengawas',
            'name' => 'Pengawas / Mudir',
            'badge' => 'Monitoring',
            'summary' => 'Akun khusus pimpinan atau supervisor untuk memantau jalannya halaqah tanpa risiko salah ubah data.',
            'capabilities' => [
                'Akses langsung ke halaman Live Monitor real-time kehadiran ustadz dan setoran santri',
                'Tinjau rekap setoran, rekap kehadiran, riwayat setoran & laporan murojaah',
                'Pantau laporan capaian dan kalender libur lembaga secara ringkas',
                'Hak akses baca & pemantauan terpisah dari pengelolaan data master',
            ],
        ],
    ];
}

function promoFaqs(): array {
    return [
        [
            'q' => 'Kenapa harga per fitur berbeda-beda antara Rp 20.000 sampai Rp 150.000/bulan?',
            'a' => 'Agar lembaga kecil seperti TPQ atau rumah tahfidz rintisan tidak perlu membayar mahal untuk fitur yang belum dipakai. Fitur berbeban tinggi & berdampak langsung seperti WhatsApp Bridge (Rp 150rb) atau Ziyadah (Rp 125rb) dipisahkan dari fitur utilitas ringan seperti Al-Qur\'an Digital (Rp 20rb) atau Export Excel (Rp 25rb).',
        ],
        [
            'q' => 'Apakah fitur dasar seperti data santri, ustadz, dan halaqah dikenakan biaya tambahan?',
            'a' => 'Tidak. Fondasi sistem (Dashboard utama, Data Santri, Data Ustadz, Data Halaqah multi-pengampu, Master 114 Surat, Pengaturan Lembaga & Backup) sudah termasuk otomatis ketika lembaga Anda mengaktifkan minimal satu fitur layanan.',
        ],
        [
            'q' => 'Bisakah saya menambah atau mengurangi fitur di bulan berikutnya?',
            'a' => 'Bisa. Tahfidzku memiliki panel kontrol fitur di level Superuser yang dapat menyalakan atau mematikan ke-17 modul secara instan tanpa mengganggu data historis yang sudah tersimpan.',
        ],
        [
            'q' => 'Bagaimana cara perhitungan harga saat Request Fitur dikirim?',
            'a' => 'Semua tarif fitur tersimpan dan dihitung ulang secara otoritatif di server PHP (bukan di browser), diverifikasi dengan token CSRF HMAC-SHA256, dan tersimpan ke database lembaga lengkap dengan kode referensi unik.',
        ],
        [
            'q' => 'Apakah aplikasi ini bisa dipasang di HP dan shared hosting biasa?',
            'a' => 'Ya. Frontend ringan tanpa build step dan mendukung PWA (installable di Android/iOS/Desktop), sementara backend menggunakan PHP 8 PDO (MySQL/SQLite). Khusus WhatsApp Bridge berjalan sebagai service Node.js terpisah.',
        ],
    ];
}

/**
 * Authoritative server-side feature price & flag computation.
 */
function promoCalculateFeatures(array $requestedKeys): array {
    $catalog = promoFeatureCatalog();
    $selectedSet = [];
    foreach ($requestedKeys as $k) {
        if (is_string($k) && $k !== '') {
            $selectedSet[$k] = true;
        }
    }

    $items = [];
    $keys = [];
    $flags = [];
    $total = 0;

    foreach ($catalog as $f) {
        $isOn = isset($selectedSet[$f['key']]);
        $flags[$f['key']] = $isOn;
        if ($isOn) {
            $keys[] = $f['key'];
            $items[] = [
                'key' => $f['key'],
                'name' => $f['name'],
                'category' => $f['category'],
                'importance' => $f['importance'],
                'price' => (int)$f['price'],
            ];
            $total += (int)$f['price'];
        }
    }

    return [
        'keys' => $keys,
        'items' => $items,
        'flags' => $flags,
        'totalMonthly' => $total,
    ];
}

function promoClientDataJson(): string {
    $payload = [
        'features' => promoFeatureCatalog(),
        'presets' => promoPresets(),
        'roles' => promoRoles(),
    ];
    return (string)json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
}

/**
 * Idempotent table creator for feature_requests (works on SQLite & MySQL).
 */
function ensureFeatureRequestsTable(PDO $db): void {
    static $done = false;
    if ($done) return;
    $done = true;
    $db->exec(
        'CREATE TABLE IF NOT EXISTS feature_requests (
            id VARCHAR(64) PRIMARY KEY,
            ref_code VARCHAR(32) NOT NULL,
            lembaga VARCHAR(160) NOT NULL,
            pic VARCHAR(120) NOT NULL,
            wa VARCHAR(32) NOT NULL,
            santri_tier VARCHAR(40) NOT NULL,
            catatan TEXT,
            features_json TEXT NOT NULL,
            flags_json TEXT NOT NULL,
            total_monthly INT NOT NULL,
            status VARCHAR(24) NOT NULL DEFAULT \'pending\',
            ip_address VARCHAR(64),
            created_at VARCHAR(40) NOT NULL
        )'
    );
}
