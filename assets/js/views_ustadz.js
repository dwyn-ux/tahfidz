/* ============================================================
   Tahfidzku — Ustadz Views
   ============================================================ */
const Ustadz = (() => {

  function nav(active) {
    const session = Store.getSession();
    const unreadCount = session ? Store.notifFor(session.userId).filter(n => !n.read).length : 0;
    const notifLabel = 'Notifikasi' + (unreadCount > 0 ? ` <span class="badge blue sm" style="margin-left:4px">${unreadCount}</span>` : '');
    const items = [
      { group: 'Utama' },
      { view: 'ustadz_dashboard', label: 'Dashboard', icon: Shared.icon('dashboard'), active: active === 'ustadz_dashboard' },
      { group: 'Aktivitas Harian' },
      { view: 'ustadz_absensi', feature: 'presensi', label: 'Absensi Santri', icon: Shared.icon('presensi'), active: active === 'ustadz_absensi' },
      { view: 'ustadz_pembelajaran', label: 'Setoran & Hafalan', icon: Shared.icon('setoran'), active: active === 'ustadz_pembelajaran' },
      { view: 'ustadz_talim', feature: 'talim', label: 'Kajian', icon: Shared.icon('book'), active: active === 'ustadz_talim' },
      { view: 'ustadz_ujian', feature: 'raport', label: 'Penilaian Ujian', icon: Shared.icon('award'), active: active === 'ustadz_ujian' },
      { group: 'Laporan & Rekap' },
      { view: 'ustadz_rekap_setoran', feature: 'rekapSetoran', label: 'Rekap Setoran', icon: Shared.icon('setoran'), active: active === 'ustadz_rekap_setoran' },
      { view: 'ustadz_laporan', feature: 'laporanPdf', label: 'Laporan Capaian', icon: Shared.icon('laporan'), active: active === 'ustadz_laporan' },
      { view: 'ustadz_laporan_murojaah', feature: 'murojaah', label: 'Laporan Murojaah', icon: Shared.icon('award'), active: active === 'ustadz_laporan_murojaah' },
      { view: 'ustadz_raport', feature: 'raport', label: 'Raport Santri', icon: Shared.icon('award'), active: active === 'ustadz_raport' },
      { view: 'ustadz_riwayat', label: 'Riwayat Setoran', icon: Shared.icon('riwayat'), active: active === 'ustadz_riwayat' },
      { group: 'Lainnya' },
      { view: 'quran', feature: 'quran', label: 'Al-Qur\'an Digital', icon: Shared.icon('quran'), active: active === 'quran' },
      { view: 'ustadz_notif', feature: 'notifikasi', label: notifLabel, icon: Shared.icon('bell'), active: active === 'ustadz_notif' }
    ];
    return items.filter(it => (!it.feature || Store.hasFeature(it.feature)) && (it.view !== 'ustadz_raport' || Store.raportMenuAllowed()));
  }

  // _scope: 'saya' (ustadz hanya halaqahnya) atau 'all' (admin lihat semua)
  let _scope = 'saya';

  // Tentukan konteks berdasarkan session: admin membuka view ini untuk semua data.
  function ctx() {
    const s = Store.getSession();
    return (s && s.role === 'admin') ? { role: 'admin', scope: 'all' } : { role: 'ustadz', scope: 'saya' };
  }

  // Saat WA otomatis dimatikan, penyimpanan tidak perlu memunculkan toast
  // pengiriman apa pun. Ustadz cukup menerima konfirmasi "Tersimpan".
  function formatPesanSetoranWA({ santri, awal, hingga, jumlah, nilai, keterangan, tanggal }) {
    const d = Store.get();
    const lembaga = (d.settings && d.settings.namaLembaga ? d.settings.namaLembaga.trim().toUpperCase() : "PONDOK PESANTREN ASH-SHIDDIQ");
    const k = Store.kelasForSantri ? Store.kelasForSantri(santri) : (santri.kelas || '');
    const t = Store.tingkatForSantri ? Store.tingkatForSantri(santri) : (santri.tingkat || '');
    const kelas = (t && k) ? (t + ' - Kelas ' + k) : (k ? ('Kelas ' + k) : (t || '-'));

    const now = new Date();
    let tglStr;
    try {
      const tDate = tanggal ? new Date(tanggal + 'T12:00:00') : now;
      tglStr = tDate.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    } catch (_) {
      tglStr = tanggal || Store.todayStr();
    }
    const jamStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':') + ' WIB';

    const flags = (typeof Store.waReportContentSettings === 'function')
      ? Store.waReportContentSettings()
      : ((d.settings && d.settings.waReportContent) || { kehadiran: true, rincianSesi: true, hafalan: true, nilai: true, catatan: true });

    const lines = [];
    if (flags.hafalan !== false) {
      lines.push(`Awal             : ${awal || '-'}`);
      lines.push(`Hingga           : ${hingga || '-'}`);
      lines.push(`Jumlah Hafalan : ${jumlah || '-'}`);
    }
    if (flags.nilai !== false) {
      lines.push(`Nilai : ${nilai !== undefined && nilai !== null && nilai !== '' ? nilai : '-'}`);
    }
    if (flags.catatan !== false) {
      lines.push(`Keterangan      :  ${keterangan || '-'}`);
    }

    const laporanBlock = lines.length ? `\n*Laporan*\n${lines.join('\n')}\n` : '';

    const namaWali = (santri.namaWali && String(santri.namaWali).trim()) ? `Bpk/Ibu ${santri.namaWali}` : 'Orang Tua / Wali';

    return `*INFORMASI CAPAIAN TAHFIDZ AL_QUR'AN SANTRI*
*${lembaga}*

Kepada Yth. : ${namaWali}
Nama Santri : ${santri.nama || '-'}
Kelas       : ${kelas}
Tanggal     : ${tglStr}
Waktu       : ${jamStr}
${laporanBlock}
Demikian Laporan Tahfidz Al-Qur'an kami sampaikan semoga menjadi Investasi Akhirat Keluarga kelak. Amiin`;
  }

  function waReport(santriId, message) {
    try {
      if (!Store.hasFeature('whatsapp')) return Promise.resolve(false);
      const tr = Store.waAutoTriggerSettings();
      if (!tr.setoran) return Promise.resolve(false);
      if (!Store.waAutoEnabled()) return Promise.resolve(false);
      return Store.waSendWali(santriId, message).then(ok => {
        UI.toast(ok ? 'WA terkirim ke wali ✓' : 'WA gagal dikirim ke wali (cek Log WhatsApp di Admin)', ok ? 'success' : 'error');
      }).catch(err => {
        console.warn('waReport error:', err);
      });
    } catch (e) {
      console.warn('waReport catch:', e);
      return Promise.resolve(false);
    }
  }

  function myHalaqah() {
    if (_scope === 'all') return null; // admin: tidak terikat 1 halaqah
    const session = Store.getSession();
    const u = Store.findUstadz(session.refId);
    const h = Store.findHalaqahForUstadz(u);
    return h ? h.nama : (u ? u.halaqah : null);
  }
  function myHalaqahs() {
    const db = Store.get();
    if (_scope === 'all') return db.halaqah || [];
    const session = Store.getSession();
    const u = Store.findUstadz(session.refId);
    if (!u) return [];
    const list = (db.halaqah || []).filter(h => Store.halaqahHasUstadz(h, u));
    if (list.length) return list;
    const fallback = Store.findHalaqahForUstadz(u);
    return fallback ? [fallback] : [];
  }
  function mySantri(program) {
    const db = Store.get();
    if (_scope === 'all') return db.santri; // admin: semua santri
    const h = myHalaqah();
    return h ? db.santri.filter(s => Store.santriHasHalaqah(s, h, program) || (Store.santriHasHalaqah(s, h) && program === 'Mutqin' && (db.mutqin || []).some(m => m.santriId === s.id))) : [];
  }
  // ustadzId yang dicatat: ustadz session, atau ustadz halaqah santri (jika admin)
  function ustadzIdFor(santriId, program) {
    const session = Store.getSession();
    if (session && session.role === 'ustadz') return session.refId;
    const s = Store.findSantri(santriId);
    if (!s) return null;
    const h = Store.halaqahForSantriProgram(s, program || s.level);
    if (!h) return null;
    const u = Store.findUstadzByName(h.ustadz);
    return u ? u.id : null;
  }

  /* ---------------- Dashboard ---------------- */
  function dashboard() {
    const c = ctx(); _scope = c.scope;
    Store.checkSetoranTerlewat();
    Shared.shell(c.role, nav('ustadz_dashboard'), '');
    Shared.setHeader('Dashboard Ustadz', myHalaqah() || '');
    const db = Store.get();
    const santri = mySantri();
    const t = Store.todayStr();
    // Rekap memakai satu status per sesi walau beberapa ustadz sama-sama
    // mencatat halaqah yang sama.
    const sesiAktifList = Store.sesiList();
    const hadirHariIni = Store.dedupeKehadiran(db.kehadiran.filter(k => k.tanggal === t && santri.some(x => x.id === k.santriId)));
    const sesiStats = sesiAktifList.map(s => {
      const records = hadirHariIni.filter(k => k.sesi === s);
      const h = records.filter(k => k.status === 'Hadir').length;
      const i = records.filter(k => k.status === 'Izin').length;
      const b = santri.length - records.length;
      return { s, h, i, b };
    });
    // Ustadz juga punya absensi sendiri; tampilkan ringkasannya di dashboard
    // supaya bisa absen tanpa membuka halaman absensi.
    const session = Store.getSession();
    const selfUstadz = (c.role === 'ustadz' && session) ? Store.findUstadz(session.refId) : null;
    const sesiAktif = sesiSaatIni();
    const hasPresensi = Store.hasFeature('presensi');
    const recSelfUstadz = (selfUstadz && hasPresensi) ? Store.absensiUstadzOf(selfUstadz.id, t, sesiAktif) : null;
    const statusGuruLabel = recSelfUstadz ? recSelfUstadz.status : 'Belum Absen';
    const absenUstadzCard = selfUstadz ? `
      <div class="section-title mt">Absensi Ustadz Hari Ini</div>
      ${sesiAktifList.map(s => {
      const rec = Store.absensiUstadzOf(selfUstadz.id, t, s);
      return `<div class="row center" style="justify-content:space-between;padding:5px 0">
          <span style="font-size:13px">${UI.esc(s)}</span>
          ${rec ? `<span class="badge ${statusBadgeClass(rec.status)}">${UI.esc(rec.status)} ${UI.fmtDateTime(rec.waktu)}</span>` : '<span class="muted" style="font-size:12px">Belum absen</span>'}
        </div>`;
    }).join('')}
      ${recSelfUstadz
        ? `<button class="clay-btn ghost mt" type="button" disabled style="width:100%;justify-content:center;opacity:.85;cursor:not-allowed">Sudah Absen (${UI.esc(recSelfUstadz.status)}) · Sesi ${UI.esc(sesiAktif)}</button>`
        : `<button class="clay-btn primary mt" id="btn-dashboard-absen-ustadz" style="width:100%;justify-content:center">Absen Ustadz</button>`}` : '';
    const stAktif = sesiStats.find(s => s.s === sesiAktif) || { h: 0 };
    const setoranHariIniCount = santri.filter(s =>
      (db.ziyadahHafalan || []).some(z => z.tanggal === t && z.santriId === s.id) ||
      (db.tahsin || []).some(th => th.tanggal === t && th.santriId === s.id) ||
      (db.mutqin || []).some(m => m.tanggal === t && m.santriId === s.id) ||
      (db.ziyadahBacaan || []).some(zb => zb.tanggal === t && zb.santriId === s.id)
    ).length;

    document.getElementById('view-content').innerHTML = `
      <div class="grid kpi mb">
        ${Shared.statCard(Shared.ICONS.users, santri.length, 'Santri di Halaqah', 'var(--primary)')}
        ${hasPresensi ? Shared.statCard(Shared.ICONS.presensi, stAktif.h + ' / ' + santri.length, 'Presensi Sesi ' + sesiAktif, '#2563eb') : ''}
        ${Shared.statCard(Shared.ICONS.setoran, setoranHariIniCount + ' Santri', 'Sudah Setoran Hari Ini', '#10b981')}
        ${hasPresensi ? Shared.statCard(Shared.ICONS.teacher, statusGuruLabel, 'Status Absensi Ustadz', recSelfUstadz ? '#10b981' : '#f59e0b') : ''}
      </div>
      <div class="grid cols-2">
        <div class="clay-card">
          <div class="section-title">${hasPresensi ? 'Menu Cepat &amp; Absensi Sesi' : 'Menu Cepat'}</div>
          <div class="row mb">
            ${hasPresensi ? `<button class="clay-btn primary" data-go="ustadz_absensi">Buka Absensi Sesi ${UI.esc(sesiAktif)}</button>` : ''}
            <button class="clay-btn secondary" data-go="ustadz_pembelajaran">Setoran &amp; Hafalan</button>
            ${Store.hasFeature('raport') ? '<button class="clay-btn ghost" data-go="ustadz_ujian">Penilaian Ujian</button>' : ''}
            ${(Store.hasFeature('raport') && Store.raportMenuAllowed()) ? '<button class="clay-btn ghost" data-go="ustadz_raport">Raport Halaqah</button>' : ''}
            ${(selfUstadz && hasPresensi) ? `<button class="clay-btn ghost" id="btn-dashboard-liburkan" style="color:#6d28d9;border-color:#ddd6fe">Liburkan Halaqah</button>` : ''}
          </div>
          ${hasPresensi ? `
            <div class="section-title" style="margin-top:20px">Kehadiran Santri Per Sesi Hari Ini</div>
            <div class="grid" style="grid-template-columns:repeat(auto-fit, minmax(95px, 1fr));gap:8px;margin-bottom:14px">
              ${sesiStats.map(st => `
                <div style="background:var(--slate-50);border:1px solid var(--border);border-radius:var(--radius-md);padding:10px;text-align:center">
                  <div style="font-size:11.5px;color:var(--text-soft);font-weight:600">${st.s}</div>
                  <div style="font-size:16px;font-weight:700;color:var(--text);margin-top:2px">${st.h} <span style="font-size:11px;font-weight:normal" class="muted">/ ${santri.length}</span></div>
                </div>
              `).join('')}
            </div>
            ${absenUstadzCard}
          ` : ''}
        </div>
        <div class="clay-card">
          <div class="row center" style="justify-content:space-between;margin-bottom:12px">
            <div class="section-title" style="margin:0">Daftar Santri Halaqah</div>
            <span class="badge gray sm">${santri.length} Santri</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px">
            ${santri.map(s => {
              const h = Store.totalHafalanSantri(s.id);
              return `<div class="row center" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--slate-100)">
                <div>
                  <b style="font-size:13px;color:var(--text)">${UI.esc(s.nama)}</b>
                  <div class="muted" style="font-size:11.5px">${UI.esc(Store.programSummaryForSantri(s))}</div>
                </div>
                <span class="badge green sm">${h ? formatHafalan(h) : '-'}</span>
              </div>`;
            }).join('') || '<div class="empty">Tidak ada santri.</div>'}
          </div>
        </div>
      </div>`;
    document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => App.navigate(b.dataset.go));
    const btnAbsen = document.getElementById('btn-dashboard-absen-ustadz');
    if (btnAbsen) btnAbsen.onclick = () => dialogAbsenUstadz(selfUstadz, sesiSaatIni(), t, () => dashboard());
    const btnDashLibur = document.getElementById('btn-dashboard-liburkan');
    if (btnDashLibur) btnDashLibur.onclick = () => dialogLiburkanHalaqah(selfUstadz, myHalaqah(), sesiSaatIni(), t, () => dashboard());
  }

  /* ---------------- Absensi (multi-sesi dinamis) ---------------- */
  const STATUS_USTADZ = ['Hadir', 'Izin', 'Sakit', 'Libur'];

  function parseMenit(hhmm) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return 0;
    return (parseInt(m[1], 10) || 0) * 60 + (parseInt(m[2], 10) || 0);
  }

  function sesiSaatIni(now = new Date()) {
    if (!now || typeof now.getHours !== 'function' || typeof now.getMinutes !== 'function') {
      now = new Date();
    }
    const list = Store.sesiConfig().slice().sort((a, b) => parseMenit(a.jamMulai) - parseMenit(b.jamMulai));
    if (!list.length) return 'Subuh';
    const menit = Number(now.getHours()) * 60 + Number(now.getMinutes());
    for (let i = 0; i < list.length; i++) {
      if (menit <= parseMenit(list[i].jamSelesai)) return list[i].nama;
    }
    return list[list.length - 1].nama;
  }

  // Dipakai layar lain (mis. penanda sesi otomatis di halaman absensi) tanpa
  // perlu ikut menyalin tabel batas jam di atas.
  function sesiUntukWaktu(now) {
    return sesiSaatIni(now);
  }

  function statusBadgeClass(status) {
    return status === 'Hadir' ? 'green' : status === 'Izin' ? 'warn' : status === 'Sakit' ? 'blue' : status === 'Libur' ? 'purple' : 'danger';
  }

  function paintStatusButton(btn, status) {
    btn.className = 'clay-btn sm ghost';
    btn.style = '';
    if (status === 'Hadir') btn.className = 'clay-btn sm primary';
    if (status === 'Izin') { btn.className = 'clay-btn sm'; btn.style = 'background:#fffbeb;color:#b45309;border:1px solid #fde68a;font-weight:600'; }
    if (status === 'Sakit') { btn.className = 'clay-btn sm'; btn.style = 'background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;font-weight:600'; }
    if (status === 'Alfa') btn.className = 'clay-btn sm danger';
    if (status === 'Libur') { btn.className = 'clay-btn sm'; btn.style = 'background:#f5f3ff;color:#6d28d9;border:1px solid #ddd6fe;font-weight:600'; }
  }

  /* Dialog absen ustadz sendiri. Dipakai dari dashboard dan dari halaman
     absensi; status tersimpan per (tanggal, sesi) sehingga koreksi memperbarui
     catatan yang sama. */
  function dialogAbsenUstadz(ustadz, sesi, tanggal, onDone) {
    if (!ustadz) return;
    const existing = Store.absensiUstadzOf(ustadz.id, tanggal, sesi);
    const isStaffUstadz = _scope !== 'all';
    if (existing && isStaffUstadz) {
      UI.openModal({
        title: 'Absensi Ustadz',
        sub: ustadz.nama + ' - ' + UI.fmtDate(tanggal) + ' - Sesi ' + sesi,
        bodyHTML: `<div class="clay-card pad-sm" style="background:var(--bg)">
          <div class="row center" style="gap:8px;margin-bottom:6px">
            <span class="badge ${statusBadgeClass(existing.status)}">${UI.esc(existing.status)}</span>
            <b>Absensi sesi ini sudah tercatat</b>
          </div>
          <div class="muted" style="font-size:12.5px">Dicatat pada ${UI.fmtDateTime(existing.waktu)}${existing.catatan ? ' · ' + UI.esc(existing.catatan) : ''}.</div>
          <div class="muted" style="font-size:12px;margin-top:6px">Ustadz tidak dapat mengulang absensi pada sesi yang sama. Hubungi Admin jika perlu koreksi.</div>
        </div>`,
        actions: [{ label: 'Tutup', cls: 'primary', onClick: (m, c) => { c(); if (onDone) onDone(null); } }]
      });
      return;
    }
    const picked = { status: (existing && existing.status) || (tanggal === Store.todayStr() ? 'Hadir' : '') };
    const halaqah = Store.findHalaqahForUstadz(ustadz);
    const hNama = halaqah ? halaqah.nama : (ustadz.halaqah || 'Halaqah');

    const { modal } = UI.openModal({
      title: 'Absensi Ustadz',
      sub: ustadz.nama + ' - ' + UI.fmtDate(tanggal) + ' - Sesi ' + sesi,
      dismissable: false,
      bodyHTML: `
        <div class="muted" style="font-size:13px;margin-bottom:10px">Absen diri dulu sebelum mengabsen Santri. Jika berhalangan, pilih <b>Sakit</b> atau <b>Izin</b>; absensi santri tetap bisa diisi bila halaqah diasuh pengganti. Pilih <b>Libur</b> bila halaqah ditiadakan.</div>
        <div class="row" style="gap:6px;flex-wrap:wrap" id="au-status">
          ${STATUS_USTADZ.map(s => `<button type="button" class="clay-btn sm ghost" data-au-st="${UI.esc(s)}">${UI.esc(s)}</button>`).join('')}
        </div>
        <div id="au-libur-info" style="display:${picked.status === 'Libur' ? 'block' : 'none'};margin-top:10px;padding:8px 12px;background:#faf5ff;border-radius:var(--radius-md);border:1px solid #e9d5ff">
          <div style="font-size:12px;color:#7e22ce">
            <b>Mode Libur Halaqah:</b> Seluruh santri di <b>${UI.esc(hNama)}</b> akan otomatis dicatat sebagai <b>Libur</b> pada sesi ${UI.esc(sesi)} dan tidak terhitung Alfa.
          </div>
        </div>
        <div class="mt">
          ${UI.field('Catatan / Keterangan (opsional)', `<input class="clay-input" id="au-catatan" placeholder="${picked.status === 'Libur' ? 'Contoh: Ada kegiatan pesantren / Rihlah santri' : 'Contoh: diasuh ustadz pengganti'}" value="${UI.esc((existing && existing.catatan) || '')}">`)}
        </div>
        ${existing ? `<div class="muted" style="font-size:12px;margin-top:8px">Sudah absen (${UI.esc(existing.status)}) pukul ${UI.fmtDateTime(existing.waktu)}. Simpan lagi untuk mengoreksi.</div>` : ''}`,
      actions: [
        { label: 'Nanti Saja', cls: 'ghost', onClick: (m, c) => { c(); if (onDone) onDone(null); } },
        {
          label: 'Simpan & Lanjut', cls: 'primary',
          onClick: async (m, c) => {
            if (!picked.status) {
              UI.toast('Pilih status absensi ustadz terlebih dahulu', 'error');
              return;
            }
            const input = m.querySelector('#au-catatan');
            const catatan = input ? input.value.trim() : '';
            let ok = false;
            if (picked.status === 'Libur') {
              ok = await Store.liburkanHalaqah(ustadz.id, [sesi], hNama, catatan || 'Ada kegiatan / Libur', tanggal);
              if (ok) UI.toast('Halaqah ' + hNama + ' diliburkan untuk sesi ' + sesi + ' ✓', 'success');
            } else {
              ok = await Store.simpanAbsensiUstadz(ustadz.id, sesi, picked.status, catatan, tanggal);
              if (ok) {
                Store.log('Absensi ustadz ' + picked.status + ' ' + sesi);
                UI.toast('Absensi ustadz ' + picked.status + ' tersimpan', 'success');
              }
            }
            if (!ok) return;
            c();
            if (onDone) onDone(picked.status);
          }
        }
      ]
    });
    modal.querySelectorAll('[data-au-st]').forEach(btn => {
      if (btn.dataset.auSt === picked.status) paintStatusButton(btn, picked.status);
      btn.onclick = () => {
        picked.status = btn.dataset.auSt;
        modal.querySelectorAll('[data-au-st]').forEach(b => paintStatusButton(b, b.dataset.auSt === picked.status ? picked.status : ''));
        const liburInfo = modal.querySelector('#au-libur-info');
        if (liburInfo) liburInfo.style.display = picked.status === 'Libur' ? 'block' : 'none';
        const input = modal.querySelector('#au-catatan');
        if (input && !input.value) {
          input.placeholder = picked.status === 'Libur' ? 'Contoh: Ada kegiatan pesantren / Rihlah santri' : 'Contoh: diasuh ustadz pengganti';
        }
      };
    });
  }

  /* Dialog khusus meliburkan halaqah. Ustadz bisa memilih hanya sesi ini atau semua sesi hari ini,
     lengkap dengan alasan kegiatan yang dicatat ke absensi ustadz dan seluruh santri di halaqah. */
  function dialogLiburkanHalaqah(ustadz, halaqahNama, initialSesi, tanggal, onDone) {
    if (!ustadz) return;
    const t = tanggal || Store.todayStr();
    const halaqah = halaqahNama ? Store.findHalaqahByName(halaqahNama) : Store.findHalaqahForUstadz(ustadz);
    const hNama = halaqah ? halaqah.nama : (ustadz.halaqah || halaqahNama || 'Halaqah');
    const sesiAllList = Store.sesiList();
    const existingAU = Store.absensiUstadzOf(ustadz.id, t, initialSesi);
    const existingCatatan = (existingAU && existingAU.catatan) || '';

    const { modal } = UI.openModal({
      title: 'Liburkan Halaqah',
      sub: `${hNama} — ${UI.fmtDate(t)}`,
      dismissable: false,
      bodyHTML: `
        <div style="font-size:13px;color:var(--text-soft);margin-bottom:12px">
          Gunakan menu ini jika ada kegiatan/acara dan halaqah ditiadakan. Absensi ustadz dan seluruh santri di halaqah ini akan otomatis dicatat <b>Libur</b> sehingga tidak terhitung sebagai Alfa.
        </div>
        <div style="margin-bottom:12px">
          ${UI.field('Tanggal Libur', `<input type="date" class="clay-input" id="libur-tanggal-input" value="${UI.esc(t)}">`)}
          <div class="muted" style="font-size:11px;margin-top:4px">Pilih tanggal lampau, hari ini, atau jadwalkan libur ke depan.</div>
        </div>
        <div class="field-label">Pilih Sesi yang Diliburkan</div>
        <div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap">
          <label class="clay-card pad-sm" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;padding:8px 12px;margin:0">
            <input type="radio" name="libur-scope" value="sesi" checked>
            <span>Hanya Sesi <b>${UI.esc(initialSesi)}</b></span>
          </label>
          <label class="clay-card pad-sm" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;padding:8px 12px;margin:0">
            <input type="radio" name="libur-scope" value="hari">
            <span data-libur-hari-label>Semua Sesi Hari Ini (${sesiAllList.length} Sesi)</span>
          </label>
          <label class="clay-card pad-sm" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;padding:8px 12px;margin:0">
            <input type="radio" name="libur-scope" value="custom">
            <span>Pilih Sesi Tertentu</span>
          </label>
        </div>
        <div id="libur-sesi-custom" style="display:none;margin-bottom:12px;padding:8px 12px;background:var(--bg);border-radius:var(--radius-md)">
          <div class="muted" style="font-size:12px;margin-bottom:6px">Centang sesi yang diliburkan:</div>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            ${sesiAllList.map(s => `<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" data-libur-sesi-check value="${UI.esc(s)}" ${s === initialSesi ? 'checked' : ''}> ${UI.esc(s)}</label>`).join('')}
          </div>
        </div>
        <div class="mt">
          <label class="field-label">Keterangan / Alasan Kegiatan</label>
          <input class="clay-input" id="libur-alasan" placeholder="Contoh: Ada kegiatan gotong royong / Rihlah santri / Libur bersama" value="${UI.esc(existingCatatan)}">
          <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">
            <span class="muted" style="font-size:11px;align-self:center">Contoh cepat:</span>
            ${['Kegiatan Lembaga', 'Kerja Bakti', 'Rihlah / Outing', 'Kajian Akbar', 'Ujian Sekolah', 'Libur Nasional'].map(tag =>
              `<button type="button" class="clay-btn sm ghost" data-tag-alasan="${UI.esc(tag)}" style="font-size:11px;padding:2px 8px">${UI.esc(tag)}</button>`
            ).join('')}
          </div>
        </div>
        <div class="clay-card pad-sm mt" style="background:#faf5ff;border:1px solid #e9d5ff">
          <div style="font-size:12px;color:#6b21a8">
            Santri yang terdaftar di <b>${UI.esc(hNama)}</b> akan otomatis mendapatkan status <b>Libur</b> pada sesi tersebut.
          </div>
        </div>`,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        {
          label: 'Liburkan Halaqah', cls: 'primary',
          onClick: async (m, c) => {
            const alasan = (m.querySelector('#libur-alasan')?.value || '').trim() || 'Ada kegiatan / Libur';
            const tgl = m.querySelector('#libur-tanggal-input')?.value || t;
            const scope = m.querySelector('input[name="libur-scope"]:checked')?.value || 'sesi';
            let sesiList = [initialSesi];
            if (scope === 'hari') {
              sesiList = sesiAllList.slice();
            } else if (scope === 'custom') {
              sesiList = [...m.querySelectorAll('[data-libur-sesi-check]:checked')].map(cb => cb.value);
              if (!sesiList.length) {
                UI.toast('Pilih minimal satu sesi', 'error');
                return;
              }
            }

            const ok = await Store.liburkanHalaqah(ustadz.id, sesiList, hNama, alasan, tgl);
            if (ok) {
              UI.toast(`Halaqah ${hNama} diliburkan ${UI.fmtDate(tgl)} (${sesiList.join(', ')}) ✓`, 'success');
              c();
              if (onDone) onDone(sesiList);
            }
          }
        }
      ]
    });

    modal.querySelectorAll('input[name="libur-scope"]').forEach(radio => {
      radio.onchange = () => {
        const customDiv = modal.querySelector('#libur-sesi-custom');
        if (customDiv) customDiv.style.display = radio.value === 'custom' ? 'block' : 'none';
      };
    });

    // Tanggal bisa berbeda dari hari ini; perbarui sub judul & label "Hari Ini"
    // agar pilihan sesi tetap jelas untuk tanggal terpilih.
    const tanggalInput = modal.querySelector('#libur-tanggal-input');
    if (tanggalInput) {
      tanggalInput.onchange = () => {
        const tgl = tanggalInput.value || t;
        const sub = modal.querySelector('.modal-sub');
        if (sub) sub.textContent = `${hNama} — ${UI.fmtDate(tgl)}`;
        const hariLabel = modal.querySelector('[data-libur-hari-label]');
        if (hariLabel) hariLabel.textContent = (tgl === Store.todayStr() ? 'Semua Sesi Hari Ini' : 'Semua Sesi Tanggal Terpilih') + ` (${sesiAllList.length} Sesi)`;
      };
    }

    modal.querySelectorAll('[data-tag-alasan]').forEach(btn => {
      btn.onclick = () => {
        const input = modal.querySelector('#libur-alasan');
        if (input) {
          input.value = btn.dataset.tagAlasan;
          input.focus();
        }
      };
    });
  }

  /* Konfirmasi membatalkan status libur untuk membuka kembali sesi */
  function batalLiburConfirm(ustadz, halaqahNama, sesi, tanggal, onDone) {
    if (!ustadz) return;
    const t = tanggal || Store.todayStr();
    const hNama = halaqahNama || (ustadz.halaqah || 'Halaqah');
    UI.confirmDialog(
      'Batalkan Status Libur',
      `Status libur pada sesi <b>${UI.esc(sesi)}</b> (${UI.fmtDate(t)}) untuk halaqah <b>${UI.esc(hNama)}</b> akan dibatalkan sehingga sesi dapat diabsen secara normal kembali. Lanjutkan?`,
      async () => {
        const ok = await Store.batalkanLiburHalaqah(ustadz.id, [sesi], hNama, t);
        if (ok) {
          UI.toast(`Status libur sesi ${sesi} dibatalkan`, 'info');
          if (onDone) onDone();
        }
      }
    );
  }

  function absensi(initialSesi = '') {
    const c = ctx(); _scope = c.scope;
    const isTalimSession = (s) => Store.isTalimSesi(s);
    let isTalim = isTalimSession(initialSesi);
    // Tanpa sesi dari pemanggil: pilih sesi dari jam sekarang, sehingga tombol
    // Absensi di dashboard langsung membuka sesi yang sedang berjalan.
    // Sesi yang dipilih sistem ini hanya nilai awal — ustadz tetap bebas
    // mengklik sesi lain kapan saja.
    const sesiOtomatis = !Store.sesiList().includes(initialSesi) && !isTalim;
    if (sesiOtomatis) initialSesi = sesiSaatIni();
    const navItems = (c.role === 'admin') ? Admin.nav(isTalim ? 'ustadz_talim' : 'ustadz_absensi') : nav(isTalim ? 'ustadz_talim' : 'ustadz_absensi');
    Shared.shell(c.role, navItems, '');
    Shared.setHeader(isTalim ? 'Absensi Kajian' : 'Absensi', 'Absen ustadz sendiri, lalu pilih status untuk Santri yang diabsen');
    const db = Store.get();
    // Opsi "Semua Santri" memang harus memperlihatkan seluruh roster,
    // sedangkan opsi kedua membatasi ke halaqah ustadz yang sedang login.
    const allSantri = db.santri;
    let t = Store.todayStr();
    let sesiAktif = initialSesi;
    // Penanda "Otomatis" hanya berlaku pada sesi yang dipilih sistem dan
    // hilang begitu ustadz memilih sesi sendiri.
    let sesiOtomatisAktif = sesiOtomatis;
    const ownHalaqah = myHalaqah();
    // Prioritaskan roster halaqah ustadz; seluruh santri tetap bisa dipilih
    // secara sadar bila memang perlu mencatat absensi lintas halaqah.
    let halaqahFilter = ownHalaqah || '';
    let searchTerm = '';
    let editing = null;
    // Status yang belum disimpan harus tetap ada saat daftar dirender ulang
    // karena pencarian, perpindahan filter, atau perubahan ukuran layar.
    let pendingStatus = {};
    let pendingKeterangan = {};

    // Absensi dicatat atas nama ustadz yang sedang absen. Satu halaqah boleh
    // diampu lebih dari satu ustadz, sehingga catatan antar ustadz tidak
    // saling menimpa. Admin tidak punya identitas ustadz, jadi admin bypass.
    const session = Store.getSession();
    const selfUstadz = (c.role === 'ustadz' && session) ? Store.findUstadz(session.refId) : null;
    const ustadzId = selfUstadz ? selfUstadz.id : '';
    const selfRecord = () => (selfUstadz ? Store.absensiUstadzOf(selfUstadz.id, t, sesiAktif) : null);
    // Sebelum absen, halaman tetap tampil tetapi status Santri terkunci.
    const locked = () => !selfUstadz || !selfRecord();

    // Untuk sesi Ta'lim Malam: filter menggunakan kelas (tingkat|kelas) sesuai
    // penugasan ta'lim ustadz, bukan halaqah. Kalau tidak ada penugasan atau
    // akun admin, fallback ke seluruh kelas santri aktif (bisa pilih lebih dari satu).
    const talimAssignments = isTalim ? Store.talimAssignmentsForUstadz(selfUstadz) : [];
    let talimKelasKeys = isTalim
      ? [...new Set(talimAssignments.flatMap(a => a.kelasKeys))]
      : [];
    if (isTalim && !talimKelasKeys.length) {
      const allClassKeys = new Set();
      allSantri.forEach(s => {
        const tk = Store.tingkatForSantri(s);
        const kl = Store.kelasForSantri(s);
        if (tk && kl) allClassKeys.add(Store.talimClassKey(tk, kl));
      });
      talimKelasKeys = [...allClassKeys].sort(Store.naturalKelasSort);
    }
    // Filter kelas mode Ta'lim bersifat multi pilih: satu absensi boleh
    // mencakup beberapa kelas sekaligus. Set kosong = seluruh santri,
    // setara dengan opsi "Semua Santri".
    let kelasFilters = new Set(isTalim && talimKelasKeys.length ? [talimKelasKeys[0]] : []);

    function rosterForFilter() {
      // Mode ta'lim: filter santri berdasarkan kelas (tingkat + kelas pendidikan)
      // yang sedang dicentang, bisa lebih dari satu kelas.
      if (isTalimSession(sesiAktif)) {
        if (!kelasFilters.size) return allSantri; // kosong = semua santri
        return allSantri.filter(s => kelasFilters.has(Store.talimClassKey(Store.tingkatForSantri(s), Store.kelasForSantri(s))));
      }
      // Mode normal: filter berdasarkan halaqah
      const halaqah = Store.findHalaqahByName(halaqahFilter);
      return halaqah ? allSantri.filter(s => Store.santriHasHalaqah(s, halaqah)) : allSantri;
    }

    function renderAbsensi() {
      // Pencarian nama tidak mengubah cakupan absensi yang akan disimpan.
      const roster = rosterForFilter();
      // Hanya catatan ustadz ini yang ditampilkan dan diedit, sehingga absensi
      // ustadz lain di halaqah yang sama tetap utuh.
      const sessionRecords = db.kehadiran.filter(k => k.tanggal === t && k.sesi === sesiAktif && (k.ustadzId || '') === ustadzId && roster.some(s => s.id === k.santriId));
      const hasSaved = sessionRecords.length > 0;
      const isLocked = locked();
      const isEditing = isLocked ? false : (editing === null ? !hasSaved : editing);
      // Semua baris roster tetap berada di DOM. Pencarian hanya menyembunyikan
      // baris yang tidak cocok agar kolom pencarian tidak kehilangan fokus.
      const santri = roster;
      const existing = {};
      const existingKet = {};
      sessionRecords.forEach(k => {
        existing[k.santriId] = k.status;
        existingKet[k.santriId] = k.keterangan || k.catatan || '';
      });
      const self = selfRecord();
      const isLibur = self && self.status === 'Libur';

      const isTalimNow = isTalimSession(sesiAktif);
      let countHadir = 0, countIzin = 0, countSakit = 0, countAlfa = 0, countLibur = 0;
      santri.forEach(s => {
        const cur = pendingStatus[s.id] || existing[s.id] || '';
        if (cur === 'Hadir') countHadir++;
        else if (cur === 'Izin') countIzin++;
        else if (cur === 'Sakit') countSakit++;
        else if (cur === 'Libur') countLibur++;
        else if (cur === 'Alfa') countAlfa++;
      });

      const rows = santri.map(s => {
        const cur = pendingStatus[s.id] || existing[s.id] || '';
        const curKet = pendingKeterangan[s.id] !== undefined ? pendingKeterangan[s.id] : (existingKet[s.id] || '');
        const badgeHtml = cur
          ? `<span class="badge ${statusBadgeClass(cur)}">${UI.esc(cur)}</span>`
          : `<span class="muted">Belum dipilih</span>`;

        let ketHtml = badgeHtml;
        if (cur === 'Izin' || cur === 'Sakit') {
          if (isEditing) {
            ketHtml = `<div class="row center" style="gap:6px;flex-wrap:wrap">
              ${badgeHtml}
              <input class="clay-input sm" type="text" data-ket="${s.id}" placeholder="Keterangan ${cur.toLowerCase()}..." value="${UI.esc(curKet)}" style="min-width:140px;max-width:240px;padding:3px 8px;font-size:12px;margin:0">
            </div>`;
          } else if (curKet) {
            ketHtml = `<div class="row center" style="gap:6px;flex-wrap:wrap">
              ${badgeHtml}
              <span class="muted" style="font-size:12px;font-style:italic">(${UI.esc(curKet)})</span>
            </div>`;
          }
        } else if (cur === 'Libur' && curKet) {
          ketHtml = `<div class="row center" style="gap:6px;flex-wrap:wrap">
            ${badgeHtml}
            <span class="muted" style="font-size:12px">(${UI.esc(curKet)})</span>
          </div>`;
        }

        return `<tr data-id="${s.id}">
          <td><b>${UI.esc(s.nama)}</b></td>
          <td>
            <div class="row" style="gap:6px">
              <button class="clay-btn sm ${cur === 'Hadir' ? 'primary' : 'ghost'}" data-st="Hadir" ${isEditing ? '' : 'disabled'}> Hadir</button>
              <button class="clay-btn sm ${cur === 'Izin' ? '' : 'ghost'}" data-st="Izin" style="${cur === 'Izin' ? 'background:#FACC15;color:#000' : ''}" ${isEditing ? '' : 'disabled'}> Izin</button>
              <button class="clay-btn sm ${cur === 'Sakit' ? 'secondary' : 'ghost'}" data-st="Sakit" ${isEditing ? '' : 'disabled'}> Sakit</button>
              <button class="clay-btn sm ${cur === 'Alfa' ? 'danger' : 'ghost'}" data-st="Alfa" ${isEditing ? '' : 'disabled'}> Alfa</button>
              <button class="clay-btn sm ${cur === 'Libur' ? '' : 'ghost'}" data-st="Libur" style="${cur === 'Libur' ? 'background:#a855f7;color:#fff' : ''}" ${isEditing ? '' : 'disabled'}> Libur</button>
            </div>
          </td>
          <td>${ketHtml}</td>
        </tr>`;
      }).join('');

      document.getElementById('view-content').innerHTML = `
        ${Store.isLiburLembaga(t) ? (() => {
          const info = Store.getLiburLembagaInfo(t);
          return `<div class="clay-card" style="margin-bottom:14px;border-left:4px solid #a855f7;background:#faf5ff">
            <div class="row center" style="gap:10px;flex-wrap:wrap">
              <span class="badge purple" style="font-size:13px">Libur Lembaga</span>
              <b>${UI.esc((info && info.keterangan) || 'Libur Lembaga')}</b>
              <span class="muted" style="font-size:12px">Seluruh halaqah tidak perlu diabsen hari ini.</span>
            </div>
          </div>`;
        })() : ''}
        ${selfUstadz ? (isLocked ? `
        <div class="clay-card" style="margin-bottom:14px;border-left:4px solid #F59E0B">
          <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
            <div>
              <b>Anda belum absen pada sesi ${UI.esc(sesiAktif)}</b>
              <div class="muted" style="font-size:12px">Catat kehadiran ustadz lebih dulu, baru pilih status Santri. Bila ada kegiatan, Anda bisa meliburkan halaqah.</div>
            </div>
            <div class="row" style="gap:8px">
              <button class="clay-btn sm secondary" id="btn-banner-liburkan" style="background:#f3e8ff;color:#7e22ce;border:1px solid #d8b4fe">Liburkan Halaqah</button>
              <button class="clay-btn primary sm" id="btn-absen-ustadz">Absen Ustadz</button>
            </div>
          </div>
        </div>` : (isLibur ? `
        <div class="clay-card" style="margin-bottom:14px;border-left:4px solid #a855f7;background:#faf5ff">
          <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
            <div>
              <div class="row center" style="gap:8px">
                <span class="badge purple" style="font-size:13px">Halaqah Diliburkan</span>
                <b>Sesi ${UI.esc(sesiAktif)} — ${UI.fmtDate(t)}</b>
              </div>
              <div class="muted" style="font-size:12px;margin-top:4px">
                Keterangan: <b>${UI.esc(self.catatan || 'Ada kegiatan / libur')}</b> · Dicatat oleh ${UI.esc(self.ustadz || selfUstadz.nama)} pukul ${UI.fmtDateTime(self.waktu)}
              </div>
            </div>
            <div class="row" style="gap:8px">
              <button class="clay-btn ghost sm" id="btn-ubah-libur">Ubah Keterangan</button>
              <button class="clay-btn danger sm ghost" id="btn-batal-libur">Batal Libur (Buka Sesi)</button>
            </div>
          </div>
        </div>` : `
        <div class="clay-card" style="margin-bottom:14px;border-left:4px solid #22C55E">
          <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
            <div>
              <b>Absensi ustadz tersimpan</b>
              <div class="muted" style="font-size:12px">
                <span class="badge ${statusBadgeClass(self.status)}">${UI.esc(self.status)}</span>
                oleh ${UI.esc(self.ustadz || selfUstadz.nama)} pukul ${UI.fmtDateTime(self.waktu)}${self.catatan ? ' - ' + UI.esc(self.catatan) : ''}
              </div>
            </div>
            <div class="row" style="gap:8px">
              <button class="clay-btn sm ghost" id="btn-banner-liburkan" style="color:#7e22ce;border:1px solid #d8b4fe">Liburkan Sesi Ini</button>
              ${_scope === 'all' ? '<button class="clay-btn ghost sm" id="btn-absen-ustadz">Ubah Absensi Ustadz</button>' : '<span class="badge green sm">Sudah Absen</span>'}
            </div>
          </div>
        </div>`)) : `
        <div class="clay-card" style="margin-bottom:14px;border-left:4px solid #EF4444">
          <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
            <div>
              <b>Akun ustadz tidak terhubung ke data ustadz</b>
              <div class="muted" style="font-size:12px">Hubungi admin untuk memperbaiki relasi akun (refId) ke data ustadz.</div>
            </div>
          </div>
        </div>`}
        <div class="clay-card">
          <div class="row" style="justify-content:space-between;align-items:center">
            <div class="section-title" style="margin:0">Absensi ${UI.fmtDate(t)}</div>
            <div class="row center" style="gap:8px">
              ${isLibur ? `
                <span class="badge purple">Status: Libur</span>
                <button class="clay-btn sm danger ghost" id="btn-card-batal-libur">Batal Libur</button>
              ` : `
                ${selfUstadz ? '<button class="clay-btn sm ghost" id="btn-card-liburkan" style="color:#7e22ce;border:1px solid #d8b4fe">Liburkan Halaqah</button>' : ''}
                ${hasSaved && !isEditing
                  ? '<span class="badge green">Sudah tersimpan</span><button class="clay-btn ghost" id="btn-edit"> Edit Absensi</button>'
                  : (isLocked ? '<span class="badge warn">Menunggu absensi ustadz</span>' : '<button class="clay-btn primary" id="btn-save"> Simpan Absensi</button>')}
              `}
              ${isTalimNow && hasSaved && !isLibur ? '<button class="clay-btn primary" id="btn-isi-jurnal">Isi Jurnal Kajian</button>' : ''}
            </div>
          </div>
          <div class="row mb" style="margin-top:12px;align-items:flex-end">
            <div style="width:min(100%,260px)">
              ${UI.field('Tanggal Absensi', `<input type="date" class="clay-input" id="abs-tanggal" value="${UI.esc(t)}" max="${UI.esc(Store.todayStr())}">`)}
            </div>
            ${t !== Store.todayStr() ? '<span class="badge warn">Mengisi absensi tanggal lampau</span>' : ''}
          </div>
          <div class="row mb" style="margin-top:12px;align-items:center;flex-wrap:wrap;gap:8px">
            <span class="muted" style="font-size:13px">Sesi:</span>
            ${isTalimNow ? `
              <span class="pill active" style="font-weight:600">Kajian</span>
              <button class="clay-btn sm ghost" type="button" id="btn-switch-halaqah" style="font-size:12px;margin-left:8px">← Ke Absensi Halaqah</button>
            ` : `
              ${Store.sesiList().map(s => `<button class="pill ${s === sesiAktif ? 'active' : ''}" data-sesi="${UI.esc(s)}" title="${UI.esc(Store.sesiRangeLabel(s))}">${UI.esc(s)}${s === sesiAktif && sesiOtomatisAktif ? ' · Otomatis' : ''}</button>`).join('')}
              ${sesiOtomatisAktif ? `<span class="badge blue" title="Dipilih dari jam perangkat">Otomatis · ${UI.esc(sesiUntukWaktu())}</span>` : ''}
              <button class="clay-btn sm ghost" type="button" id="btn-switch-talim" style="font-size:12px;margin-left:auto">Absensi Kajian →</button>
            `}
          </div>
          <div class="row mb" style="align-items:flex-end">
            ${isTalim ? `
            <div style="flex:1;min-width:220px">
              <label class="field-label">Kelas <span class="muted" style="font-weight:400">(boleh pilih lebih dari satu)</span></label>
              <div class="row" id="abs-kelas-checks" style="gap:8px"></div>
            </div>` : `
            <div style="flex:1;min-width:180px">
              <label class="field-label">Halaqah</label>
              <select class="clay-select" id="abs-halaqah"></select>
            </div>`}
            <div style="flex:2;min-width:180px">
              <label class="field-label">Cari Santri</label>
              <input class="clay-input" id="abs-search" type="search" placeholder="Nama atau NIS santri">
            </div>
          </div>
          ${isTalimNow ? `
          <div class="clay-card pad-sm" style="background:var(--bg);margin-top:12px;margin-bottom:12px">
            <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
              <div class="row center" style="gap:6px;flex-wrap:wrap;font-size:13px">
                <span class="muted">Ringkasan:</span>
                <span class="badge green">✓ ${countHadir} Hadir</span>
                <span class="badge" style="background:#FACC15;color:#000">${countIzin} Izin</span>
                <span class="badge secondary">${countSakit} Sakit</span>
                <span class="badge danger">${countAlfa} Alfa</span>
                <span class="muted" style="font-size:12px">(Total ${santri.length} Santri)</span>
              </div>
              <div class="row" style="gap:6px">
                <button class="clay-btn sm ghost" type="button" id="btn-talim-all-hadir" ${isEditing ? '' : 'disabled'}>✓ Centang Semua Hadir</button>
                <button class="clay-btn sm ghost" type="button" id="btn-talim-clear-hadir" ${isEditing ? '' : 'disabled'}>✕ Kosongkan Centang</button>
              </div>
            </div>
            <div class="muted" style="font-size:12px;margin-top:6px">
              <b>Catatan Kajian:</b> Gunakan <b>Centang Semua Hadir</b> untuk menandai seluruh santri hadir. Status lain (Izin, Sakit, Alfa) tetap dipilih manual pada tombol tiap santri.
            </div>
          </div>` : ''}
          <div class="table-wrap mt"><table class="clay-table">
            <thead><tr><th>Santri</th><th>Status</th><th>Keterangan</th></tr></thead>
            <tbody id="abs-body">${rows || `<tr><td colspan="3"><div class="empty">Santri tidak ditemukan.</div></td></tr>`}</tbody>
          </table></div>
        </div>`;

      // Mode ta'lim: opsi kelas sesuai penugasan ustadz dan boleh dicentang
      // lebih dari satu sekaligus. Mode normal: ustadz memilih antara
      // halaqahnya atau semua santri (tetap satu pilihan).
      if (isTalim) {
        const kelasBox = document.getElementById('abs-kelas-checks');
        const checkPill = (value, label, checked) => `
          <label class="pill ${checked ? 'active' : ''}" style="display:inline-flex;align-items:center;gap:6px;padding:7px 11px;cursor:pointer">
            <input type="checkbox" data-kelas-filter value="${UI.esc(value)}" ${checked ? 'checked' : ''} style="margin:0;accent-color:${checked ? '#fff' : 'var(--primary)'}"> ${UI.esc(label)}
          </label>`;
        kelasBox.innerHTML = talimKelasKeys.map(key => checkPill(key, Store.talimClassLabel(key), kelasFilters.has(key))).join('')
          + checkPill('', 'Semua Santri', !kelasFilters.size);
        kelasBox.querySelectorAll('[data-kelas-filter]').forEach(cb => {
          cb.onchange = () => {
            const key = cb.value;
            if (!key) {
              // "Semua Santri" mengosongkan pilihan. Melepas centangnya
              // mengembalikan pilihan ke kelas pertama agar daftar santri
              // tetap jelas, bukan diam-diam kembali ke seluruh santri.
              if (cb.checked) kelasFilters = new Set();
              else if (talimKelasKeys.length) kelasFilters = new Set([talimKelasKeys[0]]);
            } else if (cb.checked) {
              kelasFilters.add(key);
            } else {
              kelasFilters.delete(key);
            }
            // Status yang belum disimpan tidak dihapus saat kelas ditambah
            // atau dikurangi, sebab santri yang sama masih berada di daftar.
            renderAbsensi();
          };
        });
      } else {
        const halaqahSelect = document.getElementById('abs-halaqah');
        halaqahSelect.innerHTML = (ownHalaqah ? '<option value="' + UI.esc(ownHalaqah) + '">' + UI.esc(ownHalaqah) + '</option>' : '')
          + '<option value="">Semua Santri</option>';
        halaqahSelect.value = halaqahFilter;
        halaqahSelect.onchange = () => {
          halaqahFilter = halaqahSelect.value;
          pendingStatus = {}; editing = null;
          renderAbsensi();
        };
      }
      const searchInput = document.getElementById('abs-search');
      searchInput.value = searchTerm;
      const dateInput = document.getElementById('abs-tanggal');
      dateInput.onchange = () => {
        const selectedDate = dateInput.value;
        if (!selectedDate || selectedDate > Store.todayStr()) {
          UI.toast('Pilih tanggal hari ini atau tanggal lampau', 'error');
          dateInput.value = t;
          return;
        }
        t = selectedDate;
        editing = null;
        pendingStatus = {};
        pendingKeterangan = {};
        renderAbsensi();
        mintaAbsenUstadz();
      };

      document.querySelectorAll('[data-sesi]').forEach(b => b.onclick = () => {
        sesiAktif = b.dataset.sesi;
        // Klik manual berarti ustadz memilih sendiri, jadi penanda
        // "Otomatis" dilepas.
        sesiOtomatisAktif = false;
        editing = null;
        pendingStatus = {};
        renderAbsensi();
        // Sesi lain punya catatan ustadz sendiri, jadi sesi yang belum absen
        // tetap meminta absen.
        mintaAbsenUstadz();
      });
      const applySearch = () => {
        const term = searchTerm.toLowerCase();
        document.querySelectorAll('#abs-body tr[data-id]').forEach(tr => {
          const s = roster.find(item => item.id === tr.dataset.id);
          const matches = !term || ((s?.nama || '').toLowerCase().includes(term)) || String(s?.nis || '').toLowerCase().includes(term);
          tr.hidden = !matches;
        });
      };
      Shared.bindSearchInput(searchInput, () => { searchTerm = searchInput.value; applySearch(); });
      applySearch();

      const btnAllHadir = document.getElementById('btn-talim-all-hadir');
      if (btnAllHadir) {
        btnAllHadir.onclick = () => {
          if (!isEditing) return;
          roster.forEach(s => {
            if (pendingStatus[s.id] !== 'Izin' && pendingStatus[s.id] !== 'Sakit') {
              pendingStatus[s.id] = 'Hadir';
            }
          });
          renderAbsensi();
        };
      }
      const btnClearHadir = document.getElementById('btn-talim-clear-hadir');
      if (btnClearHadir) {
        btnClearHadir.onclick = () => {
          if (!isEditing) return;
          roster.forEach(s => {
            if (pendingStatus[s.id] === 'Hadir') {
              delete pendingStatus[s.id];
            }
          });
          renderAbsensi();
        };
      }

      document.querySelectorAll('#abs-body tr[data-id]').forEach(tr => {
        const id = tr.dataset.id;
        tr.querySelectorAll('button[data-st]').forEach(btn => {
          btn.onclick = () => {
            if (!isEditing) return;
            const targetSt = btn.dataset.st;
            pendingStatus[id] = targetSt;
            renderAbsensi();
            if (targetSt === 'Izin' || targetSt === 'Sakit') {
              setTimeout(() => {
                const el = document.querySelector(`input[data-ket="${id}"]`);
                if (el) el.focus();
              }, 40);
            }
          };
        });
        const ketInp = tr.querySelector('input[data-ket]');
        if (ketInp) {
          ketInp.oninput = (e) => {
            pendingKeterangan[id] = e.target.value;
          };
        }
      });

      const btnSwitchTalim = document.getElementById('btn-switch-talim');
      if (btnSwitchTalim) btnSwitchTalim.onclick = () => App.navigate('ustadz_talim_absensi');
      const btnSwitchHalaqah = document.getElementById('btn-switch-halaqah');
      if (btnSwitchHalaqah) btnSwitchHalaqah.onclick = () => App.navigate('ustadz_absensi');
      const btnIsiJurnal = document.getElementById('btn-isi-jurnal');
      if (btnIsiJurnal) btnIsiJurnal.onclick = () => talimForm(null, [...kelasFilters]);

      const editButton = document.getElementById('btn-edit');
      if (editButton) editButton.onclick = () => {
        editing = true;
        renderAbsensi();
      };

      const absenUstadzButton = document.getElementById('btn-absen-ustadz');
      if (absenUstadzButton) absenUstadzButton.onclick = openDialog;

      const openLiburDialog = () => {
        if (!selfUstadz) return;
        dialogLiburkanHalaqah(selfUstadz, halaqahFilter || ownHalaqah, sesiAktif, t, () => {
          editing = null;
          pendingStatus = {};
          renderAbsensi();
        });
      };
      const bannerLibur = document.getElementById('btn-banner-liburkan');
      if (bannerLibur) bannerLibur.onclick = openLiburDialog;
      const cardLibur = document.getElementById('btn-card-liburkan');
      if (cardLibur) cardLibur.onclick = openLiburDialog;
      const ubahLibur = document.getElementById('btn-ubah-libur');
      if (ubahLibur) ubahLibur.onclick = openLiburDialog;

      const doBatalLibur = () => {
        if (!selfUstadz) return;
        batalLiburConfirm(selfUstadz, halaqahFilter || ownHalaqah, sesiAktif, t, () => {
          editing = null;
          pendingStatus = {};
          renderAbsensi();
        });
      };
      const batalLibur = document.getElementById('btn-batal-libur');
      if (batalLibur) batalLibur.onclick = doBatalLibur;
      const cardBatalLibur = document.getElementById('btn-card-batal-libur');
      if (cardBatalLibur) cardBatalLibur.onclick = doBatalLibur;

      const saveButton = document.getElementById('btn-save');
      if (saveButton) saveButton.onclick = async () => {
        const db = Store.get();
        const allState = {};
        roster.forEach(s => {
          const previous = sessionRecords.find(k => k.santriId === s.id);
          const status = pendingStatus[s.id] || (previous ? previous.status : '');
          if (status) allState[s.id] = status;
        });
        // Hanya baris milik ustadz ini yang diganti, supaya catatan ustadz
        // lain pada sesi yang sama tidak ikut terhapus.
        db.kehadiran = db.kehadiran.filter(k => !(k.tanggal === t && k.sesi === sesiAktif && (k.ustadzId || '') === ustadzId && roster.some(s => s.id === k.santriId)));
        Object.keys(allState).forEach(sid => {
          const sObj = Store.findSantri(sid);
          const hObj = sObj ? Store.findHalaqahByName(sObj.halaqah) : null;
          const previous = sessionRecords.find(k => k.santriId === sid);
          // Pertahankan ID catatan yang sama saat koreksi. Dengan demikian
          // dua perangkat yang mengoreksi sesi yang sama akan memperbarui
          // baris yang sama, bukan membuat salinan lalu saling menghapus.
          // `_created` hanya diisi saat baris pertama dibuat supaya rekap
          // selalu tahu catatan mana yang paling baru.
          const st = allState[sid];
          const ket = (st === 'Izin' || st === 'Sakit')
            ? (pendingKeterangan[sid] !== undefined ? pendingKeterangan[sid].trim() : (previous ? (previous.keterangan || previous.catatan || '') : ''))
            : (st === 'Libur' ? (previous ? (previous.keterangan || previous.catatan || '') : '') : '');

          db.kehadiran.push({
            id: previous ? previous.id : Store.uid('k'),
            santriId: sid,
            halaqahId: hObj ? hObj.id : (myHalaqah() || ''),
            ustadzId,
            tanggal: t,
            sesi: sesiAktif,
            status: st,
            keterangan: ket,
            catatan: ket,
            _created: previous ? (previous._created || Date.now()) : Date.now()
          });
        });
        if (!await Store.save()) return;
        Store.log('Input absensi ' + sesiAktif);
        if (isTalimNow) {
          const stats = Object.values(allState);
          const h = stats.filter(x => x === 'Hadir').length;
          const i = stats.filter(x => x === 'Izin').length;
          const sk = stats.filter(x => x === 'Sakit').length;
          const a = stats.filter(x => x === 'Alfa').length;
          UI.toast(`Absensi ${sesiAktif} tersimpan: ${h} Hadir, ${i} Izin, ${sk} Sakit, ${a} Alfa`, 'success');
        } else {
          UI.toast('Absensi ' + sesiAktif + ' tersimpan', 'success');
        }
        editing = null;
        pendingStatus = {};
        renderAbsensi();
      };
    }

    // Popup hanya muncul kalau sesi ini belum absen. Kalau sudah absen,
    // statusnya tampil di banner hijau dan bisa dikoreksi lewat tombolnya.
    function openDialog() {
      if (!selfUstadz) return;
      dialogAbsenUstadz(selfUstadz, sesiAktif, t, () => renderAbsensi());
    }
    function mintaAbsenUstadz() {
      if (selfRecord()) return;
      openDialog();
    }

    renderAbsensi();
    mintaAbsenUstadz();
  }

  /* ---------------- Kajian ---------------- */
  function talim() {
    const c = ctx(); _scope = c.scope;
    const navItems = (c.role === 'admin') ? Admin.nav('ustadz_talim') : nav('ustadz_talim');
    Shared.shell(c.role, navItems, '');
    Shared.setHeader('Kajian', 'Jurnal kemajuan dan absensi santri');
    const db = Store.get();
    if (!db.jurnalTalim) db.jurnalTalim = [];
    const myUstadz = Store.findUstadz(Store.getSession()?.refId);
    const myHalaqahName = myHalaqah();
    const journals = db.jurnalTalim
      .filter(j => _scope === 'all' || j.ustadzId === myUstadz?.id || j.halaqah === myHalaqahName)
      .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
    const rows = journals.map(j => `<tr>
      <td>${UI.fmtDate(j.tanggal)}</td><td>${UI.esc(j.ustadz || '-')}</td>
      <td>${UI.esc(j.mapel || '-')}</td><td>${UI.esc(Array.isArray(j.kelasKeys) && j.kelasKeys.length
        ? j.kelasKeys.map(Store.talimClassLabel).join(', ')
        : (j.kelas ? Store.kelasLabel(j.tingkat, j.kelas) : '-'))}</td>
      <td><b>${UI.esc(j.judulKitab)}</b></td><td>${UI.esc(j.bab)}</td>
      <td>${UI.esc(j.pembahasan)}</td><td>${UI.esc(j.halaman)}</td>
      <td><button class="clay-btn sm ghost" type="button" data-continue-talim="${UI.esc(j.id)}">Lanjutkan</button></td>
    </tr>`).join('');
    const allMapel = Store.talimMapel();
    const myAssignments = Store.talimAssignmentsForUstadz(myUstadz);
    const myMapelIds = new Set(myAssignments.map(a => a.mapel.id));
    const mapelWithKitab = allMapel.filter(m => myMapelIds.has(m.id) && (m.kitabUrl || m.kitabNama));
    const kitabCardsHTML = mapelWithKitab.length ? mapelWithKitab.map(m => {
      const sizeStr = m.kitabSize ? ` · ${(m.kitabSize / (1024 * 1024)).toFixed(1)} MB` : '';
      return `
        <div class="clay-card pad-sm" style="flex:1 1 240px;max-width:340px;background:var(--bg)">
          <div class="row" style="justify-content:space-between;align-items:flex-start">
            <div>
              <div style="font-size:12px;color:var(--text-soft);font-weight:600">${UI.esc(m.nama)}</div>
              <div style="font-weight:bold;margin-top:2px;font-size:14px">${UI.esc(m.kitabNama || m.nama)}</div>
              <div class="muted" style="font-size:11px;margin-top:2px">Format PDF${sizeStr}</div>
            </div>
            ${m.kitabUrl ? `<button class="clay-btn sm primary" type="button" data-buka-kitab="${UI.esc(m.id)}">Baca</button>` : ''}
          </div>
        </div>`;
    }).join('') : '<div class="muted" style="font-size:13px">Belum ada kitab untuk mapel yang Anda ampu. Hubungi admin jika penugasan mapel belum sesuai.</div>';

    document.getElementById('view-content').innerHTML = `
      <div class="clay-card mb">
        <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div>
            <div class="section-title" style="margin:0">Kitab Pegangan Kajian</div>
            <div class="muted" style="font-size:12px;margin-top:2px">Akses dan baca materi kitab langsung dari web untuk mempermudah saat mengajar.</div>
          </div>
        </div>
        <div class="row" style="gap:10px;flex-wrap:wrap">${kitabCardsHTML}</div>
      </div>
      <div class="clay-card">
        <div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
          <div><div class="section-title" style="margin:0">Jurnal Kemajuan Kajian</div><div class="muted" style="font-size:13px">Gunakan tombol Lanjutkan pada histori untuk memakai data jurnal sebelumnya.</div></div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="clay-btn ghost" id="btn-talim-absen">Absensi Kajian</button>
            ${Store.hasFeature('raport') ? '<button class="clay-btn secondary" id="btn-talim-nilai" type="button">Input Nilai</button>' : ''}
            <button class="clay-btn primary" id="btn-talim-add">+ Isi Jurnal</button>
          </div>
        </div>
        <div class="table-wrap mt"><table class="clay-table"><thead><tr><th>Tanggal</th><th>Ustadz</th><th>Mapel</th><th>Tingkat & Kelas</th><th>Judul Kitab</th><th>Bab</th><th>Pembahasan</th><th>Halaman</th><th>Aksi</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="9"><div class="empty">Belum ada jurnal kajian.</div></td></tr>'}</tbody></table></div>
      </div>`;
    const btnTalimAbs = document.getElementById('btn-talim-absen');
    if (btnTalimAbs) btnTalimAbs.onclick = () => App.navigate('ustadz_talim_absensi');
    const btnTalimNilai = document.getElementById('btn-talim-nilai');
    if (btnTalimNilai) btnTalimNilai.onclick = () => talimNilaiModal();
    document.getElementById('btn-talim-add').onclick = () => talimForm();
    document.querySelectorAll('[data-continue-talim]').forEach(btn => {
      btn.onclick = () => {
        const journal = journals.find(j => j.id === btn.dataset.continueTalim);
        if (journal) talimForm(journal);
      };
    });
    document.querySelectorAll('[data-buka-kitab]').forEach(btn => {
      btn.onclick = () => {
        const item = Store.findTalimMapel(btn.dataset.bukaKitab);
        if (item && item.kitabUrl) {
          UI.openKitabViewer({
            title: item.kitabNama || item.nama,
            sub: 'Mapel: ' + item.nama,
            url: item.kitabUrl
          });
        }
      };
    });
  }

  function talimNilaiModal() {
    const db = Store.get();
    const cfg = db.settings || {};
    const session = Store.getSession();
    const isAdmin = session?.role === 'admin';
    const currentUstadz = Store.findUstadz(session?.refId);
    const tahunOpts = [...new Set([...(db.tahunAjaran || ['2024/2025', '2025/2026', '2026/2027']), cfg.tahunAjaran].filter(Boolean))];
    const semOpts = [...new Set([...(db.semester || ['Ganjil', 'Genap']), cfg.semester].filter(Boolean))];

    const getAssignmentsForSelection = (teacherId) => {
      if (!isAdmin) return Store.talimAssignmentsForUstadz(currentUstadz);
      if (teacherId) return Store.talimAssignmentsForUstadz(Store.findUstadz(teacherId));
      const allMap = new Map();
      (db.ustadz || []).forEach(u => {
        Store.talimAssignmentsForUstadz(u).forEach(a => {
          if (!allMap.has(a.mapel.id)) allMap.set(a.mapel.id, new Set());
          a.kelasKeys.forEach(k => allMap.get(a.mapel.id).add(k));
        });
      });
      return Store.talimMapel().map(m => ({ mapel: m, kelasKeys: [...(allMap.get(m.id) || [])] }));
    };

    const assignedTeachers = (db.ustadz || [])
      .filter(u => Store.talimAssignmentsForUstadz(u).length > 0)
      .slice()
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

    const initialTeacherId = isAdmin ? (assignedTeachers[0]?.id || '') : (currentUstadz?.id || '');
    const initialAssignments = getAssignmentsForSelection(initialTeacherId);

    if (!isAdmin && !initialAssignments.length) {
      UI.openModal({
        title: 'Input Nilai Mapel Kajian',
        bodyHTML: '<div class="empty">Anda belum memiliki penugasan mengajar mapel Kajian.<br><span class="muted">Minta Admin mengatur mapel &amp; kelas pada menu Kajian → Penugasan Mengajar Ustadz.</span></div>',
        actions: [{ label: 'Tutup', cls: 'primary', onClick: (m, c) => c() }]
      });
      return;
    }

    const bodyHTML = `
      <div class="muted" style="font-size:12.5px;margin-bottom:10px">
        ${isAdmin
          ? 'Pilih guru pengampu &amp; mapel kajian untuk menginput nilai santri di kelas yang diampu (lintas halaqah).'
          : 'Daftar santri otomatis mengikuti kelas pada penugasan mapel Kajian yang Anda ampu (tidak dibatasi halaqah).'}
      </div>
      <div class="row" style="gap:10px;flex-wrap:wrap">
        <div style="flex:1;min-width:130px">${UI.field('Tahun Ajaran', `<select class="clay-select" id="tn-ta">${UI.optionsFromList(tahunOpts.map(v => ({ v, l: v })), 'v', 'l', cfg.tahunAjaran || tahunOpts[0])}</select>`)}</div>
        <div style="flex:1;min-width:110px">${UI.field('Semester', `<select class="clay-select" id="tn-sem">${UI.optionsFromList(semOpts.map(v => ({ v, l: v })), 'v', 'l', cfg.semester || semOpts[0])}</select>`)}</div>
        ${isAdmin ? `<div style="flex:1;min-width:160px">${UI.field('Guru Pengampu', `<select class="clay-select" id="tn-ustadz"><option value="">Semua Pengampu</option>${UI.optionsFromList(assignedTeachers, 'id', 'nama', initialTeacherId)}</select>`)}</div>` : ''}
        <div style="flex:1;min-width:155px">${UI.field('Mapel Kajian', `<select class="clay-select" id="tn-mapel"></select>`)}</div>
        <div style="flex:1;min-width:160px">${UI.field('Kelas Diampu', `<select class="clay-select" id="tn-kelas"></select>`)}</div>
      </div>
      <div class="clay-card pad-sm" style="background:var(--bg);margin:10px 0">
        <div style="font-weight:600;font-size:12.5px;margin-bottom:6px">Materi / Bab Dicapai</div>
        <div class="muted" style="font-size:11.5px;margin-bottom:6px">Otomatis digenerate dari jurnal kajian periode ini. Tetap bisa diedit per baris, editan manual tidak ditimpa jurnal.</div>
        <div class="row" style="gap:8px;align-items:flex-end;flex-wrap:wrap">
          <div style="flex:2;min-width:180px"><input class="clay-input" id="tn-bulk-cap" placeholder="Contoh: Bab 1 s.d. Bab 6"></div>
          <div style="flex:2;min-width:160px"><input class="clay-input" id="tn-bulk-cap-ar" dir="rtl" placeholder="الموضوع بالعربية (اختياري)"></div>
          <button class="clay-btn sm secondary" type="button" id="tn-btn-apply-cap">Terapkan Teks Ini ke Semua Baris</button>
          <button class="clay-btn sm ghost" type="button" id="tn-btn-regen-cap">Generate dari Jurnal</button>
        </div>
      </div>
      <div id="tn-table-wrap"></div>`;

    let currentRows = [];
    const modal = UI.openModal({
      title: 'Input Nilai Mapel Kajian',
      sub: isAdmin ? 'Penilaian per kelas &amp; guru pengampu' : `Pengampu: ${currentUstadz?.nama || 'Ustadz'}`,
      cls: 'modal-lg',
      bodyHTML,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan Nilai Kajian', cls: 'primary', onClick: async (m, c) => {
          if (!currentRows.length) { UI.toast('Tidak ada data santri untuk disimpan', 'error'); return; }
          const ta = m.querySelector('#tn-ta').value;
          const sem = m.querySelector('#tn-sem').value;
          const mapelId = m.querySelector('#tn-mapel').value;
          const mapelObj = Store.findTalimMapel(mapelId);
          if (!mapelObj) { UI.toast('Pilih mapel kajian terlebih dahulu', 'error'); return; }

          const storeDb = Store.get();
          if (!Array.isArray(storeDb.raport)) storeDb.raport = [];
          const pengampuId = isAdmin ? (m.querySelector('#tn-ustadz')?.value || '') : (currentUstadz?.id || '');
          const pengampuObj = pengampuId ? Store.findUstadz(pengampuId) : null;

          let updatedCount = 0;
          currentRows.forEach((rowMeta, idx) => {
            const valInp = m.querySelector(`[data-tn-nilai="${idx}"]`);
            const capInp = m.querySelector(`[data-tn-cap="${idx}"]`);
            const capArInp = m.querySelector(`[data-tn-cap-ar="${idx}"]`);
            if (!valInp) return;

            const rawVal = valInp.value.trim();
            const numVal = rawVal === '' ? null : Math.max(0, Math.min(100, Math.round(Number(rawVal) || 0)));
            const capTxt = (capInp ? capInp.value.trim() : '') || rowMeta.defaultCapaian;
            const capArTxt = capArInp ? capArInp.value.trim() : '';
            const capaianSource = capTxt === rowMeta.defaultCapaian ? 'auto' : 'manual';

            const existing = Store.raportFor(rowMeta.s.id, ta, sem);
            const hadPrevEntry = !!(existing && existing.nilaiKajian && existing.nilaiKajian[mapelId]);
            // Materi murni hasil generate tidak perlu disimpan sebagai raport baru:
            // nilainya akan selalu dihitung ulang dari jurnal saat raport dibuka.
            if (numVal === null && !hadPrevEntry && capaianSource === 'auto' && !capArTxt) return;

            const nextKajian = Object.assign({}, (existing && existing.nilaiKajian) || {});
            nextKajian[mapelId] = Object.assign({}, nextKajian[mapelId] || {}, {
              mapel: mapelObj.nama,
              kitab: mapelObj.kitabNama || rowMeta.kitab || '',
              capaian: capTxt,
              capaianSource,
              capaianArab: capArTxt,
              nilai: numVal && numVal > 0 ? numVal : null,
              pengampuId: pengampuObj?.id || pengampuId || '',
              pengampuNama: pengampuObj?.nama || ''
            });

            if (existing) {
              existing.nilaiKajian = nextKajian;
              existing._created = Date.now();
            } else {
              storeDb.raport.push({
                id: Store.uid('rp'),
                santriId: rowMeta.s.id,
                ustadzId: '',
                tahunAjaran: ta,
                semester: sem,
                sikap: 'Baik',
                catatan: '',
                rekomendasi: '',
                nilaiKajian: nextKajian,
                _created: Date.now()
              });
            }
            updatedCount++;
          });

          if (!updatedCount) {
            UI.toast('Isi minimal satu nilai santri sebelum menyimpan', 'error');
            return;
          }
          if (await Store.save()) {
            Store.log(`Input nilai kajian ${mapelObj.nama} (${ta} ${sem}, ${updatedCount} santri)`);
            UI.toast(`Nilai ${mapelObj.nama} untuk ${updatedCount} santri tersimpan ✓`, 'success');
            c();
          }
        } }
      ]
    });

    const el = modal.modal;
    const taEl = el.querySelector('#tn-ta');
    const semEl = el.querySelector('#tn-sem');
    const ustEl = el.querySelector('#tn-ustadz');
    const mapelEl = el.querySelector('#tn-mapel');
    const kelasEl = el.querySelector('#tn-kelas');
    const bulkCapEl = el.querySelector('#tn-bulk-cap');
    const bulkCapArEl = el.querySelector('#tn-bulk-cap-ar');
    const wrapEl = el.querySelector('#tn-table-wrap');

    const periodRange = (ta, sem) => {
      const m = String(ta || '').match(/^(\d{4})\s*\/\s*(\d{4})$/);
      if (m) return sem === 'Genap' ? { dari: `${m[2]}-01-01`, sampai: `${m[2]}-06-30` } : { dari: `${m[1]}-07-01`, sampai: `${m[1]}-12-31` };
      const y = new Date().getFullYear();
      return sem === 'Genap' ? { dari: `${y}-01-01`, sampai: `${y}-06-30` } : { dari: `${y}-07-01`, sampai: `${y}-12-31` };
    };

    const syncControlsAndRender = (resetSelection = false) => {
      const teacherId = isAdmin ? (ustEl?.value || '') : (currentUstadz?.id || '');
      const assignments = getAssignmentsForSelection(teacherId);
      const prevMapel = resetSelection ? '' : mapelEl.value;
      const selMapel = assignments.some(a => a.mapel.id === prevMapel) ? prevMapel : (assignments[0]?.mapel.id || '');
      mapelEl.innerHTML = assignments.length
        ? UI.optionsFromList(assignments.map(a => ({ v: a.mapel.id, l: a.mapel.nama })), 'v', 'l', selMapel)
        : '<option value="">Belum ada mapel</option>';

      const activeAssign = assignments.find(a => a.mapel.id === mapelEl.value);
      const assignedKeys = activeAssign ? activeAssign.kelasKeys : [];
      const prevKelas = resetSelection ? '' : kelasEl.value;
      const kelasChoices = assignedKeys.map(k => ({ v: k, l: Store.talimClassLabel(k) }));
      if (assignedKeys.length > 1) kelasChoices.unshift({ v: 'ALL', l: `Semua Kelas Diampu (${assignedKeys.length})` });
      const selKelas = kelasChoices.some(c => c.v === prevKelas) ? prevKelas : (kelasChoices[0]?.v || '');
      kelasEl.innerHTML = kelasChoices.length
        ? UI.optionsFromList(kelasChoices, 'v', 'l', selKelas)
        : '<option value="">Belum ada kelas</option>';

      renderStudentRows(assignedKeys);
    };

    const renderStudentRows = (assignedKeys) => {
      const ta = taEl.value;
      const sem = semEl.value;
      const mapelId = mapelEl.value;
      const selKelas = kelasEl.value;
      const targetKeys = (!selKelas || selKelas === 'ALL') ? assignedKeys : [selKelas];
      const targetSet = new Set(targetKeys);
      const range = periodRange(ta, sem);
      const mapelObj = Store.findTalimMapel(mapelId);

      const students = (db.santri || [])
        .filter(s => s && s.status !== 'Nonaktif')
        .filter(s => targetSet.has(Store.talimClassKey(Store.tingkatForSantri(s), Store.kelasForSantri(s))))
        .slice()
        .sort((a, b) => Store.educationLabel(a).localeCompare(Store.educationLabel(b), 'id') || a.nama.localeCompare(b.nama, 'id'));

      const includeKajianCount = Store.getSettings().raportSertakanJumlahKajian !== false;
      let sampleJournalBab = '';
      currentRows = students.map(s => {
        const journals = Store.jurnalTalimForSantri(s, range.dari, range.sampai)
          .filter(j => j.mapelId === mapelId || (mapelObj && j.mapel === mapelObj.nama));
        const last = journals[journals.length - 1] || {};
        const generated = Store.capaianDariJurnal(journals);
        const stripCount = txt => includeKajianCount ? txt : (String(txt || '').split(/\s*·\s*/).filter(part => part && !/^\d+x\s+kajian$/i.test(part.trim())).join(' · ') || txt);
        const defaultCapaian = stripCount(generated.text);
        if (!sampleJournalBab && generated.hasJurnal) sampleJournalBab = defaultCapaian;

        const saved = Store.raportFor(s.id, ta, sem);
        const savedEntry = saved && saved.nilaiKajian ? saved.nilaiKajian[mapelId] : null;
        const resolved = Store.resolveCapaian(savedEntry, generated);
        const capaian = resolved.isManual ? stripCount(resolved.text) : defaultCapaian;
        const capaianSource = resolved.source;
        const capaianArab = (savedEntry && typeof savedEntry === 'object' && savedEntry.capaianArab) ? savedEntry.capaianArab : '';
        const rawNilai = (savedEntry && typeof savedEntry === 'object') ? savedEntry.nilai : savedEntry;
        const nilai = (rawNilai !== null && rawNilai !== undefined && rawNilai !== '' && Number(rawNilai) > 0) ? Math.round(Number(rawNilai)) : '';
        const kitab = (savedEntry && typeof savedEntry === 'object' && savedEntry.kitab) || last.judulKitab || (mapelObj && mapelObj.kitabNama) || '';
        return { s, defaultCapaian, capaian, capaianArab, capaianSource, journalCount: generated.count, hasJurnal: generated.hasJurnal, nilai, kitab };
      });

      if (bulkCapEl && !bulkCapEl.value && sampleJournalBab) bulkCapEl.value = sampleJournalBab;

      if (!currentRows.length) {
        wrapEl.innerHTML = '<div class="empty">Tidak ada santri aktif pada kelas yang dipilih.</div>';
        return;
      }

      wrapEl.innerHTML = `
        <div class="table-wrap" style="max-height:48vh;overflow:auto">
          <table class="clay-table">
            <thead><tr><th class="center">No</th><th>Santri</th><th>Kelas</th><th>Bab / Materi Dicapai</th><th style="width:110px">Nilai (0–100)</th></tr></thead>
            <tbody>
              ${currentRows.map((r, idx) => `<tr>
                <td class="center">${idx + 1}</td>
                <td><b>${UI.esc(r.s.nama)}</b><div class="muted" style="font-size:11px">${UI.esc(Store.halaqahSummaryForSantri(r.s) || '-')}</div></td>
                <td style="white-space:nowrap">${UI.esc(Store.educationLabel(r.s))}</td>
                <td>
                  <input class="clay-input" data-tn-cap="${idx}" value="${UI.esc(r.capaian)}" placeholder="Bab / Materi" style="margin-bottom:4px;font-size:12.5px">
                  <input class="clay-input" dir="rtl" data-tn-cap-ar="${idx}" value="${UI.esc(r.capaianArab)}" placeholder="الموضوع بالعربية (اختياري)" style="font-size:12px">
                  <div class="muted" style="font-size:10.5px;margin-top:3px">
                    ${r.capaianSource === 'manual' ? 'Diedit manual' : (r.hasJurnal ? `Dari jurnal · ${r.journalCount}x kajian` : 'Belum ada jurnal')}
                    ${r.hasJurnal ? ` · <button class="clay-btn sm ghost" type="button" data-tn-regen="${idx}" style="padding:1px 7px;font-size:10.5px">Generate</button>` : ''}
                  </div>
                </td>
                <td><input class="clay-input" type="number" min="0" max="100" data-tn-nilai="${idx}" value="${r.nilai}" placeholder="85" style="text-align:center;font-weight:700"></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
      wrapEl.querySelectorAll('[data-tn-regen]').forEach(btn => {
        btn.onclick = () => {
          const row = currentRows[Number(btn.dataset.tnRegen)];
          const inp = wrapEl.querySelector(`[data-tn-cap="${btn.dataset.tnRegen}"]`);
          if (!row || !inp) return;
          inp.value = row.defaultCapaian;
        };
      });
    };

    if (ustEl) ustEl.onchange = () => { if (bulkCapEl) bulkCapEl.value = ''; syncControlsAndRender(true); };
    mapelEl.onchange = () => { if (bulkCapEl) bulkCapEl.value = ''; syncControlsAndRender(false); };
    kelasEl.onchange = () => syncControlsAndRender(false);
    taEl.onchange = () => syncControlsAndRender(false);
    semEl.onchange = () => syncControlsAndRender(false);
    el.querySelector('#tn-btn-apply-cap').onclick = () => {
      const capVal = bulkCapEl.value.trim();
      const capArVal = bulkCapArEl.value.trim();
      if (!capVal && !capArVal) { UI.toast('Isi materi terlebih dahulu untuk diterapkan', 'error'); return; }
      el.querySelectorAll('[data-tn-cap]').forEach(inp => { if (capVal) inp.value = capVal; });
      el.querySelectorAll('[data-tn-cap-ar]').forEach(inp => { if (capArVal) inp.value = capArVal; });
      UI.toast('Materi diterapkan ke seluruh santri di daftar ✓', 'success');
    };
    el.querySelector('#tn-btn-regen-cap').onclick = () => {
      const applyRegen = () => {
        let applied = 0;
        currentRows.forEach((row, idx) => {
          if (!row.hasJurnal) return;
          const inp = el.querySelector(`[data-tn-cap="${idx}"]`);
          if (inp) { inp.value = row.defaultCapaian; applied++; }
        });
        if (bulkCapEl && currentRows.some(r => r.hasJurnal)) {
          const withJurnal = currentRows.find(r => r.hasJurnal);
          if (withJurnal) bulkCapEl.value = withJurnal.defaultCapaian;
        }
        UI.toast(applied ? `Materi digenerate dari jurnal untuk ${applied} santri ✓` : 'Tidak ada jurnal pada periode ini', applied ? 'success' : 'error');
      };
      const manualCount = currentRows.filter((row, idx) => {
        const inp = el.querySelector(`[data-tn-cap="${idx}"]`);
        return inp && inp.value.trim() && inp.value.trim() !== row.defaultCapaian;
      }).length;
      if (manualCount) {
        UI.confirmDialog('Generate dari Jurnal', `${manualCount} baris sudah berisi materi editan yang berbeda dari jurnal. Timpa semuanya dengan hasil generate?`, applyRegen);
      } else {
        applyRegen();
      }
    };

    syncControlsAndRender(true);
  }

  function talimForm(sourceJournal = null, initialKelasKeys = []) {
    const db = Store.get();
    const session = Store.getSession();
    const currentUstadz = Store.findUstadz(session?.refId);
    const isAdmin = session?.role === 'admin';
    const source = sourceJournal || {};
    const sourceKelasKeys = initialKelasKeys.length
      ? initialKelasKeys
      : (Array.isArray(source.kelasKeys) && source.kelasKeys.length
        ? source.kelasKeys
        : (source.tingkat && source.kelas ? [Store.talimClassKey(source.tingkat, source.kelas)] : []));
    let selectedKelasKeys = new Set(sourceKelasKeys);
    // ID dibuat saat formulir dibuka, bukan setiap tombol Simpan ditekan.
    // Jadi jika sebuah klik terkirim ulang, server akan meng-upsert jurnal
    // yang sama alih-alih membuat baris Ta'lim baru.
    const journalId = Store.uid('jt');
    const copiedFrom = sourceJournal
      ? `<div class="badge blue" style="margin-bottom:12px">Data dilanjutkan dari jurnal ${UI.esc(UI.fmtDate(source.tanggal))}. Silakan sesuaikan materi atau halaman terbaru.</div>`
      : '';
    const malamDefaults = Store.talimMalamSettings();
    const defaultUstadzId = source.ustadzId || malamDefaults.ustadzIds[0] || '';
    const body = `
      ${copiedFrom}
      ${UI.field('Tanggal', `<input class="clay-input" id="f-talim-tgl" type="date" value="${Store.todayStr()}">`)}
      ${UI.field('Ustadz', isAdmin
        ? `<select class="clay-select" id="f-talim-ustadz"><option value="">- Pilih Ustadz -</option>${UI.optionsFromList(db.ustadz.map(u => ({ v: u.id, l: u.nama })), 'v', 'l', defaultUstadzId)}</select>`
        : `<input class="clay-input" value="${UI.esc(currentUstadz?.nama || 'Ustadz')}" disabled>`)}
      ${UI.field('Mapel', `<select class="clay-select" id="f-talim-mapel"></select>`)}
      ${UI.field('Tingkat & Kelas (bisa pilih beberapa)', `<div class="row" id="f-talim-kelas" style="gap:8px;flex-wrap:wrap"></div><div class="muted" id="f-talim-assignment-info" style="font-size:12px;margin-top:4px"></div>`)}
      ${UI.field('Judul Kitab', `
        <div class="row" style="gap:8px">
          <input class="clay-input" id="f-talim-kitab" placeholder="Contoh: Riyadhus Shalihin" value="${UI.esc(source.judulKitab || malamDefaults.judulKitab)}" style="flex:1">
          <button class="clay-btn sm secondary" type="button" id="btn-talim-buka-kitab-form" style="display:none;white-space:nowrap">Buka Kitab</button>
        </div>`)}
      ${UI.field('Bab', `<input class="clay-input" id="f-talim-bab" placeholder="Contoh: Bab Keikhlasan" value="${UI.esc(source.bab || malamDefaults.bab)}">`)}
      ${UI.field('Pembahasan', `<textarea class="clay-textarea" id="f-talim-bahas" placeholder="Ringkasan materi yang dibahas">${UI.esc(source.pembahasan || '')}</textarea>`)}
      ${UI.field('Halaman', `<input class="clay-input" id="f-talim-halaman" placeholder="Contoh: 12–15" value="${UI.esc(source.halaman || '')}">`)}`;
    const modal = UI.openModal({
      title: sourceJournal ? 'Lanjutkan Jurnal Kajian' : 'Isi Jurnal Kajian', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, close) => close() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, close) => {
          const ustadzId = isAdmin ? m.querySelector('#f-talim-ustadz').value : currentUstadz?.id;
          const ustadz = db.ustadz.find(u => u.id === ustadzId);
          const mapelId = m.querySelector('#f-talim-mapel').value;
          const kelasKeys = [...m.querySelectorAll('[data-talim-jurnal-kelas]:checked')].map(input => input.value);
          const judulKitab = m.querySelector('#f-talim-kitab').value.trim();
          const bab = m.querySelector('#f-talim-bab').value.trim();
          const pembahasan = m.querySelector('#f-talim-bahas').value.trim();
          const halaman = m.querySelector('#f-talim-halaman').value.trim();
          if (!ustadz) { UI.toast('Pilih ustadz', 'error'); return; }
          const assignment = Store.talimAssignmentsForUstadz(ustadz).find(item => item.mapel.id === mapelId);
          if (!assignment || !kelasKeys.length || kelasKeys.some(key => !assignment.kelasKeys.includes(key))) {
            UI.toast('Pilih mapel dan minimal satu kelas sesuai penugasan Ta’lim', 'error'); return;
          }
          if (!judulKitab || !bab || !pembahasan || !halaman) { UI.toast('Lengkapi judul kitab, bab, pembahasan, dan halaman', 'error'); return; }
          if (!db.jurnalTalim) db.jurnalTalim = [];
          const halaqah = Store.findHalaqahForUstadz(ustadz);
          const mapel = Store.findTalimMapel(mapelId);
          const pendidikan = Store.talimClassFromKey(kelasKeys[0]);
          const journal = { id: journalId, tanggal: m.querySelector('#f-talim-tgl').value, ustadzId, ustadz: ustadz.nama, halaqah: halaqah?.nama || ustadz.halaqah || '', mapelId, mapel: mapel?.nama || '', tingkat: pendidikan.tingkat, kelas: pendidikan.kelas, kelasKeys, judulKitab, bab, pembahasan, halaman };
          const existingIndex = db.jurnalTalim.findIndex(j => j.id === journalId);
          if (existingIndex === -1) {
            db.jurnalTalim.push(journal);
            Store.log('Isi jurnal Kajian');
          } else {
            // Jika simpan sebelumnya gagal lalu dicoba ulang, perbarui entri
            // sementara yang sama tanpa menambah duplikat di memori.
            db.jurnalTalim[existingIndex] = journal;
          }
          if (!await Store.save()) return;
          close(); UI.toast('Jurnal Kajian tersimpan', 'success'); talim();
        } }
      ]
    });
    const renderTalimChoices = () => {
      const teacherId = isAdmin ? modal.modal.querySelector('#f-talim-ustadz').value : currentUstadz?.id;
      const teacher = db.ustadz.find(u => u.id === teacherId);
      const assignments = Store.talimAssignmentsForUstadz(teacher);
      const mapelSelect = modal.modal.querySelector('#f-talim-mapel');
      const kelasBox = modal.modal.querySelector('#f-talim-kelas');
      const info = modal.modal.querySelector('#f-talim-assignment-info');
      const priorMapel = mapelSelect.value || source.mapelId;
      const selectedMapel = assignments.some(item => item.mapel.id === priorMapel) ? priorMapel : assignments[0]?.mapel.id || '';
      mapelSelect.innerHTML = `<option value="">Pilih mapel</option>${UI.optionsFromList(assignments.map(item => ({ v: item.mapel.id, l: item.mapel.nama })), 'v', 'l', selectedMapel)}`;
      const selectedAssignment = assignments.find(item => item.mapel.id === mapelSelect.value);
      const availableKelas = selectedAssignment?.kelasKeys || [];
      selectedKelasKeys = new Set([...selectedKelasKeys].filter(key => availableKelas.includes(key)));
      if (!selectedKelasKeys.size && availableKelas.length) selectedKelasKeys.add(availableKelas[0]);
      kelasBox.innerHTML = availableKelas.map(key => `
        <label class="pill ${selectedKelasKeys.has(key) ? 'active' : ''}" style="display:inline-flex;align-items:center;gap:6px;padding:7px 11px;cursor:pointer">
          <input type="checkbox" data-talim-jurnal-kelas value="${UI.esc(key)}" ${selectedKelasKeys.has(key) ? 'checked' : ''} style="margin:0;accent-color:${selectedKelasKeys.has(key) ? '#fff' : 'var(--primary)'}"> ${UI.esc(Store.talimClassLabel(key))}
        </label>`).join('') || '<span class="muted">Belum ada kelas yang ditugaskan.</span>';
      kelasBox.querySelectorAll('[data-talim-jurnal-kelas]').forEach(input => {
        input.onchange = () => {
          if (input.checked) selectedKelasKeys.add(input.value);
          else selectedKelasKeys.delete(input.value);
          input.closest('label').classList.toggle('active', input.checked);
          input.style.accentColor = input.checked ? '#fff' : 'var(--primary)';
        };
      });
      const disabled = !assignments.length;
      mapelSelect.disabled = disabled;
      info.textContent = disabled
        ? 'Belum ada penugasan Ta’lim untuk ustadz ini. Minta admin mengatur mapel dan kelas di Settings → Ta’lim.'
        : 'Pilih satu atau beberapa kelas yang ditugaskan admin untuk mapel ini.';

      const currentMapelObj = Store.findTalimMapel(mapelSelect.value);
      const btnBukaKitab = modal.modal.querySelector('#btn-talim-buka-kitab-form');
      const kitabInput = modal.modal.querySelector('#f-talim-kitab');
      if (currentMapelObj && currentMapelObj.kitabUrl) {
        if (btnBukaKitab) {
          btnBukaKitab.style.display = 'inline-flex';
          btnBukaKitab.textContent = 'Buka Kitab (' + (currentMapelObj.kitabNama || currentMapelObj.nama) + ')';
          btnBukaKitab.onclick = () => {
            UI.openKitabViewer({
              title: currentMapelObj.kitabNama || currentMapelObj.nama,
              sub: 'Mapel: ' + currentMapelObj.nama,
              url: currentMapelObj.kitabUrl
            });
          };
        }
        if (!sourceJournal && currentMapelObj.kitabNama && (!kitabInput.value || kitabInput.value === malamDefaults.judulKitab)) {
          kitabInput.value = currentMapelObj.kitabNama;
        }
      } else if (btnBukaKitab) {
        btnBukaKitab.style.display = 'none';
      }
    };
    if (isAdmin) modal.modal.querySelector('#f-talim-ustadz').onchange = renderTalimChoices;
    modal.modal.querySelector('#f-talim-mapel').onchange = renderTalimChoices;
    renderTalimChoices();
  }

  /* ---------------- Pembelajaran ---------------- */
  function pembelajaran() {
    const c = ctx(); _scope = c.scope;
    const navItems = (c.role === 'admin') ? Admin.nav('ustadz_pembelajaran') : nav('ustadz_pembelajaran');
    Shared.shell(c.role, navItems, '');
    const tabMeta = [
      Store.hasFeature('tahsin') ? { key: 'tahsin', label: 'Tahsin' } : null,
      Store.hasFeature('ziyadah') ? { key: 'ziyadah', label: 'Ziyadah' } : null,
      Store.hasFeature('mutqin') ? { key: 'mutqin', label: 'Mutqin' } : null,
      Store.hasFeature('murojaah') ? { key: 'murojaah', label: 'Murojaah' } : null,
    ].filter(Boolean);
    if (!tabMeta.length) {
      Shared.setHeader('Pembelajaran', 'Belum ada program aktif');
      document.getElementById('view-content').innerHTML = '<div class="clay-card"><div class="empty">Belum ada program pembelajaran yang diaktifkan untuk lembaga ini.</div></div>';
      return;
    }
    Shared.setHeader('Pembelajaran', [...tabMeta.map(t => t.label), 'Umum'].join(' · '));
    tabMeta.push({ key: 'umum', label: 'Umum' });
    const validTabs = tabMeta.map(t => t.key);
    let currentTab = validTabs[0];
    try {
      const saved = sessionStorage.getItem('tahfidz_pembelajaran_tab');
      if (saved && validTabs.includes(saved)) currentTab = saved;
    } catch (e) {}

    document.getElementById('view-content').innerHTML = `
      <div class="pill-tabs" id="tabs">
        ${tabMeta.map(t => `<button class="pill ${currentTab === t.key ? 'active' : ''}" data-tab="${t.key}"> ${t.label}</button>`).join('')}
      </div>
      <div id="tab-content"></div>`;
    const tabs = document.getElementById('tabs');
    const render = (tab) => {
      try { sessionStorage.setItem('tahfidz_pembelajaran_tab', tab); } catch (e) {}
      tabs.querySelectorAll('.pill').forEach(p => p.classList.toggle('active', p.dataset.tab === tab));
      if (tab === 'tahsin') renderTahsin();
      else if (tab === 'ziyadah') renderZiyadah();
      else if (tab === 'mutqin') renderMutqin();
      else if (tab === 'murojaah') renderMurojaah();
      else renderUmum();
    };
    tabs.querySelectorAll('.pill').forEach(p => p.onclick = () => render(p.dataset.tab));
    render(currentTab);
  }

  function modeSelector(onChange) {
    return `<div class="row mb">
      <span class="muted" style="font-size:13px">Mode:</span>
      <button class="pill active" data-mode="saya">Halaqah Saya</button>
      <button class="pill" data-mode="umum">Halaqah Umum</button>
    </div>`;
  }
  function bindMode(container, getSantriFn, rerender) {
    container.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      container.querySelectorAll('[data-mode]').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      rerender(b.dataset.mode);
    });
  }

  /* ----- Tahsin ----- */
  function renderTahsin() {
    const db = Store.get();
    const santri = mySantri('Tahsin').filter(s => Store.santriHasProgram(s, 'Tahsin'));
    const tmrw = Store.tambahHari(Store.todayStr(), 1);
    const rows = santri.map(s => {
      const rec = db.tahsin.filter(t => t.santriId === s.id).sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];
      const tomorrowDone = db.tahsin.some(t => t.santriId === s.id && t.tanggal === tmrw);
      const tmrwBadge = tomorrowDone ? ' <span class="badge purple" title="Sudah setor maju untuk besok">Besok ✓</span>' : '';
      return `<tr><td><b>${UI.esc(s.nama)}</b></td><td>${rec ? 'Hal ' + rec.halAwal + '-' + rec.halAkhir : '<span class="muted">-</span>'}</td><td>${rec ? rec.nilai : '-'}</td><td><button class="clay-btn sm primary" data-input="${s.id}">+ Input</button>${tmrwBadge}</td></tr>`;
    }).join('');
    document.getElementById('tab-content').innerHTML = `
      <div class="clay-card">
        <div class="section-title">Input Tahsin</div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Santri</th><th>Terakhir</th><th>Nilai</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4"><div class="empty">Tidak ada santri.</div></td></tr>'}</tbody>
        </table></div>
      </div>`;
    document.querySelectorAll('[data-input]').forEach(b => b.onclick = () => tahsinForm(b.dataset.input));
  }

  function bindAyatMax(surahInputId, ayatInputIds) {
    const surahInput = document.getElementById(surahInputId);
    if (!surahInput) return;
    const parseSurah = (v) => { const m = String(v).match(/^\d+/); return m ? Number(m[0]) : 0; };
    const update = () => {
      const n = parseSurah(surahInput.value);
      const s = getSurah(n);
      const maxAyat = s ? s.ayahs : 0;
      ayatInputIds.split(',').forEach(id => {
        const el = document.getElementById(id.trim());
        if (el) { el.max = maxAyat; if (maxAyat > 0 && Number(el.value) > maxAyat) el.value = maxAyat; }
      });
    };
    surahInput.oninput = update;
  }

  function bindSetoranPreview(root, prefix) {
    const scope = root || document;
    const button = scope.querySelector('#' + prefix + '-open-quran');
    const fields = ['sa', 'aa', 'sk', 'ak'].map(name => scope.querySelector('#' + prefix + '-' + name));
    if (!button || fields.some(field => !field)) return () => {};
    const range = () => ({
      sAwal: parseInt(fields[0].value) || 0,
      aAwal: Number(fields[1].value) || 0,
      sAkhir: parseInt(fields[2].value) || 0,
      aAkhir: Number(fields[3].value) || 0
    });
    const validRange = ({ sAwal, aAwal, sAkhir, aAkhir }) => {
      const first = getSurah(sAwal), last = getSurah(sAkhir);
      return !!(first && last && aAwal >= 1 && aAwal <= first.ayahs && aAkhir >= 1 && aAkhir <= last.ayahs
        && sAwal <= sAkhir && (sAwal !== sAkhir || aAwal <= aAkhir));
    };
    const update = () => {
      button.hidden = !validRange(range());
    };
    fields.forEach(field => {
      field.addEventListener('input', update);
      field.addEventListener('change', update);
    });
    button.onclick = () => {
      const selected = range();
      if (!validRange(selected)) return;
      const first = getSurah(selected.sAwal);
      const last = getSurah(selected.sAkhir);
      const popup = UI.openModal({
        title: 'Al-Qur’an untuk Disimak',
        sub: first.latin + ':' + selected.aAwal + ' — ' + last.latin + ':' + selected.aAkhir,
        bodyHTML: '<div id="setoran-quran-popup" class="setoran-quran-popup"><span class="muted">Memuat bacaan Al-Qur’an…</span></div>',
        actions: [{ label: 'Tutup', cls: 'ghost', onClick: (m, close) => close() }]
      });
      Quran.previewRange(popup.modal.querySelector('#setoran-quran-popup'), selected.sAwal, selected.aAwal, selected.sAkhir, selected.aAkhir);
    };
    update();
    return update;
  }

  function quickScoreButtons(targetInputId = 'f-nilai') {
    return `
      <div class="row" style="gap:4px;margin-top:6px;flex-wrap:wrap">
        <button type="button" class="clay-btn sm ghost" style="padding:3px 7px;font-size:11px" onclick="const el=document.getElementById('${targetInputId}');if(el){el.value=75;el.dispatchEvent(new Event('input'))}">75 (C)</button>
        <button type="button" class="clay-btn sm ghost" style="padding:3px 7px;font-size:11px" onclick="const el=document.getElementById('${targetInputId}');if(el){el.value=80;el.dispatchEvent(new Event('input'))}">80 (B)</button>
        <button type="button" class="clay-btn sm ghost" style="padding:3px 7px;font-size:11px" onclick="const el=document.getElementById('${targetInputId}');if(el){el.value=85;el.dispatchEvent(new Event('input'))}">85 (B+)</button>
        <button type="button" class="clay-btn sm ghost" style="padding:3px 7px;font-size:11px" onclick="const el=document.getElementById('${targetInputId}');if(el){el.value=90;el.dispatchEvent(new Event('input'))}">90 (A)</button>
        <button type="button" class="clay-btn sm ghost" style="padding:3px 7px;font-size:11px" onclick="const el=document.getElementById('${targetInputId}');if(el){el.value=95;el.dispatchEvent(new Event('input'))}">95 (A+)</button>
        <button type="button" class="clay-btn sm ghost" style="padding:3px 7px;font-size:11px" onclick="const el=document.getElementById('${targetInputId}');if(el){el.value=100;el.dispatchEvent(new Event('input'))}">100 (Mumtaz)</button>
      </div>
    `;
  }

  function tahsinForm(santriId, tanggalTarget) {
    const s = Store.findSantri(santriId);
    const today = Store.todayStr();
    const tomorrow = Store.tambahHari(today, 1);
    const initTgl = tanggalTarget || today;
    const body = `
      ${UI.field('Santri', `<input class="clay-input" value="${UI.esc(s.nama)}" disabled>`)}
      ${UI.field('Tanggal Setoran', `
        <div class="row" style="gap:6px;margin-bottom:6px">
          <button type="button" class="clay-btn sm ${initTgl === today ? 'primary' : 'ghost'}" id="btn-tgl-today">Hari Ini</button>
          <button type="button" class="clay-btn sm ${initTgl === tomorrow ? 'primary' : 'ghost'}" id="btn-tgl-tomorrow">⏩ Besok (${UI.fmtDate(tomorrow)}) - Setoran Maju</button>
        </div>
        <input class="clay-input" id="f-tgl" type="date" value="${initTgl}">
        <div id="tgl-info" class="muted" style="font-size:12px;margin-top:4px"></div>
      `)}
      <div class="row">
        <div style="flex:1">${UI.field('Halaman Awal', `<input class="clay-input" id="f-ha" type="number" step="any" min="0.5" value="1">`)}</div>
        <div style="flex:1">${UI.field('Halaman Akhir', `<input class="clay-input" id="f-hk" type="number" step="any" min="0.5" value="2">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Total Halaman', `<input class="clay-input" id="f-total-hlm" type="number" step="0.5" min="0.5" value="2">`)}</div>
        <div style="flex:1">${UI.field('Nilai', `<input class="clay-input" id="f-nilai" type="number" min="0" max="100" value="80">${quickScoreButtons('f-nilai')}`)}</div>
      </div>
      ${UI.field('Catatan', `<textarea class="clay-textarea" id="f-cat"></textarea>`)}`;
    const modal = UI.openModal({
      title: 'Input Tahsin', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, c) => {
          const db = Store.get();
          const tglVal = m.querySelector('#f-tgl').value;
          const isMaju = tglVal > today;
          const haVal = +m.querySelector('#f-ha').value;
          const hkVal = +m.querySelector('#f-hk').value;
          const totalHlm = (+m.querySelector('#f-total-hlm')?.value) || ((hkVal >= haVal) ? (hkVal - haVal + 1) : 0.5);
          const nilaiVal = +m.querySelector('#f-nilai').value;
          const catVal = m.querySelector('#f-cat').value.trim();
          db.tahsin.push({
            id: Store.uid('ts'), santriId, ustadzId: ustadzIdFor(santriId, 'Tahsin'),
            tanggal: tglVal, halAwal: haVal, halAkhir: hkVal,
            pages: totalHlm, totalHafalan: totalHlm, nilai: nilaiVal,
            catatan: (catVal + (isMaju ? ' (Setoran Maju)' : '')).trim(),
            _created: Date.now()
          });
          const wUser = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
          if (wUser) Store.addNotif(wUser.id, 'wali', (isMaju ? 'Setoran Maju ' : 'Nilai ') + 'Tahsin baru: ' + s.nama);
          const msg = formatPesanSetoranWA({
            santri: s,
            awal: 'Halaman ' + haVal,
            hingga: 'Halaman ' + hkVal,
            jumlah: totalHlm + ' hlm',
            nilai: nilaiVal,
            keterangan: (catVal ? catVal + ' ' : '') + (isMaju ? '(Setoran Maju / Bayar di Muka)' : 'Tahsin'),
            tanggal: tglVal
          });
          waReport(santriId, msg);
          if (!await Store.save()) return;
          Store.log('Input tahsin ' + s.nama + (isMaju ? ' (Setoran Maju)' : ''));
          c();
          UI.toast(isMaju ? 'Setoran Maju Tahsin tersimpan' : 'Tersimpan', 'success');
          renderTahsin();
        } }
      ]
    });
    const tglInput = modal.modal.querySelector('#f-tgl');
    const btnToday = modal.modal.querySelector('#btn-tgl-today');
    const btnTomorrow = modal.modal.querySelector('#btn-tgl-tomorrow');
    const tglInfo = modal.modal.querySelector('#tgl-info');
    function updateTglUI() {
      const val = tglInput.value;
      if (btnToday) btnToday.className = 'clay-btn sm ' + (val === today ? 'primary' : 'ghost');
      if (btnTomorrow) btnTomorrow.className = 'clay-btn sm ' + (val === tomorrow ? 'primary' : 'ghost');
      if (val > today) {
        tglInfo.innerHTML = `<span style="color:var(--primary);font-weight:600">⏩ Setoran Maju (Bayar di Muka untuk ${UI.fmtDate(val)})</span>`;
      } else if (val < today) {
        tglInfo.innerHTML = `<span style="color:var(--muted)">⏪ Pembayaran Setoran Tertinggal (${UI.fmtDate(val)})</span>`;
      } else {
        tglInfo.innerHTML = '';
      }
    }
    if (btnToday) btnToday.onclick = () => { tglInput.value = today; updateTglUI(); };
    if (btnTomorrow) btnTomorrow.onclick = () => { tglInput.value = tomorrow; updateTglUI(); };
    if (tglInput) tglInput.onchange = updateTglUI;
    updateTglUI();
  }

  /* ----- Ziyadah (Bacaan + Hafalan) ----- */
  function renderZiyadah() {
    const db = Store.get();
    const santri = mySantri('Ziyadah').filter(s => Store.santriHasProgram(s, 'Ziyadah'));
    const t = Store.todayStr();
    const tmrw = Store.tambahHari(t, 1);
    const rows = santri.map(s => {
      const last = Store.lastZiyadah(s.id);
      const totalH = Store.totalHafalanSantri(s.id);
      const bacaanToday = db.ziyadahBacaan.some(z => z.santriId === s.id && z.tanggal === t);
      const hafalanToday = db.ziyadahHafalan.some(z => z.santriId === s.id && z.tanggal === t);
      const hafalanTomorrow = db.ziyadahHafalan.some(z => z.santriId === s.id && z.tanggal === tmrw);
      let badge = '';
      if (hafalanToday) badge = ' <span class="badge green">Selesai ✓</span>';
      else if (bacaanToday) badge = ' <span class="badge" style="background:var(--blue,#2196F3)">Bacaan ✓</span>';
      if (hafalanTomorrow) badge += ' <span class="badge purple" title="Sudah setor maju untuk besok">Besok ✓</span>';
      return `<tr><td><b>${UI.esc(s.nama)}</b></td><td>${last ? getSurah(last.sAkhir).latin + ':' + last.aAkhir : '<span class="muted">-</span>'}</td><td>${totalH ? formatHafalan(totalH) : '-'}</td><td><button class="clay-btn sm primary" data-setoran="${s.id}">+ Setoran</button>${badge}</td></tr>`;
    }).join('');
    document.getElementById('tab-content').innerHTML = `
      <div class="clay-card">
        <div class="section-title">Input Ziyadah</div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Santri</th><th>Lanjutan Terakhir</th><th>Total Hafalan</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4"><div class="empty">Tidak ada santri.</div></td></tr>'}</tbody>
        </table></div>
      </div>`;
    document.querySelectorAll('[data-setoran]').forEach(b => b.onclick = () => ziyadahForm(b.dataset.setoran));
  }

  function ziyadahForm(santriId, tanggalTarget) {
    const s = Store.findSantri(santriId);
    const db = Store.get();
    const t = Store.todayStr();
    const tomorrow = Store.tambahHari(t, 1);
    const initTgl = tanggalTarget || t;
    const halaqah = Store.halaqahForSantriProgram(s, 'Ziyadah');
    const bacaanRequired = !!(halaqah && halaqah.setoranBacaan);
    const bacaanToday = db.ziyadahBacaan.filter(z => z.santriId === santriId && z.tanggal === initTgl).sort((a, b) => (b._created||0)-(a._created||0))[0];
    const hafalanToday = db.ziyadahHafalan.some(z => z.santriId === santriId && z.tanggal === initTgl);
    const skipBacaan = bacaanRequired && !!bacaanToday && !hafalanToday;
    const hafalanReady = !bacaanRequired || skipBacaan;

    // Ayat terakhir yang disetorkan menjadi patokan, bukan catatan dengan
    // tanggal terbesar: setoran tertinggal bisa diinput belakangan dengan
    // tanggal lama, jadi ayat yang sudah lewat tidak boleh diulang.
    const last = Store.lastZiyadah(santriId);
    let defSA = 2, defAA = 1, defSK = 2, defAK = 5;
    if (bacaanToday) {
      defSA = bacaanToday.sAwal; defAA = bacaanToday.aAwal;
      defSK = bacaanToday.sAkhir; defAK = bacaanToday.aAkhir;
    } else if (last) {
      const n = nextHafalanPosition(last.sAkhir, last.aAkhir, db.settings.juzOrder);
      if (n) { defSA = n.surah; defAA = n.ayah; defSK = n.surah; defAK = n.ayah + 4; }
    }
    const patokan = bacaanToday || last;
    const lanjutanLabel = patokan
      ? getSurah(patokan.sAkhir).latin + ':' + patokan.aAkhir + ' - ' + UI.fmtDate(patokan.tanggal)
      : '';
    function surahLabel(n) { const s = getSurah(n); return s ? s.n + '. ' + s.latin : n; }
    function riwayatSingkat() {
      const d = Store.get();
      const semua = [...d.ziyadahHafalan.filter(z => z.santriId === santriId), ...d.ziyadahBacaan.filter(z => z.santriId === santriId)]
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || ((b._created||0)-(a._created||0)))
        .slice(0, 3);
      if (!semua.length) return '<span class="muted">Belum ada setoran</span>';
      return semua.map(r => {
        const label = r.nilai !== undefined ? 'Hafalan' : 'Bacaan';
        const sA = getSurah(r.sAwal).latin;
        const sK = getSurah(r.sAkhir).latin;
        return `<div style="font-size:13px;padding:4px 0">${UI.fmtDate(r.tanggal)} — ${label}: ${sA}:${r.aAwal} → ${sK}:${r.aAkhir}</div>`;
      }).join('');
    }

    let hSlide = null;

    const bacaanLocked = skipBacaan ? 'opacity:0.5;border-left:3px solid var(--muted)' : 'border-left:3px solid var(--primary)';
    const bacaanDisabled = skipBacaan ? 'disabled' : '';
    const btnBacaanHide = skipBacaan ? 'style="display:none"' : '';
    const bacaanOkShow = skipBacaan ? 'style="display:inline"' : 'style="display:none"';
    const hafalanActive = hafalanReady ? 'opacity:1;border-left:3px solid var(--primary)' : 'opacity:0.5;border-left:3px solid var(--muted)';
    const hafalanDisabled = hafalanReady ? '' : 'disabled';
    const btnHafalanDisabled = hafalanReady ? '' : 'disabled';

    const body = `
      ${UI.field('Santri', `<input class="clay-input" value="${UI.esc(s.nama)}" disabled>`)}
      ${UI.field('Tanggal Setoran', `
        <div class="row" style="gap:6px;margin-bottom:6px">
          <button type="button" class="clay-btn sm ${initTgl === t ? 'primary' : 'ghost'}" id="btn-tgl-today">Hari Ini</button>
          <button type="button" class="clay-btn sm ${initTgl === tomorrow ? 'primary' : 'ghost'}" id="btn-tgl-tomorrow">⏩ Besok (${UI.fmtDate(tomorrow)}) - Setoran Maju</button>
        </div>
        <input class="clay-input" id="f-tgl" type="date" value="${initTgl}">
        <div id="tgl-info" class="muted" style="font-size:12px;margin-top:4px"></div>
      `)}
      <hr style="border:none;border-top:1px solid var(--border,#ddd);margin:12px 0">
      <div id="sec-bacaan" class="clay-card pad-sm mb" style="display:${bacaanRequired ? 'block' : 'none'};background:var(--bg);${bacaanLocked}">
        <div class="section-title" style="font-size:14px;margin:0 0 8px 0">Setoran Bacaan</div>
        <div class="row">
          <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="b-sa" list="dl-surah" type="text" value="${surahLabel(defSA)}" autocomplete="off" ${bacaanDisabled}>`)}</div>
          <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="b-aa" type="number" min="1" max="${getSurah(defSA) ? getSurah(defSA).ayahs : 286}" value="${Math.min(defAA, getSurah(defSA) ? getSurah(defSA).ayahs : 286)}" ${bacaanDisabled}>`)}</div>
        </div>
        <div class="row">
          <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="b-sk" list="dl-surah" type="text" value="${surahLabel(defSK)}" autocomplete="off" ${bacaanDisabled}>`)}</div>
          <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="b-ak" type="number" min="1" max="${getSurah(defSK) ? getSurah(defSK).ayahs : 286}" value="${Math.min(defAK, getSurah(defSK) ? getSurah(defSK).ayahs : 286)}" ${bacaanDisabled}>`)}</div>
        </div>
        <button class="clay-btn ghost sm setoran-quran-btn" id="b-open-quran" type="button" hidden>Buka Al-Qur’an</button>
        <button class="clay-btn primary" id="btn-simpan-bacaan" style="margin-top:8px" ${btnBacaanHide}>Simpan Bacaan</button>
        <span id="bacaan-ok" ${bacaanOkShow} style="margin-top:8px;color:var(--green)">✓ Bacaan tersimpan</span>
      </div>
      <div id="sec-hafalan" class="clay-card pad-sm mb" style="background:var(--bg);${hafalanActive}">
        <div class="section-title" style="font-size:14px;margin:0 0 8px 0">Setoran Hafalan</div>
        <div class="muted" style="font-size:12px;margin-bottom:8px">${lanjutanLabel ? 'Dilanjutkan dari ' + UI.esc(lanjutanLabel) : 'Belum ada riwayat setoran'}</div>
        <div class="row">
          <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="h-sa" list="dl-surah" type="text" value="${surahLabel(defSA)}" autocomplete="off" ${hafalanDisabled}>`)}</div>
          <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="h-aa" type="number" min="1" max="${getSurah(defSA) ? getSurah(defSA).ayahs : 286}" value="${Math.min(defAA, getSurah(defSA) ? getSurah(defSA).ayahs : 286)}" ${hafalanDisabled}>`)}</div>
        </div>
        <div class="row">
          <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="h-sk" list="dl-surah" type="text" value="${surahLabel(defSK)}" autocomplete="off" ${hafalanDisabled}>`)}</div>
          <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="h-ak" type="number" min="1" max="${getSurah(defSK) ? getSurah(defSK).ayahs : 286}" value="${Math.min(defAK, getSurah(defSK) ? getSurah(defSK).ayahs : 286)}" ${hafalanDisabled}>`)}</div>
        </div>
        <button class="clay-btn ghost sm setoran-quran-btn" id="h-open-quran" type="button" hidden>Buka Al-Qur’an</button>
        <div id="calc-preview" class="clay-card pad-sm mt" style="background:var(--bg);font-size:13px"></div>
        ${UI.field('Nilai', `<input class="clay-input" id="f-nilai" type="number" min="0" max="100" value="80" ${hafalanDisabled}>${quickScoreButtons('f-nilai')}`)}
        ${UI.field('Catatan', `<textarea class="clay-textarea" id="f-cat" ${hafalanDisabled}></textarea>`)}
        <button class="clay-btn primary" id="btn-simpan-hafalan" style="margin-top:8px" ${btnHafalanDisabled}>Simpan Hafalan</button>
      </div>
      <div class="clay-card pad-sm" style="background:var(--bg)"><b>Peta Hafalan</b> <span class="muted" style="font-size:11px">· abu-abu = belum disetor · kuning = disetor sebagian · hijau = selesai 1 halaman</span><div id="hafalan-map" style="margin-top:8px;overflow:auto;max-height:300px">${Shared.hafalanMapHTML(santriId)}</div></div>
      <div class="clay-card pad-sm" style="background:var(--bg);font-size:13px"><b> Riwayat 3 setoran terakhir:</b> <div id="riwayat-list">${riwayatSingkat()}</div></div>`;

    const modal = UI.openModal({
      title: 'Setoran Ziyadah',
      sub: s.nama,
      bodyHTML: body,
      actions: [
        { label: 'Tutup', cls: 'ghost', onClick: (m, c) => c() }
      ]
    });

    const refreshBacaanPreview = bacaanRequired ? bindSetoranPreview(modal.modal, 'b') : () => {};
    const refreshHafalanPreview = bindSetoranPreview(modal.modal, 'h');

    const tglInput = modal.modal.querySelector('#f-tgl');
    const btnToday = modal.modal.querySelector('#btn-tgl-today');
    const btnTomorrow = modal.modal.querySelector('#btn-tgl-tomorrow');
    const tglInfo = modal.modal.querySelector('#tgl-info');

    function updateTglUI() {
      const val = tglInput.value;
      if (btnToday) btnToday.className = 'clay-btn sm ' + (val === t ? 'primary' : 'ghost');
      if (btnTomorrow) btnTomorrow.className = 'clay-btn sm ' + (val === tomorrow ? 'primary' : 'ghost');
      if (val > t) {
        tglInfo.innerHTML = `<span style="color:var(--primary);font-weight:600">⏩ Setoran Maju (Bayar di Muka untuk ${UI.fmtDate(val)})</span>`;
      } else if (val < t) {
        tglInfo.innerHTML = `<span style="color:var(--muted)">⏪ Pembayaran Setoran Tertinggal (${UI.fmtDate(val)})</span>`;
      } else {
        tglInfo.innerHTML = '';
      }
    }
    if (btnToday) btnToday.onclick = () => { tglInput.value = t; updateTglUI(); };
    if (btnTomorrow) btnTomorrow.onclick = () => { tglInput.value = tomorrow; updateTglUI(); };
    if (tglInput) tglInput.onchange = updateTglUI;
    updateTglUI();

    setTimeout(() => {
      bindAyatMax('b-sa', 'b-aa,b-ak');
      bindAyatMax('b-sk', 'b-aa,b-ak');
    }, 50);

    if (hafalanReady) {
      document.getElementById('sec-hafalan').style.opacity = '1';
      document.getElementById('sec-hafalan').style.borderLeftColor = 'var(--primary)';
      setTimeout(() => {
        bindAyatMax('h-sa', 'h-aa');
        bindAyatMax('h-sk', 'h-ak');
        const calc = () => {
          const hsa = parseInt(document.getElementById('h-sa').value) || 0;
          const hsk = parseInt(document.getElementById('h-sk').value) || 0;
          const haa = +document.getElementById('h-aa').value;
          const hak = +document.getElementById('h-ak').value;
          const hh = computeHafalan(hsa, haa, hsk, hak);
          document.getElementById('calc-preview').innerHTML = hh
            ? `<b> Auto Hitung:</b> ${hh.ayahs} ayat · Juz ${hh.juzStart}${hh.juzRange > 1 ? '-' + hh.juzEnd : ''}${hh.pages ? ' · ✓ ' + hh.pages + ' halaman penuh' : ' · baru sebagian halaman'}`
            : '<span class="muted">Range belum valid.</span>';
        };
        document.querySelectorAll('#h-sa,#h-aa,#h-sk,#h-ak').forEach(el => el.oninput = calc);
        calc();
        hSlide = setInterval(calc, 300);
      }, 50);
    }

    if (bacaanRequired) document.getElementById('btn-simpan-bacaan').onclick = async () => {
      const sa = document.getElementById('b-sa').value;
      const sk = document.getElementById('b-sk').value;
      const sA = sa ? parseInt(sa) : defSA;
      const sK = sk ? parseInt(sk) : defSK;
      if (!sA || !sK) { UI.toast('Pilih surat yang valid', 'error'); return; }
      const sAyah = getSurah(sA); const sKyah = getSurah(sK);
      const aaEl = document.getElementById('b-aa');
      const akEl = document.getElementById('b-ak');
      if (sAyah && +aaEl.value > sAyah.ayahs) { UI.toast('Awal ayat melebihi batas surat', 'error'); return; }
      if (sKyah && +akEl.value > sKyah.ayahs) { UI.toast('Akhir ayat melebihi batas surat', 'error'); return; }

      const curTgl = document.getElementById('f-tgl') ? document.getElementById('f-tgl').value : t;
      const isMaju = curTgl > t;
      const d = Store.get();
      d.ziyadahBacaan.push({
        id: Store.uid('zb'), santriId, ustadzId: ustadzIdFor(santriId, 'Ziyadah'),
        tanggal: curTgl, sAwal: sA, aAwal: +aaEl.value,
        sAkhir: sK, aAkhir: +akEl.value, _created: Date.now()
      });
      if (!await Store.save()) return;
      Store.log('Setor ziyadah bacaan ' + s.nama + (isMaju ? ' (Setoran Maju)' : ''));
      UI.toast(isMaju ? 'Setoran Maju bacaan tersimpan' : 'Setoran bacaan tersimpan', 'success');

      document.getElementById('sec-bacaan').style.opacity = '0.5';
      document.getElementById('sec-bacaan').style.borderLeftColor = 'var(--muted)';
      document.querySelectorAll('#sec-bacaan input').forEach(el => el.disabled = true);
      document.getElementById('btn-simpan-bacaan').style.display = 'none';
      document.getElementById('bacaan-ok').style.display = 'inline';

      document.getElementById('h-sa').value = surahLabel(sA);
      document.getElementById('h-sk').value = surahLabel(sK);
      document.getElementById('h-aa').value = aaEl.value;
      document.getElementById('h-ak').value = akEl.value;
      refreshHafalanPreview();

      document.getElementById('sec-hafalan').style.opacity = '1';
      document.getElementById('sec-hafalan').style.borderLeftColor = 'var(--primary)';
      document.querySelectorAll('#h-sa,#h-aa,#h-sk,#h-ak,#f-nilai,#f-cat').forEach(el => el.disabled = false);
      document.getElementById('btn-simpan-hafalan').disabled = false;

      bindAyatMax('h-sa', 'h-aa');
      bindAyatMax('h-sk', 'h-ak');

      const calc = () => {
        const hsa = parseInt(document.getElementById('h-sa').value) || 0;
        const hsk = parseInt(document.getElementById('h-sk').value) || 0;
        const haa = +document.getElementById('h-aa').value;
        const hak = +document.getElementById('h-ak').value;
        const hh = computeHafalan(hsa, haa, hsk, hak);
        document.getElementById('calc-preview').innerHTML = hh
          ? `<b> Auto Hitung:</b> ${hh.ayahs} ayat · Juz ${hh.juzStart}${hh.juzRange > 1 ? '-' + hh.juzEnd : ''}${hh.pages ? ' · ✓ ' + hh.pages + ' halaman penuh' : ' · baru sebagian halaman'}`
          : '<span class="muted">Range belum valid.</span>';
      };
      document.querySelectorAll('#h-sa,#h-aa,#h-sk,#h-ak').forEach(el => el.oninput = calc);
      calc();

      document.getElementById('riwayat-list').innerHTML = riwayatSingkat();
      hSlide = setInterval(calc, 300);
    };

    document.getElementById('btn-simpan-hafalan').onclick = async () => {
      const sa = document.getElementById('h-sa').value;
      const sk = document.getElementById('h-sk').value;
      const sA = sa ? parseInt(sa) : defSA;
      const sK = sk ? parseInt(sk) : defSK;
      const aA = +document.getElementById('h-aa').value;
      const aK = +document.getElementById('h-ak').value;
      const sAyh = getSurah(sA); const sKyh = getSurah(sK);
      if (sAyh && aA > sAyh.ayahs) { UI.toast('Awal ayat melebihi batas surat', 'error'); return; }
      if (sKyh && aK > sKyh.ayahs) { UI.toast('Akhir ayat melebihi batas surat', 'error'); return; }
      const h = computeHafalan(sA, aA, sK, aK);
      if (!h) { UI.toast('Range ayat tidak valid', 'error'); return; }

      const curTgl = document.getElementById('f-tgl') ? document.getElementById('f-tgl').value : t;
      const isMaju = curTgl > t;
      const d = Store.get();
      const catVal = document.getElementById('f-cat').value.trim();
      d.ziyadahHafalan.push({
        id: Store.uid('zh'), santriId, ustadzId: ustadzIdFor(santriId, 'Ziyadah'),
        tanggal: curTgl, sAwal: sA, aAwal: aA,
        sAkhir: sK, aAkhir: aK, nilai: +document.getElementById('f-nilai').value,
        catatan: (catVal + (isMaju ? ' (Setoran Maju)' : '')).trim(),
        _created: Date.now()
      });
      const wUser = d.users.find(u => u.role === 'wali' && u.refId === s.waliId);
      if (wUser) Store.addNotif(wUser.id, 'wali', (isMaju ? 'Setoran Maju: ' : 'Setoran baru: ') + s.nama + ' (' + formatHafalan(h) + ')');
      const awalSurah = 'Surat ' + (getSurah(sA) ? getSurah(sA).latin : sA) + ' Ayat ' + aA;
      const hinggaSurah = 'Surat ' + (getSurah(sK) ? getSurah(sK).latin : sK) + ' Ayat ' + aK;
      const nilaiVal = +document.getElementById('f-nilai').value;
      const msg = formatPesanSetoranWA({
        santri: s,
        awal: awalSurah,
        hingga: hinggaSurah,
        jumlah: formatHafalan(h),
        nilai: nilaiVal,
        keterangan: (catVal ? catVal + ' ' : '') + (isMaju ? '(Setoran Maju / Bayar di Muka)' : (catVal ? '' : '-')),
        tanggal: curTgl
      });
      waReport(santriId, msg);
      if (!await Store.save()) return;
      Store.log('Setor ziyadah hafalan ' + s.nama + (isMaju ? ' (Setoran Maju)' : ''));
      if (hSlide) clearInterval(hSlide);
      modal.close();
      UI.toast((isMaju ? 'Setoran Maju tersimpan · ' : 'Tersimpan · ') + formatHafalan(h), 'success');
      renderZiyadah();
    };
  }

  /* ----- Mutqin ----- */
  function renderMutqin() {
    const db = Store.get();
    const santri = mySantri('Mutqin').filter(s => Store.santriHasProgram(s, 'Mutqin') || (db.mutqin || []).some(m => m.santriId === s.id));
    const tmrw = Store.tambahHari(Store.todayStr(), 1);
    const rows = santri.map(s => {
      const rec = (db.mutqin || []).filter(m => m.santriId === s.id).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || ((b._created || 0) - (a._created || 0)))[0];
      const tomorrowDone = (db.mutqin || []).some(m => m.santriId === s.id && m.tanggal === tmrw);
      const tmrwBadge = tomorrowDone ? ' <span class="badge purple" title="Sudah murajaah maju untuk besok">Besok ✓</span>' : '';
      const surahInfo = rec ? ((getSurah(rec.sAkhir) ? getSurah(rec.sAkhir).latin : (rec.sAkhir || '-')) + ':' + rec.aAkhir) : '<span class="muted">-</span>';
      return `<tr><td><b>${UI.esc(s.nama)}</b></td><td>${surahInfo}</td><td>${rec ? rec.totalHafalan + ' hlm' : '-'}</td><td><button class="clay-btn sm primary" data-input="${s.id}">+ Mutqin</button>${tmrwBadge}</td></tr>`;
    }).join('');
    document.getElementById('tab-content').innerHTML = `
      <div class="clay-card">
        <div class="section-title">Input Mutqin (Murajaah)</div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Santri</th><th>Terakhir</th><th>Total</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4"><div class="empty">Tidak ada santri.</div></td></tr>'}</tbody>
        </table></div>
      </div>`;
    document.querySelectorAll('[data-input]').forEach(b => b.onclick = () => mutqinForm(b.dataset.input));
  }

  function mutqinForm(santriId, tanggalTarget) {
    const s = Store.findSantri(santriId);
    const today = Store.todayStr();
    const tomorrow = Store.tambahHari(today, 1);
    const initTgl = tanggalTarget || today;
    function surahLabel(n) { const s = getSurah(n); return s ? s.n + '. ' + s.latin : n; }
    const body = `
      ${UI.field('Santri', `<input class="clay-input" value="${UI.esc(s.nama)}" disabled>`)}
      ${UI.field('Tanggal Setoran', `
        <div class="row" style="gap:6px;margin-bottom:6px">
          <button type="button" class="clay-btn sm ${initTgl === today ? 'primary' : 'ghost'}" id="btn-tgl-today">Hari Ini</button>
          <button type="button" class="clay-btn sm ${initTgl === tomorrow ? 'primary' : 'ghost'}" id="btn-tgl-tomorrow">⏩ Besok (${UI.fmtDate(tomorrow)}) - Setoran Maju</button>
        </div>
        <input class="clay-input" id="f-tgl" type="date" value="${initTgl}">
        <div id="tgl-info" class="muted" style="font-size:12px;margin-top:4px"></div>
      `)}
      <div class="row">
        <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="m-sa" list="dl-surah" type="text" value="${surahLabel(2)}" autocomplete="off">`)}</div>
        <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="m-aa" type="number" min="1" max="286" value="1">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="m-sk" list="dl-surah" type="text" value="${surahLabel(2)}" autocomplete="off">`)}</div>
        <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="m-ak" type="number" min="1" max="286" value="5">`)}</div>
      </div>
      ${UI.field('Total Hafalan Mutqin (manual, halaman)', `<input class="clay-input" id="m-total" type="number" min="0" value="0">`)}
      ${UI.field('Nilai', `<input class="clay-input" id="f-nilai" type="number" min="0" max="100" value="80">${quickScoreButtons('f-nilai')}`)}
      ${UI.field('Catatan', `<textarea class="clay-textarea" id="f-cat"></textarea>`)}`;
    const modal = UI.openModal({
      title: 'Murajaah Mutqin', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, c) => {
          const db = Store.get();
          const sAInput = m.querySelector('#m-sa').value;
          const sKInput = m.querySelector('#m-sk').value;
          const sA = sAInput ? parseInt(sAInput) : 2;
          const sK = sKInput ? parseInt(sKInput) : 2;
          const sAyh = getSurah(sA); const sKyh = getSurah(sK);
          if (sAyh && +m.querySelector('#m-aa').value > sAyh.ayahs) { UI.toast('Awal ayat melebihi batas surat', 'error'); return; }
          if (sKyh && +m.querySelector('#m-ak').value > sKyh.ayahs) { UI.toast('Akhir ayat melebihi batas surat', 'error'); return; }
          const curTgl = m.querySelector('#f-tgl') ? m.querySelector('#f-tgl').value : today;
          const isMaju = curTgl > today;
          const aaVal = +m.querySelector('#m-aa').value;
          const akVal = +m.querySelector('#m-ak').value;
          const totalVal = +m.querySelector('#m-total').value;
          const nilaiVal = +m.querySelector('#f-nilai').value;
          const catVal = m.querySelector('#f-cat').value.trim();
          db.mutqin.push({
            id: Store.uid('m'), santriId, ustadzId: ustadzIdFor(santriId, 'Mutqin'),
            tanggal: curTgl, sAwal: sA, aAwal: aaVal, sAkhir: sK, aAkhir: akVal,
            nilai: nilaiVal, catatan: (catVal + (isMaju ? ' (Setoran Maju)' : '')).trim(),
            totalHafalan: totalVal, _created: Date.now()
          });
          const wUser = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
          if (wUser) Store.addNotif(wUser.id, 'wali', (isMaju ? 'Setoran Maju Murajaah Mutqin: ' : 'Murajaah Mutqin: ') + s.nama, false);
          const awalSurah = 'Surat ' + (getSurah(sA) ? getSurah(sA).latin : sA) + ' Ayat ' + aaVal;
          const hinggaSurah = 'Surat ' + (getSurah(sK) ? getSurah(sK).latin : sK) + ' Ayat ' + akVal;
          const msg = formatPesanSetoranWA({
            santri: s,
            awal: awalSurah,
            hingga: hinggaSurah,
            jumlah: totalVal + ' hlm',
            nilai: nilaiVal,
            keterangan: (catVal ? 'Murajaah Mutqin - ' + catVal : 'Murajaah Mutqin') + (isMaju ? ' (Setoran Maju / Bayar di Muka)' : ''),
            tanggal: curTgl
          });
          waReport(santriId, msg);
          if (!await Store.save()) return;
          Store.log('Input mutqin ' + s.nama + (isMaju ? ' (Setoran Maju)' : ''));
          c();
          UI.toast(isMaju ? 'Setoran Maju Mutqin tersimpan' : 'Tersimpan', 'success');
          renderMutqin();
        } }
      ]
    });
    setTimeout(() => { bindAyatMax('m-sa', 'm-aa'); bindAyatMax('m-sk', 'm-ak'); }, 50);
    const tglInput = modal.modal.querySelector('#f-tgl');
    const btnToday = modal.modal.querySelector('#btn-tgl-today');
    const btnTomorrow = modal.modal.querySelector('#btn-tgl-tomorrow');
    const tglInfo = modal.modal.querySelector('#tgl-info');
    function updateTglUI() {
      const val = tglInput.value;
      if (btnToday) btnToday.className = 'clay-btn sm ' + (val === today ? 'primary' : 'ghost');
      if (btnTomorrow) btnTomorrow.className = 'clay-btn sm ' + (val === tomorrow ? 'primary' : 'ghost');
      if (val > today) {
        tglInfo.innerHTML = `<span style="color:var(--primary);font-weight:600">⏩ Setoran Maju (Bayar di Muka untuk ${UI.fmtDate(val)})</span>`;
      } else if (val < today) {
        tglInfo.innerHTML = `<span style="color:var(--muted)">⏪ Pembayaran Setoran Tertinggal (${UI.fmtDate(val)})</span>`;
      } else {
        tglInfo.innerHTML = '';
      }
    }
    if (btnToday) btnToday.onclick = () => { tglInput.value = today; updateTglUI(); };
    if (btnTomorrow) btnTomorrow.onclick = () => { tglInput.value = tomorrow; updateTglUI(); };
    if (tglInput) tglInput.onchange = updateTglUI;
    updateTglUI();
  }

  /* ----- Murojaah -----
     Bebas untuk semua santri: tidak terikat program/urutan hafalan, boleh
     beberapa kali sehari, nilai opsional. Cara hitung halaman tetap sama dengan
     ziyadah (cakupan ayat penuh), tapi angkanya tidak masuk total hafalan. */
  function renderMurojaah() {
    const db = Store.get();
    const santri = mySantri();
    const t = Store.todayStr();
    const rows = santri.map(s => {
      const semua = (db.murojaah || []).filter(m => m.santriId === s.id);
      const rec = semua.slice().sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || ((b._created || 0) - (a._created || 0)))[0];
      const total = Store.totalMurojaahSantri(s.id);
      const hariIni = semua.filter(m => m.tanggal === t).length;
      return `<tr>
        <td><b>${UI.esc(s.nama)}</b><div class="muted" style="font-size:11px">${UI.esc(Store.programSummaryForSantri(s))}</div></td>
        <td>${rec ? UI.esc(formatSetoranLabel(rec)) : '<span class="muted">-</span>'}</td>
        <td>${total ? `<span class="badge purple">${total.pages} hlm penuh</span>` : '<span class="muted">-</span>'}</td>
        <td class="center">${hariIni ? `<span class="badge green">${hariIni}× hari ini</span>` : '-'}</td>
        <td><button class="clay-btn sm primary" data-murojaah="${s.id}">+ Murojaah</button></td>
      </tr>`;
    }).join('');
    document.getElementById('tab-content').innerHTML = `
      <div class="clay-card">
        <div class="section-title">Input Murojaah</div>
        <div class="muted" style="font-size:12px;margin-bottom:8px">Bebas untuk semua santri: pilih surat/ayat mana saja, boleh beberapa kali sehari, nilai boleh kosong. Satu halaman dihitung setelah seluruh ayatnya selesai dimurojaah (boleh terkumpul dari beberapa setoran).</div>
        <div class="table-wrap"><table class="clay-table">
          <thead><tr><th>Santri</th><th>Terakhir</th><th>Total Murojaah</th><th>Hari Ini</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5"><div class="empty">Tidak ada santri.</div></td></tr>'}</tbody>
        </table></div>
      </div>`;
    document.querySelectorAll('[data-murojaah]').forEach(b => b.onclick = () => murojaahForm(b.dataset.murojaah));
  }

  function murojaahForm(santriId) {
    const s = Store.findSantri(santriId);
    if (!s) return;
    const today = Store.todayStr();
    const parseSurah = value => {
      const str = String(value || '').trim();
      const m = str.match(/^\d+/);
      if (m) return parseInt(m[0], 10);
      const clean = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const target = clean(str);
      const found = (typeof SURAHS !== 'undefined' ? SURAHS : []).find(s => clean(s.latin) === target);
      return found ? found.n : 0;
    };
    function surahLabel(n) { const item = getSurah(n); return item ? item.n + '. ' + item.latin : n; }
    const body = `
      ${UI.field('Santri', `<input class="clay-input" value="${UI.esc(s.nama)}" disabled>`)}
      ${UI.field('Tanggal Murojaah', `<input class="clay-input" id="mr-tgl" type="date" value="${today}">`)}
      <div class="row">
        <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="mr-sa" list="dl-surah" type="text" value="${surahLabel(1)}" autocomplete="off">`)}</div>
        <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="mr-aa" type="number" min="1" max="286" value="1">`)}</div>
      </div>
      <div class="row">
        <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="mr-sk" list="dl-surah" type="text" value="${surahLabel(1)}" autocomplete="off">`)}</div>
        <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="mr-ak" type="number" min="1" max="286" value="7">`)}</div>
      </div>
      <button class="clay-btn ghost sm setoran-quran-btn" id="mr-open-quran" type="button" hidden>Buka Al-Qur’an</button>
      <div id="calc-preview" class="clay-card pad-sm mt" style="background:var(--bg);font-size:13px"></div>
      ${UI.field('Nilai (opsional)', `<input class="clay-input" id="f-nilai" type="number" min="0" max="100" placeholder="Kosongkan bila tidak dinilai">${quickScoreButtons('f-nilai')}`)}
      ${UI.field('Catatan', `<textarea class="clay-textarea" id="f-cat"></textarea>`)}`;
    const modal = UI.openModal({
      title: 'Input Murojaah', bodyHTML: body,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, c) => {
          const sA = parseSurah(m.querySelector('#mr-sa').value);
          const sK = parseSurah(m.querySelector('#mr-sk').value);
          const aA = +m.querySelector('#mr-aa').value;
          const aK = +m.querySelector('#mr-ak').value;
          const sAyh = getSurah(sA), sKyh = getSurah(sK);
          if (!sAyh || !sKyh) { UI.toast('Surat tidak valid', 'error'); return; }
          if (aA < 1 || aA > sAyh.ayahs || aK < 1 || aK > sKyh.ayahs) {
            UI.toast('Batas ayat tidak valid untuk surat yang dipilih', 'error'); return;
          }
          const h = computeHafalan(sA, aA, sK, aK);
          if (!h) { UI.toast('Range ayat tidak valid', 'error'); return; }
          const tglVal = m.querySelector('#mr-tgl').value || today;
          const nilaiRaw = m.querySelector('#f-nilai').value;
          const nilaiVal = nilaiRaw === '' ? null : +nilaiRaw;
          const catVal = m.querySelector('#f-cat').value.trim();
          const db = Store.get();
          db.murojaah = db.murojaah || [];
          db.murojaah.push({
            id: Store.uid('mr'), santriId, ustadzId: ustadzIdFor(santriId),
            tanggal: tglVal, sAwal: sA, aAwal: aA, sAkhir: sK, aAkhir: aK,
            nilai: nilaiVal, catatan: catVal, _created: Date.now()
          });
          const wUser = db.users.find(u => u.role === 'wali' && u.refId === s.waliId);
          if (wUser) Store.addNotif(wUser.id, 'wali', 'Murojaah: ' + s.nama, false);
          const jumlah = h.pages >= 1 ? h.pages + ' halaman penuh' : h.ayahs + ' ayat';
          waReport(santriId, formatPesanSetoranWA({
            santri: s,
            awal: 'Surat ' + (getSurah(sA) ? getSurah(sA).latin : sA) + ' Ayat ' + aA,
            hingga: 'Surat ' + (getSurah(sK) ? getSurah(sK).latin : sK) + ' Ayat ' + aK,
            jumlah,
            nilai: nilaiRaw,
            keterangan: catVal ? 'Murojaah - ' + catVal : 'Murojaah',
            tanggal: tglVal
          }));
          if (!await Store.save()) return;
          Store.log('Input murojaah ' + s.nama);
          c();
          UI.toast('Murojaah tersimpan', 'success');
          renderMurojaah();
        } }
      ]
    });
    const modalEl = modal.modal;
    setTimeout(() => {
      bindAyatMax('mr-sa', 'mr-aa');
      bindAyatMax('mr-sk', 'mr-ak');
      bindSetoranPreview(modalEl, 'mr');
    }, 50);
    const calc = () => {
      const sA = parseSurah(modalEl.querySelector('#mr-sa').value);
      const sK = parseSurah(modalEl.querySelector('#mr-sk').value);
      const h = computeHafalan(sA,
        +modalEl.querySelector('#mr-aa').value,
        sK,
        +modalEl.querySelector('#mr-ak').value);
      const box = modalEl.querySelector('#calc-preview');
      if (box) box.innerHTML = h
        ? `<b> Auto Hitung:</b> ${h.ayahs} ayat · ${h.pages >= 1 ? '✓ ' + h.pages + ' halaman penuh' : 'baru sebagian halaman'} · Juz ${h.juzStart}${h.juzRange > 1 ? '-' + h.juzEnd : ''}`
        : '<span class="muted">Range belum valid.</span>';
    };
    modalEl.querySelectorAll('#mr-sa,#mr-aa,#mr-sk,#mr-ak').forEach(el => el.addEventListener('input', calc));
    calc();
  }

  /* ---------------- Riwayat ---------------- */
  function riwayat() {
    const c = ctx(); _scope = c.scope;
    Shared.shell(c.role, nav('ustadz_riwayat'), '');
    Shared.setHeader('Riwayat Santri', 'Histori per santri');
    
    const santriList = mySantri();
    
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card">
        <label class="field-label">Cari Santri</label>
        <input class="clay-input" id="riwayat-search" type="search" placeholder="Ketik nama atau NIS santri..." autocomplete="off" />
        <div id="riwayat-santri-list" class="mt" style="max-height:200px;overflow-y:auto"></div>
        <label class="field-label mt">Riwayat</label>
        <div id="riwayat-content"></div>
      </div>`;
    
    const searchInput = document.getElementById('riwayat-search');
    const santriListEl = document.getElementById('riwayat-santri-list');
    
    let selectedSantriId = santriList[0] && santriList[0].id;
    let searchTimer = null;
    
    function updateSantriList() {
      const term = searchInput.value.trim().toLowerCase();
      const filtered = santriList.filter(s => {
        const nameMatch = s.nama.toLowerCase().includes(term);
        const nisMatch = s.nis && s.nis.toString().includes(term);
        return nameMatch || nisMatch;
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
      
      let lastSelected = selectedSantriId;
      santriListEl.querySelectorAll('.search-item').forEach(el => {
        el.onclick = () => {
          santriListEl.querySelectorAll('.search-item').forEach(x => x.classList.remove('active'));
          el.classList.add('active');
          selectedSantriId = el.dataset.sid;
          document.getElementById('riwayat-content').innerHTML = Shared.renderRiwayat(selectedSantriId);
          bindActions();
        };
      });
      
      if (!selectedSantriId || !filtered.some(s => s.id === selectedSantriId)) {
        selectedSantriId = filtered[0].id;
      }
      if (selectedSantriId !== lastSelected) {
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

  function renderUstadzPeriodView(viewKey, title, sub, bodyId, onApply) {
    const c = ctx(); _scope = c.scope;
    Shared.shell(c.role, nav(viewKey), '');
    Shared.setHeader(title, sub);
    const range = Shared.rekapSetoranRange();
    document.getElementById('view-content').innerHTML = `
      <div class="clay-card mb">
        <div class="row">
          <div style="flex:1">${UI.field('Dari Tanggal', `<input type="date" class="clay-input" id="f-dari" value="${range.dari}">`)}</div>
          <div style="flex:1">${UI.field('Sampai Tanggal', `<input type="date" class="clay-input" id="f-sampai" value="${range.sampai}">`)}</div>
        </div>
        <div class="row mt">
          <button class="clay-btn ghost" data-ul-preset="week">7 Hari</button>
          <button class="clay-btn ghost" data-ul-preset="thisweek">Minggu Ini</button>
          <button class="clay-btn ghost" data-ul-preset="month">Bulan Ini</button>
          <button class="clay-btn ghost" data-ul-preset="lastmonth">Bulan Lalu</button>
        </div>
      </div>
      <div id="${bodyId}"></div>`;
    const apply = () => {
      const dari = document.getElementById('f-dari').value;
      const sampai = document.getElementById('f-sampai').value;
      Shared.setRekapSetoranRange(dari, sampai);
      const ownHalaqah = myHalaqah();
      const targetEl = document.getElementById(bodyId);
      if (!ownHalaqah && _scope !== 'all') {
        targetEl.innerHTML = '<div class="empty">Anda belum ditugaskan ke halaqah. Hubungi admin untuk pengaturan halaqah.</div>';
        return;
      }
      onApply({ targetEl, ownHalaqah, dari, sampai, apply });
    };
    document.querySelectorAll('[data-ul-preset]').forEach(button => button.onclick = () => {
      const today = Store.todayStr();
      const preset = button.dataset.ulPreset;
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
    ['f-dari', 'f-sampai'].forEach(id => document.getElementById(id).onchange = apply);
    apply();
  }

  /* ---------------- Rekap Setoran ---------------- */
  function rekapSetoran() {
    renderUstadzPeriodView('ustadz_rekap_setoran', 'Rekap Setoran', 'Rekap mingguan & bayar setoran halaqah yang Anda ampu', 'rekap-setoran', ({ targetEl, ownHalaqah, dari, sampai, apply }) => {
      targetEl.innerHTML = Shared.renderRekapSetoranMingguan({
        halaqah: ownHalaqah,
        dari,
        sampai,
        allowMakeup: true
      });
      Shared.bindRekapSetoranBayar(({ santriId, tanggal, programs }) => bayarSetoran(santriId, tanggal, programs, () => apply()));
    });
  }

  /* ---------------- Laporan ---------------- */
  function laporan() {
    renderUstadzPeriodView('ustadz_laporan', 'Laporan Capaian', 'Laporan capaian santri yang Anda ampu', 'lap', ({ targetEl, ownHalaqah, dari, sampai }) => {
      Shared.loadLaporan(targetEl, { halaqah: ownHalaqah, dari, sampai, bulan: (dari || '').slice(0, 7) });
    });
  }

  /* ---------------- Laporan Murojaah (terpisah dari setoran) ---------------- */
  function laporanMurojaah() {
    const c = ctx(); _scope = c.scope;
    Shared.shell(c.role, nav('ustadz_laporan_murojaah'), '');
    Shared.setHeader('Laporan Murojaah', 'Rekap murojaah seluruh santri yang Anda ampu');
    Shared.renderLaporanMurojaah(document.getElementById('view-content'), { santriList: mySantri() });
  }

  /* ---------------- Umum (Semua kelas) ---------------- */
  function renderUmum() {
    const db = Store.get();
    const allSantri = db.santri.filter(s => s.status === 'Aktif');
    document.getElementById('tab-content').innerHTML = `
      <div class="clay-card">
        <div class="row" style="justify-content:space-between">
          <div class="section-title" id="setoran-umum-title" style="margin:0">Setoran Umum (${allSantri.length} santri)</div>
          <input class="clay-input" id="cari-santri" type="search" placeholder="Cari nama santri..." style="max-width:260px" autocomplete="off" />
        </div>
        <div class="table-wrap mt"><table class="clay-table">
          <thead><tr><th>Santri</th><th>Tingkat & Kelas</th><th>Level</th><th>Total Hafalan</th><th>Nilai</th><th>Aksi</th></tr></thead>
          <tbody id="setoran-umum-body"></tbody>
        </table></div>
      </div>`;

    function renderRows(santri) {
      const body = document.getElementById('setoran-umum-body');
      const title = document.getElementById('setoran-umum-title');
      title.textContent = 'Setoran Umum (' + santri.length + ' santri)';
      if (!santri.length) {
        body.innerHTML = '<tr><td colspan="6"><div class="empty">Tidak ada santri.</div></td></tr>';
        return;
      }
      const enabledSet = new Set(Store.enabledPrograms());
      body.innerHTML = santri.map(s => {
        const totalH = Store.totalHafalanSantri(s.id);
        const avg = Store.avgNilai(s.id);
        const programs = Store.activeProgramsForSantri(s).filter(p => enabledSet.has(p));
        const badges = programs.map(program => {
          const cls = program === 'Tahsin' ? 'blue' : program === 'Ziyadah' ? 'green' : 'warn';
          return `<span class="badge ${cls}" style="margin:0 3px 3px 0">${UI.esc(program)}</span>`;
        }).join('');
        const actions = programs.map(program => {
          const label = program === 'Ziyadah' ? '+ Setoran' : program === 'Mutqin' ? '+ Mutqin' : '+ Tahsin';
          const cls = program === 'Ziyadah' ? 'secondary' : program === 'Mutqin' ? 'success' : 'primary';
          return `<button class="clay-btn sm ${cls}" data-input="${s.id}" data-program="${UI.esc(program)}">${label}</button>`;
        }).join(' ');
        // Murojaah tersedia untuk semua santri, irrespective of program.
        const murojaahAction = `<button class="clay-btn sm ghost" data-murojaah="${s.id}" style="color:#7e22ce;border-color:#d8b4fe">+ Murojaah</button>`;
        return `<tr>
          <td><b>${UI.esc(s.nama)}</b><div class="muted" style="font-size:12px">${UI.esc(s.nis)}</div></td>
          <td>${UI.esc(Store.educationLabel(s))}</td>
          <td>${badges || '<span class="muted">-</span>'}</td>
          <td>${totalH ? formatHafalan(totalH) : '<span class="muted">-</span>'}</td>
          <td>${avg ? '<b>' + avg + '</b>' : '<span class="muted">-</span>'}</td>
          <td>${actions} ${murojaahAction}</td>
        </tr>`;
      }).join('');
      body.querySelectorAll('[data-input]').forEach(b => b.onclick = () => umumInput(b.dataset.input, b.dataset.program));
      body.querySelectorAll('[data-murojaah]').forEach(b => b.onclick = () => murojaahForm(b.dataset.murojaah));
    }

    const input = document.getElementById('cari-santri');
    Shared.bindSearchInput(input, () => {
      const term = input.value.trim().toLowerCase();
      renderRows(allSantri.filter(s =>
        s.nama.toLowerCase().includes(term) ||
        (s.nis && s.nis.toString().toLowerCase().includes(term))
      ));
    });
    renderRows(allSantri);
  }

  function formatHafalan(h) {
    if (!h) return '-';
    // Sama seperti format global: halaman hanya ditampilkan kalau sudah penuh.
    const parts = [h.pages >= 1 ? h.pages + ' halaman' : h.ayahs + ' ayat'];
    if (h.juzRange >= 1) parts.push(h.juzRange === 1 ? 'Juz ' + h.juzStart : h.juzRange + ' juz');
    return parts.join(' • ');
  }

  function bayarSetoran(santriId, tanggal, programs, onSaved) {
    const santri = Store.findSantri(santriId);
    const enabledSet = new Set(Store.enabledPrograms());
    const activePrograms = [...new Set(programs || [])].filter(program => enabledSet.has(program) && santri && Store.santriHasProgram(santri, program));
    if (!santri || !activePrograms.length) { UI.toast('Jenis setoran santri tidak ditemukan', 'error'); return; }
    const isMaju = tanggal > Store.todayStr();
    const openInput = program => umumInput(santriId, program, tanggal, () => {
      if (typeof onSaved === 'function') onSaved();
      else laporan();
    });
    if (activePrograms.length === 1) { openInput(activePrograms[0]); return; }
    UI.openModal({
      title: isMaju ? 'Setoran Maju (Bayar di Muka)' : 'Bayar Setoran Tertinggal',
      sub: santri.nama + ' · ' + UI.fmtDate(tanggal) + (isMaju ? ' (Besok/Maju)' : ''),
      bodyHTML: `<div class="muted">Pilih jenis setoran yang akan dicatat untuk tanggal <b>${UI.esc(UI.fmtDate(tanggal))}</b>.</div>`,
      actions: [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        ...activePrograms.map(program => ({
          label: program,
          cls: program === 'Ziyadah' ? 'secondary' : program === 'Mutqin' ? 'success' : 'primary',
          onClick: (m, c) => { c(); openInput(program); }
        }))
      ]
    });
  }

  function umumInput(santriId, selectedProgram, tanggalTarget, onSaved) {
    const s = Store.findSantri(santriId);
    if (!s) return;
    const level = selectedProgram || s.level;
    if (!Store.santriHasProgram(s, level)) { UI.toast('Program santri tidak aktif', 'error'); return; }
    const programHalaqah = Store.halaqahForSantriProgram(s, level);
    const today = Store.todayStr();
    const tomorrow = Store.tambahHari(today, 1);
    const tanggalSetoran = /^\d{4}-\d{2}-\d{2}$/.test(tanggalTarget || '') ? tanggalTarget : today;
    const isTargetSpecific = !!tanggalTarget;
    const isMaju = tanggalSetoran > today;
    const isSusulan = tanggalSetoran < today;
    const refreshSetoranView = () => typeof onSaved === 'function' ? onSaved() : renderUmum();
    let bacaanRequired = false;
    let skipBacaan = false;
    let hafalanReady = false;
    let defSA = 2, defAA = 1, defSK = 2, defAK = 5;
    let surahLabel = n => String(n);
    let lanjutanLabel = '';
    
    let tglField = '';
    if (isTargetSpecific) {
      const lockNote = isMaju
        ? `<div class="muted" style="font-size:12px;margin-top:4px;color:var(--primary)">⏩ Tanggal diset untuk <b>Setoran Maju (Bayar di Muka)</b>.</div>`
        : (isSusulan ? `<div class="muted" style="font-size:12px;margin-top:4px">Tanggal dikunci karena ini pembayaran setoran tertinggal (susulan).</div>` : '');
      tglField = `${UI.field('Tanggal', `<input class="clay-input" id="f-tgl" type="date" value="${tanggalSetoran}" disabled>${lockNote}`)}`;
    } else {
      tglField = `${UI.field('Tanggal Setoran', `
        <div class="row" style="gap:6px;margin-bottom:6px">
          <button type="button" class="clay-btn sm primary" id="btn-tgl-today">Hari Ini</button>
          <button type="button" class="clay-btn sm ghost" id="btn-tgl-tomorrow">⏩ Besok (${UI.fmtDate(tomorrow)}) - Setoran Maju</button>
        </div>
        <input class="clay-input" id="f-tgl" type="date" value="${today}">
        <div id="tgl-info" class="muted" style="font-size:12px;margin-top:4px"></div>
      `)}`;
    }

    let body = `
      ${UI.field('Santri', `<input class="clay-input" value="${UI.esc(s.nama)}" disabled>`)}
      ${UI.field('Kelas', `<input class="clay-input" value="${UI.esc(Store.educationLabel(s))}" disabled>`)}
      ${UI.field('Halaqah', `<input class="clay-input" value="${UI.esc(programHalaqah ? programHalaqah.nama : '-') }" disabled>`)}
      ${tglField}`;
    
    if (level === 'Tahsin') {
      body += `
        <div class="row">
          <div style="flex:1">${UI.field('Halaman Awal', `<input class="clay-input" id="f-ha" type="number" step="any" min="0.5" value="1">`)}</div>
          <div style="flex:1">${UI.field('Halaman Akhir', `<input class="clay-input" id="f-hk" type="number" step="any" min="0.5" value="2">`)}</div>
        </div>
        <div class="row">
          <div style="flex:1">${UI.field('Total Halaman', `<input class="clay-input" id="f-total-hlm" type="number" step="0.5" min="0.5" value="2">`)}</div>
        </div>`;
    } else if (level === 'Ziyadah') {
      const t = tanggalSetoran;
      const db = Store.get();
      const halaqah = programHalaqah;
      bacaanRequired = !!(halaqah && halaqah.setoranBacaan);
      const bacaanToday = db.ziyadahBacaan.filter(z => z.santriId === santriId && z.tanggal === t).sort((a, b) => (b._created||0)-(a._created||0))[0];
      const hafalanToday = db.ziyadahHafalan.some(z => z.santriId === santriId && z.tanggal === t);
      skipBacaan = bacaanRequired && !!bacaanToday && !hafalanToday;
      hafalanReady = !bacaanRequired || skipBacaan;

      // Ayat terakhir yang disetorkan menjadi patokan, bukan catatan dengan
      // tanggal terbesar: setoran tertinggal bisa diinput belakangan dengan
      // tanggal lama, jadi ayat yang sudah lewat tidak boleh diulang.
      const last = Store.lastZiyadah(santriId);
      if (bacaanToday) {
        defSA = bacaanToday.sAwal; defAA = bacaanToday.aAwal;
        defSK = bacaanToday.sAkhir; defAK = bacaanToday.aAkhir;
      } else if (last) {
        const n = nextHafalanPosition(last.sAkhir, last.aAkhir, db.settings.juzOrder);
        if (n) { defSA = n.surah; defAA = n.ayah; defSK = n.surah; defAK = n.ayah + 4; }
      }
      const patokan = bacaanToday || last;
      lanjutanLabel = patokan
        ? getSurah(patokan.sAkhir).latin + ':' + patokan.aAkhir + ' - ' + UI.fmtDate(patokan.tanggal)
        : '';

      surahLabel = n => { const surah = getSurah(n); return surah ? surah.n + '. ' + surah.latin : n; };

      const bacaanLocked = skipBacaan ? 'opacity:0.5;border-left:3px solid var(--muted)' : 'border-left:3px solid var(--primary)';
      const bacaanDisabled = skipBacaan ? 'disabled' : '';
      const btnBacaanHide = skipBacaan ? 'style="display:none"' : '';
      const bacaanOkShow = skipBacaan ? 'style="display:inline"' : 'style="display:none"';
      const hafalanActive = hafalanReady ? 'opacity:1;border-left:3px solid var(--primary)' : 'opacity:0.5;border-left:3px solid var(--muted)';
      const hafalanDisabled = hafalanReady ? '' : 'disabled';
      const btnHafalanDisabled = hafalanReady ? '' : 'disabled';

      const bacaanSection = `
        <hr style="border:none;border-top:1px solid var(--border,#ddd);margin:12px 0">
        <div id="sec-bacaan" class="clay-card pad-sm mb" style="display:${bacaanRequired ? 'block' : 'none'};background:var(--bg);${bacaanLocked}">
          <div class="section-title" style="font-size:14px;margin:0 0 8px 0">Setoran Bacaan</div>
          <div class="row">
            <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="b-sa" list="dl-surah" type="text" value="${surahLabel(defSA)}" autocomplete="off" ${bacaanDisabled}>`)}</div>
            <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="b-aa" type="number" min="1" max="${getSurah(defSA) ? getSurah(defSA).ayahs : 286}" value="${Math.min(defAA, getSurah(defSA) ? getSurah(defSA).ayahs : 286)}" ${bacaanDisabled}>`)}</div>
          </div>
          <div class="row">
            <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="b-sk" list="dl-surah" type="text" value="${surahLabel(defSK)}" autocomplete="off" ${bacaanDisabled}>`)}</div>
            <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="b-ak" type="number" min="1" max="${getSurah(defSK) ? getSurah(defSK).ayahs : 286}" value="${Math.min(defAK, getSurah(defSK) ? getSurah(defSK).ayahs : 286)}" ${bacaanDisabled}>`)}</div>
          </div>
          <button class="clay-btn ghost sm setoran-quran-btn" id="b-open-quran" type="button" hidden>Buka Al-Qur’an</button>
          <button class="clay-btn primary" id="btn-simpan-bacaan" style="margin-top:8px" ${btnBacaanHide}>Simpan Bacaan</button>
          <span id="bacaan-ok" ${bacaanOkShow} style="margin-top:8px;color:var(--green)">✓ Bacaan tersimpan</span>
        </div>`;

      const hafalanSection = `
        <div id="sec-hafalan" class="clay-card pad-sm mb" style="background:var(--bg);${hafalanActive}">
          <div class="section-title" style="font-size:14px;margin:0 0 8px 0">Setoran Hafalan</div>
          <div class="muted" style="font-size:12px;margin-bottom:8px">${lanjutanLabel ? 'Dilanjutkan dari ' + UI.esc(lanjutanLabel) : 'Belum ada riwayat setoran'}</div>
          <div class="row">
            <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="h-sa" list="dl-surah" type="text" value="${surahLabel(defSA)}" autocomplete="off" ${hafalanDisabled}>`)}</div>
            <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="h-aa" type="number" min="1" max="${getSurah(defSA) ? getSurah(defSA).ayahs : 286}" value="${Math.min(defAA, getSurah(defSA) ? getSurah(defSA).ayahs : 286)}" ${hafalanDisabled}>`)}</div>
          </div>
          <div class="row">
            <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="h-sk" list="dl-surah" type="text" value="${surahLabel(defSK)}" autocomplete="off" ${hafalanDisabled}>`)}</div>
            <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="h-ak" type="number" min="1" max="${getSurah(defSK) ? getSurah(defSK).ayahs : 286}" value="${Math.min(defAK, getSurah(defSK) ? getSurah(defSK).ayahs : 286)}" ${hafalanDisabled}>`)}</div>
          </div>
          <button class="clay-btn ghost sm setoran-quran-btn" id="h-open-quran" type="button" hidden>Buka Al-Qur’an</button>
          <div id="calc-preview" class="clay-card pad-sm mt" style="background:var(--bg);font-size:13px"></div>
          ${UI.field('Nilai', `<input class="clay-input" id="f-nilai" type="number" min="0" max="100" value="80" ${hafalanDisabled}>`)}
          ${UI.field('Catatan', `<textarea class="clay-textarea" id="f-cat" ${hafalanDisabled}></textarea>`)}
          <button class="clay-btn primary" id="btn-simpan-hafalan" style="margin-top:8px" ${btnHafalanDisabled}>Simpan Hafalan</button>
        </div>`;

      body += bacaanSection + hafalanSection;
    } else if (level === 'Mutqin') {
      body += `
        <div class="row">
          <div style="flex:1">${UI.field('Awal Surat', `<input class="clay-input" id="f-sa" list="dl-surah" type="text" placeholder="1. Al-Fatihah" autocomplete="off">`)}</div>
          <div style="flex:1">${UI.field('Awal Ayat', `<input class="clay-input" id="f-aa" type="number" min="1" max="286" value="1">`)}</div>
        </div>
        <div class="row">
          <div style="flex:1">${UI.field('Akhir Surat', `<input class="clay-input" id="f-sk" list="dl-surah" type="text" placeholder="2. Al-Baqarah" autocomplete="off">`)}</div>
          <div style="flex:1">${UI.field('Akhir Ayat', `<input class="clay-input" id="f-ak" type="number" min="1" max="286" value="5">`)}</div>
        </div>
        ${UI.field('Total Hafalan Mutqin (hlm)', `<input class="clay-input" id="f-total" type="number" min="0" value="0">`)}`;
    }
    
    if (level !== 'Ziyadah') {
      body += `
        ${UI.field('Nilai', `<input class="clay-input" id="f-nilai" type="number" min="0" max="100" value="80">`)}
        ${UI.field('Catatan', `<textarea class="clay-textarea" id="f-cat"></textarea>`)}`;
    }

    const modal = UI.openModal({
      title: (isMaju ? 'Setoran Maju (Bayar di Muka) ' : (isSusulan ? 'Bayar Setoran ' : 'Input ')) + level + ' - ' + s.nama,
      sub: Store.educationLabel(s) + ' · ' + (programHalaqah ? programHalaqah.nama : '-') + (isTargetSpecific ? ' · ' + UI.fmtDate(tanggalSetoran) + (isMaju ? ' (Besok/Maju)' : '') : ''),
      bodyHTML: body,
      actions: level === 'Ziyadah'
        ? [{ label: 'Tutup', cls: 'ghost', onClick: (m, c) => c() }]
        : [
        { label: 'Batal', cls: 'ghost', onClick: (m, c) => c() },
        { label: 'Simpan', cls: 'primary', onClick: async (m, c) => {
          const d = Store.get();
          const curTgl = m.querySelector('#f-tgl').value;
          const isMajuRec = curTgl > today;

          if (level === 'Tahsin') {
            const haVal = +m.querySelector('#f-ha').value;
            const hkVal = +m.querySelector('#f-hk').value;
            const totalHlmVal = (+m.querySelector('#f-total-hlm')?.value) || ((hkVal >= haVal) ? (hkVal - haVal + 1) : 0.5);
            const record = {
              id: Store.uid('ts'), santriId, ustadzId: ustadzIdFor(santriId, 'Tahsin'),
              tanggal: curTgl,
              halAwal: haVal, halAkhir: hkVal,
              pages: totalHlmVal, totalHafalan: totalHlmVal,
              nilai: +m.querySelector('#f-nilai').value,
              catatan: (m.querySelector('#f-cat').value.trim() + (isMajuRec ? ' (Setoran Maju)' : '')).trim(),
              _created: Date.now()
            };
            d.tahsin.push(record);
          } else if (level === 'Mutqin') {
            const sA = parseInt(m.querySelector('#f-sa').value) || 2;
            const sK = parseInt(m.querySelector('#f-sk').value) || 2;
            const record = {
              id: Store.uid('m'), santriId, ustadzId: ustadzIdFor(santriId, 'Mutqin'),
              tanggal: curTgl,
              sAwal: sA, aAwal: +m.querySelector('#f-aa').value,
              sAkhir: sK, aAkhir: +m.querySelector('#f-ak').value,
              nilai: +m.querySelector('#f-nilai').value,
              catatan: (m.querySelector('#f-cat').value.trim() + (isMajuRec ? ' (Setoran Maju)' : '')).trim(),
              totalHafalan: +m.querySelector('#f-total').value, _created: Date.now()
            };
            d.mutqin.push(record);
          } else {
            return;
          }

          const w = d.users.find(u => u.role === 'wali' && u.refId === s.waliId);
          if (w) Store.addNotif(w.id, 'wali', (isMajuRec ? 'Setoran Maju: ' : 'Setoran baru: ') + s.nama + ' (' + level + ')');
          let awalText = '-', hinggaText = '-', jmlText = '-', nilaiVal = 0, ketText = '-';
          if (level === 'Tahsin') {
            const ha = +m.querySelector('#f-ha').value;
            const hk = +m.querySelector('#f-hk').value;
            nilaiVal = +m.querySelector('#f-nilai').value;
            const cat = m.querySelector('#f-cat').value.trim();
            awalText = 'Halaman ' + ha;
            hinggaText = 'Halaman ' + hk;
            jmlText = ((hk >= ha) ? (hk - ha + 1) : 1) + ' hlm';
            ketText = (cat || 'Tahsin') + (isMajuRec ? ' (Setoran Maju / Bayar di Muka)' : '');
          } else if (level === 'Mutqin') {
            const sA = parseInt(m.querySelector('#f-sa').value) || 2;
            const sK = parseInt(m.querySelector('#f-sk').value) || 2;
            const aA = +m.querySelector('#f-aa').value;
            const aK = +m.querySelector('#f-ak').value;
            const totalHlm = +m.querySelector('#f-total').value;
            nilaiVal = +m.querySelector('#f-nilai').value;
            const cat = m.querySelector('#f-cat').value.trim();
            awalText = 'Surat ' + (getSurah(sA) ? getSurah(sA).latin : sA) + ' Ayat ' + aA;
            hinggaText = 'Surat ' + (getSurah(sK) ? getSurah(sK).latin : sK) + ' Ayat ' + aK;
            jmlText = totalHlm + ' hlm';
            ketText = (cat ? ('Murajaah Mutqin - ' + cat) : 'Murajaah Mutqin') + (isMajuRec ? ' (Setoran Maju / Bayar di Muka)' : '');
          }
          const msg = formatPesanSetoranWA({
            santri: s,
            awal: awalText,
            hingga: hinggaText,
            jumlah: jmlText,
            nilai: nilaiVal,
            keterangan: ketText,
            tanggal: curTgl
          });
          waReport(santriId, msg);
          if (!await Store.save()) return;
          Store.log('Input umum: ' + s.nama + ' (' + level + ')' + (isMajuRec ? ' (Setoran Maju)' : ''));
          c();
          UI.toast((isMajuRec ? 'Setoran Maju ' : 'Setoran ') + level + ' tersimpan', 'success');
          refreshSetoranView();
        } }
      ]
    });

    if (!isTargetSpecific) {
      const tglInput = modal.modal.querySelector('#f-tgl');
      const btnToday = modal.modal.querySelector('#btn-tgl-today');
      const btnTomorrow = modal.modal.querySelector('#btn-tgl-tomorrow');
      const tglInfo = modal.modal.querySelector('#tgl-info');
      function updateTglUI() {
        const val = tglInput.value;
        if (btnToday) btnToday.className = 'clay-btn sm ' + (val === today ? 'primary' : 'ghost');
        if (btnTomorrow) btnTomorrow.className = 'clay-btn sm ' + (val === tomorrow ? 'primary' : 'ghost');
        if (val > today) {
          tglInfo.innerHTML = `<span style="color:var(--primary);font-weight:600">⏩ Setoran Maju (Bayar di Muka untuk ${UI.fmtDate(val)})</span>`;
        } else if (val < today) {
          tglInfo.innerHTML = `<span style="color:var(--muted)">⏪ Pembayaran Setoran Tertinggal (${UI.fmtDate(val)})</span>`;
        } else {
          tglInfo.innerHTML = '';
        }
      }
      if (btnToday) btnToday.onclick = () => { tglInput.value = today; updateTglUI(); };
      if (btnTomorrow) btnTomorrow.onclick = () => { tglInput.value = tomorrow; updateTglUI(); };
      if (tglInput) tglInput.onchange = updateTglUI;
      updateTglUI();
    }

    if (level === 'Ziyadah') {
      const modalContent = modal.modal;
      const refreshBacaanPreview = bacaanRequired ? bindSetoranPreview(modalContent, 'b') : () => {};
      const refreshHafalanPreview = bindSetoranPreview(modalContent, 'h');
      const t = tanggalSetoran;
      const db = Store.get();
      let hSlide = null;

      setTimeout(() => {
        bindAyatMax('b-sa', 'b-aa,b-ak');
        bindAyatMax('b-sk', 'b-aa,b-ak');
      }, 50);

      if (hafalanReady) {
        modalContent.querySelector('#sec-hafalan').style.opacity = '1';
        modalContent.querySelector('#sec-hafalan').style.borderLeftColor = 'var(--primary)';
        setTimeout(() => {
          bindAyatMax('h-sa', 'h-aa');
          bindAyatMax('h-sk', 'h-ak');
          const calc = () => {
            const hsa = parseInt(document.getElementById('h-sa').value) || 0;
            const hsk = parseInt(document.getElementById('h-sk').value) || 0;
            const haa = +document.getElementById('h-aa').value;
            const hak = +document.getElementById('h-ak').value;
            const hh = computeHafalan(hsa, haa, hsk, hak);
            document.getElementById('calc-preview').innerHTML = hh
              ? `<b> Auto Hitung:</b> ${hh.ayahs} ayat · Juz ${hh.juzStart}${hh.juzRange > 1 ? '-' + hh.juzEnd : ''}${hh.pages ? ' · ✓ ' + hh.pages + ' halaman penuh' : ' · baru sebagian halaman'}`
              : '<span class="muted">Range belum valid.</span>';
          };
          document.querySelectorAll('#h-sa,#h-aa,#h-sk,#h-ak').forEach(el => el.oninput = calc);
          calc();
          hSlide = setInterval(calc, 300);
        }, 50);
      }

      if (bacaanRequired) modalContent.querySelector('#btn-simpan-bacaan').onclick = async () => {
        const sa = modalContent.querySelector('#b-sa').value;
        const sk = modalContent.querySelector('#b-sk').value;
        const sA = sa ? parseInt(sa) : defSA;
        const sK = sk ? parseInt(sk) : defSK;
        if (!sA || !sK) { UI.toast('Pilih surat yang valid', 'error'); return; }
        const sAyah = getSurah(sA); const sKyah = getSurah(sK);
        const aaEl = modalContent.querySelector('#b-aa');
        const akEl = modalContent.querySelector('#b-ak');
        if (sAyah && +aaEl.value > sAyah.ayahs) { UI.toast('Awal ayat melebihi batas surat', 'error'); return; }
        if (sKyah && +akEl.value > sKyah.ayahs) { UI.toast('Akhir ayat melebihi batas surat', 'error'); return; }

        const curTgl = modalContent.querySelector('#f-tgl') ? modalContent.querySelector('#f-tgl').value : tanggalSetoran;
        const isMajuRec = curTgl > today;
        const d = Store.get();
        d.ziyadahBacaan.push({
          id: Store.uid('zb'), santriId, ustadzId: ustadzIdFor(santriId, 'Ziyadah'),
          tanggal: curTgl, sAwal: sA, aAwal: +aaEl.value,
          sAkhir: sK, aAkhir: +akEl.value, _created: Date.now()
        });
        if (!await Store.save()) return;
        Store.log('Setor ziyadah bacaan ' + s.nama + (isMajuRec ? ' (Setoran Maju)' : ''));
        UI.toast(isMajuRec ? 'Setoran Maju bacaan tersimpan' : 'Setoran bacaan tersimpan', 'success');

        modalContent.querySelector('#sec-bacaan').style.opacity = '0.5';
        modalContent.querySelector('#sec-bacaan').style.borderLeftColor = 'var(--muted)';
        modalContent.querySelectorAll('#sec-bacaan input').forEach(el => el.disabled = true);
        modalContent.querySelector('#btn-simpan-bacaan').style.display = 'none';
        modalContent.querySelector('#bacaan-ok').style.display = 'inline';

        modalContent.querySelector('#h-sa').value = surahLabel(sA);
        modalContent.querySelector('#h-sk').value = surahLabel(sK);
        modalContent.querySelector('#h-aa').value = aaEl.value;
        modalContent.querySelector('#h-ak').value = akEl.value;
        refreshHafalanPreview();

        modalContent.querySelector('#sec-hafalan').style.opacity = '1';
        modalContent.querySelector('#sec-hafalan').style.borderLeftColor = 'var(--primary)';
        modalContent.querySelectorAll('#h-sa,#h-aa,#h-sk,#h-ak,#f-nilai,#f-cat').forEach(el => el.disabled = false);
        modalContent.querySelector('#btn-simpan-hafalan').disabled = false;

        bindAyatMax('h-sa', 'h-aa');
        bindAyatMax('h-sk', 'h-ak');

        const calc = () => {
          const hsa = parseInt(document.getElementById('h-sa').value) || 0;
          const hsk = parseInt(document.getElementById('h-sk').value) || 0;
          const haa = +document.getElementById('h-aa').value;
          const hak = +document.getElementById('h-ak').value;
          const hh = computeHafalan(hsa, haa, hsk, hak);
          document.getElementById('calc-preview').innerHTML = hh
            ? `<b> Auto Hitung:</b> ${hh.ayahs} ayat · Juz ${hh.juzStart}${hh.juzRange > 1 ? '-' + hh.juzEnd : ''}${hh.pages ? ' · ✓ ' + hh.pages + ' halaman penuh' : ' · baru sebagian halaman'}`
            : '<span class="muted">Range belum valid.</span>';
        };
        document.querySelectorAll('#h-sa,#h-aa,#h-sk,#h-ak').forEach(el => el.oninput = calc);
        calc();
        hSlide = setInterval(calc, 300);
      };

      modalContent.querySelector('#btn-simpan-hafalan').onclick = async () => {
        const sa = modalContent.querySelector('#h-sa').value;
        const sk = modalContent.querySelector('#h-sk').value;
        const sA = sa ? parseInt(sa) : defSA;
        const sK = sk ? parseInt(sk) : defSK;
        const aA = +modalContent.querySelector('#h-aa').value;
        const aK = +modalContent.querySelector('#h-ak').value;
        const sAyh = getSurah(sA); const sKyh = getSurah(sK);
        if (sAyh && aA > sAyh.ayahs) { UI.toast('Awal ayat melebihi batas surat', 'error'); return; }
        if (sKyh && aK > sKyh.ayahs) { UI.toast('Akhir ayat melebihi batas surat', 'error'); return; }
        const h = computeHafalan(sA, aA, sK, aK);
        if (!h) { UI.toast('Range ayat tidak valid', 'error'); return; }

        const curTgl = modalContent.querySelector('#f-tgl') ? modalContent.querySelector('#f-tgl').value : tanggalSetoran;
        const isMajuRec = curTgl > today;
        const d = Store.get();
        const catVal = modalContent.querySelector('#f-cat').value.trim();
        d.ziyadahHafalan.push({
          id: Store.uid('zh'), santriId, ustadzId: ustadzIdFor(santriId, 'Ziyadah'),
          tanggal: curTgl, sAwal: sA, aAwal: aA,
          sAkhir: sK, aAkhir: aK, nilai: +modalContent.querySelector('#f-nilai').value,
          catatan: (catVal + (isMajuRec ? ' (Setoran Maju)' : '')).trim(), _created: Date.now()
        });
        const wUser = d.users.find(u => u.role === 'wali' && u.refId === s.waliId);
        if (wUser) Store.addNotif(wUser.id, 'wali', (isMajuRec ? 'Setoran Maju: ' : 'Setoran baru: ') + s.nama + ' (' + formatHafalan(h) + ')');
        const awalSurah = 'Surat ' + (getSurah(sA) ? getSurah(sA).latin : sA) + ' Ayat ' + aA;
        const hinggaSurah = 'Surat ' + (getSurah(sK) ? getSurah(sK).latin : sK) + ' Ayat ' + aK;
        const nilaiVal = +modalContent.querySelector('#f-nilai').value;
        const msg = formatPesanSetoranWA({
          santri: s,
          awal: awalSurah,
          hingga: hinggaSurah,
          jumlah: formatHafalan(h),
          nilai: nilaiVal,
          keterangan: (catVal ? catVal + ' ' : '') + (isMajuRec ? '(Setoran Maju / Bayar di Muka)' : (catVal ? '' : '-')),
          tanggal: curTgl
        });
        waReport(santriId, msg);
        if (!await Store.save()) return;
        Store.log('Setor ziyadah hafalan ' + s.nama + (isMajuRec ? ' (Setoran Maju)' : ''));
        if (hSlide) clearInterval(hSlide);
        modal.close();
        UI.toast((isMajuRec ? 'Setoran Maju tersimpan · ' : 'Tersimpan · ') + formatHafalan(h), 'success');
        refreshSetoranView();
      };
    }
  }

  /* ---------------- Raport Santri ---------------- */
  function raport() {
    const c = ctx(); _scope = c.scope;
    const db = Store.get();
    const session = Store.getSession();
    const myUstadzId = session?.refId || '';
    const halaqahs = myHalaqahs();
    // Murobbi bertugas per kelas (Pengaturan ▸ Kelas & Tingkat): santri di kelas
    // bimbingannya ikut masuk daftar walau bukan santri halaqahnya, supaya ia
    // bisa mencetak raport sekelasnya. Izin cetak per santri tetap dijaga
    // canPrintRaportFor di views_shared.js (hanya murobbi kelasnya/admin).
    const isMurobbi = _scope !== 'all' && !!myUstadzId && Store.isMurobbiUstadz && Store.isMurobbiUstadz(myUstadzId);
    const murobbiSantri = isMurobbi
      ? (db.santri || []).filter(s => {
          const m = Store.murobbiUntukSantri ? Store.murobbiUntukSantri(s) : null;
          return !!m && m.id === myUstadzId;
        })
      : [];
    const santriById = new Map();
    ((_scope === 'all' ? (db.santri || []) : (db.santri || []).filter(s => halaqahs.some(h => Store.santriHasHalaqah(s, h))))
      .concat(murobbiSantri))
      .forEach(s => { if (s && s.id && !santriById.has(s.id)) santriById.set(s.id, s); });
    const santriList = [...santriById.values()];
    const halaqahById = new Map();
    halaqahs.concat(murobbiSantri.flatMap(s => Store.halaqahForSantri ? Store.halaqahForSantri(s) : []))
      .forEach(h => { if (h && h.id && !halaqahById.has(h.id)) halaqahById.set(h.id, h); });
    const halaqahList = [...halaqahById.values()];
    Shared.shell(c.role, nav('ustadz_raport'), '');
    Shared.setHeader('Raport Santri', isMurobbi
      ? 'Evaluasi semester, catatan pembimbing, dan cetak / unduh raport kelas bimbingan (murobbi) & halaqah Anda'
      : 'Evaluasi semester, catatan pembimbing, dan cetak / unduh raport halaqah');
    Shared.renderRaportPage(document.getElementById('view-content'), {
      mode: 'staff',
      canEdit: true,
      isUstadzScope: _scope !== 'all',
      ustadzId: _scope !== 'all' ? myUstadzId : '',
      halaqahId: (!isMurobbi && halaqahs.length === 1) ? halaqahs[0].id : '',
      halaqahList,
      santriList
    });
  }

  /* ---------------- Penilaian Ujian Tahsin & Tahfidz ---------------- */
  function ujian(opts) {
    const c = ctx(); _scope = c.scope;
    const session = Store.getSession();
    Shared.shell(c.role, nav('ustadz_ujian'), '');
    Shared.setHeader('Penilaian Ujian', 'Input nilai ujian Tahsin & Tahfidz sesuai halaqah ujian untuk Raport Santri');
    Shared.renderPenilaianUjianPage(document.getElementById('view-content'), {
      canManageHalaqah: _scope === 'all',
      canEditGrades: true,
      isUstadzScope: _scope !== 'all',
      ustadzId: _scope !== 'all' ? (session?.refId || '') : '',
      initialHalaqahId: opts?.halaqahId || ''
    });
  }

  /* ---------------- Notifikasi ---------------- */
  function notif() {
    const c = ctx(); _scope = c.scope;
    Shared.shell(c.role, nav('ustadz_notif'), '');
    Shared.setHeader('Notifikasi', 'Pengingat untuk ustadz');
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

  return { nav, dashboard, absensi, talim, talimNilaiModal, pembelajaran, riwayat, rekapSetoran, laporan, laporanMurojaah, raport, ujian, notif, sesiSaatIni, formatPesanSetoranWA, bayarSetoran, umumInput, murojaahForm };
})();
