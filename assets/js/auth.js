/* ============================================================
   Tahfidzku — Auth (Login)
   ============================================================ */
const Auth = (() => {
  function renderLogin(initialError = '') {
    document.body.classList.remove('q-reading-fullscreen');
    if (typeof UI !== 'undefined' && UI.setFloatingTranslatorVisible) UI.setFloatingTranslatorVisible(false);
    const app = document.getElementById('app');
    app.innerHTML = `
      <div class="auth-wrap">
        <div class="clay-card auth-card">
          <div style="text-align:center;margin-bottom:20px">
            <div class="brand" style="justify-content:center;margin-bottom:6px">
              <img src="assets/icons/icon-192.png?v=2" alt="Tahfidzku" class="logo" style="width:42px;height:42px;border-radius:10px;object-fit:contain;background:#fff;box-shadow:0 2px 6px rgba(15,23,42,.08)" />
              <span style="font-size:24px;font-weight:700;color:var(--text);letter-spacing:-0.5px">Tahfidzku</span>
            </div>
            <div class="tagline" style="color:var(--text-soft);font-size:13.5px;margin:0">Sistem Informasi Pembelajaran Tahfidz Al-Qur'an</div>
          </div>

          <div id="demo-quick-wrap"></div>

          <form id="login-form">
            <label class="field-label" style="font-size:12.5px;font-weight:600">Username / No. HP</label>
            <input class="clay-input" id="login-user" placeholder="Masukkan username atau no. HP" required autocomplete="username" />
            <label class="field-label" style="font-size:12.5px;font-weight:600;margin-top:12px">Password</label>
            <input class="clay-input" id="login-pass" type="password" placeholder="••••••••" required autocomplete="current-password" />
            <div id="login-error" style="display:${initialError ? 'block' : 'none'};margin-top:12px;padding:10px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:13px">${initialError ? UI.esc(initialError) : ''}</div>
            <button class="clay-btn primary" style="width:100%;margin-top:20px;justify-content:center;padding:11px;font-size:14px;font-weight:600" type="submit">Masuk ke Aplikasi</button>
          </form>

          <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px">
            <button class="clay-btn ghost sm" id="open-quran" style="width:100%;justify-content:center;font-size:13px">Buka Mushaf Al-Qur'an (Tanpa Login)</button>
            <button class="clay-btn primary sm pwa-install-btn" id="btn-login-install" style="width:100%;justify-content:center;display:none;background:var(--primary);color:#fff">Install Aplikasi Tahfidzku</button>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:14px;text-align:center">
            Peran akun dikenali secara otomatis berdasarkan data lembaga.
          </div>
        </div>
      </div>`;

    const errBox = app.querySelector('#login-error');
    const showErr = (msg) => {
      errBox.textContent = msg;
      errBox.style.display = 'block';
    };

    const enterDemoRole = async (role, btnEl = null) => {
      errBox.style.display = 'none';
      const origHtml = btnEl ? btnEl.innerHTML : '';
      const allBtns = app.querySelectorAll('[data-demo-role]');
      allBtns.forEach(b => { b.disabled = true; });
      if (btnEl) btnEl.innerHTML = '<b>Memuat demo...</b>';
      const res = await Store.demoLogin(role);
      if (!res.ok) {
        allBtns.forEach(b => { b.disabled = false; });
        if (btnEl) btnEl.innerHTML = origHtml;
        showErr(res.msg);
        UI.toast(res.msg, 'error');
        return;
      }
      try {
        await Store.load();
      } catch (err) {
        allBtns.forEach(b => { b.disabled = false; });
        if (btnEl) btnEl.innerHTML = origHtml;
        const msg = 'Gagal memuat data demo: ' + (err.message || '');
        showErr(msg);
        UI.toast(msg, 'error');
        return;
      }
      const url = new URL(window.location.href);
      if (url.searchParams.has('demo_role')) {
        url.searchParams.delete('demo_role');
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
      UI.toast('Masuk mode demo sebagai ' + role.toUpperCase(), 'success');
      App.start({ dataLoaded: true });
    };

    app.querySelector('#login-form').onsubmit = async (e) => {
      e.preventDefault();
      const u = app.querySelector('#login-user').value.trim();
      const p = app.querySelector('#login-pass').value;
      errBox.style.display = 'none';
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'Memverifikasi...';
      const res = await Store.login(u, p);
      btn.disabled = false; btn.textContent = 'Masuk ke Aplikasi';
      if (!res.ok) {
        showErr(res.msg);
        UI.toast(res.msg, 'error');
        return;
      }
      try {
        await Store.load();
      } catch (err) {
        const msg = 'Gagal memuat data: ' + (err.message || '');
        showErr(msg);
        UI.toast(msg, 'error');
        return;
      }
      UI.toast('Login berhasil', 'success');
      App.start({ dataLoaded: true });
    };

    const qBtn = app.querySelector('#open-quran');
    if (qBtn) qBtn.onclick = () => { App.navigate('quran'); };

    const pwaInstallBtn = app.querySelector('#btn-login-install');
    if (pwaInstallBtn) pwaInstallBtn.onclick = () => PWA.promptInstall();
    if (typeof PWA !== 'undefined' && PWA.renderInstallButtons) PWA.renderInstallButtons();

    if (typeof Store.loadDemoInfo === 'function') {
      Store.loadDemoInfo().then(info => {
        const wrap = document.getElementById('demo-quick-wrap');
        if (!wrap || !info || !info.demoMode || !Array.isArray(info.roles) || !info.roles.length) return;
        const safeWeb = info.webUrl && typeof UI.safeUrl === 'function' ? UI.safeUrl(info.webUrl) : '';
        wrap.innerHTML = `
          <div class="demo-quick-card">
            <div class="demo-quick-head">
              <span class="badge sm green">MODE DEMO</span>
              <span>Masuk cepat 1 klik tanpa password</span>
            </div>
            <div class="demo-role-grid">
              ${info.roles.map(r => `
                <button type="button" class="demo-role-btn" data-demo-role="${UI.esc(r.role)}">
                  <b>${UI.esc(r.label)}</b>
                  <small>${UI.esc(r.desc)}</small>
                </button>
              `).join('')}
            </div>
            ${safeWeb ? `<div class="demo-quick-foot"><a href="${UI.esc(safeWeb)}" target="_blank" rel="noopener">Pilih Paket / Hubungi Admin →</a></div>` : ''}
          </div>`;

        wrap.querySelectorAll('[data-demo-role]').forEach(btn => {
          btn.onclick = () => enterDemoRole(btn.dataset.demoRole, btn);
        });

        const reqRole = new URLSearchParams(window.location.search).get('demo_role');
        if (reqRole && info.roles.some(r => r.role === reqRole)) {
          const targetBtn = wrap.querySelector(`[data-demo-role="${reqRole}"]`);
          enterDemoRole(reqRole, targetBtn);
        }
      });
    }
  }

  return { renderLogin };
})();
