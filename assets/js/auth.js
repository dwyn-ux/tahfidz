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

          <form id="login-form">
            <label class="field-label" style="font-size:12.5px;font-weight:600">Kode Lembaga (opsional, dari admin)</label>
            <input class="clay-input" id="login-lembaga" placeholder="cth: ashidiq" autocomplete="off" autocapitalize="none" />
            <label class="field-label" style="font-size:12.5px;font-weight:600;margin-top:12px">Username / No. HP / Email (Gmail)</label>
            <input class="clay-input" id="login-user" placeholder="Masukkan username, no. HP, atau email Gmail" required autocomplete="username" />
            <label class="field-label" style="font-size:12.5px;font-weight:600;margin-top:12px">Password</label>
            <input class="clay-input" id="login-pass" type="password" placeholder="••••••••" required autocomplete="current-password" />
            <div id="login-error" style="display:${initialError ? 'block' : 'none'};margin-top:12px;padding:10px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:13px">${initialError ? UI.esc(initialError) : ''}</div>
            <button class="clay-btn primary" style="width:100%;margin-top:20px;justify-content:center;padding:11px;font-size:14px;font-weight:600" type="submit">Masuk ke Aplikasi</button>
          </form>

          <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px">
            <button class="clay-btn ghost sm" id="open-quran" style="width:100%;justify-content:center;font-size:13px">Buka Mushaf Al-Qur'an (Tanpa Login)</button>
            <button class="clay-btn ghost sm" id="google-login-btn" style="width:100%;justify-content:center;font-size:13px">Masuk dengan Gmail (Admin)</button>
            <button class="clay-btn primary sm pwa-install-btn" id="btn-login-install" style="width:100%;justify-content:center;display:none;background:var(--primary);color:#fff">Install Aplikasi Tahfidzku</button>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:14px;text-align:center">
            Admin dapat masuk dengan Gmail atau username/password. Ustadz/wali: isi Kode Lembaga dari admin, lalu username/no. HP — atau format ashidiq-&lt;username&gt;. Admin Gmail tidak perlu kode.
          </div>
        </div>
      </div>`;

    const codeInput = app.querySelector('#login-lembaga');
    if (codeInput) {
      let savedCode = '';
      try { savedCode = localStorage.getItem('tahfidzku_lembaga_code') || ''; } catch (e) {}
      const urlCode = (new URLSearchParams(window.location.search).get('lembaga') || '').trim().toLowerCase();
      codeInput.value = urlCode || savedCode;
    }

    app.querySelector('#login-form').onsubmit = async (e) => {
      e.preventDefault();
      const u = app.querySelector('#login-user').value.trim();
      const p = app.querySelector('#login-pass').value;
      const code = (app.querySelector('#login-lembaga')?.value || '').trim().toLowerCase();
      try {
        if (code) localStorage.setItem('tahfidzku_lembaga_code', code);
        else localStorage.removeItem('tahfidzku_lembaga_code');
      } catch (err) {}
      const errBox = app.querySelector('#login-error');
      errBox.style.display = 'none';
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'Memverifikasi...';
      const res = await Store.login(u, p, code);
      btn.disabled = false; btn.textContent = 'Masuk ke Aplikasi';
      if (!res.ok) {
        errBox.textContent = res.msg;
        errBox.style.display = 'block';
        UI.toast(res.msg, 'error');
        return;
      }
      try {
        await Store.load();
      } catch (err) {
        const msg = 'Gagal memuat data: ' + (err.message || '');
        errBox.textContent = msg;
        errBox.style.display = 'block';
        UI.toast(msg, 'error');
        return;
      }
      UI.toast('Login berhasil', 'success');
      App.start({ dataLoaded: true });
    };

    const qBtn = app.querySelector('#open-quran');
    if (qBtn) qBtn.onclick = () => { App.navigate('quran'); };

    const gBtn = app.querySelector('#google-login-btn');
    if (gBtn) gBtn.onclick = async () => {
      let clientId = null;
      try {
        const cfg = await Store.api('google_config');
        if (cfg && cfg.clientId) clientId = cfg.clientId;
      } catch (e) { /* abaikan, lanjut ke pengecekan di bawah */ }
      if (!clientId) {
        UI.toast('Google sign-in belum dikonfigurasi. Isi GOOGLE_CLIENT_ID di api/.env.', 'error');
        return;
      }
      if (!(typeof google !== 'undefined' && google.accounts && google.accounts.oauth2)) {
        const loaded = await loadGoogleGis();
        if (!loaded || !(typeof google !== 'undefined' && google.accounts && google.accounts.oauth2)) {
          UI.toast('Gagal memuat Google Identity Services.', 'error');
          return;
        }
      }
      gBtn.disabled = true;
      gBtn.textContent = 'Membuka akun Google...';
      try {
        const client = google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: 'openid email profile' });
        const cred = await client.requestAccessToken({ prompt: 'select_account' });
        if (!cred || !cred.access_token) {
          const reason = (cred && (cred.error_description || cred.error)) || 'Gagal dapat akses akun Google.';
          UI.toast(reason, 'error');
          return;
        }
        const res = await Store.api('google_login', { method: 'POST', body: { accessToken: cred.access_token } });
        Store.setToken(res.token);
        try {
          await Store.load();
        } catch (err) {
          const msg = 'Gagal memuat data: ' + (err.message || '');
          UI.toast(msg, 'error');
          return;
        }
        UI.toast('Login berhasil', 'success');
        App.start({ dataLoaded: true });
      } catch (err) {
        UI.toast((err && err.message) || 'Login Google gagal.', 'error');
      } finally {
        gBtn.disabled = false;
        gBtn.textContent = 'Masuk dengan Gmail (Admin)';
      }
    };

    const pwaInstallBtn = app.querySelector('#btn-login-install');
    if (pwaInstallBtn) pwaInstallBtn.onclick = () => PWA.promptInstall();
    if (typeof PWA !== 'undefined' && PWA.renderInstallButtons) PWA.renderInstallButtons();
  }

  function loadGoogleGis() {
    return new Promise((resolve) => {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) { resolve(true); return; }
      const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(true));
        existing.addEventListener('error', () => resolve(false));
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.addEventListener('load', () => resolve(true));
      s.addEventListener('error', () => resolve(false));
      document.head.appendChild(s);
    });
  }

  return { renderLogin };
})();
