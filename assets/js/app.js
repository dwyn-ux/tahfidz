/* ============================================================
   Tahfidzku — App Router
   ============================================================ */
const App = (() => {
  const routes = {
    // Admin
    admin_dashboard: () => Admin.dashboard(),
    admin_live_monitor: () => Admin.liveMonitor(),
    admin_santri: () => Admin.santri(),
    admin_ustadz: () => Admin.ustadz(),
    admin_halaqah: () => Admin.halaqah(),
    admin_master: () => Admin.master(),
    admin_absensi_ustadz: () => Admin.absensiUstadz(),
    admin_riwayat: () => Admin.riwayat(),
    admin_laporan: () => Admin.laporan(),
    admin_laporan_murojaah: () => Admin.laporanMurojaah(),
    admin_raport: (opts) => Admin.raport(opts),
    admin_ujian: (opts) => Admin.ujian(opts),
    admin_rekap_kehadiran: () => Admin.rekapKehadiran(),
    admin_rekap_setoran: () => Admin.rekapSetoran(),
    admin_notif: () => Admin.notif(),
    admin_talim: () => Admin.talim(),
    admin_libur: () => Admin.adminLibur(),
    admin_spp: () => Admin.spp(),
    admin_settings: () => Admin.settings(),
    // Superuser (Vendor)
    superuser_panel: () => Admin.superuserPanel(),
    // Ustadz
    ustadz_dashboard: () => Ustadz.dashboard(),
    ustadz_absensi: () => Ustadz.absensi(),
    ustadz_talim: () => Ustadz.talim(),
    ustadz_talim_absensi: () => Ustadz.absensi(Store.TALIM_SESI),
    ustadz_pembelajaran: () => Ustadz.pembelajaran(),
    ustadz_riwayat: () => Ustadz.riwayat(),
    ustadz_rekap_setoran: () => Ustadz.rekapSetoran(),
    ustadz_laporan: () => Ustadz.laporan(),
    ustadz_laporan_murojaah: () => Ustadz.laporanMurojaah(),
    ustadz_raport: () => Ustadz.raport(),
    ustadz_ujian: (opts) => Ustadz.ujian(opts),
    ustadz_notif: () => Ustadz.notif(),
    // Wali
    wali_dashboard: () => Wali.dashboard(),
    wali_perkembangan: () => Wali.perkembangan(),
    wali_raport: () => Wali.raport(),
    wali_absensi: () => Wali.absensi(),
    wali_spp: () => Wali.spp(),
    wali_catatan: () => Wali.catatan(),
    wali_profil: () => Wali.profil(),
    // Al-Qur'an reader (shared, no login required)
    quran: () => Quran.open()
  };

  const defaultRoute = {
    superuser: 'superuser_panel',
    admin: 'admin_dashboard',
    pengawas: 'admin_live_monitor',
    ustadz: 'ustadz_dashboard',
    wali: 'wali_dashboard'
  };
  const ROUTE_FEATURE_MAP = {
    admin_live_monitor: 'liveMonitor',
    admin_absensi_ustadz: 'presensi',
    admin_rekap_kehadiran: 'presensi',
    admin_rekap_setoran: 'rekapSetoran',
    admin_libur: 'presensi',
    admin_spp: 'spp',
    admin_talim: 'talim',
    admin_laporan: 'laporanPdf',
    admin_laporan_murojaah: 'murojaah',
    admin_raport: 'raport',
    admin_ujian: 'raport',
    admin_notif: 'notifikasi',
    ustadz_absensi: 'presensi',
    ustadz_talim: 'talim',
    ustadz_talim_absensi: 'talim',
    ustadz_rekap_setoran: 'rekapSetoran',
    ustadz_laporan: 'laporanPdf',
    ustadz_laporan_murojaah: 'murojaah',
    ustadz_raport: 'raport',
    ustadz_ujian: 'raport',
    ustadz_notif: 'notifikasi',
    wali_absensi: 'presensi',
    wali_raport: 'raport',
    wali_spp: 'spp',
    quran: 'quran'
  };
  let current = null;
  let tableObserverStarted = false;

  // Tables remain semantic on desktop and become labeled cards on small screens.
  // Labels are inferred from their table headers, so all existing views benefit.
  function enhanceTable(table) {
    if (!table || !table.matches('.clay-table')) return;
    const labels = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
    table.querySelectorAll('tbody tr').forEach(row => {
      [...row.children].forEach((cell, index) => {
        if (cell.tagName === 'TD') cell.dataset.label = labels[index] || '';
      });
    });
  }

  function enhanceTables(root = document) {
    root.querySelectorAll('.clay-table').forEach(enhanceTable);
  }

  function startTableEnhancer() {
    if (tableObserverStarted) return;
    const root = document.getElementById('app');
    if (!root) return;
    tableObserverStarted = true;
    new MutationObserver(records => {
      const tables = new Set();
      records.forEach(record => {
        const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
        const parentTable = target && target.closest('.clay-table');
        if (parentTable) tables.add(parentTable);
        record.addedNodes.forEach(node => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          if (node.matches('.clay-table')) tables.add(node);
          node.querySelectorAll('.clay-table').forEach(table => tables.add(table));
        });
      });
      tables.forEach(enhanceTable);
    }).observe(root, { childList: true, subtree: true });
  }

  function historyUrl(view) {
    return window.location.pathname + window.location.search + '#' + view;
  }

  function isAllowedView(view, role) {
    if (view === 'quran') return !role || role === 'superuser' || Store.hasFeature('quran');
    if (!role) return false;
    if (role === 'superuser') return view === 'superuser_panel';
    const reqFeature = ROUTE_FEATURE_MAP[view];
    if (reqFeature && !Store.hasFeature(reqFeature)) return false;
    if (role === 'admin') return view.startsWith('admin_');
    if (role === 'pengawas') {
      if (!Store.hasFeature('liveMonitor')) return false;
      return ['admin_live_monitor', 'admin_dashboard', 'admin_rekap_kehadiran', 'admin_rekap_setoran', 'admin_absensi_ustadz', 'admin_riwayat', 'admin_laporan', 'admin_laporan_murojaah', 'admin_libur', 'admin_notif'].includes(view);
    }
    if (role === 'wali' && !Store.hasFeature('portalWali')) return false;
    return view.startsWith(role + '_');
  }

  function navigate(view, options = {}) {
    const session = Store.getSession();
    const allowed = !!(routes[view] && isAllowedView(view, session?.role));
    if (!allowed) {
      view = session ? (defaultRoute[session.role] || 'quran') : 'quran';
      // Jangan biarkan URL menyimpan halaman milik role sebelumnya.
      options = Object.assign({}, options, { replaceHistory: true });
    }
    // Setiap perpindahan menu dicatat agar tombol Back perangkat kembali ke
    // halaman sebelumnya di aplikasi, bukan langsung keluar dari web.
    if (options.replaceHistory) {
      window.history.replaceState({ tahfidzView: view }, '', historyUrl(view));
    } else if (!options.fromHistory && current !== view) {
      window.history.pushState({ tahfidzView: view }, '', historyUrl(view));
    }
    if (view !== 'quran') document.body.classList.remove('q-reading-fullscreen');
    current = view;
    try {
      routes[view](options);
      enhanceTables(document.getElementById('app'));
      // Pemicu WA otomatis berjadwal (rekap harian/mingguan/bulanan). Hanya
      // berjalan saat ada yang membuka aplikasi; untuk pengiriman tepat waktu
      // tanpa interaksi, gunakan api/index.php?action=wa_auto_reminder.
      try { if (typeof Shared.kirimRekapOtomatis === 'function') Shared.kirimRekapOtomatis(); } catch (e) {}
    } catch (e) {
      console.error('Render error:', e);
      UI.toast('Terjadi kesalahan pada halaman' + (e && e.message ? ': ' + e.message : ''), 'error');
    }
    // close mobile sidebar
    const sb = document.getElementById('sidebar'); const sc = document.getElementById('scrim');
    if (sb) sb.classList.remove('open'); if (sc) sc.classList.remove('show');
    document.body.classList.remove('nav-open');
  }

  async function start(options = {}) {
    startTableEnhancer();
    const startupStatus = document.getElementById('startup-status');
    if (startupStatus) startupStatus.textContent = 'Memuat data akun...';
    const demoInfo = (typeof Store.loadDemoInfo === 'function')
      ? await Store.loadDemoInfo().catch(() => ({ demoMode: false }))
      : { demoMode: false };
    const reqDemoRole = new URLSearchParams(window.location.search).get('demo_role');
    let session = Store.getSession();
    if (demoInfo && demoInfo.demoMode && reqDemoRole && (!session || session.role !== reqDemoRole)) {
      if (['admin', 'ustadz', 'wali', 'pengawas'].includes(reqDemoRole)) {
        const res = await Store.demoLogin(reqDemoRole);
        if (res.ok) {
          session = Store.getSession();
          options = Object.assign({}, options, { dataLoaded: false });
          const url = new URL(window.location.href);
          url.searchParams.delete('demo_role');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }
      }
    }
    if (!session) { Auth.renderLogin(); return; }
    const role = session.role;
    if (!defaultRoute[role]) { Auth.renderLogin(); return; }
    try {
      if (!options.dataLoaded) await Store.load();
      try { if (typeof Shared && typeof Shared.kirimRekapOtomatis === 'function') Shared.kirimRekapOtomatis(); } catch (e) {}
      
      // Cek versi aplikasi dari commit git terakhir
      try {
        const v = await Store.api('version');
        if (v && v.hash) {
          const lastHash = localStorage.getItem('tahfidz_last_commit');
          const cleanMsg = (v.message || '').replace(/^(feat|fix|refactor|perf|chore|docs|style)(\([^)]+\))?:\s*/i, '');
          const isTargetRole = !v.targetRoles || v.targetRoles.includes(role);

          if (isTargetRole && lastHash && lastHash !== v.hash) {
            const msg = `Pembaruan Aplikasi (v.${v.hash}): ${cleanMsg || ('Versi ' + v.hash)}`;
            UI.toast(msg, 'info', 6000);
            if (typeof PWA !== 'undefined' && PWA.sendNotification) {
              PWA.sendNotification('Tahfidzku Diperbarui', {
                body: cleanMsg || ('Pembaruan sistem versi ' + v.hash),
                tag: 'update-' + v.hash,
                data: './index.html#' + (role + '_notif')
              });
            }
          }
          localStorage.setItem('tahfidz_last_commit', v.hash);
        }
      } catch(e) {}
    } catch (e) {
      // token invalid, forbidden, or server unreachable -> back to login
      Auth.renderLogin(e && e.message ? e.message : '');
      return;
    }
    setFavicon();
    const hashView = window.location.hash.slice(1);
    // Hash dapat tersisa dari akun sebelumnya pada browser yang sama. Hanya
    // gunakan bila rutenya sah untuk sesi yang baru berhasil login.
    const initialView = routes[hashView] && isAllowedView(hashView, role)
      ? hashView
      : defaultRoute[role];
    // Halaman pertama adalah akar riwayat aplikasi, bukan entri tambahan.
    window.history.replaceState({ tahfidzView: initialView }, '', historyUrl(initialView));
    navigate(initialView, { fromHistory: true });
  }

  window.addEventListener('popstate', event => {
    const session = Store.getSession();
    if (!session) return;
    const view = event.state?.tahfidzView || window.location.hash.slice(1) || defaultRoute[session.role];
    // Menutup modal tidak perlu merender ulang menu yang sama.
    if (view !== current) navigate(view, { fromHistory: true });
  });

  return { start, navigate };
})();

function setFavicon(dataUrl) {
  const link = document.getElementById('favicon');
  if (!link) return;
  if (dataUrl) { link.href = dataUrl; return; }
  const db = Store.get();
  const logo = db.settings && db.settings.logo;
  if (logo) link.href = logo;
  else link.href = 'assets/icons/favicon.png?v=1';
}

// Init datalist & boot
function initDatalist() {
  const dl = document.getElementById('dl-surah');
  if (dl) dl.innerHTML = SURAHS.map(s => `<option value="${s.n}. ${s.latin}">${s.n}. ${s.latin} (${s.arab})</option>`).join('');
}
window.addEventListener('DOMContentLoaded', () => { initDatalist(); App.start(); });
