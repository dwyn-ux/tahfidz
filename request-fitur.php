<?php
require_once __DIR__ . '/api/promo_catalog.php';
promoSendHtmlSecurityHeaders(true);

$features = promoFeatureCatalog();
$presets = promoPresets();
$csrfToken = promoMakeCsrfToken();

$categories = [];
foreach ($features as $f) {
    $categories[$f['category']] = true;
}
$categoryList = array_keys($categories);
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Request Fitur Custom — Tahfidzku (Rp 20rb – Rp 150rb / Bulan)</title>
  <meta name="description" content="Pilih fitur aplikasi Tahfidzku per modul sesuai kepentingan dan anggaran lembaga Anda. Tarif per fitur Rp 20.000 hingga Rp 150.000 per bulan." />
  <meta name="csrf-token" content="<?= promoEsc($csrfToken) ?>" />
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
          <span class="p-brand-sub">Kalkulator &amp; Request Fitur</span>
        </span>
      </a>

      <nav class="p-nav-links" id="p-nav-links">
        <a href="promo.php">Halaman Promosi</a>
        <a href="promo.php#fitur-lengkap">Penjelasan Fitur</a>
        <a href="request-fitur.php" class="active">Request Fitur</a>
      </nav>

      <div class="p-nav-actions">
        <a href="index.html" class="p-btn p-btn-outline">Demo Aplikasi</a>
        <a href="promo.php" class="p-btn p-btn-soft">← Kembali ke Promo</a>
        <button type="button" class="p-menu-btn" id="p-menu-btn" aria-label="Buka Menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
      </div>
    </div>
  </header>

  <!-- Page Header -->
  <section class="rf-hero">
    <div class="p-container">
      <span class="p-badge p-badge-teal" style="margin-bottom:10px">Modular Per-Fitur · Rp 20.000 – Rp 150.000 / Bulan</span>
      <h1 style="font-size:clamp(26px,3.4vw,36px);margin-bottom:8px">Request Fitur Sesuai Kebutuhan Lembaga</h1>
      <p style="color:var(--p-ink-2);max-width:780px;font-size:15px">
        Aktifkan hanya fitur yang dibutuhkan lembaga Anda. Tarif per fitur disusun sesuai tingkat kepentingan &amp; kompleksitasnya:
        <b>Kritis</b> (Rp 100rb–150rb), <b>Penting</b> (Rp 60rb–85rb), <b>Menengah</b> (Rp 40rb–55rb), dan <b>Pendukung</b> (Rp 20rb–35rb).
        Fondasi dasar (Data Santri, Ustadz, Halaqah &amp; Master Surat) sudah termasuk gratis, dan pengajuan langsung divalidasi serta disimpan ke database server.
      </p>
    </div>
  </section>

  <!-- Configurator Main Layout -->
  <main class="p-container rf-layout">
    <!-- Left Column: Filters + Feature Toggles -->
    <section>
      <div class="rf-controls">
        <div style="font-size:12.5px;font-weight:700;color:var(--p-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">
          Preset Cepat (Klik untuk Isi Otomatis)
        </div>
        <div class="rf-preset-row" id="rf-preset-row">
          <?php foreach ($presets as $p): ?>
            <button type="button" class="p-pill-btn" data-rf-preset="<?= promoEsc($p['id']) ?>"><?= promoEsc($p['name']) ?></button>
          <?php endforeach; ?>
          <button type="button" class="p-pill-btn" id="rf-clear-all" style="color:#b91c1c">Kosongkan Pilihan</button>
        </div>

        <div class="rf-filter-row">
          <input type="search" class="rf-input" id="rf-search" placeholder="Cari fitur (mis: WhatsApp, Ziyadah, SPP, Excel)..." />
          <select class="rf-select" id="rf-cat-filter">
            <option value="all">Semua Kategori</option>
            <?php foreach ($categoryList as $cat): ?>
              <option value="<?= promoEsc($cat) ?>"><?= promoEsc($cat) ?></option>
            <?php endforeach; ?>
          </select>
          <select class="rf-select" id="rf-imp-filter">
            <option value="all">Semua Kepentingan</option>
            <option value="Kritis">Kritis (100rb–150rb)</option>
            <option value="Penting">Penting (60rb–85rb)</option>
            <option value="Menengah">Menengah (40rb–55rb)</option>
            <option value="Pendukung">Pendukung (20rb–35rb)</option>
          </select>
        </div>
      </div>

      <div class="rf-feature-list" id="rf-feature-list"></div>
    </section>

    <!-- Right Column: Sticky Summary & Request Form -->
    <aside class="rf-summary-card" id="rf-summary-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <h2 style="font-size:18px">Ringkasan Request</h2>
        <span class="p-badge p-badge-teal" id="rf-selected-count">0 / <?= count($features) ?> Fitur</span>
      </div>
      <div style="font-size:12.5px;color:var(--p-muted);margin-top:4px">
        Termasuk gratis: Data Santri, Ustadz, Halaqah, Master 114 Surat &amp; Backup JSON.
      </div>

      <div class="rf-selected-list" id="rf-selected-list"></div>

      <div class="rf-total-box">
        <div style="font-size:12px;font-weight:600;color:var(--p-primary-dark)">Total Estimasi Biaya Bulanan</div>
        <div class="rf-total-val" id="rf-total-price">Rp 0</div>
        <div style="font-size:11.5px;color:var(--p-ink-2);margin-top:2px" id="rf-yearly-est"></div>
      </div>

      <form id="rf-request-form" method="post" action="api/index.php?action=feature_request_submit">
        <input type="hidden" id="rf-csrf" value="<?= promoEsc($csrfToken) ?>" />
        <!-- Honeypot anti-bot -->
        <div style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden" aria-hidden="true">
          <label for="rf-website">Website</label>
          <input type="text" id="rf-website" name="website" tabindex="-1" autocomplete="off" />
        </div>

        <div class="rf-form-group">
          <label class="rf-label" for="rf-lembaga">Nama Lembaga / Rumah Tahfidz *</label>
          <input class="rf-input" id="rf-lembaga" required maxlength="120" placeholder="Contoh: Rumah Tahfidz Al-Hikmah" />
        </div>
        <div class="rf-form-group">
          <label class="rf-label" for="rf-pic">Nama Penanggung Jawab *</label>
          <input class="rf-input" id="rf-pic" required maxlength="80" placeholder="Contoh: Ustadz Ahmad / Admin" />
        </div>
        <div class="rf-form-group">
          <label class="rf-label" for="rf-wa">No. WhatsApp Pemohon *</label>
          <input class="rf-input" id="rf-wa" type="tel" required maxlength="20" placeholder="Contoh: 0812xxxxxxxx" />
        </div>
        <div class="rf-form-group">
          <label class="rf-label" for="rf-santri">Perkiraan Jumlah Santri</label>
          <select class="rf-select" id="rf-santri">
            <option value="< 50 santri">&lt; 50 santri</option>
            <option value="50 - 150 santri" selected>50 – 150 santri</option>
            <option value="150 - 500 santri">150 – 500 santri</option>
            <option value="> 500 santri">&gt; 500 santri</option>
          </select>
        </div>
        <div class="rf-form-group">
          <label class="rf-label" for="rf-catatan">Catatan Tambahan (Opsional)</label>
          <textarea class="rf-textarea" id="rf-catatan" rows="2" maxlength="500" placeholder="Mis: butuh bantuan setup domain/WA Bridge atau import data awal..."></textarea>
        </div>
        <button type="submit" class="p-btn p-btn-primary p-btn-lg" id="rf-submit-btn" style="width:100%;margin-top:4px">
          Kirim &amp; Simpan Request →
        </button>
      </form>
    </aside>
  </main>

  <!-- Mobile Sticky Total Bar -->
  <div class="rf-mobile-bar">
    <div>
      <div style="font-size:11px;color:var(--p-muted)" id="rf-mobile-count">0 fitur terpilih</div>
      <div style="font-family:'Poppins',sans-serif;font-weight:700;font-size:16px;color:var(--p-primary-dark)" id="rf-mobile-total">Rp 0/bln</div>
    </div>
    <button type="button" class="p-btn p-btn-primary p-btn-sm" id="rf-mobile-jump">Isi Form Request ↑</button>
  </div>

  <!-- Feature Detail Modal -->
  <div class="rf-modal-backdrop" id="rf-detail-modal">
    <div class="rf-modal">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px">
        <h3 id="rf-detail-title" style="font-size:20px">Detail Fitur</h3>
        <button type="button" class="rf-remove-btn" id="rf-detail-close" aria-label="Tutup" style="font-size:22px">×</button>
      </div>
      <div id="rf-detail-meta" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"></div>
      <p id="rf-detail-desc" style="font-size:14.5px;color:var(--p-ink-2);margin-bottom:14px"></p>
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">Manfaat Utama di Aplikasi:</div>
      <ul id="rf-detail-highlights" style="list-style:none;display:grid;gap:6px;font-size:13.5px;color:var(--p-ink-2);margin-bottom:20px"></ul>
      <div style="display:flex;justify-content:flex-end;gap:10px">
        <button type="button" class="p-btn p-btn-primary" id="rf-detail-toggle">+ Pilih Fitur Ini</button>
      </div>
    </div>
  </div>

  <!-- Proposal Summary Modal -->
  <div class="rf-modal-backdrop" id="rf-proposal-modal">
    <div class="rf-modal">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:8px">
        <div>
          <span class="p-badge p-badge-pendukung" style="margin-bottom:6px" id="rf-prop-badge">Tersimpan di Database Server</span>
          <h3 style="font-size:20px">Proposal Request Fitur Tahfidzku</h3>
        </div>
        <button type="button" class="rf-remove-btn" id="rf-prop-close" aria-label="Tutup" style="font-size:22px">×</button>
      </div>
      <p style="font-size:13px;color:var(--p-muted);margin-bottom:10px">
        Request telah divalidasi oleh server PHP dan tercatat dengan kode referensi resmi. Anda juga dapat mengirim salinannya via WhatsApp atau mengunduh proposal.
      </p>

      <div class="rf-code-box" id="rf-prop-text"></div>

      <details style="margin-bottom:14px">
        <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--p-primary)">Lihat Konfigurasi JSON Modul (untuk Aktivasi Superuser)</summary>
        <div class="rf-code-box" id="rf-prop-json" style="margin-top:8px"></div>
      </details>

      <div class="rf-form-group">
        <label class="rf-label" for="rf-vendor-wa">No. WhatsApp Tujuan Pengelola/Vendor (Opsional — kosongkan untuk pilih kontak di WA)</label>
        <input class="rf-input" id="rf-vendor-wa" type="tel" placeholder="Contoh: 081234567890" />
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px">
        <button type="button" class="p-btn p-btn-outline" id="rf-copy-prop">Salin Ringkasan</button>
        <button type="button" class="p-btn p-btn-soft" id="rf-dl-prop">Unduh Proposal (.txt)</button>
        <button type="button" class="p-btn p-btn-primary" id="rf-wa-send" style="flex:1">Kirim via WhatsApp →</button>
      </div>
    </div>
  </div>

  <!-- Footer -->
  <footer class="p-footer">
    <div class="p-container p-footer-row">
      <div>
        <b style="color:#fff;font-size:15px">Tahfidzku</b>
        <div style="color:#94a3b8;font-size:12.5px;margin-top:2px">Request Fitur Modular · Rp 20.000 – Rp 150.000 / Bulan</div>
      </div>
      <div style="display:flex;gap:20px;flex-wrap:wrap">
        <a href="promo.php">Halaman Promosi</a>
        <a href="promo.php#fitur-lengkap">Semua Fitur</a>
        <a href="index.html">Demo Aplikasi</a>
      </div>
    </div>
  </footer>

  <div class="p-toast" id="p-toast"></div>

  <script type="application/json" id="promo-catalog-json"><?= promoClientDataJson() ?></script>
  <script src="assets/js/request-fitur.js?v=2"></script>
</body>
</html>
