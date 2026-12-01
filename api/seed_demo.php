<?php
/**
 * Tahfidzku — Demo Seed Generator
 *
 * Membuat database SQLite contoh yang kaya dan realistis untuk DEMO_MODE
 * tanpa menyentuh database production.
 *
 * Penggunaan CLI:
 *   php api/seed_demo.php           -> membuat api/demo_seed.sqlite
 *   php api/seed_demo.php --apply   -> membuat api/demo_seed.sqlite & menyalin ke api/tahfidzku.sqlite (hanya jika DEMO_MODE=true)
 *
 * Penggunaan Web (cPanel tanpa SSH):
 *   api/seed_demo.php?token=ISI_INSTALL_TOKEN  (hanya aktif jika DEMO_MODE=true)
 */

$demoSeedPath = __DIR__ . '/demo_seed.sqlite';
$isCli = (PHP_SAPI === 'cli');
$applyFlag = $isCli && in_array('--apply', $argv ?? [], true);

if (!$isCli) {
    // Web mode membutuhkan DEMO_MODE=true dan token valid.
    define('DB_DRIVER', 'sqlite');
    define('DB_SQLITE_PATH', $demoSeedPath);
    require_once __DIR__ . '/config.php';
    if (!isDemoMode()) {
        err('Endpoint ini hanya aktif saat DEMO_MODE=true.', 403);
    }
    $expectedToken = trim((string)($envVars['SEED_DEMO_TOKEN'] ?? ($envVars['INSTALL_TOKEN'] ?? '')));
    $provided = (string)($_GET['token'] ?? '');
    if ($expectedToken === '' || !hash_equals($expectedToken, $provided)) {
        err('Token seed demo tidak valid. Set SEED_DEMO_TOKEN atau INSTALL_TOKEN di api/.env.', 403);
    }
    if (file_exists($demoSeedPath)) {
        @unlink($demoSeedPath);
    }
} else {
    if (file_exists($demoSeedPath)) {
        @unlink($demoSeedPath);
    }
    define('DB_DRIVER', 'sqlite');
    define('DB_SQLITE_PATH', $demoSeedPath);
    require_once __DIR__ . '/config.php';
}

$db = pdo();
$db->exec('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password TEXT, role TEXT, refId TEXT)');
$db->exec('CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, data TEXT)');
$db->exec('CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, type TEXT, data TEXT)');
NormalizedStore::activateFreshDatabase();

// 1. Settings (semua 17 modul aktif untuk demo)
$allFeatures = [];
foreach (array_keys(defaultFeatures()) as $fk) {
    $allFeatures[$fk] = true;
}

$mapelList = [
    ['id' => 'mapel_quran', 'nama' => 'Tahfidz & Tajwid'],
    ['id' => 'mapel_fiqih', 'nama' => 'Fiqih Ibadah'],
    ['id' => 'mapel_akhlak', 'nama' => 'Adab & Akhlak'],
];

$ustadzData = [
    [
        'id' => 'ust_demo_1',
        'nama' => 'Ust. Ahmad Fauzi, Lc.',
        'noHp' => '0812000001',
        'email' => 'ahmad@alhikmah-demo.id',
        'status' => 'Aktif',
        'halaqah' => 'Halaqah Abu Bakar (Ziyadah)',
        'talimMengajar' => [
            ['mapelId' => 'mapel_quran', 'kelasKeys' => ['SD|4A', 'SD|5A', 'SMP|7A', 'SMP|8A']],
            ['mapelId' => 'mapel_fiqih', 'kelasKeys' => ['SMP|7A', 'SMP|8A', 'SMA|10A']],
        ],
    ],
    [
        'id' => 'ust_demo_2',
        'nama' => 'Ustz. Siti Aminah, S.Pd.I',
        'noHp' => '0812000002',
        'email' => 'aminah@alhikmah-demo.id',
        'status' => 'Aktif',
        'halaqah' => 'Halaqah Khadijah (Tahsin)',
        'talimMengajar' => [
            ['mapelId' => 'mapel_quran', 'kelasKeys' => ['TPQ|1A', 'TPQ|2A', 'SD|3A']],
            ['mapelId' => 'mapel_akhlak', 'kelasKeys' => ['TPQ|1A', 'SD|3A', 'SD|4A']],
        ],
    ],
    [
        'id' => 'ust_demo_3',
        'nama' => 'Ust. Muhammad Ridwan, Al-Hafidz',
        'noHp' => '0812000003',
        'email' => 'ridwan@alhikmah-demo.id',
        'status' => 'Aktif',
        'halaqah' => 'Halaqah Utsman (Mutqin)',
        'talimMengajar' => [
            ['mapelId' => 'mapel_fiqih', 'kelasKeys' => ['SMP|7A', 'SMA|10A', 'SMA|11A']],
        ],
    ],
];

$halaqahData = [
    [
        'id' => 'hal_demo_1',
        'nama' => 'Halaqah Khadijah (Tahsin)',
        'ustadz' => 'Ustz. Siti Aminah, S.Pd.I',
        'ustadzId' => 'ust_demo_2',
        'ustadzIds' => ['ust_demo_2'],
        'ustadzNames' => ['Ustz. Siti Aminah, S.Pd.I'],
        'level' => 'Tahsin',
        'jumlahSantri' => 4,
        'hari' => 'Senin – Sabtu',
        'jam' => '04:30 – 06:00',
        'ruangan' => 'Masjid Lantai 1',
        'setoranBacaan' => false,
    ],
    [
        'id' => 'hal_demo_2',
        'nama' => 'Halaqah Abu Bakar (Ziyadah)',
        'ustadz' => 'Ust. Ahmad Fauzi, Lc.',
        'ustadzId' => 'ust_demo_1',
        'ustadzIds' => ['ust_demo_1'],
        'ustadzNames' => ['Ust. Ahmad Fauzi, Lc.'],
        'level' => 'Ziyadah',
        'jumlahSantri' => 5,
        'hari' => 'Senin – Sabtu',
        'jam' => '04:30 – 06:00',
        'ruangan' => 'Aula Tahfidz A',
        'setoranBacaan' => true,
    ],
    [
        'id' => 'hal_demo_3',
        'nama' => 'Halaqah Aisyah (Ziyadah Putri)',
        'ustadz' => 'Ustz. Siti Aminah, S.Pd.I',
        'ustadzId' => 'ust_demo_2',
        'ustadzIds' => ['ust_demo_2'],
        'ustadzNames' => ['Ustz. Siti Aminah, S.Pd.I'],
        'level' => 'Ziyadah',
        'jumlahSantri' => 4,
        'hari' => 'Senin – Sabtu',
        'jam' => '15:30 – 17:00',
        'ruangan' => 'Aula Tahfidz B',
        'setoranBacaan' => false,
    ],
    [
        'id' => 'hal_demo_4',
        'nama' => 'Halaqah Utsman (Mutqin)',
        'ustadz' => 'Ust. Muhammad Ridwan, Al-Hafidz',
        'ustadzId' => 'ust_demo_3',
        'ustadzIds' => ['ust_demo_3', 'ust_demo_1'],
        'ustadzNames' => ['Ust. Muhammad Ridwan, Al-Hafidz', 'Ust. Ahmad Fauzi, Lc.'],
        'level' => 'Mutqin',
        'jumlahSantri' => 3,
        'hari' => 'Senin – Sabtu',
        'jam' => '18:00 – 19:15',
        'ruangan' => 'Mushalla Utama',
        'setoranBacaan' => false,
    ],
];

$settings = defaultSettings();
$settings['features'] = $allFeatures;
$settings['namaLembaga'] = 'Rumah Tahfidz Al-Hikmah (Demo)';
$settings['namaLembagaArab'] = 'دار التحفيظ الحكمة';
$settings['alamat'] = 'Jl. Pendidikan Islam No. 17, Jakarta Selatan';
$settings['kota'] = 'Jakarta';
$settings['namaPimpinan'] = 'KH. Abdullah Syafi\'i';
$settings['sppNominal'] = 150000;
$settings['sppJatuhTempo'] = 10;
$settings['tahunAjaran'] = '2026/2027';
$settings['semester'] = 'Ganjil';
$settings['talimMapel'] = $mapelList;
$settings['talimMalam'] = ['ustadzIds' => ['ust_demo_1', 'ust_demo_3'], 'judulKitab' => 'Riyadhus Shalihin', 'bab' => 'Keikhlasan & Niat'];
$settings['waAuto'] = true;
$settings['waAutoTrigger'] = ['setoran' => true, 'harian' => true, 'mingguan' => true, 'bulanan' => false];
saveSettings($settings);

// 2. Users (admin, ustadz, wali, pengawas, superuser)
$passDemo = password_hash('12345678', PASSWORD_DEFAULT);
$passAdmin = password_hash('admin123', PASSWORD_DEFAULT);
$passSuper = password_hash((string)($envVars['SUPERUSER_PASSWORD'] ?? 'superuser123'), PASSWORD_DEFAULT);
$userRows = [
    ['usr_demo_admin', 'admin', $passAdmin, 'admin', null],
    ['usr_demo_ust1', 'ustadz1', $passDemo, 'ustadz', 'ust_demo_1'],
    ['usr_demo_ust2', 'ustadz2', $passDemo, 'ustadz', 'ust_demo_2'],
    ['usr_demo_ust3', 'ustadz3', $passDemo, 'ustadz', 'ust_demo_3'],
    ['usr_demo_wali1', '0812111111', $passDemo, 'wali', 'wali_demo_1'],
    ['usr_demo_wali2', '0812222222', $passDemo, 'wali', 'wali_demo_2'],
    ['usr_demo_pengawas', 'pengawas1', $passDemo, 'pengawas', null],
    ['usr_demo_super', (string)($envVars['SUPERUSER_USERNAME'] ?? 'superuser'), $passSuper, 'superuser', null],
];
$insUser = $db->prepare('INSERT INTO users (id, username, password, role, refId) VALUES (?, ?, ?, ?, ?)');
foreach ($userRows as $ur) {
    $insUser->execute($ur);
}

foreach ($ustadzData as $u) {
    putRecord('ustadz', $u['id'], $u);
}
foreach ($halaqahData as $h) {
    putRecord('halaqah', $h['id'], $h);
}

// 3. Wali & 16 Santri (2 anak bersaudara terhubung ke wali_demo_1 untuk demo Portal Wali)
$waliList = [
    ['id' => 'wali_demo_1', 'nama' => 'Bpk. Ahmad Fauzan', 'noHp' => '0812111111', 'santriId' => 'san_demo_1'],
    ['id' => 'wali_demo_2', 'nama' => 'Ibu Siti Fatimah', 'noHp' => '0812222222', 'santriId' => 'san_demo_3'],
    ['id' => 'wali_demo_3', 'nama' => 'Bpk. Hendra Kusuma', 'noHp' => '0812333333', 'santriId' => 'san_demo_4'],
    ['id' => 'wali_demo_4', 'nama' => 'Ibu Nurul Hidayah', 'noHp' => '0812444444', 'santriId' => 'san_demo_5'],
    ['id' => 'wali_demo_5', 'nama' => 'Bpk. Dedi Pratama', 'noHp' => '0812555555', 'santriId' => 'san_demo_6'],
    ['id' => 'wali_demo_6', 'nama' => 'Ibu Rahmawati', 'noHp' => '0812666666', 'santriId' => 'san_demo_7'],
];
foreach ($waliList as $w) {
    putRecord('wali', $w['id'], $w);
}

$santriSeeds = [
    ['id' => 'san_demo_1', 'nama' => 'Muhammad Zaid Al-Farisi', 'nis' => '2026001', 'jk' => 'L', 'tingkat' => 'SMP', 'kelas' => '7A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Abu Bakar (Ziyadah)', 'waliId' => 'wali_demo_1', 'namaWali' => 'Bpk. Ahmad Fauzan', 'noHpWali' => '0812111111', 'programs' => ['Ziyadah', 'Tahsin']],
    ['id' => 'san_demo_2', 'nama' => 'Aisyah Zahra Fauzan', 'nis' => '2026002', 'jk' => 'P', 'tingkat' => 'SD', 'kelas' => '4A', 'level' => 'Tahsin', 'halaqah' => 'Halaqah Khadijah (Tahsin)', 'waliId' => 'wali_demo_1', 'namaWali' => 'Bpk. Ahmad Fauzan', 'noHpWali' => '0812111111', 'programs' => ['Tahsin']],
    ['id' => 'san_demo_3', 'nama' => 'Fatimah Az-Zahra', 'nis' => '2026003', 'jk' => 'P', 'tingkat' => 'SMP', 'kelas' => '8A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Aisyah (Ziyadah Putri)', 'waliId' => 'wali_demo_2', 'namaWali' => 'Ibu Siti Fatimah', 'noHpWali' => '0812222222', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_4', 'nama' => 'Abdullah Umar', 'nis' => '2026004', 'jk' => 'L', 'tingkat' => 'SMA', 'kelas' => '10A', 'level' => 'Mutqin', 'halaqah' => 'Halaqah Utsman (Mutqin)', 'waliId' => 'wali_demo_3', 'namaWali' => 'Bpk. Hendra Kusuma', 'noHpWali' => '0812333333', 'programs' => ['Mutqin', 'Ziyadah']],
    ['id' => 'san_demo_5', 'nama' => 'Khadijah Salsabila', 'nis' => '2026005', 'jk' => 'P', 'tingkat' => 'SD', 'kelas' => '5A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Aisyah (Ziyadah Putri)', 'waliId' => 'wali_demo_4', 'namaWali' => 'Ibu Nurul Hidayah', 'noHpWali' => '0812444444', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_6', 'nama' => 'Bilal Ibrahim', 'nis' => '2026006', 'jk' => 'L', 'tingkat' => 'TPQ', 'kelas' => '1A', 'level' => 'Tahsin', 'halaqah' => 'Halaqah Khadijah (Tahsin)', 'waliId' => 'wali_demo_5', 'namaWali' => 'Bpk. Dedi Pratama', 'noHpWali' => '0812555555', 'programs' => ['Tahsin']],
    ['id' => 'san_demo_7', 'nama' => 'Salman Al-Ghifari', 'nis' => '2026007', 'jk' => 'L', 'tingkat' => 'SMP', 'kelas' => '7A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Abu Bakar (Ziyadah)', 'waliId' => 'wali_demo_6', 'namaWali' => 'Ibu Rahmawati', 'noHpWali' => '0812666666', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_8', 'nama' => 'Hafshah Maulida', 'nis' => '2026008', 'jk' => 'P', 'tingkat' => 'SD', 'kelas' => '3A', 'level' => 'Tahsin', 'halaqah' => 'Halaqah Khadijah (Tahsin)', 'waliId' => 'wali_demo_2', 'namaWali' => 'Ibu Siti Fatimah', 'noHpWali' => '0812222222', 'programs' => ['Tahsin']],
    ['id' => 'san_demo_9', 'nama' => 'Usman Bin Affan Putra', 'nis' => '2026009', 'jk' => 'L', 'tingkat' => 'SMA', 'kelas' => '11A', 'level' => 'Mutqin', 'halaqah' => 'Halaqah Utsman (Mutqin)', 'waliId' => 'wali_demo_3', 'namaWali' => 'Bpk. Hendra Kusuma', 'noHpWali' => '0812333333', 'programs' => ['Mutqin']],
    ['id' => 'san_demo_10', 'nama' => 'Maryam Al-Mujahidah', 'nis' => '2026010', 'jk' => 'P', 'tingkat' => 'SMP', 'kelas' => '8A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Aisyah (Ziyadah Putri)', 'waliId' => 'wali_demo_4', 'namaWali' => 'Ibu Nurul Hidayah', 'noHpWali' => '0812444444', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_11', 'nama' => 'Hamzah Asadullah', 'nis' => '2026011', 'jk' => 'L', 'tingkat' => 'SD', 'kelas' => '5A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Abu Bakar (Ziyadah)', 'waliId' => 'wali_demo_5', 'namaWali' => 'Bpk. Dedi Pratama', 'noHpWali' => '0812555555', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_12', 'nama' => 'Zainab Al-Kubro', 'nis' => '2026012', 'jk' => 'P', 'tingkat' => 'TPQ', 'kelas' => '2A', 'level' => 'Tahsin', 'halaqah' => 'Halaqah Khadijah (Tahsin)', 'waliId' => 'wali_demo_6', 'namaWali' => 'Ibu Rahmawati', 'noHpWali' => '0812666666', 'programs' => ['Tahsin']],
    ['id' => 'san_demo_13', 'nama' => 'Ali Zainal Abidin', 'nis' => '2026013', 'jk' => 'L', 'tingkat' => 'SMP', 'kelas' => '8A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Abu Bakar (Ziyadah)', 'waliId' => 'wali_demo_3', 'namaWali' => 'Bpk. Hendra Kusuma', 'noHpWali' => '0812333333', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_14', 'nama' => 'Ruqayyah Azzahra', 'nis' => '2026014', 'jk' => 'P', 'tingkat' => 'SMA', 'kelas' => '10A', 'level' => 'Mutqin', 'halaqah' => 'Halaqah Utsman (Mutqin)', 'waliId' => 'wali_demo_4', 'namaWali' => 'Ibu Nurul Hidayah', 'noHpWali' => '0812444444', 'programs' => ['Mutqin']],
    ['id' => 'san_demo_15', 'nama' => 'Thariq Ziyad', 'nis' => '2026015', 'jk' => 'L', 'tingkat' => 'SD', 'kelas' => '4A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Abu Bakar (Ziyadah)', 'waliId' => 'wali_demo_5', 'namaWali' => 'Bpk. Dedi Pratama', 'noHpWali' => '0812555555', 'programs' => ['Ziyadah']],
    ['id' => 'san_demo_16', 'nama' => 'Nusaibah Ummu Umarah', 'nis' => '2026016', 'jk' => 'P', 'tingkat' => 'SMP', 'kelas' => '7A', 'level' => 'Ziyadah', 'halaqah' => 'Halaqah Aisyah (Ziyadah Putri)', 'waliId' => 'wali_demo_6', 'namaWali' => 'Ibu Rahmawati', 'noHpWali' => '0812666666', 'programs' => ['Ziyadah']],
];

foreach ($santriSeeds as $idx => $s) {
    $progMap = [];
    foreach ($s['programs'] as $p) {
        $progMap[$p] = $p === 'Tahsin' ? 'Halaqah Khadijah (Tahsin)' : $s['halaqah'];
    }
    putRecord('santri', $s['id'], [
        'id' => $s['id'],
        'nama' => $s['nama'],
        'nis' => $s['nis'],
        'jk' => $s['jk'],
        'tglLahir' => '2013-0' . (($idx % 9) + 1) . '-12',
        'alamat' => 'Jl. Pesantren No. ' . ($idx + 10) . ', Jakarta Selatan',
        'noHp' => '08130000' . str_pad((string)($idx + 1), 2, '0', STR_PAD_LEFT),
        'namaWali' => $s['namaWali'],
        'noHpWali' => $s['noHpWali'],
        'status' => 'Aktif',
        'level' => $s['level'],
        'programAktif' => $s['programs'],
        'halaqahProgram' => $progMap,
        'tingkat' => $s['tingkat'],
        'kelas' => $s['kelas'],
        'halaqah' => $s['halaqah'],
        'waliId' => $s['waliId'],
    ]);
}

// Helper tanggal relatif terhadap hari ini
$todayDt = new DateTimeImmutable(date('Y-m-d'));
$dayIso = fn(int $offsetDays): string => $todayDt->modify(($offsetDays >= 0 ? '+' : '') . $offsetDays . ' days')->format('Y-m-d');
$nowMs = time() * 1000;

// 4. Setoran Tahsin, Ziyadah, Mutqin, Murojaah (10 hari terakhir)
$ziyadahPassages = [
    [78, 1, 78, 40],  // An-Naba 1-40 (Juz 30 penuh)
    [79, 1, 79, 46],  // An-Nazi'at
    [80, 1, 80, 42],  // 'Abasa
    [81, 1, 81, 29],  // At-Takwir
    [82, 1, 82, 19],  // Al-Infitar
    [67, 1, 67, 30],  // Al-Mulk
    [68, 1, 68, 52],  // Al-Qalam
];

foreach ($santriSeeds as $idx => $s) {
    $ustId = ($s['level'] === 'Tahsin' || $s['jk'] === 'P') ? 'ust_demo_2' : ($s['level'] === 'Mutqin' ? 'ust_demo_3' : 'ust_demo_1');
    if (in_array('Tahsin', $s['programs'], true)) {
        for ($d = 0; $d < 4; $d++) {
            $tgl = $dayIso(-($d * 2));
            putRecord('tahsin', 'th_demo_' . $idx . '_' . $d, [
                'santriId' => $s['id'],
                'ustadzId' => 'ust_demo_2',
                'tanggal' => $tgl,
                'halAwal' => 1 + $d * 2,
                'halAkhir' => 2 + $d * 2,
                'nilai' => 84 + (($idx + $d) % 14),
                'catatan' => 'Makhraj & mad sudah membaik, lanjutkan.',
                '_created' => $nowMs - ($d * 86400000),
            ]);
        }
    }
    if (in_array('Ziyadah', $s['programs'], true)) {
        for ($d = 0; $d < 4; $d++) {
            $p = $ziyadahPassages[($idx + $d) % count($ziyadahPassages)];
            $tgl = $dayIso(-($d * 2));
            putRecord('ziyadahHafalan', 'zh_demo_' . $idx . '_' . $d, [
                'santriId' => $s['id'],
                'ustadzId' => $ustId,
                'tanggal' => $tgl,
                'sAwal' => $p[0],
                'aAwal' => $p[1],
                'sAkhir' => $p[2],
                'aAkhir' => $p[3],
                'nilai' => 86 + (($idx + $d) % 13),
                'catatan' => 'Lancar, tajwid & waqaf ibtida terjaga.',
                '_created' => $nowMs - ($d * 86400000),
            ]);
        }
        putRecord('murojaah', 'mr_demo_' . $idx, [
            'santriId' => $s['id'],
            'ustadzId' => $ustId,
            'tanggal' => $dayIso(-1),
            'sAwal' => 78,
            'aAwal' => 1,
            'sAkhir' => 78,
            'aAkhir' => 40,
            'nilai' => 92,
            'catatan' => 'Murojaah lancar.',
            '_created' => $nowMs - 86400000,
        ]);
    }
    if (in_array('Mutqin', $s['programs'], true)) {
        putRecord('mutqin', 'mq_demo_' . $idx, [
            'santriId' => $s['id'],
            'ustadzId' => 'ust_demo_3',
            'tanggal' => $dayIso(-1),
            'sAwal' => 67,
            'aAwal' => 1,
            'sAkhir' => 67,
            'aAkhir' => 30,
            'nilai' => 94,
            'catatan' => 'Tasmi 1 juz sangat mutqin.',
            'totalHafalan' => 5,
            '_created' => $nowMs - 86400000,
        ]);
    }

    // 5. Kehadiran 5 hari terakhir (Subuh & Ashar)
    foreach ([0, -1, -2, -3, -4] as $dOff) {
        $tgl = $dayIso($dOff);
        foreach (['Subuh', 'Ashar'] as $sesi) {
            $status = ($idx === 5 && $dOff === -2) ? 'Sakit' : (($idx === 10 && $dOff === -1) ? 'Izin' : 'Hadir');
            putRecord('kehadiran', 'kh_demo_' . $idx . '_' . abs($dOff) . '_' . $sesi, [
                'santriId' => $s['id'],
                'halaqahId' => $s['halaqah'],
                'ustadzId' => $ustId,
                'tanggal' => $tgl,
                'sesi' => $sesi,
                'status' => $status,
                '_created' => $nowMs - (abs($dOff) * 86400000),
            ]);
        }
    }
}

// 6. Absensi Ustadz
foreach (['ust_demo_1', 'ust_demo_2', 'ust_demo_3'] as $uIdx => $uId) {
    $uObj = $ustadzData[$uIdx];
    foreach ([0, -1, -2] as $dOff) {
        putRecord('absensiUstadz', 'au_demo_' . $uIdx . '_' . abs($dOff), [
            'ustadzId' => $uId,
            'ustadz' => $uObj['nama'],
            'halaqahId' => $uObj['halaqah'],
            'halaqah' => $uObj['halaqah'],
            'tanggal' => $dayIso($dOff),
            'sesi' => 'Subuh',
            'status' => 'Hadir',
            'waktu' => $dayIso($dOff) . 'T04:40:00+07:00',
            'catatan' => 'Hadir tepat waktu',
        ]);
    }
}

// 7. Jurnal Ta'lim
putRecord('jurnalTalim', 'jt_demo_1', [
    'tanggal' => $dayIso(-1),
    'ustadzId' => 'ust_demo_1',
    'ustadz' => 'Ust. Ahmad Fauzi, Lc.',
    'halaqah' => 'Halaqah Abu Bakar (Ziyadah)',
    'mapelId' => 'mapel_fiqih',
    'mapel' => 'Fiqih Ibadah',
    'tingkat' => 'SMP',
    'kelas' => '7A',
    'kelasKeys' => ['SMP|7A', 'SMP|8A'],
    'judulKitab' => 'Safinatun Najah',
    'bab' => 'Syarat & Rukun Wudhu',
    'pembahasan' => 'Praktik tata cara wudhu sesuai sunnah dan pembatal wudhu.',
    'halaman' => '14–18',
]);
putRecord('jurnalTalim', 'jt_demo_2', [
    'tanggal' => $dayIso(0),
    'ustadzId' => 'ust_demo_2',
    'ustadz' => 'Ustz. Siti Aminah, S.Pd.I',
    'halaqah' => 'Halaqah Khadijah (Tahsin)',
    'mapelId' => 'mapel_akhlak',
    'mapel' => 'Adab & Akhlak',
    'tingkat' => 'SD',
    'kelas' => '4A',
    'kelasKeys' => ['TPQ|1A', 'SD|3A', 'SD|4A'],
    'judulKitab' => 'Adabul \'Alim wal Muta\'allim',
    'bab' => 'Adab Membawa Al-Qur\'an',
    'pembahasan' => 'Menjaga adab terhadap mushaf dan menghormati guru.',
    'halaman' => '7–10',
]);

// 8. Raport & Catatan & SPP
foreach (array_slice($santriSeeds, 0, 6) as $idx => $s) {
    putRecord('catatan', 'cat_demo_' . $idx, [
        'santriId' => $s['id'],
        'ustadzId' => 'ust_demo_1',
        'tanggal' => $dayIso(-1),
        'isi' => 'Santri menunjukkan semangat murojaah dan kedisiplinan halaqah yang sangat baik.',
    ]);
    putRecord('raport', 'rp_demo_' . $idx, [
        'santriId' => $s['id'],
        'ustadzId' => 'ust_demo_1',
        'tahunAjaran' => '2026/2027',
        'semester' => 'Ganjil',
        'sikap' => 'Sangat Baik',
        'catatan' => 'Pertahankan konsistensi hafalan harian dan adab di halaqah.',
        'rekomendasi' => 'Siap melanjutkan target juz berikutnya.',
        'nilaiKajian' => [
            'mapel_quran' => ['nilai' => 92, 'predikat' => 'A', 'pengampuId' => 'ust_demo_1', 'pengampuNama' => 'Ust. Ahmad Fauzi, Lc.'],
            'mapel_fiqih' => ['nilai' => 88, 'predikat' => 'B+', 'pengampuId' => 'ust_demo_1', 'pengampuNama' => 'Ust. Ahmad Fauzi, Lc.'],
        ],
        '_created' => $nowMs,
    ]);
}

$curBulan = date('Y-m');
$prevBulan = date('Y-m', strtotime('-1 month'));
foreach ($santriSeeds as $idx => $s) {
    putRecord('pembayaranSpp', 'spp_prev_' . $idx, [
        'santriId' => $s['id'],
        'bulan' => $prevBulan,
        'nominal' => 150000,
        'tanggalBayar' => $prevBulan . '-08',
        'metode' => 'Transfer Bank',
        'status' => 'Lunas',
        'catatan' => 'SPP bulan sebelumnya lunas',
        '_created' => $nowMs - (25 * 86400000),
    ]);
    if ($idx % 3 !== 2) {
        putRecord('pembayaranSpp', 'spp_cur_' . $idx, [
            'santriId' => $s['id'],
            'bulan' => $curBulan,
            'nominal' => 150000,
            'tanggalBayar' => $dayIso(-2),
            'metode' => $idx % 2 === 0 ? 'Transfer Bank' : 'Tunai',
            'status' => 'Lunas',
            'catatan' => 'Pembayaran SPP bulan berjalan',
            '_created' => $nowMs - (2 * 86400000),
        ]);
    }
}

// 9. Notifikasi & Log WA contoh
putRecord('notifikasi', 'notif_demo_1', [
    'userId' => 'usr_demo_wali1',
    'tipe' => 'wali',
    'kategori' => 'setoran',
    'santriId' => 'san_demo_1',
    'pesan' => 'Alhamdulillah, Muhammad Zaid telah menyelesaikan setoran Ziyadah An-Naba 1–40 dengan nilai 92.',
    'tanggal' => date('c'),
    'read' => false,
]);
putRecord('logWa', 'wa_demo_1', [
    'to' => '62812111111',
    'status' => 'Terkirim',
    'detail' => 'Laporan Setoran Ziyadah Muhammad Zaid',
    'message' => '*INFORMASI CAPAIAN TAHFIDZ* — Muhammad Zaid menyelesaikan QS. An-Naba 1-40 (Nilai 92).',
    'tanggal' => date('c'),
]);

$appliedMessage = 'Generated ' . $demoSeedPath;
if ($applyFlag) {
    if (!isDemoMode()) {
        fwrite(STDERR, "Refused --apply because DEMO_MODE is not true in api/.env\n");
        exit(1);
    }
    copy($demoSeedPath, __DIR__ . '/tahfidzku.sqlite');
    $appliedMessage .= ' and applied to ' . __DIR__ . '/tahfidzku.sqlite';
}

if ($isCli) {
    echo $appliedMessage . "\n";
} else {
    copy($demoSeedPath, __DIR__ . '/tahfidzku.sqlite');
    send(['ok' => true, 'message' => 'Database demo berhasil dibuat dan diterapkan.']);
}
