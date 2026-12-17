/* ============================================================
   Tahfidzku — Promo Landing Page Interactivity (CSP-Safe)
   Catalog is SSR-rendered by promo.php and hydrated from JSON.
   ============================================================ */
(() => {
  const STORAGE_KEY = 'tahfidzku_request_features_v1';
  const catalogEl = document.getElementById('promo-catalog-json');
  let catalog = { features: [], presets: [], roles: [] };
  if (catalogEl) {
    try { catalog = JSON.parse(catalogEl.textContent || '{}'); } catch (_) {}
  }
  const FEATURES = Array.isArray(catalog.features) ? catalog.features : [];
  const ROLES = Array.isArray(catalog.roles) ? catalog.roles : [];

  function loadSelected() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(k => FEATURES.some(f => f.key === k)) : [];
    } catch (_) {
      return [];
    }
  }

  function saveSelected(keys) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
    } catch (_) {}
    syncPickButtons(keys);
  }

  function syncPickButtons(keys) {
    const set = new Set(keys);
    document.querySelectorAll('[data-cart-count]').forEach(el => {
      el.textContent = String(keys.length);
    });
    document.querySelectorAll('[data-pick-key]').forEach(btn => {
      const picked = set.has(btn.dataset.pickKey);
      btn.className = `p-btn p-btn-sm ${picked ? 'p-btn-soft' : 'p-btn-outline'}`;
      btn.textContent = picked ? '✓ Terpilih di Request' : '+ Pilih Fitur Ini';
    });
  }

  function showToast(msg) {
    const t = document.getElementById('p-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  const checkSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

  // 1. Mobile Nav
  const menuBtn = document.getElementById('p-menu-btn');
  const navLinks = document.getElementById('p-nav-links');
  if (menuBtn && navLinks) {
    menuBtn.onclick = () => navLinks.classList.toggle('open');
    navLinks.querySelectorAll('a').forEach(a => {
      a.onclick = () => navLinks.classList.remove('open');
    });
  }

  // 2. Hero Mockup Tabs
  const mockupTabs = document.querySelectorAll('[data-mockup-tab]');
  const mockupPanels = document.querySelectorAll('[data-mockup-panel]');
  mockupTabs.forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.mockupTab;
      mockupTabs.forEach(b => b.classList.toggle('active', b === btn));
      mockupPanels.forEach(p => {
        p.style.display = p.dataset.mockupPanel === target ? 'block' : 'none';
      });
    };
  });

  // 3. Filter SSR Feature Cards
  const filterBtns = document.querySelectorAll('#p-feature-filters [data-fgroup]');
  const featCards = document.querySelectorAll('#p-features-grid [data-feat-group]');
  filterBtns.forEach(btn => {
    btn.onclick = () => {
      const group = btn.dataset.fgroup;
      filterBtns.forEach(b => b.classList.toggle('active', b === btn));
      featCards.forEach(card => {
        card.style.display = (group === 'all' || card.dataset.featGroup === group) ? '' : 'none';
      });
    };
  });

  // 4. Pick Feature Toggle (Sync with request-fitur.php)
  document.querySelectorAll('[data-pick-key]').forEach(btn => {
    btn.onclick = () => {
      const key = btn.dataset.pickKey;
      const name = btn.dataset.pickName || key;
      const current = loadSelected();
      const idx = current.indexOf(key);
      if (idx >= 0) {
        current.splice(idx, 1);
        showToast(`${name} dihapus dari daftar request.`);
      } else {
        current.push(key);
        showToast(`${name} ditambahkan ke daftar request!`);
      }
      saveSelected(current);
    };
  });

  // 5. Role Tabs Showcase
  const roleTabsEl = document.getElementById('p-role-tabs');
  const rolePanelEl = document.getElementById('p-role-panel');
  if (roleTabsEl && rolePanelEl && ROLES.length) {
    roleTabsEl.querySelectorAll('[data-role-id]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.roleId;
        const role = ROLES.find(r => r.id === id);
        if (!role) return;
        roleTabsEl.querySelectorAll('[data-role-id]').forEach(b => b.classList.toggle('active', b === btn));
        rolePanelEl.innerHTML = `
          <div>
            <span class="p-badge p-badge-teal" style="margin-bottom:10px">${esc(role.badge)}</span>
            <h3 style="font-size:24px;margin-bottom:10px">${esc(role.name)}</h3>
            <p style="color:var(--p-ink-2);font-size:15px;margin-bottom:18px">${esc(role.summary)}</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <a href="request-fitur.php" class="p-btn p-btn-primary">Pilih Modul untuk ${esc(role.name)}</a>
              <a href="index.html" class="p-btn p-btn-outline">Coba Login Demo</a>
            </div>
          </div>
          <ul class="p-role-caps">
            ${(role.capabilities || []).map(c => `<li>${checkSvg}<span>${esc(c)}</span></li>`).join('')}
          </ul>
        `;
      };
    });
  }

  // 6. FAQ Accordion
  document.querySelectorAll('#p-faq-list .p-faq-q').forEach(btn => {
    btn.onclick = () => {
      const item = btn.closest('.p-faq-item');
      const isOpen = item.classList.toggle('open');
      const icon = btn.querySelector('span:last-child');
      if (icon) icon.textContent = isOpen ? '−' : '+';
    };
  });

  syncPickButtons(loadSelected());
})();
