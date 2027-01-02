/* ============================================================
   Tahfidzku — Admin Views
   ============================================================ */
const Admin = (() => {

  const WALI_PASS = 'Santri123!';

  function parseImportRows(raw) {
    return raw.trim().split(/\r?\n/).filter(Boolean).map(line => {
      if (line.includes('\t')) {
        return line.split('\t').map(value => value.trim());
      }
      const cells = [];
      const re = /(?:^|,)(?:"([^"]*(?:""[^"]*)*)"|([^",]*))/g;
      let match;
      while ((match = re.exec(line)) !== null) {
        let val = match[1] !== undefined ? match[1].replace(/""/g, '"') : match[2];
        cells.push((val || '').trim());
      }
      return cells;
    });
  }

  function genWaliUsername(nama) {
    const words = (nama || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    return words.slice(0, 2).join('') || 'wali';
  }

  function uniqueUsername(base, taken) {
    if (!taken.has(base)) return base;
    let i = 2;
    while (taken.has(base + i)) i++;
    return base + i;
  }

  // Data lama hanya menyimpan satu nama/ID ustadz. Data baru menyimpan daftar
  // ID dan nama agar satu halaqah dapat memiliki beberapa pengampu, sambil
  // mempertahankan kolom lama sebagai pengampu utama untuk kompatibilitas.
  function applyHalaqahUstadz(db, halaqah, ustadzIds) {
    const ids = [...new Set((ustadzIds || []).filter(id => db.ustadz.some(u => u.id === id)))];
    const names = ids.map(id => db.ustadz.find(u => u.id === id)?.nama).filter(Boolean);
    halaqah.ustadzIds = ids;
    halaqah.ustadzNames = names;
    halaqah.ustadzId = ids[0] || '';
    halaqah.ustadz = names[0] || '';
  }

  function refreshUstadzHalaqah(db) {
    db.ustadz.forEach(ustadz => {
      const halaqah = db.halaqah.find(h => Store.ustadzIdsForHalaqah(h).includes(ustadz.id));
      ustadz.halaqah = halaqah ? halaqah.nama : '';
    });
  }

  function assignUstadzToHalaqah(db, ustadzId, halaqahName) {
    const ustadz = db.ustadz.find(u => u.id === ustadzId);
    if (!ustadz) return;
    db.halaqah.forEach(h => {
      const ids = Store.ustadzIdsForHalaqah(h);
      if (ids.includes(ustadzId)) applyHalaqahUstadz(db, h, ids.filter(id => id !== ustadzId));
    });
    const halaqah = halaqahName && db.halaqah.find(h => h.nama === halaqahName);
    if (halaqah) applyHalaqahUstadz(db, halaqah, [...Store.ustadzIdsForHalaqah(halaqah), ustadzId]);
    refreshUstadzHalaqah(db);
  }

  function syncHalaqahUstadz(db, halaqah, ustadzIds) {
    const selected = [...new Set((ustadzIds || []).filter(id => db.ustadz.some(u => u.id === id)))];
    db.halaqah.forEach(h => {
      if (h.id === halaqah.id) return;
      const ids = Store.ustadzIdsForHalaqah(h);
      const remaining = ids.filter(id => !selected.includes(id));
      if (remaining.length !== ids.length) applyHalaqahUstadz(db, h, remaining);
    });
    applyHalaqahUstadz(db, halaqah, selected);
    refreshUstadzHalaqah(db);
  }

  function halaqahOptionLabel(halaqah, includeLevel = true) {
    const pengampu = Store.ustadzNamesForHalaqah(halaqah).join(', ') || 'Belum ada pengampu';
    return halaqah.nama + ' (' + pengampu + ')' + (includeLevel && halaqah.level ? ' · ' + halaqah.level : '');
  }

  function bindImportFile(modal, headers) {
    const input = modal.querySelector('#imp-file');
    const textarea = modal.querySelector('#imp-data');
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        let rows;
        if (/<!doctype|<html|<table/i.test(text)) {
          const doc = new DOMParser().parseFromString(text, 'text/html');
          rows = [...doc.querySelectorAll('table tr')].map(row =>
            [...row.querySelectorAll('th, td')].map(cell => cell.textContent.trim())
          );
        } else {
          rows = parseImportRows(text);
        }
        if (rows.length && rows[0][0].toLowerCase() === headers[0].toLowerCase()) rows.shift();
        rows = rows.filter(row => row.some(Boolean));
        if (!rows.length) throw new Error('File tidak berisi data');
        textarea.value = rows.map(row => row.join('\t')).join('\n');
        UI.toast(rows.length + ' baris berhasil dibaca', 'success');
      } catch (error) {
        input.value = '';
        UI.toast(error.message || 'File tidak dapat dibaca', 'error');
      }
    };
  }

  function nav(active) {
    const session = Store.getSession();
    const role = session?.role;
    if (role === 'superuser') {
      return [
        { group: 'Kontrol Vendor' },
        { view: 'superuser_panel', label: 'Kontrol Fitur & Paket', icon: Shared.icon('settings'), active: active === 'superuser_panel' },
        { view: 'quran', label: 'Al-Qur\'an Digital', icon: Shared.icon('quran'), active: active === 'quran' }
      ];
    }
    const isPengawas = role === 'pengawas';
    const unreadCount = session ? Store.notifFor(session.userId).filter(n => !n.read).length : 0;
    const notifLabel = 'Notifikasi' + (unreadCount > 0 ? ` <span class="badge blue sm" style="margin-left:4px">${unreadCount}</span>` : '');
    const featFilter = items => items.filter(it => (!it.feature || Store.hasFeature(it.feature)) && (it.view !== 'admin_raport' || Store.raportMenuAllowed()));
    const hasQuranData = Store.hasFeature('ziyadah') || Store.hasFeature('mutqin') || Store.hasFeature('murojaah') || Store.hasFeature('quran');
    if (isPengawas) {
      return featFilter([
        { group: 'Pemantauan' },
        { view: 'admin_live_monitor', feature: 'liveMonitor', label: 'Live Monitor', icon: Shared.icon('monitor'), active: active === 'admin_live_monitor' },
        { view: 'admin_dashboard', label: 'Dashboard', icon: Shared.icon('dashboard'), active: active === 'admin_dashboard' },
        { view: 'admin_libur', feature: 'presensi', label: 'Kalender Libur', icon: Shared.icon('calendar'), active: active === 'admin_libur' },
        { group: 'Laporan & Rekap' },
        { view: 'admin_rekap_setoran', feature: 'rekapSetoran', label: 'Rekap Setoran', icon: Shared.icon('setoran'), active: active === 'admin_rekap_setoran' },
        { view: 'admin_rekap_kehadiran', feature: 'presensi', label: 'Rekap Kehadiran', icon: Shared.icon('calendar'), active: active === 'admin_rekap_kehadiran' },
        { view: 'admin_absensi_ustadz', feature: 'presensi', label: 'Absensi Ustadz', icon: Shared.icon('presensi'), active: active === 'admin_absensi_ustadz' },
        { view: 'admin_laporan', feature: 'laporanPdf', label: 'Laporan Capaian', icon: Shared.icon('laporan'), active: active === 'admin_laporan' },
        { view: 'admin_laporan_murojaah', feature: 'murojaah', label: 'Laporan Murojaah', icon: Shared.icon('award'), active: active === 'admin_laporan_murojaah' },
        { view: 'admin_ujian', feature: 'raport', label: 'Nilai Ujian', icon: Shared.icon('award'), active: active === 'admin_ujian' },
        { view: 'admin_raport', feature: 'raport', label: 'Raport Santri', icon: Shared.icon('award'), active: active === 'admin_raport' },
        { view: 'admin_monitoring', feature: 'raport', label: 'Monitoring Pengisian', icon: Shared.icon('presensi'), active: active === 'admin_monitoring' },
        { view: 'admin_riwayat', label: 'Riwayat Setoran', icon: Shared.icon('riwayat'), active: active === 'admin_riwayat' },
        { group: 'Lainnya' },
        { view: 'quran', feature: 'quran', label: 'Al-Qur\'an', icon: Shared.icon('quran'), active: active === 'quran' },
        { view: 'admin_notif', feature: 'notifikasi', label: notifLabel, icon: Shared.icon('bell'), active: active === 'admin_notif' }
      ]);
    }
    return featFilter([
      { group: 'Utama' },
      { view: 'admin_dashboard', label: 'Dashboard', icon: Shared.icon('dashboard'), active: active === 'admin_dashboard' },
      { view: 'admin_live_monitor', feature: 'liveMonitor', label: 'Live Monitor', icon: Shared.icon('monitor'), active: active === 'admin_live_monitor' },
      { group: 'Data Master' },
      { view: 'admin_santri', label: 'Data Santri', icon: Shared.icon('users'), active: active === 'admin_santri' },
      { view: 'admin_ustadz', label: 'Data Ustadz', icon: Shared.icon('teacher'), active: active === 'admin_ustadz' },
      { view: 'admin_halaqah', label: 'Halaqah', icon: Shared.icon('halaqah'), active: active === 'admin_halaqah' },
      ...(hasQuranData ? [{ view: 'admin_master', label: 'Master Surat', icon: Shared.icon('quran'), active: active === 'admin_master' }] : []),
      { group: 'Operasional' },
      { view: 'admin_absensi_ustadz', feature: 'presensi', label: 'Absensi Ustadz', icon: Shared.icon('presensi'), active: active === 'admin_absensi_ustadz' },
      { view: 'admin_spp', feature: 'spp', label: 'Pembayaran SPP', icon: Shared.icon('award'), active: active === 'admin_spp' },
      { view: 'admin_talim', feature: 'talim', label: 'Kajian', icon: Shared.icon('book'), active: active === 'admin_talim' },
      { view: 'admin_ujian', feature: 'raport', label: 'Penilaian Ujian', icon: Shared.icon('award'), active: active === 'admin_ujian' },
      { view: 'admin_libur', feature: 'presensi', label: 'Kalender Libur', icon: Shared.icon('calendar'), active: active === 'admin_libur' },
      { group: 'Laporan & Rekap' },
      { view: 'admin_rekap_setoran', feature: 'rekapSetoran', label: 'Rekap Setoran', icon: Shared.icon('setoran'), active: active === 'admin_rekap_setoran' },
      { view: 'admin_rekap_kehadiran', feature: 'presensi', label: 'Rekap Kehadiran', icon: Shared.icon('calendar'), active: active === 'admin_rekap_kehadiran' },
      { view: 'admin_laporan', feature: 'laporanPdf', label: 'Laporan Capaian', icon: Shared.icon('laporan'), active: active === 'admin_laporan' },
      { view: 'admin_laporan_murojaah', feature: 'murojaah', label: 'Laporan Murojaah', icon: Shared.icon('award'), active: active === 'admin_laporan_murojaah' },
      { view: 'admin_raport', feature: 'raport', label: 'Raport Santri', icon: Shared.icon('award'), active: active === 'admin_raport' },
      { view: 'admin_monitoring', feature: 'raport', label: 'Monitoring Pengisian', icon: Shared.icon('presensi'), active: active === 'admin_monitoring' },
      { view: 'admin_riwayat', label: 'Riwayat Setoran', icon: Shared.icon('riwayat'), active: active === 'admin_riwayat' },
      { group: 'Pengaturan & Lainnya' },
      { view: 'quran', feature: 'quran', label: 'Al-Qur\'an Digital', icon: Shared.icon('quran'), active: active === 'quran' },
      { view: 'admin_notif', feature: 'notifikasi', label: notifLabel, icon: Shared.icon('bell'), active: active === 'admin_notif' },
      { view: 'admin_settings', label: 'Pengaturan', icon: Shared.icon('settings'), active: active === 'admin_settings' }
    ]);
  }

  function navUstadz(active) {
    const session = Store.getSession();
    const unreadCount = session ? Store.notifFor(session.userId).filter(n => !n.read).length : 0;
    const notifLabel = 'Notifikasi' + (unreadCount > 0 ? ` <span class="badge blue sm" style="margin-left:4px">${unreadCount}</span>` : '');
    return [
      { group: 'Utama' },
      { view: 'ustadz_dashboard', label: 'Dashboard', icon: Shared.icon('dashboard'), active: active === 'ustadz_dashboard' },
      { group: 'Aktivitas Harian' },
      { view: 'ustadz_absensi', label: 'Absensi Santri', icon: Shared.icon('presensi'), active: active === 'ustadz_absensi' },
      { view: 'ustadz_pembelajaran', label: 'Setoran & Hafalan', icon: Shared.icon('setoran'), active: active === 'ustadz_pembelajaran' },
      { view: 'ustadz_talim', label: 'Kajian', icon: Shared.icon('book'), active: active === 'ustadz_talim' },
      { group: 'Laporan' },
      { view: 'ustadz_riwayat', label: 'Riwayat Setoran', icon: Shared.icon('riwayat'), active: active === 'ustadz_riwayat' },
      { view: 'ustadz_laporan', label: 'Laporan Capaian', icon: Shared.icon('laporan'), active: active === 'ustadz_laporan' },
      { view: 'ustadz_laporan_murojaah', label: 'Laporan Murojaah', icon: Shared.icon('award'), active: active === 'ustadz_laporan_murojaah' },
      { view: 'ustadz_notif', label: notifLabel, icon: Shared.icon('bell'), active: active === 'ustadz_notif' },
      { view: 'quran', label: 'Al-Qur\'an Digital', icon: Shared.icon('quran'), active: active === 'quran' }
    ];
  }

  /* ---------------- Dashboard ---------------- */
  function dashboard() {
    Store.checkSetoranTerlewat();
    const hasLive = Store.hasFeature('liveMonitor');
    const hasPresensi = Store.hasFeature('presensi');
    Shared.shell('admin', nav('admin_dashboard'), '');
    Shared.setHeader('Dashboard Lembaga', 'Ringkasan operasional dan capaian santri hari ini');
    if (hasLive) {
      Shared.setActions(`
        <button class="clay-btn sm primary" data-go="admin_live_monitor" style="display:inline-flex;align-items:center;gap:6px">
          <span class="live-pulse-dot" style="background:#fff"></span> Live Monitor
        </button>
      `);
    }
    const db = Store.get();
    const bulanIni = Store.todayStr().slice(0, 7);
    const hadirBulanIni = Store.dedupeKehadiran((db.kehadiran || []).filter(k => k && String(k.tanggal || '').startsWith(bulanIni)));
    const today = Store.todayStr();
    const activeU = (db.ustadz || []).filter(u => u && u.status !== 'Nonaktif');
    const activeS = (db.santri || []).filter(s => s && s.status !== 'Nonaktif');
    const uAbsen = new Set((db.absensiUstadz || []).filter(a => a.tanggal === today && a.status === 'Hadir').map(a => a.ustadzId)).size;
    const sDiabsen = new Set((db.kehadiran || []).filter(k => k.tanggal === today).map(k => k.santriId)).size;
    const sSetoran = new Set([
      ...(db.ziyadahHafalan || []).filter(z => z.tanggal === today).map(z => z.santriId),
      ...(db.tahsin || []).filter(t => t.tanggal === today).map(t => t.santriId),
      ...(db.mutqin || []).filter(m => m.tanggal === today).map(m => m.santriId),
      ...(db.ziyadahBacaan || []).filter(b => b.tanggal === today).map(b => b.santriId),
    ]).size;
    const pU = activeU.length > 0 ? Math.round((uAbsen / activeU.length) * 100) : 0;
    const pS = activeS.length > 0 ? Math.round((sDiabsen / activeS.length) * 100) : 0;
    const pSet = activeS.length > 0 ? Math.round((sSetoran / activeS.length) * 100) : 0;

    const tahsinCount = db.santri.filter(s => Store.santriHasProgram(s, 'Tahsin')).length;
    const ziyadahCount = db.santri.filter(s => Store.santriHasProgram(s, 'Ziyadah')).length;
    const mutqinCount = db.santri.filter(s => Store.santriHasProgram(s, 'Mutqin')).length;
    const totalSantri = db.santri.length || 1;

    // Banner libur lembaga (dari Settings → Kalender Libur) bila hari ini libur.
    function adminLiburBanner() {
      const info = Store.getLiburLembagaInfo(Store.todayStr());
      if (!info) return '';
      return `
        <div class="clay-card mb" style="border-left:4px solid #8b5cf6;background:#f5f3ff">
          <div class="row center" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:10px">
              <span class="badge purple">Libur Lembaga</span>
              <b>${UI.esc(info.keterangan || 'Libur Lembaga')}</b>
              <span class="muted" style="font-size:12px">Sesi: ${UI.esc(info.sesi === 'semua' ? 'Semua Sesi' : (Array.isArray(info.sesi) ? info.sesi.join(', ') : String(info.sesi)))}</span>
            </div>
            <button class="clay-btn sm ghost" data-go="admin_libur">Kelola Kalender Libur</button>
          </div>
        </div>`;
    }

    // Widget Live Glance Hari Ini di Dashboard
    function adminLiveMonitorWidget() {
      return `
        <div class="clay-card mb live-glance-bar">
          <div class="live-glance-content">
            <span class="badge live"><span class="live-pulse-dot"></span> LIVE MONITOR</span>
            <div class="live-glance-stats">
              <span><b>${sDiabsen}/${activeS.length}</b> Diabsen</span>
              <span class="dot-sep">·</span>
              <span><b>${sSetoran}</b> Setoran</span>
              <span class="dot-sep">·</span>
              <span><b>${uAbsen}/${activeU.length}</b> Guru</span>
            </div>
          </div>
          <button class="clay-btn sm ghost live-glance-btn" data-go="admin_live_monitor">
            Detail ➜
          </button>
        </div>`;
    }

    // Rekap absensi per halaqah × sesi hari ini
    function adminRekapAbsensiHariIni() {
      const SESI_HARI = Store.sesiList();
      const rows = db.halaqah.map(h => {
        const uIds = Store.ustadzIdsForHalaqah(h);
        const cells = SESI_HARI.map(sesi => {
          const recs = (db.absensiUstadz || []).filter(a =>
            a.tanggal === today && a.sesi === sesi && uIds.includes(a.ustadzId));
          if (recs.some(r => r.status === 'Libur')) return '<td class="center"><span class="badge purple sm">Libur</span></td>';
          if (!recs.length) return '<td class="center"><span class="badge warn sm">Belum</span></td>';
          const uniq = [...new Set(recs.map(r => r.status))];
          return `<td class="center"><span class="badge ${uniq.every(s => s === 'Hadir') ? 'green' : 'blue'} sm">${UI.esc(uniq.join('+'))}</span></td>`;
        }).join('');
        const belumSesi = SESI_HARI.filter(sesi => !(db.absensiUstadz || []).some(a =>
          a.tanggal === today && a.sesi === sesi && uIds.includes(a.ustadzId)));
        return `<tr>
          <td><b>${UI.esc(h.nama)}</b></td>${cells}
          <td class="center">${(belumSesi.length && uIds.length)
            ? `<button class="clay-btn sm ghost" data-libur-cepat="${UI.esc(h.nama)}" style="font-size:11px;padding:3px 7px">Libur</button>`
            : '<span class="muted" style="font-size:11px">-</span>'}</td>
        </tr>`;
      }).join('');

      const mobileCards = db.halaqah.map(h => {
        const uIds = Store.ustadzIdsForHalaqah(h);
        const belumSesi = SESI_HARI.filter(sesi => !(db.absensiUstadz || []).some(a =>
          a.tanggal === today && a.sesi === sesi && uIds.includes(a.ustadzId)));
        const chips = SESI_HARI.map(sesi => {
          const recs = (db.absensiUstadz || []).filter(a =>
            a.tanggal === today && a.sesi === sesi && uIds.includes(a.ustadzId));
          let badge = '<span class="badge warn sm">Belum</span>';
          if (recs.some(r => r.status === 'Libur')) badge = '<span class="badge purple sm">Libur</span>';
          else if (recs.length) {
            const uniq = [...new Set(recs.map(r => r.status))];
            badge = `<span class="badge ${uniq.every(s => s === 'Hadir') ? 'green' : 'blue'} sm">${UI.esc(uniq.join('+'))}</span>`;
          }
          return `<div class="h-sesi-chip"><span class="h-sesi-lbl">${sesi}</span>${badge}</div>`;
        }).join('');

        return `
          <div class="h-absen-item">
            <div class="row center" style="justify-content:space-between;margin-bottom:8px">
              <b style="font-size:13px;color:var(--text)">${UI.esc(h.nama)}</b>
              ${(belumSesi.length && uIds.length)
                ? `<button class="clay-btn sm ghost" data-libur-cepat="${UI.esc(h.nama)}" style="font-size:11px;padding:2px 8px">Liburkan</button>`
                : ''}
            </div>
            <div class="h-chips-grid">${chips}</div>
          </div>
        `;
      }).join('');

      if (!db.halaqah.length) return '';
      return `
        <div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div class="section-title" style="margin:0">Status Absensi Halaqah Hari Ini</div>
            <button class="clay-btn sm ghost" data-go="admin_libur">+ Kalender Libur</button>
          </div>
          <div class="muted" style="font-size:12px;margin:4px 0 12px;line-height:1.4">Pantau kehadiran ustadz di tiap sesi hari ini.</div>
          <!-- Desktop Table (>= 640px) -->
          <div class="table-wrap desktop-only"><table class="clay-table">
            <thead><tr><th>Halaqah</th>${SESI_HARI.map(s => `<th class="center">${s}</th>`).join('')}<th class="center">Aksi</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
          <!-- Mobile Card List (< 640px) -->
          <div class="h-absen-mobile-list mobile-only">${mobileCards}</div>
        </div>`;
    }

    const halaqahData = db.halaqah.map(h => {
      const ss = db.santri.filter(s => Store.santriHasHalaqah(s, h));
      const avg = ss.length ? Math.round(ss.reduce((a, s) => { const hh = Store.totalHafalanSantri(s.id); return a + (hh ? hh.pages : 0); }, 0) / ss.length) : 0;
      return { label: h.nama.replace('Halaqah ', 'H'), value: avg };
    });

    const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const kehadiranData = days.map(d => ({
      label: d,
      value: hadirBulanIni.filter(k => new Date(k.tanggal + 'T12:00:00').getDay() === (days.indexOf(d) + 1) % 7).length
    }));
    const hasHafalanChart = Store.hasFeature('ziyadah') || Store.hasFeature('mutqin');

    // Banner notifikasi tagihan / masa tenggang layanan lembaga untuk Admin.
    const subNotice = Store.subscriptionNotice();
    const subFmtRp = n => (Number(n) > 0 ? ' sebesar <b>Rp ' + Number(n).toLocaleString('id-ID') + '</b>' : '');
    const subWarningBanner = (subNotice && (subNotice.isBillingDue || subNotice.isGrace || subNotice.isAutoSuspended)) ? `
      <div class="clay-card mb" style="border-left:4px solid ${subNotice.isGrace || subNotice.isAutoSuspended ? '#ef4444' : '#f59e0b'};background:${subNotice.isGrace || subNotice.isAutoSuspended ? '#fef2f2' : '#fffbeb'}">
        <div class="row center" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
          <div style="font-size:13px;color:${subNotice.isGrace || subNotice.isAutoSuspended ? '#991b1b' : '#92400e'};flex:1;min-width:220px">
            ${subNotice.isGrace
              ? `<b>Masa Tenggang Layanan Aplikasi:</b> Jatuh tempo <b>${UI.esc(UI.fmtDate(subNotice.validUntil))}</b> sudah lewat (${Math.abs(subNotice.daysLeft)} hari). Tagihan${subFmtRp(subNotice.nominal)} harus dilunasi sebelum disuspend otomatis pada <b>${UI.esc(UI.fmtDate(subNotice.suspendDate))}</b> (${subNotice.daysToSuspend} hari lagi).`
              : `<b>Notifikasi Tagihan Layanan Aplikasi:</b> Penagihan dimulai <b>${UI.esc(UI.fmtDate(subNotice.effectiveBillingDate))}</b>${subFmtRp(subNotice.nominal)}, jatuh tempo <b>${UI.esc(UI.fmtDate(subNotice.validUntil))}</b> (${subNotice.daysLeft <= 0 ? 'hari ini' : subNotice.daysLeft + ' hari lagi'}). Batas masa tenggang (${subNotice.graceDays} hari) s.d. <b>${UI.esc(UI.fmtDate(subNotice.suspendDate))}</b>.`
            }
            ${subNotice.note ? `<div style="margin-top:4px;font-size:12px">Info Pengelola: ${UI.esc(subNotice.note)}</div>` : ''}
          </div>
          <button class="clay-btn sm ghost" type="button" data-go="admin_settings">Cek Tagihan</button>
        </div>
      </div>` : '';

    const hasSpp = Store.hasFeature('spp');
    const sppOverdue = hasSpp ? activeS.filter(s => Store.sppStatusSantri(s).status === 'Jatuh Tempo').length : 0;
    const sppLunas = hasSpp ? activeS.filter(s => Store.sppStatusSantri(s).status === 'Lunas').length : 0;

    function adminHalaqahAndRecentWidget() {
      const monthRows = [];
      const fmtSurahRange = r => (typeof formatSetoranLabel === 'function' ? formatSetoranLabel(r) : `${r.sAwal || ''}:${r.aAwal || ''}`);
      if (Store.hasFeature('tahsin')) (db.tahsin || []).forEach(r => r && monthRows.push({ santriId: r.santriId, tanggal: r.tanggal, created: r._created || 0, program: 'Tahsin', badge: 'blue', detail: `Hal ${r.halAwal || 0}-${r.halAkhir || 0}`, nilai: r.nilai }));
      if (Store.hasFeature('ziyadah')) (db.ziyadahHafalan || []).forEach(r => r && monthRows.push({ santriId: r.santriId, tanggal: r.tanggal, created: r._created || 0, program: 'Ziyadah', badge: 'green', detail: fmtSurahRange(r), nilai: r.nilai }));
      if (Store.hasFeature('mutqin')) (db.mutqin || []).forEach(r => r && monthRows.push({ santriId: r.santriId, tanggal: r.tanggal, created: r._created || 0, program: 'Mutqin', badge: 'warn', detail: fmtSurahRange(r), nilai: r.nilai }));
      if (Store.hasFeature('murojaah')) (db.murojaah || []).forEach(r => r && monthRows.push({ santriId: r.santriId, tanggal: r.tanggal, created: r._created || 0, program: 'Murojaah', badge: 'purple', detail: fmtSurahRange(r), nilai: r.nilai }));

      const recent = monthRows.slice().sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || (b.created - a.created)).slice(0, 6);
      const halaqahRows = (db.halaqah || []).map(h => {
        const santris = activeS.filter(s => Store.santriHasHalaqah(s, h));
        const ids = new Set(santris.map(s => s.id));
        const bulanCount = monthRows.filter(r => String(r.tanggal || '').startsWith(bulanIni) && ids.has(r.santriId)).length;
        return `<tr>
          <td><b>${UI.esc(h.nama)}</b><div class="muted" style="font-size:11.5px">${UI.esc(Store.ustadzNamesForHalaqah(h).join(', ') || 'Belum ada ustadz')}</div></td>
          <td class="center"><span class="badge blue sm">${UI.esc(h.level || '-')}</span></td>
          <td class="center"><b>${santris.length}</b></td>
          <td class="center"><b>${bulanCount}x</b></td>
        </tr>`;
      }).join('');

      const recentHtml = recent.length ? `
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Santri</th><th>Program</th><th>Capaian</th><th class="center">Nilai</th><th>Tanggal</th></tr></thead>
          <tbody>${recent.map(r => {
            const santriObj = Store.findSantri(r.santriId);
            return `<tr>
              <td><b>${UI.esc(santriObj ? santriObj.nama : '-')}</b></td>
              <td><span class="badge ${r.badge} sm">${UI.esc(r.program)}</span></td>
              <td style="font-size:12.5px">${UI.esc(r.detail)}</td>
              <td class="center">${r.nilai !== undefined && r.nilai !== null && r.nilai !== '' ? `<b>${UI.esc(r.nilai)}</b>` : '-'}</td>
              <td class="muted" style="font-size:12px">${UI.esc(UI.fmtDate(r.tanggal))}</td>
            </tr>`;
          }).join('')}</tbody>
        </table></div>` : '<div class="empty">Belum ada setoran tercatat.</div>';

      return `
        <div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;margin-bottom:10px">
            <div class="section-title" style="margin:0">Ringkasan Halaqah &amp; Setoran Bulan Ini</div>
            <button class="clay-btn sm ghost" data-go="admin_halaqah">Kelola Halaqah</button>
          </div>
          <div class="table-wrap"><table class="clay-table">
            <thead><tr><th>Halaqah &amp; Pembimbing</th><th class="center">Level</th><th class="center">Santri</th><th class="center">Setoran Bln Ini</th></tr></thead>
            <tbody>${halaqahRows || '<tr><td colspan="4"><div class="empty">Belum ada halaqah.</div></td></tr>'}</tbody>
          </table></div>
        </div>
        <div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;margin-bottom:10px">
            <div class="section-title" style="margin:0">Setoran Terbaru</div>
            <button class="clay-btn sm ghost" data-go="admin_riwayat">Lihat Riwayat</button>
          </div>
          ${recentHtml}
        </div>`;
    }

    function adminSppSummaryWidget() {
      if (!hasSpp) return '';
      const rows = activeS.map(s => ({ s, info: Store.sppStatusSantri(s, bulanIni) }));
      const totalMasuk = rows.filter(x => x.info.status === 'Lunas').reduce((sum, x) => sum + (Number(x.info.paidRec?.nominal ?? x.info.nominal) || 0), 0);
      const pending = rows.filter(x => x.info.status === 'Jatuh Tempo' || x.info.status === 'Belum Bayar').slice(0, 5);
      return `
        <div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;margin-bottom:10px;gap:8px;flex-wrap:wrap">
            <div>
              <div class="section-title" style="margin:0">Ringkasan SPP (${UI.esc(Shared.bulanLabel(bulanIni))})</div>
              <div class="muted" style="font-size:12px">Terkumpul: <b>Rp ${totalMasuk.toLocaleString('id-ID')}</b> · Lunas: <b>${sppLunas}/${activeS.length}</b> santri</div>
            </div>
            <button class="clay-btn sm ghost" data-go="admin_spp">Kelola SPP</button>
          </div>
          ${pending.length ? `
            <div class="table-wrap"><table class="clay-table">
              <thead><tr><th>Santri</th><th>Nominal</th><th>Status</th></tr></thead>
              <tbody>${pending.map(x => `<tr>
                <td><b>${UI.esc(x.s.nama)}</b></td>
                <td>Rp ${Number(x.info.nominal).toLocaleString('id-ID')}</td>
                <td><span class="badge ${x.info.status === 'Jatuh Tempo' ? 'danger' : 'warn'} sm">${UI.esc(x.info.status)}</span></td>
              </tr>`).join('')}</tbody>
            </table></div>` : '<div class="muted" style="font-size:13px">Semua santri aktif sudah lunas atau bebas SPP bulan ini.</div>'}
        </div>`;
    }

    const content = `
      ${subWarningBanner}
      <div class="grid kpi mb">
        ${Shared.statCard(Shared.ICONS.users, db.santri.length, 'Total Santri Aktif', 'var(--primary)')}
        ${hasPresensi ? Shared.statCard(Shared.ICONS.presensi, sDiabsen + ' / ' + activeS.length, 'Kehadiran Santri Hari Ini', '#2563eb') : ''}
        ${Shared.statCard(Shared.ICONS.setoran, sSetoran + ' Santri', 'Sudah Setoran Hari Ini', '#10b981')}
        ${hasPresensi ? Shared.statCard(Shared.ICONS.teacher, uAbsen + ' / ' + activeU.length, 'Guru Hadir Hari Ini', '#8b5cf6') : ''}
        ${hasSpp ? Shared.statCard(Shared.ICONS.award, sppLunas + ' / ' + activeS.length, sppOverdue ? `SPP Lunas (${sppOverdue} Jatuh Tempo)` : 'SPP Lunas Bulan Ini', sppOverdue ? '#ef4444' : '#0d9488') : ''}
      </div>

      ${hasPresensi ? adminLiburBanner() : ''}

      <div class="grid cols-main-side">
        <div>
          ${hasLive ? adminLiveMonitorWidget() : ''}
          ${hasPresensi ? adminRekapAbsensiHariIni() : ''}

          ${(hasHafalanChart || hasPresensi) ? `<div class="grid ${hasHafalanChart && hasPresensi ? 'cols-2 ' : ''}mb">
            ${hasHafalanChart ? `<div class="clay-card">
              <div class="section-title">Rata-rata Hafalan per Halaqah</div>
              <div class="muted" style="font-size:12px;margin-bottom:8px">Halaman rata-rata yang disetor santri</div>
              ${Shared.barChart(halaqahData, Math.max(1, ...halaqahData.map(d => d.value)))}
            </div>` : ''}
            ${hasPresensi ? `<div class="clay-card">
              <div class="section-title">Tren Kehadiran Mingguan</div>
              <div class="muted" style="font-size:12px;margin-bottom:8px">Akumulasi kehadiran per hari</div>
              ${Shared.barChart(kehadiranData, Math.max(1, ...kehadiranData.map(d => d.value)))}
            </div>` : ''}
          </div>` : ''}

          ${adminHalaqahAndRecentWidget()}
          ${adminSppSummaryWidget()}
        </div>

        <div>
          <div class="clay-card mb">
            <div class="section-title">Aksi Cepat Admin</div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button class="clay-btn primary" data-go="admin_santri" style="justify-content:flex-start">
                + Data Santri Baru
              </button>
              <button class="clay-btn ghost" data-go="admin_ustadz" style="justify-content:flex-start">
                + Data Ustadz Baru
              </button>
              <button class="clay-btn ghost" data-go="admin_halaqah" style="justify-content:flex-start">
                + Kelola Halaqah
              </button>
              ${Store.hasFeature('raport') ? `<button class="clay-btn ghost" data-go="admin_ujian" style="justify-content:flex-start">
                Penilaian &amp; Halaqah Ujian
              </button>` : ''}
              ${hasSpp ? `<button class="clay-btn ghost" data-go="admin_spp" style="justify-content:flex-start">
                Pembayaran SPP${sppOverdue ? ` <span class="badge danger sm" style="margin-left:auto">${sppOverdue} Jatuh Tempo</span>` : ''}
              </button>` : ''}
              ${Store.hasFeature('importExcel') ? `<button class="clay-btn ghost" id="qa-import" style="justify-content:flex-start">
                Import Data Santri / Excel
              </button>` : ''}
            </div>
          </div>

          ${(Store.hasFeature('tahsin') || Store.hasFeature('ziyadah') || Store.hasFeature('mutqin')) ? `
          <div class="clay-card mb">
            <div class="section-title">Sebaran Program Santri</div>
            <div style="display:flex;flex-direction:column;gap:12px">
              ${Store.hasFeature('tahsin') ? `<div>
                <div class="row" style="justify-content:space-between;margin-bottom:4px;font-size:12.5px">
                  <span>Tahsin Al-Qur'an</span>
                  <b>${tahsinCount} Santri (${Math.round((tahsinCount / totalSantri) * 100)}%)</b>
                </div>
                <div style="height:6px;background:var(--slate-100);border-radius:4px;overflow:hidden">
                  <div style="height:100%;background:#10b981;width:${Math.round((tahsinCount / totalSantri) * 100)}%"></div>
                </div>
              </div>` : ''}
              ${Store.hasFeature('ziyadah') ? `<div>
                <div class="row" style="justify-content:space-between;margin-bottom:4px;font-size:12.5px">
                  <span>Ziyadah Hafalan Baru</span>
                  <b>${ziyadahCount} Santri (${Math.round((ziyadahCount / totalSantri) * 100)}%)</b>
                </div>
                <div style="height:6px;background:var(--slate-100);border-radius:4px;overflow:hidden">
                  <div style="height:100%;background:#2563eb;width:${Math.round((ziyadahCount / totalSantri) * 100)}%"></div>
                </div>
              </div>` : ''}
              ${Store.hasFeature('mutqin') ? `<div>
                <div class="row" style="justify-content:space-between;margin-bottom:4px;font-size:12.5px">
                  <span>Mutqin &amp; Penguatan</span>
                  <b>${mutqinCount} Santri (${Math.round((mutqinCount / totalSantri) * 100)}%)</b>
                </div>
                <div style="height:6px;background:var(--slate-100);border-radius:4px;overflow:hidden">
                  <div style="height:100%;background:#f59e0b;width:${Math.round((mutqinCount / totalSantri) * 100)}%"></div>
                </div>
              </div>` : ''}
            </div>
          </div>` : ''}

          ${(Store.hasFeature('ziyadah') || Store.hasFeature('mutqin')) ? `
          <div class="clay-card mb">
            <div class="section-title">Peringkat Capaian Halaqah</div>
            <div style="display:flex;flex-direction:column;gap:6px">
              ${db.halaqah.slice(0, 5).map((h, i) => {
                const ss = db.santri.filter(s => Store.santriHasHalaqah(s, h));
                const total = ss.reduce((a, s) => { const hh = Store.totalHafalanSantri(s.id); return a + (hh ? hh.pages : 0); }, 0);
                return `<div class="row center" style="justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--slate-100)">
                  <div style="font-size:13px"><b>#${i + 1}</b> ${UI.esc(h.nama)}</div>
                  <span class="badge green sm">${total} hlm</span>
                </div>`;
              }).join('')}
            </div>
          </div>` : ''}

          <div class="clay-card mb">
            <div class="section-title">Aktivitas Terakhir</div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${(db.logAktivitas || []).slice(0, 5).map(l => `<div style="border-bottom:1px solid var(--slate-100);padding-bottom:6px">
                <div style="font-size:12.5px;color:var(--text)">${UI.esc(l.aksi)}</div>
                <div class="muted" style="font-size:11px;margin-top:2px">${UI.fmtDateTime(l.tanggal)}</div>
              </div>`).join('') || '<div class="empty" style="padding:16px 0">Belum ada aktivitas.</div>'}
            </div>
          </div>
        </div>
      </div>`;
    document.getElementById('view-content').innerHTML = content;
    document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => App.navigate(b.dataset.go));
    // Libur cepat dari tabel rekap: meliburkan semua sesi hari ini untuk satu
    // halaqah tanpa membuka dialog panjang (dipakai saat halaqah lupa absen).
    document.querySelectorAll('[data-libur-cepat]').forEach(btn => {
      btn.onclick = () => {
        const hNama = btn.dataset.liburCepat;
        const halaqah = db.halaqah.find(h => h.nama === hNama);
        if (!halaqah) return;
        const uId = Store.ustadzIdsForHalaqah(halaqah)[0];
        if (!uId) { UI.toast('Halaqah belum punya ustadz pengampu', 'error'); return; }
        UI.confirmDialog(
          'Libur Semua Sesi',
          `Halaqah <b>${UI.esc(hNama)}</b> akan dicatat <b>Libur</b> untuk semua sesi hari ini (${UI.fmtDate(Store.todayStr())}). Seluruh santri tidak terhitung Alfa. Lanjutkan?`,
          async () => {
            const sesiAll = Store.sesiList();
            const ok = await Store.liburkanHalaqah(uId, sesiAll, hNama, 'Libur (diatur admin)', Store.todayStr());
            if (ok) {
              UI.toast(`Halaqah ${hNama} diliburkan semua sesi ✓`, 'success');
              dashboard();
            }
          }
        );
      };
    });
    const imp = document.getElementById('qa-import'); if (imp) imp.onclick = () => importSantriDialog();
  }

  /* ---------------- Live Monitor ---------------- */
  function liveMonitor() {
    const session = Store.getSession();
    const role = session?.role || 'admin';
    Shared.shell(role, nav('admin_live_monitor'), '');
    Shared.setHeader('Live Monitor', 'Pantau real-time kehadiran guru, santri, dan progres setoran harian');
    if (Store.hasFeature('exportExcel')) {
      Shared.setActions(`
        <button class="clay-btn sm secondary" id="btn-export-live-xlsx">Export Excel</button>
      `);
    }

    let currentDate = Store.todayStr();
    let currentSesi = ''; // '' = Semua Sesi
    let currentHalaqah = '';
    let currentTab = 'guru'; // 'guru' | 'santri' | 'setoran' | 'halaqah'
    let guruSubFilter = 'all'; // 'all' | 'sudah' | 'belum'
    let santriSubFilter = 'all'; // 'all' | 'sudah' | 'belum'
    let santriStatusFilter = ''; // '' | 'Hadir' | 'Izin' | 'Sakit' | 'Alfa' | 'Belum'
    let setoranSubFilter = 'all'; // 'all' | 'sudah' | 'belum'
    let setoranTypeFilter = ''; // '' | 'Ziyadah Hafalan' | 'Tahsin' | 'Mutqin' | 'Ziyadah Bacaan'
    let searchTerm = '';
    let autoRefresh = true;
    let autoRefreshSeconds = 30;
    let countdown = autoRefreshSeconds;
    let timerId = null;

    const SESI_LIST = Store.sesiList();

    function cleanPhone(raw) {
      if (!raw) return '';
      let num = String(raw).replace(/[^0-9]/g, '');
      if (num.startsWith('0')) num = '62' + num.slice(1);
      return num;
    }

    function ustadzNameById(id) {
      const db = Store.get();
      const u = (db.ustadz || []).find(x => x.id === id);
      return u ? u.nama : '-';
    }

    function formatSesiTime(waktu) {
      if (!waktu) return '';
      const d = new Date(waktu);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(/\./g, ':');
      }
      return waktu.includes('T') ? waktu.split('T')[1].slice(0, 5) : (waktu.length >= 16 ? waktu.slice(11, 16) : '');
    }

    function renderSesiPill(r) {
      if (!r) return `<span class="live-sesi-pill belum">Belum</span>`;
      const st = r.status || '';
      const cls = st === 'Hadir' ? 'hadir' : (st === 'Izin' ? 'izin' : (st === 'Sakit' ? 'sakit' : (st === 'Alfa' ? 'alfa' : (st === 'Libur' ? 'libur' : 'belum'))));
      const time = formatSesiTime(r.waktu);
      return `<span class="live-sesi-pill ${cls}">${UI.esc(st)}${time ? ` <small>${time}</small>` : ''}</span>`;
    }

    function computeData() {
      const db = Store.get();
      let activeUstadz = (db.ustadz || []).filter(u => u.status !== 'Nonaktif');
      let activeSantri = (db.santri || []).filter(s => s.status !== 'Nonaktif');

      // Filter by halaqah
      if (currentHalaqah) {
        const targetH = (db.halaqah || []).find(h => h.id === currentHalaqah);
        if (targetH) {
          activeUstadz = activeUstadz.filter(u => Store.halaqahHasUstadz(targetH, u));
          activeSantri = activeSantri.filter(s => Store.santriHasHalaqah(s, targetH));
        }
      }

      // Filter by search
      const term = searchTerm.toLowerCase().trim();

      // Attendance records for selected date
      const auRecords = (db.absensiUstadz || []).filter(a => a.tanggal === currentDate);
      const kRecords = (db.kehadiran || []).filter(k => k.tanggal === currentDate);

      // Setoran records for selected date
      const zHafalan = (db.ziyadahHafalan || []).filter(z => z.tanggal === currentDate);
      const zBacaan = (db.ziyadahBacaan || []).filter(b => b.tanggal === currentDate);
      const tahsin = (db.tahsin || []).filter(t => t.tanggal === currentDate);
      const mutqin = (db.mutqin || []).filter(m => m.tanggal === currentDate);
      const murojaah = (db.murojaah || []).filter(m => m.tanggal === currentDate);

      // 1. Process Guru data
      const guruList = activeUstadz.map(u => {
        const assignedHalaqah = (db.halaqah || []).filter(h => Store.halaqahHasUstadz(h, u));
        const halaqahNames = assignedHalaqah.map(h => h.nama).join(', ') || u.halaqah || '-';
        const uRecs = auRecords.filter(a => a.ustadzId === u.id);

        const sesiMap = {};
        SESI_LIST.forEach(s => {
          sesiMap[s] = uRecs.find(a => a.sesi === s) || null;
        });

        let sudah = false;
        let status = 'Belum Absen';
        let waktuTerakhir = '';
        let catatanTerakhir = '';

        if (currentSesi) {
          const recS = uRecs.find(a => Store.isTalimSesi(currentSesi) ? Store.isTalimSesi(a.sesi) : a.sesi === currentSesi);
          if (Store.isTalimSesi(currentSesi)) sesiMap[currentSesi] = recS || null;
          sudah = !!recS;
          status = recS ? recS.status : 'Belum Absen';
          waktuTerakhir = recS?.waktu ? UI.fmtDateTime(recS.waktu) : '-';
          catatanTerakhir = recS?.catatan || '';
        } else {
          sudah = uRecs.length > 0;
          status = uRecs.length === 0 ? 'Belum Absen' : (uRecs.length === SESI_LIST.length ? 'Lengkap Semua Sesi' : `${uRecs.length}/${SESI_LIST.length} Sesi`);
          const sorted = uRecs.slice().sort((a, b) => (b.waktu || '').localeCompare(a.waktu || ''));
          waktuTerakhir = sorted[0]?.waktu ? UI.fmtDateTime(sorted[0].waktu) : '-';
          catatanTerakhir = sorted[0]?.catatan || '';
        }

        return {
          id: u.id,
          nama: u.nama,
          noHp: u.noHp || '',
          halaqah: halaqahNames,
          sesiMap,
          sudah,
          status,
          waktuTerakhir,
          catatanTerakhir,
          rawRecords: uRecs
        };
      });

      // 2. Process Santri Attendance data
      const santriList = activeSantri.map(s => {
        const hObj = (db.halaqah || []).find(h => Store.santriHasHalaqah(s, h));
        const halaqahName = hObj ? hObj.nama : (s.halaqah || '-');
        const pengampuNames = hObj ? Store.ustadzNamesForHalaqah(hObj).join(', ') : '-';
        const pengampuUstadz = hObj ? activeUstadz.filter(u => Store.halaqahHasUstadz(hObj, u)) : [];
        const ustadzSudahAbsen = pengampuUstadz.length > 0 && pengampuUstadz.some(u => auRecords.some(a => a.ustadzId === u.id));

        const sRecs = kRecords.filter(k => k.santriId === s.id);
        const sesiMap = {};
        SESI_LIST.forEach(ses => {
          sesiMap[ses] = sRecs.find(k => k.sesi === ses) || null;
        });

        let sudahDiabsen = false;
        let status = 'Belum Diabsen';
        if (currentSesi) {
          const recS = sRecs.find(k => Store.isTalimSesi(currentSesi) ? Store.isTalimSesi(k.sesi) : k.sesi === currentSesi);
          if (Store.isTalimSesi(currentSesi)) sesiMap[currentSesi] = recS || null;
          sudahDiabsen = !!recS;
          status = recS ? recS.status : 'Belum Diabsen';
        } else {
          sudahDiabsen = sRecs.length > 0;
          status = sRecs.length === 0 ? 'Belum Diabsen' : `${sRecs.length}/${SESI_LIST.length} Sesi Diabsen`;
        }

        return {
          id: s.id,
          nama: s.nama,
          nis: s.nis || '',
          jk: s.jk || '-',
          tingkat: Store.tingkatForSantri(s) || '-',
          kelas: Store.kelasForSantri(s) || '-',
          halaqah: halaqahName,
          pengampu: pengampuNames,
          ustadzSudahAbsen,
          sesiMap,
          sudahDiabsen,
          status,
          rawRecords: sRecs
        };
      });

      // 3. Process Santri Setoran data
      const setoranList = activeSantri.map(s => {
        const hObj = (db.halaqah || []).find(h => Store.santriHasHalaqah(s, h));
        const halaqahName = hObj ? hObj.nama : (s.halaqah || '-');

        const items = [];
        zHafalan.filter(z => z.santriId === s.id).forEach(z => {
          items.push({
            tipe: 'Ziyadah Hafalan',
            badgeClass: 'green',
            desc: (typeof formatSetoranLabel === 'function' ? formatSetoranLabel(z) : `${z.sAwal || ''}:${z.aAwal || ''}`),
            nilai: z.nilai || '-',
            catatan: z.catatan || '',
            ustadz: ustadzNameById(z.ustadzId),
            waktu: z._created ? UI.fmtDateTime(z._created) : '-'
          });
        });
        tahsin.filter(t => t.santriId === s.id).forEach(t => {
          items.push({
            tipe: 'Tahsin',
            badgeClass: 'blue',
            desc: `Jilid ${t.jilid || '-'} Hlm ${t.halaman || '-'} Ayat ${t.ayat || '-'}`,
            nilai: t.nilai || '-',
            catatan: t.catatan || '',
            ustadz: ustadzNameById(t.ustadzId),
            waktu: t._created ? UI.fmtDateTime(t._created) : '-'
          });
        });
        mutqin.filter(m => m.santriId === s.id).forEach(m => {
          const sA = (typeof getSurah === 'function' && m.sAwal) ? getSurah(m.sAwal) : null;
          const sK = (typeof getSurah === 'function' && m.sAkhir) ? getSurah(m.sAkhir) : null;
          const awal = sA ? `${sA.latin}:${m.aAwal || 1}` : (m.sAwal ? `${m.sAwal}:${m.aAwal || 1}` : '');
          const akhir = sK ? `${sK.latin}:${m.aAkhir || 1}` : (m.sAkhir ? `${m.sAkhir}:${m.aAkhir || 1}` : '');
          const rentang = (awal && akhir) ? `${awal} → ${akhir}` : (akhir || awal || '-');
          const total = m.totalHafalan ? ` (${m.totalHafalan} hlm)` : '';
          items.push({
            tipe: 'Mutqin',
            badgeClass: 'purple',
            desc: `${rentang}${total}`,
            nilai: m.nilai || '-',
            catatan: m.catatan || '',
            ustadz: ustadzNameById(m.ustadzId),
            waktu: m._created ? UI.fmtDateTime(m._created) : '-'
          });
        });
        murojaah.filter(m => m.santriId === s.id).forEach(m => {
          items.push({
            tipe: 'Murojaah',
            badgeClass: 'purple',
            desc: (typeof formatSetoranLabel === 'function' ? formatSetoranLabel(m) : `${m.sAwal || ''}:${m.aAwal || ''}`),
            nilai: m.nilai === null || m.nilai === undefined || m.nilai === '' ? '-' : m.nilai,
            catatan: m.catatan || '',
            ustadz: ustadzNameById(m.ustadzId),
            waktu: m._created ? UI.fmtDateTime(m._created) : '-'
          });
        });
        zBacaan.filter(b => b.santriId === s.id).forEach(b => {
          const surahObj = (typeof getSurah === 'function' && b.surah) ? getSurah(b.surah) : null;
          items.push({
            tipe: 'Ziyadah Bacaan',
            badgeClass: 'cream',
            desc: `Binnazhar ${surahObj ? surahObj.latin : ''} (Ayat ${b.ayat || '-'})`,
            nilai: b.nilai || '-',
            catatan: b.catatan || '',
            ustadz: ustadzNameById(b.ustadzId),
            waktu: b._created ? UI.fmtDateTime(b._created) : '-'
          });
        });

        return {
          id: s.id,
          nama: s.nama,
          nis: s.nis || '',
          halaqah: halaqahName,
          items,
          sudahSetor: items.length > 0
        };
      });

      // 4. Halaqah Matrix Summary
      const halaqahList = (db.halaqah || []).map(h => {
        const hSantri = santriList.filter(s => Store.santriHasHalaqah(s, h));
        const hUstadz = guruList.filter(u => Store.halaqahHasUstadz(h, u));
        const ustadzAbsenCount = hUstadz.filter(u => u.sudah).length;
        const santriDiabsenCount = hSantri.filter(s => s.sudahDiabsen).length;
        const santriSetorCount = setoranList.filter(s => Store.santriHasHalaqah(s, h) && s.sudahSetor).length;
        const belumSetorNames = setoranList.filter(s => Store.santriHasHalaqah(s, h) && !s.sudahSetor).map(s => s.nama);

        return {
          id: h.id,
          nama: h.nama,
          level: h.level || '',
          ustadzNames: Store.ustadzNamesForHalaqah(h).join(', ') || 'Belum ada pengampu',
          hUstadzTotal: hUstadz.length,
          ustadzAbsenCount,
          hSantriTotal: hSantri.length,
          santriDiabsenCount,
          santriSetorCount,
          persenAbsen: hSantri.length > 0 ? Math.round((santriDiabsenCount / hSantri.length) * 100) : 0,
          persenSetor: hSantri.length > 0 ? Math.round((santriSetorCount / hSantri.length) * 100) : 0,
          belumSetorNames
        };
      });

      // Filtered lists for view
      let displayGuru = guruList;
      if (term) displayGuru = displayGuru.filter(g => g.nama.toLowerCase().includes(term) || g.halaqah.toLowerCase().includes(term));
      if (guruSubFilter === 'sudah') displayGuru = displayGuru.filter(g => g.sudah);
      else if (guruSubFilter === 'belum') displayGuru = displayGuru.filter(g => !g.sudah);

      let displaySantri = santriList;
      if (term) displaySantri = displaySantri.filter(s => s.nama.toLowerCase().includes(term) || s.nis.toLowerCase().includes(term) || s.halaqah.toLowerCase().includes(term));
      if (santriSubFilter === 'sudah') displaySantri = displaySantri.filter(s => s.sudahDiabsen);
      else if (santriSubFilter === 'belum') displaySantri = displaySantri.filter(s => !s.sudahDiabsen);
      if (santriStatusFilter) {
        displaySantri = displaySantri.filter(s => {
          if (santriStatusFilter === 'Belum') return !s.sudahDiabsen;
          if (currentSesi) return s.sesiMap[currentSesi]?.status === santriStatusFilter;
          return Object.values(s.sesiMap).some(r => r?.status === santriStatusFilter);
        });
      }

      let displaySetoran = setoranList;
      if (term) displaySetoran = displaySetoran.filter(s => s.nama.toLowerCase().includes(term) || s.halaqah.toLowerCase().includes(term));
      if (setoranSubFilter === 'sudah') displaySetoran = displaySetoran.filter(s => s.sudahSetor);
      else if (setoranSubFilter === 'belum') displaySetoran = displaySetoran.filter(s => !s.sudahSetor);
      if (setoranTypeFilter) {
        displaySetoran = displaySetoran.filter(s => s.items.some(it => it.tipe === setoranTypeFilter));
      }

      let displayHalaqah = halaqahList;
      if (term) displayHalaqah = displayHalaqah.filter(h => h.nama.toLowerCase().includes(term) || h.ustadzNames.toLowerCase().includes(term));

      // Global Totals
      const totalGuru = guruList.length;
      const guruSudah = guruList.filter(g => g.sudah).length;
      const guruBelum = totalGuru - guruSudah;
      const persenGuru = totalGuru > 0 ? Math.round((guruSudah / totalGuru) * 100) : 0;

      const totalSantri = santriList.length;
      const santriDiabsen = santriList.filter(s => s.sudahDiabsen).length;
      const santriBelum = totalSantri - santriDiabsen;
      const persenSantriAbsen = totalSantri > 0 ? Math.round((santriDiabsen / totalSantri) * 100) : 0;

      const santriSudahSetor = setoranList.filter(s => s.sudahSetor).length;
      const santriBelumSetor = totalSantri - santriSudahSetor;
      const persenSetoran = totalSantri > 0 ? Math.round((santriSudahSetor / totalSantri) * 100) : 0;

      return {
        guruList, santriList, setoranList, halaqahList,
        displayGuru, displaySantri, displaySetoran, displayHalaqah,
        totalGuru, guruSudah, guruBelum, persenGuru,
        totalSantri, santriDiabsen, santriBelum, persenSantriAbsen,
        santriSudahSetor, santriBelumSetor, persenSetoran,
        countHafalan: zHafalan.length, countTahsin: tahsin.length, countMutqin: mutqin.length, countBacaan: zBacaan.length
      };
    }

    function exportLiveExcel(data) {
      const sheets = [];

      // Sheet 1: Guru
      const sesiCols = SESI_LIST.map((sesi, i) => ({
        key: 'sesi_' + i,
        sesi,
        label: sesi
      }));
      sheets.push({
        name: 'Live_Guru',
        columns: [
          { key: 'no', label: 'No' },
          { key: 'nama', label: 'Nama Guru' },
          { key: 'noHp', label: 'No. HP' },
          { key: 'halaqah', label: 'Halaqah' },
          ...sesiCols.map(c => ({ key: c.key, label: c.label })),
          { key: 'status', label: 'Kesimpulan' },
          { key: 'waktu', label: 'Waktu Terakhir' },
          { key: 'catatan', label: 'Catatan' }
        ],
        rows: data.guruList.map((g, i) => {
          const row = {
            no: i + 1,
            nama: g.nama,
            noHp: g.noHp || '-',
            halaqah: g.halaqah,
            status: g.sudah ? 'Sudah Absen' : 'Belum Absen',
            waktu: g.waktuTerakhir || '-',
            catatan: g.catatanTerakhir || '-'
          };
          sesiCols.forEach(c => {
            row[c.key] = g.sesiMap[c.sesi] ? g.sesiMap[c.sesi].status : 'Belum';
          });
          return row;
        })
      });

      // Sheet 2: Santri Absensi
      sheets.push({
        name: 'Live_Santri_Absensi',
        columns: [
          { key: 'no', label: 'No' },
          { key: 'nama', label: 'Nama Santri' },
          { key: 'nis', label: 'NIS' },
          { key: 'halaqah', label: 'Halaqah' },
          { key: 'pengampu', label: 'Guru Pengampu' },
          ...sesiCols.map(c => ({ key: c.key, label: c.label })),
          { key: 'status', label: 'Status Diabsen' }
        ],
        rows: data.santriList.map((s, i) => {
          const row = {
            no: i + 1,
            nama: s.nama,
            nis: s.nis || '-',
            halaqah: s.halaqah,
            pengampu: s.pengampu,
            status: s.sudahDiabsen ? 'Sudah Diabsen' : 'Belum Diabsen'
          };
          sesiCols.forEach(c => {
            row[c.key] = s.sesiMap[c.sesi] ? s.sesiMap[c.sesi].status : 'Belum';
          });
          return row;
        })
      });

      // Sheet 3: Santri Setoran
      sheets.push({
        name: 'Live_Setoran_Santri',
        columns: [
          { key: 'no', label: 'No' },
          { key: 'nama', label: 'Nama Santri' },
          { key: 'halaqah', label: 'Halaqah' },
          { key: 'status', label: 'Status Setoran' },
          { key: 'jumlah', label: 'Jumlah Setoran' },
          { key: 'rincian', label: 'Rincian Setoran' },
          { key: 'nilai', label: 'Nilai' },
          { key: 'penyimak', label: 'Ustadz Penyimak' }
        ],
        rows: data.setoranList.map((s, i) => ({
          no: i + 1,
          nama: s.nama,
          halaqah: s.halaqah,
          status: s.sudahSetor ? 'Sudah Setoran' : 'Belum Setoran',
          jumlah: s.items.length,
          rincian: s.items.map(it => `[${it.tipe}] ${it.desc}`).join('; ') || 'Belum ada setoran',
          nilai: s.items.map(it => it.nilai || '-').join(', ') || '-',
          penyimak: s.items.map(it => it.ustadz || '-').join(', ') || '-'
        }))
      });

      Shared.downloadXlsx('Live_Monitor_' + currentDate, sheets);
      UI.toast('Laporan Live Monitor berhasil diunduh (.xlsx)', 'success');
    }

    function render() {
      const db = Store.get();
      const d = computeData();

      const halaqahOptions = [{ v: '', l: 'Semua Halaqah' }].concat(
        (db.halaqah || []).map(h => ({ v: h.id, l: h.nama }))
      );

      const html = `
        <div id="live-monitor-root">
          <!-- Filter & Kontrol Realtime -->
          <div class="clay-card mb" style="background:#fff">
            <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
              <div style="display:flex;align-items:center;gap:8px">
                <span class="badge live"><span class="live-pulse-dot"></span> LIVE</span>
                <span class="muted" style="font-size:11.5px" id="lm-last-updated">${new Date().toLocaleTimeString()}</span>
              </div>
              <div class="row center" style="gap:6px">
                <button class="clay-btn sm ghost" id="btn-toggle-refresh" style="font-size:11.5px;padding:4px 8px;min-height:30px">
                  Auto: <b style="color:${autoRefresh ? 'var(--primary)' : 'var(--danger)'}">${autoRefresh ? 'ON' : 'OFF'}</b>
                </button>
                <button class="clay-btn sm primary" id="btn-refresh-now" style="font-size:11.5px;padding:4px 10px;min-height:30px">
                  Segarkan
                </button>
                <span class="muted" id="lm-countdown" style="font-size:11px;min-width:22px;text-align:right">${autoRefresh ? `${countdown}s` : ''}</span>
              </div>
            </div>

            <div class="lm-filter-grid mt" style="margin-top:10px">
              <div class="lm-span-2">
                ${UI.field('Tanggal', `
                  <div class="lm-date-row">
                    <input type="date" class="clay-input" id="lm-date" value="${currentDate}">
                    <button class="clay-btn sm ghost" id="lm-preset-today">Hari Ini</button>
                    <button class="clay-btn sm ghost" id="lm-preset-yesterday">Kemarin</button>
                  </div>
                `)}
              </div>
              <div>
                ${UI.field('Sesi', `
                  <select class="clay-select" id="lm-sesi">
                    <option value="" ${!currentSesi ? 'selected' : ''}>Semua Sesi</option>
                    ${SESI_LIST.map(s => `<option value="${s}" ${currentSesi === s ? 'selected' : ''}>${s}</option>`).join('')}
                    <option value="${Store.TALIM_SESI}" ${Store.isTalimSesi(currentSesi) ? 'selected' : ''}>Kajian</option>
                  </select>
                `)}
              </div>
              <div>
                ${UI.field('Halaqah', `
                  <select class="clay-select" id="lm-halaqah">
                    ${UI.optionsFromList(halaqahOptions, 'v', 'l', currentHalaqah)}
                  </select>
                `)}
              </div>
              <div class="lm-span-2">
                ${UI.field('Cari', `
                  <input type="search" class="clay-input" id="lm-search" placeholder="Cari nama guru atau santri..." value="${UI.esc(searchTerm)}" autocomplete="off">
                `)}
              </div>
            </div>
          </div>

          <!-- 3 KPI Card Utama Live Monitor -->
          <div class="grid cols-3 live-kpi-grid mb" style="gap:16px">
            <!-- 1. Live Guru / Ustadz -->
            <div class="clay-card pad-sm live-kpi-card blue" style="background:#fff">
              <div class="row center" style="justify-content:space-between;gap:4px">
                <span class="lk-title"><span class="hide-xs">KEHADIRAN </span>GURU</span>
                <span class="badge lk-badge ${d.persenGuru >= 80 ? 'green' : (d.persenGuru >= 50 ? 'blue' : 'warn')}">${d.persenGuru}%</span>
              </div>
              <div class="lk-metric">
                <b style="color:#2563eb">${d.guruSudah}</b>
                <span class="muted">/${d.totalGuru}<span class="hide-xs"> Guru</span></span>
              </div>
              <div class="live-bar-container">
                <div class="live-bar-seg" style="width:${d.persenGuru}%;background:#2563eb"></div>
                <div class="live-bar-seg" style="width:${100 - d.persenGuru}%;background:#e2e8f0"></div>
              </div>
              <div class="lk-foot">
                <span class="hide-xs" style="color:#16a34a;font-weight:600">Sudah: ${d.guruSudah}</span>
                <span style="color:${d.guruBelum > 0 ? '#dc2626' : '#6b7280'};font-weight:600"><span class="hide-xs">Belum: </span><span class="show-xs">Blm: </span>${d.guruBelum}</span>
              </div>
            </div>

            <!-- 2. Live Santri Diabsen -->
            <div class="clay-card pad-sm live-kpi-card purple" style="background:#fff">
              <div class="row center" style="justify-content:space-between;gap:4px">
                <span class="lk-title"><span class="hide-xs">ABSENSI </span>SANTRI</span>
                <span class="badge lk-badge ${d.persenSantriAbsen >= 80 ? 'green' : (d.persenSantriAbsen >= 50 ? 'purple' : 'warn')}">${d.persenSantriAbsen}%</span>
              </div>
              <div class="lk-metric">
                <b style="color:#9333ea">${d.santriDiabsen}</b>
                <span class="muted">/${d.totalSantri}<span class="hide-xs"> Santri</span></span>
              </div>
              <div class="live-bar-container">
                <div class="live-bar-seg" style="width:${d.persenSantriAbsen}%;background:#9333ea"></div>
                <div class="live-bar-seg" style="width:${100 - d.persenSantriAbsen}%;background:#e2e8f0"></div>
              </div>
              <div class="lk-foot">
                <span class="hide-xs" style="color:#16a34a;font-weight:600">Sudah: ${d.santriDiabsen}</span>
                <span style="color:${d.santriBelum > 0 ? '#d97706' : '#6b7280'};font-weight:600"><span class="hide-xs">Belum: </span><span class="show-xs">Blm: </span>${d.santriBelum}</span>
              </div>
            </div>

            <!-- 3. Live Presentase Setoran 1 Hari -->
            <div class="clay-card pad-sm live-kpi-card green" style="background:#fff">
              <div class="row center" style="justify-content:space-between;gap:4px">
                <span class="lk-title">SETORAN<span class="hide-xs"> HARI INI</span></span>
                <span class="badge lk-badge ${d.persenSetoran >= 70 ? 'green' : 'warn'}">${d.persenSetoran}%</span>
              </div>
              <div class="lk-metric">
                <b style="color:#16a34a">${d.santriSudahSetor}</b>
                <span class="muted">/${d.totalSantri}<span class="hide-xs"> Santri</span></span>
              </div>
              <div class="live-bar-container">
                <div class="live-bar-seg" style="width:${d.persenSetoran}%;background:#16a34a"></div>
                <div class="live-bar-seg" style="width:${100 - d.persenSetoran}%;background:#e2e8f0"></div>
              </div>
              <div class="lk-foot">
                <span class="hide-xs" style="color:#16a34a;font-weight:600">Sudah: ${d.santriSudahSetor}</span>
                <span style="color:${d.santriBelumSetor > 0 ? '#dc2626' : '#6b7280'};font-weight:600"><span class="hide-xs">Belum: </span><span class="show-xs">Blm: </span>${d.santriBelumSetor}</span>
              </div>
            </div>
          </div>

          <!-- Navigasi Tab Monitor -->
          <div class="pill-tabs" id="lm-tab-bar" style="margin-bottom:10px">
            <button class="pill ${currentTab === 'guru' ? 'active' : ''}" data-lm-tab="guru">Guru (${d.totalGuru})</button>
            <button class="pill ${currentTab === 'santri' ? 'active' : ''}" data-lm-tab="santri">Santri (${d.totalSantri})</button>
            <button class="pill ${currentTab === 'setoran' ? 'active' : ''}" data-lm-tab="setoran">Setoran (${d.santriSudahSetor}/${d.totalSantri})</button>
            <button class="pill ${currentTab === 'halaqah' ? 'active' : ''}" data-lm-tab="halaqah">Halaqah (${d.halaqahList.length})</button>
          </div>

          <!-- Isi Tab -->
          <div id="lm-tab-content">
            ${renderTabContent(d)}
          </div>
        </div>
      `;

      document.getElementById('view-content').innerHTML = html;
      bindEvents();
    }

    function renderTabContent(d) {
      if (currentTab === 'guru') return renderTabGuru(d);
      if (currentTab === 'santri') return renderTabSantri(d);
      if (currentTab === 'setoran') return renderTabSetoran(d);
      if (currentTab === 'halaqah') return renderTabHalaqah(d);
      return '';
    }

    /* ---------------- Tab 1: Guru ---------------- */
    function renderTabGuru(d) {
      const rows = d.displayGuru.map((g, idx) => {
        const cleanNum = cleanPhone(g.noHp);
        const waBtn = (!g.sudah && cleanNum)
          ? `<a href="https://wa.me/${cleanNum}?text=${encodeURIComponent(`Assalamu'alaikum Ustadz/Ustadzah ${g.nama}, mengingatkan untuk mengisi absensi ${currentSesi || 'hari ini'} di aplikasi Tahfidzku.`)}" target="_blank" class="clay-btn sm ghost" style="color:#16a34a;border:1px solid #86efac;font-size:11px;padding:3px 8px;text-decoration:none;display:inline-flex;align-items:center;gap:4px">Ingatkan WA</a>`
          : (cleanNum ? `<a href="https://wa.me/${cleanNum}" target="_blank" class="clay-btn sm ghost" style="font-size:11px;padding:3px 8px;text-decoration:none">Chat WA</a>` : '<span class="muted">-</span>');

        const sesiCells = currentSesi
          ? `<td>${renderSesiPill(g.sesiMap[currentSesi])}</td>`
          : SESI_LIST.map(ses => `<td>${renderSesiPill(g.sesiMap[ses])}</td>`).join('');

        const statusBadge = g.sudah
          ? `<span class="badge green">Sudah Absen</span>`
          : `<span class="badge danger">Belum Absen</span>`;

        return `
          <tr>
            <td class="center" style="width:40px">${idx + 1}</td>
            <td>
              <b>${UI.esc(g.nama)}</b>
              ${g.noHp ? `<div class="muted" style="font-size:11.5px">${UI.esc(g.noHp)}</div>` : ''}
            </td>
            <td><b>${UI.esc(g.halaqah)}</b></td>
            ${sesiCells}
            <td>${statusBadge}</td>
            <td style="font-size:12px">${UI.esc(g.waktuTerakhir || '-')}</td>
            <td>${waBtn}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="clay-card mb" style="background:#fff">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:10px">
            <div class="row center" style="gap:6px;flex-wrap:wrap">
              <button class="clay-btn sm ${guruSubFilter === 'all' ? 'primary' : 'ghost'}" data-guru-filter="all" style="min-height:32px;padding:4px 10px">Semua (${d.totalGuru})</button>
              <button class="clay-btn sm ${guruSubFilter === 'sudah' ? 'primary' : 'ghost'}" data-guru-filter="sudah" style="min-height:32px;padding:4px 10px;color:${guruSubFilter === 'sudah' ? '#fff' : '#16a34a'}">Sudah (${d.guruSudah})</button>
              <button class="clay-btn sm ${guruSubFilter === 'belum' ? 'danger' : 'ghost'}" data-guru-filter="belum" style="min-height:32px;padding:4px 10px;color:${guruSubFilter === 'belum' ? '#fff' : '#dc2626'}">Belum (${d.guruBelum})</button>
            </div>
            <div class="muted" style="font-size:11.5px">${d.displayGuru.length} guru</div>
          </div>

          <div class="table-wrap">
            <table class="clay-table table-wide">
              <thead>
                <tr>
                  <th class="center" style="width:40px">No</th>
                  <th>Nama Guru / Ustadz</th>
                  <th>Halaqah</th>
                  ${currentSesi ? `<th>Sesi ${UI.esc(currentSesi)}</th>` : SESI_LIST.map(ses => `<th>${UI.esc(ses)}</th>`).join('')}
                  <th>Status</th>
                  <th>Waktu Terakhir</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${rows || `<tr><td colspan="${6 + (currentSesi ? 1 : SESI_LIST.length)}" class="center"><div class="empty">Tidak ada data guru yang sesuai filter.</div></td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    /* ---------------- Tab 2: Santri (Diabsen Apa Belum) ---------------- */
    function renderTabSantri(d) {
      const rows = d.displaySantri.map((s, idx) => {
        const sesiCells = currentSesi
          ? `<td>${renderSesiPill(s.sesiMap[currentSesi])}</td>`
          : SESI_LIST.map(ses => `<td>${renderSesiPill(s.sesiMap[ses])}</td>`).join('');

        const statusBadge = s.sudahDiabsen
          ? `<span class="badge green">Sudah Diabsen</span>`
          : `<span class="badge warn" style="background:#fef3c7;color:#92400e;font-weight:600">Belum Diabsen</span>`;

        const ustadzBadge = s.ustadzSudahAbsen
          ? `<span class="badge green" style="font-size:11px">Guru: Hadir</span>`
          : `<span class="badge danger" style="font-size:11px">Guru: Belum Absen</span>`;

        return `
          <tr>
            <td class="center" style="width:40px">${idx + 1}</td>
            <td>
              <b>${UI.esc(s.nama)}</b>
              <div class="muted" style="font-size:11.5px">NIS: ${UI.esc(s.nis || '-')} · Kelas: ${UI.esc(s.kelas || '-')}</div>
            </td>
            <td>
              <b>${UI.esc(s.halaqah)}</b>
              <div class="muted" style="font-size:11.5px">Ustadz: ${UI.esc(s.pengampu)}</div>
            </td>
            ${sesiCells}
            <td>${statusBadge}</td>
            <td>${ustadzBadge}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="clay-card mb" style="background:#fff">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:10px">
            <div class="row center" style="gap:6px;flex-wrap:wrap">
              <button class="clay-btn sm ${santriSubFilter === 'all' ? 'primary' : 'ghost'}" data-santri-filter="all" style="min-height:32px;padding:4px 10px">Semua (${d.totalSantri})</button>
              <button class="clay-btn sm ${santriSubFilter === 'sudah' ? 'primary' : 'ghost'}" data-santri-filter="sudah" style="min-height:32px;padding:4px 10px;color:${santriSubFilter === 'sudah' ? '#fff' : '#16a34a'}">Sudah (${d.santriDiabsen})</button>
              <button class="clay-btn sm ${santriSubFilter === 'belum' ? 'secondary' : 'ghost'}" data-santri-filter="belum" style="min-height:32px;padding:4px 10px;color:${santriSubFilter === 'belum' ? '#fff' : '#d97706'}">Belum (${d.santriBelum})</button>
              <select class="clay-select sm" id="lm-santri-status-select" style="max-width:130px;padding:4px 8px;font-size:12px;min-height:32px">
                <option value="">Semua Status</option>
                <option value="Hadir" ${santriStatusFilter === 'Hadir' ? 'selected' : ''}>Hadir</option>
                <option value="Izin" ${santriStatusFilter === 'Izin' ? 'selected' : ''}>Izin</option>
                <option value="Sakit" ${santriStatusFilter === 'Sakit' ? 'selected' : ''}>Sakit</option>
                <option value="Alfa" ${santriStatusFilter === 'Alfa' ? 'selected' : ''}>Alfa</option>
                <option value="Belum" ${santriStatusFilter === 'Belum' ? 'selected' : ''}>Belum Diabsen</option>
              </select>
            </div>
            <div class="muted" style="font-size:11.5px">${d.displaySantri.length} santri</div>
          </div>

          <div class="table-wrap">
            <table class="clay-table table-wide">
              <thead>
                <tr>
                  <th class="center" style="width:40px">No</th>
                  <th>Nama Santri</th>
                  <th>Halaqah &amp; Guru</th>
                  ${currentSesi ? `<th>Sesi ${UI.esc(currentSesi)}</th>` : SESI_LIST.map(ses => `<th>${UI.esc(ses)}</th>`).join('')}
                  <th>Status Santri</th>
                  <th>Status Guru</th>
                </tr>
              </thead>
              <tbody>
                ${rows || `<tr><td colspan="${5 + (currentSesi ? 1 : SESI_LIST.length)}" class="center"><div class="empty">Tidak ada data santri yang sesuai filter.</div></td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    /* ---------------- Tab 3: Setoran & Presentase ---------------- */
    function renderTabSetoran(d) {
      const rows = d.displaySetoran.map((s, idx) => {
        const statusBadge = s.sudahSetor
          ? `<span class="badge green">Sudah Setoran (${s.items.length})</span>`
          : `<span class="badge warn" style="background:#fef3c7;color:#92400e;font-weight:600">Belum Setoran</span>`;

        const itemsHtml = s.items.length
          ? s.items.map(it => `
              <div style="margin-bottom:6px;padding:6px 8px;background:var(--bg);border-radius:8px;font-size:12px">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <span class="badge ${it.badgeClass}" style="font-size:11px">${UI.esc(it.tipe)}</span>
                  <b>${UI.esc(it.desc)}</b>
                  ${it.nilai && it.nilai !== '-' ? `<span class="badge green" style="font-size:11px">Nilai: ${UI.esc(it.nilai)}</span>` : ''}
                </div>
                <div class="muted" style="font-size:11px;margin-top:2px">
                  Penyimak: <b>${UI.esc(it.ustadz)}</b> ${it.waktu && it.waktu !== '-' ? `· ${it.waktu}` : ''}
                  ${it.catatan ? `· Catatan: <i>"${UI.esc(it.catatan)}"</i>` : ''}
                </div>
              </div>
            `).join('')
          : '<span class="muted" style="font-size:12px">Belum menyetorkan hafalan/tahsin hari ini</span>';

        return `
          <tr>
            <td class="center" style="width:40px">${idx + 1}</td>
            <td style="min-width:160px">
              <b>${UI.esc(s.nama)}</b>
              <div class="muted" style="font-size:11.5px">NIS: ${UI.esc(s.nis || '-')}</div>
            </td>
            <td style="min-width:140px"><b>${UI.esc(s.halaqah)}</b></td>
            <td style="min-width:130px">${statusBadge}</td>
            <td class="cell-wrap" style="min-width:280px">${itemsHtml}</td>
          </tr>
        `;
      }).join('');

      return `
        <!-- Banner Presentase Hari Ini -->
        <div class="clay-card mb" style="background:linear-gradient(135deg, #f0fdf4, #eff6ff);border:1px solid #bbf7d0">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:12px">
            <div>
              <div style="font-size:13px;font-weight:700;color:#166534">RINGKASAN SETORAN HARI INI (${UI.fmtDate(currentDate)})</div>
              <div style="font-size:13.5px;margin-top:4px;color:#1e293b">
                Presentase santri yang sudah setoran: <b style="font-size:18px;color:#16a34a">${d.persenSetoran}%</b> (${d.santriSudahSetor} dari ${d.totalSantri} santri).
              </div>
            </div>
            <div class="row center" style="gap:8px;flex-wrap:wrap">
              <span class="badge green">Ziyadah Hafalan: ${d.countHafalan}</span>
              <span class="badge blue">Tahsin: ${d.countTahsin}</span>
              <span class="badge purple">Mutqin: ${d.countMutqin}</span>
              <span class="badge cream">Ziyadah Bacaan: ${d.countBacaan}</span>
            </div>
          </div>
        </div>

        <div class="clay-card mb" style="background:#fff">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:10px">
            <div class="row center" style="gap:6px;flex-wrap:wrap">
              <button class="clay-btn sm ${setoranSubFilter === 'all' ? 'primary' : 'ghost'}" data-setoran-filter="all" style="min-height:32px;padding:4px 10px">Semua (${d.totalSantri})</button>
              <button class="clay-btn sm ${setoranSubFilter === 'sudah' ? 'primary' : 'ghost'}" data-setoran-filter="sudah" style="min-height:32px;padding:4px 10px;color:${setoranSubFilter === 'sudah' ? '#fff' : '#16a34a'}">Sudah (${d.santriSudahSetor})</button>
              <button class="clay-btn sm ${setoranSubFilter === 'belum' ? 'danger' : 'ghost'}" data-setoran-filter="belum" style="min-height:32px;padding:4px 10px;color:${setoranSubFilter === 'belum' ? '#fff' : '#dc2626'}">Belum (${d.santriBelumSetor})</button>
              <select class="clay-select sm" id="lm-setoran-type-select" style="max-width:150px;padding:4px 8px;font-size:12px;min-height:32px">
                <option value="">Semua Jenis</option>
                <option value="Ziyadah Hafalan" ${setoranTypeFilter === 'Ziyadah Hafalan' ? 'selected' : ''}>Ziyadah Hafalan</option>
                <option value="Tahsin" ${setoranTypeFilter === 'Tahsin' ? 'selected' : ''}>Tahsin</option>
                <option value="Mutqin" ${setoranTypeFilter === 'Mutqin' ? 'selected' : ''}>Mutqin</option>
                <option value="Ziyadah Bacaan" ${setoranTypeFilter === 'Ziyadah Bacaan' ? 'selected' : ''}>Ziyadah Bacaan</option>
              </select>
            </div>
            <div class="muted" style="font-size:11.5px">${d.displaySetoran.length} santri</div>
          </div>

          <div class="table-wrap">
            <table class="clay-table table-wide">
              <thead>
                <tr>
                  <th class="center" style="width:40px">No</th>
                  <th>Nama Santri</th>
                  <th>Halaqah</th>
                  <th>Status Setoran</th>
                  <th>Rincian Setoran Hari Ini</th>
                </tr>
              </thead>
              <tbody>
                ${rows || '<tr><td colspan="5" class="center"><div class="empty">Tidak ada data setoran yang sesuai filter.</div></td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    /* ---------------- Tab 4: Ringkasan per Halaqah ---------------- */
    function renderTabHalaqah(d) {
      const cards = d.displayHalaqah.map(h => {
        const ustadzAbsenBadge = h.ustadzAbsenCount > 0
          ? `<span class="badge green">Guru Hadir (${h.ustadzAbsenCount}/${h.hUstadzTotal})</span>`
          : `<span class="badge danger">Guru Belum Absen</span>`;

        const belumSetorTags = h.belumSetorNames.length
          ? `<div style="margin-top:8px;font-size:11.5px">
              <span class="muted">Belum Setoran: </span>
              ${h.belumSetorNames.slice(0, 5).map(nm => `<span class="badge gray" style="font-size:10.5px">${UI.esc(nm)}</span>`).join(' ')}
              ${h.belumSetorNames.length > 5 ? `<span class="muted">+${h.belumSetorNames.length - 5} lainnya</span>` : ''}
            </div>`
          : '<div style="margin-top:8px;font-size:11.5px;color:#16a34a">Seluruh santri sudah setoran!</div>';

        return `
          <div class="clay-card pad-sm" style="background:#fff;border-top:4px solid ${h.persenSetor >= 70 ? '#16a34a' : (h.persenSetor >= 40 ? '#2563eb' : '#d97706')}">
            <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
              <b style="font-size:15px">${UI.esc(h.nama)}</b>
              ${ustadzAbsenBadge}
            </div>
            <div class="muted" style="font-size:12px;margin:3px 0 10px">Pengampu: <b>${UI.esc(h.ustadzNames)}</b></div>

            <div style="font-size:12px;margin-bottom:4px;display:flex;justify-content:space-between">
              <span>Kehadiran Santri Diabsen:</span>
              <b>${h.santriDiabsenCount}/${h.hSantriTotal} (${h.persenAbsen}%)</b>
            </div>
            <div class="live-bar-container" style="height:7px;margin:0 0 10px">
              <div class="live-bar-seg" style="width:${h.persenAbsen}%;background:#9333ea"></div>
            </div>

            <div style="font-size:12px;margin-bottom:4px;display:flex;justify-content:space-between">
              <span>Santri Sudah Setoran:</span>
              <b style="color:#16a34a">${h.santriSetorCount}/${h.hSantriTotal} (${h.persenSetor}%)</b>
            </div>
            <div class="live-bar-container" style="height:7px;margin:0 0 6px">
              <div class="live-bar-seg" style="width:${h.persenSetor}%;background:#16a34a"></div>
            </div>

            ${belumSetorTags}
          </div>
        `;
      }).join('');

      return `
        <div class="grid cols-2" style="gap:16px">
          ${cards || '<div class="empty" style="grid-column:span 2">Tidak ada data halaqah.</div>'}
        </div>
      `;
    }

    function bindEvents() {
      // Date and filters
      const dateInp = document.getElementById('lm-date');
      if (dateInp) dateInp.onchange = () => { currentDate = dateInp.value; render(); };

      const sesiSel = document.getElementById('lm-sesi');
      if (sesiSel) sesiSel.onchange = () => { currentSesi = sesiSel.value; render(); };

      const halaqahSel = document.getElementById('lm-halaqah');
      if (halaqahSel) halaqahSel.onchange = () => { currentHalaqah = halaqahSel.value; render(); };

      const searchInp = document.getElementById('lm-search');
      if (searchInp) {
        searchInp.oninput = () => { searchTerm = searchInp.value; render(); };
      }

      const btnToday = document.getElementById('lm-preset-today');
      if (btnToday) btnToday.onclick = () => { currentDate = Store.todayStr(); render(); };

      const btnYest = document.getElementById('lm-preset-yesterday');
      if (btnYest) btnYest.onclick = () => {
        const d = new Date(); d.setDate(d.getDate() - 1);
        currentDate = d.toISOString().slice(0, 10);
        render();
      };

      // Tab switcher
      document.querySelectorAll('[data-lm-tab]').forEach(btn => {
        btn.onclick = () => {
          currentTab = btn.dataset.lmTab;
          render();
        };
      });

      // Sub-filters for Guru
      document.querySelectorAll('[data-guru-filter]').forEach(b => {
        b.onclick = () => { guruSubFilter = b.dataset.guruFilter; render(); };
      });

      // Sub-filters for Santri
      document.querySelectorAll('[data-santri-filter]').forEach(b => {
        b.onclick = () => { santriSubFilter = b.dataset.santriFilter; render(); };
      });

      const santriStatusSel = document.getElementById('lm-santri-status-select');
      if (santriStatusSel) {
        santriStatusSel.onchange = () => { santriStatusFilter = santriStatusSel.value; render(); };
      }

      // Sub-filters for Setoran
      document.querySelectorAll('[data-setoran-filter]').forEach(b => {
        b.onclick = () => { setoranSubFilter = b.dataset.setoranFilter; render(); };
      });

      const setoranTypeSel = document.getElementById('lm-setoran-type-select');
      if (setoranTypeSel) {
        setoranTypeSel.onchange = () => { setoranTypeFilter = setoranTypeSel.value; render(); };
      }

      // Auto-refresh controls
      const btnToggle = document.getElementById('btn-toggle-refresh');
      if (btnToggle) {
        btnToggle.onclick = () => {
          autoRefresh = !autoRefresh;
          countdown = autoRefreshSeconds;
          render();
        };
      }

      const btnRefresh = document.getElementById('btn-refresh-now');
      if (btnRefresh) {
        btnRefresh.onclick = async () => {
          btnRefresh.disabled = true;
          btnRefresh.textContent = 'Memuat...';
          await Store.load();
          countdown = autoRefreshSeconds;
          render();
          UI.toast('Data Live Monitor diperbarui', 'info');
        };
      }

      // Export XLSX
      const btnXlsx = document.getElementById('btn-export-live-xlsx');
      if (btnXlsx) {
        btnXlsx.onclick = () => {
          exportLiveExcel(computeData());
        };
      }
    }

    // Interval Timer for Live Auto-Refresh
    if (timerId) clearInterval(timerId);
    timerId = setInterval(async () => {
      const root = document.getElementById('live-monitor-root');
      if (!root) {
        clearInterval(timerId);
        timerId = null;
        return;
      }
      if (!autoRefresh) return;
      countdown--;
      const cdEl = document.getElementById('lm-countdown');
      if (cdEl) cdEl.textContent = `${countdown}s`;
      if (countdown <= 0) {
        countdown = autoRefreshSeconds;
        try {
          await Store.load();
          render();
        } catch (e) {
          console.warn('Live monitor auto-refresh error', e);
        }
      }
    }, 1000);

    render();
  }

  /* ---------------- Santri ---------------- */
  function downloadSantriXlsx() {
    const db = Store.get();
    const rows = db.santri.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map(s => {
      const waliUser = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
      return {
        nama: s.nama, nis: s.nis || '', jk: s.jk || '', tingkat: Store.tingkatForSantri(s), kelas: Store.kelasForSantri(s),
        program: Store.programSummaryForSantri(s), halaqah: Store.halaqahSummaryForSantri(s), status: s.status || '',
        usernameWali: waliUser ? waliUser.username : '',
        wali: s.namaWali || '', hpWali: s.noHpWali || '', hpSantri: s.noHp || '', alamat: s.alamat || '', tglLahir: s.tglLahir || ''
      };
    });
    Shared.downloadXlsx('Data_Santri_' + Store.todayStr(), [{
      name: 'Santri', rows,
      columns: [
        { key: 'nama', label: 'Nama' }, { key: 'nis', label: 'NIS' }, { key: 'jk', label: 'JK' },
        { key: 'tingkat', label: 'Tingkat' }, { key: 'kelas', label: 'Kelas' }, { key: 'program', label: 'Program Aktif' },
        { key: 'halaqah', label: 'Halaqah' }, { key: 'status', label: 'Status' },
        { key: 'usernameWali', label: 'Username Login Wali' },
        { key: 'wali', label: 'Nama Wali' },
        { key: 'hpWali', label: 'No. HP Wali' }, { key: 'hpSantri', label: 'No. HP Santri' }, { key: 'alamat', label: 'Alamat' }, { key: 'tglLahir', label: 'Tanggal Lahir' }
      ]
    }]);
    UI.toast('Data santri berhasil diunduh (.xlsx)', 'success');
  }

  /* ---------------- Tombol aksi baris tabel ----------------
     Sebelumnya tombol aksi hanya berupa ikon sehingga di HP tampak
     seperti tombol kosong dan rawan salah pencet. Semua aksi baris sekarang
     memakai label teks dengan ukuran seragam. */
  function rowActionButtons(actions) {
    return `<div class="row actions-inline">${actions.map(action =>
      `<button type="button" class="clay-btn sm ${action.cls || 'ghost'}"${action.attr} title="${UI.esc(action.title || action.label)}" aria-label="${UI.esc(action.title || action.label)}">${UI.esc(action.label)}</button>`
    ).join('')}</div>`;
  }

  function santriRowActions(santri) {
    return rowActionButtons([
      { label: 'Edit', attr: ` data-edit="${UI.esc(santri.id)}"` },
      { label: 'Reset', cls: 'secondary', attr: ` data-reset="${UI.esc(santri.waliId || '')}"` },
      { label: 'Hapus', cls: 'danger', attr: ` data-del="${UI.esc(santri.id)}"` }
    ]);
  }

  function ustadzRowActions(ustadz) {
    const actions = [
      ...((Store.hasFeature('raport') && Store.raportMenuAllowed()) ? [{ label: 'Raport', cls: 'secondary', attr: ` data-raport-ustadz="${UI.esc(ustadz.id)}"`, title: 'Cetak / unduh raport halaqah ustadz ini' }] : []),
      { label: 'Edit', attr: ` data-edit="${UI.esc(ustadz.id)}"` },
      { label: 'Hapus', cls: 'danger', attr: ` data-del="${UI.esc(ustadz.id)}"` }
    ];
    return rowActionButtons(actions);
  }

  function auditWaliModal(phoneUsage) {
    const dupKeys = Object.keys(phoneUsage).filter(p => phoneUsage[p].length > 1);
    let bodyHTML = '';
    if (!dupKeys.length) {
      bodyHTML = '<div class="clay-card pad-sm" style="background:#f0fdf4;border:1px solid #bbf7d0;color:#166534">' +
        '✓ <b>Semua nomor aman!</b> Tidak ditemukan nomor WhatsApp wali yang dipakai oleh lebih dari 1 santri aktif.' +
      '</div>';
    } else {
      bodyHTML = '<div style="font-size:13px;color:#713f12;background:#fef3c7;border:1px solid #fde68a;padding:10px 14px;border-radius:10px;margin-bottom:14px;">' +
        'Ditemukan <b>' + dupKeys.length + ' nomor WhatsApp</b> yang terdaftar pada beberapa santri sekaligus.<br>' +
        'Jika santri di bawah ini <b>bukan saudara kandung</b>, silakan klik tombol <b>Edit No. HP</b> untuk memperbaikinya agar laporan setoran tidak salah sasaran.' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:12px;max-height:420px;overflow-y:auto;">' +
        dupKeys.map(phone => {
          const list = phoneUsage[phone];
          return '<div class="clay-card pad-sm" style="border:1px solid var(--border)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
              '<span style="font-family:monospace;font-weight:700;font-size:13px;color:#0284c7">' + UI.esc(phone) + '</span>' +
              '<span class="badge warn" style="font-size:11px">' + list.length + ' Santri Terdaftar</span>' +
            '</div>' +
            '<div class="table-wrap"><table class="clay-table">' +
              '<thead><tr><th>Nama Santri</th><th>Tingkat &amp; Kelas</th><th>Nama Wali</th><th>Aksi</th></tr></thead>' +
              '<tbody>' +
                list.map(st =>
                  '<tr>' +
                    '<td><b>' + UI.esc(st.nama) + '</b><div class="muted">' + UI.esc(st.nis || '') + '</div></td>' +
                    '<td>' + UI.esc(Store.educationLabel(st) || '-') + '</td>' +
                    '<td>' + UI.esc(st.namaWali || '-') + '</td>' +
                    '<td><button type="button" class="clay-btn sm primary" data-audit-edit="' + UI.esc(st.id) + '">Edit No. HP</button></td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table></div>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    const modalObj = UI.openModal({
      cls: 'modal-lg',
      title: 'Audit Kontak WhatsApp Wali',
      sub: 'Deteksi santri yang berbagi nomor HP wali yang sama untuk mencegah salah sasaran laporan.',
      bodyHTML,
      actions: [
        { label: 'Tutup', cls: 'ghost', onClick: (m, c) => c() }
      ]
    });

    modalObj.modal.querySelectorAll('[data-audit-edit]').forEach(btn => {
      btn.onclick = () => {
        modalObj.close();
        santriForm(btn.dataset.auditEdit);
      };
    });
  }

  function santri() {
    Shared.shell('admin', nav('admin_santri'), '');
    Shared.setHeader('Manajemen Santri', 'Kelola data santri & akun wali otomatis');
    const db = Store.get();

    // Hitung nomor HP yang terpakai di lebih dari 1 santri aktif
    const activeSantri = db.santri.filter(s => s.status !== 'Nonaktif');
    const phoneUsage = {};
    activeSantri.forEach(s => {
      const p = Store.waNomorWali(s.id);
      if (p && p.length >= 9) {
        if (!phoneUsage[p]) phoneUsage[p] = [];
        phoneUsage[p].push(s);
      }
    });
    const dupCount = Object.keys(phoneUsage).filter(p => phoneUsage[p].length > 1).length;

    const rows = db.santri.map(s => {
      const p = Store.waNomorWali(s.id);
      const isDup = p && phoneUsage[p] && phoneUsage[p].length > 1;
      const dupBadge = isDup ? (' <span class="badge warn" style="font-size:10px;padding:1px 6px;cursor:pointer;" title="Nomor HP wali (' + p + ') terdaftar di ' + (phoneUsage[p].length - 1) + ' santri lain">No. Duplikat</span>') : '';
      const waliUser = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
      const username = waliUser ? waliUser.username : '-';
      return `<tr>
        <td><b>${UI.esc(s.nama)}</b>${s.namaArab ? ` <span class="muted" dir="rtl" style="font-family:'Amiri',serif;font-weight:400">(${UI.esc(s.namaArab)})</span>` : ''}${dupBadge}<div class="muted">${UI.esc(s.nis)}${s.namaWali ? ' · Wali: ' + UI.esc(s.namaWali) : ''}</div></td>
        <td>${UI.esc(s.jk)}</td>
        <td>${UI.esc(Store.tingkatForSantri(s) || '-')}</td>
        <td>${UI.esc(Store.kelasForSantri(s) || '-')}</td>
        <td>${UI.esc(Store.programSummaryForSantri(s))}</td>
        <td>${UI.esc(Store.halaqahSummaryForSantri(s))}</td>
        <td><span class="badge ${s.status === 'Aktif' ? 'green' : 'gray'}">${UI.esc(s.status)}</span></td>
        <td><code>${UI.esc(username)}</code></td>
        <td>${santriRowActions(s)}</td>
      </tr>`;
    }).join('');
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card">
        <div class="row" style="justify-content:space-between">
          <div class="section-title" style="margin:0">Daftar Santri (${db.santri.length})</div>
          <div class="row">
            ${dupCount > 0 ? '<button type="button" class="clay-btn warn" id="btn-audit-wali" style="background:#fef3c7;color:#92400e;border:1px solid #fde68a;">' + dupCount + ' No. Wali Duplikat</button>' : ''}
            <button class="clay-btn ghost" id="btn-gen-bulk">Generate Username</button>
            ${Store.hasFeature('importExcel') ? '<button class="clay-btn ghost" id="btn-import">Import Excel</button>' : ''}
            ${Store.hasFeature('exportExcel') ? '<button class="clay-btn secondary" id="btn-download-xlsx">⬇ Download XLSX</button>' : ''}
            <button class="clay-btn primary" id="btn-add">+ Tambah Santri</button>
          </div>
        </div>
        <div class="row" style="margin-top:12px">
          <input class="clay-input" id="search-santri" type="search" placeholder="Cari santri..." autocomplete="off" />
        </div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Nama</th><th>JK</th><th>Tingkat</th><th>Kelas</th><th>Program Aktif</th><th>Halaqah</th><th>Status</th><th>Username Login</th><th>Aksi</th></tr></thead>
          <tbody id="santri-table-body">${rows || `<tr><td colspan="9"><div class="empty">Belum ada santri.</div></td></tr>`}</tbody>
        </table></div>
      </div>`;
    const btnAudit = document.getElementById('btn-audit-wali');
    if (btnAudit) btnAudit.onclick = () => auditWaliModal(phoneUsage);
    document.getElementById('btn-add').onclick = () => santriForm();
    const btnImpSantri = document.getElementById('btn-import');
    if (btnImpSantri) btnImpSantri.onclick = () => importSantriDialog();
    const btnDlSantri = document.getElementById('btn-download-xlsx');
    if (btnDlSantri) btnDlSantri.onclick = downloadSantriXlsx;
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => santriForm(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      UI.confirmDialog('Hapus Santri', 'Yakin ingin menghapus santri ini?', () => {
        const db = Store.get();
        const s = Store.findSantri(b.dataset.del);
        db.santri = db.santri.filter(x => x.id !== b.dataset.del);
        db.wali = db.wali.filter(w => w.santriId !== b.dataset.del);
        db.users = db.users.filter(u => !(u.role === 'wali' && s && u.refId === s.waliId));
        Store.recalcHalaqah(); Store.save(); Store.log('Hapus santri'); UI.toast('Santri dihapus'); santri();
      });
    });
    document.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
      UI.confirmDialog('Reset Password', 'Yakin reset password akun wali ini ke ' + WALI_PASS + '?', () => {
        const db = Store.get();
        const wUser = db.users.find(u => u.role === 'wali' && u.refId === b.dataset.reset);
        if (wUser) {
          wUser.password = WALI_PASS;
          Store.save(); UI.toast('Password direset ke ' + WALI_PASS, 'success'); santri();
        }
      });
    });
    document.getElementById('btn-gen-bulk').onclick = () => {
      UI.confirmDialog('Generate Username', 'Generate username & reset password semua akun wali ke ' + WALI_PASS + '?', () => {
        const db = Store.get();
        const taken = new Set(db.users.filter(u => u.role !== 'wali').map(u => u.username));
        db.users.filter(u => u.role === 'wali').forEach(u => taken.add(u.username));
        let n = 0;
        db.santri.forEach(s => {
          const wali = db.wali.find(w => w.id === s.waliId);
          let user = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
          if (!user) {
            user = { id: Store.uid('usr'), username: '', password: WALI_PASS, role: 'wali', refId: s.waliId };
            db.users.push(user);
          }
          const base = genWaliUsername(s.nama);
          user.username = uniqueUsername(base, taken);
          taken.add(user.username);
          user.password = WALI_PASS;
          n++;
        });
        Store.save(); Store.log('Generate username wali'); UI.toast('Generate ' + n + ' akun wali', 'success'); santri();
      });
    };

    const searchInput = document.getElementById('search-santri');
    if (searchInput) {
      let searchTimer = null;
      const scheduleSearch = () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          const term = searchInput.value.toLowerCase().trim();
          const rows = term ? db.santri.filter(s =>
            s.nama.toLowerCase().includes(term) ||
            (s.namaArab && s.namaArab.toLowerCase().includes(term)) ||
            (s.nis && s.nis.toString().includes(term)) ||
            Store.tingkatForSantri(s).toLowerCase().includes(term) ||
            Store.kelasForSantri(s).toLowerCase().includes(term) ||
            Store.programSummaryForSantri(s).toLowerCase().includes(term) ||
            Store.halaqahSummaryForSantri(s).toLowerCase().includes(term) ||
            (s.level || '').toLowerCase().includes(term)
          ) : db.santri;
          const newRows = rows.map(s => {
            const waliUser = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
            const username = waliUser ? waliUser.username : '-';
            return `<tr>
              <td><b>${UI.esc(s.nama)}</b>${s.namaArab ? ` <span class="muted" dir="rtl" style="font-family:'Amiri',serif;font-weight:400">(${UI.esc(s.namaArab)})</span>` : ''}<div class="muted">${UI.esc(s.nis)}${s.namaWali ? ' · Wali: ' + UI.esc(s.namaWali) : ''}</div></td>
              <td>${UI.esc(s.jk)}</td>
              <td>${UI.esc(Store.tingkatForSantri(s) || '-')}</td>
              <td>${UI.esc(Store.kelasForSantri(s) || '-')}</td>
              <td>${UI.esc(Store.programSummaryForSantri(s))}</td>
              <td>${UI.esc(Store.halaqahSummaryForSantri(s))}</td>
              <td><span class="badge ${s.status === 'Aktif' ? 'green' : 'gray'}">${UI.esc(s.status)}</span></td>
              <td><code>${UI.esc(username)}</code></td>
              <td>${santriRowActions(s)}</td>
            </tr>`;
          }).join('');
          document.getElementById('santri-table-body').innerHTML = newRows || `<tr><td colspan="9"><div class="empty">Tidak ada santri yang sesuai.</div></td></tr>`;
          document.querySelectorAll('#santri-table-body [data-edit], #santri-table-body [data-del], #santri-table-body [data-reset]').forEach(b => {
            b.onclick = () => {
              if (b.dataset.edit) santriForm(b.dataset.edit);
              else if (b.dataset.del) {
                UI.confirmDialog('Hapus Santri', 'Yakin ingin menghapus santri ini?', () => {
                  const db = Store.get();
                  const s = Store.findSantri(b.dataset.del);
                  db.santri = db.santri.filter(x => x.id !== b.dataset.del);
                  db.wali = db.wali.filter(w => w.santriId !== b.dataset.del);
                  db.users = db.users.filter(u => !(u.role === 'wali' && s && u.refId === s.waliId));
                  Store.recalcHalaqah(); Store.save(); Store.log('Hapus santri'); UI.toast('Santri dihapus'); santri();
                });
              } else if (b.dataset.reset) {
                UI.confirmDialog('Reset Password', 'Yakin reset password akun wali ini ke ' + WALI_PASS + '?', () => {
                  const db = Store.get();
                  const wUser = db.users.find(u => u.role === 'wali' && u.refId === b.dataset.reset);
                  if (wUser) {
                    wUser.password = WALI_PASS;
                    Store.save(); UI.toast('Password direset ke ' + WALI_PASS, 'success'); santri();
                  }
                });
              }
            };
          });
        }, 150);
      };
      Shared.bindSearchInput(searchInput, scheduleSearch);
    }
  }

  function santriForm(id) {
    const db = Store.get();
    const s = id ? Store.findSantri(id) : null;
    const enabledPrograms = Store.enabledPrograms();
    const allPrograms = enabledPrograms.length ? enabledPrograms : (db.levelTahfidz || ['Tahsin', 'Ziyadah', 'Mutqin']);
    const activePrograms = s ? Store.activeProgramsForSantri(s) : [allPrograms[0] || 'Tahsin'];
    // Jika santri lama punya program yang saat ini sedang nonaktif, tetap tampilkan agar tidak hilang.
    const visiblePrograms = [...new Set([...allPrograms, ...(s ? activePrograms : [])])];
    const primaryProgram = s && activePrograms.includes(s.level) ? s.level : activePrograms[0];
    const selectedTingkat = s ? Store.tingkatForSantri(s) : (Store.tingkatOptions()[0] || '');
    const selectedKelas = s ? Store.kelasForSantri(s) : '';
    // Santri lama bisa menyimpan kelas yang sudah tidak ada di daftar (mis. "4"
    // setelah daftar diubah jadi 4A/4B). Nilai lama tetap ditampilkan sebagai
    // opsi supaya data tidak hilang diam-diam saat form disimpan.
    const kelasOptions = (tingkat, selected = '') => {
      const list = Store.kelasOptions(tingkat);
      if (selected && !list.includes(selected)) list.push(selected);
      return `<option value="">Pilih kelas</option>${UI.optionsFromList(
        list.map(kelas => ({ v: kelas, l: 'Kelas ' + kelas })), 'v', 'l', selected
      )}`;
    };
    const halaqahOptions = program => {
      const selected = s ? (Store.halaqahForSantriProgram(s, program) || {}).id : '';
      const choices = db.halaqah.map(h => ({ v: h.id, l: halaqahOptionLabel(h) }));
      return `<option value="">Pilih halaqah untuk setoran ${UI.esc(program)}</option>${UI.optionsFromList(choices, 'v', 'l', selected)}`;
    };
    const programChecks = visiblePrograms.map(program => `
      <label class="row" style="gap:8px;cursor:pointer;padding:5px 0">
        <input type="checkbox" data-program-active value="${UI.esc(program)}" ${activePrograms.includes(program) ? 'checked' : ''}>
        <span>${UI.esc(program)}</span>
      </label>`).join('');
    const programHalaqahFields = visiblePrograms.map(program => `
      <div data-program-halaqah-row="${UI.esc(program)}" class="row" style="align-items:end;gap:12px;margin-top:8px">
        <div style="min-width:100px"><b>${UI.esc(program)}</b></div>
        <div style="flex:1"><select class="clay-select" data-program-halaqah="${UI.esc(program)}">${halaqahOptions(program)}</select></div>
      </div>`).join('');
    const body = `
      <div class="row">
        <div style="flex:1">${UI.field('Nama', `<input class="clay-input" id="f-nama" value="${s ? UI.esc(s.nama) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Nama Arab (Opsional)', `<input class="clay-input" id="f-nama-arab" dir="rtl" value="${s ? UI.esc(s.namaArab || '') : ''}" placeholder="مثال: أحمد زيدان">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('NIS', `<input class="clay-input" id="f-nis" value="${s ? UI.esc(s.nis) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Jenis Kelamin', `<select class="clay-select" id="f-jk"><option ${s && s.jk === 'L' ? 'selected' : ''}>L</option><option ${s && s.jk === 'P' ? 'selected' : ''}>P</option></select>`)}</div>
      </div>
      ${UI.field('Tanggal Lahir', `<input class="clay-input" id="f-tgl" type="date" value="${s ? UI.esc(s.tglLahir) : ''}">`)}
      <div class="row">
        <div style="flex:1">${UI.field('Alamat', `<input class="clay-input" id="f-alamat" value="${s ? UI.esc(s.alamat) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Alamat Arab (Opsional)', `<input class="clay-input" id="f-alamat-arab" dir="rtl" value="${s ? UI.esc(s.alamatArab || '') : ''}" placeholder="العنوان بالعربية">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('No HP Santri', `<input class="clay-input" id="f-hp" value="${s ? UI.esc(s.noHp) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Nama Wali', `<input class="clay-input" id="f-wali" value="${s ? UI.esc(s.namaWali) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Nama Wali Arab (Opsional)', `<input class="clay-input" id="f-wali-arab" dir="rtl" value="${s ? UI.esc(s.namaWaliArab || '') : ''}" placeholder="اسم ولي الأمر">`)}</div>
      </div>
      ${UI.field('No HP Wali', `<input class="clay-input" id="f-hpwali" value="${s ? UI.esc(s.noHpWali) : ''}">`)}
      <div class="row">
        <div style="flex:1">${UI.field('Username', `<input class="clay-input" id="f-uname" value="${s ? UI.esc((db.users.find(u => u.role === 'wali' && u.refId === s.waliId) || {}).username || '') : ''}" placeholder="Otomatis dari HP/nama wali">`)}</div>
        <div style="flex:1">${UI.field('Password', `<input class="clay-input" id="f-pass" value="${s ? '' : WALI_PASS}" placeholder="Kosongkan jika tidak diubah">`)}</div>
      </div>
      <button class="clay-btn sm secondary" id="btn-gen-uname" type="button">Generate Username</button>
      <div class="row mt">
        <div style="flex:1">${UI.field('Status', `<select class="clay-select" id="f-status"><option ${s && s.status === 'Aktif' ? 'selected' : ''}>Aktif</option><option ${s && s.status === 'Nonaktif' ? 'selected' : ''}>Nonaktif</option></select>`)}</div>
        <div style="flex:1">${UI.field('Program Utama', `<select class="clay-select" id="f-level"></select><div class="muted" style="font-size:12px;margin-top:4px">Ditampilkan sebagai level utama pada laporan lama.</div>`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Tingkat', `<select class="clay-select" id="f-tingkat"><option value="">Pilih tingkat</option>${UI.optionsFromList(Store.tingkatOptions().map(tingkat => ({ v: tingkat, l: tingkat })), 'v', 'l', selectedTingkat)}</select>`)}</div>
        <div style="flex:1">${UI.field('Kelas', `<select class="clay-select" id="f-kelas">${kelasOptions(selectedTingkat, selectedKelas)}</select>`)}</div>
      </div>
      ${UI.field('Program Aktif', `<div class="clay-card pad-sm">${programChecks}</div><div class="muted" style="font-size:12px;margin-top:4px">Santri dapat aktif di lebih dari satu program pada waktu yang sama.</div>`) }
      ${UI.field('Halaqah per Jenis Setoran', `<div class="clay-card pad-sm">${programHalaqahFields}</div><div class="muted" style="font-size:12px;margin-top:4px">Jenis setoran mengikuti Program Aktif, bukan level halaqah. Contoh: centang Ziyadah lalu pilih halaqah Mutqin agar masuk kelompok Mutqin, tetapi setorannya tetap Ziyadah.</div>`)}
      ${Store.hasFeature('spp') ? UI.field('Nominal SPP Khusus (Rp)', `<input class="clay-input" id="f-spp-nominal" type="number" min="0" step="1000" value="${s && s.sppNominal !== undefined && s.sppNominal !== '' ? Number(s.sppNominal) : ''}" placeholder="Kosongkan = ikuti default lembaga (Rp ${Store.sppConfig().nominal.toLocaleString('id-ID')})"><div class="muted" style="font-size:12px;margin-top:4px">Isi 0 untuk santri beasiswa / bebas SPP.</div>`) : ''}`;
    const modal = UI.openModal({
      title: id ? 'Edit Santri' : 'Tambah Santri', sub: id ? '' : 'Akun wali otomatis dibuat',
      bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: (m, c) => {
          const db = Store.get();
          const data = {
            nama: m.querySelector('#f-nama').value.trim(),
            namaArab: (m.querySelector('#f-nama-arab')?.value || '').trim(),
            nis: m.querySelector('#f-nis').value.trim(),
            jk: m.querySelector('#f-jk').value,
            tglLahir: m.querySelector('#f-tgl').value,
            alamat: m.querySelector('#f-alamat').value.trim(),
            alamatArab: (m.querySelector('#f-alamat-arab')?.value || '').trim(),
            noHp: m.querySelector('#f-hp').value.trim(),
            namaWali: m.querySelector('#f-wali').value.trim(),
            namaWaliArab: (m.querySelector('#f-wali-arab')?.value || '').trim(),
            noHpWali: m.querySelector('#f-hpwali').value.trim(),
            status: m.querySelector('#f-status').value,
            tingkat: m.querySelector('#f-tingkat').value,
            kelas: m.querySelector('#f-kelas').value
          };
          const sppInp = m.querySelector('#f-spp-nominal');
          if (sppInp) {
            const rawSpp = sppInp.value.trim();
            data.sppNominal = rawSpp === '' ? '' : Math.max(0, parseInt(rawSpp, 10) || 0);
          }
          if (!data.nama) { UI.toast('Nama wajib diisi', 'error'); return; }
          if (!data.tingkat || !data.kelas) {
            UI.toast('Pilih tingkat dan kelas yang sesuai', 'error'); return;
          }
          const programs = [...m.querySelectorAll('[data-program-active]:checked')].map(input => input.value);
          const primary = m.querySelector('#f-level').value;
          if (!programs.length) { UI.toast('Pilih minimal satu program aktif', 'error'); return; }
          const programHalaqah = {};
          for (const program of programs) {
            const halaqahId = m.querySelector(`[data-program-halaqah="${program}"]`).value;
            if (!halaqahId) { UI.toast('Pilih halaqah untuk program ' + program, 'error'); return; }
            programHalaqah[program] = halaqahId;
          }
          if (id) {
            const santri = Store.findSantri(id);
            Object.assign(santri, data);
            Store.configureSantriPrograms(santri, programs, programHalaqah, primary);
            const waliUser = db.users.find(u => u.role === 'wali' && u.refId === santri.waliId);
            if (waliUser) {
              waliUser.username = m.querySelector('#f-uname').value.trim() || waliUser.username;
              const pass = m.querySelector('#f-pass').value.trim();
              if (pass) waliUser.password = pass;
            }
            let sWaliId = santri.waliId ? String(santri.waliId).trim() : '';
            let waliRec = sWaliId ? (db.wali || []).find(w => w && String(w.id || '').trim() === sWaliId) : null;
            if (!waliRec) {
              waliRec = (db.wali || []).find(w => w && String(w.santriId || '').trim() === String(santri.id).trim());
            }
            if (waliRec) {
              if (!santri.waliId) santri.waliId = waliRec.id;
              waliRec.nama = data.namaWali || waliRec.nama;
              if (data.namaWaliArab !== undefined) waliRec.namaArab = data.namaWaliArab;
              waliRec.noHp = data.noHpWali;
            } else if (data.namaWali || data.noHpWali) {
              const newWaliId = Store.uid('w');
              santri.waliId = newWaliId;
              db.wali.push({ id: newWaliId, nama: data.namaWali || data.nama, namaArab: data.namaWaliArab || '', noHp: data.noHpWali, santriId: santri.id });
            }
            Store.log('Edit santri: ' + data.nama);
          } else {
            const waliId = Store.uid('w');
            const newS = { id: Store.uid('s'), ...data, waliId };
            Store.configureSantriPrograms(newS, programs, programHalaqah, primary);
            db.santri.push(newS);
            // akun wali otomatis
            const wali = { id: waliId, nama: data.namaWali || data.nama, namaArab: data.namaWaliArab || '', noHp: data.noHpWali, santriId: newS.id };
            db.wali.push(wali);
            const uname = m.querySelector('#f-uname').value.trim() || genWaliUsername(data.nama);
            const pass = m.querySelector('#f-pass').value.trim() || WALI_PASS;
            db.users.push({ id: Store.uid('usr'), username: uname, password: pass, role: 'wali', refId: waliId });
            Store.log('Tambah santri + akun wali: ' + data.nama);
            Store.addNotif(db.users.find(u => u.role === 'admin')?.id, 'admin', 'Santri baru ditambahkan: ' + data.nama);
          }
          Store.recalcHalaqah(); Store.save(); c(); UI.toast('Tersimpan', 'success'); santri();
        } }
      ]
    });
    modal.modal.querySelector('#btn-gen-uname').onclick = () => {
      const nama = modal.modal.querySelector('#f-nama').value.trim();
      const base = genWaliUsername(nama);
      const taken = new Set(db.users.filter(u => u.username).map(u => u.username));
      modal.modal.querySelector('#f-uname').value = uniqueUsername(base, taken);
    };
    const hpWaliInput = modal.modal.querySelector('#f-hpwali');
    if (hpWaliInput) {
      const hpWaliWarn = document.createElement('div');
      hpWaliWarn.style.cssText = 'font-size:12px;color:#b45309;background:#fef3c7;padding:6px 10px;border-radius:8px;border:1px solid #fde68a;margin-top:5px;display:none;line-height:1.45;';
      hpWaliInput.parentNode.appendChild(hpWaliWarn);

      const checkDup = () => {
        const val = Store.waCleanPhone(hpWaliInput.value);
        if (!val || val.length < 9) {
          hpWaliWarn.style.display = 'none';
          return;
        }
        const existing = (db.santri || []).filter(other => {
          if (id && other.id === id) return false;
          if (other.status === 'Nonaktif') return false;
          const otherPhone = Store.waCleanPhone(Store.waNomorWali(other.id));
          return otherPhone === val;
        });
        if (existing.length > 0) {
          const names = existing.map(x => (x.nama + ' (' + (Store.educationLabel(x) || '-') + ')')).join(', ');
          hpWaliWarn.innerHTML = '<b>Perhatian:</b> Nomor WhatsApp ini sudah dipakai untuk santri: <b>' + UI.esc(names) + '</b>.<br><span style="font-size:11px;color:#92400e">Pastikan mereka benar-benar bersaudara kandung (1 wali yang sama) agar laporan tidak salah sasaran.</span>';
          hpWaliWarn.style.display = 'block';
        } else {
          hpWaliWarn.style.display = 'none';
        }
      };
      hpWaliInput.addEventListener('input', checkDup);
      setTimeout(checkDup, 60);
    }

    const syncKelasInput = () => {
      const tingkat = modal.modal.querySelector('#f-tingkat').value;
      const select = modal.modal.querySelector('#f-kelas');
      const previous = select.value;
      select.innerHTML = kelasOptions(tingkat, Store.kelasOptions(tingkat).includes(previous) ? previous : '');
    };
    modal.modal.querySelector('#f-tingkat').onchange = syncKelasInput;
    const syncProgramInputs = () => {
      const checked = [...modal.modal.querySelectorAll('[data-program-active]:checked')].map(input => input.value);
      const primarySelect = modal.modal.querySelector('#f-level');
      const previous = primarySelect.value || primaryProgram;
      primarySelect.innerHTML = UI.optionsFromList(checked.map(program => ({ v: program, l: program })), 'v', 'l', checked.includes(previous) ? previous : checked[0]);
      visiblePrograms.forEach(program => {
        const row = modal.modal.querySelector(`[data-program-halaqah-row="${program}"]`);
        const select = modal.modal.querySelector(`[data-program-halaqah="${program}"]`);
        if (!row || !select) return;
        const enabled = checked.includes(program);
        row.style.display = enabled ? 'flex' : 'none';
        select.disabled = !enabled;
      });
    };
    modal.modal.querySelectorAll('[data-program-active]').forEach(input => { input.onchange = syncProgramInputs; });
    syncProgramInputs();
  }

  /* ---------------- Bulk Import Santri ---------------- */
  function importSantriDialog() {
    const body = `
      <p class="muted">Kolom: Nama | NIS | JK (L/P) | Wali | HP Wali | Program | Halaqah | Tingkat | Kelas</p>
      <div class="row">
        <button class="clay-btn ghost" id="imp-template">Download Template Excel</button>
      </div>
      <label class="field-label mt" for="imp-file">Pilih file template yang sudah diisi (.xls atau .csv)</label>
      <input class="clay-input" id="imp-file" type="file" accept=".xls,.csv,text/csv,application/vnd.ms-excel" />
      <label class="field-label mt">Atau tempel data dari Excel/CSV</label>
      <textarea class="clay-textarea" id="imp-data" placeholder="Ahmad, S010, L, Bpk Ali, 0812..., Ziyadah, Halaqah 1, SD, 4&#10;Fatimah, S011, P, Ibu Sara, 0812..., Tahsin, Halaqah 2, SMP, 8"></textarea>
      <div id="imp-preview" class="mt"></div>`;
    const modal = UI.openModal({
      title: 'Import Santri (Excel/CSV)', sub: 'Validasi otomatis, preview sebelum import',
      bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Preview', cls: '', onClick: (m) => {
          const raw = m.querySelector('#imp-data').value.trim();
          if (!raw) { UI.toast('Masukkan data', 'error'); return; }
          const lines = parseImportRows(raw);
          const valid = lines.filter(c => c.length >= 7 && c[0]);
          m.querySelector('#imp-preview').innerHTML = `<div class="clay-card pad-sm"><div class="muted" style="font-size:13px">${valid.length} baris valid dari ${lines.length}.</div>
            <div class="table-wrap mt"><table class="clay-table"><thead><tr><th>Nama</th><th>NIS</th><th>JK</th><th>Wali</th><th>HP</th><th>Program</th><th>Halaqah</th><th>Tingkat</th><th>Kelas</th></tr></thead>
            <tbody>${valid.map(c => `<tr><td>${UI.esc(c[0])}</td><td>${UI.esc(c[1])}</td><td>${UI.esc(c[2])}</td><td>${UI.esc(c[3])}</td><td>${UI.esc(c[4])}</td><td>${UI.esc(c[5])}</td><td>${UI.esc(c[6])}</td><td>${UI.esc(c[7] || '-')}</td><td>${UI.esc(c[8] || '-')}</td></tr>`).join('')}</tbody></table></div></div>`;
        } },
        { label: 'Import', cls: 'primary', onClick: (m, c) => {
          const db = Store.get();
          const raw = m.querySelector('#imp-data').value.trim();
          const lines = parseImportRows(raw).filter(c => c.length >= 7 && c[0]);
          let count = 0;
          lines.forEach(c => {
            const waliId = Store.uid('w');
            const newS = { id: Store.uid('s'), nama: c[0], nis: c[1], jk: c[2], tglLahir: '', alamat: '', noHp: '', namaWali: c[3], noHpWali: c[4], status: 'Aktif', level: c[5], tingkat: c[7] || '', kelas: c[8] || '', halaqah: c[6], waliId };
            Store.normalizeSantriEducation(newS);
            db.santri.push(newS);
            const wali = { id: waliId, nama: c[3], noHp: c[4], santriId: newS.id };
            db.wali.push(wali);
            const uname = genWaliUsername(c[0]);
            db.users.push({ id: Store.uid('usr'), username: uname, password: WALI_PASS, role: 'wali', refId: waliId });
            count++;
          });
          Store.recalcHalaqah(); Store.save(); Store.log('Import ' + count + ' santri');
          Store.addNotif(db.users.find(u => u.role === 'admin')?.id, 'admin', 'Import berhasil: ' + count + ' santri');
          c(); UI.toast('Import ' + count + ' santri berhasil', 'success'); santri();
        } }
      ]
    });
    bindImportFile(modal.modal, ['Nama', 'NIS', 'JK (L/P)', 'Wali', 'HP Wali', 'Program', 'Halaqah', 'Tingkat', 'Kelas']);
    modal.modal.querySelector('#imp-template').onclick = () => Shared.downloadTemplateExcel(
      'Template_Import_Santri',
      ['Nama', 'NIS', 'JK (L/P)', 'Wali', 'HP Wali', 'Program', 'Halaqah', 'Tingkat', 'Kelas'],
      [['Ahmad Fauzi', 'S010', 'L', 'Bpk Ali', '081234567890', 'Ziyadah', 'Halaqah 1', 'SD', '4'],
       ['Fatimah Zahra', 'S011', 'P', 'Ibu Sara', '081234567891', 'Tahsin', 'Halaqah 2', 'SMP', '8']],
      'Isi tiap baris untuk 1 santri. Simpan sebagai .xls lalu salin isinya ke kolom di bawah, atau tempel langsung dari Excel.'
    );
  }

  /* ---------------- Ustadz ---------------- */
  function talimAssignmentSummary(ustadz) {
    return Store.talimAssignmentsForUstadz(ustadz).map(assignment => {
      const classes = assignment.kelasKeys.map(Store.talimClassLabel).join(', ');
      return assignment.mapel.nama + (classes ? ' · ' + classes : ' · Belum ada kelas');
    }).join('; ');
  }

  function downloadUstadzXlsx() {
    const db = Store.get();
    const rows = db.ustadz.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map(u => {
      const account = db.users.find(user => user.role === 'ustadz' && user.refId === u.id);
      const halaqah = db.halaqah.filter(h => Store.halaqahHasUstadz(h, u)).map(h => h.nama).join(', ') || u.halaqah || '';
      return { nama: u.nama, username: account?.username || '', noHp: u.noHp || '', email: u.email || '', status: u.status || '', halaqah, talim: talimAssignmentSummary(u) };
    });
    Shared.downloadXlsx('Data_Ustadz_' + Store.todayStr(), [{
      name: 'Ustadz', rows,
      columns: [
        { key: 'nama', label: 'Nama' }, { key: 'username', label: 'Username Login' }, { key: 'noHp', label: 'No. HP' },
        { key: 'email', label: 'Email' }, { key: 'status', label: 'Status' }, { key: 'halaqah', label: 'Halaqah' }, { key: 'talim', label: 'Penugasan Ta’lim' }
      ]
    }]);
    UI.toast('Data ustadz berhasil diunduh (.xlsx)', 'success');
  }

  function ustadz() {
    Shared.shell('admin', nav('admin_ustadz'), '');
    Shared.setHeader('Manajemen Ustadz', 'Kelola pengajar');
    const db = Store.get();
    const rows = db.ustadz.map(u => {
      const acc = db.users.find(usr => usr.role === 'ustadz' && usr.refId === u.id);
      const uname = acc ? acc.username : '-';
      const halaqahNames = db.halaqah.filter(h => Store.halaqahHasUstadz(h, u)).map(h => h.nama);
      const penugasanTalim = talimAssignmentSummary(u);
      return `<tr>
        <td><b>${UI.esc(u.nama)}</b></td>
        <td><code>${UI.esc(uname)}</code>${acc ? '' : ' <span class="badge danger">Belum ada akun</span>'}</td>
        <td>${UI.esc(u.noHp)}</td>
        <td>${UI.esc(u.email)}</td>
        <td>${UI.esc(halaqahNames.join(', ') || u.halaqah || '-')}</td>
        <td>${UI.esc(penugasanTalim || '-')}</td>
        <td><span class="badge ${u.status === 'Aktif' ? 'green' : 'gray'}">${UI.esc(u.status)}</span></td>
        <td>${ustadzRowActions(u)}</td>
      </tr>`;
    }).join('');
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card">
        <div class="row" style="justify-content:space-between">
          <div class="section-title" style="margin:0">Daftar Ustadz (${db.ustadz.length})</div>
          <div class="row">
            ${Store.hasFeature('importExcel') ? '<button class="clay-btn ghost" id="btn-import">Import Excel</button>' : ''}
            ${Store.hasFeature('exportExcel') ? '<button class="clay-btn secondary" id="btn-download-xlsx">⬇ Download XLSX</button>' : ''}
            <button class="clay-btn primary" id="btn-add">+ Tambah Ustadz</button>
          </div>
        </div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Nama</th><th>Username Login</th><th>No HP</th><th>Email</th><th>Halaqah</th><th>Penugasan Ta’lim</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="8"><div class="empty">Belum ada ustadz.</div></td></tr>`}</tbody>
        </table></div>
      </div>`;
    document.getElementById('btn-add').onclick = () => ustadzForm();
    const btnImpUstadz = document.getElementById('btn-import');
    if (btnImpUstadz) btnImpUstadz.onclick = () => importUstadzDialog();
    const btnDlUstadz = document.getElementById('btn-download-xlsx');
    if (btnDlUstadz) btnDlUstadz.onclick = downloadUstadzXlsx;
    document.querySelectorAll('[data-raport-ustadz]').forEach(b => b.onclick = () => App.navigate('admin_raport', { ustadzId: b.dataset.raportUstadz }));
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => ustadzForm(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      UI.confirmDialog('Hapus Ustadz', 'Yakin hapus ustadz ini?', () => {
        const db = Store.get();
        const deleted = db.ustadz.find(x => x.id === b.dataset.del);
        db.halaqah.forEach(h => {
          const ids = Store.ustadzIdsForHalaqah(h);
          if (ids.includes(b.dataset.del) || (deleted && h.ustadz === deleted.nama)) {
            applyHalaqahUstadz(db, h, ids.filter(id => id !== b.dataset.del));
          }
        });
        db.ustadz = db.ustadz.filter(x => x.id !== b.dataset.del);
        db.users = db.users.filter(u => u.refId !== b.dataset.del);
        refreshUstadzHalaqah(db);
        Store.log('Hapus ustadz'); Store.save(); UI.toast('Ustadz dihapus'); ustadz();
      });
    });
  }

  function ustadzForm(id) {
    const db = Store.get();
    const u = id ? Store.findUstadz(id) : null;
    const body = `
      <div class="row">
        <div style="flex:1">${UI.field('Nama', `<input class="clay-input" id="f-nama" value="${u ? UI.esc(u.nama) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Nama Arab (Opsional)', `<input class="clay-input" id="f-nama-arab" dir="rtl" value="${u ? UI.esc(u.namaArab || '') : ''}" placeholder="مثال: الأستاذ علي">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('No HP', `<input class="clay-input" id="f-hp" value="${u ? UI.esc(u.noHp) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Email', `<input class="clay-input" id="f-email" value="${u ? UI.esc(u.email) : ''}">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Status', `<select class="clay-select" id="f-status"><option ${u && u.status === 'Aktif' ? 'selected' : ''}>Aktif</option><option ${u && u.status === 'Nonaktif' ? 'selected' : ''}>Nonaktif</option></select>`)}</div>
        <div style="flex:1">${UI.field('Halaqah', `<select class="clay-select" id="f-halaqah"><option value="">-</option>${UI.optionsFromList(db.halaqah.map(h => ({ v: h.nama, l: halaqahOptionLabel(h) })), 'v', 'l', u ? u.halaqah : '')}</select>`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Username', `<input class="clay-input" id="f-uname" value="${u ? UI.esc(db.users.find(x => x.role === 'ustadz' && x.refId === id)?.username || '') : ''}" placeholder="Otomatis jika kosong">`)}</div>
        <div style="flex:1">${UI.field('Password', `<input class="clay-input" id="f-pass" value="${u ? '' : '12345678'}" placeholder="Kosongkan jika tidak diubah">`)}</div>
      </div>
      <div style="margin-top:8px">
        <label class="field-label">Tanda Tangan Digital Ustadz (untuk Raport, PNG transparan disarankan)</label>
        <div class="row center" style="gap:10px;flex-wrap:wrap">
          <div id="f-ttd-preview" style="width:150px;height:62px;border:1px dashed var(--border);border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden">
            ${UI.safeUrl(u?.ttd) ? `<img src="${UI.esc(UI.safeUrl(u.ttd))}" style="max-width:95%;max-height:56px;object-fit:contain">` : '<span class="muted" style="font-size:11.5px">Belum ada TTD</span>'}
          </div>
          <label class="clay-btn sm ghost" style="cursor:pointer">Upload TTD
            <input type="file" id="f-ttd-upload" accept="image/*" style="display:none">
          </label>
          <button class="clay-btn sm ghost" type="button" id="f-ttd-del" style="color:#dc2626">Hapus</button>
        </div>
      </div>`;
    let _ustTtd = UI.safeUrl(u?.ttd) || '';
    const mModal = UI.openModal({
      title: id ? 'Edit Ustadz' : 'Tambah Ustadz', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, c) => {
          const db = Store.get();
          const data = { nama: m.querySelector('#f-nama').value.trim(), namaArab: (m.querySelector('#f-nama-arab')?.value || '').trim(), noHp: m.querySelector('#f-hp').value.trim(), email: m.querySelector('#f-email').value.trim(), status: m.querySelector('#f-status').value, halaqah: m.querySelector('#f-halaqah').value, ttd: _ustTtd };
          if (!data.nama) { UI.toast('Nama wajib', 'error'); return; }
          
          let uname = m.querySelector('#f-uname').value.trim();
          if (!uname) uname = (data.noHp && data.noHp.replace(/\D/g, '')) || data.nama.toLowerCase().replace(/\s/g, '');
          const password = m.querySelector('#f-pass').value.trim();
          const account = id ? db.users.find(x => x.role === 'ustadz' && x.refId === id) : null;
          if (db.users.some(x => x.id !== (account && account.id) && x.username.toLowerCase() === uname.toLowerCase())) {
            UI.toast('Username sudah digunakan akun lain', 'error'); return;
          }
          if (password && password.length < 6) { UI.toast('Password minimal 6 karakter', 'error'); return; }
          
          if (id) { 
            const current = Store.findUstadz(id);
            const oldName = current.nama;
            const assigned = db.halaqah.filter(h => Store.halaqahHasUstadz(h, current) || h.ustadz === oldName);
            Object.assign(current, data);
            assigned.forEach(h => {
              const ids = Store.ustadzIdsForHalaqah(h);
              applyHalaqahUstadz(db, h, ids.includes(id) ? ids : [...ids, id]);
            });
            const user = account;
            if (user) {
              user.username = uname;
              if (password) user.password = password;
            } else {
              db.users.push({ id: Store.uid('usr'), username: uname, password: password || '12345678', role: 'ustadz', refId: id });
            }
            assignUstadzToHalaqah(db, id, data.halaqah);
          }
          else {
            const nid = Store.uid('u'); const nu = { id: nid, ...data };
            db.ustadz.push(nu);
            const pass = password || '12345678';
            db.users.push({ id: Store.uid('usr'), username: uname, password: pass, role: 'ustadz', refId: nid });
            assignUstadzToHalaqah(db, nid, data.halaqah);
          }
          Store.log(id ? 'Edit ustadz' : 'Tambah ustadz');
          await Store.save(); c(); UI.toast('Tersimpan', 'success'); ustadz();
        } }
      ]
    });
    const ttdPrev = mModal.modal.querySelector('#f-ttd-preview');
    mModal.modal.querySelector('#f-ttd-upload').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        _ustTtd = await UI.readImageDataUrl(file, 420, 180);
        ttdPrev.innerHTML = `<img src="${UI.esc(_ustTtd)}" style="max-width:95%;max-height:56px;object-fit:contain">`;
      } catch (err) { UI.toast(err.message, 'error'); }
    };
    mModal.modal.querySelector('#f-ttd-del').onclick = () => {
      _ustTtd = '';
      ttdPrev.innerHTML = '<span class="muted" style="font-size:11.5px">Belum ada TTD</span>';
    };
  }

  function importUstadzDialog() {
    const body = `<p class="muted">Kolom: Nama | No HP | Email | Status | Halaqah | Username | Password</p>
      <div class="row">
        <button class="clay-btn ghost" id="imp-template">Download Template Excel</button>
      </div>
      <label class="field-label mt" for="imp-file">Pilih file template yang sudah diisi (.xls atau .csv)</label>
      <input class="clay-input" id="imp-file" type="file" accept=".xls,.csv,text/csv,application/vnd.ms-excel" />
      <label class="field-label mt">Atau tempel data dari Excel/CSV</label>
      <textarea class="clay-textarea mt" id="imp-data" placeholder="Ust. Ali, 0812..., ali@x.id, Aktif, Halaqah 1, ali_ustadz, 12345678"></textarea>`;
    const modal = UI.openModal({
      title: 'Import Ustadz', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Import', cls: 'primary', onClick: (m, c) => {
          const db = Store.get();
          const lines = parseImportRows(m.querySelector('#imp-data').value).filter(c => c[0]);
          let count = 0;
          lines.forEach(c => {
            const nid = Store.uid('u');
            db.ustadz.push({ id: nid, nama: c[0], noHp: c[1] || '', email: c[2] || '', status: c[3] || 'Aktif', halaqah: c[4] || '' });
            const uname = c[5] || (c[1] && c[1].replace(/\D/g, '')) || c[0].toLowerCase().replace(/\s/g, '');
            db.users.push({ id: Store.uid('usr'), username: uname, password: c[6] || '12345678', role: 'ustadz', refId: nid });
            assignUstadzToHalaqah(db, nid, c[4] || '');
            count++;
          });
          Store.save(); Store.log('Import ' + count + ' ustadz'); c(); UI.toast('Import ' + count + ' ustadz', 'success'); ustadz();
        } }
      ]
    });
    bindImportFile(modal.modal, ['Nama', 'No HP', 'Email', 'Status', 'Halaqah', 'Username', 'Password']);
    modal.modal.querySelector('#imp-template').onclick = () => Shared.downloadTemplateExcel(
      'Template_Import_Ustadz',
      ['Nama', 'No HP', 'Email', 'Status', 'Halaqah', 'Username', 'Password'],
      [['Ust. Ali', '081234567890', 'ali@contoh.id', 'Aktif', 'Halaqah 1', 'ali_ustadz', '12345678'],
       ['Ust. Budi', '081234567891', 'budi@contoh.id', 'Aktif', 'Halaqah 2', 'budi_ustadz', '12345678']],
      'Isi tiap baris untuk 1 ustadz. Simpan sebagai .xls lalu salin isinya ke kolom di bawah, atau tempel langsung dari Excel.'
    );
  }

  /* ---------------- Halaqah ---------------- */
  function halaqah() {
    Shared.shell('admin', nav('admin_halaqah'), '');
    Shared.setHeader('Manajemen Halaqah', 'Ustadz, halaqah, dan santri');
    const db = Store.get();
    const moveOptions = selected => {
      const options = db.halaqah.map(h => ({ value: h.id, label: halaqahOptionLabel(h) }));
      return `<option value="" ${!selected ? 'selected' : ''}>Pilih halaqah</option>${UI.optionsFromList(options, 'value', 'label', selected)}`;
    };
    const santriRows = (santri, currentHalaqah) => santri.flatMap(s => {
      const programs = currentHalaqah
        ? Store.programsForSantriHalaqah(s, currentHalaqah)
        : Store.activeProgramsForSantri(s);
      return programs.map(program => {
        const assigned = Store.halaqahForSantriProgram(s, program);
        return { s, program, assigned };
      });
    }).map(({ s, program, assigned }, i) => `<tr>
      <td class="center">${i + 1}</td>
      <td><b>${UI.esc(s.nama)}</b><div class="muted" style="font-size:12px">${UI.esc(s.nis || '-')}</div></td>
      <td>${UI.esc(Store.educationLabel(s))}</td>
      <td><span class="badge ${program === 'Ziyadah' ? 'green' : program === 'Mutqin' ? 'warn' : 'blue'}">${UI.esc(program || '-')}</span></td>
      <td><select class="clay-select" data-move-target style="min-width:160px">${moveOptions(assigned && assigned.id)}</select></td>
      <td class="center"><button class="clay-btn sm secondary" data-save-move="${UI.esc(s.id)}" data-program="${UI.esc(program)}">Simpan</button></td>
    </tr>`).join('');
    const group = (title, h, santri) => `<div class="clay-card mb">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px">
        <div>
          <div class="section-title" style="margin:0">${UI.esc(title)}${h ? ` <span class="muted" style="font-size:13px;font-weight:400">· ${UI.esc(Store.ustadzNamesForHalaqah(h).join(', ') || 'Belum ditetapkan')}</span>` : ''}</div>
          ${h ? `<div class="muted" style="font-size:13px;margin-top:5px">Level: ${UI.esc(h.level || '-')} · ${UI.esc(h.hari || '-')} · ${UI.esc(h.jam || '-')} · ${UI.esc(h.ruangan || '-')}<br>Setoran Bacaan: <b>${h.setoranBacaan ? 'Aktif' : 'Nonaktif'}</b></div>` : '<div class="muted" style="font-size:13px;margin-top:5px">Santri yang belum memiliki halaqah aktif.</div>'}
        </div>
        ${h ? `<div>${rowActionButtons([
          ...((Store.hasFeature('raport') && Store.raportMenuAllowed()) ? [{ label: 'Raport Halaqah', cls: 'primary', attr: ` data-raport-halaqah="${UI.esc(h.id)}"`, title: 'Cetak / unduh raport 1 halaqah ini' }] : []),
          { label: 'Edit Halaqah', attr: ` data-edit-halaqah="${UI.esc(h.id)}"` },
          { label: 'Hapus', cls: 'danger', attr: ` data-del="${UI.esc(h.id)}"` }
        ])}</div>` : ''}
      </div>
      <div class="table-wrap"><table class="clay-table">
        <thead><tr><th class="center">No</th><th>Santri</th><th>Tingkat & Kelas</th><th>Jenis Setoran</th><th>Pindah ke Halaqah</th><th class="center">Aksi</th></tr></thead>
        <tbody>${santriRows(santri, h) || '<tr><td colspan="6"><div class="empty">Belum ada santri.</div></td></tr>'}</tbody>
      </table></div>
    </div>`;
    const groups = db.halaqah.map(h => group(h.nama, h, db.santri
      .filter(s => Store.santriHasHalaqah(s, h))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id')))).join('');
    const withoutHalaqah = db.santri.filter(s => !Store.halaqahForSantri(s).length).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    document.getElementById('view-content').innerHTML = `
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px">
      <div class="muted" style="font-size:13px">Penempatan dan jenis setoran disimpan terpisah. Santri Ziyadah boleh ditempatkan di halaqah Mutqin dan tetap setoran Ziyadah.</div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${Store.hasFeature('raport') ? '<button class="clay-btn secondary" id="btn-halaqah-ujian" type="button">Atur Halaqah Ujian</button>' : ''}
          <button class="clay-btn primary" id="btn-add">+ Tambah Halaqah</button>
        </div>
      </div>
      ${groups || '<div class="empty">Belum ada halaqah.</div>'}
      ${withoutHalaqah.length ? group('Belum Ditentukan Halaqah', null, withoutHalaqah) : ''}`;
    document.getElementById('btn-add').onclick = () => halaqahForm();
    const huBtn = document.getElementById('btn-halaqah-ujian');
    if (huBtn) huBtn.onclick = () => App.navigate('admin_ujian', { initialTab: 'halaqah' });
    document.querySelectorAll('[data-raport-halaqah]').forEach(b => b.onclick = () => App.navigate('admin_raport', { halaqahId: b.dataset.raportHalaqah }));
    document.querySelectorAll('[data-edit-halaqah]').forEach(b => b.onclick = () => halaqahForm(b.dataset.editHalaqah));
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      UI.confirmDialog('Hapus Halaqah', 'Yakin hapus halaqah?', () => {
        const db = Store.get();
        db.santri.forEach(santri => {
          const assignments = Object.assign({}, santri.halaqahProgram || {});
          Object.keys(assignments).forEach(program => { if (assignments[program] === b.dataset.del) delete assignments[program]; });
          santri.halaqahProgram = assignments;
        });
        db.halaqah = db.halaqah.filter(x => x.id !== b.dataset.del);
        Store.recalcHalaqah(); Store.save(); Store.log('Hapus halaqah'); UI.toast('Dihapus'); halaqah();
      });
    });
    document.querySelectorAll('[data-save-move]').forEach(button => button.onclick = async () => {
      const row = button.closest('tr');
      const target = row.querySelector('[data-move-target]').value;
      const santri = Store.findSantri(button.dataset.saveMove);
      const program = button.dataset.program;
      const targetHalaqah = Store.findHalaqahById(target);
      const currentHalaqah = santri && Store.halaqahForSantriProgram(santri, program);
      if (!santri || !targetHalaqah) { UI.toast('Pilih halaqah tujuan', 'error'); return; }
      if (currentHalaqah && currentHalaqah.id === targetHalaqah.id) { UI.toast('Belum ada perubahan halaqah', 'error'); return; }
      const previous = {
        programAktif: [...Store.activeProgramsForSantri(santri)],
        halaqahProgram: Object.assign({}, santri.halaqahProgram || {}),
        level: santri.level,
        halaqah: santri.halaqah
      };
      const assignments = Object.assign({}, previous.halaqahProgram, { [program]: targetHalaqah.id });
      Store.configureSantriPrograms(santri, previous.programAktif, assignments, previous.level);
      Store.recalcHalaqah();
      button.disabled = true;
      const saved = await Store.save();
      if (!saved) {
        Object.assign(santri, previous);
        Store.recalcHalaqah();
        button.disabled = false;
        UI.toast('Perpindahan gagal disimpan', 'error');
        return;
      }
      Store.log('Pindah santri: ' + santri.nama + ' ke ' + targetHalaqah.nama + ' (' + program + ')');
      UI.toast('Halaqah ' + santri.nama + ' untuk ' + program + ' diperbarui', 'success');
      halaqah();
    });
  }

  function halaqahForm(id) {
    const db = Store.get();
    const h = id ? db.halaqah.find(x => x.id === id) : null;
    const selectedUstadzIds = h ? Store.ustadzIdsForHalaqah(h) : [];
    const ustadzChecks = db.ustadz.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map(u => `
      <label class="row" style="gap:8px;cursor:pointer;padding:5px 0">
        <input type="checkbox" data-halaqah-ustadz value="${UI.esc(u.id)}" ${selectedUstadzIds.includes(u.id) ? 'checked' : ''}>
        <span>${UI.esc(u.nama)} <span class="muted" style="font-size:12px">(${UI.esc(u.halaqah || 'Belum ditugaskan')})</span></span>
      </label>`).join('');
    const enabledLevels = Store.enabledPrograms();
    const levelChoices = enabledLevels.length ? enabledLevels : db.levelTahfidz;
    const curLevel = h ? h.level : (levelChoices[0] || 'Tahsin');
    const allLevels = [...new Set([...levelChoices, ...(h && h.level ? [h.level] : [])])];
    const hasZiyadah = Store.hasFeature('ziyadah');
    const body = `
      <div class="row">
        <div style="flex:1">${UI.field('Nama Halaqah', `<input class="clay-input" id="f-nama" value="${h ? UI.esc(h.nama) : ''}">`)}</div>
        <div style="flex:1">${UI.field('Nama Halaqah Arab (Opsional)', `<input class="clay-input" id="f-nama-arab" dir="rtl" value="${h ? UI.esc(h.namaArab || '') : ''}" placeholder="مثال: حلقة عمر">`)}</div>
      </div>
      ${UI.field('Ustadz Pengampu', `<div class="clay-card pad-sm" style="max-height:190px;overflow:auto">${ustadzChecks || '<div class="muted">Belum ada ustadz.</div>'}</div><div class="muted" style="font-size:12px;margin-top:4px">Boleh pilih lebih dari satu ustadz. Ustadz yang dipilih akan dipindahkan dari halaqah sebelumnya.</div>`)}
      <div class="row">
        <div style="flex:1">${UI.field('Level', `<select class="clay-select" id="f-level">${UI.optionsFromList(allLevels.map(l => ({ v: l, l })), 'v', 'l', curLevel)}</select>`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Hari', `<input class="clay-input" id="f-hari" value="${h ? UI.esc(h.hari) : 'Senin-Rabu-Jumat'}">`)}</div>
        <div style="flex:1">${UI.field('Jam', `<input class="clay-input" id="f-jam" value="${h ? UI.esc(h.jam) : '07:00-08:30'}">`)}</div>
      </div>
      ${UI.field('Ruangan', `<input class="clay-input" id="f-ruang" value="${h ? UI.esc(h.ruangan) : ''}">`)}
      <div ${hasZiyadah ? '' : 'style="display:none"'}>
        ${UI.field('Fitur Setoran', `<label class="row" style="gap:8px;cursor:pointer"><input id="f-setoran-bacaan" type="checkbox" ${h && h.setoranBacaan ? 'checked' : ''}> <span>Aktifkan tahap Setoran Bacaan untuk halaqah ini</span></label><div class="muted" style="font-size:12px;margin-top:4px">Jika nonaktif, ustadz langsung menginput setoran hafalan.</div>`)}
      </div>`;
    UI.openModal({
      title: id ? 'Edit Halaqah' : 'Tambah Halaqah', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, c) => {
          const db = Store.get();
          const data = { nama: m.querySelector('#f-nama').value.trim(), namaArab: (m.querySelector('#f-nama-arab')?.value || '').trim(), level: m.querySelector('#f-level').value, hari: m.querySelector('#f-hari').value.trim(), jam: m.querySelector('#f-jam').value.trim(), ruangan: m.querySelector('#f-ruang').value.trim(), setoranBacaan: m.querySelector('#f-setoran-bacaan').checked };
          const ustadzIds = [...m.querySelectorAll('[data-halaqah-ustadz]:checked')].map(input => input.value);
          if (!data.nama) { UI.toast('Nama wajib', 'error'); return; }
          if (db.halaqah.some(x => x.id !== id && x.nama.toLowerCase() === data.nama.toLowerCase())) { UI.toast('Nama halaqah sudah digunakan', 'error'); return; }
          let target;
          if (id) {
            target = db.halaqah.find(x => x.id === id);
            const oldName = target.nama;
            Object.assign(target, data);
            if (oldName !== target.nama) {
              db.santri.forEach(s => {
                if (s.halaqah === oldName) s.halaqah = target.nama;
                const primaryHalaqah = Store.halaqahForSantriProgram(s, s.level);
                if (primaryHalaqah && primaryHalaqah.id === target.id) s.halaqah = target.nama;
              });
              db.ustadz.forEach(u => { if (u.halaqah === oldName) u.halaqah = target.nama; });
              (db.jurnalTalim || []).forEach(j => { if (j.halaqah === oldName) j.halaqah = target.nama; });
            }
          } else {
            target = { id: Store.uid('h'), jumlahSantri: 0, ...data };
            db.halaqah.push(target);
          }
          syncHalaqahUstadz(db, target, ustadzIds);
          Store.recalcHalaqah(); Store.log('Simpan halaqah'); await Store.save(); c(); UI.toast('Tersimpan', 'success'); halaqah();
        } }
      ]
    });
  }

  /* ---------------- Master Surat ---------------- */
  function master() {
    Shared.shell('admin', nav('admin_master'), '');
    Shared.setHeader('Master Surat Al-Qur\'an', '114 Surat · Referensi Mushaf Standar Indonesia');
    const rows = SURAHS.map(s => `<tr>
      <td>${s.n}</td><td><b>${UI.esc(s.latin)}</b> <span class="muted">${s.arab}</span></td>
      <td>${s.ayahs}</td><td>${s.page}</td><td>${surahEndPage(s.n)}</td>
      <td>${pageToJuz(s.page)}</td>
    </tr>`).join('');
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card">
        <div class="section-title">Database Surat (${SURAHS.length})</div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>#</th><th>Nama</th><th>Ayat</th><th>Hal Awal</th><th>Hal Akhir</th><th>Juz</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </div>`;
  }

  /* ---------------- Riwayat (admin: pilih santri) ---------------- */
  function riwayat() {
    Shared.shell('admin', nav('admin_riwayat'), '');
    Shared.setHeader('Riwayat Santri', 'Histori lengkap per santri');
    const db = Store.get();
    const santriList = db.santri;
    
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card">
        <label class="field-label">Cari Santri</label>
        <input class="clay-input" id="riwayat-search" type="search" placeholder="Ketik nama atau NIS santri..." autocomplete="off" />
        <div id="riwayat-santri-list" class="mt" style="max-height:200px;overflow-y:auto"></div>
        <div id="riwayat-content" class="mt"></div>
      </div>`;
    const searchInput = document.getElementById('riwayat-search');
    const santriListEl = document.getElementById('riwayat-santri-list');
    
    let selectedSantriId = santriList[0] && santriList[0].id;
    let searchTimer = null;
    
    function updateSantriList() {
      const term = searchInput.value.trim().toLowerCase();
      const filtered = santriList.filter(s => {
        return s.nama.toLowerCase().includes(term) || (s.nis && s.nis.toString().includes(term));
      });
      
      if (!filtered.length) {
        santriListEl.innerHTML = '<div class="empty">Santri tidak ditemukan.</div>';
        document.getElementById('riwayat-content').innerHTML = '';
        return;
      }
      
      santriListEl.innerHTML = filtered.map(s => `
        <div class="search-item ${s.id === selectedSantriId ? 'active' : ''}" data-sid="${s.id}" style="padding:8px 12px;cursor:pointer;border-radius:8px;margin:2px 0">
          <b>${UI.esc(s.nama)}</b> <span class="muted">(${UI.esc(s.nis || '-')})</span> <span class="muted" style="font-size:12px">${UI.esc(Store.halaqahSummaryForSantri(s))}</span>
        </div>
      `).join('');
      
      santriListEl.querySelectorAll('.search-item').forEach(el => {
        el.onclick = () => {
          santriListEl.querySelectorAll('.search-item').forEach(x => x.classList.remove('active'));
          el.classList.add('active');
          selectedSantriId = el.dataset.sid;
          const content = document.getElementById('riwayat-content');
          content.innerHTML = Shared.renderRiwayat(selectedSantriId);
          bindActions();
        };
      });
      
      if (!filtered.some(s => s.id === selectedSantriId)) {
        selectedSantriId = filtered[0].id;
        document.getElementById('riwayat-content').innerHTML = Shared.renderRiwayat(selectedSantriId);
        bindActions();
      }
    }
    
    function bindActions() {
      document.querySelectorAll('[data-hapus]').forEach(el => {
        el.onclick = () => {
          const type = el.dataset.hapus;
          const id = el.dataset.id;
          UI.confirmDialog('Hapus Setoran', 'Yakin ingin menghapus setoran ini?', () => {
            const db = Store.get();
            if (type === 'tahsin') db.tahsin = db.tahsin.filter(x => x.id !== id);
            else if (type === 'ziyadahBacaan') db.ziyadahBacaan = db.ziyadahBacaan.filter(x => x.id !== id);
            else if (type === 'ziyadahHafalan') db.ziyadahHafalan = db.ziyadahHafalan.filter(x => x.id !== id);
            else if (type === 'mutqin') db.mutqin = db.mutqin.filter(x => x.id !== id);
            else if (type === 'murojaah') db.murojaah = (db.murojaah || []).filter(x => x.id !== id);
            Store.save(); UI.toast('Setoran dihapus', 'success');
            document.getElementById('riwayat-content').innerHTML = Shared.renderRiwayat(selectedSantriId);
            bindActions();
          });
        };
      });
    }
    
    const scheduleSearch = () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(updateSantriList, 150);
    };
    Shared.bindSearchInput(searchInput, scheduleSearch);
    
    updateSantriList();
  }

  /* ---------------- Laporan ---------------- */
  function laporan() {
    Shared.shell('admin', nav('admin_laporan'), '');
    Shared.setHeader('Laporan', 'Filter & export');
    const db = Store.get();
    const isAdmin = Store.getSession()?.role === 'admin';
    const showAtt = db.settings?.laporanSertakanKehadiran !== false;
    const range = Shared.rekapSetoranRange();
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card mb">
        <div class="section-title">Filter Laporan</div>
        <div class="row">
          <div style="flex:1">${UI.field('Dari Tanggal', `<input type="date" class="clay-input" id="f-dari" value="${range.dari}">`)}</div>
          <div style="flex:1">${UI.field('Sampai Tanggal', `<input type="date" class="clay-input" id="f-sampai" value="${range.sampai}">`)}</div>
          <div style="flex:1">${UI.field('Halaqah', `<select class="clay-select" id="f-halaqah"><option value="">Semua</option>${UI.optionsFromList(db.halaqah.map(h => ({ v: h.nama, l: halaqahOptionLabel(h) })), 'v', 'l')}</select>`)}</div>
          <div style="flex:1">${UI.field('Level', `<select class="clay-select" id="f-level"><option value="">Semua</option>${UI.optionsFromList(db.levelTahfidz.map(l => ({ v: l, l })), 'v', 'l')}</select>`)}</div>
          <div style="flex:1">${UI.field('Tingkat', `<select class="clay-select" id="f-tingkat"><option value="">Semua</option>${UI.optionsFromList(Store.tingkatOptions().map(t => ({ v: t, l: t })), 'v', 'l')}</select>`)}</div>
          <div style="flex:1">${UI.field('Kelas', `<select class="clay-select" id="f-kelas" disabled><option value="">Pilih tingkat dahulu</option></select>`)}</div>
          <div style="flex:1">${UI.field('Status', `<select class="clay-select" id="f-status"><option value="">Semua</option><option>Aktif</option><option>Nonaktif</option></select>`)}</div>
        </div>
        <div class="row mt" style="align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="clay-btn ghost" data-lap-preset="week">7 Hari</button>
            <button class="clay-btn ghost" data-lap-preset="thisweek">Minggu Ini</button>
            <button class="clay-btn ghost" data-lap-preset="month">Bulan Ini</button>
            <button class="clay-btn ghost" data-lap-preset="lastmonth">Bulan Lalu</button>
          </div>
          ${isAdmin ? `<div class="row center" style="gap:14px;flex-wrap:wrap">
            <label class="row center" style="gap:6px;cursor:pointer;font-size:13px;user-select:none">
              <input type="checkbox" id="f-sertakan-kehadiran" ${showAtt ? 'checked' : ''}>
              <span>Sertakan Kehadiran</span>
            </label>
          </div>` : ''}
        </div>
      </div>
      <div id="laporan-content"></div>`;
    const apply = () => {
      const attEl = document.getElementById('f-sertakan-kehadiran');
      const f = {
        dari: document.getElementById('f-dari').value,
        sampai: document.getElementById('f-sampai').value,
        halaqah: document.getElementById('f-halaqah').value,
        level: document.getElementById('f-level').value,
        tingkat: document.getElementById('f-tingkat').value,
        kelas: document.getElementById('f-kelas').value,
        status: document.getElementById('f-status').value,
        bulan: (document.getElementById('f-dari').value || '').slice(0, 7),
        includeAttendance: attEl ? attEl.checked : (Store.getSettings().laporanSertakanKehadiran !== false)
      };
      Shared.setRekapSetoranRange(f.dari, f.sampai);
      Shared.loadLaporan(document.getElementById('laporan-content'), f);
    };
    [
      ['f-sertakan-kehadiran', 'laporanSertakanKehadiran']
    ].forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (el) el.onchange = () => {
        const curDb = Store.get();
        if (!curDb.settings || typeof curDb.settings !== 'object') curDb.settings = {};
        curDb.settings[key] = !!el.checked;
        Store.save();
        apply();
      };
    });
    document.querySelectorAll('[data-lap-preset]').forEach(button => button.onclick = () => {
      const today = Store.todayStr();
      const preset = button.dataset.lapPreset;
      let dari = today, sampai = today;
      if (preset === 'week') dari = Store.tambahHari(today, -6);
      if (preset === 'thisweek') {
        dari = Shared.mondayOf(today);
        sampai = today;
      }
      if (preset === 'month') dari = today.slice(0, 8) + '01';
      if (preset === 'lastmonth') {
        const awal = new Date(today.slice(0, 8) + '01T12:00:00');
        awal.setMonth(awal.getMonth() - 1);
        const akhir = new Date(awal.getFullYear(), awal.getMonth() + 1, 0);
        dari = `${awal.getFullYear()}-${String(awal.getMonth() + 1).padStart(2, '0')}-01`;
        sampai = `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`;
      }
      document.getElementById('f-dari').value = dari;
      document.getElementById('f-sampai').value = sampai;
      apply();
    });
    // Kelas selalu mengikuti Tingkat: daftar kelas di luar tingkat terpilih tidak
    // relevan, jadi dropdown-nya dinonaktifkan sampai tingkat dipilih.
    document.getElementById('f-tingkat').onchange = () => {
      const tingkat = document.getElementById('f-tingkat').value;
      const kelasSelect = document.getElementById('f-kelas');
      if (!tingkat) {
        kelasSelect.innerHTML = '<option value="">Pilih tingkat dahulu</option>';
        kelasSelect.disabled = true;
      } else {
        kelasSelect.innerHTML = `<option value="">Semua</option>${UI.optionsFromList(Store.kelasOptions(tingkat).map(k => ({ v: k, l: 'Kelas ' + k })), 'v', 'l')}`;
        kelasSelect.disabled = false;
      }
      apply();
    };
    ['f-dari', 'f-sampai', 'f-halaqah', 'f-level', 'f-kelas', 'f-status'].forEach(id => document.getElementById(id).onchange = apply);
    apply();
  }

  /* ---------------- Laporan Murojaah (terpisah dari setoran) ---------------- */
  function laporanMurojaah() {
    Shared.shell('admin', nav('admin_laporan_murojaah'), '');
    Shared.setHeader('Laporan Murojaah', 'Rekap murojaah seluruh santri');
    Shared.renderLaporanMurojaah(document.getElementById('view-content'), { santriList: Store.get().santri || [] });
  }

  /* ---------------- Raport Santri ---------------- */
  function raport(opts) {
    const session = Store.getSession();
    Shared.shell('admin', nav('admin_raport'), '');
    Shared.setHeader('Raport Santri', 'Evaluasi semester, catatan pembimbing, dan cetak raport santri');
    Shared.renderRaportPage(document.getElementById('view-content'), {
      mode: 'staff',
      canEdit: !session || session.role !== 'pengawas',
      halaqahId: opts?.halaqahId || '',
      ustadzId: opts?.ustadzId || '',
      santriList: Store.get().santri || []
    });
  }

  /* ---------------- Penilaian & Halaqah Ujian ---------------- */
  function ujian(opts) {
    const session = Store.getSession();
    const isPengawas = !!(session && session.role === 'pengawas');
    Shared.shell('admin', nav('admin_ujian'), '');
    Shared.setHeader('Penilaian & Halaqah Ujian', 'Atur halaqah ujian dan input nilai ujian Tahsin & Tahfidz untuk Raport');
    Shared.renderPenilaianUjianPage(document.getElementById('view-content'), {
      canManageHalaqah: !isPengawas,
      canEditGrades: !isPengawas,
      isUstadzScope: false,
      initialTab: opts?.initialTab || 'nilai',
      initialHalaqahId: opts?.halaqahId || ''
    });
  }

  /* ---------------- Monitoring Pengisian Nilai & Capaian ----------------
     Checklist per kelas: admin langsung melihat mana nilai, capaian
     Indonesia, dan capaian Arab yang sudah diisi untuk tiap mapel kajian
     (serta nilai ujian). Satu sel: ✓ bila seluruh santri kelas terisi,
     n/m bila sebagian, – bila belum. */
  function monitoring() {
    Shared.shell('admin', nav('admin_monitoring'), '');
    Shared.setHeader('Monitoring Pengisian', 'Checklist kelengkapan nilai & capaian per kelas');
    const db = Store.get();
    const cfg = db.settings || {};
    const taList = (Array.isArray(cfg.tahunAjaranList) && cfg.tahunAjaranList.length) ? cfg.tahunAjaranList : [cfg.tahunAjaran || '2025/2026'];
    const semList = (Array.isArray(cfg.semesterList) && cfg.semesterList.length) ? cfg.semesterList : [cfg.semester || 'Ganjil'];
    const state = {
      ta: taList.includes(cfg.tahunAjaran) ? cfg.tahunAjaran : taList[0],
      sem: semList.includes(cfg.semester) ? cfg.semester : semList[0],
      onlyIncomplete: false
    };
    const container = document.getElementById('view-content');

    const cell = (done, total, missing) => {
      if (!total) return '<span class="muted">–</span>';
      const tip = (missing && missing.length) ? ` title="Belum: ${UI.esc(missing.join(', '))}"` : '';
      if (done >= total) return `<span${tip} style="color:#16a34a;font-weight:700;font-size:15px">✓</span>`;
      if (done > 0) return `<span${tip} style="color:#d97706;font-weight:600">${done}/${total}</span>`;
      return `<span${tip} class="muted">–</span>`;
    };

    const rowHtml = (labelHtml, hasil) => `<tr>
      <td>${labelHtml}</td>
      <td class="center">${cell(hasil.nilai, hasil.total, hasil.missingNilai)}</td>
      <td class="center">${cell(hasil.cap, hasil.total, hasil.missingCap)}</td>
      <td class="center">${cell(hasil.capAr, hasil.total, hasil.missingCapAr)}</td>
    </tr>`;

    // Hitung satu baris checklist dari daftar santri + pengambil nilai per
    // santri: { nilai, capaian, capaianArab } (boleh null bila belum ada).
    const tallyRow = (list, pick) => {
      const hasil = { total: list.length, nilai: 0, cap: 0, capAr: 0, missingNilai: [], missingCap: [], missingCapAr: [] };
      list.forEach(s => {
        const v = pick(s) || {};
        if (Number(v.nilai) > 0) hasil.nilai++; else hasil.missingNilai.push(s.nama);
        if (String(v.capaian || '').trim()) hasil.cap++; else hasil.missingCap.push(s.nama);
        if (String(v.capaianArab || '').trim()) hasil.capAr++; else hasil.missingCapAr.push(s.nama);
      });
      return hasil;
    };

    function render() {
      const santriAktif = (db.santri || []).filter(s => s && s.status !== 'Nonaktif');
      const classes = new Map();
      santriAktif.forEach(s => {
        const key = Store.talimClassKey(Store.tingkatForSantri(s), Store.kelasForSantri(s));
        if (!classes.has(key)) classes.set(key, []);
        classes.get(key).push(s);
      });

      // Mapel per kelas mengikuti penugasan mengajar ustadz. Bila belum ada
      // penugasan sama sekali, semua mapel ditampilkan.
      const hasAnyAssignment = (db.ustadz || []).some(u => Store.talimAssignmentsForUstadz(u).some(a => a.kelasKeys.length));
      const mapelForClass = classKey => {
        if (!hasAnyAssignment) return Store.talimMapel();
        const assigned = new Set();
        (db.ustadz || []).forEach(u => Store.talimAssignmentsForUstadz(u).forEach(a => {
          if (!a.kelasKeys.length || a.kelasKeys.includes(classKey)) assigned.add(a.mapel.id);
        }));
        return Store.talimMapel().filter(m => assigned.has(m.id));
      };

      // Jurnal materi kajian per kelas+mapel: capaian otomatis tersedia darinya.
      const jurnalKeys = new Set();
      (db.jurnalTalim || []).forEach(j => {
        if (!j) return;
        const keys = Array.isArray(j.kelasKeys) && j.kelasKeys.length
          ? j.kelasKeys
          : ((j.tingkat || j.kelas) ? [Store.talimClassKey(j.tingkat, j.kelas)] : []);
        keys.forEach(k => jurnalKeys.add(k + '|' + (j.mapelId || '')));
      });

      const tingkatOrder = Store.tingkatOptions();
      const classKeys = [...classes.keys()].sort((a, b) => {
        const A = Store.talimClassFromKey(a);
        const B = Store.talimClassFromKey(b);
        const ia = tingkatOrder.indexOf(A.tingkat);
        const ib = tingkatOrder.indexOf(B.tingkat);
        const oa = ia === -1 ? 999 : ia;
        const ob = ib === -1 ? 999 : ib;
        if (oa !== ob) return oa - ob;
        return String(A.kelas).localeCompare(String(B.kelas), 'id', { numeric: true });
      });

      const cards = classKeys.map(classKey => {
        const santri = classes.get(classKey).slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
        const rpBySantri = new Map(santri.map(s => [s.id, Store.raportFor(s.id, state.ta, state.sem)]));
        const ujBySantri = new Map(santri.map(s => [s.id, Store.ujianNilaiFor(s.id, state.ta, state.sem)]));
        let totalSel = 0, doneSel = 0;
        const countSel = hasil => {
          if (!hasil.total) return;
          totalSel += 3;
          if (hasil.nilai >= hasil.total) doneSel++;
          if (hasil.cap >= hasil.total) doneSel++;
          if (hasil.capAr >= hasil.total) doneSel++;
        };

        const mapelRows = mapelForClass(classKey).map(m => {
          const adaJurnal = jurnalKeys.has(classKey + '|' + m.id);
          const hasil = tallyRow(santri, s => {
            const rp = rpBySantri.get(s.id);
            const e = rp && rp.nilaiKajian ? rp.nilaiKajian[m.id] : null;
            const obj = (e && typeof e === 'object') ? e : { nilai: e };
            return {
              nilai: obj.nilai,
              capaian: String(obj.capaian || '').trim() || (adaJurnal ? 'auto' : ''),
              capaianArab: String(obj.capaianArab || '').trim() || (adaJurnal ? 'auto' : '')
            };
          });
          countSel(hasil);
          return rowHtml(
            `<b>${UI.esc(m.nama)}</b>${m.namaArab ? `<div class="muted" dir="rtl" style="font-size:12px">${UI.esc(m.namaArab)}</div>` : ''}`,
            hasil
          );
        }).join('');

        const ujianRow = (labelId, labelAr, list, pick) => {
          if (!list.length) return '';
          // Baris ujian hanya relevan tampil bila ada santri yang sudah punya isian.
          const entries = list.map(s => pick(ujBySantri.get(s.id)));
          const anyFilled = entries.some(u => u && (Number(u.nilai) > 0 || String(u.materi || '').trim() || String(u.materiArab || '').trim()));
          if (!anyFilled) return '';
          const hasil = tallyRow(list, s => {
            const u = pick(ujBySantri.get(s.id));
            return u ? { nilai: u.nilai, capaian: u.materi, capaianArab: u.materiArab } : null;
          });
          countSel(hasil);
          return rowHtml(`<b>${labelId}</b><div class="muted" dir="rtl" style="font-size:12px">${labelAr}</div>`, hasil);
        };
        const tahsinSantri = santri.filter(s => Store.santriCanHaveUjianTahsin(s));
        const ujianRows = ujianRow('Ujian Tahsin', 'اختبار التحسين', tahsinSantri, u => u && u.tahsin)
          + ujianRow('Ujian Tahfidz', 'اختبار التحفيظ', santri, u => u && u.tahfidz);

        const allDone = totalSel > 0 && doneSel >= totalSel;
        if (state.onlyIncomplete && allDone) return '';
        return `<div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <div class="section-title" style="margin:0">${UI.esc(Store.talimClassLabel(classKey))}</div>
            <div class="row center" style="gap:8px">
              <span class="badge blue" style="font-size:11px">${santri.length} santri</span>
              <span class="badge ${allDone ? 'green' : 'cream'}" style="font-size:11px">${doneSel}/${totalSel} terisi</span>
            </div>
          </div>
          <div class="table-wrap"><table class="clay-table">
            <thead><tr>
              <th>Mapel</th>
              <th class="center" style="width:88px">Nilai<div dir="rtl" style="font-weight:400;font-size:11px">الدرجة</div></th>
              <th class="center" style="width:88px">Capaian<div dir="rtl" style="font-weight:400;font-size:11px">الإنجاز</div></th>
              <th class="center" style="width:88px">Capaian Arab<div dir="rtl" style="font-weight:400;font-size:11px">الإنجاز العربي</div></th>
            </tr></thead>
            <tbody>${mapelRows || '<tr><td colspan="4" class="muted">Belum ada mapel kajian.</td></tr>'}${ujianRows}</tbody>
          </table></div>
        </div>`;
      }).join('');

      const cardsHtml = cards || `<div class="clay-card"><div class="empty">${
        !classKeys.length ? 'Belum ada santri aktif.'
          : (state.onlyIncomplete ? 'Semua kelas sudah lengkap pada periode ini.' : 'Tidak ada data.')
      }</div></div>`;

      container.innerHTML = `
        <div class="clay-card mb">
          <div class="row">
            <div style="flex:1;min-width:150px">${UI.field('Tahun Ajaran', `<select class="clay-select" id="mon-ta">${UI.optionsFromList(taList.map(v => ({ v, l: v })), 'v', 'l', state.ta)}</select>`)}</div>
            <div style="flex:1;min-width:150px">${UI.field('Semester', `<select class="clay-select" id="mon-sem">${UI.optionsFromList(semList.map(v => ({ v, l: v })), 'v', 'l', state.sem)}</select>`)}</div>
            <label class="row center" style="gap:6px;cursor:pointer;font-size:13px;user-select:none;padding-top:18px">
              <input type="checkbox" id="mon-only-incomplete" ${state.onlyIncomplete ? 'checked' : ''}>
              <span>Hanya kelas yang belum lengkap</span>
            </label>
          </div>
          <div class="muted" style="font-size:12px;margin-top:8px">
            ✓ = semua santri kelas sudah terisi · n/m = baru sebagian · – = belum ada.
            Capaian dihitung terisi bila tersimpan di raport atau tersedia otomatis dari jurnal materi kajian.
          </div>
        </div>
        ${cardsHtml}`;

      [['#mon-ta', 'ta'], ['#mon-sem', 'sem'], ['#mon-only-incomplete', 'onlyIncomplete']].forEach(([sel, key]) => {
        const el = container.querySelector(sel);
        if (!el) return;
        el.onchange = () => { state[key] = el.type === 'checkbox' ? el.checked : el.value; render(); };
      });
    }

    render();
  }

  /* ---------------- Rekap Kehadiran ----------------
     Totalan Hadir/Izin/Sakit/Alfa per orang untuk satu periode. Alfa hanya
     dihitung dari catatan berstatus "Alfa" yang dipilih guru/ustadz. */
  function rekapKehadiran() {
    Shared.shell('admin', nav('admin_rekap_kehadiran'), '');
    Shared.setHeader('Rekap Kehadiran', 'Totalan hadir, izin, sakit, dan alfa per periode');
    const db = Store.get();
    const sesiTersedia = Store.sesiList();
    const hariIni = Store.todayStr();
    const awalBulan = hariIni.slice(0, 8) + '01';

    document.getElementById('view-content').innerHTML = `
      <div class="clay-card mb">
        <div class="row">
          <div style="flex:1;min-width:140px">${UI.field('Dari Tanggal', `<input type="date" class="clay-input" id="rk-dari" value="${awalBulan}">`)}</div>
          <div style="flex:1;min-width:140px">${UI.field('Sampai Tanggal', `<input type="date" class="clay-input" id="rk-sampai" value="${hariIni}">`)}</div>
          <div style="flex:1;min-width:140px">${UI.field('Sesi', `<select class="clay-select" id="rk-sesi"><option value="">Semua Sesi</option>${sesiTersedia.map(s => `<option>${UI.esc(s)}</option>`).join('')}</select>`)}</div>
          <div style="flex:1;min-width:150px">${UI.field('Halaqah', `<select class="clay-select" id="rk-halaqah"><option value="">Semua Halaqah</option>${UI.optionsFromList(db.halaqah.map(h => ({ v: h.id, l: halaqahOptionLabel(h, false) })), 'v', 'l')}</select>`)}</div>
        </div>
        <div class="row mt">
          <button class="clay-btn ghost" data-rk-preset="today">Hari Ini</button>
          <button class="clay-btn ghost" data-rk-preset="week">7 Hari</button>
          <button class="clay-btn ghost" data-rk-preset="thisweek">Minggu Ini</button>
          <button class="clay-btn ghost" data-rk-preset="month">Bulan Ini</button>
          <button class="clay-btn ghost" data-rk-preset="lastmonth">Bulan Lalu</button>
          ${Store.hasFeature('exportExcel') ? '<button class="clay-btn secondary" id="rk-export">Export Excel</button>' : ''}
        </div>
      </div>
      <div class="pill-tabs" id="rk-tab-bar">
        <button class="pill active" data-rk-tab="santri">Santri</button>
        <button class="pill" data-rk-tab="ustadz">Ustadz</button>
      </div>
      <div data-rk-panel="santri"><div id="rk-santri"></div></div>
      <div data-rk-panel="ustadz" style="display:none"><div id="rk-ustadz"></div></div>`;

    function filter() {
      const dari = document.getElementById('rk-dari').value;
      let sampai = document.getElementById('rk-sampai').value || dari;
      const batas = dari ? Store.tambahHari(dari, 365) : '';
      if (batas && sampai > batas) sampai = batas;
      const sesi = document.getElementById('rk-sesi').value;
      return {
        dari,
        sampai,
        sesiList: sesi ? [sesi] : sesiTersedia.slice(),
        halaqahId: document.getElementById('rk-halaqah').value
      };
    }

    // Persentase kehadiran dihitung dari slot efektif (total slot dikurangi sesi libur).
    function persen(total) {
      if (typeof total.persen === 'number') return total.persen;
      const eff = (total.slot || 0) - (total.Libur || 0);
      if (!eff) return (total.Hadir ? 100 : 0);
      return Math.round(((total.Hadir || 0) / eff) * 100);
    }

    function badgeAngka(value, cls) {
      if (!value) return '<span class="muted">-</span>';
      return `<span class="badge ${cls}">${value}</span>`;
    }

    function renderSantri(f) {
      const target = f.halaqahId ? Store.findHalaqahById(f.halaqahId) : null;
      const list = db.santri
        .filter(s => s.status !== 'Nonaktif')
        .filter(s => !target || Store.santriHasHalaqah(s, target))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

      const rows = list.map(s => {
        const r = Store.rekapKehadiranSantri(s.id, f.dari, f.sampai, f.sesiList);
        return { s, ...r.total, perSesi: r.perSesi };
      });
      const jumlah = rows.reduce((acc, r) => ({
        Hadir: acc.Hadir + r.Hadir, Izin: acc.Izin + r.Izin,
        Sakit: acc.Sakit + r.Sakit, Libur: acc.Libur + (r.Libur || 0), Alfa: acc.Alfa + r.Alfa
      }), { Hadir: 0, Izin: 0, Sakit: 0, Libur: 0, Alfa: 0 });

      const sesiHeads = f.sesiList.map(sesi => `<th class="center">${UI.esc(sesi)}</th>`).join('');
      const body = rows.map((r, i) => {
        const sesiCells = f.sesiList.map(sesi => {
          const p = r.perSesi[sesi];
          return `<td class="center" style="font-size:12px">${UI.esc(p.Hadir || 0)}/${UI.esc(p.Izin || 0)}/${UI.esc(p.Sakit || 0)}/${UI.esc(p.Libur || 0)}/${UI.esc(p.Alfa || 0)}</td>`;
        }).join('');
        return `<tr>
          <td class="center">${i + 1}</td>
          <td><b>${UI.esc(r.s.nama)}</b><div class="muted" style="font-size:11px">${UI.esc(r.s.nis || '-')}</div></td>
          <td>${UI.esc(Store.educationLabel(r.s))}</td>
          <td>${UI.esc(Store.halaqahSummaryForSantri(r.s))}</td>
          ${sesiCells}
          <td class="center">${badgeAngka(r.Hadir, 'green')}</td>
          <td class="center">${badgeAngka(r.Izin, 'warn')}</td>
          <td class="center">${badgeAngka(r.Sakit, 'blue')}</td>
          <td class="center">${badgeAngka(r.Libur, 'purple')}</td>
          <td class="center">${badgeAngka(r.Alfa, 'danger')}</td>
          <td class="center"><b>${persen(r)}%</b></td>
        </tr>`;
      }).join('');

      document.getElementById('rk-santri').innerHTML = `
        <div class="clay-card">
          <div class="row" style="justify-content:space-between;margin-bottom:10px">
            <div class="section-title" style="margin:0">Totalan Santri</div>
            <span class="muted" style="font-size:13px">${rows.length} santri</span>
          </div>
          <div class="grid kpi mb">
            ${Shared.statCard(Shared.ICONS.moon, jumlah.Hadir, 'Total Hadir', '#22C55E')}
            ${Shared.statCard(Shared.ICONS.users, jumlah.Izin, 'Total Izin', '#FACC15')}
            ${Shared.statCard(Shared.ICONS.teacher, jumlah.Sakit, 'Total Sakit', '#3B82F6')}
            ${Shared.statCard(Shared.ICONS.sun, jumlah.Libur, 'Total Libur', '#A855F7')}
            ${Shared.statCard(Shared.ICONS.book, jumlah.Alfa, 'Total Alfa', '#EF4444')}
          </div>
          <div class="muted" style="font-size:12px;margin-bottom:8px">Kolom sesi berisi <b>Hadir/Izin/Sakit/Libur/Alfa</b>. Libur ditiadakan dari perhitungan Alfa.</div>
          <div class="table-wrap"><table class="clay-table">
            <thead><tr><th class="center">No</th><th>Santri</th><th>Tingkat & Kelas</th><th>Halaqah</th>${sesiHeads}<th class="center">Hadir</th><th class="center">Izin</th><th class="center">Sakit</th><th class="center">Libur</th><th class="center">Alfa</th><th class="center">%</th></tr></thead>
            <tbody>${body || '<tr><td colspan="11"><div class="empty">Tidak ada santri.</div></td></tr>'}</tbody>
          </table></div>
        </div>`;
    }

    function renderUstadz(f) {
      const list = db.ustadz
        .filter(u => u.status !== 'Nonaktif')
        .filter(u => !f.halaqahId || Store.halaqahHasUstadz(Store.findHalaqahById(f.halaqahId) || {}, u))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

      const rows = list.map(u => {
        const r = Store.rekapKehadiranUstadz(u.id, f.dari, f.sampai, f.sesiList);
        return { u, ...r.total, perSesi: r.perSesi };
      });
      const jumlah = rows.reduce((acc, r) => ({
        Hadir: acc.Hadir + r.Hadir, Izin: acc.Izin + r.Izin,
        Sakit: acc.Sakit + r.Sakit, Libur: acc.Libur + (r.Libur || 0), Alfa: acc.Alfa + r.Alfa
      }), { Hadir: 0, Izin: 0, Sakit: 0, Libur: 0, Alfa: 0 });

      const body = rows.map((r, i) => {
        const sesiCells = f.sesiList.map(sesi => {
          const p = r.perSesi[sesi];
          return `<td class="center" style="font-size:12px">${UI.esc(p.Hadir || 0)}/${UI.esc(p.Izin || 0)}/${UI.esc(p.Sakit || 0)}/${UI.esc(p.Libur || 0)}/${UI.esc(p.Alfa || 0)}</td>`;
        }).join('');
        const halaqahNames = db.halaqah.filter(h => Store.halaqahHasUstadz(h, r.u)).map(h => h.nama).join(', ') || r.u.halaqah || '-';
        return `<tr>
          <td class="center">${i + 1}</td>
          <td><b>${UI.esc(r.u.nama)}</b></td>
          <td>${UI.esc(halaqahNames)}</td>
          ${sesiCells}
          <td class="center">${badgeAngka(r.Hadir, 'green')}</td>
          <td class="center">${badgeAngka(r.Izin, 'warn')}</td>
          <td class="center">${badgeAngka(r.Sakit, 'blue')}</td>
          <td class="center">${badgeAngka(r.Libur, 'purple')}</td>
          <td class="center">${badgeAngka(r.Alfa, 'danger')}</td>
          <td class="center"><b>${persen(r)}%</b></td>
        </tr>`;
      }).join('');

      document.getElementById('rk-ustadz').innerHTML = `
        <div class="clay-card">
          <div class="row" style="justify-content:space-between;margin-bottom:10px">
            <div class="section-title" style="margin:0">Totalan Ustadz</div>
            <span class="muted" style="font-size:13px">${rows.length} ustadz</span>
          </div>
          <div class="grid kpi mb">
            ${Shared.statCard(Shared.ICONS.moon, jumlah.Hadir, 'Total Hadir', '#22C55E')}
            ${Shared.statCard(Shared.ICONS.users, jumlah.Izin, 'Total Izin', '#FACC15')}
            ${Shared.statCard(Shared.ICONS.teacher, jumlah.Sakit, 'Total Sakit', '#3B82F6')}
            ${Shared.statCard(Shared.ICONS.sun, jumlah.Libur, 'Total Libur', '#A855F7')}
            ${Shared.statCard(Shared.ICONS.book, jumlah.Alfa, 'Total Alfa', '#EF4444')}
          </div>
          <div class="muted" style="font-size:12px;margin-bottom:8px">Kolom sesi berisi <b>Hadir/Izin/Sakit/Libur/Alfa</b>. Alfa dihitung sesuai catatan yang dipilih guru/ustadz.</div>
          <div class="table-wrap"><table class="clay-table">
            <thead><tr><th class="center">No</th><th>Ustadz</th><th>Halaqah</th>${f.sesiList.map(sesi => `<th class="center">${UI.esc(sesi)}</th>`).join('')}<th class="center">Hadir</th><th class="center">Izin</th><th class="center">Sakit</th><th class="center">Libur</th><th class="center">Alfa</th><th class="center">%</th></tr></thead>
            <tbody>${body || '<tr><td colspan="11"><div class="empty">Tidak ada ustadz.</div></td></tr>'}</tbody>
          </table></div>
        </div>`;
    }

    function apply() {
      const f = filter();
      if (!f.dari || !f.sampai) {
        document.getElementById('rk-santri').innerHTML = '<div class="empty">Pilih rentang tanggal.</div>';
        document.getElementById('rk-ustadz').innerHTML = '<div class="empty">Pilih rentang tanggal.</div>';
        return;
      }
      renderSantri(f);
      renderUstadz(f);
    }

    document.querySelectorAll('#rk-tab-bar [data-rk-tab]').forEach(button => button.onclick = () => {
      document.querySelectorAll('#rk-tab-bar [data-rk-tab]').forEach(b => b.classList.toggle('active', b === button));
      document.querySelectorAll('[data-rk-panel]').forEach(panel => {
        panel.style.display = panel.dataset.rkPanel === button.dataset.rkTab ? '' : 'none';
      });
    });
    document.querySelectorAll('[data-rk-preset]').forEach(button => button.onclick = () => {
      const today = Store.todayStr();
      const preset = button.dataset.rkPreset;
      let dari = today, sampai = today;
      if (preset === 'week') dari = Store.tambahHari(today, -6);
      if (preset === 'thisweek') {
        dari = Shared.mondayOf(today);
        sampai = today;
      }
      if (preset === 'month') dari = today.slice(0, 8) + '01';
      if (preset === 'lastmonth') {
        const awal = new Date(today.slice(0, 8) + '01T12:00:00');
        awal.setMonth(awal.getMonth() - 1);
        const akhir = new Date(awal.getFullYear(), awal.getMonth() + 1, 0);
        dari = `${awal.getFullYear()}-${String(awal.getMonth() + 1).padStart(2, '0')}-01`;
        sampai = `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`;
      }
      document.getElementById('rk-dari').value = dari;
      document.getElementById('rk-sampai').value = sampai;
      apply();
    });
    ['rk-dari', 'rk-sampai', 'rk-sesi', 'rk-halaqah'].forEach(id => {
      document.getElementById(id).onchange = apply;
    });
    const btnRkExport = document.getElementById('rk-export');
    if (btnRkExport) btnRkExport.onclick = () => {
      const f = filter();
      if (!f.dari || !f.sampai) { UI.toast('Pilih rentang tanggal', 'error'); return; }
      const periode = UI.fmtDate(f.dari) + ' - ' + UI.fmtDate(f.sampai);
      const sesiHeads = f.sesiList.map(s => `<th class="center">${UI.esc(s)}</th>`).join('');
      const baris = (judul, list, ambil) => {
        const body = list.map((item, i) => {
          const r = ambil(item);
          const sesiCells = f.sesiList.map(sesi => {
            const p = r.perSesi[sesi];
            return `<td class="center">${UI.esc(p.Hadir || 0)}/${UI.esc(p.Izin || 0)}/${UI.esc(p.Sakit || 0)}/${UI.esc(p.Libur ? p.Libur + '/' : '')}${UI.esc(p.Alfa || 0)}</td>`;
          }).join('');
          return `<tr>
            <td class="center">${i + 1}</td>
            <td>${UI.esc(r.nama)}</td>
            ${sesiCells}
            <td class="center">${UI.esc(r.Hadir || 0)}</td>
            <td class="center">${UI.esc(r.Izin || 0)}</td>
            <td class="center">${UI.esc(r.Sakit || 0)}</td>
            <td class="center">${UI.esc(r.Libur || 0)}</td>
            <td class="center">${UI.esc(r.Alfa || 0)}</td>
            <td class="center">${persen(r)}%</td>
          </tr>`;
        }).join('');
        return `<div class="title">${UI.esc(judul)}</div>
          <div class="sub">Periode: ${UI.esc(periode)}</div>
          <table>
            <thead><tr><th class="center">No</th><th>Nama</th>${sesiHeads}<th class="center">Hadir</th><th class="center">Izin</th><th class="center">Sakit</th><th class="center">Libur</th><th class="center">Alfa</th><th class="center">%</th></tr></thead>
            <tbody>${body}</tbody>
          </table>`;
      };

      const target = f.halaqahId ? Store.findHalaqahById(f.halaqahId) : null;
      const daftarSantri = db.santri
        .filter(s => s.status !== 'Nonaktif')
        .filter(s => !target || Store.santriHasHalaqah(s, target))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
        .map(s => {
          const r = Store.rekapKehadiranSantri(s.id, f.dari, f.sampai, f.sesiList);
          return { nama: s.nama, ...r.total, perSesi: r.perSesi };
        });
      const ustadz = db.ustadz
        .filter(u => u.status !== 'Nonaktif')
        .filter(u => !f.halaqahId || Store.halaqahHasUstadz(Store.findHalaqahById(f.halaqahId) || {}, u))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
        .map(u => {
          const r = Store.rekapKehadiranUstadz(u.id, f.dari, f.sampai, f.sesiList);
          return { nama: u.nama, ...r.total, perSesi: r.perSesi };
        });

      const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><style>
  body{font-family:Calibri,Arial,sans-serif}
  table{border-collapse:collapse;font-size:11pt;margin-bottom:18px}
  th,td{border:1px solid #999;padding:5px 8px}
  th{background:#16a34a;color:#fff;text-align:center}
  .center{text-align:center}
  .title{font-size:13pt;font-weight:bold;text-align:center}
  .sub{font-size:10pt;color:#555;text-align:center;margin-bottom:4px}
</style></head>
<body>
  <div class="title">REKAP KEHADIRAN — ${UI.esc(db.settings.namaLembaga)}</div>
  ${baris('Santri', daftarSantri, x => x)}
  ${baris('Ustadz', ustadz, x => x)}
</body></html>`;
      // Rekap kehadiran memuat dua tabel (Santri & Ustadz), jadi dikirim ke
      // Excel sebagai satu file dengan dua sheet terpisah, bukan digabung.
      const parsed = Shared.htmlTableToSheet(html);
      if (parsed) {
        const sumber = new DOMParser().parseFromString(html, 'text/html');
        const sheets = [...sumber.querySelectorAll('table')].map(tabel => {
          const wrapper = document.createElement('div');
          wrapper.appendChild(tabel.cloneNode(true));
          const sheet = Shared.htmlTableToSheet(wrapper.innerHTML);
          return sheet && sheet.sheet;
        }).filter(Boolean);
        if (sheets.length) {
          Shared.downloadXlsx('Rekap_Kehadiran_' + f.dari + '_sd_' + f.sampai, sheets);
        } else {
          Shared.downloadExcel('Rekap_Kehadiran_' + f.dari + '_sd_' + f.sampai, html);
        }
      } else {
        Shared.downloadExcel('Rekap_Kehadiran_' + f.dari + '_sd_' + f.sampai, html);
      }
      UI.toast('Berhasil export Excel', 'success');
    };
    apply();
  }

/* ---------------- Absensi Ustadz ---------------- */
  const STATUS_ABSENSI = ['Hadir', 'Izin', 'Sakit', 'Libur'];

  function absensiBadgeClass(status) {
    return status === 'Hadir' ? 'green' : status === 'Izin' ? 'warn' : status === 'Sakit' ? 'blue' : status === 'Libur' ? 'purple' : 'danger';
  }

  // Batasi rekap agar tabel tidak pernah memuat ribuan baris dari satu klik.
  const AU_MAX_HARI = 366;

  function auAddDays(iso, days) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + days);
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  // Daftar tanggal inklusif dari `dari` sampai `sampai`. String tanggal selalu
  // berformat YYYY-MM-DD sehingga perbandingan leksikografis sama dengan urutan.
  function auDateRange(dari, sampai) {
    if (!dari || !sampai || sampai < dari) return [];
    const list = [];
    let cursor = dari;
    while (cursor <= sampai && list.length <= AU_MAX_HARI) { list.push(cursor); cursor = auAddDays(cursor, 1); }
    return list;
  }

  function auRangeLabel(dari, sampai) {
    if (!dari && !sampai) return '-';
    if (dari === sampai) return UI.fmtDate(dari);
    return UI.fmtDate(dari) + ' - ' + UI.fmtDate(sampai);
  }

  /* Rekap absensi ustadz untuk admin/koordinator. Satu ustadz hanya punya satu
     catatan per sesi, jadi tabel ini bisa dibaca apa adanya. */
  function absensiUstadz() {
    Shared.shell('admin', nav('admin_absensi_ustadz'), '');
    Shared.setHeader('Absensi Ustadz', 'Kehadiran ustadz pengampu per sesi');
    const db = Store.get();
    const SESI_ABSENSI = Store.sesiList();
    const ustadzAktif = db.ustadz.filter(u => u.status !== 'Nonaktif');

    document.getElementById('view-content').innerHTML = `
      <div class="clay-card mb">
        <div class="row">
          <div style="flex:1;min-width:150px">${UI.field('Dari Tanggal', `<input type="date" class="clay-input" id="au-dari" value="${Store.todayStr()}">`)}</div>
          <div style="flex:1;min-width:150px">${UI.field('Sampai Tanggal', `<input type="date" class="clay-input" id="au-sampai" value="${Store.todayStr()}">`)}</div>
          <div style="flex:1;min-width:130px">${UI.field('Sesi', `<select class="clay-select" id="au-sesi"><option value="">Semua Sesi</option>${SESI_ABSENSI.map(x => `<option>${UI.esc(x)}</option>`).join('')}</select>`)}</div>
          <div style="flex:1;min-width:140px">${UI.field('Status', `<select class="clay-select" id="au-status"><option value="">Semua</option>${STATUS_ABSENSI.map(x => `<option>${UI.esc(x)}</option>`).join('')}<option value="__none">Belum Absen</option></select>`)}</div>
          <div style="flex:1;min-width:160px">${UI.field('Halaqah', `<select class="clay-select" id="au-halaqah"><option value="">Semua Halaqah</option>${UI.optionsFromList(db.halaqah.map(h => ({ v: h.id, l: halaqahOptionLabel(h, false) })), 'v', 'l')}</select>`)}</div>
          <div style="flex:1;min-width:160px">${UI.field('Cari Ustadz', `<input class="clay-input" id="au-cari" type="search" placeholder="Nama ustadz" autocomplete="off">`)}</div>
        </div>
        <div class="row mt">
          ${Store.hasFeature('exportExcel') ? '<button class="clay-btn secondary" id="au-export">Export Excel</button>' : ''}
          <button class="clay-btn ghost" data-au-preset="today">Hari Ini</button>
          <button class="clay-btn ghost" data-au-preset="7">7 Hari</button>
          <button class="clay-btn ghost" data-au-preset="thisweek">Minggu Ini</button>
          <button class="clay-btn ghost" data-au-preset="30">30 Hari</button>
          <button class="clay-btn ghost" data-au-preset="month">Bulan Ini</button>
        </div>
      </div>
      <div id="au-content"></div>`;

    // Satu hari tetap memakai baris per ustadz per sesi (termasuk yang belum
    // absen). Lebih dari satu hari memakai satu baris per catatan yang benar-benar
    // ada, karena menyorot setiap slot kosong untuk puluhan hari hanya menambah
    // baris kosong tanpa informasi baru.
    function isDaily(f) { return f.dari === f.sampai; }

    function filter() {
      const dari = document.getElementById('au-dari').value;
      let sampai = document.getElementById('au-sampai').value || dari;
      // Panjang periode dibatasi supaya rekap tetap ringan dimuat dan terbaca.
      const batas = dari ? auAddDays(dari, AU_MAX_HARI - 1) : '';
      if (batas && sampai > batas) sampai = batas;
      return {
        dari,
        sampai,
        sesi: document.getElementById('au-sesi').value,
        status: document.getElementById('au-status').value,
        halaqahId: document.getElementById('au-halaqah').value,
        term: document.getElementById('au-cari').value.trim().toLowerCase()
      };
    }

    // Bila tanggal terbalik (sampai lebih dulu dari dari), urutannya dibalik.
    function normalize(f) {
      if (f.dari && f.sampai && f.sampai < f.dari) return Object.assign({}, f, { dari: f.sampai, sampai: f.dari });
      return f;
    }

    function ustadzOf(f) {
      const target = f.halaqahId ? Store.findHalaqahById(f.halaqahId) : null;
      return ustadzAktif.filter(u => {
        if (target && !Store.halaqahHasUstadz(target, u)) return false;
        if (f.term && !(u.nama || '').toLowerCase().includes(f.term)) return false;
        return true;
      });
    }

    function rowsOf(f) {
      f = normalize(f);
      // Tanpa tanggal, rekap tidak menampilkan apa pun. Menampilkan seluruh
      // ustadz sebagai "Belum Absen" hanya menyesatkan.
      if (!f.dari || !f.sampai) return [];
      const sesiList = f.sesi ? [f.sesi] : SESI_ABSENSI;
      const ustadz = ustadzOf(f);
      const rows = [];
      if (isDaily(f)) {
        ustadz.forEach(u => {
          sesiList.forEach(sesi => {
            const rec = db.absensiUstadz.find(a => a.ustadzId === u.id && a.tanggal === f.dari && a.sesi === sesi);
            if (f.status === '__none') { if (rec) return; }
            else if (f.status) { if (!rec || rec.status !== f.status) return; }
            rows.push({ tanggal: f.dari, ustadz: u, sesi, rec });
          });
        });
        return rows;
      }
      const days = new Set(auDateRange(f.dari, f.sampai));
      db.absensiUstadz.forEach(rec => {
        if (!days.has(rec.tanggal)) return;
        if (f.sesi && rec.sesi !== f.sesi) return;
        if (f.status === '__none') return;
        if (f.status && rec.status !== f.status) return;
        const u = ustadz.find(x => x.id === rec.ustadzId);
        if (!u) return;
        rows.push({ tanggal: rec.tanggal, ustadz: u, sesi: rec.sesi, rec });
      });
      rows.sort((a, b) => (a.tanggal === b.tanggal
        ? SESI_ABSENSI.indexOf(a.sesi) - SESI_ABSENSI.indexOf(b.sesi)
        : (a.tanggal < b.tanggal ? 1 : -1)));
      return rows;
    }

    function render() {
      const f = normalize(filter());
      // "Belum Absen" hanya terisi untuk mode harian. Bila dipakai bersama
      // rentang hari, kembalikan ke "semua" agar tabel tidak kosong tanpa alasan.
      if (f.status === '__none' && !isDaily(f)) {
        document.getElementById('au-status').value = '';
        f.status = '';
      }
      const rows = rowsOf(f);
      // Angka rekap harus dihitung tanpa filter status supaya "Belum Absen"
      // tetap aware jumlah catatan yang benar-benar ada pada periode itu.
      const allRows = f.status ? rowsOf(Object.assign({}, f, { status: '' })) : rows;
      const sesiList = f.sesi ? [f.sesi] : SESI_ABSENSI;
      const total = ustadzAktif.length;
      const days = auDateRange(f.dari, f.sampai);
      const belum = days.length ? total * days.length : 0;

      // Hitung ringkasan terpadu (4 KPI cards bersih, bukan 20 card terpisah)
      let kpiHadirVal, kpiHadirLbl, kpiIzinVal, kpiSakitVal, kpiKosongVal, kpiKosongLbl;
      if (f.sesi) {
        const listSesi = allRows.filter(r => r.sesi === f.sesi);
        const hadirSesi = listSesi.filter(r => r.rec && r.rec.status === 'Hadir').length;
        const izinSesi = listSesi.filter(r => r.rec && r.rec.status === 'Izin').length;
        const sakitSesi = listSesi.filter(r => r.rec && (r.rec.status === 'Sakit' || r.rec.status === 'Libur')).length;
        const kosongSesi = isDaily(f)
          ? listSesi.filter(r => !r.rec).length
          : Math.max(0, belum - listSesi.filter(r => r.rec).length);
        const suffix = isDaily(f) ? '/' + total : '';
        kpiHadirVal = hadirSesi + suffix;
        kpiHadirLbl = f.sesi + ' - Hadir';
        kpiIzinVal = izinSesi + suffix;
        kpiSakitVal = sakitSesi + suffix;
        kpiKosongVal = kosongSesi + suffix;
        kpiKosongLbl = f.sesi + ' - Belum Absen';
      } else if (isDaily(f)) {
        const hadirUstadzIds = new Set(allRows.filter(r => r.rec && r.rec.status === 'Hadir').map(r => r.ustadz.id));
        const totalIzin = allRows.filter(r => r.rec && r.rec.status === 'Izin').length;
        const totalSakitLibur = allRows.filter(r => r.rec && (r.rec.status === 'Sakit' || r.rec.status === 'Libur')).length;
        const kosongSlots = allRows.filter(r => !r.rec).length;
        kpiHadirVal = hadirUstadzIds.size + '/' + total;
        kpiHadirLbl = 'Guru Hadir Hari Ini';
        kpiIzinVal = totalIzin;
        kpiSakitVal = totalSakitLibur;
        kpiKosongVal = kosongSlots;
        kpiKosongLbl = 'Sesi Belum Diisi';
      } else {
        const totalHadir = allRows.filter(r => r.rec && r.rec.status === 'Hadir').length;
        const totalIzin = allRows.filter(r => r.rec && r.rec.status === 'Izin').length;
        const totalSakitLibur = allRows.filter(r => r.rec && (r.rec.status === 'Sakit' || r.rec.status === 'Libur')).length;
        const tercatat = allRows.filter(r => r.rec).length;
        const kosongSlots = Math.max(0, (belum * SESI_ABSENSI.length) - tercatat);
        kpiHadirVal = totalHadir;
        kpiHadirLbl = 'Total Hadir';
        kpiIzinVal = totalIzin;
        kpiSakitVal = totalSakitLibur;
        kpiKosongVal = kosongSlots;
        kpiKosongLbl = 'Belum Absen';
      }

      const kpi = `
        <div class="grid kpi mb">
          ${Shared.statCard(Shared.ICONS.moon, kpiHadirVal, kpiHadirLbl, '#22C55E')}
          ${Shared.statCard(Shared.ICONS.users, kpiIzinVal, 'Izin', '#FACC15')}
          ${Shared.statCard(Shared.ICONS.teacher, kpiSakitVal, 'Sakit / Libur', '#3B82F6')}
          ${Shared.statCard(Shared.ICONS.book, kpiKosongVal, kpiKosongLbl, '#EF4444')}
        </div>
      `;

      // Jika melihat semua sesi di hari tertentu, sediakan ringkasan cepat per sesi (chips horizontal)
      const sesiPills = (!f.sesi && isDaily(f)) ? `
        <div class="clay-card pad-sm mb" style="background:#fff">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
            <span style="font-size:12.5px;font-weight:600;color:var(--text-soft)">Kehadiran Guru per Sesi:</span>
            <div class="row center" style="gap:6px;flex-wrap:wrap">
              ${SESI_ABSENSI.map(sesi => {
                const sList = allRows.filter(r => r.sesi === sesi);
                const sHadir = sList.filter(r => r.rec && r.rec.status === 'Hadir').length;
                const isFull = sHadir === total && total > 0;
                return `<span class="badge ${isFull ? 'green' : (sHadir > 0 ? 'blue' : 'gray')}" style="font-size:11.5px;padding:4px 8px">
                  ${sesi}: <b>${sHadir}/${total} Hadir</b>
                </span>`;
              }).join('')}
            </div>
          </div>
        </div>
      ` : '';

      const showTanggal = !isDaily(f);
      const body = rows.map(r => {
        const halaqah = Store.findHalaqahForUstadz(r.ustadz);
        return `<tr>
          ${showTanggal ? `<td>${UI.esc(UI.fmtDate(r.tanggal))}</td>` : ''}
          <td><b>${UI.esc(r.ustadz.nama)}</b><div class="muted" style="font-size:11px">${UI.esc(halaqah ? halaqah.nama : (r.ustadz.halaqah || '-'))}</div></td>
          <td>${UI.esc(r.sesi)}</td>
          <td>${r.rec ? `<span class="badge ${absensiBadgeClass(r.rec.status)}">${UI.esc(r.rec.status)}</span>` : '<span class="badge gray">Belum Absen</span>'}</td>
          <td>${r.rec && r.rec.waktu ? UI.fmtDateTime(r.rec.waktu) : '<span class="muted">-</span>'}</td>
          <td style="font-size:12px">${UI.esc(r.rec && r.rec.catatan ? r.rec.catatan : '-')}</td>
          <td>${r.rec ? `<button class="clay-btn ghost sm" data-hapus-au="${UI.esc(r.rec.id)}">Hapus</button>` : ''}</td>
        </tr>`;
      }).join('');

      const heads = (showTanggal ? '<th>Tanggal</th>' : '') + '<th>Ustadz</th><th>Sesi</th><th>Status</th><th>Jam</th><th>Catatan</th><th></th>';
      document.getElementById('au-content').innerHTML = `
        ${kpi}
        ${sesiPills}
        <div class="clay-card mt">
          <div class="row" style="justify-content:space-between">
            <div class="section-title" style="margin:0">${UI.esc(auRangeLabel(f.dari, f.sampai))}${f.sesi ? ' - ' + UI.esc(f.sesi) : ''}${days.length > 1 ? ' (' + days.length + ' hari)' : ''}</div>
            <span class="muted" style="font-size:13px">${rows.length} baris${auDateRange(document.getElementById('au-dari').value, document.getElementById('au-sampai').value).length > AU_MAX_HARI ? ' — periode dipotong maksimal ' + AU_MAX_HARI + ' hari' : ''}</span>
          </div>
          <div class="table-wrap mt"><table class="clay-table table-wide">
            <thead><tr>${heads}</tr></thead>
            <tbody>${body || `<tr><td colspan="${showTanggal ? 7 : 6}"><div class="empty">Belum ada absensi ustadz.</div></td></tr>`}</tbody>
          </table></div>
        </div>`;

      document.querySelectorAll('[data-hapus-au]').forEach(btn => {
        btn.onclick = () => {
          const id = btn.dataset.hapusAu;
          UI.confirmDialog('Hapus Absensi Ustadz', 'Ustadz akan diminta absen ulang di sesi ini. Yakin dihapus?', async () => {
            const d = Store.get();
            d.absensiUstadz = d.absensiUstadz.filter(a => a.id !== id);
            if (await Store.save()) { UI.toast('Absensi ustadz dihapus', 'success'); render(); }
          });
        };
      });
    }

    function setRange(dari, sampai) {
      document.getElementById('au-dari').value = dari;
      document.getElementById('au-sampai').value = sampai || dari;
      render();
    }

    ['au-dari', 'au-sampai', 'au-sesi', 'au-status', 'au-halaqah'].forEach(id => {
      document.getElementById(id).onchange = render;
    });
    Shared.bindSearchInput(document.getElementById('au-cari'), render);
    document.querySelectorAll('[data-au-preset]').forEach(button => {
      button.onclick = () => {
        const today = Store.todayStr();
        const preset = button.dataset.auPreset;
        if (preset === 'today') return setRange(today, today);
        if (preset === 'thisweek') return setRange(Shared.mondayOf(today), today);
        if (preset === 'month') return setRange(today.slice(0, 8) + '01', today);
        const days = parseInt(preset, 10) || 7;
        setRange(auAddDays(today, -(days - 1)), today);
      };
    });
    const btnAuExport = document.getElementById('au-export');
    if (btnAuExport) btnAuExport.onclick = () => {
      const f = normalize(filter());
      const rows = rowsOf(f);
      if (!rows.length) { UI.toast('Tidak ada data untuk diekspor', 'error'); return; }
      const bodyHtml = rows.map(r => `<tr>
        <td class="center">${UI.esc(r.tanggal)}</td>
        <td>${UI.esc(r.ustadz.nama)}</td>
        <td>${UI.esc((Store.findHalaqahForUstadz(r.ustadz) || {}).nama || r.ustadz.halaqah || '-')}</td>
        <td>${UI.esc(r.sesi)}</td>
        <td>${UI.esc(r.rec ? r.rec.status : 'Belum Absen')}</td>
        <td>${r.rec && r.rec.waktu ? UI.esc(UI.fmtDateTime(r.rec.waktu)) : '-'}</td>
        <td>${UI.esc(r.rec && r.rec.catatan ? r.rec.catatan : '-')}</td>
      </tr>`).join('');
      const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><style>
  body{font-family:Calibri,Arial,sans-serif}
  table{border-collapse:collapse;font-size:11pt}
  th,td{border:1px solid #999;padding:5px 8px}
  th{background:#16a34a;color:#fff;text-align:center}
  .center{text-align:center}
  .title{font-size:16pt;font-weight:bold;text-align:center}
  .sub{font-size:11pt;color:#555;text-align:center;margin-bottom:2px}
</style></head>
<body>
  <div class="title">ABSENSI USTADZ</div>
  <div class="sub">${UI.esc(db.settings.namaLembaga)}</div>
  <div class="sub">Periode: ${UI.esc(auRangeLabel(f.dari, f.sampai))}${f.sesi ? ' - ' + UI.esc(f.sesi) : ''}</div>
  <table>
    <thead><tr><th class="center">Tanggal</th><th>Nama Ustadz</th><th>Halaqah</th><th>Sesi</th><th>Status</th><th>Jam</th><th>Catatan</th></tr></thead>
    <tbody>${bodyHtml}</tbody>
  </table>
</body></html>`;
      const suffix = isDaily(f) ? f.dari : f.dari + '_sd_' + f.sampai;
      Shared.downloadExcel('Absensi_Ustadz_' + suffix + (f.sesi ? '_' + f.sesi : ''), html);
      UI.toast('Berhasil export Excel', 'success');
    };
    render();
  }

  /* ---------------- Rekap Setoran Mingguan ---------------- */
  function rekapSetoran() {
    Shared.shell('admin', nav('admin_rekap_setoran'), '');
    Shared.setHeader('Rekap Setoran', 'Setoran dan kehadiran per santri dalam satu periode');
    const db = Store.get();
    const range = Shared.rekapSetoranRange();
    const halaqahList = (db.halaqah || []).slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    let selectedHalaqah = halaqahList[0] ? halaqahList[0].nama : '';
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card mb">
        <div class="row">
          <div style="flex:1;min-width:140px">${UI.field('Dari Tanggal', `<input type="date" class="clay-input" id="f-dari" value="${range.dari}">`)}</div>
          <div style="flex:1;min-width:140px">${UI.field('Sampai Tanggal', `<input type="date" class="clay-input" id="f-sampai" value="${range.sampai}">`)}</div>
          <div style="flex:1;min-width:150px">${UI.field('Ustadz', `<select class="clay-select" id="f-ustadz"><option value="">Semua Ustadz</option>${UI.optionsFromList(db.ustadz.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map(u => ({ v: u.id, l: u.nama })), 'v', 'l')}</select>`)}</div>
        </div>
        <div class="row mt">
          <button class="clay-btn ghost" data-rs-preset="today">Hari Ini</button>
          <button class="clay-btn ghost" data-rs-preset="week">7 Hari</button>
          <button class="clay-btn ghost" data-rs-preset="thisweek">Minggu Ini</button>
          <button class="clay-btn ghost" data-rs-preset="month">Bulan Ini</button>
          <button class="clay-btn ghost" data-rs-preset="lastmonth">Bulan Lalu</button>
        </div>
      </div>
      ${halaqahList.length > 1 ? `<div class="pill-tabs" id="rs-halaqah-tabs" style="margin-bottom:12px">
        ${halaqahList.map(h => `<button class="pill ${selectedHalaqah === h.nama ? 'active' : ''}" type="button" data-rs-hal="${UI.esc(h.nama)}">${UI.esc(h.nama)}</button>`).join('')}
        <button class="pill ${selectedHalaqah === '' ? 'active' : ''}" type="button" data-rs-hal="">Semua Halaqah</button>
      </div>` : ''}
      <div id="rekap-setoran-content"></div>`;
    const apply = () => {
      const ustadzId = document.getElementById('f-ustadz').value;
      const filters = {
        dari: document.getElementById('f-dari').value,
        sampai: document.getElementById('f-sampai').value,
        ustadzId,
        halaqah: ustadzId ? '' : selectedHalaqah,
        allowMakeup: true,
        allowJpgDownload: true
      };
      Shared.setRekapSetoranRange(filters.dari, filters.sampai);
      document.getElementById('rekap-setoran-content').innerHTML = Shared.renderRekapSetoranMingguan(filters);
      Shared.bindRekapSetoranJpgDownload(filters);
      Shared.bindRekapSetoranBayar(({ santriId, tanggal, programs }) => {
        if (typeof Ustadz !== 'undefined' && Ustadz.bayarSetoran) {
          Ustadz.bayarSetoran(santriId, tanggal, programs, () => apply());
        }
      });
    };
    document.querySelectorAll('[data-rs-hal]').forEach(btn => {
      btn.onclick = () => {
        selectedHalaqah = btn.dataset.rsHal;
        document.querySelectorAll('[data-rs-hal]').forEach(b => b.classList.toggle('active', b.dataset.rsHal === selectedHalaqah));
        apply();
      };
    });
    document.querySelectorAll('[data-rs-preset]').forEach(button => button.onclick = () => {
      const today = Store.todayStr();
      const preset = button.dataset.rsPreset;
      let dari = today, sampai = today;
      if (preset === 'week') dari = Store.tambahHari(today, -6);
      if (preset === 'thisweek') {
        dari = Shared.mondayOf(today);
        sampai = today;
      }
      if (preset === 'month') dari = today.slice(0, 8) + '01';
      if (preset === 'lastmonth') {
        const awal = new Date(today.slice(0, 8) + '01T12:00:00');
        awal.setMonth(awal.getMonth() - 1);
        const akhir = new Date(awal.getFullYear(), awal.getMonth() + 1, 0);
        dari = `${awal.getFullYear()}-${String(awal.getMonth() + 1).padStart(2, '0')}-01`;
        sampai = `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`;
      }
      document.getElementById('f-dari').value = dari;
      document.getElementById('f-sampai').value = sampai;
      apply();
    });
    ['f-dari', 'f-sampai', 'f-ustadz'].forEach(id => document.getElementById(id).onchange = apply);
    apply();
  }

  /* ---------------- Notifikasi ---------------- */
  function notif() {
    Shared.shell('admin', nav('admin_notif'), '');
    Shared.setHeader('Notifikasi', 'Pemberitahuan sistem');
    const session = Store.getSession();
    document.getElementById('view-content').innerHTML = Shared.renderNotifikasi(session.userId);
    const clearBtn = document.getElementById('clear-notif');
    if (clearBtn) clearBtn.onclick = () => {
      UI.confirmDialog('Hapus Semua Notifikasi', 'Semua riwayat notifikasi di akun ini akan dihapus.', () => {
        Store.clearNotifs(session.userId);
        document.getElementById('view-content').innerHTML = Shared.renderNotifikasi(session.userId);
        UI.toast('Notifikasi dihapus', 'success');
      });
    };
  }

  // Markup halaman Ta'lim dipakai oleh menu Ta'lim, bukan tab Settings.
  function talimPanelHtml() {
    return `
      <div class="clay-card mb">
        <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
          <div>
            <div class="section-title" style="margin:0">Mata Pelajaran & Kitab Ta’lim</div>
            <div class="muted" style="font-size:12px;margin-top:2px">Kelola mata pelajaran dan upload file PDF kitab pegangan santri & ustadz.</div>
          </div>
          <button class="clay-btn primary" id="btn-talim-modal-add" type="button">+ Tambah Mapel & Kitab</button>
        </div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Mapel</th><th>Kitab Pegangan</th><th>Pengajar</th><th>Aksi</th></tr></thead>
          <tbody id="talim-mapel-list"></tbody>
        </table></div>
      </div>
      <div class="clay-card mb">
        <div class="section-title">Penugasan Mengajar Ustadz</div>
        <div class="muted" style="font-size:12px;margin-bottom:10px">Pilih ustadz dan mapel, lalu centang semua kelas yang diajar untuk mapel tersebut. Satu ustadz boleh mengajar beberapa mapel, dan satu mapel boleh diajar untuk beberapa kelas sekaligus.</div>
        <div class="row">
          <div style="flex:1">${UI.field('Ustadz', `<select class="clay-select" id="talim-ustadz"></select>`)}</div>
          <div style="flex:1">${UI.field('Mapel', `<select class="clay-select" id="talim-mapel"></select>`)}</div>
        </div>
        <div class="field-label">Kelas yang Diajar</div>
        <div class="clay-card pad-sm" id="talim-kelas-checks" style="margin-top:6px"></div>
        <div class="row mt"><button class="clay-btn primary" id="btn-talim-save-assignment" type="button">Simpan Penugasan</button></div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Ustadz</th><th>Mapel</th><th>Kelas</th><th>Aksi</th></tr></thead>
          <tbody id="talim-assignment-list"></tbody>
        </table></div>
      </div>
      <div class="clay-card mb">
        <div class="section-title">Kajian</div>
        <div class="muted" style="font-size:12px;margin-bottom:10px">Pilih ustadz pengampu dan isi materi default. Pilihan ini dipakai sebagai awal saat ustadz mengisi jurnal Kajian.</div>
        <div class="field-label">Ustadz Pengampu</div>
        <div class="clay-card pad-sm" id="talim-malam-ustadz" style="margin-top:6px"></div>
        <div class="row mt">
          <div style="flex:1">${UI.field('Judul Kitab Default', `<input class="clay-input" id="talim-malam-kitab" placeholder="Contoh: Riyadhus Shalihin">`)}</div>
          <div style="flex:1">${UI.field('Bab Default', `<input class="clay-input" id="talim-malam-bab" placeholder="Contoh: Bab Keikhlasan">`)}</div>
        </div>
        <div class="row mt"><button class="clay-btn primary" id="btn-talim-malam-save" type="button">Simpan Kajian</button></div>
      </div>
      <div class="clay-card">
        <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
          <div>
            <div class="section-title" style="margin:0">Riwayat Jurnal Kajian / Ta’lim</div>
            <div class="muted" style="font-size:12px;margin-top:2px">Seluruh catatan jurnal kajian yang sudah diinput oleh para ustadz.</div>
          </div>
          <div class="row center" style="gap:8px;flex-wrap:wrap">
            ${Store.hasFeature('raport') ? '<button class="clay-btn secondary" id="btn-admin-talim-nilai" type="button">Input Nilai Kajian</button>' : ''}
            <span class="badge blue" id="talim-jurnal-count">0 jurnal</span>
          </div>
        </div>
        <div class="row mb" style="gap:10px">
          <div style="flex:1;min-width:160px">${UI.field('Filter Ustadz', `<select class="clay-select" id="talim-jurnal-ustadz"></select>`)}</div>
          <div style="flex:1;min-width:160px">${UI.field('Filter Mapel', `<select class="clay-select" id="talim-jurnal-mapel"></select>`)}</div>
          <div style="flex:1;min-width:180px">${UI.field('Cari Kitab / Bab / Materi', `<input class="clay-input" id="talim-jurnal-cari" type="search" placeholder="Cari pembahasan..." autocomplete="off">`)}</div>
        </div>
        <div class="table-wrap"><table class="clay-table table-wide">
          <thead><tr><th>Tanggal</th><th>Ustadz</th><th>Mapel</th><th>Tingkat &amp; Kelas</th><th>Judul Kitab</th><th>Bab</th><th>Pembahasan</th><th>Halaman</th><th>Aksi</th></tr></thead>
          <tbody id="talim-jurnal-list"></tbody>
        </table></div>
      </div>`;
  }
  /* ---------------- Kajian ---------------- */
  // Konfigurasi Kajian (mapel, penugasan mengajar, materi default) berdiri
  // sebagai menu sendiri di sidebar, bukan tab di dalam Settings.
  function talim() {
    Shared.shell('admin', nav('admin_talim'), '');
    Shared.setHeader('Kajian', 'Mapel, penugasan mengajar, dan materi kajian default');
    document.getElementById('view-content').innerHTML = talimPanelHtml();

  const talimClassesByTingkat = () => Store.tingkatOptions().map(tingkat => ({
    tingkat,
    items: Store.kelasOptions(tingkat).map(kelas => ({ key: Store.talimClassKey(tingkat, kelas), kelas }))
  })).filter(group => group.items.length);

  function openMapelKitabModal(mapelItem = null) {
    const isEdit = !!mapelItem;
    let removeExistingKitab = false;

    const body = `
      ${UI.field('Nama Mapel', `<input class="clay-input" id="m-mapel-nama" placeholder="Contoh: Fiqih" value="${UI.esc(mapelItem?.nama || '')}">`)}
      ${UI.field('Nama Mapel (Bahasa Arab)', `<input class="clay-input" id="m-mapel-nama-arab" dir="rtl" placeholder="Contoh: الفقه" value="${UI.esc(mapelItem?.namaArab || '')}">`)}
      ${UI.field('Nama Kitab Pegangan', `<input class="clay-input" id="m-kitab-nama" placeholder="Contoh: Safinatun Najah" value="${UI.esc(mapelItem?.kitabNama || '')}">`)}
      <div style="margin-top:12px">
        <label class="field-label">File PDF Kitab</label>
        ${mapelItem?.kitabUrl ? `
          <div class="clay-card pad-sm" id="m-existing-kitab-box" style="margin-bottom:8px;background:var(--bg)">
            <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
              <div>
                <b>${UI.esc(mapelItem.kitabNama || 'Kitab PDF')}</b>
                <div class="muted" style="font-size:11px">${mapelItem.kitabSize ? (mapelItem.kitabSize / (1024 * 1024)).toFixed(1) + ' MB' : 'File tersimpan'}</div>
              </div>
              <div class="row" style="gap:6px">
                <button class="clay-btn sm ghost" type="button" id="btn-preview-existing-kitab">Baca</button>
                <button class="clay-btn sm danger" type="button" id="btn-delete-existing-kitab">✕ Hapus File</button>
              </div>
            </div>
          </div>` : ''}
        <input class="clay-input" type="file" id="m-kitab-file" accept=".pdf">
        <div class="muted" style="font-size:11px;margin-top:4px">Upload file PDF (maksimal 50 MB) untuk diakses langsung oleh ustadz saat mengajar. ${isEdit && mapelItem?.kitabUrl ? 'Biarkan kosong bila tidak ingin mengganti file.' : ''}</div>
      </div>`;

    const m = UI.openModal({
      title: isEdit ? 'Edit Mapel & Kitab Ta’lim' : 'Tambah Mapel & Kitab Ta’lim',
      bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (modal, close) => close() },
        { label: isEdit ? 'Simpan Perubahan' : 'Tambah Mapel', cls: 'primary', onClick: async (modal, close) => {
          const namaInput = modal.querySelector('#m-mapel-nama').value.trim();
          const namaArabInput = modal.querySelector('#m-mapel-nama-arab').value.trim();
          const kitabNamaInput = modal.querySelector('#m-kitab-nama').value.trim();
          const fileInput = modal.querySelector('#m-kitab-file');
          const file = fileInput?.files?.[0];

          if (!namaInput) { UI.toast('Nama mapel wajib diisi', 'error'); return; }

          const data = Store.get();
          data.settings.talimMapel = Array.isArray(data.settings.talimMapel) ? data.settings.talimMapel : [];

          const dup = data.settings.talimMapel.some(item => item.id !== mapelItem?.id && item.nama.toLowerCase() === namaInput.toLowerCase());
          if (dup) { UI.toast('Nama mapel sudah digunakan', 'error'); return; }

          let kitabUrl = removeExistingKitab ? '' : (mapelItem?.kitabUrl || '');
          let kitabSize = removeExistingKitab ? 0 : (mapelItem?.kitabSize || 0);

          if (file) {
            UI.toast('Mengunggah file kitab...', 'info');
            try {
              const uploadRes = await Store.uploadKitab(file);
              kitabUrl = uploadRes.url;
              kitabSize = uploadRes.fileSize || file.size;
            } catch (err) {
              UI.toast('Gagal mengunggah file: ' + err.message, 'error');
              return;
            }
          }

          const targetKitabNama = removeExistingKitab && !file && !kitabNamaInput
            ? ''
            : (kitabNamaInput || (file ? file.name.replace(/\.[^/.]+$/, '') : (removeExistingKitab ? '' : (mapelItem?.kitabNama || ''))));

          if (isEdit) {
            const idx = data.settings.talimMapel.findIndex(item => item.id === mapelItem.id);
            if (idx !== -1) {
              data.settings.talimMapel[idx].nama = namaInput;
              data.settings.talimMapel[idx].namaArab = namaArabInput;
              data.settings.talimMapel[idx].kitabNama = targetKitabNama;
              data.settings.talimMapel[idx].kitabUrl = kitabUrl;
              data.settings.talimMapel[idx].kitabSize = kitabSize;
            }
            // Update nama mapel di riwayat jurnal jika nama berubah
            if (Array.isArray(data.jurnalTalim)) {
              data.jurnalTalim.forEach(j => {
                if (j.mapelId === mapelItem.id) { j.mapel = namaInput; j.mapelArab = namaArabInput; }
              });
            }
          } else {
            data.settings.talimMapel.push({
              id: Store.uid('mapel'),
              nama: namaInput,
              namaArab: namaArabInput,
              kitabNama: targetKitabNama,
              kitabUrl,
              kitabSize
            });
          }

          if (await Store.save()) {
            UI.toast(isEdit ? 'Mapel & Kitab diperbarui' : 'Mapel & Kitab ditambahkan', 'success');
            close();
            renderTalimSettings({ mapelId: mapelItem?.id });
            renderTalimJurnal();
          }
        }}
      ]
    });

    if (mapelItem?.kitabUrl) {
      const prevBtn = m.modal.querySelector('#btn-preview-existing-kitab');
      if (prevBtn) {
        prevBtn.onclick = () => {
          UI.openKitabViewer({
            title: mapelItem.kitabNama || mapelItem.nama,
            sub: 'Mapel: ' + mapelItem.nama,
            url: mapelItem.kitabUrl
          });
        };
      }
      const delKitabBtn = m.modal.querySelector('#btn-delete-existing-kitab');
      if (delKitabBtn) {
        delKitabBtn.onclick = () => {
          removeExistingKitab = true;
          const box = m.modal.querySelector('#m-existing-kitab-box');
          if (box) box.style.display = 'none';
          UI.toast('File kitab akan dihapus saat Simpan Perubahan diklik', 'info');
        };
      }
    }
  }

  const renderTalimSettings = (preferred = {}) => {
    const currentDb = Store.get();
    const mapel = Store.talimMapel();
    const ustadz = currentDb.ustadz.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const ustadzSelect = document.getElementById('talim-ustadz');
    const mapelSelect = document.getElementById('talim-mapel');
    const selectedUstadzId = preferred.ustadzId ?? ustadzSelect?.value ?? ustadz[0]?.id ?? '';
    const selectedMapelId = preferred.mapelId ?? mapelSelect?.value ?? mapel[0]?.id ?? '';
    ustadzSelect.innerHTML = `<option value="">Pilih ustadz</option>${UI.optionsFromList(ustadz.map(u => ({ v: u.id, l: u.nama })), 'v', 'l', selectedUstadzId)}`;
    mapelSelect.innerHTML = `<option value="">Pilih mapel</option>${UI.optionsFromList(mapel.map(item => ({ v: item.id, l: item.nama })), 'v', 'l', selectedMapelId)}`;

    const selectedUstadz = currentDb.ustadz.find(u => u.id === ustadzSelect.value);
    const assignment = Store.talimAssignmentsForUstadz(selectedUstadz).find(item => item.mapel.id === mapelSelect.value);
    const assignedKeys = new Set(assignment?.kelasKeys || []);
    const groups = talimClassesByTingkat();
    document.getElementById('talim-kelas-checks').innerHTML = groups.length
      ? groups.map(group => `<div style="margin-bottom:8px">
          <div class="muted" style="font-size:12px;font-weight:600;margin-bottom:2px">${UI.esc(group.tingkat)}</div>
          ${group.items.map(item => `<label style="display:inline-flex;align-items:center;gap:6px;margin:2px 14px 2px 0;cursor:pointer"><input type="checkbox" data-talim-kelas value="${UI.esc(item.key)}" ${assignedKeys.has(item.key) ? 'checked' : ''}> Kelas ${UI.esc(item.kelas)}</label>`).join('')}
        </div>`).join('')
      : '<span class="muted">Belum ada kelas yang dapat dipilih.</span>';

    const mapelRows = mapel.map(item => {
      const pengajar = currentDb.ustadz.filter(u => Store.talimAssignmentsForUstadz(u).some(a => a.mapel.id === item.id)).length;
      const sizeBadge = item.kitabSize ? ` <span class="badge blue" style="font-size:11px">${(item.kitabSize / (1024 * 1024)).toFixed(1)} MB</span>` : '';
      const kitabDisplay = item.kitabUrl ? `
        <div class="row center" style="gap:6px;flex-wrap:wrap">
          <b>${UI.esc(item.kitabNama || 'Kitab PDF')}</b>${sizeBadge}
          <button class="clay-btn sm ghost" type="button" data-read-kitab="${UI.esc(item.id)}">Baca</button>
        </div>` : `<span class="muted" style="font-size:12px">Belum ada file kitab</span>`;
      return `<tr>
        <td><b>${UI.esc(item.nama)}</b>${item.namaArab ? `<div class="muted" dir="rtl" style="font-size:12px;text-align:right">${UI.esc(item.namaArab)}</div>` : ''}</td>
        <td>${kitabDisplay}</td>
        <td>${pengajar} ustadz</td>
        <td>
          <div class="row" style="gap:6px">
            <button class="clay-btn sm ghost" type="button" data-edit-talim-mapel="${UI.esc(item.id)}">Edit</button>
            <button class="clay-btn sm danger" type="button" data-del-talim-mapel="${UI.esc(item.id)}" style="background:#EF4444;color:#fff;font-weight:600">Hapus</button>
          </div>
        </td>
      </tr>`;
    }).join('');
    document.getElementById('talim-mapel-list').innerHTML = mapelRows || '<tr><td colspan="4"><div class="empty">Belum ada mapel.</div></td></tr>';

    const assignmentRows = ustadz.flatMap(u => Store.talimAssignmentsForUstadz(u).map(item => `<tr>
      <td>${UI.esc(u.nama)}</td><td>${UI.esc(item.mapel.nama)}</td><td>${UI.esc(item.kelasKeys.map(Store.talimClassLabel).join(', ') || '-')}</td>
      <td><button class="clay-btn sm danger" type="button" data-remove-talim-ustadz="${UI.esc(u.id)}" data-remove-talim-mapel="${UI.esc(item.mapel.id)}">Hapus</button></td>
    </tr>`)).join('');
    document.getElementById('talim-assignment-list').innerHTML = assignmentRows || '<tr><td colspan="4"><div class="empty">Belum ada penugasan Ta’lim.</div></td></tr>';

    ustadzSelect.onchange = () => renderTalimSettings({ ustadzId: ustadzSelect.value, mapelId: mapelSelect.value });
    mapelSelect.onchange = () => renderTalimSettings({ ustadzId: ustadzSelect.value, mapelId: mapelSelect.value });

    // Event binding untuk baris Mapel (Edit, Baca, Hapus)
    document.querySelectorAll('[data-read-kitab]').forEach(btn => {
      btn.onclick = () => {
        const item = Store.findTalimMapel(btn.dataset.readKitab);
        if (item && item.kitabUrl) {
          UI.openKitabViewer({
            title: item.kitabNama || item.nama,
            sub: 'Mapel: ' + item.nama,
            url: item.kitabUrl
          });
        }
      };
    });

    document.querySelectorAll('[data-edit-talim-mapel]').forEach(btn => {
      btn.onclick = () => {
        const item = Store.findTalimMapel(btn.dataset.editTalimMapel);
        if (item) openMapelKitabModal(item);
      };
    });

    document.querySelectorAll('[data-del-talim-mapel]').forEach(button => button.onclick = () => {
      const mapelId = button.dataset.delTalimMapel;
      const mapelName = Store.findTalimMapel(mapelId)?.nama || 'mapel ini';
      UI.confirmDialog('Hapus Mapel Ta’lim', `Hapus ${mapelName}? Penugasan mapel ini pada semua ustadz juga akan dihapus.`, () => {
        const data = Store.get();
        data.settings.talimMapel = (data.settings.talimMapel || []).filter(item => item.id !== mapelId);
        data.ustadz.forEach(u => { u.talimMengajar = (u.talimMengajar || []).filter(item => item.mapelId !== mapelId); });
        Store.save();
        renderTalimSettings({ ustadzId: ustadzSelect.value });
        UI.toast('Mapel dan penugasannya dihapus', 'success');
      });
    });

    document.querySelectorAll('[data-remove-talim-ustadz]').forEach(button => button.onclick = () => {
      const ustadzId = button.dataset.removeTalimUstadz;
      const mapelId = button.dataset.removeTalimMapel;
      const teacher = Store.findUstadz(ustadzId);
      const mapelName = Store.findTalimMapel(mapelId)?.nama || 'mapel ini';
      UI.confirmDialog('Hapus Penugasan', `Hapus penugasan ${mapelName} dari ${teacher?.nama || 'ustadz ini'}?`, () => {
        if (teacher) teacher.talimMengajar = (teacher.talimMengajar || []).filter(item => item.mapelId !== mapelId);
        Store.save();
        renderTalimSettings({ ustadzId, mapelId });
        UI.toast('Penugasan dihapus', 'success');
      });
    });
  };

  const btnModalAdd = document.getElementById('btn-talim-modal-add');
  if (btnModalAdd) btnModalAdd.onclick = () => openMapelKitabModal();

  document.getElementById('btn-talim-save-assignment').onclick = () => {
    const ustadzId = document.getElementById('talim-ustadz').value;
    const mapelId = document.getElementById('talim-mapel').value;
    const kelasKeys = [...document.querySelectorAll('[data-talim-kelas]:checked')].map(input => input.value);
    const teacher = Store.findUstadz(ustadzId);
    if (!teacher || !mapelId) { UI.toast('Pilih ustadz dan mapel', 'error'); return; }
    if (!kelasKeys.length) { UI.toast('Pilih minimal satu kelas', 'error'); return; }
    const assignments = Array.isArray(teacher.talimMengajar) ? teacher.talimMengajar.slice() : [];
    const existing = assignments.find(item => item.mapelId === mapelId);
    if (existing) existing.kelasKeys = kelasKeys;
    else assignments.push({ mapelId, kelasKeys });
    teacher.talimMengajar = assignments;
    Store.save();
    renderTalimSettings({ ustadzId, mapelId });
    UI.toast('Penugasan Ta’lim tersimpan', 'success');
  };
  const renderTalimMalamSettings = (selectedIds) => {
    const malam = Store.talimMalamSettings();
    const ids = new Set(selectedIds || malam.ustadzIds);
    const teachers = Store.get().ustadz.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    document.getElementById('talim-malam-ustadz').innerHTML = teachers.length
      ? teachers.map(u => `<label style="display:inline-flex;align-items:center;gap:6px;margin:4px 14px 4px 0;cursor:pointer"><input type="checkbox" data-talim-malam-ustadz value="${UI.esc(u.id)}" ${ids.has(u.id) ? 'checked' : ''}> ${UI.esc(u.nama)}</label>`).join('')
      : '<span class="muted">Belum ada ustadz.</span>';
    document.getElementById('talim-malam-kitab').value = malam.judulKitab;
    document.getElementById('talim-malam-bab').value = malam.bab;
  };
  document.getElementById('btn-talim-malam-save').onclick = () => {
    const data = Store.get();
    const ustadzIds = [...document.querySelectorAll('[data-talim-malam-ustadz]:checked')].map(input => input.value);
    const judulKitab = document.getElementById('talim-malam-kitab').value.trim();
    const bab = document.getElementById('talim-malam-bab').value.trim();
    if (!ustadzIds.length) { UI.toast('Pilih minimal satu ustadz pengampu', 'error'); return; }
    data.settings.talimMalam = { ustadzIds, judulKitab, bab };
    Store.save();
    renderTalimMalamSettings(ustadzIds);
    UI.toast('Pengaturan Kajian tersimpan', 'success');
  };
  const renderTalimJurnal = () => {
    const currentDb = Store.get();
    const tbody = document.getElementById('talim-jurnal-list');
    const countEl = document.getElementById('talim-jurnal-count');
    const ustadzFilterEl = document.getElementById('talim-jurnal-ustadz');
    const mapelFilterEl = document.getElementById('talim-jurnal-mapel');
    const cariEl = document.getElementById('talim-jurnal-cari');
    if (!tbody || !ustadzFilterEl || !mapelFilterEl) return;

    const journals = (currentDb.jurnalTalim || []).slice()
      .sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || ((b._created || 0) - (a._created || 0)));

    const prevUstadz = ustadzFilterEl.value;
    const prevMapel = mapelFilterEl.value;

    const ustadzOpts = new Map();
    (currentDb.ustadz || []).slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id')).forEach(u => {
      if (u && u.id) ustadzOpts.set(u.id, u.nama);
    });
    journals.forEach(j => {
      const key = j.ustadzId || j.ustadz;
      if (key && !ustadzOpts.has(key)) ustadzOpts.set(key, j.ustadz || key);
    });
    ustadzFilterEl.innerHTML = `<option value="">Semua Ustadz</option>${UI.optionsFromList([...ustadzOpts.entries()].map(([v, l]) => ({ v, l })), 'v', 'l', prevUstadz)}`;

    const mapelOpts = new Map();
    Store.talimMapel().forEach(m => mapelOpts.set(m.id, m.nama));
    journals.forEach(j => {
      const key = j.mapelId || j.mapel;
      if (key && !mapelOpts.has(key)) mapelOpts.set(key, j.mapel || key);
    });
    mapelFilterEl.innerHTML = `<option value="">Semua Mapel</option>${UI.optionsFromList([...mapelOpts.entries()].map(([v, l]) => ({ v, l })), 'v', 'l', prevMapel)}`;

    const uFilter = ustadzFilterEl.value;
    const mFilter = mapelFilterEl.value;
    const term = (cariEl?.value || '').trim().toLowerCase();

    const filtered = journals.filter(j => {
      if (uFilter && j.ustadzId !== uFilter && j.ustadz !== uFilter) return false;
      if (mFilter && j.mapelId !== mFilter && j.mapel !== mFilter) return false;
      if (term) {
        const hay = [j.ustadz, j.mapel, j.judulKitab, j.bab, j.pembahasan, j.halaman].map(v => String(v || '').toLowerCase()).join(' ');
        if (!hay.includes(term)) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = filtered.length + ' jurnal' + (filtered.length !== journals.length ? ' (dari ' + journals.length + ')' : '');
    }

    tbody.innerHTML = filtered.length ? filtered.map(j => {
      const uName = j.ustadz || Store.findUstadz(j.ustadzId)?.nama || '-';
      const mName = j.mapel || Store.findTalimMapel(j.mapelId)?.nama || '-';
      const kelasText = Array.isArray(j.kelasKeys) && j.kelasKeys.length
        ? j.kelasKeys.map(Store.talimClassLabel).join(', ')
        : (j.kelas ? Store.kelasLabel(j.tingkat, j.kelas) : '-');
      return `<tr>
        <td style="white-space:nowrap">${UI.fmtDate(j.tanggal)}</td>
        <td>${UI.esc(uName)}</td>
        <td>${UI.esc(mName)}</td>
        <td>${UI.esc(kelasText)}</td>
        <td><b>${UI.esc(j.judulKitab || '-')}</b></td>
        <td>${UI.esc(j.bab || '-')}</td>
        <td class="cell-wrap" style="min-width:200px">${UI.esc(j.pembahasan || '-')}</td>
        <td>${UI.esc(j.halaman || '-')}</td>
        <td><button class="clay-btn sm danger ghost" type="button" data-del-jurnal="${UI.esc(j.id)}">Hapus</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="9"><div class="empty">Belum ada jurnal kajian yang sesuai.</div></td></tr>';

    tbody.querySelectorAll('[data-del-jurnal]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.delJurnal;
        UI.confirmDialog('Hapus Jurnal Kajian', 'Yakin ingin menghapus catatan jurnal ini?', async () => {
          const data = Store.get();
          data.jurnalTalim = (data.jurnalTalim || []).filter(item => item.id !== id);
          if (await Store.save()) {
            UI.toast('Jurnal kajian dihapus', 'success');
            renderTalimJurnal();
          }
        });
      };
    });
  };
  const btnAdminNilai = document.getElementById('btn-admin-talim-nilai');
  if (btnAdminNilai && typeof Ustadz !== 'undefined' && Ustadz.talimNilaiModal) {
    btnAdminNilai.onclick = () => Ustadz.talimNilaiModal();
  }
  document.getElementById('talim-jurnal-ustadz').onchange = renderTalimJurnal;
  document.getElementById('talim-jurnal-mapel').onchange = renderTalimJurnal;
  Shared.bindSearchInput(document.getElementById('talim-jurnal-cari'), renderTalimJurnal);

  renderTalimMalamSettings();
  renderTalimSettings();
  renderTalimJurnal();
  }
  /* ---------------- Settings ---------------- */
  function settings() {
    Shared.shell('admin', nav('admin_settings'), '');
    Shared.setHeader('Setting Umum', 'Konfigurasi lembaga');
    const db = Store.get(); const s = db.settings;
    const _sesi = Store.getSession() || {};
    const _akun = db.users.find(u => u.id === _sesi.userId) || { username: '-' };
    const waTrigger = (key) => {
      const raw = (s.waAutoTrigger && s.waAutoTrigger[key]);
      if (!s.waAutoTrigger || typeof s.waAutoTrigger !== 'object' || !Object.keys(s.waAutoTrigger).length) {
        return key === 'setoran';
      }
      return raw === true || raw === 1 || raw === '1' || raw === 'true';
    };
    const waContent = (key) => {
      const c = s.waReportContent;
      if (!c || typeof c !== 'object' || !Object.keys(c).length) return true;
      const raw = c[key];
      return raw === undefined || raw === null ? true : (raw === true || raw === 1 || raw === '1' || raw === 'true');
    };
    document.getElementById('view-content').innerHTML = `
      <div class="pill-tabs" id="set-tab-bar">
        <button class="pill active" data-set-tab="lembaga">Lembaga</button>
        <button class="pill" data-set-tab="kelas">Kelas &amp; Tingkat</button>
        ${Store.hasFeature('notifikasi') ? '<button class="pill" data-set-tab="notifikasi">Notifikasi</button>' : ''}
        ${Store.hasFeature('whatsapp') ? '<button class="pill" data-set-tab="wa">WhatsApp</button>' : ''}
        <button class="pill" data-set-tab="akun">Akun &amp; Data</button>
      </div>
      <div data-set-panel="lembaga">
      ${(() => {
        const subN = Store.subscriptionNotice();
        const subRaw = s.subscription || {};
        const statusText = subN
          ? (subN.status === 'suspended' ? 'Ditangguhkan' : (subN.isGrace ? `Masa Tenggang (${subN.daysToSuspend} hari s.d. suspend)` : (subN.isBillingDue ? 'Tagihan Aktif' : 'Aktif')))
          : 'Aktif (Tanpa Batas)';
        const statusCls = subN && (subN.status === 'suspended' || subN.isGrace) ? 'danger' : (subN && subN.isBillingDue ? 'warn' : 'green');
        const graceDays = Number.isFinite(Number(subRaw.graceDays)) ? Number(subRaw.graceDays) : 7;
        return `
      <div class="clay-card mb">
        <div class="row center" style="justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <div class="section-title" style="margin:0">Status &amp; Tagihan Layanan Aplikasi</div>
          <span class="badge ${statusCls}">${UI.esc(statusText)}</span>
        </div>
        <div class="grid cols-4" style="gap:10px;font-size:12.5px">
          <div><div class="muted">Jadwal Penagihan</div><b>${subN && subN.effectiveBillingDate ? UI.esc(UI.fmtDate(subN.effectiveBillingDate)) + (subN.billingDate ? '' : ' (H-7)') : 'Belum diatur'}</b></div>
          <div><div class="muted">Jatuh Tempo</div><b>${subRaw.validUntil ? UI.esc(UI.fmtDate(subRaw.validUntil)) : 'Tanpa Batas'}</b></div>
          <div><div class="muted">Auto-Suspend (${graceDays} Hari)</div><b>${subN && subN.suspendDate ? UI.esc(UI.fmtDate(subN.suspendDate)) : '-'}</b></div>
          <div><div class="muted">Nominal Tagihan</div><b>${Number(subRaw.nominal) > 0 ? 'Rp ' + Number(subRaw.nominal).toLocaleString('id-ID') : '-'}</b></div>
        </div>
        ${subRaw.note ? `<div class="muted" style="font-size:12px;margin-top:8px">Catatan Pengelola: <b>${UI.esc(subRaw.note)}</b></div>` : ''}
      </div>`;
      })()}
      <div class="clay-card mb">
        <div class="section-title">Informasi Lembaga</div>
        <div class="row">
          <div style="flex:0 0 120px;text-align:center">
            <div id="s-logo-preview" style="width:100px;height:100px;border-radius:14px;background:var(--bg);display:flex;align-items:center;justify-content:center;margin:0 auto 8px;overflow:hidden">
              ${UI.safeUrl(s.logo) ? `<img src="${UI.esc(UI.safeUrl(s.logo))}" style="max-width:100%;max-height:100%">` : '<span style="font-size:32px;color:var(--text-soft)">+</span>'}
            </div>
            <label class="clay-btn sm ghost" style="font-size:12px;cursor:pointer">Upload Logo
              <input type="file" id="s-logo-upload" accept="image/*" style="display:none">
            </label>
          </div>
          <div style="flex:1">
            ${UI.field('Nama Lembaga', `<input class="clay-input" id="s-nama" value="${UI.esc(s.namaLembaga)}">`)}
            ${UI.field('Alamat', `<input class="clay-input" id="s-alamat" value="${UI.esc(s.alamat)}">`)}
          </div>
        </div>
        <div class="row">
          <div style="flex:1">${UI.field('Tahun Ajaran', `<input class="clay-input" id="s-thn" value="${UI.esc(s.tahunAjaran)}">`)}</div>
          <div style="flex:1">${UI.field('Semester', `<select class="clay-select" id="s-sem"><option ${s.semester === 'Ganjil' ? 'selected' : ''}>Ganjil</option><option ${s.semester === 'Genap' ? 'selected' : ''}>Genap</option></select>`)}</div>
          <div style="flex:1">${UI.field('Jam Belajar', `<input class="clay-input" id="s-jam" value="${UI.esc(s.jamBelajar)}">`)}</div>
        </div>
        <div class="row">
          <div style="flex:2">${UI.field('Standar Penilaian', `<input class="clay-input" id="s-standar" value="${UI.esc(s.standarPenilaian)}">`)}</div>
          <div style="flex:1">${UI.field('Password Default Wali', `<input class="clay-input" id="s-pass" value="${UI.esc(s.defaultPasswordFormat)}">`)}</div>
        </div>
        <div class="row" style="gap:16px;flex-wrap:wrap;margin-top:6px">
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${s.setoranMulti ? 'on' : ''}" id="s-setoran-multi" type="button"></button>
            <span id="s-setoran-label" style="font-size:13px">Setoran Ziyadah: ${s.setoranMulti ? 'Berkali-kali per hari' : 'Sekali sehari'}</span>
          </label>
        </div>
        <div style="margin-top:12px">
          <div class="field-label" style="margin-bottom:6px">Tampilan Kolom Laporan Capaian</div>
          <div class="row" style="gap:16px;flex-wrap:wrap">
            <label style="display:flex;align-items:center;gap:8px">
              <button class="clay-toggle ${s.laporanSertakanKehadiran !== false ? 'on' : ''}" id="s-laporan-kehadiran" type="button"></button>
              <span id="s-laporan-kehadiran-label" style="font-size:13px">${s.laporanSertakanKehadiran !== false ? 'Sertakan Kehadiran' : 'Sembunyikan Kehadiran'}</span>
            </label>
          </div>
        </div>
      </div>

      <div class="clay-card mb">
        <div class="section-title">Pengaturan Raport &amp; PDF</div>
        <div class="row">
          <div style="flex:1">${UI.field('Model Raport Default', `<select class="clay-select" id="s-raport-model">
            <option value="model1" ${(s.raportModel || 'model1') === 'model1' ? 'selected' : ''}>Model 1 — Bahasa Indonesia</option>
            <option value="model2" ${s.raportModel === 'model2' ? 'selected' : ''}>Model 2 — Bahasa Indonesia &amp; Arab</option>
            <option value="model3" ${s.raportModel === 'model3' ? 'selected' : ''}>Model 3 — Full Bahasa Arab</option>
          </select>`)}</div>
          <div style="flex:1">${UI.field('Ukuran Kertas Raport', `<select class="clay-select" id="s-raport-paper">
            <option value="A4" ${(String(s.raportPaper || 'A4').toUpperCase() !== 'F4') ? 'selected' : ''}>A4 (210 × 297 mm)</option>
            <option value="F4" ${(String(s.raportPaper || '').toUpperCase() === 'F4') ? 'selected' : ''}>F4 / Folio (215 × 330 mm)</option>
          </select>`)}</div>
        </div>
        ${UI.field('Margin Kertas PDF (mm)', (() => {
          const mg = (s.raportMargin && typeof s.raportMargin === 'object') ? s.raportMargin : {};
          const mv = k => { const n = Number(mg[k]); return Number.isFinite(n) ? Math.max(2, Math.min(35, Math.round(n))) : 10; };
          return `<div class="row" style="gap:10px;flex-wrap:wrap">
            <label style="flex:1;min-width:90px;font-size:12px;color:var(--text-soft)">Atas<input class="clay-input" type="number" min="2" max="35" id="s-rp-margin-top" value="${mv('top')}"></label>
            <label style="flex:1;min-width:90px;font-size:12px;color:var(--text-soft)">Kanan<input class="clay-input" type="number" min="2" max="35" id="s-rp-margin-right" value="${mv('right')}"></label>
            <label style="flex:1;min-width:90px;font-size:12px;color:var(--text-soft)">Bawah<input class="clay-input" type="number" min="2" max="35" id="s-rp-margin-bottom" value="${mv('bottom')}"></label>
            <label style="flex:1;min-width:90px;font-size:12px;color:var(--text-soft)">Kiri<input class="clay-input" type="number" min="2" max="35" id="s-rp-margin-left" value="${mv('left')}"></label>
          </div>`;
        })())}
        <div class="row">
          <div style="flex:1">${UI.field('Kota / Tempat TTD Raport', `<input class="clay-input" id="s-kota" value="${UI.esc(s.kota || '')}" placeholder="Contoh: Yogyakarta">`)}</div>
          <div style="flex:1">${UI.field('Jabatan Pimpinan (TTD)', `<input class="clay-input" id="s-jabatan-pimpinan" value="${UI.esc(s.jabatanPimpinan || 'Mudir / Kepala Lembaga')}">`)}</div>
          <div style="flex:1">${UI.field('Nama Pimpinan / Mudir', `<input class="clay-input" id="s-nama-pimpinan" value="${UI.esc(s.namaPimpinan || '')}" placeholder="Nama pimpinan untuk TTD raport & laporan">`)}</div>
        </div>
        <details style="margin:8px 0 10px;border:1px solid var(--border);border-radius:12px;padding:10px 12px;background:var(--bg)">
          <summary style="cursor:pointer;font-weight:600;font-size:13px">Data Lembaga Versi Arab (Opsional — untuk Raport Model 2 &amp; 3)</summary>
          <div style="margin-top:10px">
            <div class="row">
              <div style="flex:1">${UI.field('Nama Lembaga (Arab)', `<input class="clay-input" id="s-nama-arab" dir="rtl" value="${UI.esc(s.namaLembagaArab || '')}" placeholder="مثال: معهد الحكمة لتحفيظ القرآن الكريم">`)}</div>
              <div style="flex:1">${UI.field('Alamat Lembaga (Arab)', `<input class="clay-input" id="s-alamat-arab" dir="rtl" value="${UI.esc(s.alamatArab || '')}" placeholder="العنوان باللغة العربية">`)}</div>
            </div>
            <div class="row">
              <div style="flex:1">${UI.field('Kota TTD Raport (Arab)', `<input class="clay-input" id="s-kota-arab" dir="rtl" value="${UI.esc(s.kotaArab || '')}" placeholder="مثال: يوغياكارتا">`)}</div>
              <div style="flex:1">${UI.field('Jabatan Pimpinan (Arab)', `<input class="clay-input" id="s-jabatan-pimpinan-arab" dir="rtl" value="${UI.esc(s.jabatanPimpinanArab || '')}" placeholder="مثال: مدير المؤسسة">`)}</div>
              <div style="flex:1">${UI.field('Nama Pimpinan / Mudir (Arab)', `<input class="clay-input" id="s-nama-pimpinan-arab" dir="rtl" value="${UI.esc(s.namaPimpinanArab || '')}" placeholder="اسم مدير المؤسسة">`)}</div>
            </div>
          </div>
        </details>
        <div class="row" style="gap:14px;flex-wrap:wrap;margin:8px 0 8px">
          <div style="flex:1;min-width:220px">
            <label class="field-label">TTD Kepala / Mudir (Raport)</label>
            <div class="row center" style="gap:8px">
              <div id="s-ttd-pimpinan-preview" style="width:140px;height:60px;border:1px dashed var(--border);border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden">
                ${UI.safeUrl(s.ttdPimpinan) ? `<img src="${UI.esc(UI.safeUrl(s.ttdPimpinan))}" style="max-width:95%;max-height:54px;object-fit:contain">` : '<span class="muted" style="font-size:11px">Belum ada TTD</span>'}
              </div>
              <label class="clay-btn sm ghost" style="cursor:pointer">Upload
                <input type="file" id="s-ttd-pimpinan-upload" accept="image/*" style="display:none">
              </label>
              <button class="clay-btn sm ghost" type="button" id="s-ttd-pimpinan-del" style="color:#dc2626">Hapus</button>
            </div>
          </div>
          <div style="flex:1;min-width:220px">
            <label class="field-label">Cap / Stempel Lembaga (Raport)</label>
            <div class="row center" style="gap:8px">
              <div id="s-cap-preview" style="width:90px;height:60px;border:1px dashed var(--border);border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden">
                ${UI.safeUrl(s.capLembaga) ? `<img src="${UI.esc(UI.safeUrl(s.capLembaga))}" style="max-width:95%;max-height:54px;object-fit:contain">` : '<span class="muted" style="font-size:11px">Belum ada Cap</span>'}
              </div>
              <label class="clay-btn sm ghost" style="cursor:pointer">Upload
                <input type="file" id="s-cap-upload" accept="image/*" style="display:none">
              </label>
              <button class="clay-btn sm ghost" type="button" id="s-cap-del" style="color:#dc2626">Hapus</button>
            </div>
          </div>
        </div>
        <div style="margin-top:10px">
          <div class="field-label" style="margin-bottom:6px">Komponen yang Ditampilkan di Raport</div>
          <div class="row" style="gap:16px;flex-wrap:wrap">
            <label style="display:flex;align-items:center;gap:8px">
              <button class="clay-toggle ${s.raportSertakanKehadiran !== false ? 'on' : ''}" id="s-raport-kehadiran" type="button"></button>
              <span id="s-raport-kehadiran-label" style="font-size:13px">${s.raportSertakanKehadiran !== false ? 'Sertakan Kehadiran' : 'Sembunyikan Kehadiran'}</span>
            </label>
          </div>
        </div>
      </div>
      <div class="clay-card mb" style="margin-top:16px">
        <div class="row center" style="justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <div>
            <div class="section-title" style="margin:0">Pertemuan / Sesi Halaqah</div>
            <div class="muted" style="font-size:12px">Atur jumlah, nama sesi, dan jam pertemuan ngaji. Pemilihan sesi otomatis mengikuti jadwal ini.</div>
          </div>
          <button class="clay-btn sm secondary" type="button" id="btn-add-sesi">+ Tambah Sesi</button>
        </div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Nama Pertemuan / Sesi</th><th style="width:130px">Jam Mulai</th><th style="width:130px">Jam Selesai</th><th class="center" style="width:90px">Aksi</th></tr></thead>
          <tbody id="set-sesi-body"></tbody>
        </table></div>
      </div>
      <div class="clay-card mb" style="margin-top:16px">
        <div class="row center" style="justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <div>
            <div class="section-title" style="margin:0">Monitoring PSB (Halaman Publik Read-Only)</div>
            <div class="muted" style="font-size:12px">Bagikan link berikut agar tim/pimpinan bisa melihat jumlah &amp; daftar pendaftar PSB tanpa perlu login.</div>
          </div>
          <div class="row center" style="gap:6px">
            <button class="clay-btn sm ghost" type="button" id="btn-psb-copy">Salin Link</button>
            <a class="clay-btn sm secondary" href="psb.html" target="_blank" rel="noopener">Buka PSB ↗</a>
          </div>
        </div>
        <div class="row" style="gap:10px;flex-wrap:wrap">
          <div style="flex:1;min-width:200px">${UI.field('Judul Halaman PSB', `<input class="clay-input" id="s-psb-judul" value="${UI.esc(s.psbJudul || 'Monitoring Pendaftaran Santri Baru (PSB)')}">`)}</div>
          <div style="flex:2;min-width:240px">${UI.field('URL Sumber Data PSB (Google Sheets CSV / JSON API, Opsional)', `<input class="clay-input" id="s-psb-url" value="${UI.esc(s.psbSourceUrl || '')}" placeholder="https://docs.google.com/spreadsheets/d/.../pub?output=csv">`)}</div>
        </div>
        <div class="row center" style="justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:6px">
          <div class="muted" style="font-size:11.5px">Jika belum pakai link Google Sheets/API, import data pendaftar CSV secara manual di sini:</div>
          <button class="clay-btn sm ghost" type="button" id="btn-psb-import">Import CSV Pendaftar PSB</button>
        </div>
      </div>
      </div>
      <div data-set-panel="kelas" style="display:none">
      <div class="clay-card mb">
        <div class="section-title">Tingkat</div>
        <div class="muted" style="font-size:12px;margin-bottom:10px">Tingkat pendidikan yang dipakai, misalnya TPQ, SD, SMP. Setiap tingkat punya daftar kelas sendiri.</div>
        <div class="row">
          <input class="clay-input" id="kt-tingkat-nama" placeholder="Contoh: SMP" autocomplete="off">
          <button class="clay-btn secondary" id="kt-add-tingkat" type="button">+ Tambah Tingkat</button>
        </div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Tingkat</th><th>Jumlah Kelas</th><th>Aksi</th></tr></thead>
          <tbody id="kt-tingkat-list"></tbody>
        </table></div>
      </div>
      <div class="clay-card">
        <div class="section-title">Kelas per Tingkat</div>
        <div class="muted" style="font-size:12px;margin-bottom:10px">Nama kelas memakai format nomor + rombongan, misalnya <b>7A</b> dan <b>7B</b> untuk Kelas 7A dan 7B.</div>
        <div class="row">
          <div style="flex:1">${UI.field('Tingkat', `<select class="clay-select" id="kt-tingkat"></select>`)}</div>
          <div style="flex:1">${UI.field('Kelas', `<input class="clay-input" id="kt-kelas-nama" placeholder="Contoh: 7A" autocomplete="off">`)}</div>
          <div style="flex:0 0 auto;display:flex;align-items:flex-end;padding-bottom:2px">
            <button class="clay-btn primary" id="kt-add-kelas" type="button">+ Tambah Kelas</button>
          </div>
        </div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Kelas</th><th>Santri</th><th>Ta’lim</th><th>Murobbi / Wali Kelas</th><th>Aksi</th></tr></thead>
          <tbody id="kt-kelas-list"></tbody>
        </table></div>
      </div>
      </div>
      <div data-set-panel="notifikasi">
      <div class="clay-card mb">
        <div class="section-title">Pengaturan Notifikasi</div>
        <div class="row">
          <label style="flex:1;display:flex;align-items:center;gap:8px;margin-top:12px">
            <button class="clay-toggle ${s.notifActive ? 'on' : ''}" id="s-notif-active"></button>
            <span id="s-notif-active-label" style="font-size:13px">${s.notifActive ? 'Notifikasi Aktif' : 'Notifikasi Nonaktif'}</span>
          </label>
        </div>
        <div class="row" style="margin-top:10px">
          <label style="flex:1;display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${s.notifWali ? 'on' : ''}" id="s-notif-wali"></button>
            <span id="s-notif-wali-label" style="font-size:13px">${s.notifWali ? 'Kirim ke Wali: Ya' : 'Kirim ke Wali: Tidak'}</span>
          </label>
          <label style="flex:1;display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${s.notifUstadz ? 'on' : ''}" id="s-notif-ustadz"></button>
            <span id="s-notif-ustadz-label" style="font-size:13px">${s.notifUstadz ? 'Kirim ke Ustadz: Ya' : 'Kirim ke Ustadz: Tidak'}</span>
          </label>
        </div>
        <div class="row" style="margin-top:10px">
          <div style="flex:1">${UI.field('Maks Notif per Hari', `<input class="clay-input" id="s-notif-max" type="number" min="1" max="20" value="${s.notifMaxPerDay || 3}">`)}</div>
        </div>
        <div class="row" style="margin-top:10px;align-items:flex-end">
          <label style="flex:1;display:flex;align-items:center;gap:8px;margin-bottom:12px">
            <button class="clay-toggle ${s.notifAbsensiWali !== false ? 'on' : ''}" id="s-notif-absensi-wali"></button>
            <span id="s-notif-absensi-wali-label" style="font-size:13px">${s.notifAbsensiWali !== false ? 'Rekap absensi ke Wali: Aktif' : 'Rekap absensi ke Wali: Nonaktif'}</span>
          </label>
          <div style="flex:1">${UI.field('Periode Rekap Absensi Wali', `<select class="clay-select" id="s-notif-absensi-periode">
            <option value="harian" ${(s.notifAbsensiPeriode || 'harian') === 'harian' ? 'selected' : ''}>Harian</option>
            <option value="halaqah" ${s.notifAbsensiPeriode === 'halaqah' ? 'selected' : ''}>Tiap Halaqah</option>
            <option value="mingguan" ${s.notifAbsensiPeriode === 'mingguan' ? 'selected' : ''}>Mingguan</option>
            <option value="bulanan" ${s.notifAbsensiPeriode === 'bulanan' ? 'selected' : ''}>Bulanan</option>
          </select>`)}</div>
        </div>
        <div class="muted" style="font-size:12px">Satu rekap diperbarui saat absensi dikoreksi, sehingga wali tidak menerima notifikasi ganda.</div>
      </div>
      <div class="clay-card mb">
        <div class="section-title">Notifikasi Perangkat &amp; PWA</div>
        <div class="muted" style="font-size:12px;margin-bottom:12px">
          Aplikasi dapat dipasang di layar HP / Laptop (PWA) dan mengirimkan notifikasi sistem secara langsung saat ada setoran atau absensi baru.
        </div>
        <div class="row center" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9">
          <span class="muted">Status PWA</span>
          <b id="pwa-install-status">${(typeof PWA !== 'undefined' && PWA.isStandalone()) ? '<span class="badge green">Terpasang (Aplikasi PWA)</span>' : '<span class="badge blue">Berjalan di Browser</span>'}</b>
        </div>
        <div class="row center" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9">
          <span class="muted">Izin Notifikasi Sistem</span>
          <b id="pwa-perm-status">${(typeof PWA !== 'undefined' && PWA.getNotificationPermission() === 'granted') ? '<span class="badge green">Diizinkan</span>' : '<span class="badge warn">Belum Diizinkan</span>'}</b>
        </div>
        <div class="row mt" style="gap:8px;flex-wrap:wrap">
          <button class="clay-btn sm primary" type="button" id="btn-set-request-notif">Aktifkan Notifikasi Perangkat</button>
          <button class="clay-btn sm ghost" type="button" id="btn-set-test-notif">Kirim Tes Notifikasi</button>
          <button class="clay-btn sm secondary pwa-install-btn" type="button" id="btn-set-install-pwa">Pasang Aplikasi (PWA)</button>
        </div>
      </div>
      </div>
      <div data-set-panel="wa">
      <div class="clay-card mb">
        <div class="section-title">Pemicu WA Otomatis</div>
        <div class="muted" style="font-size:12px;margin-bottom:10px">
          Pemicu "Setoran" dikirim langsung saat ustadz menyimpan setoran (jika aktif).
          Pemicu jadwal (Harian/Mingguan/Bulanan) memakai periode yang sudah selesai (kemarin / minggu lalu / bulan lalu) dan dijalankan di server, sehingga tidak perlu ada yang membuka aplikasi.
          Setelan ini cukup untuk aplikasi biasa. Agar terkirim tepat waktu tanpa interaksi pengguna, jalankan cron di server:
          <code>curl -H "Authorization: Bearer &lt;TOKEN_ADMIN&gt;" "https://domain/api/index.php?action=wa_auto_reminder"</code>
          <br>Rekap untuk periode yang sama hanya terkirim sekali, jadi cron dan aplikasi yang dibuka manual tidak mengirim dobel. Bila server sempat mati, periode yang terlewat tetap dikirim saat server hidup kembali.
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waTrigger('setoran') ? 'on' : ''}" id="s-wa-setoran"></button>
            <span id="s-wa-setoran-label" style="font-size:13px">${waTrigger('setoran') ? 'Saat Setoran: Aktif' : 'Saat Setoran: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waTrigger('harian') ? 'on' : ''}" id="s-wa-harian"></button>
            <span id="s-wa-harian-label" style="font-size:13px">${waTrigger('harian') ? 'Rekap Harian: Aktif' : 'Rekap Harian: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waTrigger('mingguan') ? 'on' : ''}" id="s-wa-mingguan"></button>
            <span id="s-wa-mingguan-label" style="font-size:13px">${waTrigger('mingguan') ? 'Rekap Mingguan (Sabtu): Aktif' : 'Rekap Mingguan (Sabtu): Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waTrigger('bulanan') ? 'on' : ''}" id="s-wa-bulanan"></button>
            <span id="s-wa-bulanan-label" style="font-size:13px">${waTrigger('bulanan') ? 'Rekap Bulanan (Tgl 1): Aktif' : 'Rekap Bulanan (Tgl 1): Nonaktif'}</span>
          </label>
        </div>
        <div style="max-width:160px;margin-top:10px">${UI.field('Jam Kirim (HH:MM)', `<input class="clay-input" id="s-wa-jam" type="time" value="${UI.esc(s.waAutoJam || '07:00')}">`)}</div>
      </div>
      <div class="clay-card mb">
        <div class="section-title">Informasi Laporan ke Wali (Komponen Pesan WA)</div>
        <div class="muted" style="font-size:12px;margin-bottom:12px">
          Pilih informasi apa saja yang ingin dilaporkan ke WhatsApp wali santri. Bagian yang dinonaktifkan akan otomatis disembunyikan dari isi pesan laporan (harian, mingguan, bulanan, maupun saat setoran).
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(240px, 1fr));gap:10px">
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waContent('kehadiran') ? 'on' : ''}" id="s-wa-c-kehadiran"></button>
            <span id="s-wa-c-kehadiran-label" style="font-size:13px">${waContent('kehadiran') ? 'Kehadiran / Absensi: Aktif' : 'Kehadiran / Absensi: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waContent('rincianSesi') ? 'on' : ''}" id="s-wa-c-rincianSesi"></button>
            <span id="s-wa-c-rincianSesi-label" style="font-size:13px">${waContent('rincianSesi') ? 'Rincian Sesi Kehadiran: Aktif' : 'Rincian Sesi Kehadiran: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waContent('hafalan') ? 'on' : ''}" id="s-wa-c-hafalan"></button>
            <span id="s-wa-c-hafalan-label" style="font-size:13px">${waContent('hafalan') ? 'Capaian &amp; Hafalan: Aktif' : 'Capaian &amp; Hafalan: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waContent('jumlahSetoran') ? 'on' : ''}" id="s-wa-c-jumlahSetoran"></button>
            <span id="s-wa-c-jumlahSetoran-label" style="font-size:13px">${waContent('jumlahSetoran') ? 'Jumlah Setoran: Aktif' : 'Jumlah Setoran: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waContent('nilai') ? 'on' : ''}" id="s-wa-c-nilai"></button>
            <span id="s-wa-c-nilai-label" style="font-size:13px">${waContent('nilai') ? 'Nilai Setoran: Aktif' : 'Nilai Setoran: Nonaktif'}</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px">
            <button class="clay-toggle ${waContent('catatan') ? 'on' : ''}" id="s-wa-c-catatan"></button>
            <span id="s-wa-c-catatan-label" style="font-size:13px">${waContent('catatan') ? 'Catatan Ustadz: Aktif' : 'Catatan Ustadz: Nonaktif'}</span>
          </label>
        </div>
      </div>
      <div class="clay-card mb">
        <div class="section-title">Koneksi WA Bridge</div>
        <div class="muted" style="font-size:12px;margin-bottom:10px">
          Hubungkan ke WA Bridge (Node) agar laporan terkirim ke WhatsApp wali.
          <br>Bridge: <code>npm install &amp;&amp; npm start</code> di folder <code>wa-bridge</code> (isi <code>WA_KEY</code> di <code>wa-bridge/.env</code>), lalu tekan <b>Cek Status</b> dan scan QR.
          <br>Panggilan ke bridge diteruskan server, jadi <code>X-WA-Key</code> tidak pernah dibuka ke browser.
        </div>
        <div class="row">
          <div style="flex:1">${UI.field('URL Bridge (contoh: http://127.0.0.1:3210 atau https://wa.example.com)', `<input class="clay-input" id="s-wa-url" value="${UI.esc(s.waBridgeUrl)}" placeholder="http://127.0.0.1:3210">`)}</div>
          <div style="flex:1">${UI.field('Key Bridge (X-WA-Key)', `<input class="clay-input" id="s-wa-key" value="${UI.esc(s.waBridgeKey)}" placeholder="nilai acak dari WA_KEY di server bridge">`)}</div>
        </div>
        <div class="row" style="margin-top:10px">
          <label style="flex:1;display:flex;align-items:center;gap:8px;margin-top:12px">
            <button class="clay-toggle ${s.waAuto ? 'on' : ''}" id="s-wa-auto"></button>
            <span id="s-wa-auto-label" style="font-size:13px">${s.waAuto ? 'WhatsApp Aktif: Aktif' : 'WhatsApp Aktif: Nonaktif'}</span>
          </label>
        </div>
        <div class="row mt" style="gap:8px;flex-wrap:wrap;align-items:center">
          <button class="clay-btn ghost" id="btn-wa-status">Cek Status Bridge</button>
          <button class="clay-btn ghost" id="btn-wa-test">Tes Koneksi</button>
          <button class="clay-btn ghost" id="btn-wa-test-recap" style="border:1.5px solid #2563eb;color:#1d4ed8;font-weight:600;background:#eff6ff">Tes Kirim Rekap (Pilih Santri)</button>
          <button class="clay-btn primary" id="btn-wa-recap">Kirim Rekap Sekarang (Semua)</button>
          <button class="clay-btn ghost" id="btn-wa-logout" style="border:1.5px solid #ef4444;color:#dc2626;font-weight:600">Logout WhatsApp</button>
        </div>
        <div id="wa-status" class="mt" style="font-size:13px"></div>

        <!-- Kartu Permanen: Progres & Pembatalan Antrian Pengiriman -->
        <div class="clay-card pad-sm mt" id="wa-queue-card" style="background:#f8fafc;border:1px solid var(--border)">
          <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
            <div>
              <div style="font-weight:600;font-size:13px;display:flex;align-items:center;gap:8px">
                <span>Status Antrian Pengiriman:</span>
                <span id="wa-queue-badge" class="badge ok" style="font-size:11px">Antrian Kosong (0 Pesan)</span>
              </div>
              <div id="wa-queue-desc" class="muted" style="font-size:12px;margin-top:3px">
                Tidak ada pesan dalam antrian pengiriman.
              </div>
            </div>
            <div class="row" style="gap:8px;align-items:center">
              <button class="clay-btn sm ghost" id="btn-wa-refresh-queue" type="button">Perbarui Antrian</button>
              <button class="clay-btn sm danger" id="btn-wa-stop" type="button" style="background:#EF4444;color:#fff;font-weight:600">
                Batalkan Pengiriman
              </button>
            </div>
          </div>
          <!-- Bar Progres Pengiriman -->
          <div id="wa-queue-progress-bar-wrap" style="display:none;margin-top:10px">
            <div style="background:#e2e8f0;border-radius:999px;height:9px;overflow:hidden;width:100%">
              <div id="wa-queue-progress-bar" style="background:#2563eb;height:100%;width:0%;transition:width .3s ease"></div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-top:5px" class="muted">
              <span id="wa-queue-progress-status">Mengirim pesan dengan jeda anti-banned...</span>
              <span id="wa-queue-progress-count" style="font-weight:600">0 / 0</span>
            </div>
          </div>
        </div>
      </div>
      <div class="clay-card mb">
        <div class="row" style="align-items:center">
          <div class="section-title" style="margin:0">Log WhatsApp</div>
          <button class="clay-btn ghost" id="btn-wa-log-refresh" style="margin-left:auto">Muat Ulang</button>
        </div>
        <div class="muted" style="font-size:12px;margin:6px 0 10px">
          Riwayat pengiriman WA (terakhir 100, auto-refresh 5 detik). Status: <b style="color:var(--success)">queued</b> = masuk antrian bridge,
          <b style="color:var(--warn)">skipped</b> = dilewati (lihat detail), <b style="color:var(--danger)">error</b> = gagal (lihat detail).
        </div>
        <div id="wa-log" style="font-size:12px;max-height:280px;overflow:auto"></div>
      </div>
      </div>
      <div data-set-panel="akun" style="display:none">
      <div class="clay-card mb">
        <div class="section-title">Akun Admin</div>
        <div class="row" style="justify-content:space-between;padding:6px 0"><span class="muted">Username</span><b>${UI.esc(_akun.username)}</b></div>
        <div class="row" style="justify-content:space-between;padding:6px 0"><span class="muted">Peran</span><b>Admin</b></div>
        <div class="row" style="justify-content:space-between;padding:6px 0"><span class="muted">Password</span><b>••••••••</b></div>
        <div class="row mt">
          <button class="clay-btn secondary" id="btn-ganti-pass-admin">Ganti Password Admin</button>
        </div>
        <div class="muted" style="font-size:12px;margin-top:8px">Tombol yang sama juga ada di kotak user pada sidebar.</div>
      </div>
      <div class="clay-card mb" ${Store.hasFeature('liveMonitor') ? '' : 'style="display:none"'}>
        <div class="row center" style="justify-content:space-between;align-items:center">
          <div class="section-title" style="margin:0">Akun Pengawas (Supervisor)</div>
          <button class="clay-btn sm primary" id="btn-tambah-pengawas" type="button">+ Tambah Pengawas</button>
        </div>
        <div class="muted" style="font-size:12px;margin:6px 0 12px">
          Akun pengawas memiliki hak akses pantau khusus (Live Monitor, Dashboard, Rekap Kehadiran, Rekap Setoran, Absensi Ustadz, dan Laporan).
        </div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Username</th><th>Peran</th><th>Aksi</th></tr></thead>
          <tbody id="list-pengawas"></tbody>
        </table></div>
      </div>
      <div class="clay-card">
        <div class="row" style="align-items:center">
          <div class="section-title" style="margin:0">Data</div>
          <div class="row" style="margin-left:auto">
            <button class="clay-btn ghost" id="btn-backup"> Backup Database</button>
            <button class="clay-btn secondary" id="btn-migrate-kajian">Pindah Nilai Mapel</button>
            <button class="clay-btn ghost" id="btn-rollback-kajian">Batalkan Pindah Terakhir</button>
            <button class="clay-btn danger" id="btn-reset">Reset Data Demo</button>
          </div>
        </div>
      </div>
      </div>
      <div class="clay-card" style="margin-top:16px">
        <div class="row" style="align-items:center">
          <span class="muted" style="font-size:13px">Perubahan pada tab mana pun ikut disimpan saat tombol ditekan. Tab <b>Kelas &amp; Tingkat</b> langsung tersimpan sendiri.</span>
          <button class="clay-btn primary" id="btn-save" style="margin-left:auto">Simpan Pengaturan</button>
        </div>
      </div>`;
    /* Tab: Kelas & Tingkat ------------------------------------------------
       Tingkat dan kelas menyimpan datanya sendiri (bukan lewat tombol Simpan
       di bawah), karena kelas juga dipakai form Santri dan penugasan Ta'lim:
       perubahan harus langsung berlaku tanpa menunggu tab lain disimpan. */
    let ktTingkatAktif = Store.tingkatOptions()[0] || '';
    function renderKelasTingkat() {
      const tingkatList = Store.tingkatOptions();
      if (!tingkatList.includes(ktTingkatAktif)) ktTingkatAktif = tingkatList[0] || '';

      document.getElementById('kt-tingkat-list').innerHTML = tingkatList.length
        ? tingkatList.map(t => `<tr>
            <td><b>${UI.esc(t)}</b></td>
            <td>${Store.kelasOptions(t).length} kelas</td>
            <td><button class="clay-btn sm danger" type="button" data-kt-del-tingkat="${UI.esc(t)}">Hapus</button></td>
          </tr>`).join('')
        : '<tr><td colspan="3"><div class="empty">Belum ada tingkat.</div></td></tr>';

      const select = document.getElementById('kt-tingkat');
      select.innerHTML = UI.optionsFromList(tingkatList.map(t => ({ v: t, l: t })), 'v', 'l', ktTingkatAktif);

      const kelasList = ktTingkatAktif ? Store.kelasOptions(ktTingkatAktif) : [];
      const ustadzOpts = (Store.get().ustadz || []).filter(u => u && u.status !== 'Nonaktif')
        .slice().sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
      const murobbiSelect = (kelas, currentId) => `<select class="clay-select" data-kt-murobbi="${UI.esc(kelas)}">
        <option value="">Belum ditugaskan</option>
        ${UI.optionsFromList(ustadzOpts.map(u => ({ v: u.id, l: u.nama })), 'v', 'l', currentId)}
      </select>`;
      document.getElementById('kt-kelas-list').innerHTML = kelasList.length
        ? kelasList.map(k => {
            const santris = Store.jumlahSantriKelas(ktTingkatAktif, k);
            const talim = Store.kelasDipakaiDiTalim(ktTingkatAktif, k);
            const murobbiId = (Store.murobbiKelasMap()[Store.talimClassKey(ktTingkatAktif, k)] || '');
            return `<tr>
              <td><b>Kelas ${UI.esc(k)}</b></td>
              <td>${santris} santri</td>
              <td>${talim ? '<span class="badge green">Dipakai</span>' : '<span class="muted">-</span>'}</td>
              <td>${murobbiSelect(k, murobbiId)}</td>
              <td><button class="clay-btn sm danger" type="button" data-kt-del-kelas="${UI.esc(k)}">Hapus</button></td>
            </tr>`;
          }).join('')
        : `<tr><td colspan="5"><div class="empty">Belum ada kelas di tingkat ini.</div></td></tr>`;

      document.getElementById('kt-add-kelas').disabled = !ktTingkatAktif;
      document.querySelectorAll('[data-kt-del-tingkat]').forEach(button => button.onclick = () => {
        const target = button.dataset.ktDelTingkat;
        // Hapus tingkat ikut memeriksa dampaknya, karena kelasnya masih bisa
        // tercatat pada penugasan Ta'lim atau jurnal lama.
        const kelas = Store.kelasOptions(target);
        const terpakai = kelas.filter(k => Store.kelasDipakaiDiTalim(target, k));
        const jumlahSantri = kelas.map(k => Store.jumlahSantriKelas(target, k)).reduce((a, b) => a + b, 0);
        const catatan = [];
        if (terpakai.length) catatan.push(`${terpakai.length} kelas masih dipakai penugasan Ta’lim`);
        if (jumlahSantri) catatan.push(`${jumlahSantri} santri`);
        const murobbiCount = Object.keys(Store.murobbiKelasMap()).filter(key => key.startsWith(target + '|')).length;
        if (murobbiCount) catatan.push(`${murobbiCount} penugasan murobbi`);
        UI.confirmDialog('Hapus Tingkat', `Hapus tingkat ${target} beserta ${kelas.length} kelasnya?`
          + (catatan.length ? ' Catatan: ' + catatan.join(', ') + '. Data riwayat tidak dihapus.' : ''), () => {
            Store.hapusTingkat(target);
            renderKelasTingkat();
            UI.toast('Tingkat dihapus', 'success');
          });
      });
      document.querySelectorAll('[data-kt-del-kelas]').forEach(button => button.onclick = () => {
        const target = button.dataset.ktDelKelas;
        const santris = Store.jumlahSantriKelas(ktTingkatAktif, target);
        const talim = Store.kelasDipakaiDiTalim(ktTingkatAktif, target);
        const murobbi = Store.murobbiUntukKelas(ktTingkatAktif, target);
        const catatan = [];
        if (santris) catatan.push(`${santris} santri`);
        if (talim) catatan.push('masih dipakai penugasan Ta’lim');
        if (murobbi) catatan.push('murobbi: ' + murobbi.nama);
        UI.confirmDialog('Hapus Kelas', `Hapus Kelas ${target} dari tingkat ${ktTingkatAktif}?`
          + (catatan.length ? ' Catatan: ' + catatan.join(', ') + '. Data riwayat tidak dihapus.' : ''), () => {
            Store.hapusKelas(ktTingkatAktif, target);
            renderKelasTingkat();
            UI.toast('Kelas dihapus', 'success');
          });
      });
      document.querySelectorAll('[data-kt-murobbi]').forEach(selectEl => selectEl.onchange = () => {
        const hasil = Store.simpanMurobbiKelas(ktTingkatAktif, selectEl.dataset.ktMurobbi, selectEl.value);
        if (!hasil.ok) { UI.toast(hasil.msg, 'error'); renderKelasTingkat(); return; }
        UI.toast(selectEl.value ? 'Murobbi ditetapkan' : 'Penugasan murobbi dihapus', 'success');
      });
    }
    document.getElementById('kt-add-tingkat').onclick = () => {
      const input = document.getElementById('kt-tingkat-nama');
      const hasil = Store.simpanTingkat(input.value);
      if (!hasil.ok) { UI.toast(hasil.msg, 'error'); return; }
      ktTingkatAktif = input.value.trim();
      input.value = '';
      renderKelasTingkat();
      UI.toast('Tingkat ditambahkan', 'success');
    };
    document.getElementById('kt-add-kelas').onclick = () => {
      const input = document.getElementById('kt-kelas-nama');
      const hasil = Store.simpanKelas(ktTingkatAktif, input.value);
      if (!hasil.ok) { UI.toast(hasil.msg, 'error'); return; }
      input.value = '';
      renderKelasTingkat();
      UI.toast('Kelas ditambahkan', 'success');
    };
    document.getElementById('kt-tingkat').onchange = event => {
      ktTingkatAktif = event.target.value;
      renderKelasTingkat();
    };
    document.getElementById('kt-tingkat-nama').onkeydown = event => {
      if (event.key === 'Enter') { event.preventDefault(); document.getElementById('kt-add-tingkat').click(); }
    };
    document.getElementById('kt-kelas-nama').onkeydown = event => {
      if (event.key === 'Enter') { event.preventDefault(); document.getElementById('kt-add-kelas').click(); }
    };
    renderKelasTingkat();

    [
      ['s-laporan-kehadiran', 'Sertakan Kehadiran', 'Sembunyikan Kehadiran'],
      ['s-raport-kehadiran', 'Sertakan Kehadiran', 'Sembunyikan Kehadiran']
    ].forEach(([id, onText, offText]) => {
      const el = document.getElementById(id);
      if (el) el.onclick = function() {
        this.classList.toggle('on');
        const on = this.classList.contains('on');
        const label = document.getElementById(id + '-label');
        if (label) label.textContent = on ? onText : offText;
      };
    });

    document.getElementById('s-wa-auto').onclick = function() {
      this.classList.toggle('on');
      const on = this.classList.contains('on');
      const label = document.getElementById('s-wa-auto-label');
      if (label) label.textContent = on ? 'WhatsApp Aktif: Aktif' : 'WhatsApp Aktif: Nonaktif';
    };

    ['s-wa-setoran', 's-wa-harian', 's-wa-mingguan', 's-wa-bulanan'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.onclick = function() {
        this.classList.toggle('on');
        const on = this.classList.contains('on');
        const label = document.getElementById(id + '-label');
        const key = id.replace('s-wa-', '');
        if (label) {
          if (key === 'setoran') label.textContent = on ? 'Saat Setoran: Aktif' : 'Saat Setoran: Nonaktif';
          else if (key === 'harian') label.textContent = on ? 'Rekap Harian: Aktif' : 'Rekap Harian: Nonaktif';
          else if (key === 'mingguan') label.textContent = on ? 'Rekap Mingguan (Sabtu): Aktif' : 'Rekap Mingguan (Sabtu): Nonaktif';
          else if (key === 'bulanan') label.textContent = on ? 'Rekap Bulanan (Tgl 1): Aktif' : 'Rekap Bulanan (Tgl 1): Nonaktif';
        }
      };
    });

    const contentLabels = {
      kehadiran: 'Kehadiran / Absensi',
      rincianSesi: 'Rincian Sesi Kehadiran',
      hafalan: 'Capaian & Hafalan',
      jumlahSetoran: 'Jumlah Setoran',
      nilai: 'Nilai Setoran',
      catatan: 'Catatan Ustadz'
    };
    ['kehadiran', 'rincianSesi', 'hafalan', 'jumlahSetoran', 'nilai', 'catatan'].forEach(key => {
      const el = document.getElementById('s-wa-c-' + key);
      if (el) el.onclick = function() {
        this.classList.toggle('on');
        const on = this.classList.contains('on');
        const label = document.getElementById('s-wa-c-' + key + '-label');
        if (label) label.textContent = `${contentLabels[key]}: ${on ? 'Aktif' : 'Nonaktif'}`;
      };
    });

    /* Tab: semua panel tetap berada di DOM supaya nilai yang belum disimpan
       tidak hilang saat berpindah tab, dan satu tombol Simpan tetap bisa
       membaca seluruh field. */
    let waTimer = null;
    function stopWaTimer() {
      if (!waTimer) return;
      clearInterval(waTimer);
      waTimer = null;
    }
    function startWaTimer() {
      if (waTimer) return;
      waTimer = setInterval(() => {
        if (!document.getElementById('wa-log')) { stopWaTimer(); return; }
        renderWaLog();
      }, 5000);
    }
    function showTab(tab) {
      document.querySelectorAll('#set-tab-bar [data-set-tab]').forEach(b => b.classList.toggle('active', b.dataset.setTab === tab));
      document.querySelectorAll('[data-set-panel]').forEach(p => { p.style.display = p.dataset.setPanel === tab ? '' : 'none'; });
      // Log WhatsApp hanya perlu berjalan saat tabnya sedang dilihat.
      if (tab === 'wa') { renderWaLog(); startWaTimer(); } else stopWaTimer();
      if (tab === 'akun') renderPengawasAccounts();
    }
    document.querySelectorAll('#set-tab-bar [data-set-tab]').forEach(b => b.onclick = () => showTab(b.dataset.setTab));

    function renderPengawasAccounts() {
      const pengawasUsers = (db.users || []).filter(u => u.role === 'pengawas');
      const tbody = document.getElementById('list-pengawas');
      if (!tbody) return;
      tbody.innerHTML = pengawasUsers.length
        ? pengawasUsers.map(u => `
            <tr>
              <td><b>${UI.esc(u.username)}</b></td>
              <td><span class="badge blue">Pengawas</span></td>
              <td>
                <div class="row" style="gap:6px">
                  <button class="clay-btn sm ghost" data-reset-pengawas="${u.id}">Reset Password</button>
                  <button class="clay-btn sm danger" data-del-pengawas="${u.id}">Hapus</button>
                </div>
              </td>
            </tr>
          `).join('')
        : '<tr><td colspan="3" class="center"><div class="empty">Belum ada akun pengawas. Klik "+ Tambah Pengawas" untuk membuat.</div></td></tr>';

      document.querySelectorAll('[data-reset-pengawas]').forEach(btn => {
        btn.onclick = () => {
          const uId = btn.dataset.resetPengawas;
          const uObj = db.users.find(x => x.id === uId);
          if (!uObj) return;
          UI.openModal({
            title: 'Reset Password Pengawas: ' + uObj.username,
            bodyHTML: `
              <div class="field">
                <label class="field-label">Password Baru</label>
                <input type="password" class="clay-input" id="reset-p-pass" placeholder="Minimal 6 karakter" value="12345678">
              </div>
            `,
            actions: [
              { label: 'Batal', role: 'cancel' },
              { label: 'Simpan', role: 'primary', onClick: async (modal) => {
                const pass = modal.querySelector('#reset-p-pass').value;
                if (!pass || pass.length < 6) { UI.toast('Password minimal 6 karakter', 'error'); return; }
                uObj.password = pass;
                await Store.save();
                UI.closeModal();
                UI.toast('Password pengawas berhasil diubah', 'success');
              }}
            ]
          });
        };
      });

      document.querySelectorAll('[data-del-pengawas]').forEach(btn => {
        btn.onclick = () => {
          const uId = btn.dataset.delPengawas;
          const uObj = db.users.find(x => x.id === uId);
          if (!uObj) return;
          UI.confirmDialog('Hapus Akun Pengawas', `Yakin ingin menghapus akun pengawas <b>${UI.esc(uObj.username)}</b>?`, async () => {
            db.users = db.users.filter(x => x.id !== uId);
            await Store.save();
            UI.toast('Akun pengawas dihapus', 'info');
            renderPengawasAccounts();
          });
        };
      });
    }

    const btnAddPengawas = document.getElementById('btn-tambah-pengawas');
    if (btnAddPengawas) {
      btnAddPengawas.onclick = () => {
        UI.openModal({
          title: 'Tambah Akun Pengawas',
          bodyHTML: `
            <div class="field">
              <label class="field-label">Username</label>
              <input class="clay-input" id="new-p-user" placeholder="Contoh: pengawas1" autocomplete="off">
            </div>
            <div class="field mt">
              <label class="field-label">Password</label>
              <input type="password" class="clay-input" id="new-p-pass" placeholder="Minimal 6 karakter" value="12345678">
            </div>
          `,
          actions: [
            { label: 'Batal', role: 'cancel' },
            { label: 'Buat Akun', role: 'primary', onClick: async (modal) => {
              const uName = modal.querySelector('#new-p-user').value.trim();
              const uPass = modal.querySelector('#new-p-pass').value;
              if (!uName) { UI.toast('Username wajib diisi', 'error'); return; }
              if (!uPass || uPass.length < 6) { UI.toast('Password minimal 6 karakter', 'error'); return; }
              if (db.users.some(x => x.username.toLowerCase() === uName.toLowerCase())) {
                UI.toast('Username sudah digunakan', 'error'); return;
              }
              db.users.push({
                id: Store.uid('usr'),
                username: uName,
                password: uPass,
                role: 'pengawas',
                refId: null
              });
              await Store.save();
              UI.closeModal();
              UI.toast('Akun pengawas berhasil dibuat', 'success');
              renderPengawasAccounts();
            }}
          ]
        });
      };
    }

    document.getElementById('btn-ganti-pass-admin').onclick = () => Shared.gantiPassModal();

    // Notifikasi & PWA in Settings
    const btnSetReqNotif = document.getElementById('btn-set-request-notif');
    if (btnSetReqNotif) {
      btnSetReqNotif.onclick = async () => {
        if (typeof PWA !== 'undefined') {
          await PWA.requestNotificationPermission();
          const permStatus = document.getElementById('pwa-perm-status');
          if (permStatus) {
            permStatus.innerHTML = PWA.getNotificationPermission() === 'granted'
              ? '<span class="badge green">Diizinkan</span>'
              : '<span class="badge warn">Belum Diizinkan</span>';
          }
        }
      };
    }
    const btnSetTestNotif = document.getElementById('btn-set-test-notif');
    if (btnSetTestNotif) {
      btnSetTestNotif.onclick = () => {
        if (typeof PWA !== 'undefined') PWA.testNotification();
      };
    }
    const btnSetInstallPwa = document.getElementById('btn-set-install-pwa');
    if (btnSetInstallPwa) {
      btnSetInstallPwa.onclick = () => {
        if (typeof PWA !== 'undefined') PWA.promptInstall();
      };
    }

    showTab('lembaga');

    document.getElementById('s-logo-upload').onchange = function(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target.result;
        document.getElementById('s-logo-preview').innerHTML = `<img src="${UI.esc(dataUrl)}" style="max-width:100%;max-height:100%">`;
        _logoData = dataUrl;
        setFavicon(dataUrl);
      };
      reader.readAsDataURL(file);
    };
    let _logoData = s.logo || '';
    let _ttdPimpinanData = UI.safeUrl(s.ttdPimpinan) || '';
    let _capLembagaData = UI.safeUrl(s.capLembaga) || '';
    const bindSetImageUpload = (inpId, prevId, delId, maxW, maxH, emptyTxt, setter) => {
      const inp = document.getElementById(inpId);
      const prev = document.getElementById(prevId);
      const del = document.getElementById(delId);
      if (inp) inp.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const url = await UI.readImageDataUrl(file, maxW, maxH);
          setter(url);
          if (prev) prev.innerHTML = `<img src="${UI.esc(url)}" style="max-width:95%;max-height:54px;object-fit:contain">`;
        } catch (err) { UI.toast(err.message, 'error'); }
      };
      if (del) del.onclick = () => {
        setter('');
        if (prev) prev.innerHTML = `<span class="muted" style="font-size:11px">${emptyTxt}</span>`;
      };
    };
    bindSetImageUpload('s-ttd-pimpinan-upload', 's-ttd-pimpinan-preview', 's-ttd-pimpinan-del', 420, 180, 'Belum ada TTD', v => { _ttdPimpinanData = v; });
    bindSetImageUpload('s-cap-upload', 's-cap-preview', 's-cap-del', 280, 280, 'Belum ada Cap', v => { _capLembagaData = v; });

    let draftSesi = Store.sesiConfig().map(x => Object.assign({}, x));
    function renderSesiRows() {
      const tbody = document.getElementById('set-sesi-body');
      if (!tbody) return;
      tbody.innerHTML = draftSesi.map((item, idx) => `
        <tr data-sesi-idx="${idx}">
          <td><input class="clay-input sm sesi-nama" value="${UI.esc(item.nama)}" placeholder="Contoh: Subuh / Pagi" style="margin:0"></td>
          <td><input class="clay-input sm sesi-mulai" type="time" value="${UI.esc(item.jamMulai)}" style="margin:0"></td>
          <td><input class="clay-input sm sesi-selesai" type="time" value="${UI.esc(item.jamSelesai)}" style="margin:0"></td>
          <td class="center"><button class="clay-btn sm danger" type="button" data-del-sesi="${idx}">Hapus</button></td>
        </tr>`).join('');
      tbody.querySelectorAll('tr').forEach(tr => {
        const idx = Number(tr.dataset.sesiIdx);
        tr.querySelector('.sesi-nama').oninput = e => { draftSesi[idx].nama = e.target.value; };
        tr.querySelector('.sesi-mulai').oninput = e => { draftSesi[idx].jamMulai = e.target.value; };
        tr.querySelector('.sesi-selesai').oninput = e => { draftSesi[idx].jamSelesai = e.target.value; };
      });
      tbody.querySelectorAll('[data-del-sesi]').forEach(btn => {
        btn.onclick = () => {
          if (draftSesi.length <= 1) {
            UI.toast('Minimal harus ada 1 sesi pertemuan', 'error');
            return;
          }
          draftSesi.splice(Number(btn.dataset.delSesi), 1);
          renderSesiRows();
        };
      });
    }
    renderSesiRows();
    const btnAddSesi = document.getElementById('btn-add-sesi');
    if (btnAddSesi) {
      btnAddSesi.onclick = () => {
        draftSesi.push({ nama: '', jamMulai: '07:00', jamSelesai: '08:30' });
        renderSesiRows();
        const inputs = document.querySelectorAll('#set-sesi-body .sesi-nama');
        if (inputs.length) inputs[inputs.length - 1].focus();
      };
    }

    document.getElementById('btn-save').onclick = () => {
      const cleanedSesi = [];
      const seenSesi = new Set();
      for (const it of draftSesi) {
        const nama = String(it.nama || '').trim();
        if (!nama) { UI.toast('Nama sesi pertemuan tidak boleh kosong', 'error'); return; }
        if (Store.isTalimSesi(nama)) {
          UI.toast('Nama "Kajian" sudah dipakai modul Kajian', 'error');
          return;
        }
        const key = nama.toLowerCase();
        if (seenSesi.has(key)) { UI.toast(`Nama sesi "${nama}" duplikat`, 'error'); return; }
        seenSesi.add(key);
        cleanedSesi.push({
          nama,
          jamMulai: /^\d{2}:\d{2}$/.test(it.jamMulai || '') ? it.jamMulai : '07:00',
          jamSelesai: /^\d{2}:\d{2}$/.test(it.jamSelesai || '') ? it.jamSelesai : '08:00'
        });
      }
      if (!cleanedSesi.length) { UI.toast('Minimal harus ada 1 sesi pertemuan', 'error'); return; }

      const db = Store.get();
      db.settings.sesiHalaqah = cleanedSesi;
      db.settings.namaLembaga = document.getElementById('s-nama').value.trim();
      db.settings.namaLembagaArab = (document.getElementById('s-nama-arab')?.value || '').trim();
      db.settings.alamat = document.getElementById('s-alamat').value.trim();
      db.settings.alamatArab = (document.getElementById('s-alamat-arab')?.value || '').trim();
      db.settings.kota = (document.getElementById('s-kota')?.value || '').trim();
      db.settings.kotaArab = (document.getElementById('s-kota-arab')?.value || '').trim();
      db.settings.jabatanPimpinan = (document.getElementById('s-jabatan-pimpinan')?.value || '').trim() || 'Mudir / Kepala Lembaga';
      db.settings.jabatanPimpinanArab = (document.getElementById('s-jabatan-pimpinan-arab')?.value || '').trim();
      db.settings.namaPimpinan = (document.getElementById('s-nama-pimpinan')?.value || '').trim();
      db.settings.namaPimpinanArab = (document.getElementById('s-nama-pimpinan-arab')?.value || '').trim();
      const psbJudulEl = document.getElementById('s-psb-judul');
      if (psbJudulEl) db.settings.psbJudul = psbJudulEl.value.trim();
      const psbUrlEl = document.getElementById('s-psb-url');
      if (psbUrlEl) db.settings.psbSourceUrl = psbUrlEl.value.trim();
      const rpModelEl = document.getElementById('s-raport-model');
      if (rpModelEl) db.settings.raportModel = ['model1', 'model2', 'model3'].includes(rpModelEl.value) ? rpModelEl.value : 'model1';
      const rpPaperEl = document.getElementById('s-raport-paper');
      if (rpPaperEl) db.settings.raportPaper = String(rpPaperEl.value || '').toUpperCase() === 'F4' ? 'F4' : 'A4';
      const readMm = (id) => { const n = Number(document.getElementById(id)?.value); return Number.isFinite(n) ? Math.max(2, Math.min(35, Math.round(n))) : 10; };
      if (document.getElementById('s-rp-margin-top')) {
        db.settings.raportMargin = {
          top: readMm('s-rp-margin-top'),
          right: readMm('s-rp-margin-right'),
          bottom: readMm('s-rp-margin-bottom'),
          left: readMm('s-rp-margin-left')
        };
      }
      db.settings.tahunAjaran = document.getElementById('s-thn').value.trim();
      db.settings.semester = document.getElementById('s-sem').value;
      db.settings.standarPenilaian = document.getElementById('s-standar').value.trim();
      db.settings.jamBelajar = document.getElementById('s-jam').value.trim();
      db.settings.defaultPasswordFormat = document.getElementById('s-pass').value.trim() || '12345678';
      db.settings.setoranMulti = document.getElementById('s-setoran-multi').classList.contains('on');
      [
        ['s-laporan-kehadiran', 'laporanSertakanKehadiran'],
        ['s-raport-kehadiran', 'raportSertakanKehadiran']
      ].forEach(([id, key]) => {
        const el = document.getElementById(id);
        if (el) db.settings[key] = el.classList.contains('on');
      });
      db.settings.notifActive = document.getElementById('s-notif-active').classList.contains('on');
      db.settings.notifWali = document.getElementById('s-notif-wali').classList.contains('on');
      db.settings.notifUstadz = document.getElementById('s-notif-ustadz').classList.contains('on');
      db.settings.notifMaxPerDay = parseInt(document.getElementById('s-notif-max').value) || 3;
      db.settings.notifAbsensiWali = document.getElementById('s-notif-absensi-wali').classList.contains('on');
      db.settings.notifAbsensiPeriode = document.getElementById('s-notif-absensi-periode').value;
      db.settings.waBridgeUrl = document.getElementById('s-wa-url').value.trim();
      db.settings.waBridgeKey = document.getElementById('s-wa-key').value.trim();
      db.settings.waAuto = document.getElementById('s-wa-auto').classList.contains('on');
      // Pemicu WA baru (bisa lebih dari satu)
      if (!db.settings.waAutoTrigger || typeof db.settings.waAutoTrigger !== 'object') db.settings.waAutoTrigger = {};
      ['setoran', 'harian', 'mingguan', 'bulanan'].forEach(key => {
        const el = document.getElementById('s-wa-' + key);
        if (el) db.settings.waAutoTrigger[key] = el.classList.contains('on');
      });
      if (!db.settings.waReportContent || typeof db.settings.waReportContent !== 'object') db.settings.waReportContent = {};
      ['kehadiran', 'rincianSesi', 'hafalan', 'jumlahSetoran', 'nilai', 'catatan'].forEach(key => {
        const el = document.getElementById('s-wa-c-' + key);
        if (el) db.settings.waReportContent[key] = el.classList.contains('on');
      });
      const jamWa = document.getElementById('s-wa-jam');
      if (jamWa) db.settings.waAutoJam = jamWa.value || '07:00';
      db.settings.logo = _logoData || '';
      db.settings.ttdPimpinan = _ttdPimpinanData || '';
      db.settings.capLembaga = _capLembagaData || '';
      Store.save(); Store.log('Update settings'); UI.toast('Settings tersimpan', 'success');
    };
    const btnPsbCopy = document.getElementById('btn-psb-copy');
    if (btnPsbCopy) btnPsbCopy.onclick = async () => {
      const link = new URL('psb.html', window.location.href).href;
      try { await navigator.clipboard.writeText(link); UI.toast('Link monitoring PSB disalin ✓', 'success'); }
      catch (_) { UI.toast('Link: ' + link, 'info'); }
    };
    const btnPsbImport = document.getElementById('btn-psb-import');
    if (btnPsbImport) btnPsbImport.onclick = () => {
      const modal = UI.openModal({
        title: 'Import Data Pendaftar PSB (CSV)',
        sub: 'Data akan ditampilkan secara read-only di halaman publik psb.html',
        bodyHTML: `
          <div class="muted" style="font-size:12px;margin-bottom:8px">Gunakan header kolom seperti: <b>No Daftar, Tanggal Daftar, Nama, JK (L/P), Jenjang, Program, Asal Sekolah, Alamat, Status</b>.</div>
          <input class="clay-input" id="psb-imp-file" type="file" accept=".csv,.tsv,.txt,text/csv">
          <textarea class="clay-textarea mt" id="psb-imp-raw" rows="7" placeholder="No Daftar,Tanggal Daftar,Nama,JK,Jenjang,Program,Asal Sekolah,Alamat,Status&#10;PSB-001,2027-01-02,Ahmad Fauzan,L,SMP,Tahfidz Reguler,SDIT Harapan,Sleman,Terverifikasi"></textarea>`,
        actions: [
          { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
          { label: 'Import & Tampilkan', cls: 'primary', onClick: async (m, c) => {
            const raw = m.querySelector('#psb-imp-raw').value.trim();
            const parsed = parseImportRows(raw);
            if (parsed.length < 2) { UI.toast('Tempel minimal header dan 1 baris data pendaftar', 'error'); return; }
            const headers = parsed[0].map(h => h.trim());
            const rows = parsed.slice(1).map(cols => {
              const obj = {};
              headers.forEach((h, i) => { if (h) obj[h] = (cols[i] || '').trim(); });
              return obj;
            }).filter(r => Object.values(r).some(Boolean));
            const res = await Store.api('psb_import', { method: 'POST', body: { mode: 'replace', rows } });
            if (res && res.ok) {
              UI.toast(`${res.count} pendaftar PSB diimport ✓`, 'success');
              c();
            }
          } }
        ]
      });
      modal.modal.querySelector('#psb-imp-file').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        modal.modal.querySelector('#psb-imp-raw').value = await f.text();
      };
    };
    document.getElementById('btn-backup').onclick = () => {
      const data = JSON.stringify(Store.get());
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'tahfidzku_backup_' + Store.todayStr() + '.json'; a.click();
      URL.revokeObjectURL(url);
      Store.addNotif(Store.getSession().userId, 'admin', 'Backup database dilakukan');
      UI.toast('Backup berhasil', 'success');
    };
    document.getElementById('btn-migrate-kajian').onclick = () => {
      const mapels = Store.talimMapel();
      if (!mapels.length) {
        UI.toast('Belum ada mapel Kajian', 'error');
        return;
      }
      const taList = [...new Set([...(db.tahunAjaran || []), ...((db.settings && db.settings.tahunAjaranList) || []), '2025/2026', '2026/2027'])].filter(Boolean);
      const semList = [...new Set([...(db.semester || []), 'Ganjil', 'Genap'])].filter(Boolean);

      const modal = UI.openModal({
        title: 'Pindah Nilai Mapel Kajian',
        sub: 'Pindahkan satu mapel dari satu periode ke periode lain',
        cls: 'modal-md',
        bodyHTML: `
          <div class="muted" style="font-size:12.5px;margin-bottom:10px">
            Aksi ini hanya memindahkan nilai dan capaian satu mapel. Data mapel lain pada record raport tetap tidak berubah.
          </div>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <div style="flex:1;min-width:150px">${UI.field('Mapel', `<select class="clay-select" id="mig-mapel">${UI.optionsFromList(mapels, 'id', 'nama', mapels[0]?.id)}</select>`)}</div>
            <div style="flex:1;min-width:130px">${UI.field('Semester', `<select class="clay-select" id="mig-sem">${UI.optionsFromList(semList.map(v => ({ v, l: v })), 'v', 'l', db.settings?.semester || 'Ganjil')}</select>`)}</div>
          </div>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <div style="flex:1;min-width:150px">${UI.field('Tahun Asal', `<select class="clay-select" id="mig-from">${UI.optionsFromList(taList.map(v => ({ v, l: v })), 'v', 'l', '2025/2026')}</select>`)}</div>
            <div style="flex:1;min-width:150px">${UI.field('Tahun Tujuan', `<select class="clay-select" id="mig-to">${UI.optionsFromList(taList.map(v => ({ v, l: v })), 'v', 'l', '2026/2027')}</select>`)}</div>
          </div>
          <div class="clay-card pad-sm" id="mig-preview" style="margin-top:10px">
            <div class="muted">Pilih data, lalu jalankan pratinjau.</div>
          </div>
        `,
        actions: [
          { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
          { label: 'Pratinjau', cls: 'secondary', onClick: (m, c) => {
            try {
              const preview = Store.previewKajianMapelMigration({
                fromTa: m.querySelector('#mig-from').value,
                toTa: m.querySelector('#mig-to').value,
                semester: m.querySelector('#mig-sem').value,
                mapelId: m.querySelector('#mig-mapel').value
              });
              const previewEl = m.querySelector('#mig-preview');
              if (!preview.count) {
                previewEl.innerHTML = '<div class="muted">Tidak ada nilai mapel pada periode asal.</div>';
              } else if (preview.conflictCount) {
                previewEl.innerHTML = `<div style="color:#b91c1c;font-weight:700">${preview.conflictCount} dari ${preview.count} santri sudah memiliki nilai mapel ini pada tujuan.</div><div class="muted" style="margin-top:6px">Proses dihentikan agar tidak menimpa: ${UI.esc(preview.conflicts.slice(0, 8).join(', '))}${preview.conflicts.length > 8 ? '...' : ''}</div>`;
              } else {
                previewEl.innerHTML = `<div style="color:#16a34a;font-weight:700">${preview.count} record siap dipindahkan.</div><div class="muted" style="margin-top:6px">Tidak ditemukan konflik pada periode tujuan.</div>`;
              }
            } catch (e) {
              m.querySelector('#mig-preview').innerHTML = `<div style="color:#b91c1c">${UI.esc(e.message || 'Gagal membuat pratinjau')}</div>`;
            }
          } },
          { label: 'Pindahkan Sekarang', cls: 'primary', onClick: async (m, c) => {
            let preview;
            try {
              preview = Store.previewKajianMapelMigration({
                fromTa: m.querySelector('#mig-from').value,
                toTa: m.querySelector('#mig-to').value,
                semester: m.querySelector('#mig-sem').value,
                mapelId: m.querySelector('#mig-mapel').value
              });
            } catch (e) {
              UI.toast(e.message || 'Pilihan perpindahan tidak valid', 'error');
              return;
            }
            if (!preview.count) { UI.toast('Tidak ada nilai mapel pada periode asal', 'error'); return; }
            if (preview.conflictCount) { UI.toast(`Ada ${preview.conflictCount} konflik pada periode tujuan`, 'error'); return; }

            const mapel = Store.findTalimMapel(m.querySelector('#mig-mapel').value);
            UI.confirmDialog(
              'Pindahkan Nilai Mapel',
              `Pindahkan ${preview.count} nilai <b>${UI.esc(mapel?.nama || 'mapel')}</b> dari <b>${UI.esc(m.querySelector('#mig-from').value)}</b> ke <b>${UI.esc(m.querySelector('#mig-to').value)}</b> semester <b>${UI.esc(m.querySelector('#mig-sem').value)}</b>? Backup database akan diunduh sebelum proses.`,
              async () => {
                const data = JSON.stringify(Store.get());
                const blob = new Blob([data], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'tahfidzku_backup_before_kajian_migration_' + Store.todayStr() + '.json';
                a.click();
                URL.revokeObjectURL(url);

                try {
                  const result = await Store.migrateKajianMapel({
                    fromTa: m.querySelector('#mig-from').value,
                    toTa: m.querySelector('#mig-to').value,
                    semester: m.querySelector('#mig-sem').value,
                    mapelId: m.querySelector('#mig-mapel').value
                  });
                  c();
                  UI.toast(`${result.count} nilai mapel berhasil dipindahkan`, 'success');
                  App.start();
                } catch (e) {
                  UI.toast(e.message || 'Perpindahan gagal', 'error');
                }
              }
            );
          } }
        ]
      });
    };
    document.getElementById('btn-rollback-kajian').onclick = () => {
      UI.confirmDialog('Batalkan Pindah Nilai', 'Kembalikan seluruh record raport dan tahun ajaran aktif ke keadaan sebelum perpindahan terakhir?', async () => {
        try {
          await Store.rollbackLastKajianMigration();
          UI.toast('Perpindahan terakhir berhasil dibatalkan', 'success');
          App.start();
        } catch (e) {
          UI.toast(e.message || 'Rollback gagal', 'error');
        }
      });
    };
    document.getElementById('btn-reset').onclick = () => {
      UI.confirmDialog('Reset Data', 'Seluruh data akan dikembalikan ke demo awal.', () => {
        Store.reset(); UI.toast('Data direset', 'info'); App.start();
      });
    };

    const waStatusEl = document.getElementById('wa-status');
    const waUrlEl = document.getElementById('s-wa-url');
    const waKeyEl = document.getElementById('s-wa-key');
    // Semua panggilan ke bridge dilewatkan API. Bridge hanya hidup di jaringan
    // internal, jadi X-WA-Key tidak dibutuhkan di sisi browser.
    function waBelumTersimpan() {
      const s = Store.get().settings;
      return waUrlEl.value.trim() !== (s.waBridgeUrl || '') || waKeyEl.value.trim() !== (s.waBridgeKey || '');
    }
    function waMintaSimpan() {
      waStatusEl.innerHTML = '<span style="color:var(--warn)">URL/Key Bridge berubah. Tekan <b>Simpan Pengaturan</b> dulu — bridge dipanggil dari server memakai nilai yang tersimpan.</span>';
      return false;
    }
    document.getElementById('btn-wa-status').onclick = async () => {
      waStatusEl.innerHTML = '<span class="muted">Memeriksa...</span>';
      if (!waUrlEl.value.trim()) { waStatusEl.innerHTML = '<span style="color:var(--danger)">URL Bridge kosong.</span>'; return; }
      if (waBelumTersimpan()) { waMintaSimpan(); return; }
      try {
        const data = await Store.waStatus();
        if (!data) { waStatusEl.innerHTML = '<span style="color:var(--danger)">Tidak ada balasan dari bridge.</span>'; return; }
        if (data.connected) {
          waStatusEl.innerHTML = '<span style="color:var(--success)">✓ Terhubung' + (data.phone ? ' (' + UI.esc(data.phone) + ')' : '') + '</span>';
          return;
        }
        // QR diambil dari API memakai sesi admin, jadi frontend tidak perlu
        //	url bridge beserta kuncinya.
        const qrImg = document.createElement('img');
        qrImg.alt = 'QR WhatsApp';
        qrImg.style.cssText = 'display:block;margin-top:10px;width:220px;max-width:100%;border-radius:10px;background:#fff';
        waStatusEl.innerHTML = '<span style="color:var(--warn)">Belum terhubung' + (data.qr ? ' — scan QR di bawah dari WhatsApp di HP admin.' : '.') + '</span>';
        waStatusEl.appendChild(qrImg);
        try {
          qrImg.src = await Store.waQrDataUrl();
        } catch (e) {
          qrImg.remove();
          waStatusEl.insertAdjacentHTML('beforeend', ' <span style="color:var(--danger)">(' + UI.esc(e.message) + ')</span>');
        }
      } catch (e) {
        waStatusEl.innerHTML = '<span style="color:var(--danger)">Tidak bisa menghubungi bridge: ' + UI.esc(e.message) + '</span>';
      }
    };
    document.getElementById('btn-wa-test').onclick = async () => {
      const nohp = prompt('Nomor WhatsApp tujuan tes (contoh: 0812xxx):');
      if (!nohp) return;
      if (waBelumTersimpan()) { waMintaSimpan(); return; }
      waStatusEl.innerHTML = '<span class="muted">Mengirim...</span>';
      const msg = 'Tes WhatsApp Bridge Tahfidzku. Pesan laporan capaian akan terkirim otomatis ke wali.';
      Store.waSend(nohp, msg).then(ok => {
        waStatusEl.innerHTML = ok
          ? '<span style="color:var(--success)">✓ Pesan masuk antrian bridge.</span>'
          : '<span style="color:var(--danger)">Gagal mengirim. Lihat Log WhatsApp di bawah.</span>';
      });
    };

    document.getElementById('btn-wa-logout').onclick = async () => {
      if (!confirm('Logout WhatsApp? Sesi akan dihapus dan QR baru akan muncul untuk scan ulang.')) return;
      if (waBelumTersimpan()) { waMintaSimpan(); return; }
      waStatusEl.innerHTML = '<span class="muted">Memproses logout...</span>';
      try {
        const res = await Store.waLogout();
        const ok = res && (res.ok || (res.data && res.data.ok));
        const msg = (res && res.data && res.data.message) || (res && res.detail) || '';
        if (ok) {
          waStatusEl.innerHTML = '<span style="color:var(--warn)">✓ Logout berhasil. Bridge restart — tekan <b>Cek Status</b> beberapa detik lagi untuk scan QR baru.</span>';
          UI.toast('Logout WhatsApp berhasil. Scan QR baru untuk menghubungkan.', 'warn');
        } else {
          waStatusEl.innerHTML = '<span style="color:var(--danger)">Gagal logout: ' + UI.esc(msg || 'Error tidak diketahui') + '</span>';
        }
      } catch (e) {
        waStatusEl.innerHTML = '<span style="color:var(--danger)">Gagal: ' + UI.esc(e.message) + '</span>';
      }
    };

    // Jalankan rekap terjadwal sekarang juga, untuk mencoba tanpa menunggu
    // jadwal. Pakai endpoint yang sama dengan cron, jadi penanda "sudah
    // terkirim" tetap konsisten dan tidak ada pesan dobel.
    let queuePollTimer = null;
    let maxQueueSeen = 0;

    async function checkQueueProgress() {
      const qBadge = document.getElementById('wa-queue-badge');
      const qDesc = document.getElementById('wa-queue-desc');
      const stopBtn = document.getElementById('btn-wa-stop');
      const pBarWrap = document.getElementById('wa-queue-progress-bar-wrap');
      const pBar = document.getElementById('wa-queue-progress-bar');
      const pStatus = document.getElementById('wa-queue-progress-status');
      const pCount = document.getElementById('wa-queue-progress-count');

      if (!qBadge || !Store.hasFeature('whatsapp') || !(Store.getSettings().waBridgeUrl || '').trim()) return;

      const q = await Store.waQueueStatus();
      const pending = (q && q.pending) ? Number(q.pending) : 0;
      const sending = Boolean(q && q.sending);

      if (pending > 0 || sending) {
        if (pending > maxQueueSeen) maxQueueSeen = pending;
        const total = Math.max(maxQueueSeen, pending);
        const sent = Math.max(0, total - pending);
        const pct = total > 0 ? Math.round((sent / total) * 100) : 0;

        qBadge.className = 'badge warn';
        qBadge.textContent = `Sedang Mengirim (${pending} pesan tersisa)`;
        if (qDesc) qDesc.textContent = 'Pesan dikirim berurutan dengan jeda aman anti-banned. Anda dapat membatalkan sisa pesan kapan saja.';

        if (stopBtn) {
          stopBtn.disabled = false;
          stopBtn.style.opacity = '1';
          stopBtn.textContent = 'Batalkan Pengiriman (' + pending + ')';
        }

        if (pBarWrap) pBarWrap.style.display = 'block';
        if (pBar) pBar.style.width = pct + '%';
        if (pStatus) pStatus.textContent = `Mengirim pesan... ${pct}% selesai`;
        if (pCount) pCount.textContent = `${sent} / ${total} pesan`;
      } else {
        maxQueueSeen = 0;
        qBadge.className = 'badge ok';
        qBadge.textContent = 'Antrian Kosong (0 Pesan)';
        if (qDesc) qDesc.textContent = 'Tidak ada pesan dalam antrian pengiriman.';

        if (stopBtn) {
          stopBtn.disabled = false;
          stopBtn.style.opacity = '0.7';
          stopBtn.textContent = 'Batalkan Pengiriman';
        }

        if (pBarWrap) pBarWrap.style.display = 'none';

        if (queuePollTimer) {
          clearInterval(queuePollTimer);
          queuePollTimer = null;
        }
      }
    }

    function startQueuePolling() {
      if (queuePollTimer) clearInterval(queuePollTimer);
      checkQueueProgress();
      queuePollTimer = setInterval(async () => {
        await checkQueueProgress();
        renderWaLog();
      }, 2000);
    }

    async function handleStopQueue() {
      const stopBtn = document.getElementById('btn-wa-stop');
      if (stopBtn) { stopBtn.disabled = true; stopBtn.textContent = 'Membatalkan...'; }
      try {
        const res = await Store.waStopQueue();
        const cancelled = (res && res.data && res.data.cancelled) ?? (res && res.cancelled) ?? 0;
        if (cancelled > 0) {
          UI.toast(`Pengiriman dihentikan. ${cancelled} pesan dibatalkan!`, 'warn');
          waStatusEl.innerHTML = `<span style="color:var(--danger);font-weight:600">Pengiriman dihentikan. ${cancelled} pesan dalam antrian dibatalkan.</span>`;
        } else {
          UI.toast('Antrian pengiriman kosong / sudah selesai.', 'info');
          waStatusEl.innerHTML = '<span class="muted">Antrian pengiriman kosong / sudah dibatalkan.</span>';
        }
        maxQueueSeen = 0;
        await checkQueueProgress();
        renderWaLog();
      } catch (err) {
        UI.toast('Gagal membatalkan antrian: ' + err.message, 'error');
      } finally {
        if (stopBtn) { stopBtn.disabled = false; stopBtn.textContent = 'Batalkan Pengiriman'; }
      }
    }

    const waStopBtn = document.getElementById('btn-wa-stop');
    if (waStopBtn) waStopBtn.onclick = handleStopQueue;

    const waRefreshQueueBtn = document.getElementById('btn-wa-refresh-queue');
    if (waRefreshQueueBtn) waRefreshQueueBtn.onclick = () => {
      checkQueueProgress();
      renderWaLog();
      UI.toast('Status antrian diperbarui.', 'info');
    };

    const waTestRecapBtn = document.getElementById('btn-wa-test-recap');
    if (waTestRecapBtn) waTestRecapBtn.onclick = () => openWaTestRecapModal();

    function openWaTestRecapModal() {
      try {
        const db = Store.get() || {};
        const rawSantri = (db.santri || []).filter(s => (s.status || '') !== 'Nonaktif');
        if (!rawSantri.length) {
          UI.toast('Belum ada data santri aktif.', 'warn');
          return;
        }

        const santriList = [...rawSantri].sort((a, b) => (a.nama || '').localeCompare(b.nama || ''));

        let trigger = 'harian';
        let preset = 'yesterday';
        let targetMode = 'admin';
        let customDari = '';
        let customSampai = '';
        let contentFlags = Object.assign({}, Store.waReportContentSettings());
        const selectedIds = new Set();
        if (santriList[0]) selectedIds.add(santriList[0].id);
        let activePreviewId = santriList[0]?.id || '';
        let filterText = '';
        let previewReqId = 0;

        const defaultAdminPhone = (db.settings && db.settings.waTestPhone) || '';

      const bodyHTML = `
        <div style="display:flex;flex-direction:column;gap:12px">
          <!-- 1. Pilihan Jenis Rekap & Periode -->
          <div class="clay-card pad-sm" style="background:var(--bg,#f8fafc);border:1px solid var(--border)">
            <div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-end">
              <div style="flex:1;min-width:200px">
                <label class="field-label" style="font-weight:600;font-size:12px;margin-bottom:6px;display:block">1. Jenis Laporan Rekap</label>
                <div style="display:flex;gap:6px">
                  <button type="button" class="clay-btn sm test-wa-trigger-btn active" data-trigger="harian" style="flex:1;justify-content:center;background:#2563eb;color:#fff;font-weight:600">Harian</button>
                  <button type="button" class="clay-btn sm ghost test-wa-trigger-btn" data-trigger="mingguan" style="flex:1;justify-content:center">Mingguan</button>
                  <button type="button" class="clay-btn sm ghost test-wa-trigger-btn" data-trigger="bulanan" style="flex:1;justify-content:center">Bulanan</button>
                </div>
              </div>

              <div style="flex:1;min-width:200px">
                <label class="field-label" style="font-weight:600;font-size:12px;margin-bottom:6px;display:block">2. Periode Laporan</label>
                <select id="test-wa-preset-select" class="field-input" style="width:100%;padding:6px 10px;font-size:13px">
                  <option value="yesterday">Kemarin (Rekomendasi)</option>
                  <option value="today">Hari Ini</option>
                  <option value="custom">Pilih Tanggal Khusus...</option>
                </select>
              </div>
            </div>

            <div id="test-wa-custom-dates" class="row mt-sm" style="display:none;gap:10px;align-items:center;background:#fff;padding:8px 12px;border-radius:8px;border:1px dashed var(--border)">
              <div style="flex:1">
                <span style="font-size:11px;color:var(--text-soft)">Tanggal Awal:</span>
                <input type="date" id="test-wa-custom-dari" class="field-input" style="width:100%;padding:4px 8px;font-size:12px">
              </div>
              <div style="flex:1">
                <span style="font-size:11px;color:var(--text-soft)">Tanggal Akhir:</span>
                <input type="date" id="test-wa-custom-sampai" class="field-input" style="width:100%;padding:4px 8px;font-size:12px">
              </div>
            </div>
          </div>

          <!-- 3. Tujuan Pengiriman -->
          <div class="clay-card pad-sm" style="background:#fefce8;border:1px solid #fef08a">
            <label class="field-label" style="font-weight:600;font-size:12px;color:#854d0e;margin-bottom:6px;display:block">3. Tujuan Pengiriman Uji Coba</label>
            <div style="display:flex;flex-direction:column;gap:8px">
              <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13px">
                <input type="radio" name="test-wa-target-mode" value="admin" checked style="margin-top:3px">
                <div>
                  <b style="color:#713f12">Kirim ke Nomor Tes Admin (Direkomendasikan untuk uji coba)</b>
                  <div class="muted" style="font-size:11.5px">Seluruh rekap santri terpilih akan dikirimkan ke nomor ini agar admin bisa mengecek langsung tampilan pesan di WhatsApp.</div>
                  <div id="test-wa-phone-input-wrap" style="margin-top:6px">
                    <input type="tel" id="test-wa-admin-phone" class="field-input" placeholder="Nomor WhatsApp Admin (contoh: 08123456789)" value="${UI.esc(defaultAdminPhone)}" style="max-width:320px;padding:6px 10px;font-size:13px">
                  </div>
                </div>
              </label>
              <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13px">
                <input type="radio" name="test-wa-target-mode" value="wali" style="margin-top:3px">
                <div>
                  <b style="color:#713f12">Kirim Langsung ke Nomor HP Wali Santri (Asli)</b>
                  <div class="muted" style="font-size:11.5px">Pesan akan dikirim langsung ke masing-masing wali santri yang dipilih di bawah.</div>
                </div>
              </label>
            </div>
          </div>

          <!-- 4. Komponen Isi Pesan (Toggle untuk Uji Coba) -->
          <div class="clay-card pad-sm" style="background:#f1f5f9;border:1px solid #cbd5e1">
            <label class="field-label" style="font-weight:600;font-size:12px;color:#334155;margin-bottom:6px;display:block">4. Komponen Informasi yang Diuji (Toggle)</label>
            <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px">
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" id="test-wa-c-kehadiran" ${contentFlags.kehadiran ? 'checked' : ''}> Kehadiran
              </label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" id="test-wa-c-rincianSesi" ${contentFlags.rincianSesi ? 'checked' : ''}> Rincian Sesi
              </label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" id="test-wa-c-hafalan" ${contentFlags.hafalan ? 'checked' : ''}> Capaian &amp; Hafalan
              </label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" id="test-wa-c-jumlahSetoran" ${contentFlags.jumlahSetoran ? 'checked' : ''}> Jumlah Setoran
              </label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" id="test-wa-c-nilai" ${contentFlags.nilai ? 'checked' : ''}> Nilai
              </label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" id="test-wa-c-catatan" ${contentFlags.catatan ? 'checked' : ''}> Catatan Ustadz
              </label>
            </div>
          </div>

          <!-- 5. Dua Kolom: Pilih Santri & Pratinjau Pesan -->
          <div class="row" style="gap:14px;flex-wrap:wrap;align-items:stretch">
            <!-- Kolom Kiri: Pilih Santri -->
            <div style="flex:1;min-width:280px;display:flex;flex-direction:column">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <label class="field-label" style="font-weight:600;font-size:12px;margin:0">5. Pilih Santri (<span id="test-wa-selected-badge">1 dipilih</span>)</label>
                <div style="display:flex;gap:4px">
                  <button type="button" class="clay-btn sm ghost" id="test-wa-btn-all" style="padding:2px 8px;font-size:11px">Pilih Semua</button>
                  <button type="button" class="clay-btn sm ghost" id="test-wa-btn-none" style="padding:2px 8px;font-size:11px">Kosongkan</button>
                </div>
              </div>
              <input type="text" id="test-wa-search" class="field-input" placeholder="Cari nama atau kelas santri..." style="width:100%;padding:6px 10px;font-size:12.5px;margin-bottom:8px">
              
              <div id="test-wa-santri-container" style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;padding:4px;background:#fff;display:flex;flex-direction:column;gap:3px">
                <!-- Diisi via renderSantriList() -->
              </div>
            </div>

            <!-- Kolom Kanan: Pratinjau Teks WhatsApp -->
            <div style="flex:1;min-width:280px;display:flex;flex-direction:column">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <label class="field-label" style="font-weight:600;font-size:12px;margin:0">Pratinjau Pesan WhatsApp</label>
                <span id="test-wa-preview-chip" class="badge ok" style="font-size:11px">-</span>
              </div>
              <div style="flex:1;display:flex;flex-direction:column;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:12px;min-height:260px">
                <div style="font-size:11px;color:#166534;margin-bottom:6px;display:flex;justify-content:space-between;border-bottom:1px dashed #bbf7d0;padding-bottom:4px;flex-wrap:wrap;gap:4px">
                  <span id="test-wa-preview-dest-info">Tujuan: Nomor Admin</span>
                  <span id="test-wa-preview-periode-info">Periode: -</span>
                </div>
                <pre id="test-wa-preview-box" style="white-space:pre-wrap;font-family:monospace;font-size:11.5px;color:#1e293b;line-height:1.45;margin:0;flex:1;overflow-y:auto;max-height:240px">Memuat pratinjau pesan...</pre>
              </div>
            </div>
          </div>
        </div>
      `;

      const { modal, close } = UI.openModal({
        cls: 'modal-lg',
        title: 'Uji Coba Pengiriman Rekap WhatsApp',
        sub: 'Uji coba format rekap (Harian, Mingguan, Bulanan) untuk santri tertentu dan periksa tampilannya sebelum dikirim resmi.',
        bodyHTML,
        actions: [
          { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
          {
            label: 'Kirim Pesan Uji Coba',
            cls: 'primary',
            onClick: async (m, c) => {
              if (!selectedIds.size) {
                UI.toast('Pilih minimal satu santri untuk diuji coba.', 'warn');
                return;
              }
              let overridePhone = '';
              if (targetMode === 'admin') {
                const adminPhoneInput = m.querySelector('#test-wa-admin-phone');
                overridePhone = adminPhoneInput ? adminPhoneInput.value.trim() : '';
                if (!overridePhone) {
                  UI.toast('Masukkan nomor WhatsApp tujuan uji coba.', 'warn');
                  return;
                }
              }

              const btnSend = m.querySelector('.modal-actions .clay-btn.primary');
              if (btnSend) { btnSend.disabled = true; btnSend.textContent = 'Mengirim Uji Coba...'; }

              try {
                const payload = {
                  trigger,
                  preset,
                  santriIds: Array.from(selectedIds),
                  overridePhone: targetMode === 'admin' ? overridePhone : '',
                  dari: preset === 'custom' ? customDari : null,
                  sampai: preset === 'custom' ? customSampai : null,
                  contentFlags
                };

                const res = await Store.waSendTestRecap(payload);
                if (!res || !res.ok) {
                  UI.toast('Gagal mengirim pesan uji coba: ' + ((res && res.detail) || 'Error'), 'error');
                  return;
                }

                UI.toast(`✓ ${res.terkirim} pesan uji coba masuk antrian bridge!`, 'success');
                c();
                startQueuePolling();
                renderWaLog();
              } catch (err) {
                UI.toast('Terjadi kesalahan: ' + err.message, 'error');
              } finally {
                if (btnSend && btnSend.isConnected) {
                  btnSend.disabled = false;
                  btnSend.textContent = 'Kirim Pesan Uji Coba';
                }
              }
            }
          }
        ]
      });

      // Element references inside modal
      const santriContainer = modal.querySelector('#test-wa-santri-container');
      const selectedBadge = modal.querySelector('#test-wa-selected-badge');
      const previewBox = modal.querySelector('#test-wa-preview-box');
      const previewChip = modal.querySelector('#test-wa-preview-chip');
      const previewDestInfo = modal.querySelector('#test-wa-preview-dest-info');
      const previewPeriodeInfo = modal.querySelector('#test-wa-preview-periode-info');
      const presetSelect = modal.querySelector('#test-wa-preset-select');
      const customDatesWrap = modal.querySelector('#test-wa-custom-dates');
      const customDariInput = modal.querySelector('#test-wa-custom-dari');
      const customSampaiInput = modal.querySelector('#test-wa-custom-sampai');
      const searchInput = modal.querySelector('#test-wa-search');
      const btnAll = modal.querySelector('#test-wa-btn-all');
      const btnNone = modal.querySelector('#test-wa-btn-none');
      const phoneInputWrap = modal.querySelector('#test-wa-phone-input-wrap');
      const adminPhoneInput = modal.querySelector('#test-wa-admin-phone');

      const todayIso = new Date().toISOString().split('T')[0];
      if (customDariInput) customDariInput.value = todayIso;
      if (customSampaiInput) customSampaiInput.value = todayIso;
      customDari = todayIso;
      customSampai = todayIso;

      function updateSelectedBadge() {
        if (selectedBadge) {
          selectedBadge.textContent = `${selectedIds.size} dipilih`;
        }
      }

      function renderSantriList() {
        if (!santriContainer) return;
        const q = (filterText || '').toLowerCase().trim();
        const filtered = santriList.filter(s => {
          if (!q) return true;
          const nama = (s.nama || '').toLowerCase();
          const kelas = (Store.educationLabel(s) || '').toLowerCase();
          return nama.includes(q) || kelas.includes(q);
        });

        if (!filtered.length) {
          santriContainer.innerHTML = '<div class="pad-sm muted" style="text-align:center;font-size:12px">Santri tidak ditemukan.</div>';
          return;
        }

        santriContainer.innerHTML = filtered.map(s => {
          const isSelected = selectedIds.has(s.id);
          const isActive = s.id === activePreviewId;
          const noHp = Store.waNomorWali(s.id);
          const kelasLbl = Store.educationLabel(s);
          const bgStyle = isActive ? 'background:#eff6ff;border:1px solid #93c5fd;' : (isSelected ? 'background:#f8fafc;' : 'background:#fff;');

          return `
            <div class="test-wa-santri-item" data-id="${UI.esc(s.id)}" style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:6px;gap:8px;cursor:pointer;border-left:3px solid ${isActive ? '#2563eb' : 'transparent'};${bgStyle}">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
                <input type="checkbox" class="test-wa-santri-check" data-id="${UI.esc(s.id)}" ${isSelected ? 'checked' : ''} style="cursor:pointer">
                <div style="min-width:0;flex:1">
                  <div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${UI.esc(s.nama)}</div>
                  <div class="muted" style="font-size:11px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <span>${UI.esc(kelasLbl)}</span>
                    ${noHp ? `<span style="color:#0284c7">${UI.esc(noHp)}</span>` : '<span style="color:#d97706">Tanpa No. HP</span>'}
                  </div>
                </div>
              </div>
              <button type="button" class="clay-btn sm ghost test-wa-btn-preview" data-id="${UI.esc(s.id)}" style="padding:2px 6px;font-size:10.5px;flex-shrink:0">
                ${isActive ? 'Aktif' : 'Pratinjau'}
              </button>
            </div>
          `;
        }).join('');

        santriContainer.querySelectorAll('.test-wa-santri-check').forEach(chk => {
          chk.onchange = (e) => {
            const sid = e.target.getAttribute('data-id');
            if (e.target.checked) selectedIds.add(sid);
            else selectedIds.delete(sid);
            updateSelectedBadge();
          };
        });

        santriContainer.querySelectorAll('.test-wa-santri-item').forEach(item => {
          item.onclick = (e) => {
            if (e.target.tagName === 'INPUT') return;
            const sid = item.getAttribute('data-id');
            if (sid) {
              activePreviewId = sid;
              renderSantriList();
              fetchPreview();
            }
          };
        });
      }

      async function fetchPreview() {
        const reqId = ++previewReqId;
        if (previewBox) previewBox.innerHTML = '<span class="muted">Memuat dan menghitung data rekap...</span>';

        const activeSantri = santriList.find(s => s.id === activePreviewId) || santriList[0];
        const santriPhone = activeSantri ? Store.waNomorWali(activeSantri.id) : '';
        const adminPhone = adminPhoneInput ? adminPhoneInput.value.trim() : '';

        if (previewDestInfo) {
          previewDestInfo.textContent = targetMode === 'admin'
            ? `Tujuan Tes: Admin (${adminPhone || 'Belum diisi'})`
            : `Tujuan Asli: Wali (${santriPhone || 'Tanpa No. HP'})`;
        }

        try {
          const res = await Store.waPreviewTest({
            trigger,
            preset,
            santriId: activePreviewId,
            dari: preset === 'custom' ? customDari : null,
            sampai: preset === 'custom' ? customSampai : null,
            contentFlags
          });

          if (reqId !== previewReqId) return;

          if (!res || !res.ok) {
            if (previewBox) previewBox.textContent = 'Gagal memuat pratinjau: ' + ((res && res.detail) || 'Error');
            return;
          }

          if (previewBox) previewBox.textContent = res.pesan || '(Pesan kosong)';
          if (previewChip) previewChip.textContent = `${res.santri?.nama || '-'} (${res.santri?.kelas || '-'})`;
          if (previewPeriodeInfo) {
            const p = res.periode || {};
            previewPeriodeInfo.textContent = p.dari === p.sampai ? `Tgl: ${p.dari}` : `${p.dari} s/d ${p.sampai}`;
          }
        } catch (e) {
          if (reqId === previewReqId && previewBox) {
            previewBox.textContent = 'Gagal memuat: ' + e.message;
          }
        }
      }

      function updatePresetDropdown() {
        if (!presetSelect) return;
        if (trigger === 'harian') {
          presetSelect.innerHTML = `
            <option value="yesterday">Kemarin (Rekomendasi)</option>
            <option value="today">Hari Ini</option>
            <option value="custom">Pilih Tanggal Khusus...</option>
          `;
          preset = 'yesterday';
        } else if (trigger === 'mingguan') {
          presetSelect.innerHTML = `
            <option value="this_week">Pekan Ini (Senin – Jumat)</option>
            <option value="last_week">Pekan Lalu (Senin – Jumat)</option>
            <option value="custom">Pilih Rentang Khusus...</option>
          `;
          preset = 'this_week';
        } else if (trigger === 'bulanan') {
          presetSelect.innerHTML = `
            <option value="this_month">Bulan Ini</option>
            <option value="last_month">Bulan Lalu (Rekomendasi)</option>
            <option value="custom">Pilih Rentang Khusus...</option>
          `;
          preset = 'this_month';
        }
        if (customDatesWrap) customDatesWrap.style.display = 'none';
      }

      modal.querySelectorAll('.test-wa-trigger-btn').forEach(btn => {
        btn.onclick = () => {
          modal.querySelectorAll('.test-wa-trigger-btn').forEach(b => {
            b.classList.remove('active');
            b.classList.add('ghost');
            b.style.background = '';
            b.style.color = '';
            b.style.fontWeight = '';
          });
          btn.classList.add('active');
          btn.classList.remove('ghost');
          btn.style.background = '#2563eb';
          btn.style.color = '#fff';
          btn.style.fontWeight = '600';

          trigger = btn.getAttribute('data-trigger') || 'harian';
          updatePresetDropdown();
          fetchPreview();
        };
      });

      if (presetSelect) {
        presetSelect.onchange = () => {
          preset = presetSelect.value;
          if (customDatesWrap) {
            customDatesWrap.style.display = preset === 'custom' ? 'flex' : 'none';
          }
          fetchPreview();
        };
      }

      if (customDariInput) customDariInput.onchange = () => { customDari = customDariInput.value; fetchPreview(); };
      if (customSampaiInput) customSampaiInput.onchange = () => { customSampai = customSampaiInput.value; fetchPreview(); };

      modal.querySelectorAll('input[name="test-wa-target-mode"]').forEach(r => {
        r.onchange = () => {
          targetMode = r.value;
          if (phoneInputWrap) phoneInputWrap.style.display = targetMode === 'admin' ? 'block' : 'none';
          fetchPreview();
        };
      });

      if (adminPhoneInput) {
        adminPhoneInput.oninput = () => fetchPreview();
      }

      if (searchInput) {
        searchInput.oninput = () => {
          filterText = searchInput.value;
          renderSantriList();
        };
      }

      ['kehadiran', 'rincianSesi', 'hafalan', 'jumlahSetoran', 'nilai', 'catatan'].forEach(key => {
        const cb = modal.querySelector('#test-wa-c-' + key);
        if (cb) cb.onchange = () => {
          contentFlags[key] = cb.checked;
          fetchPreview();
        };
      });

      if (btnAll) {
        btnAll.onclick = () => {
          const q = (filterText || '').toLowerCase().trim();
          santriList.forEach(s => {
            if (!q || (s.nama || '').toLowerCase().includes(q) || (Store.educationLabel(s) || '').toLowerCase().includes(q)) {
              selectedIds.add(s.id);
            }
          });
          renderSantriList();
          updateSelectedBadge();
        };
      }

      if (btnNone) {
        btnNone.onclick = () => {
          selectedIds.clear();
          renderSantriList();
          updateSelectedBadge();
        };
      }

      updateSelectedBadge();
      renderSantriList();
      fetchPreview();
      } catch (err) {
        console.error('Gagal membuka modal tes rekap:', err);
        UI.toast('Gagal membuka dialog uji coba: ' + err.message, 'error');
      }
    }

    const waRecapBtn = document.getElementById('btn-wa-recap');
    if (waRecapBtn) waRecapBtn.onclick = async () => {
      if (waBelumTersimpan()) { waMintaSimpan(); return; }
      waStatusEl.innerHTML = '<span class="muted">Menyiapkan dan mengirim rekap ke antrian...</span>';
      const qBadge = document.getElementById('wa-queue-badge');
      const qDesc = document.getElementById('wa-queue-desc');
      if (qBadge) { qBadge.className = 'badge warn'; qBadge.textContent = 'Sedang Memproses...'; }
      if (qDesc) { qDesc.textContent = 'Menyiapkan rekap dan memasukkan pesan ke antrian bridge...'; }
      startQueuePolling();

      const res = await Store.waAutoReminder();
      if (!res || !res.ok) {
        waStatusEl.innerHTML = '<span style="color:var(--danger)">' + UI.esc((res && res.detail) || 'Gagal menjalankan rekap.') + '</span>';
      } else if (!res.terkirim) {
        waStatusEl.innerHTML = '<span class="muted">' + UI.esc(res.detail || 'Tidak ada rekap baru yang perlu dikirim.') + '</span>';
      } else {
        waStatusEl.innerHTML = '<span style="color:var(--success)">✓ ' + res.terkirim + ' pesan masuk antrian bridge.</span>';
      }
      checkQueueProgress();
      renderWaLog();
    };

    checkQueueProgress();

    function renderWaLog() {
      const el = document.getElementById('wa-log');
      if (!el) return;
      // Log juga ditulis server (cron / rekap terjadwal), jadi ambil versi
      // terbaru dari server, bukan hanya salinan yang ada di browser.
      Store.waLogServer().then(serverLogs => {
        if (!serverLogs) return;
        const merged = serverLogs.concat(Store.get().logWa || []);
        const seen = new Set();
        const logs = merged.filter(l => {
          const key = l.id || (l.to + '|' + l.tanggal + '|' + l.message);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 50);
        if (!logs.length) { el.innerHTML = '<span class="muted">Belum ada pengiriman.</span>'; return; }
        el.innerHTML = logs.map(l => {
          const status = l.status || '?';
          const color = status === 'queued' ? 'var(--success)' : status === 'skipped' ? 'var(--warn)' : 'var(--danger)';
          const tgl = (l.tanggal || '').replace('T', ' ').slice(5, 19);
          const detail = l.detail ? '<div style="color:var(--danger);margin-top:2px">' + UI.esc(l.detail) + '</div>' : '';
          const msg = l.message ? '<div class="muted" style="margin-top:2px">' + UI.esc(l.message) + '</div>' : '';
          return '<div style="padding:6px 0;border-bottom:1px solid var(--line,#eee)">' +
            '<span style="color:' + color + ';font-weight:600">' + UI.esc(status) + '</span> ' +
            '<span class="muted">' + UI.esc(tgl) + '</span> → <b>' + UI.esc(l.to || '-') + '</b>' +
            detail + msg + '</div>';
        }).join('');
      });
    }
    const waLogBtn = document.getElementById('btn-wa-log-refresh');
    if (waLogBtn) waLogBtn.onclick = renderWaLog;
  }

  /* ---------------- Kalender Libur (Libur Lembaga) ----------------
     Admin menetapkan tanggal libur untuk seluruh lembaga. Tanggal di masa
     lalu bisa langsung diterapkan ke absensi semua halaqah; tanggal depan
     tersimpan sebagai jadwal dan diterapkan saat admin menekan Terapkan. */
  function adminLibur() {
    Shared.shell('admin', nav('admin_libur'), '');
    Shared.setHeader('Kalender Libur', 'Libur lembaga untuk semua halaqah & santri');
    const db = Store.get();
    const t = Store.todayStr();
    const SESI_LIST = Store.sesiList();

    function sesiLabel(sesi) {
      if (sesi === 'semua' || !sesi) return 'Semua Sesi';
      return (Array.isArray(sesi) ? sesi : [sesi]).join(', ');
    }

    function sudahDiterapkan(tanggal) {
      return (db.absensiUstadz || []).some(a => a.tanggal === tanggal && a.status === 'Libur');
    }

    function renderLibur() {
      const items = Store.getLiburLembaga();
      const masaDepan = items.filter(i => i.tanggal >= t);
      const lampau = items.filter(i => i.tanggal < t).reverse();

      const rowHtml = i => {
        const applied = sudahDiterapkan(i.tanggal);
        const isToday = i.tanggal === t;
        return `<tr>
          <td><b>${UI.fmtDate(i.tanggal)}</b>${isToday ? ' <span class="badge purple">Hari Ini</span>' : ''}</td>
          <td>${UI.esc(i.keterangan || 'Libur Lembaga')}</td>
          <td>${UI.esc(sesiLabel(i.sesi))}</td>
          <td>${applied
            ? '<span class="badge purple">Sudah diterapkan</span>'
            : '<span class="badge warn">Belum diterapkan</span>'}</td>
          <td>
            <div class="row" style="gap:6px">
              ${applied ? '' : `<button class="clay-btn sm secondary" data-terapkan="${UI.esc(i.tanggal)}">Terapkan</button>`}
              <button class="clay-btn sm danger ghost" data-hapus-libur="${UI.esc(i.tanggal)}">Hapus</button>
            </div>
          </td>
        </tr>`;
      };

      const tableHtml = list => list.length
        ? `<div class="table-wrap"><table class="clay-table">
            <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Sesi</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>${list.map(rowHtml).join('')}</tbody>
          </table></div>`
        : '<div class="empty">Belum ada data.</div>';

      document.getElementById('view-content').innerHTML = `
        <div class="clay-card mb">
          <div class="section-title">Tambah Tanggal Libur</div>
          <div class="muted" style="font-size:12px;margin-bottom:10px">
            Tanggal libur berlaku untuk <b>semua halaqah</b>. Bisa diatur jauh hari ke depan.
            Tekan <b>Terapkan</b> pada tabel untuk mencatat status Libur ke absensi semua ustadz &amp; santri.
          </div>
          <div class="row" style="align-items:flex-end">
            <div style="flex:0 0 170px">${UI.field('Tanggal', '<input type="date" class="clay-input" id="libur-tanggal" value="' + t + '">')}</div>
            <div style="flex:1">${UI.field('Keterangan', '<input class="clay-input" id="libur-ket" placeholder="Contoh: Libur Maulid Nabi / Ujian Semester">')}</div>
          </div>
          <div class="mt">
            <div class="field-label">Sesi yang Diliburkan</div>
            <div class="row" style="gap:10px;flex-wrap:wrap;margin-top:4px">
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                <input type="radio" name="libur-lembaga-sesi" value="semua" checked> <span>Semua Sesi</span>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                <input type="radio" name="libur-lembaga-sesi" value="custom"> <span>Pilih Sesi Tertentu</span>
              </label>
            </div>
            <div id="libur-lembaga-custom" style="display:none;margin-top:8px;padding:8px 12px;background:var(--bg);border-radius:var(--radius-md)">
              <div class="row" style="gap:12px;flex-wrap:wrap">
                ${SESI_LIST.map(s => `<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" data-libur-lembaga-sesi value="${UI.esc(s)}"> ${UI.esc(s)}</label>`).join('')}
              </div>
            </div>
          </div>
          <div class="row mt">
            <button class="clay-btn primary" id="btn-tambah-libur">+ Tambah Libur Lembaga</button>
          </div>
        </div>
        <div class="clay-card mb">
          <div class="section-title">Jadwal Libur Mendatang</div>
          ${tableHtml(masaDepan)}
        </div>
        <div class="clay-card">
          <div class="section-title">Riwayat Libur (Lampau)</div>
          ${tableHtml(lampau)}
        </div>`;

      document.querySelectorAll('input[name="libur-lembaga-sesi"]').forEach(r => {
        r.onchange = () => {
          const custom = document.getElementById('libur-lembaga-custom');
          if (custom) custom.style.display = r.value === 'custom' && r.checked ? 'block' : 'none';
        };
      });

      document.getElementById('btn-tambah-libur').onclick = async () => {
        const tanggal = document.getElementById('libur-tanggal').value;
        const keterangan = document.getElementById('libur-ket').value.trim();
        if (!tanggal) { UI.toast('Pilih tanggal libur', 'error'); return; }
        const scope = document.querySelector('input[name="libur-lembaga-sesi"]:checked')?.value || 'semua';
        let sesiList = 'semua';
        if (scope === 'custom') {
          sesiList = [...document.querySelectorAll('[data-libur-lembaga-sesi]:checked')].map(cb => cb.value);
          if (!sesiList.length) { UI.toast('Pilih minimal satu sesi', 'error'); return; }
        }
        const ok = await Store.tambahLiburLembaga(tanggal, keterangan || 'Libur Lembaga', sesiList);
        if (ok) {
          UI.toast('Libur lembaga tersimpan ✓', 'success');
          renderLibur();
        }
      };

      document.querySelectorAll('[data-terapkan]').forEach(btn => {
        btn.onclick = () => {
          const tanggal = btn.dataset.terapkan;
          UI.confirmDialog(
            'Terapkan Libur Lembaga',
            `Seluruh halaqah akan dicatat <b>Libur</b> pada <b>${UI.fmtDate(tanggal)}</b> untuk sesi yang dipilih. Absensi yang sudah ada pada sesi tersebut akan ditimpa. Lanjutkan?`,
            async () => {
              const ok = await Store.terapkanLiburLembaga(tanggal);
              if (ok) {
                UI.toast('Libur lembaga diterapkan ke semua halaqah ✓', 'success');
                renderLibur();
              }
            }
          );
        };
      });

      document.querySelectorAll('[data-hapus-libur]').forEach(btn => {
        btn.onclick = () => {
          const tanggal = btn.dataset.hapusLibur;
          const applied = sudahDiterapkan(tanggal);
          UI.confirmDialog(
            'Hapus Tanggal Libur',
            `Jadwal libur <b>${UI.fmtDate(tanggal)}</b> akan dihapus${applied ? '. Catatan absensi Libur yang sudah terpasang tidak ikut terhapus (batalkan per halaqah bila perlu)' : ''}. Lanjutkan?`,
            async () => {
              const ok = await Store.hapusLiburLembaga(tanggal);
              if (ok) {
                UI.toast('Tanggal libur dihapus', 'info');
                renderLibur();
              }
            }
          );
        };
      });
    }

    renderLibur();
  }

  /* ---------------- Superuser Panel (Vendor Feature & Tenant Control) ---------------- */
  const FEATURE_CATALOG = [
    { key: 'tahsin', name: 'Program Tahsin / Bacaan', category: 'Program', desc: 'Tab & input setoran Tahsin (jilid/halaman/tilawah). Cocok untuk TPQ/Rumah Tahsin dasar.' },
    { key: 'ziyadah', name: 'Program Ziyadah (Tahfidz)', category: 'Program', desc: 'Tab & input hafalan Al-Qur’an baru, peta hafalan, dan capaian juz/halaman.' },
    { key: 'mutqin', name: 'Program Mutqin', category: 'Program', desc: 'Tab & input ujian/penguatan hafalan mutqin.' },
    { key: 'murojaah', name: 'Program & Laporan Murojaah', category: 'Program', desc: 'Tab setoran murojaah bebas dan halaman Rekap/Laporan Murojaah khusus.' },
    { key: 'presensi', name: 'Presensi & Kalender Libur', category: 'Operasional', desc: 'Absensi santri 4 sesi, absensi ustadz, rekap kehadiran, dan kalender libur.' },
    { key: 'talim', name: 'Kajian & Kitab PDF', category: 'Operasional', desc: 'Penugasan mapel kajian, upload/baca kitab PDF, dan jurnal kajian ustadz.' },
    { key: 'liveMonitor', name: 'Live Monitor & Pengawas', category: 'Monitoring', desc: 'Pantauan real-time guru & santri, widget dashboard, serta akun Pengawas.' },
    { key: 'rekapSetoran', name: 'Rekap Setoran & Kartu JPG', category: 'Laporan', desc: 'Halaman Rekap Setoran periodik, bayar setoran, dan unduh kartu gambar JPG.' },
    { key: 'laporanPdf', name: 'Laporan Capaian & Unduh PDF', category: 'Laporan', desc: 'Halaman Laporan Hafalan lengkap dan tombol cetak/unduh PDF.' },
    { key: 'raport', name: 'Raport Santri & Cetak', category: 'Laporan', desc: 'Evaluasi semester, input sikap/catatan ustadz, serta cetak Raport Santri untuk Admin, Ustadz & Wali.' },
    { key: 'importExcel', name: 'Import Excel Massal', category: 'Data', desc: 'Import data Santri & Ustadz massal via template Excel/CSV.' },
    { key: 'exportExcel', name: 'Export Excel (.xlsx / .xls)', category: 'Data', desc: 'Tombol unduh laporan & master data ke format Excel.' },
    { key: 'portalWali', name: 'Portal Wali Santri', category: 'Portal', desc: 'Akses login & dashboard orang tua/wali memantau perkembangan anak.' },
    { key: 'notifikasi', name: 'Notifikasi Aplikasi & PWA', category: 'Integrasi', desc: 'Menu notifikasi in-app, pengingat setoran terlewat, dan push perangkat.' },
    { key: 'whatsapp', name: 'WhatsApp Otomatis (WA Bridge)', category: 'Integrasi', desc: 'Pengaturan bridge, QR WhatsApp, kirim tes, dan laporan otomatis ke wali.' },
    { key: 'quran', name: 'Al-Qur’an Digital', category: 'Utilitas', desc: 'Pembaca Mushaf Al-Qur’an digital terintegrasi untuk admin, ustadz, dan wali.' },
    { key: 'spp', name: 'Pembayaran SPP & Jatuh Tempo', category: 'Keuangan', desc: 'Tagihan SPP bulanan santri, tanggal jatuh tempo, struk WA, dan status di Portal Wali.' }
  ];
  const FEATURE_PRESETS = {
    tahsinOnly: { tahsin: true, ziyadah: false, mutqin: false, murojaah: false, presensi: false, talim: false, liveMonitor: false, rekapSetoran: false, laporanPdf: false, raport: false, importExcel: false, exportExcel: false, portalWali: false, notifikasi: false, whatsapp: false, quran: false, spp: false },
    tahfidzOnly: { tahsin: false, ziyadah: true, mutqin: false, murojaah: false, presensi: false, talim: false, liveMonitor: false, rekapSetoran: false, laporanPdf: false, raport: false, importExcel: false, exportExcel: false, portalWali: false, notifikasi: false, whatsapp: false, quran: false, spp: false },
    pro: { tahsin: true, ziyadah: true, mutqin: true, murojaah: true, presensi: true, talim: false, liveMonitor: true, rekapSetoran: true, laporanPdf: true, raport: true, importExcel: true, exportExcel: true, portalWali: true, notifikasi: true, whatsapp: false, quran: true, spp: true },
    lengkap: { tahsin: true, ziyadah: true, mutqin: true, murojaah: true, presensi: true, talim: true, liveMonitor: true, rekapSetoran: true, laporanPdf: true, raport: true, importExcel: true, exportExcel: true, portalWali: true, notifikasi: true, whatsapp: true, quran: true, spp: true }
  };

  function superuserPanel() {
    Shared.shell('superuser', nav('superuser_panel'), '');
    Shared.setHeader('Kontrol Superuser', 'Aktivasi modul layanan & kelola akses admin lembaga');
    const db = Store.get();
    const s = db.settings || {};
    const draftFeatures = Object.assign({}, Store.DEFAULT_FEATURES, s.features || {});

    function activeCount() {
      return FEATURE_CATALOG.filter(f => draftFeatures[f.key]).length;
    }

    function renderPanel() {
      const count = activeCount();
      const staffAccounts = (db.users || []).filter(u => u.role === 'admin' || u.role === 'pengawas');
      document.getElementById('view-content').innerHTML = `
        <div class="grid kpi mb">
          ${Shared.statCard(Shared.ICONS.settings, count + ' / ' + FEATURE_CATALOG.length, 'Modul Aktif', 'var(--primary)')}
          ${Shared.statCard(Shared.ICONS.users, (db.santri || []).length, 'Total Santri', '#2563eb')}
          ${Shared.statCard(Shared.ICONS.teacher, (db.ustadz || []).length, 'Total Ustadz', '#10b981')}
          ${Shared.statCard(Shared.ICONS.monitor, staffAccounts.length, 'Akun Admin/Pengawas', '#8b5cf6')}
        </div>

        <div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px">
            <div>
              <div class="section-title" style="margin:0">Aktivasi Fitur / Modul Layanan</div>
              <div class="muted" style="font-size:12px;margin-top:2px">Fitur yang dimatikan otomatis hilang dari menu &amp; diblokir oleh server untuk Admin, Ustadz, Pengawas, dan Wali.</div>
            </div>
            <div class="row center" style="gap:6px;flex-wrap:wrap">
              <button class="clay-btn sm ghost" type="button" data-su-preset="tahsinOnly">Tahsin Saja</button>
              <button class="clay-btn sm ghost" type="button" data-su-preset="tahfidzOnly">Tahfidz Saja</button>
              <button class="clay-btn sm ghost" type="button" data-su-preset="pro">Paket Pro</button>
              <button class="clay-btn sm ghost" type="button" data-su-preset="lengkap">Full Fitur</button>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px" id="su-feature-list">
            ${FEATURE_CATALOG.map(f => {
              const on = !!draftFeatures[f.key];
              return `
                <div class="row center" style="justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid var(--border);border-radius:var(--radius-md);background:${on ? '#f0fdf4' : 'var(--slate-50)'}">
                  <div style="flex:1;min-width:200px">
                    <div class="row center" style="gap:8px;flex-wrap:wrap">
                      <b style="font-size:13.5px;color:var(--text)">${UI.esc(f.name)}</b>
                      <span class="badge ${on ? 'green' : 'gray'} sm">${UI.esc(f.category)}</span>
                    </div>
                    <div class="muted" style="font-size:12px;margin-top:3px;line-height:1.4">${UI.esc(f.desc)}</div>
                  </div>
                  <div class="row center" style="gap:10px;flex-shrink:0">
                    <span class="badge ${on ? 'green' : 'gray'} sm" id="su-status-${f.key}">${on ? 'Aktif' : 'Nonaktif'}</span>
                    <button type="button" class="clay-toggle ${on ? 'on' : ''}" data-su-toggle="${f.key}" aria-label="Toggle ${UI.esc(f.name)}"></button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
            <span class="muted" style="font-size:12.5px">Modul aktif terpilih: <b id="su-active-summary">${count} / ${FEATURE_CATALOG.length}</b></span>
            <button class="clay-btn primary" id="su-save-features" type="button">Simpan Konfigurasi Fitur</button>
          </div>
        </div>

        <div class="clay-card mb">
          <div class="section-title">Masa Aktif &amp; Tagihan Layanan Lembaga</div>
          <div class="muted" style="font-size:12px;margin-bottom:10px">Atur jadwal penagihan dan jatuh tempo. Setelah melewati jatuh tempo + masa tenggang (default <b>7 hari</b>) tanpa perpanjangan, akun lembaga otomatis tersuspend.</div>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <div style="flex:1;min-width:150px">${UI.field('Status Layanan', `<select class="clay-select" id="su-sub-status"><option value="active" ${(s.subscription?.status || 'active') === 'active' ? 'selected' : ''}>Aktif</option><option value="suspended" ${s.subscription?.status === 'suspended' ? 'selected' : ''}>Ditangguhkan (Suspend)</option></select>`)}</div>
            <div style="flex:1;min-width:155px">${UI.field('Tanggal Penagihan (Mulai Notif)', `<input type="date" class="clay-input" id="su-sub-billing" value="${UI.esc(s.subscription?.billingDate || '')}">`)}</div>
            <div style="flex:1;min-width:155px">${UI.field('Jatuh Tempo Layanan', `<input type="date" class="clay-input" id="su-sub-until" value="${UI.esc(s.subscription?.validUntil || '')}">`)}</div>
          </div>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <div style="flex:1;min-width:140px">${UI.field('Masa Tenggang (Hari)', `<input type="number" min="0" max="30" class="clay-input" id="su-sub-grace" value="${Number.isFinite(Number(s.subscription?.graceDays)) ? Number(s.subscription.graceDays) : 7}">`)}</div>
            <div style="flex:1;min-width:160px">${UI.field('Nominal Tagihan (Rp, opsional)', `<input type="number" min="0" step="1000" class="clay-input" id="su-sub-nominal" value="${Number(s.subscription?.nominal) || ''}" placeholder="Contoh: 150000">`)}</div>
          </div>
          <div class="row mt" style="gap:6px;flex-wrap:wrap">
            <button class="clay-btn sm ghost" type="button" data-su-sub-add="30">+30 Hari</button>
            <button class="clay-btn sm ghost" type="button" data-su-sub-add="365">+1 Tahun</button>
            <button class="clay-btn sm ghost" type="button" id="su-sub-bill-auto">Set Tagih H-7</button>
            <button class="clay-btn sm ghost" type="button" id="su-sub-clear">Tanpa Batas</button>
          </div>
          <div class="muted" id="su-sub-preview" style="font-size:12px;margin:8px 0"></div>
          ${UI.field('Catatan / Info Pembayaran ke Admin (opsional)', `<input class="clay-input" id="su-sub-note" value="${UI.esc(s.subscription?.note || '')}" placeholder="Contoh: Transfer ke BSI 1234567890 a.n. Pengelola">`) }
          <div class="row mt" style="justify-content:flex-end">
            <button class="clay-btn secondary" id="su-save-sub" type="button">Simpan Pengaturan Tagihan</button>
          </div>
        </div>

        <div class="grid cols-2">
          <div class="clay-card">
            <div class="section-title">Identitas Lembaga Klien</div>
            ${UI.field('Nama Lembaga', `<input class="clay-input" id="su-nama-lembaga" value="${UI.esc(s.namaLembaga || '')}">`)}
            ${UI.field('Alamat', `<input class="clay-input" id="su-alamat-lembaga" value="${UI.esc(s.alamat || '')}">`)}
            <div class="row mt" style="justify-content:flex-end">
              <button class="clay-btn secondary" id="su-save-lembaga" type="button">Simpan Info Lembaga</button>
            </div>
          </div>

          <div class="clay-card">
            <div class="row center" style="justify-content:space-between;align-items:center;margin-bottom:10px">
              <div class="section-title" style="margin:0">Akun Pengelola Lembaga</div>
              <button class="clay-btn sm primary" id="su-add-admin" type="button">+ Tambah Admin</button>
            </div>
            <div class="table-wrap"><table class="clay-table">
              <thead><tr><th>Username</th><th>Peran</th><th>Aksi</th></tr></thead>
              <tbody>
                ${staffAccounts.length ? staffAccounts.map(u => `
                  <tr>
                    <td><b>${UI.esc(u.username)}</b></td>
                    <td><span class="badge ${u.role === 'admin' ? 'blue' : 'gray'} sm">${UI.esc(u.role.toUpperCase())}</span></td>
                    <td>
                      <div class="row" style="gap:6px">
                        <button class="clay-btn sm ghost" type="button" data-su-reset="${u.id}">Reset Sandi</button>
                        <button class="clay-btn sm danger" type="button" data-su-del="${u.id}">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="3"><div class="empty">Belum ada akun admin/pengawas.</div></td></tr>'}
              </tbody>
            </table></div>
          </div>
        </div>
      `;

      document.querySelectorAll('[data-su-toggle]').forEach(btn => {
        btn.onclick = () => {
          const k = btn.dataset.suToggle;
          draftFeatures[k] = !draftFeatures[k];
          renderPanel();
        };
      });

      document.querySelectorAll('[data-su-preset]').forEach(btn => {
        btn.onclick = () => {
          const p = FEATURE_PRESETS[btn.dataset.suPreset];
          if (!p) return;
          Object.assign(draftFeatures, p);
          renderPanel();
          UI.toast('Preset ' + btn.textContent.trim() + ' diterapkan — klik Simpan untuk menyimpan', 'info');
        };
      });

      document.getElementById('su-save-features').onclick = async () => {
        const cur = Store.get();
        cur.settings.features = Object.assign({}, draftFeatures);
        if (await Store.save()) {
          UI.toast('Konfigurasi fitur berhasil disimpan ✓', 'success');
          renderPanel();
        }
      };

      document.getElementById('su-save-lembaga').onclick = async () => {
        const cur = Store.get();
        cur.settings.namaLembaga = document.getElementById('su-nama-lembaga').value.trim();
        cur.settings.alamat = document.getElementById('su-alamat-lembaga').value.trim();
        if (await Store.save()) {
          UI.toast('Identitas lembaga disimpan', 'success');
          superuserPanel();
        }
      };

      const updateSubPreview = () => {
        const until = document.getElementById('su-sub-until').value;
        const billing = document.getElementById('su-sub-billing').value;
        const graceRaw = parseInt(document.getElementById('su-sub-grace').value, 10);
        const grace = Number.isFinite(graceRaw) ? Math.max(0, Math.min(30, graceRaw)) : 7;
        const pv = document.getElementById('su-sub-preview');
        if (!pv) return;
        if (!until) { pv.textContent = 'Layanan tanpa batas jatuh tempo.'; return; }
        const effBill = billing || Store.tambahHari(until, -7);
        const suspDate = Store.tambahHari(until, grace > 0 ? grace : 1);
        pv.innerHTML = `Notifikasi tagihan aktif mulai <b>${UI.esc(UI.fmtDate(effBill))}</b> · Jatuh tempo <b>${UI.esc(UI.fmtDate(until))}</b> · Auto-suspend pada <b>${UI.esc(UI.fmtDate(suspDate))}</b> (${grace} hari tenggang).`;
      };
      ['su-sub-until', 'su-sub-billing', 'su-sub-grace'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.onchange = updateSubPreview;
      });
      updateSubPreview();

      document.querySelectorAll('[data-su-sub-add]').forEach(btn => {
        btn.onclick = () => {
          const days = parseInt(btn.dataset.suSubAdd, 10) || 30;
          const inp = document.getElementById('su-sub-until');
          const base = (inp.value && inp.value >= Store.todayStr()) ? inp.value : Store.todayStr();
          inp.value = Store.tambahHari(base, days);
          updateSubPreview();
        };
      });
      document.getElementById('su-sub-bill-auto').onclick = () => {
        const until = document.getElementById('su-sub-until').value;
        if (!until) { UI.toast('Isi tanggal jatuh tempo dulu', 'error'); return; }
        document.getElementById('su-sub-billing').value = Store.tambahHari(until, -7);
        updateSubPreview();
      };
      document.getElementById('su-sub-clear').onclick = () => {
        document.getElementById('su-sub-until').value = '';
        document.getElementById('su-sub-billing').value = '';
        updateSubPreview();
      };
      document.getElementById('su-save-sub').onclick = async () => {
        const cur = Store.get();
        const graceRaw = parseInt(document.getElementById('su-sub-grace').value, 10);
        const nomRaw = Number(document.getElementById('su-sub-nominal').value);
        cur.settings.subscription = {
          status: document.getElementById('su-sub-status').value,
          billingDate: document.getElementById('su-sub-billing').value,
          validUntil: document.getElementById('su-sub-until').value,
          graceDays: Number.isFinite(graceRaw) ? Math.max(0, Math.min(30, graceRaw)) : 7,
          nominal: Number.isFinite(nomRaw) && nomRaw > 0 ? Math.round(nomRaw) : 0,
          note: document.getElementById('su-sub-note').value.trim()
        };
        if (await Store.save()) {
          UI.toast('Pengaturan tagihan & masa aktif disimpan ✓', 'success');
          renderPanel();
        }
      };

      document.getElementById('su-add-admin').onclick = () => {
        UI.openModal({
          title: 'Tambah Akun Admin Lembaga',
          bodyHTML: `
            ${UI.field('Username', '<input class="clay-input" id="su-new-uname" placeholder="mis: admin_pondok">')}
            ${UI.field('Password', '<input type="password" class="clay-input" id="su-new-pass" placeholder="Minimal 6 karakter" value="admin123">')}
          `,
          actions: [
            { label: 'Batal', role: 'cancel' },
            { label: 'Buat Akun', role: 'primary', onClick: async (modal) => {
              const uname = modal.querySelector('#su-new-uname').value.trim();
              const pass = modal.querySelector('#su-new-pass').value;
              if (!uname) { UI.toast('Username wajib diisi', 'error'); return; }
              if (!pass || pass.length < 6) { UI.toast('Password minimal 6 karakter', 'error'); return; }
              if ((db.users || []).some(u => u.username.toLowerCase() === uname.toLowerCase())) {
                UI.toast('Username sudah digunakan', 'error'); return;
              }
              db.users.push({ id: Store.uid('usr'), username: uname, password: pass, role: 'admin', refId: null });
              if (await Store.save()) {
                UI.closeModal();
                UI.toast('Akun admin berhasil dibuat', 'success');
                renderPanel();
              }
            }}
          ]
        });
      };

      document.querySelectorAll('[data-su-reset]').forEach(btn => {
        btn.onclick = () => {
          const uObj = db.users.find(x => x.id === btn.dataset.suReset);
          if (!uObj) return;
          UI.openModal({
            title: 'Reset Password: ' + uObj.username,
            bodyHTML: UI.field('Password Baru', '<input type="password" class="clay-input" id="su-rst-pass" placeholder="Minimal 6 karakter">'),
            actions: [
              { label: 'Batal', role: 'cancel' },
              { label: 'Simpan', role: 'primary', onClick: async (modal) => {
                const pass = modal.querySelector('#su-rst-pass').value;
                if (!pass || pass.length < 6) { UI.toast('Password minimal 6 karakter', 'error'); return; }
                uObj.password = pass;
                if (await Store.save()) {
                  UI.closeModal();
                  UI.toast('Password berhasil direset', 'success');
                }
              }}
            ]
          });
        };
      });

      document.querySelectorAll('[data-su-del]').forEach(btn => {
        btn.onclick = () => {
          const uObj = db.users.find(x => x.id === btn.dataset.suDel);
          if (!uObj) return;
          UI.confirmDialog('Hapus Akun', `Yakin menghapus akun <b>${UI.esc(uObj.username)}</b>?`, async () => {
            db.users = db.users.filter(x => x.id !== uObj.id);
            if (await Store.save()) {
              UI.toast('Akun dihapus', 'success');
              renderPanel();
            }
          });
        };
      });
    }

    renderPanel();
  }

  /* ---------------- Pembayaran SPP Santri ---------------- */
  function spp() {
    Shared.shell('admin', nav('admin_spp'), '');
    Shared.setHeader('Pembayaran SPP', 'Tagihan bulanan, jatuh tempo, & riwayat pembayaran santri');
    const db = Store.get();
    const fmtRp = n => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
    let curBulan = Store.todayStr().slice(0, 7);
    let curHalaqah = '';
    let curStatus = '';
    let curCari = '';

    function renderSpp() {
      const cfg = Store.sppConfig();
      const targetHal = curHalaqah ? Store.findHalaqahById(curHalaqah) : null;
      const term = curCari.trim().toLowerCase();
      const allRows = (db.santri || [])
        .filter(s => s.status !== 'Nonaktif')
        .filter(s => !targetHal || Store.santriHasHalaqah(s, targetHal))
        .filter(s => !term || (s.nama || '').toLowerCase().includes(term) || (s.nis || '').toLowerCase().includes(term))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
        .map(s => Object.assign({ s }, Store.sppStatusSantri(s, curBulan)));

      const lunasRows = allRows.filter(r => r.status === 'Lunas');
      const overdueRows = allRows.filter(r => r.status === 'Jatuh Tempo');
      const totalMasuk = lunasRows.reduce((sum, r) => sum + Number(r.paidRec?.nominal || r.nominal || 0), 0);
      const wajibCount = allRows.filter(r => r.status !== 'Bebas').length;
      const display = curStatus ? allRows.filter(r => r.status === curStatus) : allRows;
      const hasWa = Store.hasFeature('whatsapp') && Store.waAutoEnabled();

      const bodyRows = display.map((r, idx) => {
        const badgeCls = r.status === 'Lunas' ? 'green' : r.status === 'Jatuh Tempo' ? 'danger' : r.status === 'Bebas' ? 'gray' : 'warn';
        const isCustom = r.s.sppNominal !== undefined && r.s.sppNominal !== '';
        const paidInfo = r.paidRec
          ? `<div>${UI.esc(UI.fmtDate(r.paidRec.tanggalBayar || ''))}</div><div class="muted" style="font-size:11px">${UI.esc(r.paidRec.metode || 'Tunai')}${r.paidRec.catatan ? ' · ' + UI.esc(r.paidRec.catatan) : ''}</div>`
          : '<span class="muted">-</span>';
        const actions = r.paidRec
          ? `<div class="row" style="gap:6px">
              ${hasWa ? `<button class="clay-btn sm ghost" type="button" data-spp-wa-struk="${r.s.id}" style="color:#16a34a">Struk WA</button>` : ''}
              <button class="clay-btn sm danger" type="button" data-spp-del="${r.paidRec.id}">Batal</button>
            </div>`
          : (r.nominal > 0
            ? `<div class="row" style="gap:6px">
                <button class="clay-btn sm primary" type="button" data-spp-pay="${r.s.id}">Catat Bayar</button>
                ${hasWa ? `<button class="clay-btn sm ghost" type="button" data-spp-wa-tagih="${r.s.id}" style="color:#d97706">Tagih WA</button>` : ''}
              </div>`
            : '<span class="muted">-</span>');
        return `<tr>
          <td class="center">${idx + 1}</td>
          <td><b>${UI.esc(r.s.nama)}</b><div class="muted" style="font-size:11px">${UI.esc(Store.halaqahSummaryForSantri(r.s))}</div></td>
          <td><b>${fmtRp(r.paidRec ? r.paidRec.nominal : r.nominal)}</b>${isCustom ? ' <span class="badge blue sm">Khusus</span>' : ''}</td>
          <td style="font-size:12px">${UI.esc(UI.fmtDate(r.dueDate))}</td>
          <td><span class="badge ${badgeCls}">${UI.esc(r.status)}</span></td>
          <td style="font-size:12px">${paidInfo}</td>
          <td>${actions}</td>
        </tr>`;
      }).join('');

      document.getElementById('view-content').innerHTML = `
        <div class="grid kpi mb">
          ${Shared.statCard(Shared.ICONS.setoran, lunasRows.length + ' / ' + wajibCount, 'Lunas Bulan Ini', '#22C55E')}
          ${Shared.statCard(Shared.ICONS.calendar, overdueRows.length, 'Jatuh Tempo', '#EF4444')}
          ${Shared.statCard(Shared.ICONS.award, fmtRp(totalMasuk), 'Total Terkumpul', '#2563eb')}
        </div>

        <div class="clay-card mb">
          <div class="row center" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px">
            <div class="section-title" style="margin:0">Filter &amp; Pengaturan SPP</div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button class="clay-btn sm ghost" type="button" id="spp-cfg-btn">Atur Nominal &amp; Jatuh Tempo (${fmtRp(cfg.nominal)} · Tgl ${cfg.dueDay})</button>
              ${Store.hasFeature('exportExcel') ? '<button class="clay-btn sm secondary" type="button" id="spp-export">Export Excel</button>' : ''}
            </div>
          </div>
          <div class="row">
            <div style="flex:1;min-width:140px">${UI.field('Bulan', `<input type="month" class="clay-input" id="spp-bulan" value="${UI.esc(curBulan)}">`)}</div>
            <div style="flex:1;min-width:150px">${UI.field('Halaqah', `<select class="clay-select" id="spp-halaqah"><option value="">Semua Halaqah</option>${UI.optionsFromList(db.halaqah.map(h => ({ v: h.id, l: halaqahOptionLabel(h, false) })), 'v', 'l', curHalaqah)}</select>`)}</div>
            <div style="flex:1;min-width:140px">${UI.field('Status', `<select class="clay-select" id="spp-status"><option value="">Semua</option>${['Lunas', 'Belum Bayar', 'Jatuh Tempo', 'Bebas'].map(st => `<option ${curStatus === st ? 'selected' : ''}>${st}</option>`).join('')}</select>`)}</div>
            <div style="flex:1.2;min-width:170px">${UI.field('Cari Santri', `<input type="search" class="clay-input" id="spp-cari" value="${UI.esc(curCari)}" placeholder="Nama / NIS..." autocomplete="off">`)}</div>
          </div>
        </div>

        <div class="clay-card">
          <div class="row center" style="justify-content:space-between;margin-bottom:10px">
            <div class="section-title" style="margin:0">Daftar SPP — ${UI.esc(Shared.bulanLabel(curBulan))}</div>
            <span class="muted" style="font-size:12.5px">${display.length} santri</span>
          </div>
          <div class="table-wrap"><table class="clay-table table-wide">
            <thead><tr><th class="center" style="width:40px">No</th><th>Santri</th><th>Nominal</th><th>Jatuh Tempo</th><th>Status</th><th>Pembayaran</th><th>Aksi</th></tr></thead>
            <tbody>${bodyRows || '<tr><td colspan="7"><div class="empty">Tidak ada data santri.</div></td></tr>'}</tbody>
          </table></div>
        </div>`;

      document.getElementById('spp-bulan').onchange = e => { curBulan = e.target.value || curBulan; renderSpp(); };
      document.getElementById('spp-halaqah').onchange = e => { curHalaqah = e.target.value; renderSpp(); };
      document.getElementById('spp-status').onchange = e => { curStatus = e.target.value; renderSpp(); };
      Shared.bindSearchInput(document.getElementById('spp-cari'), () => { curCari = document.getElementById('spp-cari').value; renderSpp(); });

      document.getElementById('spp-cfg-btn').onclick = () => {
        UI.openModal({
          title: 'Pengaturan SPP & Jatuh Tempo',
          bodyHTML: `
            ${UI.field('Nominal SPP Default / Bulan (Rp)', `<input type="number" class="clay-input" id="cfg-spp-nom" min="0" step="1000" value="${cfg.nominal}">`)}
            ${UI.field('Tanggal Jatuh Tempo Tiap Bulan (1–28)', `<input type="number" class="clay-input" id="cfg-spp-due" min="1" max="28" value="${cfg.dueDay}"><div class="muted" style="font-size:12px;margin-top:4px">Santri yang belum membayar melewati tanggal ini otomatis berstatus <b>Jatuh Tempo</b>.</div>`)}
          `,
          actions: [
            { label: 'Batal', role: 'cancel' },
            { label: 'Simpan', role: 'primary', onClick: async (m) => {
              db.settings.sppNominal = Math.max(0, parseInt(m.querySelector('#cfg-spp-nom').value, 10) || 0);
              const d = parseInt(m.querySelector('#cfg-spp-due').value, 10);
              db.settings.sppJatuhTempo = (d >= 1 && d <= 28) ? d : 10;
              if (await Store.save()) {
                UI.closeModal();
                UI.toast('Pengaturan SPP disimpan ✓', 'success');
                renderSpp();
              }
            }}
          ]
        });
      };

      const expBtn = document.getElementById('spp-export');
      if (expBtn) expBtn.onclick = () => {
        Shared.downloadXlsx('Laporan_SPP_' + curBulan, [{
          name: 'SPP_' + curBulan,
          columns: [
            { key: 'nama', label: 'Nama Santri' }, { key: 'halaqah', label: 'Halaqah' },
            { key: 'nominal', label: 'Nominal' }, { key: 'jatuhTempo', label: 'Jatuh Tempo' },
            { key: 'status', label: 'Status' }, { key: 'tanggalBayar', label: 'Tanggal Bayar' },
            { key: 'metode', label: 'Metode' }, { key: 'catatan', label: 'Catatan' }
          ],
          rows: display.map(r => ({
            nama: r.s.nama, halaqah: Store.halaqahSummaryForSantri(r.s),
            nominal: r.paidRec ? r.paidRec.nominal : r.nominal, jatuhTempo: r.dueDate,
            status: r.status, tanggalBayar: r.paidRec ? (r.paidRec.tanggalBayar || '') : '',
            metode: r.paidRec ? (r.paidRec.metode || '') : '', catatan: r.paidRec ? (r.paidRec.catatan || '') : ''
          }))
        }]);
      };

      document.querySelectorAll('[data-spp-pay]').forEach(btn => {
        btn.onclick = () => {
          const r = allRows.find(x => x.s.id === btn.dataset.sppPay);
          if (!r) return;
          UI.openModal({
            title: 'Catat Pembayaran SPP — ' + r.s.nama,
            bodyHTML: `
              <div class="muted" style="font-size:12.5px;margin-bottom:8px">Periode: <b>${UI.esc(Shared.bulanLabel(curBulan))}</b></div>
              ${UI.field('Nominal Dibayar (Rp)', `<input type="number" class="clay-input" id="pay-nom" min="0" value="${r.nominal}">`)}
              <div class="row">
                <div style="flex:1">${UI.field('Tanggal Bayar', `<input type="date" class="clay-input" id="pay-tgl" value="${Store.todayStr()}">`)}</div>
                <div style="flex:1">${UI.field('Metode', `<select class="clay-select" id="pay-met"><option>Tunai</option><option>Transfer</option><option>QRIS</option></select>`)}</div>
              </div>
              ${UI.field('Catatan (opsional)', `<input class="clay-input" id="pay-cat" placeholder="Contoh: Lunas bulan ini">`)}
            `,
            actions: [
              { label: 'Batal', role: 'cancel' },
              { label: 'Simpan Pembayaran', role: 'primary', onClick: async (m) => {
                if (!Array.isArray(db.pembayaranSpp)) db.pembayaranSpp = [];
                db.pembayaranSpp.push({
                  id: Store.uid('spp'),
                  santriId: r.s.id,
                  bulan: curBulan,
                  nominal: Math.max(0, parseInt(m.querySelector('#pay-nom').value, 10) || 0),
                  tanggalBayar: m.querySelector('#pay-tgl').value || Store.todayStr(),
                  metode: m.querySelector('#pay-met').value || 'Tunai',
                  status: 'Lunas',
                  catatan: m.querySelector('#pay-cat').value.trim(),
                  _created: Date.now()
                });
                if (await Store.save()) {
                  Store.log('Catat SPP ' + r.s.nama + ' (' + curBulan + ')');
                  UI.closeModal();
                  UI.toast('Pembayaran SPP dicatat ✓', 'success');
                  renderSpp();
                }
              }}
            ]
          });
        };
      });

      document.querySelectorAll('[data-spp-del]').forEach(btn => {
        btn.onclick = () => {
          UI.confirmDialog('Batalkan Pembayaran', 'Yakin membatalkan catatan lunas SPP ini?', async () => {
            db.pembayaranSpp = (db.pembayaranSpp || []).filter(p => p.id !== btn.dataset.sppDel);
            if (await Store.save()) { UI.toast('Pembayaran dibatalkan', 'info'); renderSpp(); }
          });
        };
      });

      document.querySelectorAll('[data-spp-wa-tagih], [data-spp-wa-struk]').forEach(btn => {
        btn.onclick = async () => {
          const isStruk = !!btn.dataset.sppWaStruk;
          const sid = btn.dataset.sppWaStruk || btn.dataset.sppWaTagih;
          const r = allRows.find(x => x.s.id === sid);
          if (!r) return;
          const lembaga = (db.settings && db.settings.namaLembaga) || 'Tahfidzku';
          const msg = isStruk
            ? `*BUKTI PEMBAYARAN SPP - ${lembaga}*\n\nAssalamu'alaikum Wali dari *${r.s.nama}*.\nAlhamdulillah, pembayaran SPP bulan *${Shared.bulanLabel(curBulan)}* sebesar *${fmtRp(r.paidRec?.nominal || r.nominal)}* (${r.paidRec?.metode || 'Tunai'}) telah tercatat *LUNAS* pada ${UI.fmtDate(r.paidRec?.tanggalBayar || '')}.\nJazakumullahu khairan.`
            : `*PENGINGAT SPP - ${lembaga}*\n\nAssalamu'alaikum Wali dari *${r.s.nama}*.\nMenginformasikan tagihan SPP bulan *${Shared.bulanLabel(curBulan)}* sebesar *${fmtRp(r.nominal)}* (jatuh tempo ${UI.fmtDate(r.dueDate)}).\nMohon konfirmasi apabila sudah melakukan pembayaran. Jazakumullahu khairan.`;
          const ok = await Store.waSendWali(r.s.id, msg);
          UI.toast(ok ? 'Pesan WA masuk antrian kirim ✓' : 'Gagal mengirim WA (cek WA Bridge)', ok ? 'success' : 'error');
        };
      });
    }

    renderSpp();
  }

  return { nav, dashboard, liveMonitor, santri, ustadz, halaqah, master, absensiUstadz, riwayat, laporan, laporanMurojaah, raport, monitoring, ujian, rekapKehadiran, rekapSetoran, notif, talim, adminLibur, spp, settings, superuserPanel, importSantriDialog };
})();
