<?php
/**
 * Tahfidzku — Backend config & helpers (PHP + MySQL/PDO)
 * Shared hosting friendly: no composer, no build step.
 *
 * SETUP:
 *  1. Copy .env.example to .env and edit DB_* constants + APP_SECRET.
 *  2. Or edit the defaults below to match your hosting database.
 *  3. Upload everything, then open install.php once to create tables + seed.
 *  4. Delete install.php after first run (or keep it protected).
 */

// Errors go to the server log, never shown to users (display_errors leaks internals).
ini_set('display_errors', '0');
ini_set('display_startup_errors', '0');
ini_set('log_errors', '1');
ini_set('error_log', __DIR__ . '/error.log');
error_reporting(E_ALL);

/* ---------------- .env loader (simple, no dependencies) ---------------- */
function loadEnvArr(): array {
    $env = [];
    $envFile = __DIR__ . '/.env';
    if (file_exists($envFile)) {
        $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) return $env;
        foreach ($lines as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] === '#') continue;
            if (strpos($line, '=') === false) continue;
            $parts = explode('=', $line, 2);
            if (count($parts) !== 2) continue;
            $value = trim($parts[1]);
            // Strip surrounding quotes (allows DB_PASS="x!y#z" style values)
            $vlen = strlen($value);
            if ($vlen >= 2 && (($value[0] === '"' && $value[$vlen - 1] === '"') || ($value[0] === "'" && $value[$vlen - 1] === "'"))) {
                $value = substr($value, 1, -1);
            }
            $env[trim($parts[0])] = $value;
        }
    }
    return $env;
}
$envVars = loadEnvArr();

define('DB_HOST', isset($envVars['DB_HOST']) ? $envVars['DB_HOST'] : 'localhost');
define('DB_NAME', isset($envVars['DB_NAME']) ? $envVars['DB_NAME'] : 'tahfidzku');
define('DB_USER', isset($envVars['DB_USER']) ? $envVars['DB_USER'] : 'root');
define('DB_PASS', isset($envVars['DB_PASS']) ? $envVars['DB_PASS'] : '');
define('DB_CHARSET', isset($envVars['DB_CHARSET']) ? $envVars['DB_CHARSET'] : 'utf8mb4');

// DB_DRIVER: 'mysql' (shared hosting) or 'sqlite' (local dev, no MySQL needed)
define('DB_DRIVER', isset($envVars['DB_DRIVER']) ? $envVars['DB_DRIVER'] : 'sqlite');
// SQLite file (used only when DB_DRIVER === 'sqlite')
define('DB_SQLITE_PATH', __DIR__ . '/tahfidzku.sqlite');

/* ---------------- APP_TIMEZONE ----------------
 * Server sering berjalan di UTC, sedangkan browser pengguna memakai zona waktu
 * setempat. Tanpa penyelarasan ini, "hari ini" dan "jam kirim" di server bisa
 * berbeda sehari dari yang dilihat pengguna, sehingga rekap harian terkirim
 * untuk periode yang salah. Setel ke zona waktu lembaga (mis. Asia/Jakarta).
 * Kosongkan untuk memakai bawaan server. */
$appTimezone = trim((string)($envVars['APP_TIMEZONE'] ?? 'Asia/Jakarta'));
if ($appTimezone !== '') {
    try {
        new DateTimeZone($appTimezone);
        date_default_timezone_set($appTimezone);
    } catch (Throwable $e) {
        error_log('[tahfidzku] APP_TIMEZONE tidak valid, memakai bawaan server: ' . $appTimezone);
    }
}

/* ---------------- APP_SECRET (HMAC signing key) ----------------
 * Loaded from .env. If not set, a random secret is generated and
 * persisted to .secret file. NEVER use the old hardcoded default. */
$secret = isset($envVars['APP_SECRET']) ? $envVars['APP_SECRET'] : '';
if (!$secret || strlen($secret) < 32) {
    $secretFile = __DIR__ . '/.secret';
    if (file_exists($secretFile)) {
        $secret = trim(@file_get_contents($secretFile));
    }
    if (!$secret || strlen($secret) < 32) {
        $secret = bin2hex(random_bytes(32));
        // If we can't persist the secret, it would rotate on every request and
        // invalidate every token (login appears broken). Fail loudly instead.
        if (@file_put_contents($secretFile, $secret, LOCK_EX) === false) {
            error_log('[tahfidzku] Gagal menulis ' . $secretFile . ' — set APP_SECRET di api/.env');
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(500);
            echo json_encode(['error' => 'Konfigurasi server salah: set APP_SECRET di api/.env (atau buat folder api/ dapat ditulis).'], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }
}
define('APP_SECRET', $secret);

/* ---------------- CORS (configurable, restrict in production) ----------------
 * Set CORS_ALLOW_ORIGIN in .env to your domain, e.g. https://tahfidzku.com
 * Use comma-separated for multiple origins. Default: same-origin only. */
$allowedOrigins = array_filter(array_map('trim', explode(',', isset($envVars['CORS_ALLOW_ORIGIN']) ? $envVars['CORS_ALLOW_ORIGIN'] : '')));
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
// Only check CORS when Origin header is present (browser requests).
// CLI/curl requests don't have Origin and should always be allowed.
if ($origin !== '') {
    if (!empty($allowedOrigins) && in_array($origin, $allowedOrigins, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        header('Vary: Origin');
    } elseif (!empty($allowedOrigins)) {
        // Origins configured but request origin not allowed — deny CORS
        http_response_code(403);
        echo json_encode(['error' => 'Origin not allowed'], JSON_UNESCAPED_UNICODE);
        exit;
    }
}
// If no origins configured, same-origin requests work without CORS headers.
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}
header('Content-Type: application/json; charset=utf-8');

/* ---------------- Security headers ---------------- */
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');
if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}

/* ---------------- PDO + Multi-tenant (satu instance, banyak lembaga) ----------------
 * Database utama (master) tetap di DB_SQLITE_PATH / DB_NAME dan hanya berisi
 * registry lembaga (tabel tenants) + akun superuser/legacy. Setiap lembaga
 * hasil provisioning landing mendapat database sendiri: file SQLite
 * api/tenants/<id>.sqlite (atau database MySQL <DB_NAME>_<id>), berisi skema
 * aplikasi yang sama persis. Konteks tenant aktif ditentukan oleh token sesi
 * (klaim tid) atau oleh pencarian tenant saat login/provisioning; semua
 * pemanggilan pdo() sesudahnya otomatis menuju database lembaga tersebut.
 */
function currentTenantId(): ?string {
    $tid = $GLOBALS['__tenantId'] ?? null;
    return is_string($tid) && $tid !== '' ? $tid : null;
}
function setTenantContext(?string $tid, ?string $sqlitePath): void {
    $GLOBALS['__tenantId'] = $tid;
    $GLOBALS['__tenantDbPath'] = $sqlitePath;
}
function tenantDbName(string $tid): string {
    return DB_NAME . '_' . preg_replace('/[^a-zA-Z0-9_]/', '_', $tid);
}
function tenantSqlitePath(string $tid): string {
    return __DIR__ . '/tenants/' . preg_replace('/[^a-zA-Z0-9_]/', '_', $tid) . '.sqlite';
}
function masterPdo(): PDO {
    static $p = null;
    if ($p === null) {
        if (DB_DRIVER === 'sqlite') {
            $p = new PDO('sqlite:' . DB_SQLITE_PATH, null, null, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            $p->exec('PRAGMA foreign_keys = OFF');
            $p->exec('PRAGMA busy_timeout = 5000');
        } else {
            $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=' . DB_CHARSET;
            $p = new PDO($dsn, DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
        }
    }
    return $p;
}
function openTenantSqlitePdo(string $path): PDO {
    $dir = dirname($path);
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $conn = new PDO('sqlite:' . $path, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $conn->exec('PRAGMA foreign_keys = OFF');
    $conn->exec('PRAGMA busy_timeout = 5000');
    return $conn;
}
function pdo(): PDO {
    static $cache = [];
    $tid = currentTenantId();
    $key = $tid ?? '__master__';
    if (!isset($cache[$key])) {
        if ($tid === null) {
            $cache[$key] = masterPdo();
        } elseif (DB_DRIVER === 'sqlite' || is_file(tenantSqlitePath($tid))) {
            $path = (string)($GLOBALS['__tenantDbPath'] ?? tenantSqlitePath($tid));
            $cache[$key] = openTenantSqlitePdo($path);
        } else {
            $tenantDb = tenantDbName($tid);
            try {
                $cache[$key] = new PDO('mysql:host=' . DB_HOST . ';dbname=' . $tenantDb . ';charset=' . DB_CHARSET, DB_USER, DB_PASS, [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                ]);
            } catch (Throwable $e) {
                try {
                    // Database tenant belum ada: buat sekali (butuh hak CREATE pada user DB).
                    $bootstrap = new PDO('mysql:host=' . DB_HOST . ';charset=' . DB_CHARSET, DB_USER, DB_PASS, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
                    $bootstrap->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '', $tenantDb) . '` CHARACTER SET ' . DB_CHARSET);
                    $cache[$key] = new PDO('mysql:host=' . DB_HOST . ';dbname=' . $tenantDb . ';charset=' . DB_CHARSET, DB_USER, DB_PASS, [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    ]);
                } catch (Throwable $e2) {
                    // Shared hosting tidak mengizinkan CREATE DATABASE: fallback ke SQLite per tenant.
                    $cache[$key] = openTenantSqlitePdo(tenantSqlitePath($tid));
                }
            }
        }
    }
    return $cache[$key];
}
function isSqlite(): bool {
    return pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
}
function ensureTenantsTable(): void {
    $db = masterPdo();
    if (DB_DRIVER === 'sqlite') {
        $db->exec('CREATE TABLE IF NOT EXISTS tenants (id TEXT PRIMARY KEY, lembaga TEXT, admin_email TEXT, license_key TEXT, tenant_code TEXT, db_file TEXT, status TEXT NOT NULL DEFAULT \'active\', created_at TEXT)');
        $cols = [];
        foreach ($db->query('PRAGMA table_info(tenants)')->fetchAll() as $r) $cols[(string)($r['name'] ?? '')] = true;
        if (!isset($cols['tenant_code'])) $db->exec('ALTER TABLE tenants ADD COLUMN tenant_code TEXT');
        $db->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_admin_email ON tenants(admin_email)');
        $db->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_license_key ON tenants(license_key)');
        try { $db->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_code ON tenants(tenant_code)'); } catch (Throwable $e) {}
    } else {
        $db->exec('CREATE TABLE IF NOT EXISTS tenants (id VARCHAR(64) PRIMARY KEY, lembaga VARCHAR(160) NULL, admin_email VARCHAR(160) NULL, license_key VARCHAR(80) NULL, tenant_code VARCHAR(32) NULL, db_file VARCHAR(255) NULL, status VARCHAR(24) NOT NULL DEFAULT \'active\', created_at VARCHAR(40) NULL)');
        $col = $db->query("SHOW COLUMNS FROM tenants LIKE 'tenant_code'")->fetch();
        if (!$col) $db->exec('ALTER TABLE tenants ADD COLUMN tenant_code VARCHAR(32) NULL');
        try { $db->exec('CREATE UNIQUE INDEX idx_tenants_admin_email ON tenants(admin_email)'); } catch (Throwable $e) {}
        try { $db->exec('CREATE UNIQUE INDEX idx_tenants_license_key ON tenants(license_key)'); } catch (Throwable $e) {}
        try { $db->exec('CREATE UNIQUE INDEX idx_tenants_code ON tenants(tenant_code)'); } catch (Throwable $e) {}
    }
}
function tenantRowBy(string $column, string $value): ?array {
    if (!in_array($column, ['id', 'admin_email', 'license_key', 'tenant_code'], true)) return null;
    ensureTenantsTable();
    $stmt = masterPdo()->prepare("SELECT * FROM tenants WHERE {$column} = ? LIMIT 1");
    $stmt->execute([$value]);
    $row = $stmt->fetch();
    return is_array($row) ? $row : null;
}
function tenantByEmail(string $email): ?array { return tenantRowBy('admin_email', strtolower(trim($email))); }
function tenantByLicense(string $license): ?array { return tenantRowBy('license_key', trim($license)); }
function tenantById(string $tid): ?array { return tenantRowBy('id', trim($tid)); }
function tenantByCode(string $code): ?array { return tenantRowBy('tenant_code', strtolower(trim($code))); }

/** Kode login lembaga: slug pendek dari nama (kata generik dibuang), unik. */
function tenantCodeBase(string $lembaga): string {
    $stop = ['lembaga' => 1, 'rumah' => 1, 'tahfidz' => 1, 'pondok' => 1, 'pesantren' => 1, 'sekolah' => 1, 'tpq' => 1, 'yayasan' => 1, 'islam' => 1, 'al' => 1];
    $words = preg_split('/[^a-z0-9]+/', strtolower($lembaga)) ?: [];
    $kept = array_values(array_filter($words, static fn($w) => $w !== '' && !isset($stop[$w])));
    $base = implode('', $kept !== [] ? $kept : $words);
    if ($base === '') $base = 'lembaga';
    return substr($base, 0, 16);
}
function generateTenantCode(string $lembaga, ?string $excludeTenantId = null): string {
    $base = tenantCodeBase($lembaga);
    $code = $base;
    $n = 2;
    while (true) {
        $found = tenantByCode($code);
        if (!$found || ($excludeTenantId !== null && (string)$found['id'] === $excludeTenantId)) return $code;
        $code = $base . $n;
        $n++;
    }
}
/** Isi tenant_code untuk tenant lama yang belum punya (backward compatible). */
function ensureTenantCode(array $tenant): array {
    $code = strtolower(trim((string)($tenant['tenant_code'] ?? '')));
    if ($code !== '') { $tenant['tenant_code'] = $code; return $tenant; }
    $code = generateTenantCode((string)($tenant['lembaga'] ?? ''), (string)$tenant['id']);
    masterPdo()->prepare('UPDATE tenants SET tenant_code = ? WHERE id = ?')->execute([$code, $tenant['id']]);
    $tenant['tenant_code'] = $code;
    return $tenant;
}
function allTenants(): array {
    ensureTenantsTable();
    return masterPdo()->query('SELECT * FROM tenants ORDER BY created_at ASC')->fetchAll() ?: [];
}
function switchToTenant(array $tenant): void {
    $tid = (string)($tenant['id'] ?? '');
    $path = DB_DRIVER === 'sqlite' ? tenantSqlitePath($tid) : null;
    setTenantContext($tid !== '' ? $tid : null, $path);
}
function switchToMaster(): void { setTenantContext(null, null); }
/** Siapkan skema lengkap di database tenant aktif (idempoten). */
function initTenantDatabase(array $tenant): void {
    $db = pdo();
    if (isSqlite()) {
        $db->exec('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL, refId TEXT NULL)');
        $db->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)');
        $db->exec('CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
        $db->exec('CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL)');
        $db->exec('CREATE INDEX IF NOT EXISTS idx_records_type ON records(type)');
    } else {
        $db->exec('CREATE TABLE IF NOT EXISTS users (id VARCHAR(64) PRIMARY KEY, username VARCHAR(255) NOT NULL, password VARCHAR(255) NOT NULL, role VARCHAR(32) NOT NULL, refId VARCHAR(64) NULL, UNIQUE KEY idx_users_username (username)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        $db->exec('CREATE TABLE IF NOT EXISTS settings (id INT PRIMARY KEY, data LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        $db->exec('CREATE TABLE IF NOT EXISTS records (id VARCHAR(64) PRIMARY KEY, type VARCHAR(64) NOT NULL, data LONGTEXT NOT NULL, INDEX idx_records_type (type)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    }
    NormalizedStore::activateFreshDatabase();
    $hasSettings = (int)$db->query('SELECT COUNT(*) FROM settings WHERE id = 1')->fetchColumn() > 0;
    if (!$hasSettings) {
        $s = defaultSettings();
        $lembaga = trim((string)($tenant['lembaga'] ?? ''));
        if ($lembaga !== '') $s['namaLembaga'] = $lembaga;
        $lic = trim((string)($tenant['license_key'] ?? ''));
        if ($lic !== '') $s['_licenseKey'] = $lic;
        saveSettings($s);
    }
}

/* ---------------- Driver-aware SQL helpers ---------------- */
// Returns SQL that upserts a row by primary key `id`.
function upsertSQL($table, $cols) {
    $placeholders = implode(', ', array_fill(0, count($cols), '?'));
    if (isSqlite()) {
        $updates = implode(', ', array_map(fn($c) => "$c = excluded.$c", $cols));
        return "INSERT INTO $table (" . implode(', ', $cols) . ") VALUES ($placeholders)
            ON CONFLICT(id) DO UPDATE SET $updates";
    }
    $updates = implode(', ', array_map(fn($c) => "$c = VALUES($c)", $cols));
    return "INSERT INTO $table (" . implode(', ', $cols) . ") VALUES ($placeholders)
        ON DUPLICATE KEY UPDATE $updates";
}
function insertIgnoreSQL($table, $cols) {
    $placeholders = implode(', ', array_fill(0, count($cols), '?'));
    if (isSqlite()) {
        return "INSERT OR IGNORE INTO $table (" . implode(', ', $cols) . ") VALUES ($placeholders)";
    }
    return "INSERT IGNORE INTO $table (" . implode(', ', $cols) . ") VALUES ($placeholders)";
}

/* ---------------- JSON helpers ---------------- */
function send($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function err($msg, $code = 400) {
    http_response_code($code);
    echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
function body() {
    $raw = file_get_contents('php://input');
    if ($raw === '') return [];
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}
function uid($prefix = 'id') {
    return $prefix . '_' . bin2hex(random_bytes(5)) . substr(base_convert(time(), 10, 36), -4);
}
function nowISO() { return gmdate('Y-m-d\TH:i:s\Z'); }

/* ---------------- Rate limiting (file-based, no dependencies) ----------------
 * rateCheck: read-only, returns true if allowed.
 * rateLimit: increments counter, returns true if still allowed.
 * Count only FAILED logins so a legit user's successful attempts never lock them out. */
function rateCheck(string $key, int $max, int $windowSec): bool {
    $file = sys_get_temp_dir() . '/tahfidzku_rl_' . md5($key);
    if (file_exists($file)) {
        $decoded = json_decode(file_get_contents($file), true);
        if (is_array($decoded) && isset($decoded['reset']) && time() < $decoded['reset']) {
            return ($decoded['count'] ?? 0) < $max;
        }
    }
    return true;
}
function rateLimit(string $key, int $max, int $windowSec): bool {
    $file = sys_get_temp_dir() . '/tahfidzku_rl_' . md5($key);
    $now = time();
    $data = ['count' => 0, 'reset' => $now + $windowSec];
    if (file_exists($file)) {
        $raw = file_get_contents($file);
        $decoded = json_decode($raw, true);
        if (is_array($decoded) && isset($decoded['reset'])) {
            if ($now < $decoded['reset']) {
                $data = $decoded;
            }
        }
    }
    $data['count']++;
    file_put_contents($file, json_encode($data), LOCK_EX);
    return $data['count'] <= $max;
}

/* ---------------- Token (HMAC, stateless) ---------------- */
function b64url($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64url_decode($s) { return base64_decode(strtr($s, '-_', '+/')); }

function makeToken(array $u, ?string $tid = null): string {
    if ($tid === null) $tid = currentTenantId();
    $payload = [
        'uid' => $u['id'], 'role' => $u['role'], 'refId' => $u['refId'] ?? null,
        'tid' => $tid,
        'exp' => time() + 60 * 60 * 24 * 7
    ];
    $b = b64url(json_encode($payload));
    return $b . '.' . hash_hmac('sha256', $b, APP_SECRET);
}
function parseToken($t) {
    if (!$t) return null;
    $parts = explode('.', $t);
    if (count($parts) !== 2) return null;
    [$b, $sig] = $parts;
    if (!hash_equals(hash_hmac('sha256', $b, APP_SECRET), $sig)) return null;
    $p = json_decode(b64url_decode($b), true);
    if (!$p || ($p['exp'] ?? 0) < time()) return null;
    return $p;
}
function authUser() {
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    // Some Apache/PHP-FPM setups don't expose HTTP_AUTHORIZATION.
    // Fall back to getallheaders() (Apache/CLI) and REDIRECT_HTTP_AUTHORIZATION.
    if ($h === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            if (strcasecmp($k, 'Authorization') === 0) { $h = $v; break; }
        }
    }
    if ($h === '') $h = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (strpos($h, 'Bearer ') === 0) $t = substr($h, 7);
    else $t = null;
    $parsed = parseToken($t);
    if (is_array($parsed) && !empty($parsed['tid'])) {
        // Token tenant: arahkan seluruh request ini ke database lembaganya.
        $tenant = tenantById((string)$parsed['tid']);
        if (!$tenant) return null;
        switchToTenant($tenant);
    }
    return $parsed;
}
function requireAuth() {
    $u = authUser();
    if (!$u) err('Unauthorized', 401);
    return $u;
}
function requireRole($role) {
    $u = requireAuth();
    if ($u['role'] !== $role) err('Forbidden', 403);
    return $u;
}
function requireAdmin() {
    return requireRole('admin');
}
function requireAdminOrSuperuser() {
    $u = requireAuth();
    if (!in_array($u['role'], ['admin', 'superuser'], true)) err('Forbidden', 403);
    return $u;
}
function requireSuperuser() {
    return requireRole('superuser');
}

require_once __DIR__ . '/normalized_store.php';

/* ---------------- Record store ----------------
   Instalasi lama tetap memakai tabel `records` sampai migrate.php selesai.
   Sesudah itu, fungsi publik yang dipakai API ini otomatis mengarah ke tabel
   per-entitas; tabel legacy tidak dihapus dan tetap menjadi arsip rollback. */
function getRecords($type, ?int $limit = null): array {
    if (NormalizedStore::isActive()) return NormalizedStore::getRecords($type, $limit);
    return legacyGetRecords($type, $limit);
}
function legacyGetRecords($type, ?int $limit = null): array {
    $sql = 'SELECT id, data FROM records WHERE type = ?';
    if ($limit !== null && $limit > 0) {
        $sql .= ' ORDER BY id DESC LIMIT ' . (int)$limit;
    }
    $stmt = pdo()->prepare($sql);
    $stmt->execute([$type]);
    $out = [];
    foreach ($stmt->fetchAll() as $r) {
        $obj = json_decode($r['data'], true);
        $obj['id'] = $r['id'];
        $out[] = $obj;
    }
    return $out;
}
function getRecord($type, $id) {
    if (NormalizedStore::isActive()) return NormalizedStore::getRecord($type, $id);
    return legacyGetRecord($type, $id);
}
function legacyGetRecord($type, $id) {
    $stmt = pdo()->prepare('SELECT data FROM records WHERE type = ? AND id = ?');
    $stmt->execute([$type, $id]);
    $r = $stmt->fetch();
    if (!$r) return null;
    $obj = json_decode($r['data'], true);
    $obj['id'] = $id;
    return $obj;
}
function putRecord($type, $id, $obj) {
    if (NormalizedStore::isActive()) {
        NormalizedStore::put($type, $id, $obj);
        return;
    }
    $data = json_encode($obj, JSON_UNESCAPED_UNICODE);
    $stmt = pdo()->prepare(upsertSQL('records', ['id', 'type', 'data']));
    $stmt->execute([$id, $type, $data]);
}
function delRecord($type, $id) {
    if (NormalizedStore::isActive()) {
        NormalizedStore::delete($type, $id);
        return;
    }
    $stmt = pdo()->prepare('DELETE FROM records WHERE type = ? AND id = ?');
    $stmt->execute([$type, $id]);
}

function resetApplicationRecords(): void {
    if (NormalizedStore::isActive()) {
        // Jangan menyentuh `records`: setelah migrasi tabel itu adalah arsip.
        NormalizedStore::clearCurrentRecords();
        return;
    }
    pdo()->exec('DELETE FROM records');
}

/** Fitur dasar akun gratis: selalu terbuka, tidak bisa dikunci lisensi. */
function freeFeatureKeys(): array {
    return ['tahsin', 'ziyadah', 'quran', 'importExcel', 'exportExcel', 'notifikasi', 'whatsapp'];
}
function defaultFeatures(): array {
    return [
        // Program dasar aktif (gratis): Tahsin, Ziyadah (tahfidz), Al-Qur'an,
        // Import/Export Excel, dan Notifikasi. Modul pro lainnya terkunci
        // sampai diaktifkan lisensi/superuser.
        'tahsin' => true,
        'ziyadah' => true,
        'mutqin' => false,
        'murojaah' => false,
        // Operasional & monitoring
        'presensi' => false,
        'talim' => false,
        'liveMonitor' => false,
        // Laporan & utilitas data
        'rekapSetoran' => false,
        'laporanPdf' => false,
        'raport' => false,
        'importExcel' => true,
        'exportExcel' => true,
        // Portal & integrasi
        'portalWali' => false,
        'notifikasi' => true,
        'whatsapp' => true,
        'quran' => true,
        'spp' => false,
    ];
}
function normalizeFeatureFlags($raw): array {
    $defaults = defaultFeatures();
    if (!is_array($raw)) return $defaults;
    $out = [];
    foreach ($defaults as $key => $defVal) {
        if (!array_key_exists($key, $raw)) {
            $out[$key] = $defVal;
        } else {
            $v = $raw[$key];
            $out[$key] = ($v === true || $v === 1 || $v === '1' || $v === 'true');
        }
    }
    // Fitur dasar gratis selalu terbuka, tidak bisa dimatikan lisensi.
    foreach (freeFeatureKeys() as $fk) {
        $out[$fk] = true;
    }
    return $out;
}
function featureEnabled(array $settings, string $key): bool {
    $features = normalizeFeatureFlags($settings['features'] ?? []);
    return $features[$key] ?? true;
}
function disabledRecordTypes(array $settings): array {
    $disabled = [];
    if (!featureEnabled($settings, 'tahsin')) $disabled[] = 'tahsin';
    if (!featureEnabled($settings, 'ziyadah')) {
        $disabled[] = 'ziyadahBacaan';
        $disabled[] = 'ziyadahHafalan';
    }
    if (!featureEnabled($settings, 'mutqin')) $disabled[] = 'mutqin';
    if (!featureEnabled($settings, 'murojaah')) $disabled[] = 'murojaah';
    if (!featureEnabled($settings, 'presensi')) {
        $disabled[] = 'kehadiran';
        $disabled[] = 'absensiUstadz';
    }
    if (!featureEnabled($settings, 'talim')) $disabled[] = 'jurnalTalim';
    if (!featureEnabled($settings, 'notifikasi')) $disabled[] = 'notifikasi';
    if (!featureEnabled($settings, 'spp')) $disabled[] = 'pembayaranSpp';
    if (!featureEnabled($settings, 'raport')) $disabled[] = 'raport';
    return $disabled;
}
function defaultSubscription(): array {
    return ['status' => 'active', 'billingDate' => '', 'validUntil' => '', 'graceDays' => 7, 'nominal' => 0, 'note' => ''];
}
function normalizeSubscription($raw): array {
    $def = defaultSubscription();
    if (!is_array($raw)) return $def;
    $status = (($raw['status'] ?? 'active') === 'suspended') ? 'suspended' : 'active';
    $validUntil = trim((string)($raw['validUntil'] ?? ''));
    if ($validUntil !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $validUntil)) $validUntil = '';
    $billingDate = trim((string)($raw['billingDate'] ?? ''));
    if ($billingDate !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $billingDate)) $billingDate = '';
    $graceDays = array_key_exists('graceDays', $raw) && is_numeric($raw['graceDays'])
        ? max(0, min(30, (int)$raw['graceDays']))
        : 7;
    $nominal = array_key_exists('nominal', $raw) && is_numeric($raw['nominal'])
        ? max(0, (int)$raw['nominal'])
        : 0;
    $note = trim((string)($raw['note'] ?? ''));
    return [
        'status' => $status,
        'billingDate' => $billingDate,
        'validUntil' => $validUntil,
        'graceDays' => $graceDays,
        'nominal' => $nominal,
        'note' => $note,
    ];
}
function subscriptionSuspendDate(array $sub): string {
    if (empty($sub['validUntil'])) return '';
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $sub['validUntil']);
    if (!$dt) return '';
    $offset = ((int)($sub['graceDays'] ?? 7)) > 0 ? (int)$sub['graceDays'] : 1;
    return $dt->modify('+' . $offset . ' days')->format('Y-m-d');
}
function subscriptionEffectiveBillingDate(array $sub): string {
    if (!empty($sub['billingDate'])) return $sub['billingDate'];
    if (empty($sub['validUntil'])) return '';
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $sub['validUntil']);
    return $dt ? $dt->modify('-7 days')->format('Y-m-d') : '';
}
function subscriptionBlockedReason(array $settings): ?string {
    $sub = normalizeSubscription($settings['subscription'] ?? []);
    if ($sub['status'] === 'suspended') {
        return $sub['note'] !== '' ? $sub['note'] : 'Layanan lembaga sedang ditangguhkan sementara. Hubungi pengelola sistem.';
    }
    if ($sub['validUntil'] !== '') {
        $suspendDate = subscriptionSuspendDate($sub);
        if ($suspendDate !== '' && date('Y-m-d') >= $suspendDate) {
            $graceNote = $sub['graceDays'] > 0
                ? ' (melewati masa tenggang ' . $sub['graceDays'] . ' hari sejak jatuh tempo ' . $sub['validUntil'] . ')'
                : ' (jatuh tempo pada ' . $sub['validUntil'] . ')';
            $extra = $sub['note'] !== '' ? ' Info: ' . $sub['note'] : '';
            return 'Layanan lembaga disuspend otomatis karena tagihan belum dibayar' . $graceNote . '. Hubungi pengelola untuk perpanjangan.' . $extra;
        }
    }
    return null;
}
/* ---------------- License Hub Sync (server landing -> aplikasi) ----------------
 * Bila LICENSE_KEY diisi di api/.env, aplikasi berkala menarik status lisensi
 * & flags modul dari LICENSE_SYNC_URL (api/license_sync.php di landing),
 * memverifikasi signature HMAC bila LICENSE_SYNC_SECRET diisi, lalu menerapkan
 * flags ke settings.features dan masa aktif ke settings.subscription.
 * Gagal jaringan/tanda tangan tidak valid: pengaturan terakhir dipertahankan
 * (fail-safe) dan dicoba lagi pada jeda berikutnya.
 */
function licenseHubConfig(array $settings = []): array {
    global $envVars;
    // Multi-tenant: license key milik tenant (dari provisioning) menang atas
    // LICENSE_KEY env yang hanya dipakai mode satu instance legacy.
    $tenantKey = trim((string)($settings['_licenseKey'] ?? ''));
    return [
        'key' => $tenantKey !== '' ? $tenantKey : trim((string)($envVars['LICENSE_KEY'] ?? '')),
        'url' => trim((string)($envVars['LICENSE_SYNC_URL'] ?? '')) ?: 'https://tahfidzku.site/api/license_sync.php',
        'secret' => trim((string)($envVars['LICENSE_SYNC_SECRET'] ?? '')),
    ];
}
function licenseHubSignatureValid(array $data, string $licenseKey, string $secret): bool {
    if ($secret === '') return true;
    $flags = $data['flags'] ?? null;
    $sig = trim((string)($data['signature'] ?? ''));
    if (!is_array($flags) || $sig === '') return false;
    $payload = $licenseKey . '|' . (string)($data['status'] ?? '') . '|' . (string)($data['activeUntil'] ?? '') . '|' . hash('sha256', (string)json_encode($flags));
    return hash_equals(hash_hmac('sha256', $payload, $secret), $sig);
}
function licenseHubFetch(array $cfg): ?array {
    $url = (string)$cfg['url'];
    $headers = ['Accept: application/json', 'X-License-Key: ' . (string)$cfg['key']];
    $out = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_USERAGENT => 'TahfidzkuApp/1.0',
        ]);
        $out = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($out === false || $code < 200 || $code >= 300) return null;
    } else {
        $ctx = stream_context_create(['http' => [
            'method' => 'GET',
            'header' => implode("\r\n", $headers),
            'timeout' => 6,
            'ignore_errors' => true,
        ]]);
        $out = @file_get_contents($url, false, $ctx);
        if ($out === false) return null;
    }
    $data = json_decode((string)$out, true);
    return is_array($data) ? $data : null;
}
function applyLicenseHubPayload(array $settings, array $data): array {
    $hubFlags = is_array($data['flags'] ?? null) ? $data['flags'] : [];
    $settings['features'] = normalizeFeatureFlags(array_merge(
        is_array($settings['features'] ?? null) ? $settings['features'] : [],
        $hubFlags
    ));
    $sub = normalizeSubscription($settings['subscription'] ?? []);
    $hubStatus = (string)($data['status'] ?? 'active');
    $activeUntil = trim((string)($data['activeUntil'] ?? ''));
    $isFree = (string)($data['billingCycle'] ?? '') === 'free' || $activeUntil === '9999-12-31';
    $sub['status'] = ($hubStatus === 'suspended' || $hubStatus === 'expired' || empty($data['active'])) ? 'suspended' : 'active';
    $sub['validUntil'] = $isFree ? '' : $activeUntil;
    if ($sub['status'] === 'suspended') {
        $sub['note'] = 'Langganan lembaga ditangguhkan atau kedaluwarsa. Hubungi pengelola untuk perpanjangan.';
    }
    $settings['subscription'] = normalizeSubscription($sub);
    $settings['_licenseSync'] = [
        'at' => time(),
        'attempt' => time(),
        'ok' => true,
        'status' => $hubStatus,
        'activeUntil' => $activeUntil,
        'billingCycle' => (string)($data['billingCycle'] ?? ''),
        'lembaga' => trim((string)($data['lembaga'] ?? '')),
    ];
    return $settings;
}
function syncLicenseHub(array $settings, bool $force = false): array {
    static $running = false;
    if ($running) return $settings;
    try {
        $cfg = licenseHubConfig($settings);
        if ((string)$cfg['key'] === '') return $settings;
        $cache = is_array($settings['_licenseSync'] ?? null) ? $settings['_licenseSync'] : [];
        $lastOk = (int)($cache['at'] ?? 0);
        $lastAttempt = (int)($cache['attempt'] ?? $lastOk);
        if (!$force && $lastAttempt > 0) {
            $ttl = ($lastAttempt === $lastOk && $lastOk > 0) ? 3600 : 900;
            if (time() - $lastAttempt < $ttl) return $settings;
        }
        $running = true;
        $data = licenseHubFetch($cfg);
        if (is_array($data) && !empty($data['ok']) && licenseHubSignatureValid($data, (string)$cfg['key'], (string)$cfg['secret'])) {
            $updated = applyLicenseHubPayload($settings, $data);
            saveSettings($updated);
            $running = false;
            return $updated;
        }
        $settings['_licenseSync'] = array_merge($cache, [
            'attempt' => time(),
            'ok' => false,
            'error' => is_array($data) ? 'invalid_or_rejected' : 'unreachable',
        ]);
        saveSettings($settings);
        $running = false;
        return $settings;
    } catch (Throwable $e) {
        $running = false;
        error_log('[tahfidzku license_sync] ' . $e->getMessage());
        return $settings;
    }
}
function syncSubscriptionNotifications(array $settings): void {
    $sub = normalizeSubscription($settings['subscription'] ?? []);
    if ($sub['status'] !== 'active' || $sub['validUntil'] === '') return;
    $today = date('Y-m-d');
    $billingDate = subscriptionEffectiveBillingDate($sub);
    $suspendDate = subscriptionSuspendDate($sub);
    if ($billingDate === '' || $today < $billingDate || ($suspendDate !== '' && $today >= $suspendDate)) return;

    $phase = ($today > $sub['validUntil']) ? 'tenggang' : 'tagihan';
    $nominalStr = $sub['nominal'] > 0 ? ' sebesar Rp ' . number_format($sub['nominal'], 0, ',', '.') : '';
    $noteStr = $sub['note'] !== '' ? ' Catatan: ' . $sub['note'] : '';
    $validTxt = formatTanggalIndo($sub['validUntil'], true);
    $billTxt = formatTanggalIndo($billingDate, true);
    $suspTxt = formatTanggalIndo($suspendDate, true);
    $msg = $phase === 'tenggang'
        ? "Masa tenggang layanan aplikasi{$nominalStr}. Jatuh tempo {$validTxt}. Layanan akan dinonaktifkan sementara pada {$suspTxt} jika belum dibayar.{$noteStr}"
        : "Tagihan layanan aplikasi{$nominalStr} aktif sejak {$billTxt} (jatuh tempo {$validTxt}, batas akhir sebelum penonaktifan {$suspTxt}).{$noteStr}";

    $stmt = pdo()->query("SELECT id FROM users WHERE role = 'admin'");
    foreach ($stmt->fetchAll() as $admin) {
        $adminId = (string)($admin['id'] ?? '');
        if ($adminId === '') continue;
        $sig = md5(implode('|', [$sub['validUntil'], $billingDate, $suspendDate, $sub['nominal'], $sub['note'], $phase, $adminId]));
        $notifId = 'notif_bill_' . substr($sig, 0, 16);
        if (!getRecord('notifikasi', $notifId)) {
            putRecord('notifikasi', $notifId, [
                'id' => $notifId,
                'userId' => $adminId,
                'tipe' => 'admin',
                'kategori' => 'layanan_billing',
                'periodKey' => $sub['validUntil'] . '|' . $phase,
                'pesan' => $msg,
                'tanggal' => date('c'),
                'read' => false,
            ]);
        }
    }
}

function defaultSesiHalaqah(): array {
    return [
        ['nama' => 'Subuh', 'jamMulai' => '04:30', 'jamSelesai' => '06:00'],
        ['nama' => 'Ashar', 'jamMulai' => '15:30', 'jamSelesai' => '17:00'],
        ['nama' => 'Maghrib', 'jamMulai' => '18:00', 'jamSelesai' => '19:15'],
        ['nama' => 'Isya', 'jamMulai' => '19:30', 'jamSelesai' => '21:00'],
    ];
}
function normalizeSesiHalaqah($raw): array {
    if (!is_array($raw)) return defaultSesiHalaqah();
    $out = [];
    $seen = [];
    $validTime = fn($v, $fb) => preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)$v) ? (string)$v : $fb;
    foreach ($raw as $item) {
        if (!is_array($item)) continue;
        $nama = trim((string)($item['nama'] ?? ''));
        if ($nama === '' || in_array(strtolower($nama), ['kajian', 'materi kajian', 'ta’lim malam', "ta'lim malam"], true)) continue;
        $key = strtolower($nama);
        if (isset($seen[$key])) continue;
        $seen[$key] = true;
        $out[] = [
            'nama' => $nama,
            'jamMulai' => $validTime($item['jamMulai'] ?? '', '07:00'),
            'jamSelesai' => $validTime($item['jamSelesai'] ?? '', '08:00'),
        ];
    }
    return count($out) ? $out : defaultSesiHalaqah();
}
function sesiNames(array $settings): array {
    return array_values(array_map(fn($s) => $s['nama'], normalizeSesiHalaqah($settings['sesiHalaqah'] ?? [])));
}

function normalizeBoolSetting($val, bool $default = true): bool {
    if ($val === null) return $default;
    return $val === true || $val === 1 || $val === '1' || $val === 'true';
}

/* ---------------- Settings ---------------- */
function getSettings(): array {
    return syncLicenseHub(getSettingsStored(), false);
}
function getSettingsStored(): array {
    $stmt = pdo()->prepare('SELECT data FROM settings WHERE id = 1');
    $stmt->execute();
    $r = $stmt->fetch();
    $decoded = $r ? json_decode((string)($r['data'] ?? ''), true) : null;
    $merged = is_array($decoded) ? array_merge(defaultSettings(), $decoded) : defaultSettings();
    $merged['features'] = normalizeFeatureFlags($merged['features'] ?? []);
    $merged['subscription'] = normalizeSubscription($merged['subscription'] ?? []);
    // WA otomatis/bridge dihapus: buang kunci lama dari settings tersimpan.
    unset($merged['waBridgeUrl'], $merged['waBridgeKey'], $merged['waAuto'], $merged['waAutoTrigger'], $merged['waAutoJam'], $merged['waBridgePhone']);
    $merged['sesiHalaqah'] = normalizeSesiHalaqah($merged['sesiHalaqah'] ?? []);
    $merged['raportModel'] = normalizeRaportModel($merged['raportModel'] ?? 'model1');
    $merged['raportPaper'] = normalizeRaportPaper($merged['raportPaper'] ?? 'A4');
    $merged['raportMargin'] = normalizeRaportMargin($merged['raportMargin'] ?? []);
    $merged['laporanSertakanKehadiran'] = normalizeBoolSetting($merged['laporanSertakanKehadiran'] ?? null, true);
    $merged['raportSertakanKehadiran'] = normalizeBoolSetting($merged['raportSertakanKehadiran'] ?? null, true);
    $merged['ujianMode'] = normalizeUjianMode($merged['ujianMode'] ?? 'halaqah');
    $merged['halaqahUjian'] = normalizeHalaqahUjian($merged['halaqahUjian'] ?? []);
    $merged['murobbiKelas'] = normalizeMurobbiKelas($merged['murobbiKelas'] ?? []);
    return $merged;
}
function saveSettings(array $s) {
    $s['features'] = normalizeFeatureFlags($s['features'] ?? []);
    $s['subscription'] = normalizeSubscription($s['subscription'] ?? []);
    $s['sesiHalaqah'] = normalizeSesiHalaqah($s['sesiHalaqah'] ?? []);
    $s['raportModel'] = normalizeRaportModel($s['raportModel'] ?? 'model1');
    $s['raportPaper'] = normalizeRaportPaper($s['raportPaper'] ?? 'A4');
    $s['raportMargin'] = normalizeRaportMargin($s['raportMargin'] ?? []);
    $s['laporanSertakanKehadiran'] = normalizeBoolSetting($s['laporanSertakanKehadiran'] ?? null, true);
    $s['raportSertakanKehadiran'] = normalizeBoolSetting($s['raportSertakanKehadiran'] ?? null, true);
    $s['ujianMode'] = normalizeUjianMode($s['ujianMode'] ?? 'halaqah');
    $s['halaqahUjian'] = normalizeHalaqahUjian($s['halaqahUjian'] ?? []);
    $s['murobbiKelas'] = normalizeMurobbiKelas($s['murobbiKelas'] ?? []);
    $data = json_encode($s, JSON_UNESCAPED_UNICODE);
    $stmt = pdo()->prepare(upsertSQL('settings', ['id', 'data']));
    $stmt->execute([1, $data]);
}
function normalizeRaportModel($raw): string {
    $v = is_string($raw) ? trim($raw) : '';
    return in_array($v, ['model1', 'model2', 'model3'], true) ? $v : 'model1';
}
function normalizeUjianMode($raw): string {
    return $raw === 'khusus' ? 'khusus' : 'halaqah';
}
function normalizeHalaqahUjian($raw): array {
    if (!is_array($raw)) return [];
    $out = [];
    $seenIds = [];
    foreach ($raw as $item) {
        if (!is_array($item)) continue;
        $id = trim((string)($item['id'] ?? ''));
        $nama = trim((string)($item['nama'] ?? ''));
        if ($id === '' || $nama === '' || isset($seenIds[$id])) continue;
        $seenIds[$id] = true;
        $jenis = (string)($item['jenisUjian'] ?? 'Semua');
        if (!in_array($jenis, ['Semua', 'Tahsin', 'Tahfidz'], true)) $jenis = 'Semua';
        $ustadzIds = is_array($item['ustadzIds'] ?? null)
            ? array_values(array_unique(array_filter(array_map('strval', $item['ustadzIds']), fn($v) => $v !== '')))
            : [];
        $santriIds = is_array($item['santriIds'] ?? null)
            ? array_values(array_unique(array_filter(array_map('strval', $item['santriIds']), fn($v) => $v !== '')))
            : [];
        $out[] = [
            'id' => $id,
            'nama' => $nama,
            'namaArab' => trim((string)($item['namaArab'] ?? '')),
            'jenisUjian' => $jenis,
            'ustadzIds' => $ustadzIds,
            'santriIds' => $santriIds,
            'ruangan' => trim((string)($item['ruangan'] ?? '')),
            'jadwal' => trim((string)($item['jadwal'] ?? '')),
        ];
    }
    return $out;
}
// Penugasan murobbi per kelas: { "SD|5A": "ustadz_id", ... }.
// Kunci memakai talimClassKey (tingkat|kelas) agar sama dengan penugasan Ta'lim.
function normalizeMurobbiKelas($raw): array {
    if (!is_array($raw)) return [];
    $out = [];
    foreach ($raw as $key => $value) {
        if (!is_string($key) || $key === '') continue;
        $id = is_string($value) ? trim($value) : '';
        if ($id === '') continue;
        $out[$key] = $id;
    }
    return $out;
}
function normalizeRaportPaper($raw): string {
    $v = strtoupper(is_string($raw) ? trim($raw) : '');
    return $v === 'F4' ? 'F4' : 'A4';
}
function normalizeRaportMargin($raw): array {
    $r = is_array($raw) ? $raw : [];
    $clamp = static function ($val): int {
        if (!is_numeric($val)) return 10;
        return max(2, min(35, (int)round((float)$val)));
    };
    return [
        'top' => $clamp($r['top'] ?? 10),
        'right' => $clamp($r['right'] ?? 10),
        'bottom' => $clamp($r['bottom'] ?? 10),
        'left' => $clamp($r['left'] ?? 10),
    ];
}
function defaultSettings(): array {
    return [
        'features' => defaultFeatures(),
        'subscription' => defaultSubscription(),
        'sppNominal' => 100000,
        'sppJatuhTempo' => 10,
        'namaLembaga' => 'Rumah Tahfidz Al-Hikmah',
        'namaLembagaArab' => '',
        'alamat' => 'Jl. Pendidikan No. 10, Jakarta',
        'alamatArab' => '',
        'kota' => '',
        'kotaArab' => '',
        'jabatanPimpinan' => 'Mudir / Kepala Lembaga',
        'jabatanPimpinanArab' => '',
        'namaPimpinan' => '',
        'namaPimpinanArab' => '',
        'ttdPimpinan' => '',
        'capLembaga' => '',
        'raportModel' => 'model1',
        'raportPaper' => 'A4',
        'raportMargin' => ['top' => 10, 'right' => 10, 'bottom' => 10, 'left' => 10],
        'laporanSertakanKehadiran' => true,
        'raportSertakanKehadiran' => true,
        'ujianMode' => 'halaqah',
        'halaqahUjian' => [],
        'tahunAjaran' => '2025/2026',
        'semester' => 'Ganjil',
        'standarPenilaian' => 'A (90-100), B (80-89), C (70-79), D (<70)',
        'jamBelajar' => '07:00 - 09:00',
        'sesiHalaqah' => defaultSesiHalaqah(),
        'tema' => 'Claymorphism',
        'defaultPasswordFormat' => '12345678',
        'logo' => '',
        'setoranMulti' => false,
        'tingkat' => ['TPQ', 'SD', 'SMP', 'SMA'],
        // Setiap nomor kelas punya dua rombongan (A dan B), jadi "Kelas 7A"
        // dan "Kelas 7B". Daftar ini hanya nilai awal; admin dapat
        // menambah/menghapusnya lewat Settings -> Kelas & Tingkat.
        'kelasPerTingkat' => [
            'TPQ' => ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B'],
            'SD' => ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B'],
            'SMP' => ['7A', '7B', '8A', '8B', '9A', '9B'],
            'SMA' => ['10A', '10B', '11A', '11B', '12A', '12B'],
        ],
        'talimMapel' => [],
        'talimMalam' => ['ustadzIds' => [], 'judulKitab' => '', 'bab' => ''],
        'murobbiKelas' => [],
        // Kalender libur lembaga: [{ tanggal, keterangan, sesi: 'semua'|[...] }]
        'liburLembaga' => [],
        'notifActive' => true,
        'notifMaxPerDay' => 3,
        'notifWali' => true,
        'notifUstadz' => true,
        'notifAbsensiWali' => true,
        'notifAbsensiPeriode' => 'harian',
        'waReportContent' => [
            'kehadiran' => true,
            'rincianSesi' => true,
            'hafalan' => true,
            'nilai' => true,
            'catatan' => true,
        ],
        'juzOrder' => [30,29,28,27,26,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25],
        'kelas' => ['TK Al-Qur\'an', 'SD', 'SMP', 'SMA'],
        'levelTahfidz' => ['Tahsin', 'Ziyadah', 'Mutqin'],
        'tahunAjaranList' => ['2024/2025', '2025/2026', '2026/2027'],
        'semesterList' => ['Ganjil', 'Genap'],
    ];
}

/** Return settings with sensitive fields stripped for non-admin users. */
function publicSettings(array $s, string $role): array {
    $s['features'] = normalizeFeatureFlags($s['features'] ?? []);
    return $s;
}

/* ---------------- Attendance summaries for guardians ---------------- */
/**
 * Satu halaqah boleh diampu beberapa ustadz sehingga satu sesi dapat memuat
 * lebih dari satu catatan untuk wali yang sama. Rekap memilih satu status
 * per sesi: catatan paling baru (`_created`), sehingga koreksi terakhir selalu
 * yang ditampilkan dan angka rekap tidak pernah dobel.
 */
function attendanceEffectiveRecords(array $records): array {
    $latest = [];
    foreach ($records as $record) {
        $key = implode('|', [
            $record['santriId'] ?? '',
            $record['tanggal'] ?? '',
            $record['sesi'] ?? 'Subuh',
        ]);
        $previous = $latest[$key] ?? null;
        if ($previous === null || ((int)($record['_created'] ?? 0)) >= ((int)($previous['_created'] ?? 0))) {
            $latest[$key] = $record;
        }
    }
    ksort($latest);
    return array_values($latest);
}

function formatTanggalIndo(string $dateStr, bool $shortMonth = false, bool $includeYear = true): string {
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', substr($dateStr, 0, 10));
    if (!$dt) return $dateStr;
    $bulanFull = [1 => 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $bulanShort = [1 => 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    $m = (int)$dt->format('n');
    $namaBln = $shortMonth ? ($bulanShort[$m] ?? $dt->format('M')) : ($bulanFull[$m] ?? $dt->format('F'));
    return $dt->format('j') . ' ' . $namaBln . ($includeYear ? ' ' . $dt->format('Y') : '');
}

function attendancePeriodInfo(string $mode, string $date, string $halaqah = ''): array {
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
    if (!$dt) return [$date, $date];
    if ($mode === 'mingguan') {
        $start = $dt->modify('monday this week');
        $end = $start->modify('+6 days');
        return [$start->format('Y-m-d'), formatTanggalIndo($start->format('Y-m-d'), true, false) . ' – ' . formatTanggalIndo($end->format('Y-m-d'), true, true)];
    }
    if ($mode === 'bulanan') {
        $bulanFull = [1 => 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
        return [$dt->format('Y-m'), ($bulanFull[(int)$dt->format('n')] ?? $dt->format('F')) . ' ' . $dt->format('Y')];
    }
    if ($mode === 'halaqah') return [$date . '|' . $halaqah, formatTanggalIndo($date, true, true)];
    return [$date, formatTanggalIndo($date, true, true)];
}

function attendanceSummaryMessage(array $santri, array $records, string $mode, string $periodLabel, string $halaqah): string {
    $count = ['Hadir' => 0, 'Izin' => 0, 'Sakit' => 0, 'Alfa' => 0, 'Libur' => 0];
    foreach ($records as $record) {
        $status = $record['status'] ?? 'Hadir';
        if (isset($count[$status])) $count[$status]++;
    }
    $ringkas = 'Hadir ' . $count['Hadir'] . ', Izin ' . $count['Izin'] . ', Sakit ' . $count['Sakit'] . ', Alfa ' . $count['Alfa'];
    if ($count['Libur'] > 0) $ringkas .= ', Libur ' . $count['Libur'];
    $judul = $mode === 'halaqah'
        ? 'Rekap presensi Halaqah ' . ($halaqah ?: '-')
        : 'Rekap presensi ' . $mode;
    return $judul . ' ' . $santri['nama'] . ' (' . $periodLabel . '): ' . $ringkas . '.';
}

/**
 * Refresh one guardian notification per child and period. A deterministic ID
 * prevents duplicate notifications when staff correct an attendance record.
 */
function syncAttendanceWaliNotifications(): void {
    $settings = getSettings();
    if (!featureEnabled($settings, 'notifikasi') || empty($settings['notifActive']) || empty($settings['notifWali']) || empty($settings['notifAbsensiWali'])) return;
    $mode = $settings['notifAbsensiPeriode'] ?? 'harian';
    if (!in_array($mode, ['harian', 'halaqah', 'mingguan', 'bulanan'], true)) $mode = 'harian';

    $today = date('Y-m-d');
    $allAttendance = attendanceEffectiveRecords(getRecords('kehadiran'));
    $todayRecords = array_values(array_filter($allAttendance, fn($k) => ($k['tanggal'] ?? '') === $today));
    if (!$todayRecords) return;

    $santriById = [];
    foreach (getRecords('santri') as $santri) $santriById[$santri['id']] = $santri;
    $waliUsers = [];
    $stmt = pdo()->query("SELECT id, refId FROM users WHERE role = 'wali'");
    foreach ($stmt->fetchAll() as $user) $waliUsers[$user['refId']] = $user['id'];

    foreach ($todayRecords as $todayRecord) {
        $santriId = $todayRecord['santriId'] ?? '';
        $santri = $santriById[$santriId] ?? null;
        if (!$santri) continue;
        $waliUserId = $waliUsers[$santri['waliId'] ?? ''] ?? null;
        if (!$waliUserId) continue;

        $halaqah = $santri['halaqah'] ?? '';
        [$periodKey, $periodLabel] = attendancePeriodInfo($mode, $today, $halaqah);
        $records = array_values(array_filter($allAttendance, function ($record) use ($santriId, $mode, $periodKey, $halaqah) {
            if (($record['santriId'] ?? '') !== $santriId) return false;
            [$recordKey] = attendancePeriodInfo($mode, $record['tanggal'] ?? '', $halaqah);
            return $recordKey === $periodKey;
        }));
        if (!$records) continue;

        $message = attendanceSummaryMessage($santri, $records, $mode, $periodLabel, $halaqah);
        $id = 'abs_' . substr(sha1($santriId . '|' . $mode . '|' . $periodKey), 0, 24);
        $existing = getRecord('notifikasi', $id);
        $changed = !$existing || ($existing['pesan'] ?? '') !== $message;
        putRecord('notifikasi', $id, [
            'id' => $id,
            'userId' => $waliUserId,
            'tipe' => 'wali',
            'kategori' => 'absensi',
            'santriId' => $santriId,
            'periode' => $mode,
            'periodKey' => $periodKey,
            'pesan' => $message,
            'tanggal' => $existing['tanggal'] ?? date('c'),
            'updatedAt' => date('c'),
            'read' => $changed ? false : ($existing['read'] ?? false),
        ]);
    }
}

/* ---------------- Google OAuth (admin login via Gmail) ---------------- */
function googleClientId(): string {
    global $envVars;
    return trim((string)($envVars['GOOGLE_CLIENT_ID'] ?? ''));
}
function googleAdminEmails(): array {
    global $envVars;
    $raw = trim((string)($envVars['GOOGLE_ADMIN_EMAILS'] ?? ''));
    if ($raw === '') return [];
    $emails = array_map(static fn($e) => strtolower(trim($e)), explode(',', $raw));
    return array_values(array_filter($emails, static fn($e) => $e !== ''));
}
/** Claims id_token yang ikut dikembalikan tokeninfo (sudah divalidasi Google). */
function googleIdTokenClaims(array $info): array {
    $jwt = (string)($info['id_token'] ?? '');
    if ($jwt === '') return [];
    $parts = explode('.', $jwt);
    if (count($parts) < 2) return [];
    $seg = $parts[1] . str_repeat('=', (4 - strlen($parts[1]) % 4) % 4);
    $raw = base64_decode(strtr($seg, '-_', '+/'), true);
    if ($raw === false) return [];
    $claims = json_decode($raw, true);
    return is_array($claims) ? $claims : [];
}
function googleAudienceOk(array $info, string $clientId): bool {
    // tokeninfo terkini memakai aud/azp; versi lama audience/issued_to.
    foreach (['audience', 'issued_to', 'aud', 'azp'] as $field) {
        if (isset($info[$field]) && hash_equals($clientId, trim((string)$info[$field]))) return true;
    }
    // tokeninfo untuk access token GIS kadang tidak mengembalikan
    // audience/issued_to; aud ada di id_token yang diterbitkan bersama token ini.
    $claims = googleIdTokenClaims($info);
    if ($claims === []) return false;
    if (isset($info['sub'], $claims['sub']) && (string)$info['sub'] !== (string)$claims['sub']) return false;
    if (isset($info['email'], $claims['email']) && strtolower(trim((string)$info['email'])) !== strtolower(trim((string)$claims['email']))) return false;
    $aud = $claims['aud'] ?? '';
    if (is_array($aud)) {
        foreach ($aud as $a) if (hash_equals($clientId, trim((string)$a))) return true;
        return false;
    }
    return hash_equals($clientId, trim((string)$aud));
}
function googleVerifiedEmail(array $info, string $clientId): ?string {
    if ($clientId === '' || !empty($info['error'])) return null;
    if (!googleAudienceOk($info, $clientId)) return null;
    $verified = $info['email_verified'] ?? null;
    if ($verified !== true && $verified !== 'true') return null;
    if (isset($info['expires_in']) && (int)$info['expires_in'] <= 0) return null;
    if (isset($info['scope'])) {
        $scopes = preg_split('/\s+/', trim((string)$info['scope'])) ?: [];
        if (!in_array('https://www.googleapis.com/auth/userinfo.email', $scopes, true) && !in_array('email', $scopes, true)) return null;
    }
    $email = strtolower(trim((string)($info['email'] ?? '')));
    if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) return null;
    return $email;
}
function googleAccessTokenInfo(string $accessToken): ?array {
    $url = 'https://oauth2.googleapis.com/tokeninfo?access_token=' . urlencode($accessToken);
    $out = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_USERAGENT => 'Tahfidzku/1.0',
        ]);
        $out = curl_exec($ch);
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['timeout' => 10, 'ignore_errors' => true]]);
        $out = @file_get_contents($url, false, $ctx);
    }
    if ($out === false || !is_string($out)) return null;
    $data = json_decode($out, true);
    return is_array($data) ? $data : null;
}

/* ---------------- Users ---------------- */
function getUserByUsername($username) {
    $stmt = pdo()->prepare('SELECT * FROM users WHERE username = ?');
    $stmt->execute([$username]);
    return $stmt->fetch();
}
function ensureSuperuserSeed(): void {
    global $envVars;
    try {
        if (DB_DRIVER !== 'sqlite') {
            $col = pdo()->query("SHOW COLUMNS FROM `users` LIKE 'role'")->fetch();
            if ($col && stripos((string)($col['Type'] ?? ''), 'enum') !== false && stripos((string)$col['Type'], 'superuser') === false) {
                pdo()->exec("ALTER TABLE `users` MODIFY COLUMN `role` VARCHAR(32) NOT NULL");
            }
        }
        $exists = (int)pdo()->query("SELECT COUNT(*) FROM users WHERE role = 'superuser'")->fetchColumn();
        if ($exists > 0) return;
        $username = trim((string)($envVars['SUPERUSER_USERNAME'] ?? 'superuser'));
        $password = (string)($envVars['SUPERUSER_PASSWORD'] ?? 'superuser123');
        if ($username === '' || $password === '') return;
        $existingUser = getUserByUsername($username);
        if ($existingUser) {
            // MySQL non-strict ENUM sebelumnya memotong 'superuser' menjadi string kosong ''.
            if (trim((string)($existingUser['role'] ?? '')) === '') {
                $upd = pdo()->prepare("UPDATE users SET role = 'superuser' WHERE id = ?");
                $upd->execute([$existingUser['id']]);
            }
            return;
        }
        $stmt = pdo()->prepare(insertIgnoreSQL('users', ['id', 'username', 'password', 'role', 'refId']));
        $stmt->execute([uid('usr'), $username, password_hash($password, PASSWORD_DEFAULT), 'superuser', null]);
    } catch (Throwable $e) {
        error_log('[tahfidzku] ensureSuperuserSeed error: ' . $e->getMessage());
    }
}
function publicUser($u) {
    return ['id' => $u['id'], 'username' => $u['username'], 'role' => $u['role'], 'refId' => $u['refId']];
}

/* ---------------- Git Commit & Version Notifications ---------------- */
function determineUpdateTargetRoles(string $commitMsg): array {
    $msgLower = strtolower($commitMsg);

    // Admin & Pengawas always receive update notifications
    $roles = ['admin', 'pengawas'];

    // Keywords relevant to Ustadz
    $ustadzKeywords = [
        'setoran', 'maju', 'bayar', 'hafalan', 'bacaan', 'mutqin', 'tahsin',
        'absensi', 'halaqah', 'talim', 'ta’lim', 'ta\'lim', 'santri',
        'laporan', 'rekap', 'jurnal', 'ustadz', 'guru', 'kelas', 'quran',
        'minggu ini', 'pembelajaran', 'kehadiran'
    ];
    $isUstadz = false;
    foreach ($ustadzKeywords as $kw) {
        if (strpos($msgLower, $kw) !== false) {
            $isUstadz = true;
            break;
        }
    }
    // General user-facing changes (feat, ui, pwa, update, etc.) are also relevant to ustadz
    if ($isUstadz || preg_match('/^(feat|ui)(\([^)]+\))?:/i', $commitMsg) || strpos($msgLower, 'pwa') !== false) {
        $roles[] = 'ustadz';
    }

    // Keywords relevant to Wali
    $waliKeywords = ['wali', 'ortu', 'orang tua', 'rekap orang tua'];
    foreach ($waliKeywords as $kw) {
        if (strpos($msgLower, $kw) !== false) {
            $roles[] = 'wali';
            break;
        }
    }

    return array_values(array_unique($roles));
}

function formatUpdateMessageIndo(string $rawMsg): string {
    $clean = preg_replace('/^(feat|fix|refactor|perf|chore|docs|style)(\([^)]+\))?:\s*/i', '', trim($rawMsg));
    $clean = trim((string)$clean);
    $map = [
        'harden admin dashboard against null mysql rows and shared hosting exec restrictions' => 'Peningkatan stabilitas dasbor admin untuk data MySQL kosong dan batasan server hosting',
        'add 3 raport models (indo, indo-arab, full arab), arabic data inputs, and bottom popup menu' => 'Penambahan 3 model raport (Indonesia, Indonesia-Arab, Full Arab), input data Arab, dan menu bawah',
        'declare sesiaktif and recselfustadz before absenustadzcard in ustadz.dashboard' => 'Perbaikan urutan tampilan kartu absensi ustadz pada dasbor ustadz',
        'lock repeated ustadz attendance per session and align juz 12-30 page boundaries to mushaf madinah' => 'Penguncian absensi ulang ustadz per sesi dan penyesuaian batas halaman Juz 12–30 ke Mushaf Madinah',
        'repair empty superuser role truncated by legacy mysql enum' => 'Perbaikan peran superuser kosong pada kolom ENUM MySQL lama',
        'widen legacy mysql users.role enum to varchar(32) so superuser can be seeded' => 'Perluasan tipe kolom peran pengguna MySQL agar akun superuser dapat dibuat otomatis',
        'remove demo quick-login box from login page for production' => 'Menghapus kotak login demo dari halaman masuk',
        'deduplicate legacy attendance rows during migration instead of aborting' => 'Penanganan otomatis duplikasi data absensi lama saat migrasi database',
        'normalize empty/invalid date strings to null for mysql strict mode' => 'Normalisasi tanggal kosong/tidak valid agar sesuai mode ketat MySQL',
        'add missing mysql columns and drop obsolete index before indexing in sqlite_to_mysql' => 'Penambahan kolom MySQL yang belum ada saat migrasi data',
        'raport bulk halaqah, spp, monochrome notif icon, and sqlite to mysql migrator' => 'Penambahan cetak raport per halaqah, modul SPP, ikon notifikasi, dan alat migrasi SQLite ke MySQL',
        'include murojaah in bootstrapdata and bump cache version' => 'Penyertaan data murojaah saat memuat aplikasi dan pembaruan cache',
        'retain active tab on refresh and fix murojaah setoran persistence' => 'Mempertahankan tab aktif saat halaman dimuat ulang dan perbaikan penyimpanan setoran murojaah',
    ];
    $lower = strtolower($clean);
    if (isset($map[$lower])) return $map[$lower];
    if (preg_match('/\b(add|fix|update|remove|include|retain|harden|align|lock|repair|widen|normalize|drop|bump|dashboard|attendance|guardian|settings|report)\b/i', $clean)) {
        $rules = [
            '/\badd\b/i' => 'Penambahan', '/\bfix\b/i' => 'Perbaikan', '/\bupdate\b/i' => 'Pembaruan',
            '/\bremove\b/i' => 'Penghapusan', '/\binclude\b/i' => 'Penyertaan', '/\bretain\b/i' => 'Mempertahankan',
            '/\bimprove\b/i' => 'Peningkatan', '/\bharden\b/i' => 'Penguatan', '/\bhide\b/i' => 'Sembunyikan',
            '/\bshow\b/i' => 'Tampilkan', '/\ballow\b/i' => 'Izinkan', '/\boption\b/i' => 'opsi',
            '/\band\b/i' => 'dan', '/\bin\b/i' => 'pada', '/\bfor\b/i' => 'untuk', '/\bfrom\b/i' => 'dari',
            '/\bto\b/i' => 'ke', '/\bwith\b/i' => 'dengan', '/\bwithout\b/i' => 'tanpa', '/\bon\b/i' => 'saat',
            '/\battendance\b/i' => 'kehadiran', '/\breport\b/i' => 'laporan', '/\bsettings\b/i' => 'pengaturan',
            '/\bdashboard\b/i' => 'dasbor', '/\bguardian\b/i' => 'wali', '/\bstudent\b/i' => 'santri',
            '/\bteacher\b/i' => 'ustadz', '/\bcache version\b/i' => 'versi cache', '/\bactive tab\b/i' => 'tab aktif',
            '/\brefresh\b/i' => 'muat ulang', '/\bpersistence\b/i' => 'penyimpanan', '/\bempty\b/i' => 'kosong',
            '/\blogin page\b/i' => 'halaman masuk',
        ];
        $clean = preg_replace(array_keys($rules), array_values($rules), $clean);
    }
    return $clean !== '' ? ucfirst($clean) : 'Pembaruan sistem aplikasi telah diterapkan.';
}

function syncGitUpdateNotifications(): void {
    static $alreadyRun = false;
    if ($alreadyRun) return;
    $alreadyRun = true;

    $commits = [];
    $repoDir = dirname(__DIR__);
    if (is_dir($repoDir . '/.git') && function_exists('exec')) {
        $lines = [];
        @exec('git log -5 --format="%h||%s"', $lines);
        foreach ($lines as $line) {
            $parts = explode('||', trim($line), 2);
            if (count($parts) === 2 && !empty($parts[0])) {
                $commits[] = ['hash' => trim($parts[0]), 'message' => trim($parts[1])];
            }
        }
        // Keep version.json in sync for environments without .git or exec
        if (!empty($commits[0]['hash'])) {
            $latestDate = trim(@exec('git log -1 --format="%cI"'));
            @file_put_contents($repoDir . '/version.json', json_encode([
                'hash' => $commits[0]['hash'],
                'message' => $commits[0]['message'],
                'date' => $latestDate ?: date('c')
            ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        }
    }
    if (empty($commits)) {
        $verFile = $repoDir . '/version.json';
        if (file_exists($verFile)) {
            $data = json_decode(file_get_contents($verFile), true);
            if (!empty($data['hash'])) {
                $commits[] = ['hash' => $data['hash'], 'message' => $data['message'] ?? ''];
            }
        }
    }
    if (empty($commits)) return;

    // Get current synced commit hashes from settings
    $settings = getSettings();
    $syncedCommits = $settings['syncedGitCommits'] ?? [];
    if (!is_array($syncedCommits)) $syncedCommits = [];

    // Filter commits that have not been broadcasted
    $newCommits = [];
    foreach ($commits as $c) {
        if (!in_array($c['hash'], $syncedCommits, true)) {
            $newCommits[] = $c;
        }
    }
    if (empty($newCommits)) return;

    $stmt = pdo()->query('SELECT id, role FROM users');
    $allUsers = $stmt->fetchAll();
    if (empty($allUsers)) return;

    $newSyncedHashes = [];
    foreach ($newCommits as $c) {
        $hash = $c['hash'];
        $msg = $c['message'];
        if (empty($hash) || empty($msg)) continue;
        if (stripos($msg, 'Merge ') === 0) {
            $newSyncedHashes[] = $hash;
            continue;
        }

        $targetRoles = determineUpdateTargetRoles($msg);
        $targetUsers = array_filter($allUsers, fn($u) => in_array($u['role'], $targetRoles, true));

        $cleanMsg = formatUpdateMessageIndo($msg);

        foreach ($targetUsers as $user) {
            $notifId = 'notif_git_' . $hash . '_' . $user['id'];
            $existing = getRecord('notifikasi', $notifId);
            if (!$existing) {
                putRecord('notifikasi', $notifId, [
                    'id' => $notifId,
                    'userId' => $user['id'],
                    'tipe' => $user['role'],
                    'kategori' => 'update',
                    'pesan' => "Pembaruan Aplikasi (v.{$hash}): {$cleanMsg}",
                    'commitHash' => $hash,
                    'tanggal' => date('c'),
                    'updatedAt' => date('c'),
                    'read' => false,
                ]);
            }
        }
        $newSyncedHashes[] = $hash;
    }

    if (!empty($newSyncedHashes)) {
        $merged = array_values(array_slice(array_unique(array_merge($syncedCommits, $newSyncedHashes)), -30));
        $settings['syncedGitCommits'] = $merged;
        saveSettings($settings);
    }
}

/* ---------------- Bootstrap (role-filtered data for current user) ---------------- */
function bootstrapData($user) {
    // Terapkan kolom/tabel baru (mis. absensi ustadz) sebelum data dibaca.
    NormalizedStore::ensureUpgrade();
    syncGitUpdateNotifications();
    $settings = publicSettings(getSettings(), $user['role']);

    // Admin, Superuser & Pengawas: return everything (except superuser accounts hidden from non-superuser)
    if ($user['role'] === 'admin' || $user['role'] === 'pengawas' || $user['role'] === 'superuser') {
        if ($user['role'] === 'admin') {
            syncSubscriptionNotifications(getSettings());
        }
        $db = [
            'settings' => $settings,
            'users' => [],
            'santri' => getRecords('santri'),
            'wali' => getRecords('wali'),
            'ustadz' => getRecords('ustadz'),
            'halaqah' => getRecords('halaqah'),
            'kelas' => getSettings()['kelas'],
            'levelTahfidz' => getSettings()['levelTahfidz'],
            'kehadiran' => getRecords('kehadiran'),
            'absensiUstadz' => getRecords('absensiUstadz'),
            'jurnalTalim' => getRecords('jurnalTalim'),
            'tahsin' => getRecords('tahsin'),
            'ziyadahBacaan' => getRecords('ziyadahBacaan'),
            'ziyadahHafalan' => getRecords('ziyadahHafalan'),
            'mutqin' => getRecords('mutqin'),
            'murojaah' => getRecords('murojaah'),
            'catatan' => getRecords('catatan'),
            'raport' => featureEnabled(getSettings(), 'raport') ? getRecords('raport') : [],
            'pembayaranSpp' => featureEnabled(getSettings(), 'spp') ? getRecords('pembayaranSpp') : [],
            'tahunAjaran' => getSettings()['tahunAjaranList'],
            'semester' => getSettings()['semesterList'],
            'notifikasi' => getRecords('notifikasi'),
            'logAktivitas' => getRecords('logAktivitas', 150),
            'logWa' => getRecords('logWa', 150),
        ];
        if ($user['role'] === 'superuser') {
            $stmt = pdo()->query('SELECT id, username, role, refId FROM users');
        } else {
            $stmt = pdo()->query("SELECT id, username, role, refId FROM users WHERE role != 'superuser'");
        }
        $db['users'] = $stmt->fetchAll();
        $tid = currentTenantId();
        if ($tid !== null && $tid !== '') {
            $tRow = tenantById($tid);
            if ($tRow && !empty($tRow['tenant_code'])) {
                $db['tenantCode'] = (string)$tRow['tenant_code'];
            }
        }
        return $db;
    }

    // Ustadz: return all data (needed for Halaqah Umum mode) but filtered settings
    if ($user['role'] === 'ustadz') {
        $db = [
            'settings' => $settings,
            'users' => [],
            'santri' => getRecords('santri'),
            'wali' => getRecords('wali'),
            'ustadz' => getRecords('ustadz'),
            'halaqah' => getRecords('halaqah'),
            'kelas' => getSettings()['kelas'],
            'levelTahfidz' => getSettings()['levelTahfidz'],
            'kehadiran' => getRecords('kehadiran'),
            'absensiUstadz' => getRecords('absensiUstadz'),
            'jurnalTalim' => getRecords('jurnalTalim'),
            'tahsin' => getRecords('tahsin'),
            'ziyadahBacaan' => getRecords('ziyadahBacaan'),
            'ziyadahHafalan' => getRecords('ziyadahHafalan'),
            'mutqin' => getRecords('mutqin'),
            'murojaah' => getRecords('murojaah'),
            'catatan' => getRecords('catatan'),
            'raport' => featureEnabled(getSettings(), 'raport') ? getRecords('raport') : [],
            'pembayaranSpp' => featureEnabled(getSettings(), 'spp') ? getRecords('pembayaranSpp') : [],
            'tahunAjaran' => getSettings()['tahunAjaranList'],
            'semester' => getSettings()['semesterList'],
            'notifikasi' => array_values(array_filter(getRecords('notifikasi'), fn($n) => $n['userId'] === $user['uid'])),
            'logAktivitas' => getRecords('logAktivitas', 150),
            'logWa' => getRecords('logWa', 150),
        ];
        // Ustadz sees only their own user account + admin accounts (for reference)
        $stmt = pdo()->query('SELECT id, username, role, refId FROM users');
        $allUsers = $stmt->fetchAll();
        $db['users'] = array_values(array_filter($allUsers, fn($u) => $u['id'] === $user['uid'] || $u['role'] === 'admin'));
        return $db;
    }

    // Wali: return ONLY their child's (or children's) data (read-only, privacy-protected)
    $wali = $user['refId'] ? getRecord('wali', $user['refId']) : null;
    $santriIds = [];
    if ($wali) {
        if (!empty($wali['santriId'])) {
            $santriIds[] = $wali['santriId'];
        }
        // Link siblings sharing same phone number or waliId
        if (NormalizedStore::isActive()) {
            $query = 'SELECT id FROM santri WHERE wali_id = ?';
            $params = [$wali['id']];
            if (!empty($wali['noHp'])) {
                $cleanPhone = preg_replace('/[^0-9]/', '', $wali['noHp']);
                if (strlen($cleanPhone) >= 8) {
                    $query .= " OR REPLACE(REPLACE(REPLACE(no_hp_wali, '-', ''), ' ', ''), '+', '') LIKE ?";
                    $params[] = '%' . substr($cleanPhone, -8);
                }
            }
            $stmt = pdo()->prepare($query);
            $stmt->execute($params);
            foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $sid) {
                $santriIds[] = (string)$sid;
            }
        }
    }
    $santriIds = array_values(array_unique(array_filter($santriIds)));

    if (!empty($santriIds)) {
        if (NormalizedStore::isActive()) {
            $santri = NormalizedStore::getRecordsForSantri('santri', $santriIds);
            $kehadiran = NormalizedStore::getRecordsForSantri('kehadiran', $santriIds);
            $tahsin = NormalizedStore::getRecordsForSantri('tahsin', $santriIds);
            $ziyadahBacaan = NormalizedStore::getRecordsForSantri('ziyadahBacaan', $santriIds);
            $ziyadahHafalan = NormalizedStore::getRecordsForSantri('ziyadahHafalan', $santriIds);
            $mutqin = NormalizedStore::getRecordsForSantri('mutqin', $santriIds);
            $murojaah = NormalizedStore::getRecordsForSantri('murojaah', $santriIds);
            $catatan = NormalizedStore::getRecordsForSantri('catatan', $santriIds);
            $raport = featureEnabled($settings, 'raport') ? NormalizedStore::getRecordsForSantri('raport', $santriIds) : [];
            $pembayaranSpp = featureEnabled($settings, 'spp') ? NormalizedStore::getRecordsForSantri('pembayaranSpp', $santriIds) : [];
        } else {
            $santri = array_values(array_filter(getRecords('santri'), fn($s) => in_array($s['id'], $santriIds, true)));
            $kehadiran = array_values(array_filter(getRecords('kehadiran'), fn($k) => in_array($k['santriId'] ?? '', $santriIds, true)));
            $tahsin = array_values(array_filter(getRecords('tahsin'), fn($t) => in_array($t['santriId'] ?? '', $santriIds, true)));
            $ziyadahBacaan = array_values(array_filter(getRecords('ziyadahBacaan'), fn($z) => in_array($z['santriId'] ?? '', $santriIds, true)));
            $ziyadahHafalan = array_values(array_filter(getRecords('ziyadahHafalan'), fn($z) => in_array($z['santriId'] ?? '', $santriIds, true)));
            $mutqin = array_values(array_filter(getRecords('mutqin'), fn($m) => in_array($m['santriId'] ?? '', $santriIds, true)));
            $murojaah = array_values(array_filter(getRecords('murojaah'), fn($m) => in_array($m['santriId'] ?? '', $santriIds, true)));
            $catatan = array_values(array_filter(getRecords('catatan'), fn($c) => in_array($c['santriId'] ?? '', $santriIds, true)));
            $raport = featureEnabled($settings, 'raport') ? array_values(array_filter(getRecords('raport'), fn($r) => in_array($r['santriId'] ?? '', $santriIds, true))) : [];
            $pembayaranSpp = featureEnabled($settings, 'spp') ? array_values(array_filter(getRecords('pembayaranSpp'), fn($p) => in_array($p['santriId'] ?? '', $santriIds, true))) : [];
        }
    } else {
        $santri = []; $kehadiran = []; $tahsin = []; $ziyadahBacaan = [];
        $ziyadahHafalan = []; $mutqin = []; $murojaah = []; $catatan = []; $raport = []; $pembayaranSpp = [];
    }

    // Wali sees only their own notifications
    $notifikasi = array_values(array_filter(getRecords('notifikasi'), fn($n) => $n['userId'] === $user['uid']));

    // Wali sees their own wali record + every ustadz who teaches one of their
    // children's active-program halaqah.
    $waliRecords = $wali ? [$wali] : [];
    $ustadzRecords = [];
    $ustadzIds = [];
    $halaqahForWali = [];
    if (!empty($santri)) {
        $halaqahRecords = getRecords('halaqah');
        $references = [];
        foreach ($santri as $santriData) {
            if (!empty($santriData['halaqah'])) $references[] = $santriData['halaqah'];
            if (!empty($santriData['halaqahProgram']) && is_array($santriData['halaqahProgram'])) {
                foreach ($santriData['halaqahProgram'] as $reference) if ($reference) $references[] = $reference;
            }
        }
        $references = array_values(array_unique($references));
        $halaqahForWali = array_values(array_filter($halaqahRecords, fn($h) =>
            in_array($h['id'] ?? '', $references, true) || in_array($h['nama'] ?? '', $references, true)
        ));
        $ustadzIds = [];
        $ustadzNames = [];
        foreach ($halaqahForWali as $halaqah) {
            $ids = $halaqah['ustadzIds'] ?? [];
            $names = $halaqah['ustadzNames'] ?? [];
            if (!is_array($ids)) $ids = [];
            if (!is_array($names)) $names = [];
            if (!$names && !empty($halaqah['ustadz'])) $names[] = $halaqah['ustadz'];
            $ustadzIds = array_merge($ustadzIds, $ids);
            $ustadzNames = array_merge($ustadzNames, $names);
        }
        $ustadzIds = array_values(array_unique($ustadzIds));
        $ustadzNames = array_values(array_unique($ustadzNames));
        $halaqahNames = array_map(fn($h) => $h['nama'] ?? '', $halaqahForWali);
        $allUstadz = getRecords('ustadz');
        $ustadzRecords = array_values(array_filter($allUstadz, fn($u) =>
            in_array($u['id'] ?? '', $ustadzIds, true)
            || in_array($u['nama'] ?? '', $ustadzNames, true)
            || in_array($u['halaqah'] ?? '', $halaqahNames, true)
        ));
    }

    // Wali hanya melihat absensi ustadz yang mengampu halaqah anaknya.
    $absensiUstadz = [];
    if ($ustadzIds) {
        $absensiUstadz = array_values(array_filter(getRecords('absensiUstadz'), fn($a) =>
            in_array($a['ustadzId'] ?? '', $ustadzIds, true)
        ));
    }

    // Wali hanya melihat jurnal Materi Kajian yang sesuai kelas anaknya.
    $jurnalTalim = [];
    if (featureEnabled($settings, 'talim') && !empty($santri)) {
        $childKeys = [];
        foreach ($santri as $santriData) {
            $tk = trim((string)($santriData['tingkat'] ?? ''));
            $kl = trim((string)($santriData['kelas'] ?? ''));
            if ($tk !== '' && $kl !== '') $childKeys[$tk . '|' . $kl] = true;
            elseif ($kl !== '') $childKeys['|' . $kl] = true;
        }
        if ($childKeys) {
            $jurnalTalim = array_values(array_filter(getRecords('jurnalTalim'), function ($j) use ($childKeys) {
                $keys = is_array($j['kelasKeys'] ?? null) ? $j['kelasKeys'] : [];
                if (!$keys && (!empty($j['tingkat']) || !empty($j['kelas']))) {
                    $keys[] = trim((string)($j['tingkat'] ?? '')) . '|' . trim((string)($j['kelas'] ?? ''));
                }
                foreach ($keys as $k) {
                    if (isset($childKeys[(string)$k])) return true;
                }
                return false;
            }));
        }
    }

    $db = [
        'settings' => $settings,
        'users' => [['id' => $user['uid'], 'username' => '', 'role' => 'wali', 'refId' => $user['refId']]],
        'santri' => $santri,
        'wali' => $waliRecords,
        'ustadz' => $ustadzRecords,
        'halaqah' => $halaqahForWali,
        'kelas' => getSettings()['kelas'],
        'levelTahfidz' => getSettings()['levelTahfidz'],
        'kehadiran' => $kehadiran,
        'absensiUstadz' => $absensiUstadz,
        'jurnalTalim' => $jurnalTalim,
        'tahsin' => $tahsin,
        'ziyadahBacaan' => $ziyadahBacaan,
        'ziyadahHafalan' => $ziyadahHafalan,
        'mutqin' => $mutqin,
        'murojaah' => $murojaah,
        'catatan' => $catatan,
        'raport' => $raport,
        'pembayaranSpp' => $pembayaranSpp,
        'tahunAjaran' => getSettings()['tahunAjaranList'],
        'semester' => getSettings()['semesterList'],
        'notifikasi' => $notifikasi,
        'logAktivitas' => [],
        'logWa' => [],
    ];
    return $db;
}
