/* ============================================================
   Tahfidzku — UI helpers (modal, toast, format)
   ============================================================ */
const UI = (() => {
  const modalStack = [];
  let ignoreNextModalPop = false;

  // Hardware/browser Back closes the top-most form first. Without this,
  // Android can leave the app while an input modal is still open.
  window.addEventListener('popstate', () => {
    if (ignoreNextModalPop) { ignoreNextModalPop = false; return; }
    const top = modalStack[modalStack.length - 1];
    if (top) top.close(true);
  });

  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function safeUrl(s) {
    const v = String(s == null ? '' : s).trim();
    if (!v) return '';
    return /^(https?:|data:image\/|\/|\.\/|\.\.\/|uploads\/)/i.test(v) ? v : '';
  }
  function fmtDate(iso) {
    if (!iso) return '-';
    const d = new Date(iso.length <= 10 ? iso : iso);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function toast(msg, type = 'success') {
    const root = document.getElementById('toast-root');
    const t = el(`<div class="toast ${type}">${type === 'success' ? '' : type === 'error' ? '' : ''} <span>${esc(msg)}</span></div>`);
    root.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateX(40px)'; setTimeout(() => t.remove(), 250); }, 2800);
  }

  /* Modal: openModal({title, sub, bodyHTML, actions:[{label,cls,onClick}]}) */
  function openModal(opts) {
    const root = document.getElementById('modal-root');
    const overlay = el(`<div class="modal-overlay"></div>`);
    const modal = el(`<div class="modal ${opts.cls || ''}"></div>`);
    modal.innerHTML = `
      <h3>${esc(opts.title || '')}</h3>
      ${opts.sub ? `<div class="modal-sub">${esc(opts.sub)}</div>` : ''}
      <div class="modal-body">${opts.bodyHTML || ''}</div>
      <div class="modal-actions"></div>`;
    const actions = modal.querySelector('.modal-actions');
    (opts.actions || []).forEach(a => {
      const btn = el(`<button class="clay-btn ${a.cls || ''}">${esc(a.label)}</button>`);
      // Handler simpan biasanya asynchronous. Tanpa pengunci, beberapa tap
      // sebelum respons server selesai menjalankan handler yang sama berulang
      // kali dan dapat membuat data ganda.
      let actionPending = false;
      btn.onclick = () => {
        if (actionPending || !a.onClick) return;
        let result;
        try {
          result = a.onClick(modal, close);
        } catch (err) {
          console.error('Modal action failed:', err);
          toast('Terjadi kesalahan. Silakan coba lagi.', 'error');
          return;
        }
        if (!result || typeof result.then !== 'function') return;

        actionPending = true;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        Promise.resolve(result).catch(err => {
          console.error('Modal action failed:', err);
          toast('Terjadi kesalahan. Silakan coba lagi.', 'error');
        }).finally(() => {
          actionPending = false;
          // Modal mungkin telah ditutup setelah penyimpanan berhasil.
          if (btn.isConnected) {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
          }
        });
      };
      actions.appendChild(btn);
    });
    overlay.appendChild(modal);
    overlay.onclick = (e) => { if (e.target === overlay && opts.dismissable !== false) close(); };
    root.appendChild(overlay);
    const modalId = 'modal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    window.history.pushState(Object.assign({}, window.history.state || {}, { tahfidzModal: modalId }), '', window.location.href);
    let closed = false;
    function close(fromHistory = false) {
      if (closed) return;
      closed = true;
      overlay.remove();
      const index = modalStack.findIndex(item => item.id === modalId);
      if (index !== -1) modalStack.splice(index, 1);
      if (!fromHistory && window.history.state?.tahfidzModal === modalId) {
        ignoreNextModalPop = true;
        window.history.back();
      }
    }
    modalStack.push({ id: modalId, close });
    return { modal, close };
  }

  function openKitabViewer(opts) {
    const rawUrl = opts.url || '';
    let finalUrl = safeUrl(rawUrl);
    if (!finalUrl && rawUrl && !rawUrl.includes(':')) {
      finalUrl = rawUrl;
    }
    const title = opts.title || 'Kitab';
    const sub = opts.sub || '';

    // Popup Fullscreen (layar penuh) dengan tombol ✕ di pojok kanan atas
    const overlay = el(`
      <div class="kitab-fullscreen-overlay" role="dialog" aria-modal="true" style="position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.88);backdrop-filter:blur(6px);display:flex;flex-direction:column;animation:fadeIn .2s ease">
        <div class="kitab-fullscreen-header" style="background:var(--card);padding:10px 18px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);box-shadow:0 3px 12px rgba(0,0,0,0.08);flex-shrink:0;gap:12px">
          <div class="row center" style="gap:10px;min-width:0;flex:1">
            <span style="font-size:24px;flex-shrink:0">📖</span>
            <div style="min-width:0">
              <div style="font-weight:700;font-size:16px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div>
              ${sub ? `<div class="muted" style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div>` : ''}
            </div>
          </div>
          <div class="row center" style="gap:10px;flex-shrink:0">
            <a href="${esc(finalUrl)}" target="_blank" rel="noopener noreferrer" class="clay-btn sm ghost" style="text-decoration:none;display:inline-flex;align-items:center;gap:6px;font-size:13px">
              ⤢ Tab Baru
            </a>
            <button class="clay-btn sm ghost btn-kitab-close" type="button" aria-label="Tutup Kitab" style="font-size:20px;font-weight:bold;width:38px;height:38px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;color:var(--text);border:1px solid var(--border);background:var(--bg);cursor:pointer" title="Tutup Kitab (Esc)">
              ✕
            </button>
          </div>
        </div>
        <div class="kitab-fullscreen-body" style="flex:1;width:100%;height:100%;position:relative;background:#323639;overflow:hidden">
          <object data="${esc(finalUrl)}#toolbar=1&navpanes=1" type="application/pdf" style="width:100%;height:100%;border:none;display:block">
            <iframe src="${esc(finalUrl)}" style="width:100%;height:100%;border:none;display:block" title="${esc(title)}">
              <div style="padding:40px 20px;text-align:center;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%">
                <div style="font-size:40px;margin-bottom:12px">📖</div>
                <div style="font-size:18px;font-weight:600;margin-bottom:8px">Pembaca PDF Digital</div>
                <div style="font-size:14px;color:#cbd5e1;max-width:420px;margin-bottom:20px;line-height:1.6">
                  Perangkat Anda memerlukan penampil PDF langsung atau dapat dibuka di tab baru.
                </div>
                <a href="${esc(finalUrl)}" target="_blank" class="clay-btn primary" style="text-decoration:none;font-size:15px;padding:12px 24px">
                  Buka File Kitab PDF ↗
                </a>
              </div>
            </iframe>
          </object>
        </div>
      </div>`);

    document.body.appendChild(overlay);

    const modalId = 'kitab_' + Date.now();
    window.history.pushState(Object.assign({}, window.history.state || {}, { tahfidzModal: modalId }), '', window.location.href);

    let closed = false;
    function closeViewer(fromHistory = false) {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKeyDown);
      overlay.style.opacity = '0';
      overlay.style.transition = 'opacity .18s ease';
      setTimeout(() => overlay.remove(), 180);
      const index = modalStack.findIndex(item => item.id === modalId);
      if (index !== -1) modalStack.splice(index, 1);
      if (!fromHistory && window.history.state?.tahfidzModal === modalId) {
        ignoreNextModalPop = true;
        window.history.back();
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') closeViewer();
    }
    window.addEventListener('keydown', onKeyDown);

    overlay.querySelector('.btn-kitab-close').onclick = () => closeViewer();
    modalStack.push({ id: modalId, close: () => closeViewer(true) });

    return { close: closeViewer };
  }

  function closeModal() {
    const top = modalStack[modalStack.length - 1];
    if (top) top.close();
  }

  function confirmDialog(title, msg, onYes) {
    openModal({
      title, sub: msg,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Ya, Lanjut', cls: 'danger', onClick: (m, c) => { c(); onYes && onYes(); } }
      ]
    });
  }

  /* Simple form field builder */
  function field(label, inputHTML) {
    return `<label class="field-label">${esc(label)}</label>${inputHTML}`;
  }

  function optionsFromList(list, valField, labelField, selected) {
    return list.map(it => `<option value="${esc(it[valField])}" ${it[valField] == selected ? 'selected' : ''}>${esc(it[labelField])}</option>`).join('');
  }

  function surahOptions(selected) {
    return SURAHS.map(s => `<option value="${s.n}" ${Number(s.n) === Number(selected) ? 'selected' : ''}>${s.n}. ${esc(s.latin)}</option>`).join('');
  }

  function surahDatalistId() { return 'dl-surah'; }

  function surahDatalistHTML() {
    return `<datalist id="dl-surah">${SURAHS.map(s => `<option value="${s.n}. ${s.latin}">${s.n}. ${s.latin} (${s.arab})</option>`).join('')}</datalist>`;
  }

  function readImageDataUrl(file, maxW = 420, maxH = 220) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//i.test(file.type || '')) {
        reject(new Error('Pilih file gambar (PNG/JPG/WebP)'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.onload = () => {
        const raw = String(reader.result || '');
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width || maxW;
          const h = img.naturalHeight || img.height || maxH;
          const ratio = Math.min(1, maxW / Math.max(1, w), maxH / Math.max(1, h));
          const cw = Math.max(1, Math.round(w * ratio));
          const ch = Math.max(1, Math.round(h * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, cw, ch);
          try { resolve(canvas.toDataURL('image/png')); }
          catch (e) { resolve(raw); }
        };
        img.onerror = () => resolve(raw);
        img.src = raw;
      };
      reader.readAsDataURL(file);
    });
  }

  let ftState = { init: false, visible: false, open: false, from: 'id', to: 'ar', lastEl: null, btn: null, panel: null };

  function offlineTranslateFallback(text, from, to) {
    if (from === 'id' && to === 'ar') {
      const dict = {
        'sangat baik': 'ممتاز جدًا', 'baik sekali': 'ممتاز', 'baik': 'جيد', 'cukup': 'مقبول',
        'perlu bimbingan': 'يحتاج إلى التوجيه', 'mudir': 'مدير المؤسسة', 'kepala lembaga': 'مدير المؤسسة',
        'rumah tahfidz': 'دار التحفيظ', 'pondok pesantren': 'معهد', 'pertahankan': 'حافظ على هذا المستوى',
        'lancar': 'فصيح ومتقن', 'hafalan lancar': 'حفظ متقن وسلس', 'tingkatkan': 'طور مستواك'
      };
      const key = text.trim().toLowerCase();
      if (dict[key]) return dict[key];
      const dig = [['sy', 'ش'], ['kh', 'خ'], ['sh', 'ص'], ['dz', 'ذ'], ['ts', 'ث'], ['th', 'ط'], ['dh', 'ض'], ['gh', 'غ'], ['ng', 'نغ'], ['ny', 'ني']];
      const mono = {
        a: 'ا', b: 'ب', c: 'ج', d: 'د', e: 'ي', f: 'ف', g: 'غ', h: 'ه', i: 'ي', j: 'ج',
        k: 'ك', l: 'ل', m: 'م', n: 'ن', o: 'و', p: 'ف', q: 'ق', r: 'ر', s: 'س', t: 'ت',
        u: 'و', v: 'ف', w: 'و', x: 'كس', y: 'ي', z: 'ز'
      };
      return text.split(/(\s+)/).map(tok => {
        if (!tok.trim()) return tok;
        const low = tok.toLowerCase();
        if (dict[low]) return dict[low];
        if (low === 'muhammad') return 'محمد';
        if (low === 'ahmad') return 'أحمد';
        if (low === 'abdullah') return 'عبد الله';
        if (low === 'aisyah') return 'عائشة';
        if (low === 'fatimah') return 'فاطمة';
        let w = low.replace(/^al[-\s]?/, 'ال');
        dig.forEach(([lat, ar]) => { w = w.split(lat).join(ar); });
        return [...w].map(ch => mono[ch] || ch).join('');
      }).join('');
    }
    return '';
  }

  function isTrackableEditable(node) {
    if (!node || !node.matches || node.disabled || node.readOnly) return false;
    if (ftState.panel && ftState.panel.contains(node)) return false;
    if (node.tagName === 'TEXTAREA') return true;
    if (node.tagName === 'INPUT') {
      const t = (node.type || 'text').toLowerCase();
      return ['text', 'search', ''].includes(t);
    }
    return false;
  }

  function ensureFloatingTranslator() {
    if (ftState.init || typeof document === 'undefined' || !document.body) return;
    ftState.init = true;

    const btn = el(`<button type="button" class="floating-tr-btn hidden" id="floating-translate-btn" title="Terjemah Cepat Indonesia ↔ Arab" aria-label="Buka Terjemah Cepat">
      <span style="font-family:'Amiri',serif;font-size:17px;line-height:1">ع</span>
      <span>Terjemah</span>
    </button>`);
    const panel = el(`<div class="floating-tr-panel hidden" id="floating-translate-panel" role="dialog" aria-label="Terjemah Cepat">
      <div class="floating-tr-hdr">
        <div style="font-weight:700;font-size:13.5px" id="ft-dir-title">Indonesia → Arab</div>
        <div class="row center" style="gap:6px">
          <button type="button" class="clay-btn sm ghost" id="ft-swap" style="background:rgba(255,255,255,.18);color:#fff;border:0;padding:4px 8px;font-size:11.5px">⇄ Tukar</button>
          <button type="button" class="clay-btn sm ghost" id="ft-close" style="background:transparent;color:#fff;border:0;padding:2px 8px;font-size:16px">×</button>
        </div>
      </div>
      <div class="floating-tr-body">
        <div class="row center" style="justify-content:space-between;gap:6px">
          <span class="muted" style="font-size:11.5px;font-weight:600" id="ft-src-lbl">Teks Indonesia</span>
          <button type="button" class="clay-btn sm ghost" id="ft-pull" style="padding:3px 8px;font-size:11.5px">Ambil dari Kolom</button>
        </div>
        <textarea class="clay-textarea" id="ft-src" rows="2" placeholder="Ketik kata, nama santri, atau catatan raport..."></textarea>
        <div class="floating-tr-actions">
          <button type="button" class="clay-btn sm primary" id="ft-go">Terjemahkan</button>
          <span class="muted" id="ft-status" style="font-size:11px"></span>
        </div>
        <span class="muted" style="font-size:11.5px;font-weight:600" id="ft-out-lbl">Hasil Arab</span>
        <textarea class="clay-textarea floating-tr-out" id="ft-out" dir="rtl" rows="2" readonly placeholder="Hasil terjemahan tampil di sini..."></textarea>
        <div class="floating-tr-actions">
          <button type="button" class="clay-btn sm ghost" id="ft-copy">Salin</button>
          <button type="button" class="clay-btn sm secondary" id="ft-paste">Tempel ke Kolom Aktif</button>
        </div>
      </div>
    </div>`);

    document.body.appendChild(btn);
    document.body.appendChild(panel);
    ftState.btn = btn;
    ftState.panel = panel;

    document.addEventListener('focusin', (e) => {
      if (isTrackableEditable(e.target)) ftState.lastEl = e.target;
    });

    const srcEl = panel.querySelector('#ft-src');
    const outEl = panel.querySelector('#ft-out');
    const dirTitle = panel.querySelector('#ft-dir-title');
    const srcLbl = panel.querySelector('#ft-src-lbl');
    const outLbl = panel.querySelector('#ft-out-lbl');
    const statusEl = panel.querySelector('#ft-status');
    const goBtn = panel.querySelector('#ft-go');

    const syncDirectionUI = () => {
      const idToAr = ftState.from === 'id';
      dirTitle.textContent = idToAr ? 'Indonesia → Arab' : 'Arab → Indonesia';
      srcLbl.textContent = idToAr ? 'Teks Indonesia' : 'Teks Arab';
      outLbl.textContent = idToAr ? 'Hasil Arab' : 'Hasil Indonesia';
      srcEl.dir = idToAr ? 'ltr' : 'rtl';
      outEl.dir = idToAr ? 'rtl' : 'ltr';
      outEl.style.fontFamily = idToAr ? "'Amiri', serif" : 'inherit';
      outEl.style.fontSize = idToAr ? '16px' : '13.5px';
    };

    const runTranslate = async () => {
      const txt = srcEl.value.trim();
      if (!txt) { toast('Ketik teks yang ingin diterjemahkan', 'error'); srcEl.focus(); return; }
      goBtn.disabled = true;
      goBtn.textContent = 'Menerjemahkan...';
      statusEl.textContent = '';
      try {
        if (typeof Store !== 'undefined' && typeof Store.api === 'function') {
          const res = await Store.api('translate', 'POST', { text: txt, from: ftState.from, to: ftState.to });
          if (res && res.translatedText) {
            outEl.value = res.translatedText;
            statusEl.textContent = res.engine === 'mymemory' ? 'MyMemory' : 'Google Translate';
            return;
          }
        }
        throw new Error('offline');
      } catch (_) {
        const fb = offlineTranslateFallback(txt, ftState.from, ftState.to);
        if (fb) {
          outEl.value = fb;
          statusEl.textContent = 'Mode offline (transliterasi/kamus)';
        } else {
          toast('Terjemah online membutuhkan koneksi internet', 'error');
        }
      } finally {
        goBtn.disabled = false;
        goBtn.textContent = 'Terjemahkan';
      }
    };

    btn.onclick = () => {
      ftState.open = !ftState.open;
      panel.classList.toggle('hidden', !ftState.open);
      if (ftState.open) {
        if (!srcEl.value.trim() && ftState.lastEl && ftState.lastEl.isConnected && ftState.lastEl.value) {
          srcEl.value = ftState.lastEl.value;
        }
        srcEl.focus();
      }
    };
    panel.querySelector('#ft-close').onclick = () => {
      ftState.open = false;
      panel.classList.add('hidden');
    };
    panel.querySelector('#ft-swap').onclick = () => {
      const prevFrom = ftState.from;
      ftState.from = ftState.to;
      ftState.to = prevFrom;
      if (outEl.value.trim()) {
        srcEl.value = outEl.value.trim();
        outEl.value = '';
      }
      statusEl.textContent = '';
      syncDirectionUI();
    };
    panel.querySelector('#ft-pull').onclick = () => {
      const target = ftState.lastEl;
      if (!target || !target.isConnected) {
        toast('Klik dulu salah satu kolom input, lalu tekan Ambil', 'info');
        return;
      }
      srcEl.value = target.value || '';
      srcEl.focus();
    };
    goBtn.onclick = runTranslate;
    srcEl.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runTranslate();
      }
    };
    panel.querySelector('#ft-copy').onclick = async () => {
      const val = outEl.value.trim();
      if (!val) { toast('Belum ada hasil terjemahan', 'info'); return; }
      try {
        await navigator.clipboard.writeText(val);
        toast('Terjemahan disalin ✓', 'success');
      } catch (_) {
        outEl.select();
        toast('Teks dipilih, tekan Ctrl+C untuk menyalin', 'info');
      }
    };
    panel.querySelector('#ft-paste').onclick = () => {
      const val = outEl.value.trim();
      if (!val) { toast('Belum ada hasil terjemahan', 'info'); return; }
      const target = ftState.lastEl;
      if (!target || !target.isConnected || target.disabled || target.readOnly) {
        toast('Klik kolom tujuan terlebih dahulu, lalu tekan Tempel', 'info');
        return;
      }
      target.value = val;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      target.focus();
      toast('Ditempel ke kolom aktif ✓', 'success');
    };
  }

  function setFloatingTranslatorVisible(show) {
    ensureFloatingTranslator();
    ftState.visible = !!show;
    if (ftState.btn) ftState.btn.classList.toggle('hidden', !ftState.visible);
    if (!ftState.visible && ftState.panel) {
      ftState.open = false;
      ftState.panel.classList.add('hidden');
    }
  }

  return { el, esc, safeUrl, readImageDataUrl, fmtDate, fmtDateTime, toast, openModal, closeModal, confirmDialog, openKitabViewer, field, optionsFromList, surahOptions, setFloatingTranslatorVisible };
})();
