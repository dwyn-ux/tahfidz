<?php
/**
 * Tahfidzku — REST API entry point (single file, shared-hosting friendly).
 * All requests: /api/index.php?action=...
 */
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/wa_service.php';
require_once __DIR__ . '/report_service.php';

$action = $_GET['action'] ?? '';

try {
switch ($action) {

    /* ---------------- AUTH ---------------- */
    case 'login':
        $b = body();
        $username = $b['username'] ?? '';
        // Rate limit: 5 FAILED attempts per 5 minutes per (IP + username)
        $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
        $rlKey = 'login_fail_' . $ip . '|' . strtolower($username);
        if (!rateCheck($rlKey, 5, 300)) {
            err('Terlalu banyak percobaan login gagal. Coba lagi dalam 5 menit.', 429);
        }
        ensureSuperuserSeed();
        $u = getUserByUsername($username);
        if (!$u || !password_verify($b['password'] ?? '', $u['password'])) {
            rateLimit($rlKey, 5, 300); // count only failed attempts
            err('Username atau password salah.', 401);
        }
        $srvSettings = getSettings();
        if ($u['role'] !== 'superuser') {
            $subErr = subscriptionBlockedReason($srvSettings);
            if ($subErr !== null) err($subErr, 403);
        }
        if ($u['role'] === 'wali' && !featureEnabled($srvSettings, 'portalWali')) {
            err('Modul Portal Wali belum diaktifkan pada lembaga ini.', 403);
        }
        if ($u['role'] === 'pengawas' && !featureEnabled($srvSettings, 'liveMonitor')) {
            err('Modul Live Monitor & Pengawas belum diaktifkan pada lembaga ini.', 403);
        }
        $pub = publicUser($u);
        send(['token' => makeToken($pub), 'user' => $pub]);
        break;

    case 'me':
        $u = requireAuth();
        send(['user' => ['id' => $u['uid'], 'role' => $u['role'], 'refId' => $u['refId']]]);
        break;

    case 'password':
        $u = requireAuth();
        $b = body();
        $stmt = pdo()->prepare('SELECT * FROM users WHERE id = ?');
        $stmt->execute([$u['uid']]);
        $row = $stmt->fetch();
        if (!password_verify($b['old'] ?? '', $row['password'])) err('Password lama salah.', 400);
        // Validate new password length
        $newPass = $b['new'] ?? '';
        if (strlen($newPass) < 6) err('Password baru minimal 6 karakter.', 400);
        $stmt = pdo()->prepare('UPDATE users SET password = ? WHERE id = ?');
        $stmt->execute([password_hash($newPass, PASSWORD_DEFAULT), $u['uid']]);
        send(['ok' => true]);
        break;

    /* ---------------- VERSION (latest git commit) ---------------- */
    case 'version':
        syncGitUpdateNotifications();
        $commitMsg = '';
        $commitHash = '';
        if (is_dir(dirname(__DIR__) . '/.git') && function_exists('exec')) {
            $commitHash = trim((string)@exec('git log -1 --format="%h"'));
            $commitMsg = trim((string)@exec('git log -1 --format="%s"'));
        }
        if (empty($commitHash)) {
            $verFile = dirname(__DIR__) . '/version.json';
            if (file_exists($verFile)) {
                $verData = json_decode(file_get_contents($verFile), true);
                $commitHash = $verData['hash'] ?? '';
                $commitMsg = $verData['message'] ?? '';
            }
        }
        $targetRoles = determineUpdateTargetRoles($commitMsg);
        send(['hash' => $commitHash, 'message' => formatUpdateMessageIndo($commitMsg), 'targetRoles' => $targetRoles]);
        break;

    /* ---------------- BOOTSTRAP (all data, role-filtered) ---------------- */
    case 'bootstrap':
        $u = requireAuth();
        $srvSettings = getSettings();
        if ($u['role'] !== 'superuser') {
            $subErr = subscriptionBlockedReason($srvSettings);
            if ($subErr !== null) err($subErr, 403);
        }
        if ($u['role'] === 'wali' && !featureEnabled($srvSettings, 'portalWali')) {
            err('Modul Portal Wali belum diaktifkan pada lembaga ini.', 403);
        }
        if ($u['role'] === 'pengawas' && !featureEnabled($srvSettings, 'liveMonitor')) {
            err('Modul Live Monitor & Pengawas belum diaktifkan pada lembaga ini.', 403);
        }
        send(['user' => ['id' => $u['uid'], 'role' => $u['role'], 'refId' => $u['refId']], 'db' => bootstrapData($u)]);
        break;

    case 'report_data':
        $u = requireAuth();
        if (!in_array($u['role'], ['admin', 'ustadz', 'pengawas', 'superuser'], true)) err('Forbidden', 403);
        $srvSettings = getSettings();
        if ($u['role'] !== 'superuser' && !featureEnabled($srvSettings, 'laporanPdf') && !featureEnabled($srvSettings, 'murojaah')) {
            err('Modul Laporan belum diaktifkan.', 403);
        }
        NormalizedStore::ensureUpgrade();
        send(['rows' => laporanDataForUser($u, body())]);
        break;

    /* ---------------- RECORDS CRUD (role-restricted) ---------------- */
    case 'records':
        $u = requireAuth();
        $type = preg_replace('/[^a-zA-Z]/', '', $_GET['type'] ?? '');
        if (!$type) err('type required', 400);

        // Define allowed record types per role
        NormalizedStore::ensureUpgrade();
        $adminTypes = ['santri','wali','ustadz','halaqah','kehadiran','absensiUstadz','jurnalTalim','tahsin','ziyadahBacaan','ziyadahHafalan','mutqin','murojaah','catatan','raport','pembayaranSpp','notifikasi','logAktivitas','logWa'];
        $ustadzWritable = ['kehadiran','absensiUstadz','jurnalTalim','tahsin','ziyadahBacaan','ziyadahHafalan','mutqin','murojaah','catatan','raport','notifikasi','logAktivitas','logWa'];
        if (!in_array($type, $adminTypes, true)) {
            err('Tipe record tidak valid.', 400);
        }
        $isDisabledType = ($u['role'] !== 'superuser' && in_array($type, disabledRecordTypes(getSettings()), true));

        if ($_SERVER['REQUEST_METHOD'] === 'GET') {
            if ($u['role'] === 'wali') {
                err('Forbidden: Wali hanya dapat mengakses data sendiri (via bootstrap).', 403);
            }
            if ($u['role'] === 'ustadz' && !in_array($type, $ustadzWritable, true)) {
                err('Forbidden: Ustadz hanya dapat membaca data pembelajaran.', 403);
            }
            if ($isDisabledType) {
                err('Modul untuk fitur ini belum diaktifkan.', 403);
            }
            send(getRecords($type));
        }

        // Write operations (POST/PUT/DELETE): restrict by role
        if ($u['role'] === 'wali') {
            err('Forbidden: Wali tidak dapat mengubah data.', 403);
        }
        if ($u['role'] === 'pengawas') {
            err('Forbidden: Akun pengawas bersifat pantau (read-only).', 403);
        }
        if ($u['role'] === 'ustadz' && !in_array($type, $ustadzWritable, true)) {
            err('Forbidden: Ustadz hanya dapat mengubah data pembelajaran.', 403);
        }
        if ($isDisabledType) {
            err('Modul untuk fitur ini belum diaktifkan.', 403);
        }

        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $b = body();
            $id = $b['id'] ?? uid($type);
            $b['id'] = $id;
            if ($u['role'] === 'ustadz' && $u['refId'] && ($type === 'absensiUstadz' || $type === 'kehadiran')) {
                $b = enforceUstadzAttendanceWrite($u, $type, $b);
            }
            putRecord($type, $id, $b);
            if ($type === 'kehadiran') syncAttendanceWaliNotifications();
            send(['id' => $id], 201);
        }
        if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
            $id = $_GET['id'] ?? '';
            if (!$id) err('id required', 400);
            $b = body();
            $b['id'] = $id;
            if ($u['role'] === 'ustadz' && $u['refId'] && ($type === 'absensiUstadz' || $type === 'kehadiran')) {
                $existing = getRecord($type, $id);
                if ($existing && ($existing['ustadzId'] ?? '') !== '' && ($existing['ustadzId'] ?? '') !== $u['refId']) {
                    err('Forbidden: Anda tidak dapat mengubah absensi milik ustadz lain.', 403);
                }
                $b = enforceUstadzAttendanceWrite($u, $type, $b);
            }
            putRecord($type, $id, $b);
            if ($type === 'kehadiran') syncAttendanceWaliNotifications();
            send(['id' => $id]);
        }
        if ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
            $id = $_GET['id'] ?? '';
            if (!$id) err('id required', 400);
            if ($u['role'] === 'ustadz' && $u['refId'] && ($type === 'absensiUstadz' || $type === 'kehadiran')) {
                $existing = getRecord($type, $id);
                if ($existing && (($existing['ustadzId'] ?? '') !== $u['refId'])) {
                    err('Forbidden: Ustadz hanya dapat menghapus absensi miliknya sendiri.', 403);
                }
            }
            delRecord($type, $id);
            if ($type === 'kehadiran') syncAttendanceWaliNotifications();
            send(['ok' => true]);
        }
        err('Method not allowed', 405);
        break;

    /* ---------------- SETTINGS (admin / superuser) ---------------- */
    case 'settings':
        $u = requireAdminOrSuperuser();
        if ($_SERVER['REQUEST_METHOD'] === 'GET') {
            send(getSettings());
        }
        if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
            $b = body();
            saveIncomingSettings($b, $u['role']);
            send(['ok' => true]);
        }
        err('Method not allowed', 405);
        break;

    /* ---------------- RESET (admin / superuser reseed) ---------------- */
    case 'reset':
        $u = requireAdminOrSuperuser();
        // Bersihkan data aktif saja. Setelah migrasi, tabel `records` lama
        // tetap merupakan arsip rollback dan tidak pernah dihapus di sini.
        $prevSettings = getSettings();
        $prevFeatures = $prevSettings['features'] ?? defaultFeatures();
        $prevSub = $prevSettings['subscription'] ?? defaultSubscription();
        resetApplicationRecords();
        pdo()->exec('DELETE FROM settings');
        $resetCfg = defaultSettings();
        $resetCfg['features'] = $prevFeatures;
        $resetCfg['subscription'] = $prevSub;
        saveSettings($resetCfg);
        send(['ok' => true]);
        break;

    /* ---------------- SAVE (delta-first, role-restricted) ---------------- */
    case 'save':
        $u = requireAuth();
        $b = body();

        // Define allowed types per role
        $adminTypes = ['santri','wali','ustadz','halaqah','kehadiran','absensiUstadz','jurnalTalim','tahsin','ziyadahBacaan','ziyadahHafalan','mutqin','murojaah','catatan','raport','pembayaranSpp','notifikasi','logAktivitas','logWa'];
        $ustadzTypes = ['kehadiran','absensiUstadz','jurnalTalim','tahsin','ziyadahBacaan','ziyadahHafalan','mutqin','murojaah','catatan','raport','notifikasi','logAktivitas','logWa'];

        // Basis data lama bisa belum punya kolom/tabel terbaru. Penanda upgrade
        // membuat pemanggilan berikutnya tanpa biaya DDL.
        NormalizedStore::ensureUpgrade();

        if ($u['role'] === 'pengawas') {
            err('Forbidden: Akun pengawas bersifat pantau (read-only).', 403);
        }
        if ($u['role'] === 'wali') {
            // Wali is read-only EXCEPT their own wali record (nama/noHp, Profil page).
            $waliRows = $b['changes']['records']['wali']['upsert'] ?? ($b['wali'] ?? null);
            if (is_array($waliRows) && $u['refId']) {
                $w = getRecord('wali', $u['refId']);
                if ($w) {
                    foreach ($waliRows as $rec) {
                        if (($rec['id'] ?? null) === $u['refId']) {
                            foreach (['nama', 'noHp'] as $f) {
                                if (array_key_exists($f, $rec)) $w[$f] = $rec[$f];
                            }
                            putRecord('wali', $u['refId'], $w);
                        }
                    }
                }
            }
            send(['ok' => true]);
            break;
        }

        $isPrivileged = in_array($u['role'], ['admin', 'superuser'], true);
        $allowedTypes = $isPrivileged ? $adminTypes : $ustadzTypes;
        $disabledTypes = ($u['role'] === 'superuser') ? [] : disabledRecordTypes(getSettings());

        /*
         * Modern clients send a delta instead of a whole browser cache.  The
         * old full-payload reconcile below is kept for compatibility, but it
         * is unsafe for concurrent staff sessions: a stale payload can erase
         * a record that was just entered by somebody else.
         */
        if (isset($b['changes']) && is_array($b['changes'])) {
            $changes = $b['changes'];

            $attendanceChanged = false;
            $recordChanges = $changes['records'] ?? [];
            if (is_array($recordChanges)) {
                foreach ($recordChanges as $type => $change) {
                    if (!in_array($type, $allowedTypes, true) || in_array($type, $disabledTypes, true) || !is_array($change)) continue;
                    foreach (($change['upsert'] ?? []) as $rec) {
                        if (!is_array($rec)) continue;
                        $id = $rec['id'] ?? uid($type);
                        $rec['id'] = $id;
                        // Otoritas server: ustadz tidak boleh menuliskan absensi
                        // atas nama akun lain. Paksa ustId dan nama dari token
                        // sehingga dua ustadz yang ngajar 1 halaqah tidak saling
                        // menimpa dan tidak ada yang "terkunci" oleh data orang
                        // (record yang tertukar akan otomatis diperbaiki).
                        if ($u['role'] === 'ustadz' && $u['refId'] && ($type === 'absensiUstadz' || $type === 'kehadiran')) {
                            $rec = enforceUstadzAttendanceWrite($u, $type, $rec);
                        }
                        putRecord($type, $id, $rec);
                        if ($type === 'kehadiran') $attendanceChanged = true;
                    }
                    foreach (($change['remove'] ?? []) as $id) {
                        if (!is_string($id) || $id === '') continue;
                        // ustadz hanya boleh hapus absensi miliknya sendiri.
                        if ($u['role'] === 'ustadz' && $u['refId'] && ($type === 'absensiUstadz' || $type === 'kehadiran')) {
                            $existing = getRecord($type, $id);
                            if ($existing && (($existing['ustadzId'] ?? '') !== $u['refId'])) continue;
                        }
                        delRecord($type, $id);
                        if ($type === 'kehadiran') $attendanceChanged = true;
                    }
                }
            }

            if ($isPrivileged && isset($changes['settings']) && is_array($changes['settings'])) {
                saveIncomingSettings($changes['settings'], $u['role']);
            }
            if ($isPrivileged && isset($changes['users']) && is_array($changes['users'])) {
                foreach (($changes['users']['upsert'] ?? []) as $usr) {
                    if (!is_array($usr) || empty($usr['id'])) continue;
                    upsertUserFromPayload($usr, $u['role']);
                }
                foreach (($changes['users']['remove'] ?? []) as $id) {
                    if (is_string($id) && $id !== '' && $id !== $u['uid']) {
                        $target = getUserById($id);
                        if ($target && ($target['role'] ?? '') === 'superuser' && $u['role'] !== 'superuser') continue;
                        pdo()->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
                    }
                }
            }
            if ($attendanceChanged) syncAttendanceWaliNotifications();
            send(['ok' => true]);
        }

        // Fallback untuk klien versi lama. Payload penuh hanya boleh di-merge;
        // jangan pernah dipakai untuk menyimpulkan bahwa baris di server harus
        // dihapus, karena browser lama bisa membawa cache yang sudah tertinggal.
        // Klien baru mengirim `changes.remove` bila pengguna memang menghapus.
        foreach ($allowedTypes as $t) {
            if (in_array($t, $disabledTypes, true) || !isset($b[$t]) || !is_array($b[$t])) continue;
            foreach ($b[$t] as $rec) {
                $id = $rec['id'] ?? uid($t);
                putRecord($t, $id, $rec);
            }
        }

        // Settings: admin / superuser
        if ($isPrivileged && isset($b['settings']) && is_array($b['settings'])) {
            saveIncomingSettings($b['settings'], $u['role']);
        }

        // Users: admin / superuser
        if ($isPrivileged && isset($b['users']) && is_array($b['users'])) {
            foreach ($b['users'] as $usr) {
                if (!is_array($usr) || empty($usr['id'])) continue;
                upsertUserFromPayload($usr, $u['role']);
            }
            // Legacy full payloads are merge-only. User deletion is handled
            // exclusively by the delta path above.
        }
        // Attendance notifications are generated server-side so ustadz do not
        // need access to guardian account data, and corrections stay deduplicated.
        if (isset($b['kehadiran']) && is_array($b['kehadiran'])) {
            syncAttendanceWaliNotifications();
        }
        send(['ok' => true]);
        break;

    /* ---------------- WHATSAPP BRIDGE (proksi) ----------------
       Browser tidak pernah melihat waBridgeKey: bridge hanya hidup di jaringan
       internal, jadi permintaannya diteruskan server yang holding kredensial.
      Ustadz pun tetap bisa mengirim laporan ke wali tanpa memegang kunci. */
    case 'wa':
        $waUser = requireAuth();
        $waIsAdmin = ($waUser['role'] ?? '') === 'admin';
        $waOp = $_GET['op'] ?? 'status';
        if (!in_array($waOp, ['status', 'qr', 'send', 'log', 'logout'], true)) err('Unknown wa op', 400);
        // Cek koneksi, QR, dan logout hanya untuk admin.
        if ($waOp !== 'send' && !$waIsAdmin) err('Method not allowed', 403);

        $waSettings = getSettings();
        if (!featureEnabled($waSettings, 'whatsapp')) {
            err('Modul WhatsApp Otomatis belum diaktifkan.', 403);
        }

        // Log pengiriman dibaca dari database, bukan dari bridge, karena
        // bridge tidak menyimpan riwayat (hanya antrean). Bridge pun belum
        // tentu dikonfigurasi, jadi op ini tidak boleh bergantung padanya.
        if ($waOp === 'log') {
            $rows = getRecords('logWa');
            usort($rows, fn($a, $b) => strcmp((string)($b['tanggal'] ?? ''), (string)($a['tanggal'] ?? '')));
            send(['ok' => true, 'data' => array_slice($rows, 0, 100)]);
        }

        $waUrl = rtrim((string)($waSettings['waBridgeUrl'] ?? ''), '/');
        $waKey = (string)($waSettings['waBridgeKey'] ?? '');
        if (!$waUrl) err('WA bridge belum diatur (Settings → WhatsApp).', 400);
        if (!$waKey) err('Key WA bridge belum diatur (Settings → WhatsApp).', 400);

        $to = null;
        $message = null;
        if ($waOp === 'send') {
            $waBody = body();
            $to = trim((string)($waBody['to'] ?? ''));
            $message = trim((string)($waBody['message'] ?? ''));
            // Ustadz hanya boleh mengirim lewat jalur laporan otomatis.
            if (!$waIsAdmin && !waAutoEnabled($waSettings)) err('WhatsApp Otomatis sedang nonaktif.', 409);
            if (!$to || !$message) err('to & message required', 400);
        }

        $waPath = '/status';
        if ($waOp === 'qr') $waPath = '/qr';
        elseif ($waOp === 'send') $waPath = '/send';
        elseif ($waOp === 'queue') $waPath = '/queue';
        elseif ($waOp === 'stop') $waPath = '/stop';
        elseif ($waOp === 'logout') $waPath = '/logout';

        $waPayload = null;
        if ($waOp === 'send') {
            $waPayload = json_encode(['to' => $to, 'message' => $message]);
        } elseif ($waOp === 'stop') {
            $waPayload = json_encode(['stop' => true]);
        } elseif ($waOp === 'logout') {
            $waPayload = json_encode(['logout' => true]);
        }
        $r = waBridgeCall($waUrl, $waKey, $waPath, $waPayload);

        if ($waOp === 'qr') {
            if (!$r['ok']) err($r['detail'] ?: ('Bridge menjawab HTTP ' . $r['status']), $r['status'] ?: 502);
            if (isset($r['data']) && is_array($r['data'])) {
                err('QR Code belum siap atau sedang diperbarui. Silakan coba beberapa detik lagi.', 503);
            }
            header('Content-Type: image/png');
            header('Cache-Control: no-store');
            http_response_code(200);
            echo $r['body'];
            exit;
        }
        if ($waOp === 'status' || $waOp === 'queue' || $waOp === 'stop' || $waOp === 'logout') {
            send(['ok' => $r['ok'], 'status' => $r['status'], 'data' => $r['data'], 'detail' => $r['detail']]);
        }
        send(['ok' => $r['ok'], 'status' => $r['status'], 'detail' => $r['detail']]);
        break;

    /* ---------------- WHATSAPP REMINDER (cron) ----------------
       Pemicu terjadwal (rekap harian/mingguan/bulanan) dijalankan di server
       supaya bisa dipanggil cron tanpa browser terbuka, dan penanda "sudah
       terkirim" tersimpan di database sehingga cron dan aplikasi yang dibuka
       manual tidak mengirim pesan yang sama dua kali.
       Contoh (cron harian):
         curl -H "Authorization: Bearer <TOKEN_ADMIN>" \
              "https://domain-anda.com/api/index.php?action=wa_auto_reminder" */
    case 'wa_auto_reminder':
        $waUser = requireAuth();
        if (!featureEnabled(getSettings(), 'whatsapp')) err('Modul WhatsApp Otomatis belum diaktifkan.', 403);
        // Hanya admin/ustadz yang boleh memicu pengiriman massal; wali
        // hanya boleh menerima laporan.
        if (!in_array($waUser['role'] ?? '', ['admin', 'ustadz'], true)) {
            err('Method not allowed', 403);
        }
        NormalizedStore::ensureUpgrade();
        $waReminder = waJalankanReminder();
        send($waReminder);
        break;

    case 'wa_preview_test':
        $waUser = requireAuth();
        if (!featureEnabled(getSettings(), 'whatsapp')) err('Modul WhatsApp Otomatis belum diaktifkan.', 403);
        if (!in_array($waUser['role'] ?? '', ['admin', 'ustadz'], true)) {
            err('Method not allowed', 403);
        }
        NormalizedStore::ensureUpgrade();
        require_once __DIR__ . '/wa_service.php';
        $input = json_decode(file_get_contents('php://input'), true) ?: $_GET;
        $res = waPreviewRekap($input);
        send($res);
        break;

    case 'wa_send_test_recap':
        $waUser = requireAuth();
        if (!featureEnabled(getSettings(), 'whatsapp')) err('Modul WhatsApp Otomatis belum diaktifkan.', 403);
        if (!in_array($waUser['role'] ?? '', ['admin', 'ustadz'], true)) {
            err('Method not allowed', 403);
        }
        NormalizedStore::ensureUpgrade();
        require_once __DIR__ . '/wa_service.php';
        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) err('Invalid payload', 400);
        $res = waKirimTestRekap($input);
        send($res);
        break;

    /* ---------------- UPLOAD KITAB (admin) ---------------- */
    case 'upload_kitab':
        $u = requireAuth();
        if (!featureEnabled(getSettings(), 'talim')) {
            err('Modul Ta\'lim & Kitab belum diaktifkan.', 403);
        }
        if ($u['role'] !== 'admin') {
            err('Forbidden: Hanya admin yang dapat mengunggah kitab.', 403);
        }
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            err('Method not allowed', 405);
        }
        if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
            $code = $_FILES['file']['error'] ?? 'missing';
            err('Gagal mengunggah file (kode error: ' . $code . ')', 400);
        }
        $file = $_FILES['file'];
        if ($file['size'] > 50 * 1024 * 1024) {
            err('Ukuran file maksimal 50 MB.', 400);
        }
        $origName = $file['name'];
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if ($ext !== 'pdf') {
            err('Hanya file PDF yang diperbolehkan.', 400);
        }
        // Verify real MIME type / Magic Bytes to prevent malicious uploads
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mime = finfo_file($finfo, $file['tmp_name']);
            finfo_close($finfo);
            if ($mime !== 'application/pdf') {
                err('Format konten file bukan PDF yang valid.', 400);
            }
        }
        $uploadDir = dirname(__DIR__) . '/uploads/kitab';
        if (!is_dir($uploadDir)) {
            mkdir($uploadDir, 0755, true);
        }
        $safeBase = preg_replace('/[^a-zA-Z0-9_\-]/', '_', pathinfo($origName, PATHINFO_FILENAME));
        $uniqueName = 'kitab_' . time() . '_' . substr(md5(uniqid()), 0, 6) . '_' . substr($safeBase, 0, 30) . '.pdf';
        $targetPath = $uploadDir . '/' . $uniqueName;
        if (!move_uploaded_file($file['tmp_name'], $targetPath)) {
            err('Gagal memindahkan file yang diunggah ke server.', 500);
        }
        send([
            'ok' => true,
            'url' => 'uploads/kitab/' . $uniqueName,
            'fileName' => $origName,
            'fileSize' => $file['size']
        ]);
        break;

    case 'translate':
        requireAuth();
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('Method not allowed', 405);
        $b = body();
        $text = trim((string)($b['text'] ?? ''));
        if ($text === '') err('Teks terjemahan wajib diisi.', 400);
        if (mb_strlen($text, 'UTF-8') > 1500) err('Teks terlalu panjang (maksimal 1500 karakter).', 400);
        $allowedLang = ['id', 'ar', 'en'];
        $from = in_array($b['from'] ?? '', $allowedLang, true) ? $b['from'] : 'id';
        $to = in_array($b['to'] ?? '', $allowedLang, true) ? $b['to'] : 'ar';
        if ($from === $to) {
            send(['ok' => true, 'translatedText' => $text, 'sourceLang' => $from, 'targetLang' => $to, 'engine' => 'identity']);
            break;
        }
        $q = urlencode($text);
        $translated = '';
        $engine = '';
        $rawGtx = translateFetchUrl("https://translate.googleapis.com/translate_a/single?client=gtx&sl=$from&tl=$to&dt=t&q=$q");
        if ($rawGtx) {
            $json = json_decode($rawGtx, true);
            if (is_array($json) && !empty($json[0]) && is_array($json[0])) {
                foreach ($json[0] as $seg) {
                    if (is_array($seg) && isset($seg[0])) $translated .= (string)$seg[0];
                }
                if ($translated !== '') $engine = 'google';
            }
        }
        if ($translated === '') {
            $rawMm = translateFetchUrl("https://api.mymemory.translated.net/get?q=$q&langpair=" . urlencode("$from|$to"));
            if ($rawMm) {
                $mm = json_decode($rawMm, true);
                $cand = trim((string)($mm['responseData']['translatedText'] ?? ''));
                if ($cand !== '' && stripos($cand, 'MYMEMORY WARNING') === false) {
                    $translated = $cand;
                    $engine = 'mymemory';
                }
            }
        }
        if ($translated === '') {
            err('Layanan terjemah online sedang tidak terjangkau.', 502);
        }
        send(['ok' => true, 'translatedText' => $translated, 'sourceLang' => $from, 'targetLang' => $to, 'engine' => $engine]);
        break;

    /* ---------------- PSB MONITORING (PUBLIC READ-ONLY & ADMIN IMPORT) ---------------- */
    case 'psb_public':
        NormalizedStore::ensureUpgrade();
        $rawSettings = getSettings();
        $sourceUrl = normalizePsbSourceUrl($envVars['PSB_SOURCE_URL'] ?? ($rawSettings['psbSourceUrl'] ?? ''));
        $rawRows = [];
        $mode = 'local';
        $sourceWarning = '';
        if ($sourceUrl !== '') {
            if (!psbExternalUrlAllowed($sourceUrl)) {
                $sourceWarning = 'URL sumber PSB tidak valid atau mengarah ke jaringan lokal.';
            } else {
                $fetched = translateFetchUrl($sourceUrl);
                if ($fetched !== null && trim($fetched) !== '') {
                    $rawRows = psbParseExternalPayload($fetched);
                    $mode = 'remote';
                } else {
                    $sourceWarning = 'Sumber data PSB eksternal belum terjangkau, menampilkan data tersimpan.';
                }
            }
        }
        if ($mode !== 'remote') {
            $rawRows = getRecords('psbPendaftar');
        }
        $items = [];
        foreach ($rawRows as $idx => $row) {
            if (!is_array($row)) continue;
            $clean = psbNormalizeRow($row, $idx);
            if ($clean['nama'] === '' && $clean['kode'] === '') continue;
            $items[] = $clean;
        }
        usort($items, static function (array $a, array $b): int {
            $cmpDate = strcmp((string)$b['tanggalDaftar'], (string)$a['tanggalDaftar']);
            if ($cmpDate !== 0) return $cmpDate;
            $cmpTime = ((int)($b['_created'] ?? 0)) <=> ((int)($a['_created'] ?? 0));
            if ($cmpTime !== 0) return $cmpTime;
            return strcasecmp((string)$a['nama'], (string)$b['nama']);
        });
        $publicItems = array_map(static function (array $it): array {
            unset($it['_created']);
            return $it;
        }, $items);

        $putra = 0; $putri = 0;
        $statusCounts = [];
        $jenjangCounts = [];
        foreach ($publicItems as $it) {
            if ($it['jk'] === 'L') $putra++;
            elseif ($it['jk'] === 'P') $putri++;
            $st = $it['status'] !== '' ? $it['status'] : 'Terdaftar';
            $statusCounts[$st] = ($statusCounts[$st] ?? 0) + 1;
            $jj = $it['jenjang'] !== '' ? $it['jenjang'] : 'Lainnya';
            $jenjangCounts[$jj] = ($jenjangCounts[$jj] ?? 0) + 1;
        }
        arsort($statusCounts);
        arsort($jenjangCounts);

        send([
            'ok' => true,
            'lembaga' => [
                'nama' => (string)($rawSettings['namaLembaga'] ?? 'Lembaga Tahfidz'),
                'logo' => (string)($rawSettings['logo'] ?? ''),
                'judul' => trim((string)($rawSettings['psbJudul'] ?? '')) ?: 'Monitoring Pendaftaran Santri Baru (PSB)',
                'tahunAjaran' => (string)($rawSettings['tahunAjaran'] ?? ''),
                'mode' => $mode,
            ],
            'summary' => [
                'total' => count($publicItems),
                'putra' => $putra,
                'putri' => $putri,
                'byStatus' => array_map(fn($k, $v) => ['label' => $k, 'count' => $v], array_keys($statusCounts), $statusCounts),
                'byJenjang' => array_map(fn($k, $v) => ['label' => $k, 'count' => $v], array_keys($jenjangCounts), $jenjangCounts),
            ],
            'items' => $publicItems,
            'warning' => $sourceWarning,
            'updatedAt' => gmdate('c'),
        ]);
        break;

    case 'psb_import':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('Method not allowed', 405);
        $psbKey = trim((string)($_SERVER['HTTP_X_PSB_KEY'] ?? ''));
        $expectedPsbKey = trim((string)($envVars['PSB_SYNC_KEY'] ?? getenv('PSB_SYNC_KEY')));
        $keyAuthorized = ($psbKey !== '' && strlen($expectedPsbKey) >= 16 && hash_equals($expectedPsbKey, $psbKey));
        if (!$keyAuthorized) {
            $u = requireAuth();
            if (!in_array($u['role'], ['admin', 'superuser'], true)) err('Forbidden', 403);
        }
        NormalizedStore::ensureUpgrade();
        $b = body();
        $incomingRows = is_array($b['rows'] ?? null) ? $b['rows'] : [];
        $mode = (($b['mode'] ?? 'replace') === 'upsert') ? 'upsert' : 'replace';
        if ($mode === 'replace') {
            foreach (getRecords('psbPendaftar') as $old) {
                if (!empty($old['id'])) delRecord('psbPendaftar', (string)$old['id']);
            }
        }
        $saved = 0;
        $baseMs = (int)(microtime(true) * 1000);
        foreach ($incomingRows as $idx => $raw) {
            if (!is_array($raw)) continue;
            $clean = psbNormalizeRow($raw, $idx, $baseMs - $idx);
            if ($clean['nama'] === '') continue;
            $id = $clean['id'];
            putRecord('psbPendaftar', $id, $clean);
            $saved++;
        }
        send(['ok' => true, 'count' => $saved]);
        break;

    /* ---------------- PORTAL WALI GABUNGAN (Server-to-Server) ---------------- */
    case 'portal_santri_list':
        if (!portalKeyValid($envVars ?? [])) err('Unauthorized portal key', 401);
        NormalizedStore::ensureUpgrade();
        $waliMap = [];
        foreach (getRecords('wali') as $w) {
            if (!empty($w['id'])) $waliMap[(string)$w['id']] = $w;
        }
        $outSantri = [];
        foreach (getRecords('santri') as $s) {
            $wRec = !empty($s['waliId']) ? ($waliMap[(string)$s['waliId']] ?? null) : null;
            $outSantri[] = [
                'id' => (string)($s['id'] ?? ''),
                'nis' => trim((string)($s['nis'] ?? '')),
                'nama' => (string)($s['nama'] ?? ''),
                'jk' => (string)($s['jk'] ?? ''),
                'tingkat' => (string)($s['tingkat'] ?? ''),
                'kelas' => (string)($s['kelas'] ?? ''),
                'halaqah' => (string)($s['halaqah'] ?? ''),
                'status' => (string)($s['status'] ?? 'Aktif'),
                'waliId' => (string)($s['waliId'] ?? ''),
                'namaWali' => (string)($s['namaWali'] ?? ($wRec['nama'] ?? '')),
                'noHpWali' => (string)($s['noHpWali'] ?? ($wRec['noHp'] ?? '')),
            ];
        }
        usort($outSantri, fn($a, $b) => strcmp($a['nama'], $b['nama']));
        send(['santri' => $outSantri]);
        break;

    case 'portal_wali_data':
        if (!portalKeyValid($envVars ?? [])) err('Unauthorized portal key', 401);
        NormalizedStore::ensureUpgrade();
        $reqSid = trim((string)($_GET['santri_id'] ?? ''));
        $reqNis = trim((string)($_GET['nis'] ?? ''));
        if ($reqSid === '' && $reqNis === '') {
            err('Parameter santri_id atau nis wajib diisi.', 400);
        }
        $targetSantri = null;
        if ($reqSid !== '') {
            $targetSantri = getRecord('santri', $reqSid);
        }
        if (!$targetSantri && $reqNis !== '') {
            foreach (getRecords('santri') as $cand) {
                if (trim((string)($cand['nis'] ?? '')) === $reqNis) {
                    $targetSantri = $cand;
                    break;
                }
            }
        }
        if (!$targetSantri) {
            err('Santri tidak ditemukan.', 404);
        }
        send(portalWaliPayloadForSantri($targetSantri));
        break;

    default:
        err('Unknown action', 404);
}
} catch (Throwable $e) {
    // Log the real error (web-inaccessible api/error.log) but never leak it to clients.
    error_log('[tahfidzku] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    err('Terjadi kesalahan server. Cek api/error.log.', 500);
}

function translateFetchUrl(string $url): ?string {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_USERAGENT => 'Mozilla/5.0',
        ];
        if (defined('CURLSSLOPT_NATIVE_CA')) $opts[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
        curl_setopt_array($ch, $opts);
        $out = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return ($out !== false && $code >= 200 && $code < 300) ? (string)$out : null;
    }
    $ctx = stream_context_create(['http' => ['timeout' => 6, 'header' => "User-Agent: Mozilla/5.0\r\n"]]);
    $out = @file_get_contents($url, false, $ctx);
    return $out !== false ? (string)$out : null;
}

function psbExternalUrlAllowed(string $url): bool {
    $parts = parse_url($url);
    $scheme = strtolower((string)($parts['scheme'] ?? ''));
    $host = strtolower((string)($parts['host'] ?? ''));
    if (!in_array($scheme, ['http', 'https'], true) || $host === '') return false;
    if ($host === 'localhost' || substr($host, -6) === '.local') return false;
    $ip = filter_var($host, FILTER_VALIDATE_IP) ? $host : gethostbyname($host);
    if (filter_var($ip, FILTER_VALIDATE_IP)) {
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
    }
    return true;
}

function psbParseExternalPayload(string $raw): array {
    $trimmed = ltrim($raw, "\xEF\xBB\xBF \t\r\n");
    if ($trimmed === '') return [];
    if ($trimmed[0] === '[' || $trimmed[0] === '{') {
        $decoded = json_decode($trimmed, true);
        if (is_array($decoded)) {
            if (array_is_list($decoded)) return $decoded;
            foreach (['items', 'data', 'pendaftar', 'rows', 'results'] as $key) {
                if (isset($decoded[$key]) && is_array($decoded[$key])) return $decoded[$key];
            }
        }
    }
    // Parse CSV / TSV cleanly
    $lines = preg_split("/\r\n|\n|\r/", $trimmed);
    if (!$lines || count($lines) < 2) return [];
    $delim = (substr_count($lines[0], ';') > substr_count($lines[0], ',')) ? ';' : ((substr_count($lines[0], "\t") > substr_count($lines[0], ',')) ? "\t" : ',');
    $headers = str_getcsv(array_shift($lines), $delim);
    if (!$headers) return [];
    $headers = array_map(fn($h) => trim((string)$h), $headers);
    $rows = [];
    foreach ($lines as $line) {
        if (trim($line) === '') continue;
        $cols = str_getcsv($line, $delim);
        $assoc = [];
        foreach ($headers as $i => $h) {
            if ($h === '') continue;
            $assoc[$h] = trim((string)($cols[$i] ?? ''));
        }
        if ($assoc) $rows[] = $assoc;
    }
    return $rows;
}

function psbNormalizeRow(array $raw, int $idx = 0, ?int $defaultCreated = null): array {
    $lower = [];
    foreach ($raw as $k => $v) {
        if (is_scalar($v) || $v === null) {
            $normKey = strtolower(preg_replace('/[^a-z0-9]/i', '', (string)$k));
            if ($normKey !== '') $lower[$normKey] = trim((string)$v);
        }
    }
    $pick = static function (array $keys) use ($lower): string {
        foreach ($keys as $k) {
            if (isset($lower[$k]) && $lower[$k] !== '') return $lower[$k];
        }
        return '';
    };
    $nama = $pick(['nama', 'namalengkap', 'namasantri', 'namacalon', 'calonsantri', 'pendaftar', 'name', 'fullname']);
    $kode = $pick(['kode', 'nopendaftaran', 'nodaftar', 'noreg', 'noregistrasi', 'nomor', 'code']);
    $rawJk = strtoupper($pick(['jk', 'jeniskelamin', 'kelamin', 'gender', 'lp']));
    $jk = '';
    if ($rawJk !== '') {
        if (in_array($rawJk, ['L', 'LAKI', 'LAKILAKI', 'PUTRA', 'M', 'MALE', 'LK'], true) || str_starts_with($rawJk, 'LAKI') || str_contains($rawJk, 'PUTRA')) $jk = 'L';
        elseif (in_array($rawJk, ['P', 'PEREMPUAN', 'PUTRI', 'WANITA', 'F', 'FEMALE', 'PR'], true) || str_starts_with($rawJk, 'PEREMPUAN') || str_contains($rawJk, 'PUTRI')) $jk = 'P';
    }
    $jenjang = $pick(['jenjang', 'tingkat', 'level', 'pendidikan', 'unit']);
    $program = $pick(['program', 'pilihanprogram', 'jurusan', 'jalur', 'kelas']);
    $asal = $pick(['asalsekolah', 'sekolahasal', 'sekolah', 'asal']);
    $alamat = $pick(['kota', 'kabupaten', 'asaldaerah', 'daerah', 'domisili', 'alamat']);
    $rawDate = $pick(['tanggaldaftar', 'tgldaftar', 'tanggal', 'timestamp', 'createdat', 'waktu']);
    $tgl = '';
    if ($rawDate !== '') {
        if (preg_match('/^(\d{4}-\d{2}-\d{2})/', $rawDate, $m)) {
            $tgl = $m[1];
        } elseif (preg_match('/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/', $rawDate, $m)) {
            $tgl = sprintf('%04d-%02d-%02d', (int)$m[3], (int)$m[2], (int)$m[1]);
        } else {
            $ts = strtotime($rawDate);
            if ($ts) $tgl = date('Y-m-d', $ts);
        }
    }
    $status = $pick(['status', 'statusseleksi', 'statuspendaftaran', 'keterangan']);
    if ($status === '') $status = 'Terdaftar';
    $ta = $pick(['tahunajaran', 'periode', 'gelombang', 'tahun']);
    $id = trim((string)($raw['id'] ?? ''));
    if ($id === '') $id = 'psb_' . substr(md5($kode . '|' . $nama . '|' . $idx), 0, 14);
    $created = isset($raw['_created']) && is_numeric($raw['_created']) ? (int)$raw['_created'] : ($defaultCreated ?? 0);

    return [
        'id' => $id,
        'kode' => $kode,
        'nama' => $nama,
        'jk' => $jk,
        'jenjang' => $jenjang,
        'program' => $program,
        'asalSekolah' => $asal,
        'alamat' => $alamat,
        'tanggalDaftar' => $tgl,
        'status' => $status,
        'tahunAjaran' => $ta,
        '_created' => $created,
    ];
}

function portalKeyValid(array $envVars): bool {
    $provided = trim((string)($_SERVER['HTTP_X_PORTAL_KEY'] ?? ''));
    if ($provided === '') return false;
    $candidates = [];
    $envVal = trim((string)($envVars['PORTAL_WALI_KEY'] ?? ''));
    if ($envVal !== '') $candidates[] = $envVal;
    $osEnv = trim((string)getenv('PORTAL_WALI_KEY'));
    if ($osEnv !== '') $candidates[] = $osEnv;
    $keyFile = __DIR__ . '/.portal_key';
    if (is_file($keyFile) && is_readable($keyFile)) {
        $fileVal = trim((string)@file_get_contents($keyFile));
        if ($fileVal !== '') $candidates[] = $fileVal;
    }
    foreach ($candidates as $expected) {
        if (strlen($expected) >= 16 && hash_equals($expected, $provided)) {
            return true;
        }
    }
    return false;
}

function portalWaliPayloadForSantri(array $targetSantri): array {
    $sid = (string)($targetSantri['id'] ?? '');
    $santriIds = [$sid];
    $rawSettings = getSettings();
    $settings = publicSettings($rawSettings, 'wali');

    if (NormalizedStore::isActive()) {
        $kehadiran = NormalizedStore::getRecordsForSantri('kehadiran', $santriIds);
        $tahsin = NormalizedStore::getRecordsForSantri('tahsin', $santriIds);
        $ziyadahBacaan = NormalizedStore::getRecordsForSantri('ziyadahBacaan', $santriIds);
        $ziyadahHafalan = NormalizedStore::getRecordsForSantri('ziyadahHafalan', $santriIds);
        $mutqin = NormalizedStore::getRecordsForSantri('mutqin', $santriIds);
        $murojaah = NormalizedStore::getRecordsForSantri('murojaah', $santriIds);
        $catatan = NormalizedStore::getRecordsForSantri('catatan', $santriIds);
        $raport = featureEnabled($settings, 'raport') ? NormalizedStore::getRecordsForSantri('raport', $santriIds) : [];
    } else {
        $kehadiran = array_values(array_filter(getRecords('kehadiran'), fn($k) => ($k['santriId'] ?? '') === $sid));
        $tahsin = array_values(array_filter(getRecords('tahsin'), fn($t) => ($t['santriId'] ?? '') === $sid));
        $ziyadahBacaan = array_values(array_filter(getRecords('ziyadahBacaan'), fn($z) => ($z['santriId'] ?? '') === $sid));
        $ziyadahHafalan = array_values(array_filter(getRecords('ziyadahHafalan'), fn($z) => ($z['santriId'] ?? '') === $sid));
        $mutqin = array_values(array_filter(getRecords('mutqin'), fn($m) => ($m['santriId'] ?? '') === $sid));
        $murojaah = array_values(array_filter(getRecords('murojaah'), fn($m) => ($m['santriId'] ?? '') === $sid));
        $catatan = array_values(array_filter(getRecords('catatan'), fn($c) => ($c['santriId'] ?? '') === $sid));
        $raport = featureEnabled($settings, 'raport') ? array_values(array_filter(getRecords('raport'), fn($r) => ($r['santriId'] ?? '') === $sid)) : [];
    }

    $references = [];
    if (!empty($targetSantri['halaqah'])) $references[] = $targetSantri['halaqah'];
    if (!empty($targetSantri['halaqahProgram']) && is_array($targetSantri['halaqahProgram'])) {
        foreach ($targetSantri['halaqahProgram'] as $ref) {
            if ($ref) $references[] = $ref;
        }
    }
    $references = array_values(array_unique($references));
    $halaqahForSantri = array_values(array_filter(getRecords('halaqah'), fn($h) =>
        in_array($h['id'] ?? '', $references, true) || in_array($h['nama'] ?? '', $references, true)
    ));
    $ustadzIds = [];
    $ustadzNames = [];
    foreach ($halaqahForSantri as $h) {
        if (is_array($h['ustadzIds'] ?? null)) $ustadzIds = array_merge($ustadzIds, $h['ustadzIds']);
        if (is_array($h['ustadzNames'] ?? null)) $ustadzNames = array_merge($ustadzNames, $h['ustadzNames']);
        if (!empty($h['ustadz'])) $ustadzNames[] = $h['ustadz'];
    }
    $ustadzIds = array_values(array_unique($ustadzIds));
    $ustadzNames = array_values(array_unique($ustadzNames));
    $halaqahNames = array_map(fn($h) => $h['nama'] ?? '', $halaqahForSantri);
    $ustadzRecords = array_values(array_filter(getRecords('ustadz'), fn($u) =>
        in_array($u['id'] ?? '', $ustadzIds, true)
        || in_array($u['nama'] ?? '', $ustadzNames, true)
        || in_array($u['halaqah'] ?? '', $halaqahNames, true)
    ));

    $jurnalTalim = [];
    if (featureEnabled($settings, 'talim')) {
        $tk = trim((string)($targetSantri['tingkat'] ?? ''));
        $kl = trim((string)($targetSantri['kelas'] ?? ''));
        $matchKey = ($tk !== '' && $kl !== '') ? ($tk . '|' . $kl) : ($kl !== '' ? '|' . $kl : '');
        if ($matchKey !== '') {
            $jurnalTalim = array_values(array_filter(getRecords('jurnalTalim'), function ($j) use ($matchKey) {
                $keys = is_array($j['kelasKeys'] ?? null) ? $j['kelasKeys'] : [];
                if (!$keys && (!empty($j['tingkat']) || !empty($j['kelas']))) {
                    $keys[] = trim((string)($j['tingkat'] ?? '')) . '|' . trim((string)($j['kelas'] ?? ''));
                }
                return in_array($matchKey, array_map('strval', $keys), true);
            }));
        }
    }

    return [
        'settings' => $settings,
        'santri' => $targetSantri,
        'halaqah' => $halaqahForSantri,
        'ustadz' => $ustadzRecords,
        'kehadiran' => $kehadiran,
        'tahsin' => $tahsin,
        'ziyadahBacaan' => $ziyadahBacaan,
        'ziyadahHafalan' => $ziyadahHafalan,
        'mutqin' => $mutqin,
        'murojaah' => $murojaah,
        'catatan' => $catatan,
        'raport' => $raport,
        'jurnalTalim' => $jurnalTalim,
        'tahunAjaran' => $rawSettings['tahunAjaranList'] ?? [],
        'semester' => $rawSettings['semesterList'] ?? [],
    ];
}

function enforceUstadzAttendanceWrite(array $u, string $type, array $rec): array {
    $rec['ustadzId'] = $u['refId'];
    $ust = getRecord('ustadz', $u['refId']);
    if (is_array($ust) && isset($ust['nama'])) {
        $rec['ustadz'] = $ust['nama'];
    }
    if ($type === 'absensiUstadz' && ($rec['status'] ?? '') !== 'Libur') {
        $tgl = substr(trim((string)($rec['tanggal'] ?? '')), 0, 10);
        $sesi = (string)($rec['sesi'] ?? 'Subuh');
        foreach (getRecords('absensiUstadz') as $exAu) {
            if (($exAu['ustadzId'] ?? '') === $u['refId']
                && ($exAu['tanggal'] ?? '') === $tgl
                && ($exAu['sesi'] ?? 'Subuh') === $sesi
                && ($exAu['status'] ?? '') !== 'Libur') {
                err('Absensi ustadz untuk sesi ini sudah tercatat dan tidak dapat diubah ulang.', 409);
            }
        }
    }
    return $rec;
}

function getUserById($id) {
    $stmt = pdo()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([$id]);
    return $stmt->fetch();
}
/** Hanya superuser yang berhak mengubah features & masa aktif layanan. */
function saveIncomingSettings(array $incoming, string $actorRole) {
    $current = getSettings();
    if ($actorRole !== 'superuser') {
        $incoming['features'] = $current['features'] ?? defaultFeatures();
        $incoming['subscription'] = $current['subscription'] ?? defaultSubscription();
    } else {
        $incoming['features'] = normalizeFeatureFlags($incoming['features'] ?? ($current['features'] ?? []));
        $incoming['subscription'] = normalizeSubscription($incoming['subscription'] ?? ($current['subscription'] ?? []));
    }
    saveSettings(array_merge($current, $incoming));
}
function upsertUserFromPayload(array $usr, string $actorRole) {
    $targetRole = (string)($usr['role'] ?? 'wali');
    $existing = getUserById($usr['id']);
    if ($actorRole !== 'superuser') {
        if ($targetRole === 'superuser') return;
        if ($existing && ($existing['role'] ?? '') === 'superuser') return;
    }
    if ($existing) {
        $passSql = '';
        $params = [];
        if (!empty($usr['password']) && !preg_match('/^\$2[aby]\$/', $usr['password'])) {
            $passSql = ', password=?';
            $params[] = password_hash($usr['password'], PASSWORD_DEFAULT);
        }
        $stmt = pdo()->prepare('UPDATE users SET username=?, role=?, refId=?' . $passSql . ' WHERE id=?');
        $stmt->execute(array_merge([$usr['username'] ?? '', $targetRole, $usr['refId'] ?? null], $params, [$usr['id']]));
    } else {
        $pass = !empty($usr['password']) ? password_hash($usr['password'], PASSWORD_DEFAULT) : password_hash('12345678', PASSWORD_DEFAULT);
        $stmt = pdo()->prepare(insertIgnoreSQL('users', ['id', 'username', 'password', 'role', 'refId']));
        $stmt->execute([$usr['id'], $usr['username'] ?? '', $pass, $targetRole, $usr['refId'] ?? null]);
    }
}
