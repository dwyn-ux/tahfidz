/* ============================================================
   Tahfidzku — Request Fitur Configurator (PHP Backend-Validated)
   ============================================================ */
(() => {
  const STORAGE_KEY = 'tahfidzku_request_features_v1';
  const catalogEl = document.getElementById('promo-catalog-json');
  let catalog = { features: [], presets: [] };
  if (catalogEl) {
    try { catalog = JSON.parse(catalogEl.textContent || '{}'); } catch (_) {}
  }
  const FEATURES = Array.isArray(catalog.features) ? catalog.features : [];
  const PRESETS = Array.isArray(catalog.presets) ? catalog.presets : [];

  let selected = new Set();
  let searchQuery = '';
  let categoryFilter = 'all';
  let importanceFilter = 'all';

  function formatRp(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function findFeature(key) {
    return FEATURES.find(f => f.key === key) || null;
  }

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function showToast(msg) {
    const t = document.getElementById('p-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 3000);
  }

  function loadInitialSelection() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) {
        saved.forEach(k => { if (findFeature(k)) selected.add(k); });
      }
    } catch (_) {}

    const params = new URLSearchParams(window.location.search);
    const presetParam = params.get('preset');
    const addParam = params.get('add');

    if (presetParam) {
      const p = PRESETS.find(x => x.id === presetParam);
      if (p) {
        selected = new Set(p.keys);
        showToast(`Preset "${p.name}" diterapkan.`);
      }
    }
    if (addParam && findFeature(addParam)) {
      selected.add(addParam);
      showToast(`"${findFeature(addParam).name}" ditambahkan ke pilihan Anda.`);
    }
    if (selected.size === 0 && !presetParam && !addParam) {
      selected = new Set(['ziyadah', 'presensi', 'portalWali']);
    }
    persistSelection();
  }

  function persistSelection() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...selected]));
    } catch (_) {}
  }

  function importanceBadgeClass(imp) {
    if (imp === 'Kritis') return 'p-badge-kritis';
    if (imp === 'Penting') return 'p-badge-penting';
    if (imp === 'Menengah') return 'p-badge-menengah';
    return 'p-badge-pendukung';
  }

  const menuBtn = document.getElementById('p-menu-btn');
  const navLinks = document.getElementById('p-nav-links');
  if (menuBtn && navLinks) {
    menuBtn.onclick = () => navLinks.classList.toggle('open');
  }

  function getSelectedFeaturesOrdered() {
    return FEATURES.filter(f => selected.has(f.key));
  }

  function getTotalMonthly() {
    return getSelectedFeaturesOrdered().reduce((sum, f) => sum + Number(f.price || 0), 0);
  }

  function renderPresets() {
    const presetBtns = document.querySelectorAll('#rf-preset-row [data-rf-preset]');
    presetBtns.forEach(btn => {
      const p = PRESETS.find(x => x.id === btn.dataset.rfPreset);
      const isExact = p && p.keys.length === selected.size && p.keys.every(k => selected.has(k));
      btn.classList.toggle('active', Boolean(isExact));
      btn.onclick = () => {
        if (!p) return;
        selected = new Set(p.keys);
        persistSelection();
        renderAll();
        showToast(`Preset "${p.name}" dipilih (${p.keys.length} fitur).`);
      };
    });

    const clearBtn = document.getElementById('rf-clear-all');
    if (clearBtn) {
      clearBtn.onclick = () => {
        selected.clear();
        persistSelection();
        renderAll();
        showToast('Pilihan fitur dikosongkan.');
      };
    }
  }

  function renderFeatureList() {
    const listEl = document.getElementById('rf-feature-list');
    if (!listEl) return;
    const q = searchQuery.trim().toLowerCase();
    const filtered = FEATURES.filter(f => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (importanceFilter !== 'all' && f.importance !== importanceFilter) return false;
      if (q) {
        const hay = (f.name + ' ' + f.tagline + ' ' + f.desc + ' ' + f.category).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<div class="rf-controls" style="text-align:center;color:var(--p-muted)">Tidak ada fitur yang cocok dengan filter pencarian Anda.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(f => {
      const on = selected.has(f.key);
      return `
        <div class="rf-item ${on ? 'selected' : ''}" data-item-key="${esc(f.key)}">
          <div class="rf-item-info">
            <div class="rf-item-head">
              <h3>${esc(f.name)}</h3>
              <span class="p-badge p-badge-slate">${esc(f.category)}</span>
              <span class="p-badge ${importanceBadgeClass(f.importance)}">Kepentingan: ${esc(f.importance)}</span>
            </div>
            <p class="rf-item-tagline">${esc(f.tagline)}</p>
            <div style="margin-top:8px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <button type="button" class="p-btn p-btn-sm p-btn-outline" data-detail-key="${esc(f.key)}">Lihat Detail Manfaat</button>
              ${f.key === 'whatsapp' && on && !selected.has('ziyadah') && !selected.has('tahsin') && !selected.has('spp')
                ? `<span style="font-size:12px;color:#b45309">Tip: Aktifkan minimal Ziyadah, Tahsin, atau SPP agar ada laporan yang dikirim WA.</span>`
                : ''}
            </div>
          </div>
          <div class="rf-item-actions">
            <div class="rf-price-tag">
              ${formatRp(f.price)}
              <small>per bulan</small>
            </div>
            <button type="button" class="rf-switch ${on ? 'on' : ''}" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="Pilih ${esc(f.name)}" data-toggle-key="${esc(f.key)}"></button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-toggle-key]').forEach(btn => {
      btn.onclick = () => toggleFeature(btn.dataset.toggleKey);
    });
    listEl.querySelectorAll('[data-detail-key]').forEach(btn => {
      btn.onclick = () => openFeatureDetail(btn.dataset.detailKey);
    });
  }

  function toggleFeature(key) {
    if (!findFeature(key)) return;
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    persistSelection();
    renderAll();
  }

  function renderSummary() {
    const picked = getSelectedFeaturesOrdered();
    const total = getTotalMonthly();

    const countEl = document.getElementById('rf-selected-count');
    const totalEl = document.getElementById('rf-total-price');
    const yearlyEl = document.getElementById('rf-yearly-est');
    const listEl = document.getElementById('rf-selected-list');
    const mobileTotalEl = document.getElementById('rf-mobile-total');
    const mobileCountEl = document.getElementById('rf-mobile-count');

    if (countEl) countEl.textContent = `${picked.length} / ${FEATURES.length} Fitur`;
    if (totalEl) totalEl.textContent = formatRp(total);
    if (yearlyEl) yearlyEl.textContent = `Estimasi 12 bulan: ${formatRp(total * 12)} (Dihitung ulang di server PHP)`;
    if (mobileTotalEl) mobileTotalEl.textContent = formatRp(total) + '/bln';
    if (mobileCountEl) mobileCountEl.textContent = `${picked.length} fitur terpilih`;

    if (listEl) {
      if (!picked.length) {
        listEl.innerHTML = `<div style="padding:14px 0;text-align:center;color:var(--p-muted);font-size:13px">Belum ada fitur yang dipilih. Nyalakan toggle fitur di sebelah kiri.</div>`;
      } else {
        listEl.innerHTML = picked.map(f => `
          <div class="rf-selected-row">
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span>
            <b style="white-space:nowrap">${formatRp(f.price)}</b>
            <button type="button" class="rf-remove-btn" title="Hapus" data-rm-key="${esc(f.key)}">×</button>
          </div>
        `).join('');
        listEl.querySelectorAll('[data-rm-key]').forEach(btn => {
          btn.onclick = () => toggleFeature(btn.dataset.rmKey);
        });
      }
    }
  }

  function renderAll() {
    renderPresets();
    renderFeatureList();
    renderSummary();
  }

  // Detail Modal
  const detailModal = document.getElementById('rf-detail-modal');
  function openFeatureDetail(key) {
    const f = findFeature(key);
    if (!f || !detailModal) return;
    const on = selected.has(f.key);
    document.getElementById('rf-detail-title').textContent = f.name;
    document.getElementById('rf-detail-meta').innerHTML = `
      <span class="p-badge p-badge-slate">${esc(f.category)}</span>
      <span class="p-badge ${importanceBadgeClass(f.importance)}">Prioritas ${esc(f.importance)}</span>
      <span class="p-badge p-badge-teal">${formatRp(f.price)} / bulan</span>
    `;
    document.getElementById('rf-detail-desc').textContent = f.desc;
    document.getElementById('rf-detail-highlights').innerHTML = (f.highlights || []).map(h => `<li>• ${esc(h)}</li>`).join('');
    const toggleBtn = document.getElementById('rf-detail-toggle');
    toggleBtn.textContent = on ? 'Hapus dari Pilihan' : '+ Pilih Fitur Ini';
    toggleBtn.className = `p-btn ${on ? 'p-btn-outline' : 'p-btn-primary'}`;
    toggleBtn.onclick = () => {
      toggleFeature(f.key);
      detailModal.classList.remove('open');
    };
    detailModal.classList.add('open');
  }

  if (detailModal) {
    document.getElementById('rf-detail-close').onclick = () => detailModal.classList.remove('open');
    detailModal.onclick = e => { if (e.target === detailModal) detailModal.classList.remove('open'); };
  }

  // Filters
  const searchEl = document.getElementById('rf-search');
  const catEl = document.getElementById('rf-cat-filter');
  const impEl = document.getElementById('rf-imp-filter');
  if (catEl) catEl.onchange = () => { categoryFilter = catEl.value; renderFeatureList(); };
  if (impEl) impEl.onchange = () => { importanceFilter = impEl.value; renderFeatureList(); };
  if (searchEl) searchEl.oninput = () => { searchQuery = searchEl.value; renderFeatureList(); };

  // Server-Validated Proposal Submission
  const reqForm = document.getElementById('rf-request-form');
  const propModal = document.getElementById('rf-proposal-modal');

  function formatServerSummaryText(req) {
    const items = Array.isArray(req.items) ? req.items : [];
    const lines = [
      '=== REQUEST FITUR RESMI TAHFIDZKU ===',
      `Kode Referensi : ${req.refCode}`,
      `Tanggal        : ${req.createdAt}`,
      `Nama Lembaga   : ${req.lembaga}`,
      `Penanggung Jwb : ${req.pic}`,
      `No. WhatsApp   : ${req.wa}`,
      `Jumlah Santri  : ${req.santri}`,
      req.catatan ? `Catatan        : ${req.catatan}` : '',
      '',
      `Modul Dipilih (${items.length} dari ${FEATURES.length} fitur):`,
      ...items.map((it, i) => `${i + 1}. ${it.name} [${it.importance}] — ${formatRp(it.price)}/bln`),
      '',
      `TOTAL TERVERIFIKASI SERVER : ${formatRp(req.totalMonthly)} / bulan`,
      '(Termasuk basis sistem: Data Santri, Ustadz, Halaqah, Master Surat & Backup)'
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (reqForm && propModal) {
    reqForm.onsubmit = async e => {
      e.preventDefault();
      const picked = getSelectedFeaturesOrdered();
      if (!picked.length) {
        showToast('Pilih minimal 1 fitur terlebih dahulu.');
        return;
      }

      const submitBtn = document.getElementById('rf-submit-btn');
      const csrfToken = (document.getElementById('rf-csrf')?.value || document.querySelector('meta[name="csrf-token"]')?.content || '');
      const payload = {
        csrfToken,
        website: document.getElementById('rf-website')?.value || '',
        lembaga: document.getElementById('rf-lembaga').value.trim(),
        pic: document.getElementById('rf-pic').value.trim(),
        wa: document.getElementById('rf-wa').value.trim(),
        santri: document.getElementById('rf-santri').value,
        catatan: document.getElementById('rf-catatan').value.trim(),
        features: picked.map(f => f.key)
      };

      if (!payload.lembaga || !payload.pic || !payload.wa) {
        showToast('Lengkapi Nama Lembaga, Penanggung Jawab, dan No. WhatsApp.');
        return;
      }

      const prevText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Memvalidasi & Menyimpan...';

      try {
        const res = await fetch('api/index.php?action=feature_request_submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok || !data.request) {
          throw new Error(data.error || `Gagal mengirim request (HTTP ${res.status})`);
        }

        const reqData = data.request;
        const summaryText = formatServerSummaryText(reqData);
        const jsonConfig = JSON.stringify(reqData.flags || {}, null, 2);
        const fullDownload = `${summaryText}\n\n--- Konfigurasi Fitur (JSON) ---\n${jsonConfig}\n`;

        document.getElementById('rf-prop-badge').textContent = `Tersimpan · ${reqData.refCode}`;
        document.getElementById('rf-prop-text').textContent = summaryText;
        document.getElementById('rf-prop-json').textContent = jsonConfig;

        document.getElementById('rf-copy-prop').onclick = async () => {
          try {
            await navigator.clipboard.writeText(summaryText);
            showToast('Ringkasan request disalin ke clipboard!');
          } catch (_) {
            showToast('Silakan salin manual dari kotak ringkasan.');
          }
        };

        document.getElementById('rf-dl-prop').onclick = () => {
          const blob = new Blob([fullDownload], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `request-${String(reqData.refCode || 'tahfidzku').toLowerCase()}.txt`;
          a.click();
          URL.revokeObjectURL(url);
          showToast('File proposal request berhasil diunduh.');
        };

        document.getElementById('rf-wa-send').onclick = () => {
          const targetRaw = (document.getElementById('rf-vendor-wa').value || '').replace(/\D/g, '');
          const normalized = targetRaw.startsWith('0') ? '62' + targetRaw.slice(1) : targetRaw;
          const base = normalized ? `https://wa.me/${normalized}` : 'https://wa.me/';
          window.open(`${base}?text=${encodeURIComponent(summaryText)}`, '_blank', 'noopener');
        };

        showToast(`Request ${reqData.refCode} berhasil disimpan ke server!`);
        propModal.classList.add('open');
      } catch (err) {
        showToast(err.message || 'Gagal mengirim request ke server.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = prevText;
      }
    };

    document.getElementById('rf-prop-close').onclick = () => propModal.classList.remove('open');
    propModal.onclick = e => { if (e.target === propModal) propModal.classList.remove('open'); };
  }

  const mobileJump = document.getElementById('rf-mobile-jump');
  if (mobileJump) {
    mobileJump.onclick = () => {
      const target = document.getElementById('rf-summary-card');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  loadInitialSelection();
  renderAll();
})();
