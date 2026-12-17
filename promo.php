<?php
require_once __DIR__ . '/api/promo_catalog.php';
promoSendHtmlSecurityHeaders(false);

$coreFeatures = promoCoreFeatures();
$features = promoFeatureCatalog();
$presets = promoPresets();
$roles = promoRoles();
$faqs = promoFaqs();

$featurePricesByKey = [];
foreach ($features as $f) {
    $featurePricesByKey[$f['key']] = $f;
}

function promoImportanceBadgeClass(string $imp): string {
    if ($imp === 'Kritis') return 'p-badge-kritis';
    if ($imp === 'Penting') return 'p-badge-penting';
    if ($imp === 'Menengah') return 'p-badge-menengah';
    return 'p-badge-pendukung';
}

function promoFeatureGroup(string $category): string {
    if ($category === 'Operasional' || $category === 'Monitoring') return 'Operasional';
    if ($category === 'Laporan' || $category === 'Keuangan') return 'Laporan';
    if ($category === 'Portal' || $category === 'Integrasi') return 'Integrasi';
    if ($category === 'Data' || $category === 'Utilitas') return 'Data';
    return $category;
}
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tahfidzku — Sistem Manajemen Tahfidz Al-Qur'an Modular</title>
  <meta name="description" content="Platform manajemen pembelajaran tahfidz Al-Qur'an untuk Rumah Tahfidz, Pesantren, TPQ &amp; Sekolah Islam. Pilih fitur sesuai kebutuhan lembaga mulai Rp 20rb - Rp 150rb/bulan per fitur." />
  <link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22><rect width=%2232%22 height=%2232%22 rx=%226%22 fill=%22%230d9488%22/><path d=%22M7 9a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H10a3 3 0 0 0-3 3V9z%22 fill=%22none%22 stroke=%22white%22 stroke-width=%222.2%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22/></svg>" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="assets/css/promo.css?v=2" />
</head>
<body>

  <!-- Navbar -->
  <header class="p-nav-wrap">
    <div class="p-container p-nav">
      <a href="promo.php" class="p-brand">
        <span class="p-brand-logo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        </span>
        <span>
          <span class="p-brand-title">Tahfidzku</span>
          <span class="p-brand-sub">Manajemen Tahfidz Al-Qur'an</span>
        </span>
      </a>

      <nav class="p-nav-links" id="p-nav-links">
        <a href="#fitur-lengkap">Semua Fitur</a>
        <a href="#peran-pengguna">4 Peran</a>
        <a href="#paket-preset">Paket &amp; Harga</a>
        <a href="#keunggulan-teknis">Teknologi</a>
        <a href="#faq">FAQ</a>
      </nav>

      <div class="p-nav-actions">
        <a href="index.html" class="p-btn p-btn-outline">Demo Aplikasi</a>
        <a href="request-fitur.php" class="p-btn p-btn-primary">
          Request Fitur <span class="p-count-pill" data-cart-count>0</span>
        </a>
        <button type="button" class="p-menu-btn" id="p-menu-btn" aria-label="Buka Menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
      </div>
    </div>
  </header>

  <!-- Hero Section -->
  <section class="p-hero">
    <div class="p-container p-hero-grid">
      <div>
        <div class="p-eyebrow">
          <span>Platform Manajemen Tahfidz Modular</span>
          <span>•</span>
          <span>Mulai Rp 20rb / Fitur</span>
        </div>
        <h1>Kelola Setoran, Absensi, SPP &amp; Laporan Wali dalam <span>Satu Aplikasi</span></h1>
        <p class="p-hero-lead">
          Dirancang khusus untuk Rumah Tahfidz, Pondok Pesantren, TPQ, dan Sekolah Islam.
          Dari pencatatan Ziyadah berbasis peta 604 halaman mushaf hingga kirim laporan otomatis ke WhatsApp orang tua — bayar hanya fitur yang lembaga Anda pakai.
        </p>
        <div class="p-hero-ctas">
          <a href="request-fitur.php" class="p-btn p-btn-primary p-btn-lg">
            Susun Fitur &amp; Cek Harga →
          </a>
          <a href="#fitur-lengkap" class="p-btn p-btn-outline p-btn-lg">
            Pelajari 17+ Fiturnya
          </a>
        </div>
        <div class="p-hero-trust">
          <span>✓ Hitung halaman penuh otomatis</span>
          <span>✓ Terintegrasi langsung database PHP</span>
          <span>✓ Harga transparan 20rb–150rb/bln per fitur</span>
        </div>
      </div>

      <!-- Interactive Mockup -->
      <div class="p-mockup-card">
        <div class="p-mockup-bar">
          <div class="p-mockup-dots"><i></i><i></i><i></i></div>
          <span>Simulasi Tampilan Tahfidzku</span>
          <span style="color:#5eead4;font-weight:600">Live Preview</span>
        </div>
        <div class="p-mockup-tabs">
          <button type="button" class="p-mockup-tab active" data-mockup-tab="mushaf">Peta Hafalan 604 Hal</button>
          <button type="button" class="p-mockup-tab" data-mockup-tab="wa">Laporan WA Wali</button>
          <button type="button" class="p-mockup-tab" data-mockup-tab="sesi">Absensi &amp; SPP</button>
        </div>
        <div class="p-mockup-body">
          <div data-mockup-panel="mushaf">
            <div class="p-mini-kpis">
              <div class="p-mini-kpi"><b>5 Juz 12 Hal</b><span>Total Ziyadah</span></div>
              <div class="p-mini-kpi"><b>94.2</b><span>Rata-rata Nilai</span></div>
              <div class="p-mini-kpi"><b>96%</b><span>Kehadiran</span></div>
            </div>
            <div style="font-size:12.5px;font-weight:600;color:var(--p-ink);margin-bottom:4px">Peta Halaman Juz 30 (Otomatis dari Ayat Setoran)</div>
            <div class="p-mushaf-grid" id="p-mushaf-demo">
              <?php for ($i = 1; $i <= 36; $i++): ?>
                <?php $cls = $i <= 21 ? 'full' : ($i <= 24 ? 'part' : ''); ?>
                <div class="p-mushaf-cell <?= $cls ?>" title="Halaman <?= 581 + $i ?>"><?= 581 + $i ?></div>
              <?php endfor; ?>
            </div>
            <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;color:var(--p-muted)">
              <span><b style="color:#10b981">■</b> Selesai 1 halaman penuh</span>
              <span><b style="color:#eab308">■</b> Disetor sebagian ayat</span>
              <span><b style="color:#94a3b8">■</b> Belum disetor</span>
            </div>
          </div>

          <div data-mockup-panel="wa" style="display:none">
            <div style="font-size:12px;color:var(--p-muted);margin-bottom:8px">Terkirim otomatis lewat WA Bridge (jeda acak 8–20 detik anti-banned):</div>
            <div class="p-wa-bubble">*INFORMASI CAPAIAN TAHFIDZ AL_QUR'AN SANTRI*
*RUMAH TAHFIDZ AL-HIKMAH*

Kepada Yth. : Bpk/Ibu Ahmad Fauzi
Nama Santri : Muhammad Zaid
Kelas       : SMP - Kelas 7A
Tanggal     : Ahad, 29 November 2026

*Laporan*
Awal             : An-Naba' : 1
Hingga           : An-Naba' : 40
Jumlah Hafalan   : 1 Halaman penuh (40 Ayat)
Nilai            : 95
Keterangan       : Lancar &amp; tajwid baik

Demikian Laporan Tahfidz Al-Qur'an kami sampaikan semoga menjadi Investasi Akhirat Keluarga kelak. Amiin</div>
          </div>

          <div data-mockup-panel="sesi" style="display:none">
            <div style="font-size:12.5px;font-weight:600;margin-bottom:10px">Pantauan Sesi Halaqah &amp; Status SPP Hari Ini</div>
            <div class="p-mini-kpis">
              <div class="p-mini-kpi"><b>Subuh</b><span>18/18 Hadir ✓</span></div>
              <div class="p-mini-kpi"><b>Ashar</b><span>17/18 Hadir ✓</span></div>
              <div class="p-mini-kpi"><b>Maghrib</b><span>Sesi Berjalan</span></div>
            </div>
            <div style="background:var(--p-bg);border:1px solid var(--p-border);border-radius:10px;padding:12px;font-size:12.5px;display:grid;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span><b>Muhammad Zaid</b> (Halaqah Abu Bakar)</span>
                <span class="p-badge p-badge-pendukung">SPP Lunas</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span><b>Aisyah Rahma</b> (Halaqah Khadijah)</span>
                <span class="p-badge p-badge-kritis">Jatuh Tempo</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span><b>Ustadz Abdullah</b> (Pengampu)</span>
                <span class="p-badge p-badge-teal">Sudah Absen 04:42</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Stats Strip -->
  <section class="p-stats-strip">
    <div class="p-container p-stats-grid">
      <div class="p-stat-item">
        <div class="p-stat-ico"><?= count($features) ?></div>
        <div><b>Modul Modular</b><span>Aktifkan sesuai kebutuhan</span></div>
      </div>
      <div class="p-stat-item">
        <div class="p-stat-ico">604</div>
        <div><b>Peta Halaman Mushaf</b><span>Konversi ayat ↔ halaman ↔ juz</span></div>
      </div>
      <div class="p-stat-item">
        <div class="p-stat-ico">4</div>
        <div><b>Peran Terpadu</b><span>Admin, Ustadz, Wali &amp; Pengawas</span></div>
      </div>
      <div class="p-stat-item">
        <div class="p-stat-ico">20k</div>
        <div><b>Mulai 20rb–150rb/bln</b><span>Harga adil berdasar kepentingan</span></div>
      </div>
    </div>
  </section>

  <!-- Core Basis Section -->
  <section class="p-section">
    <div class="p-container">
      <div class="p-section-head">
        <span class="p-badge p-badge-teal">Fondasi Sistem</span>
        <h2>Basis Data Lembaga Sudah Termasuk Otomatis</h2>
        <p>Cukup pilih minimal satu modul berbayar di halaman Request Fitur, seluruh fondasi manajemen utama di bawah ini langsung siap digunakan tanpa biaya tambahan.</p>
      </div>
      <div class="p-core-grid">
        <?php foreach ($coreFeatures as $core): ?>
          <div class="p-core-card">
            <span class="p-badge p-badge-teal" style="margin-bottom:8px">Termasuk Basis Sistem</span>
            <h4><?= promoEsc($core['title']) ?></h4>
            <p><?= promoEsc($core['desc']) ?></p>
          </div>
        <?php endforeach; ?>
      </div>
    </div>
  </section>

  <!-- Complete 17 Features Section (SSR PHP) -->
  <section class="p-section p-section-alt" id="fitur-lengkap">
    <div class="p-container">
      <div class="p-section-head">
        <span class="p-badge p-badge-teal">Katalog Fitur Lengkap</span>
        <h2>Semua Fitur Tahfidzku &amp; Tarif Modular Per Bulan</h2>
        <p>Setiap fitur memiliki bobot harga antara <b>Rp 20.000</b> hingga <b>Rp 150.000/bulan</b> tergantung tingkat kepentingan dan kompleksitas operasionalnya. Klik tombol pilih untuk langsung menyusun paket Anda.</p>
      </div>

      <div class="p-filter-bar" id="p-feature-filters">
        <button type="button" class="p-pill-btn active" data-fgroup="all">Semua Fitur (<?= count($features) ?>)</button>
        <button type="button" class="p-pill-btn" data-fgroup="Program">Program Hafalan</button>
        <button type="button" class="p-pill-btn" data-fgroup="Operasional">Operasional &amp; Monitoring</button>
        <button type="button" class="p-pill-btn" data-fgroup="Laporan">Laporan &amp; Keuangan</button>
        <button type="button" class="p-pill-btn" data-fgroup="Integrasi">Portal &amp; Integrasi</button>
        <button type="button" class="p-pill-btn" data-fgroup="Data">Data &amp; Utilitas</button>
      </div>

      <div class="p-features-grid" id="p-features-grid">
        <?php foreach ($features as $f): ?>
          <?php $grp = promoFeatureGroup($f['category']); ?>
          <article class="p-feat-card" data-feat-group="<?= promoEsc($grp) ?>" data-feat-key="<?= promoEsc($f['key']) ?>">
            <div>
              <div class="p-feat-top">
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <span class="p-badge p-badge-slate"><?= promoEsc($f['category']) ?></span>
                  <span class="p-badge <?= promoImportanceBadgeClass($f['importance']) ?>">Prioritas <?= promoEsc($f['importance']) ?></span>
                </div>
                <div class="p-feat-price"><?= promoEsc(promoFormatRp((int)$f['price'])) ?><small>/bln</small></div>
              </div>
              <h3><?= promoEsc($f['name']) ?></h3>
              <p class="p-feat-desc"><?= promoEsc($f['desc']) ?></p>
              <ul class="p-feat-list">
                <?php foreach ($f['highlights'] as $hl): ?>
                  <li>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    <span><?= promoEsc($hl) ?></span>
                  </li>
                <?php endforeach; ?>
              </ul>
            </div>
            <div class="p-feat-foot">
              <button type="button" class="p-btn p-btn-sm p-btn-outline" data-pick-key="<?= promoEsc($f['key']) ?>" data-pick-name="<?= promoEsc($f['name']) ?>">+ Pilih Fitur Ini</button>
              <a class="p-btn p-btn-sm p-btn-primary" href="request-fitur.php?add=<?= urlencode($f['key']) ?>">Atur Harga →</a>
            </div>
          </article>
        <?php endforeach; ?>
      </div>
    </div>
  </section>

  <!-- 4 Roles Showcase -->
  <section class="p-section" id="peran-pengguna">
    <div class="p-container">
      <div class="p-section-head">
        <span class="p-badge p-badge-teal">Multi-Role Workflow</span>
        <h2>Nyaman Dipakai Semua Pihak di Lembaga</h2>
        <p>Setiap akun otomatis diarahkan ke tampilan dan menu yang relevan dengan tugasnya — tidak membingungkan ustadz maupun wali santri.</p>
      </div>
      <div class="p-filter-bar" id="p-role-tabs">
        <?php foreach ($roles as $idx => $r): ?>
          <button type="button" class="p-pill-btn <?= $idx === 0 ? 'active' : '' ?>" data-role-id="<?= promoEsc($r['id']) ?>"><?= promoEsc($r['name']) ?></button>
        <?php endforeach; ?>
      </div>
      <?php $firstRole = $roles[0]; ?>
      <div class="p-role-panel" id="p-role-panel">
        <div>
          <span class="p-badge p-badge-teal" style="margin-bottom:10px"><?= promoEsc($firstRole['badge']) ?></span>
          <h3 style="font-size:24px;margin-bottom:10px"><?= promoEsc($firstRole['name']) ?></h3>
          <p style="color:var(--p-ink-2);font-size:15px;margin-bottom:18px"><?= promoEsc($firstRole['summary']) ?></p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <a href="request-fitur.php" class="p-btn p-btn-primary">Pilih Modul untuk <?= promoEsc($firstRole['name']) ?></a>
            <a href="index.html" class="p-btn p-btn-outline">Coba Login Demo</a>
          </div>
        </div>
        <ul class="p-role-caps">
          <?php foreach ($firstRole['capabilities'] as $cap): ?>
            <li>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              <span><?= promoEsc($cap) ?></span>
            </li>
          <?php endforeach; ?>
        </ul>
      </div>
    </div>
  </section>

  <!-- Preset Packages -->
  <section class="p-section p-section-alt" id="paket-preset">
    <div class="p-container">
      <div class="p-section-head">
        <span class="p-badge p-badge-teal">Contoh Kombinasi Paket</span>
        <h2>Bingung Memilih? Mulai dari Rekomendasi Paket Ini</h2>
        <p>Anda tetap bisa menambah atau mencopot fitur satu per satu di halaman Request Fitur agar pas dengan anggaran lembaga.</p>
      </div>
      <div class="p-presets-grid">
        <?php foreach ($presets as $p): ?>
          <?php
            $calc = promoCalculateFeatures($p['keys']);
            $previewNames = array_slice(array_map(fn($it) => $it['name'], $calc['items']), 0, 4);
            $extraCount = max(0, count($calc['items']) - count($previewNames));
          ?>
          <div class="p-preset-card <?= $p['id'] === 'pro' ? 'featured' : '' ?>">
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
                <span class="p-badge <?= $p['id'] === 'pro' ? 'p-badge-teal' : 'p-badge-slate' ?>"><?= promoEsc($p['badge']) ?></span>
                <span style="font-size:12px;color:var(--p-muted);font-weight:600"><?= count($calc['items']) ?> Fitur</span>
              </div>
              <h3 style="font-size:18px;margin-bottom:6px"><?= promoEsc($p['name']) ?></h3>
              <p style="font-size:13px;color:var(--p-muted);margin-bottom:14px"><?= promoEsc($p['desc']) ?></p>
              <div class="p-preset-price"><?= promoEsc(promoFormatRp($calc['totalMonthly'])) ?><small>/bulan</small></div>
              <ul class="p-feat-list" style="margin-top:14px">
                <?php foreach ($previewNames as $pn): ?>
                  <li>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    <span><?= promoEsc($pn) ?></span>
                  </li>
                <?php endforeach; ?>
                <?php if ($extraCount > 0): ?>
                  <li style="color:var(--p-primary);font-weight:600">+ <?= $extraCount ?> fitur lainnya termasuk</li>
                <?php endif; ?>
              </ul>
            </div>
            <a href="request-fitur.php?preset=<?= urlencode($p['id']) ?>" class="p-btn <?= $p['id'] === 'pro' ? 'p-btn-primary' : 'p-btn-outline' ?>" style="width:100%">
              Sesuaikan Paket Ini →
            </a>
          </div>
        <?php endforeach; ?>
      </div>
    </div>
  </section>

  <!-- Technical Highlights -->
  <section class="p-section" id="keunggulan-teknis">
    <div class="p-container">
      <div class="p-section-head">
        <span class="p-badge p-badge-teal">Arsitektur &amp; Keamanan</span>
        <h2>Standar Production: Aman di Server PHP, Ringan di HP</h2>
        <p>Dibangun agar aman dari manipulasi klien dan mudah di-deploy di shared hosting cPanel maupun VPS mandiri.</p>
      </div>
      <div class="p-core-grid">
        <div class="p-core-card">
          <h4>Validasi Harga &amp; CSRF Server-Side</h4>
          <p>Seluruh perhitungan tarif request fitur divalidasi di backend PHP dengan token HMAC-SHA256, rate limiter IP, dan PDO prepared statement.</p>
        </div>
        <div class="p-core-card">
          <h4>Anti-Banned WhatsApp Queue</h4>
          <p>Pengiriman pesan WA Bridge memakai antrian dengan jeda acak 8–20 detik serta penanda periode di database agar rekap tidak pernah terkirim dobel.</p>
        </div>
        <div class="p-core-card">
          <h4>Keamanan JWT, CSP &amp; Rate Limiter</h4>
          <p>Autentikasi token HMAC-SHA256 stateless, password terenkripsi bcrypt, header keamanan CSP/nosniff/X-Frame-Options, dan kunci WA Bridge terisolasi di server.</p>
        </div>
        <div class="p-core-card">
          <h4>Installable PWA &amp; Backup JSON</h4>
          <p>Bisa dipasang di HP layaknya aplikasi native, berjalan mulus di PHP 8 PDO (MySQL/SQLite), serta mendukung backup database penuh kapan saja.</p>
        </div>
      </div>
    </div>
  </section>

  <!-- FAQ -->
  <section class="p-section p-section-alt" id="faq">
    <div class="p-container">
      <div class="p-section-head">
        <span class="p-badge p-badge-teal">Pertanyaan Umum</span>
        <h2>Yang Sering Ditanyakan Pengelola Lembaga</h2>
      </div>
      <div class="p-faq-list" id="p-faq-list">
        <?php foreach ($faqs as $idx => $faq): ?>
          <div class="p-faq-item <?= $idx === 0 ? 'open' : '' ?>">
            <button type="button" class="p-faq-q">
              <span><?= promoEsc($faq['q']) ?></span>
              <span style="font-size:18px;font-weight:400"><?= $idx === 0 ? '−' : '+' ?></span>
            </button>
            <div class="p-faq-a"><?= promoEsc($faq['a']) ?></div>
          </div>
        <?php endforeach; ?>
      </div>
    </div>
  </section>

  <!-- Bottom CTA -->
  <section class="p-section">
    <div class="p-container">
      <div class="p-cta-box">
        <div>
          <h2>Siap Merakit Paket Tahfidzku untuk Lembaga Anda?</h2>
          <p>Pilih fitur yang benar-benar dibutuhkan mulai Rp 20.000/bulan, simpan request resmi ke sistem, dan terima kode referensi aktivasi.</p>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <a href="request-fitur.php" class="p-btn p-btn-lg" style="background:#fff;color:#0f766e">Buka Halaman Request Fitur →</a>
          <a href="index.html" class="p-btn p-btn-lg" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.35)">Coba Demo App</a>
        </div>
      </div>
    </div>
  </section>

  <!-- Footer -->
  <footer class="p-footer">
    <div class="p-container p-footer-row">
      <div>
        <b style="color:#fff;font-size:15px">Tahfidzku</b>
        <div style="color:#94a3b8;font-size:12.5px;margin-top:2px">Sistem Informasi Manajemen Pembelajaran Tahfidz Al-Qur'an</div>
      </div>
      <div style="display:flex;gap:20px;flex-wrap:wrap">
        <a href="promo.php">Beranda Promosi</a>
        <a href="request-fitur.php">Request Fitur (20rb–150rb)</a>
        <a href="index.html">Login Aplikasi</a>
        <a href="index.html#quran">Mushaf Al-Qur'an</a>
      </div>
    </div>
  </footer>

  <div class="p-toast" id="p-toast"></div>

  <script type="application/json" id="promo-catalog-json"><?= promoClientDataJson() ?></script>
  <script src="assets/js/promo.js?v=2"></script>
</body>
</html>
