/* ============================================================
   Tahfidzku — Data Store (API-backed, PHP + MySQL)
   Frontend keeps an in-memory `db` hydrated from the server.
   Mutations update memory immediately; Store.save() persists only
   the changed records to the server. The public API matches the
   old localStorage version so views need no change.
   ============================================================ */
const API_BASE = 'api/index.php';
const TOKEN_KEY = 'tahfidzku_token_v1';

const Store = (() => {
  const DEFAULT_TINGKAT = ['TPQ', 'SD', 'SMP', 'SMA'];
  const TALIM_SESI = 'Kajian';
  const TALIM_SESI_ALIASES = ['Kajian', 'Materi Kajian', 'Ta’lim Malam', "Ta'lim Malam"];
  function isTalimSesi(nama) {
    const clean = String(nama || '').trim().toLowerCase();
    return TALIM_SESI_ALIASES.some(a => a.toLowerCase() === clean);
  }
  const DEFAULT_SESI_HALAQAH = [
    { nama: 'Subuh', jamMulai: '04:30', jamSelesai: '06:00' },
    { nama: 'Ashar', jamMulai: '15:30', jamSelesai: '17:00' },
    { nama: 'Maghrib', jamMulai: '18:00', jamSelesai: '19:15' },
    { nama: 'Isya', jamMulai: '19:30', jamSelesai: '21:00' }
  ];
  function normalizeSesiHalaqah(raw) {
    if (!Array.isArray(raw) || !raw.length) return DEFAULT_SESI_HALAQAH.map(x => Object.assign({}, x));
    const out = [];
    const seen = new Set();
    const validTime = (v, fb) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : fb;
    raw.forEach(it => {
      if (!it || typeof it !== 'object') return;
      const nama = String(it.nama || '').trim();
      if (!nama || isTalimSesi(nama)) return;
      const key = nama.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        nama,
        jamMulai: validTime(it.jamMulai, '07:00'),
        jamSelesai: validTime(it.jamSelesai, '08:00')
      });
    });
    return out.length ? out : DEFAULT_SESI_HALAQAH.map(x => Object.assign({}, x));
  }
  function sesiConfig() {
    normalizeSettings();
    return db.settings.sesiHalaqah;
  }
  function sesiList() {
    return sesiConfig().map(s => s.nama);
  }
  function sesiRangeLabel(nama) {
    const found = sesiConfig().find(s => s.nama === nama);
    return found ? `${found.jamMulai} - ${found.jamSelesai}` : '';
  }
  function defaultSesi() {
    return sesiList()[0] || 'Subuh';
  }
  const DEFAULT_FEATURES = {
    tahsin: true,
    ziyadah: false,
    mutqin: false,
    murojaah: false,
    presensi: false,
    talim: false,
    liveMonitor: false,
    rekapSetoran: false,
    laporanPdf: false,
    raport: false,
    importExcel: false,
    exportExcel: false,
    portalWali: false,
    notifikasi: false,
    whatsapp: false,
    quran: false,
    spp: false
  };
  function hasFeature(key) {
    const f = db && db.settings && db.settings.features;
    if (!f || typeof f !== 'object') return true;
    return f[key] === undefined ? true : Boolean(f[key]);
  }
  // Setiap nomor kelas punya dua rombongan (A dan B), jadi "Kelas 7A" dan
  // "Kelas 7B". Nilai ini hanya dipakai sebagai daftar awal; admin dapat
  // menambah/menghapusnya lewat Settings → Kelas & Tingkat.
  const DEFAULT_KELAS_PER_TINGKAT = {
    TPQ: ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B'],
    SD: ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B'],
    SMP: ['7A', '7B', '8A', '8B', '9A', '9B'],
    SMA: ['10A', '10B', '11A', '11B', '12A', '12B']
  };
  // Salinan dalam: daftar kelas bisa diubah admin lewat Settings, jadi jangan
  // sampai array bawaan ikut berubah karena berbagi referensi.
  function defaultKelasPerTingkat() {
    const result = {};
    Object.keys(DEFAULT_KELAS_PER_TINGKAT).forEach(name => {
      result[name] = DEFAULT_KELAS_PER_TINGKAT[name].slice();
    });
    return result;
  }
  // "10A" harus urut sebelum "1B", jadi pengurutan membandingkan bagian angka
  // dulu lalu huruf. Perbandingan string biasa akan salah ("10" < "1B").
  function naturalKelasSort(a, b) {
    const split = v => String(v).match(/^(\d*)(.*)$/).slice(1);
    const [numA, restA] = split(a);
    const [numB, restB] = split(b);
    const diff = (Number(numA) || 0) - (Number(numB) || 0);
    if (diff) return diff;
    return restA.localeCompare(restB, 'id');
  }
  let db = defaultDB();
  let saveChain = Promise.resolve();
  let hafalanRecordsBySantri = null;
  let gradeRecordsBySantri = null;
  let totalHafalanCache = new Map();
  let murojaahTotals = new Map();
  let attendanceBySantri = null;
  let missedSetoranDays = null;
  let missedAttendanceDays = null;
  let notificationKeysCache = null;

  function invalidateDerivedDataCaches() {
    hafalanRecordsBySantri = null;
    gradeRecordsBySantri = null;
    totalHafalanCache.clear();
    murojaahTotals.clear();
    attendanceBySantri = null;
    missedSetoranDays = null;
    missedAttendanceDays = null;
    notificationKeysCache = null;
  }

  function recordsBySantriId(records) {
    const grouped = new Map();
    records.forEach(record => {
      if (!record || !record.santriId) return;
      if (!grouped.has(record.santriId)) grouped.set(record.santriId, []);
      grouped.get(record.santriId).push(record);
    });
    return grouped;
  }

  function getHafalanRecordsBySantri() {
    if (!hafalanRecordsBySantri) {
      hafalanRecordsBySantri = recordsBySantriId([
        ...(db.ziyadahHafalan || []),
        ...(db.mutqin || [])
      ]);
    }
    return hafalanRecordsBySantri;
  }

  function getGradeRecordsBySantri() {
    if (!gradeRecordsBySantri) {
      gradeRecordsBySantri = recordsBySantriId([
        ...(db.tahsin || []),
        ...(db.ziyadahHafalan || []),
        ...(db.mutqin || [])
      ]);
    }
    return gradeRecordsBySantri;
  }

  function getAttendanceBySantri() {
    if (!attendanceBySantri) attendanceBySantri = recordsBySantriId(db.kehadiran || []);
    return attendanceBySantri;
  }

  // Salinan data terakhir yang dimuat/disimpan. Ini dipakai agar browser
  // hanya mengirim perubahan, bukan menimpa seluruh database dengan cache
  // yang mungkin sudah tertinggal dari perangkat lain.
  let persisted = null;
  const recordTypes = ['santri', 'wali', 'ustadz', 'halaqah', 'kehadiran', 'absensiUstadz', 'jurnalTalim', 'tahsin', 'ziyadahBacaan', 'ziyadahHafalan', 'mutqin', 'murojaah', 'catatan', 'raport', 'pembayaranSpp', 'notifikasi', 'logAktivitas', 'logWa'];

  function defaultDB() {
    return {
      settings: {
        namaLembaga: 'Rumah Tahfidz Al-Hikmah', namaLembagaArab: '', alamat: 'Jl. Pendidikan No. 10, Jakarta', alamatArab: '',
        kota: '', kotaArab: '', jabatanPimpinan: 'Mudir / Kepala Lembaga', jabatanPimpinanArab: '', namaPimpinan: '', namaPimpinanArab: '', raportModel: 'model1', raportPaper: 'A4', raportMargin: { top: 10, right: 10, bottom: 10, left: 10 },
        laporanSertakanKehadiran: true,
        raportSertakanKehadiran: true,
        ujianMode: 'halaqah', halaqahUjian: [],
        psbSourceUrl: '', psbJudul: 'Monitoring Pendaftaran Santri Baru (PSB)',
        tahunAjaran: '2025/2026', semester: 'Ganjil',
        standarPenilaian: 'A (90-100), B (80-89), C (70-79), D (<70)',
        jamBelajar: '07:00 - 09:00', sesiHalaqah: DEFAULT_SESI_HALAQAH.map(x => Object.assign({}, x)), tema: 'Claymorphism',
        defaultPasswordFormat: '12345678', logo: '', setoranMulti: false,
        sppNominal: 100000, sppJatuhTempo: 10,
        subscription: { status: 'active', billingDate: '', validUntil: '', graceDays: 7, nominal: 0, note: '' },
        tingkat: DEFAULT_TINGKAT.slice(), kelasPerTingkat: defaultKelasPerTingkat(), talimMapel: [],
        talimMalam: { ustadzIds: [], judulKitab: '', bab: '' }, murobbiKelas: {},
        juzOrder: [30,29,28,27,26,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25],
        notifActive: true, notifMaxPerDay: 3, notifWali: true, notifUstadz: true,
        notifAbsensiWali: true, notifAbsensiPeriode: 'harian',
        waBridgeUrl: '', waBridgeKey: '', waAuto: false, liburLembaga: [],
        waAutoTrigger: { setoran: true, harian: false, mingguan: false, bulanan: false },
        waReportContent: { kehadiran: true, rincianSesi: true, hafalan: true, jumlahSetoran: true, nilai: true, catatan: true },
        waAutoJam: '07:00'
      },
      users: [], santri: [], wali: [], ustadz: [], halaqah: [],
      tingkat: DEFAULT_TINGKAT.slice(), kelas: [],
      levelTahfidz: ['Tahsin', 'Ziyadah', 'Mutqin'],
      kehadiran: [], absensiUstadz: [], jurnalTalim: [], tahsin: [], ziyadahBacaan: [], ziyadahHafalan: [], mutqin: [], murojaah: [], catatan: [], raport: [], pembayaranSpp: [],
      tahunAjaran: ['2024/2025', '2025/2026', '2026/2027'], semester: ['Ganjil', 'Genap'],
      notifikasi: [], logAktivitas: [], logWa: [], setoranNotif: []
    };
  }

  /* ---------- fetch helper ---------- */
  async function api(action, opts = {}) {
    const token = localStorage.getItem(TOKEN_KEY);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(API_BASE + '?action=' + action, {
      method: opts.method || 'GET',
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    // WAF hosting kadang membalas halaman verifikasi (HTML) alih-alih JSON.
    // fetch tidak menjalankan script verifikasinya, jadi beri petunjuk jelas.
    const htmlLike = !data && /^\s*<(?:!doctype\s+html|html)/i.test(text);
    const wafMsg = 'Server membalas halaman verifikasi keamanan hosting, bukan JSON. '
      + 'Buka ' + location.origin + '/api/index.php di tab browser sampai verifikasi selesai, lalu coba lagi.';
    if (!res.ok) {
      const msg = (data && data.error) ? data.error : (htmlLike ? wafMsg : ('HTTP ' + res.status + (text ? ' — ' + text.slice(0, 150) : '')));
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    if (!data) {
      throw new Error(htmlLike ? wafMsg : ('Respons server tidak valid (bukan JSON): ' + (text.slice(0, 150) || '(kosong)')));
    }
    return data;
  }

  /* ---------- Session (JWT token) ---------- */
  function setToken(t) { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); }
  function getToken() { return localStorage.getItem(TOKEN_KEY); }
  function getSession() {
    const t = getToken();
    if (!t) return null;
    const parts = t.split('.');
    if (parts.length !== 2) return null;
    try {
      const p = JSON.parse(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')));
      if (!p.exp || p.exp < Math.floor(Date.now() / 1000)) return null;
      return { userId: p.uid, role: p.role, refId: p.refId };
    } catch (e) { return null; }
  }
  function clearSession() { setToken(null); }

  /* ---------- Auth ---------- */
  async function login(username, password) {
    try {
      const data = await api('login', { method: 'POST', body: { username, password } });
      setToken(data.token);
      return { ok: true, user: data.user };
    } catch (e) {
      return { ok: false, msg: e.message || 'Login gagal.' };
    }
  }
  function logout() {
    clearSession();
    // Hilangkan hash menu dari sesi sebelumnya agar akun berikutnya tidak
    // mewarisi tautan seperti #admin_rekap_setoran saat login.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  async function changePassword(oldPass, newPass) {
    try {
      await api('password', { method: 'POST', body: { old: oldPass, new: newPass } });
      // Do NOT store plaintext password in memory — just mark as changed
      return { ok: true };
    } catch (e) {
      return { ok: false, msg: e.message || 'Gagal ganti password.' };
    }
  }

  /* ---------- Bootstrap (load all data) ---------- */
  async function load() {
    try {
      const data = await api('bootstrap');
      db = Object.assign(defaultDB(), data.db);
      // Pengaturan dari server bisa berasal dari versi lama yang belum memiliki
      // daftar tingkat/kelas atau daftar mapel Ta’lim. Lengkapi agar tab
      // Pengaturan dan filter laporan selalu punya pilihan yang valid.
      normalizeSettings();
      // Data lama hanya memiliki satu `level` dan `halaqah`. Normalisasi ini
      // menjadikannya satu program aktif, tanpa mengubah arti data lamanya.
      // Data baru dapat menyimpan beberapa program sekaligus, misalnya Tahsin
      // dan Ziyadah, masing-masing dengan halaqah yang berbeda.
      db.santri = (db.santri || []).map(santri => normalizeSantriEducation(normalizeSantriPrograms(santri)));
      healWaliRelations();
      // Data absensi dari versi awal belum memiliki sesi. Anggap sebagai
      // Subuh supaya tetap muncul di rekap, lalu semua input baru memakai
      // sesi yang eksplisit.
      db.kehadiran = (db.kehadiran || []).map(k => k.sesi ? k : Object.assign({}, k, { sesi: defaultSesi() }));
      db.absensiUstadz = db.absensiUstadz || [];
      db.jurnalTalim = db.jurnalTalim || [];
      persisted = snapshot(db);
      invalidateDerivedDataCaches();
      return db;
    } catch (e) {
      if ((e && (e.status === 401 || e.status === 403)) || String(e.message).includes('Unauthorized') || String(e.message).includes('401')) {
        clearSession();
      }
      throw e;
    }
  }

  async function laporanData(filters) {
    return api('report_data', { method: 'POST', body: filters || {} });
  }

  function get() { return db; }

  function snapshot(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function sameValue(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function recordsById(records) {
    return (records || []).reduce((map, record) => {
      if (record && record.id) map[record.id] = record;
      return map;
    }, {});
  }

  // Bentuk payload perubahan (upsert/hapus) terhadap snapshot terakhir.
  // Baris yang tidak disentuh tidak pernah dikirim, sehingga simpan dari
  // perangkat/sesi lain tidak dapat menghapus data baru secara tidak sengaja.
  function changesSincePersisted() {
    const before = persisted || defaultDB();
    const records = {};
    recordTypes.forEach(type => {
      const oldRows = recordsById(before[type]);
      const newRows = recordsById(db[type]);
      const upsert = Object.keys(newRows)
        .filter(id => !oldRows[id] || !sameValue(oldRows[id], newRows[id]))
        .map(id => newRows[id]);
      // Log WA hanya bertambah, tidak pernah dihapus dari sisi browser:
      // server juga menulis baris log (mis. saat cron mengirim rekap), dan
      // pemotongan 100 baris di browser akan ikut menghapus baris itu.
      const remove = type === 'logWa' ? [] : Object.keys(oldRows).filter(id => !newRows[id]);
      if (upsert.length || remove.length) records[type] = { upsert, remove };
    });

    const changes = { records };
    if (!sameValue(before.settings, db.settings)) changes.settings = db.settings;

    const oldUsers = recordsById(before.users);
    const newUsers = recordsById(db.users);
    const upsertUsers = Object.keys(newUsers)
      .filter(id => !oldUsers[id] || !sameValue(oldUsers[id], newUsers[id]))
      .map(id => newUsers[id]);
    const removeUsers = Object.keys(oldUsers).filter(id => !newUsers[id]);
    if (upsertUsers.length || removeUsers.length) changes.users = { upsert: upsertUsers, remove: removeUsers };

    return Object.keys(records).length || changes.settings || changes.users ? changes : null;
  }

  // Setiap percobaan pengiriman dicatat ke db.logWa (queued/skipped/error).
  function waLog(entry) {
    if (!db.logWa) db.logWa = [];
    db.logWa.unshift(Object.assign({ id: uid('wa'), tanggal: nowISO(), message: entry.message ? String(entry.message).slice(0, 150) : '' }, entry));
    if (db.logWa.length > 100) db.logWa.length = 100;
    save();
  }

  // Kirim pesan WhatsApp lewat API, bukan langsung ke bridge. Kredensial bridge
  // hanya dipegang server sehingga ustadz (dan wali) tidak pernah melihat kunci,
  // dan mereka tetap bisa mengirim laporan ke wali.
  function waSend(to, message) {
    if (!to) { waLog({ to: null, status: 'skipped', detail: 'Nomor tujuan kosong' }); return Promise.resolve(false); }
    if (!message) { waLog({ to, status: 'skipped', detail: 'Pesan kosong' }); return Promise.resolve(false); }
    return api('wa&op=send', { method: 'POST', body: { to, message } }).then(r => {
      const detail = (r && r.detail) || 'Pesan masuk antrian bridge.';
      waLog({ to, status: r && r.ok ? 'queued' : 'error', detail, message });
      return !!(r && r.ok);
    }).catch(e => {
      waLog({ to, status: 'error', detail: 'Gagal: ' + (e && e.message || e), message });
      return false;
    });
  }

  // Status koneksi bridge untuk ditampilkan di Settings (khusus admin).
  function waStatus() {
    return api('wa&op=status').then(r => (r && r.data) || null);
  }

  // Log WA versi server (terbaru). Log juga ditulis server saat cron atau
  // rekap terjadwal berjalan, jadi panel Log WhatsApp perlu mengambilnya
  // langsung dari server, bukan dari salinan di browser.
  function waLogServer() {
    return api('wa&op=log').then(r => (r && r.data) || null).catch(() => null);
  }

  // QR pairing juga lewat API (endpoint itu butuh Authorization header), lalu
  // dikembalikan sebagai object URL supaya bisa dipakai sebagai <img src>.
  function waQrDataUrl() {
    const token = getToken();
    return fetch(API_BASE + '?action=wa&op=qr', {
      headers: token ? { Authorization: 'Bearer ' + token } : {}
    }).then(async r => {
      if (!r.ok) {
        let msg = 'HTTP ' + r.status;
        try { const d = await r.json(); msg = d.error || msg; } catch (e) { /* biarkan msg default */ }
        throw new Error(msg);
      }
      return URL.createObjectURL(await r.blob());
    });
  }

  function waReady() { return !!(db.settings && db.settings.waBridgeUrl); }

  // Pengaturan dari backup/versi lama kadang tersimpan sebagai string, misalnya
  // "false". Jangan perlakukan nilai teks tersebut sebagai aktif karena bersifat
  // truthy di JavaScript.
  function waAutoEnabled() {
    if (!hasFeature('whatsapp')) return false;
    const value = db.settings && db.settings.waAuto;
    return value === true || value === 1 || value === '1' || value === 'true';
  }

  // Normalisasi & perbaikan otomatis relasi santri - wali.
  // Mencegah santri berbagi waliId secara tidak sengaja dan memastikan setiap
  // santri memiliki record wali yang valid dengan nomor HP tersinkronisasi.
  function healWaliRelations() {
    if (!db || !Array.isArray(db.santri)) return;
    db.wali = (db.wali || []).filter(w => w && w.id && String(w.id).trim() !== '');

    (db.santri || []).forEach(s => {
      if (!s || !s.id) return;
      const sWaliId = s.waliId ? String(s.waliId).trim() : '';
      let waliRec = sWaliId ? db.wali.find(w => String(w.id).trim() === sWaliId) : null;
      if (!waliRec) {
        waliRec = db.wali.find(w => String(w.santriId || '').trim() === String(s.id).trim());
      }
      if (waliRec) {
        s.waliId = waliRec.id;
        if (!waliRec.noHp && s.noHpWali) waliRec.noHp = s.noHpWali;
        if (!s.noHpWali && waliRec.noHp) s.noHpWali = waliRec.noHp;
      } else {
        const newWaliId = uid('w');
        s.waliId = newWaliId;
        db.wali.push({
          id: newWaliId,
          nama: s.namaWali || s.nama,
          noHp: s.noHpWali || '',
          santriId: s.id
        });
      }
    });
  }

  function waCleanPhone(p) {
    if (!p) return '';
    let str = String(p).trim();
    // Ambil nomor pertama jika ada pemisah / , ; | atau baris baru
    if (/[\/;,|\n]/.test(str)) {
      str = str.split(/[\/;,|\n]/)[0].trim();
    }
    // Hapus catatan dalam tanda kurung, misal (Ayah), (Ibu), (WA)
    str = str.replace(/\([^)]*\)/g, '').trim();
    // Bersihkan karakter selain angka dan tanda plus
    let n = str.replace(/[^\d+]/g, '');
    if (n.startsWith('+')) n = n.slice(1);
    if (!n) return '';
    if (n.startsWith('0')) n = '62' + n.slice(1);
    else if (n.startsWith('8')) n = '62' + n;
    else if (n.startsWith('620')) n = '62' + n.slice(3);
    return n;
  }

  // Nomor WhatsApp wali.
  // Validasi ID secara ketat agar santri tanpa waliId tidak salah mencocokkan
  // ke wali pertama yang ID-nya kosong/undefined.
  function waNomorWali(santriId) {
    const s = (db.santri || []).find(x => x && x.id === santriId);
    if (!s) return '';
    const sWaliId = s.waliId ? String(s.waliId).trim() : '';
    let wali = null;
    if (sWaliId) {
      wali = (db.wali || []).find(w => w && String(w.id || '').trim() === sWaliId);
    }
    if (!wali && s.id) {
      const sId = String(s.id).trim();
      wali = (db.wali || []).find(w => w && String(w.santriId || '').trim() === sId);
    }
    if (wali && wali.noHp && String(wali.noHp).trim()) {
      const cleaned = waCleanPhone(wali.noHp);
      if (cleaned) return cleaned;
    }
    return s.noHpWali ? waCleanPhone(s.noHpWali) : '';
  }

  // Kirim laporan ke no. WA wali dari santri (auto jika waAuto aktif). Fire-and-forget.
  function waSendWali(santriId, message) {
    const s = db.santri.find(x => x.id === santriId);
    if (!s) { waLog({ to: null, status: 'skipped', detail: 'Santri tidak ditemukan', message }); return Promise.resolve(false); }
    if (!waAutoEnabled()) { waLog({ to: null, status: 'skipped', detail: 'WhatsApp Otomatis nonaktif', message }); return Promise.resolve(false); }
    const nomor = waNomorWali(santriId);
    if (!nomor) { waLog({ to: null, status: 'skipped', detail: 'Santri tanpa no. HP wali', message }); return Promise.resolve(false); }

    // Keamanan tambahan: cegah kirim ke nomor dummy/demo bawaan
    const dummyPrefixes = ['628120000', '628121111', '628122222', '628123456789'];
    if (dummyPrefixes.some(d => nomor === d || nomor.startsWith(d))) {
      waLog({ to: nomor, status: 'skipped', detail: 'Ditolak: Nomor terdeteksi sebagai nomor demo/dummy (' + nomor + ')', message });
      return Promise.resolve(false);
    }
    // Keamanan tambahan: cegah kirim ke nomor bot bridge pengirim itu sendiri
    const bridgePhone = (db.settings && db.settings.waBridgePhone) || '';
    if (bridgePhone && waCleanPhone(bridgePhone) === nomor) {
      waLog({ to: nomor, status: 'skipped', detail: 'Ditolak: Nomor tujuan sama dengan nomor WA bot pengirim', message });
      return Promise.resolve(false);
    }

    return waSend(nomor, message);
  }
  /* ---------- Pemicu WA otomatis (setoran / harian / mingguan / bulanan) ---------- */

  // Setelan bisa berisi nilai teks dari backup lama ("false" bersifat truthy),
  // jadi setiap pemicu dinormalkan ke boolean.
  function waAutoTriggerSettings() {
    const raw = (db.settings && db.settings.waAutoTrigger) || {};
    const aktif = key => raw[key] === true || raw[key] === 1 || raw[key] === '1' || raw[key] === 'true';
    // Tanpa setelan tersimpan, perilaku lama (hanya setoran) tetap dipakai agar
    // instalasi yang belum membuka Settings tidak berubah diam-diam.
    const kosong = !raw || typeof raw !== 'object' || !Object.keys(raw).length;
    return {
      setoran: kosong ? true : aktif('setoran'),
      harian: aktif('harian'),
      mingguan: aktif('mingguan'),
      bulanan: aktif('bulanan')
    };
  }

  function waReportContentSettings() {
    const raw = (db.settings && db.settings.waReportContent) || {};
    const aktif = (key, def = true) => {
      const val = raw[key];
      if (val === undefined || val === null) return def;
      return val === true || val === 1 || val === '1' || val === 'true';
    };
    return {
      kehadiran: aktif('kehadiran', true),
      rincianSesi: aktif('rincianSesi', true),
      hafalan: aktif('hafalan', true),
      jumlahSetoran: aktif('jumlahSetoran', true),
      nilai: aktif('nilai', true),
      catatan: aktif('catatan', true)
    };
  }

  // "HH:MM" dari Settings; dianggap 07:00 bila tidak valid.
  function waAutoHour() {
    const value = String((db.settings && db.settings.waAutoJam) || '07:00');
    const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (!m) return { jam: 7, menit: 0 };
    const jam = Math.min(23, Math.max(0, parseInt(m[1], 10)));
    const menit = Math.min(59, Math.max(0, parseInt(m[2], 10)));
    return { jam, menit };
  }

  // Pemicu berjadwal (harian/mingguan/bulanan) dijalankan di server supaya
  // bisa dipanggil cron dan penanda "sudah terkirim"-nya tersimpan di
  // database. Lihat api/wa_service.php.
  function waAutoReminder() {
    return api('wa_auto_reminder', { method: 'POST', body: {} }).catch(e => {
      console.warn('WA reminder gagal', e);
      return { ok: false, terkirim: 0, detail: (e && e.message) || 'Gagal' };
    });
  }

  function waQueueStatus() {
    return api('wa&op=queue').then(r => (r && r.data) || { pending: 0, sending: false }).catch(() => ({ pending: 0, sending: false }));
  }

  function waStopQueue() {
    return api('wa&op=stop');
  }

  function waLogout() {
    return api('wa&op=logout', { method: 'POST' });
  }

  function waPreviewTest(payload) {
    return api('wa_preview_test', { method: 'POST', body: payload || {} }).catch(e => ({
      ok: false,
      detail: (e && e.message) || 'Gagal memuat pratinjau'
    }));
  }

  function waSendTestRecap(payload) {
    return api('wa_send_test_recap', { method: 'POST', body: payload || {} }).catch(e => ({
      ok: false,
      terkirim: 0,
      detail: (e && e.message) || 'Gagal mengirim pesan uji coba'
    }));
  }

  // Satu pesan rekap absensi untuk satu santri pada rentang tanggal tertentu.
  // Dipakai untuk pratinjau di aplikasi; pesan yang benar-benar dikirim
  // disusun di server agar sama persis dengan yang dilihat wali.
  function waAbsensiMessage(santri, dari, sampai, judul) {
    const rec = rekapKehadiranSantri(santri.id, dari, sampai);
    const t = rec.total;
    const bagian = ['Hadir ' + t.Hadir, 'Izin ' + t.Izin, 'Sakit ' + t.Sakit];
    if (t.Libur) bagian.push('Libur ' + t.Libur);
    bagian.push('Alfa ' + t.Alfa);
    const lembaga = (db.settings && db.settings.namaLembaga) || '';
    const format = d => {
      try { return d.split('-').reverse().join('/'); } catch(e) { return d; }
    };
    return judul + ' ' + santri.nama + ' (' +
      format(dari) + (dari === sampai ? '' : ' - ' + format(sampai)) + '): ' +
      bagian.join(', ') + '.' + (lembaga ? ' — ' + lembaga : '');
  }


  function save() {
    const changes = changesSincePersisted();
    if (!changes) return Promise.resolve(true);
    invalidateDerivedDataCaches();
    // Ambil snapshot agar perubahan cepat berurutan dikirim satu per satu.
    const savedSnapshot = snapshot(db);
    const payload = { changes: snapshot(changes) };
    // Password plaintext hanya perlu ada pada payload sekali; jangan biarkan
    // tersisa di memori aplikasi setelah permintaan dibuat.
    (db.users || []).forEach(user => { if (Object.prototype.hasOwnProperty.call(user, 'password')) delete user.password; });
    (savedSnapshot.users || []).forEach(user => { if (Object.prototype.hasOwnProperty.call(user, 'password')) delete user.password; });
    const request = saveChain.catch(() => undefined).then(() =>
      api('save', { method: 'POST', body: payload }).then(() => {
        persisted = savedSnapshot;
        return true;
      })
    );
    // Rantai berikutnya tetap dapat berjalan setelah satu kegagalan.
    saveChain = request.catch(() => undefined);
    return request.catch(err => {
      console.warn('save failed', err);
      if (UI && UI.toast) UI.toast('Gagal menyimpan ke server. Coba simpan lagi.', 'error');
      return false;
    });
  }

  function reset() {
    return api('reset', { method: 'POST' }).then(() => load());
  }

  function uid(prefix) { return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9); }
  function nowISO() { return new Date().toISOString(); }
  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function log(aksi) {
    const s = getSession();
    db.logAktivitas.unshift({ id: uid('log'), userId: s ? s.userId : null, aksi, tanggal: nowISO() });
    if (db.logAktivitas.length > 200) db.logAktivitas.length = 200;
    save();
  }

  function recalcHalaqah() {
    db.halaqah.forEach(h => { h.jumlahSantri = db.santri.filter(s => santriHasHalaqah(s, h)).length; });
  }

  /* ---------- Helpers (operate on in-memory db) ---------- */
  function findSantri(id) { return db.santri.find(s => s.id === id); }
  function findWali(id) { return db.wali.find(w => w.id === id); }
  function findUstadz(id) { return db.ustadz.find(u => u.id === id); }
  function findUstadzByName(name) { return db.ustadz.find(u => u.nama === name); }
  function findHalaqahById(id) { return db.halaqah.find(h => h.id === id); }
  function findHalaqahByName(name) { return db.halaqah.find(h => h.nama === name); }

  function availablePrograms() {
    return (db.levelTahfidz || ['Tahsin', 'Ziyadah', 'Mutqin']).filter(Boolean);
  }

  function enabledPrograms() {
    const map = { Tahsin: 'tahsin', Ziyadah: 'ziyadah', Mutqin: 'mutqin' };
    return availablePrograms().filter(p => !map[p] || hasFeature(map[p]));
  }

  function normalizeProgramList(programs, fallback) {
    const available = availablePrograms();
    const requested = Array.isArray(programs) ? programs : [];
    const clean = [...new Set(requested.filter(program => available.includes(program)))];
    return clean.length ? clean : (available.includes(fallback) ? [fallback] : []);
  }

  function resolveHalaqah(reference) {
    if (!reference) return null;
    return findHalaqahById(reference) || findHalaqahByName(reference) || null;
  }

  // Bentuk data baru:
  // programAktif: ['Tahsin', 'Ziyadah']
  // halaqahProgram: { Tahsin: '<id halaqah>', Ziyadah: '<id halaqah>' }
  // Program menentukan jenis setoran, sedangkan halaqah menentukan kelompok
  // belajar. Keduanya sengaja tidak harus memiliki level yang sama; misalnya
  // setoran Ziyadah dapat ditempatkan di halaqah berlevel Mutqin.
  // Kolom `level` dan `halaqah` tetap dipertahankan sebagai program utama
  // supaya laporan dan data dari versi sebelumnya tetap kompatibel.
  function normalizeSantriPrograms(santri) {
    if (!santri) return santri;
    const programs = normalizeProgramList(santri.programAktif, santri.level);
    const assignments = (santri.halaqahProgram && typeof santri.halaqahProgram === 'object' && !Array.isArray(santri.halaqahProgram))
      ? Object.assign({}, santri.halaqahProgram) : {};
    const primary = programs.includes(santri.level) ? santri.level : (programs[0] || santri.level || 'Tahsin');
    if (!assignments[primary] && santri.halaqah) {
      const legacyHalaqah = findHalaqahByName(santri.halaqah);
      assignments[primary] = legacyHalaqah ? legacyHalaqah.id : santri.halaqah;
    }
    santri.programAktif = programs.length ? programs : [primary];
    santri.halaqahProgram = assignments;
    santri.level = primary;
    return santri;
  }

  function activeProgramsForSantri(santri) {
    if (!santri) return [];
    return normalizeProgramList(santri.programAktif, santri.level);
  }

  function halaqahForSantriProgram(santri, program) {
    if (!santri || !program) return null;
    const assignments = santri.halaqahProgram && typeof santri.halaqahProgram === 'object' ? santri.halaqahProgram : {};
    const assigned = resolveHalaqah(assignments[program]);
    if (assigned) return assigned;
    return (santri.level === program || activeProgramsForSantri(santri).includes(program))
      ? (findHalaqahByName(santri.halaqah) || findHalaqahById(santri.halaqah))
      : null;
  }

  function halaqahForSantri(santri) {
    if (!santri) return [];
    const seen = new Set();
    return activeProgramsForSantri(santri)
      .map(program => halaqahForSantriProgram(santri, program))
      .filter(halaqah => {
        if (!halaqah || seen.has(halaqah.id)) return false;
        seen.add(halaqah.id);
        return true;
      });
  }

  function santriHasProgram(santri, program) {
    return activeProgramsForSantri(santri).includes(program);
  }

  function santriHasHalaqah(santri, halaqah, program) {
    if (!santri || !halaqah) return false;
    const target = typeof halaqah === 'string' ? (findHalaqahById(halaqah) || findHalaqahByName(halaqah)) : halaqah;
    if (!target) return false;
    if (program) {
      const assigned = halaqahForSantriProgram(santri, program);
      return !!assigned && assigned.id === target.id;
    }
    return halaqahForSantri(santri).some(item => item.id === target.id)
      || santri.halaqah === target.nama;
  }

  function programsForSantriHalaqah(santri, halaqah) {
    if (!santri || !halaqah) return [];
    const target = typeof halaqah === 'string' ? (findHalaqahById(halaqah) || findHalaqahByName(halaqah)) : halaqah;
    if (!target) return [];
    return activeProgramsForSantri(santri)
      .filter(program => santriHasHalaqah(santri, target, program));
  }

  function configureSantriPrograms(santri, programs, halaqahProgram, primaryProgram) {
    if (!santri) return;
    const active = normalizeProgramList(programs, primaryProgram || santri.level);
    const assignments = {};
    active.forEach(program => {
      const halaqah = resolveHalaqah(halaqahProgram && halaqahProgram[program]);
      if (halaqah) assignments[program] = halaqah.id;
    });
    const primary = active.includes(primaryProgram) ? primaryProgram : active[0];
    const primaryHalaqah = halaqahForProgramAssignment(assignments, primary);
    santri.programAktif = active;
    santri.halaqahProgram = assignments;
    santri.level = primary;
    santri.halaqah = primaryHalaqah ? primaryHalaqah.nama : '';
  }

  function halaqahForProgramAssignment(assignments, program) {
    return program ? resolveHalaqah(assignments[program]) : null;
  }

  function programSummaryForSantri(santri, separator) {
    return activeProgramsForSantri(santri).join(separator || ' · ');
  }

  function halaqahSummaryForSantri(santri, separator) {
    const joiner = separator || ' · ';
    return activeProgramsForSantri(santri).map(program => {
      const halaqah = halaqahForSantriProgram(santri, program);
      return halaqah ? program + ': ' + halaqah.nama : program + ': -';
    }).join(joiner);
  }

  // Halaqah lama menyimpan satu `ustadzId`/`ustadz`. Data baru boleh
  // menyimpan beberapa pengampu tanpa memaksa data lama dimigrasikan ulang.
  function ustadzIdsForHalaqah(halaqah) {
    if (!halaqah) return [];
    const ids = Array.isArray(halaqah.ustadzIds) ? halaqah.ustadzIds.slice() : [];
    if (halaqah.ustadzId) ids.unshift(halaqah.ustadzId);
    if (!ids.length && halaqah.ustadz) {
      const legacy = findUstadzByName(halaqah.ustadz);
      if (legacy) ids.push(legacy.id);
    }
    return [...new Set(ids)].filter(id => !!findUstadz(id));
  }

  function ustadzNamesForHalaqah(halaqah) {
    const byId = ustadzIdsForHalaqah(halaqah).map(id => findUstadz(id)?.nama).filter(Boolean);
    if (byId.length) return byId;
    const stored = Array.isArray(halaqah?.ustadzNames) ? halaqah.ustadzNames.filter(Boolean) : [];
    if (stored.length) return [...new Set(stored)];
    return halaqah?.ustadz ? [halaqah.ustadz] : [];
  }

  function halaqahHasUstadz(halaqah, ustadz) {
    if (!halaqah || !ustadz) return false;
    return ustadzIdsForHalaqah(halaqah).includes(ustadz.id)
      || halaqah.ustadzId === ustadz.id
      || halaqah.ustadz === ustadz.nama;
  }

  function findHalaqahForUstadz(ustadz) {
    if (!ustadz) return null;
    return db.halaqah.find(h => halaqahHasUstadz(h, ustadz))
      || db.halaqah.find(h => h.nama === ustadz.halaqah)
      || null;
  }

  // Pulihkan mapel yang masih dirujuk oleh penugasan ustadz jika daftar
  // talimMapel di settings sempat kosong/hilang setelah migrasi. Nama diambil
  // dari jurnal terkait bila ada, atau penanda ustadz pengampu agar mudah diedit.
  function recoverMissingTalimMapel(settings) {
    if (!settings || !Array.isArray(db.ustadz) || !db.ustadz.length) return;
    const existingIds = new Set(settings.talimMapel.map(item => item && item.id).filter(Boolean));
    const journalByMapelId = new Map();
    (db.jurnalTalim || []).forEach(journal => {
      if (journal && journal.mapelId && !journalByMapelId.has(journal.mapelId)) {
        journalByMapelId.set(journal.mapelId, journal);
      }
    });
    const teachersByMapelId = new Map();
    db.ustadz.forEach(ustadz => {
      const assignments = Array.isArray(ustadz && ustadz.talimMengajar) ? ustadz.talimMengajar : [];
      assignments.forEach(item => {
        if (!item || !item.mapelId) return;
        if (!teachersByMapelId.has(item.mapelId)) teachersByMapelId.set(item.mapelId, []);
        if (ustadz.nama) teachersByMapelId.get(item.mapelId).push(ustadz.nama);
      });
    });
    teachersByMapelId.forEach((teachers, mapelId) => {
      if (existingIds.has(mapelId)) return;
      const journal = journalByMapelId.get(mapelId);
      const fallbackName = teachers.length
        ? 'Mapel (' + teachers.slice(0, 2).join(', ') + (teachers.length > 2 ? ', …' : '') + ')'
        : mapelId;
      settings.talimMapel.push({
        id: mapelId,
        nama: (journal && journal.mapel) ? String(journal.mapel) : fallbackName,
        namaArab: (journal && journal.mapelArab) ? String(journal.mapelArab) : '',
        kitabNama: (journal && journal.judulKitab) ? String(journal.judulKitab) : '',
        kitabUrl: '',
        kitabSize: 0
      });
      existingIds.add(mapelId);
    });
  }

  function normalizeSettings() {
    const settings = db.settings || (db.settings = {});
    if (!Array.isArray(settings.tingkat) || !settings.tingkat.filter(Boolean).length) {
      settings.tingkat = DEFAULT_TINGKAT.slice();
    } else {
      settings.tingkat = settings.tingkat.filter(Boolean);
    }
    if (!settings.kelasPerTingkat || typeof settings.kelasPerTingkat !== 'object' || Array.isArray(settings.kelasPerTingkat)) {
      settings.kelasPerTingkat = defaultKelasPerTingkat();
    } else {
      settings.tingkat.forEach(name => {
        const values = settings.kelasPerTingkat[name];
        settings.kelasPerTingkat[name] = (Array.isArray(values) && values.length ? values : (DEFAULT_KELAS_PER_TINGKAT[name] || []))
          .map(String).map(v => v.trim()).filter(Boolean);
      });
    }
    if (!Array.isArray(settings.talimMapel)) settings.talimMapel = [];
    settings.talimMapel = settings.talimMapel.filter(item => item && item.id && item.nama)
      .map(item => ({
        id: item.id,
        nama: String(item.nama),
        namaArab: item.namaArab ? String(item.namaArab) : '',
        kitabNama: item.kitabNama ? String(item.kitabNama) : '',
        kitabUrl: item.kitabUrl ? String(item.kitabUrl) : '',
        kitabSize: Number(item.kitabSize) || 0
      }));
    recoverMissingTalimMapel(settings);
    if (!settings.talimMalam || typeof settings.talimMalam !== 'object' || Array.isArray(settings.talimMalam)) settings.talimMalam = {};
    settings.talimMalam.ustadzIds = Array.isArray(settings.talimMalam.ustadzIds) ? settings.talimMalam.ustadzIds.filter(Boolean) : [];
    settings.talimMalam.judulKitab = String(settings.talimMalam.judulKitab || '');
    settings.talimMalam.bab = String(settings.talimMalam.bab || '');
    // Murobbi / wali kelas per kelas: { "SD|5A": "ustadz_id" }. Kunci memakai
    // talimClassKey agar sama dengan penugasan Ta'lim dan filter raport.
    if (!settings.murobbiKelas || typeof settings.murobbiKelas !== 'object' || Array.isArray(settings.murobbiKelas)) {
      settings.murobbiKelas = {};
    }
    const murobbiMap = {};
    Object.keys(settings.murobbiKelas).forEach(key => {
      const id = String(settings.murobbiKelas[key] || '').trim();
      if (key && id) murobbiMap[key] = id;
    });
    settings.murobbiKelas = murobbiMap;
    if (!Array.isArray(settings.liburLembaga)) settings.liburLembaga = [];
    settings.liburLembaga = settings.liburLembaga.filter(item => item && item.tanggal);
    if (!settings.waReportContent || typeof settings.waReportContent !== 'object' || Array.isArray(settings.waReportContent)) {
      settings.waReportContent = { kehadiran: true, rincianSesi: true, hafalan: true, nilai: true, catatan: true };
    }
    const rawFeat = (settings.features && typeof settings.features === 'object' && !Array.isArray(settings.features)) ? settings.features : {};
    const normFeat = {};
    Object.keys(DEFAULT_FEATURES).forEach(k => {
      normFeat[k] = rawFeat[k] === undefined ? DEFAULT_FEATURES[k] : (rawFeat[k] === true || rawFeat[k] === 1 || rawFeat[k] === '1' || rawFeat[k] === 'true');
    });
    settings.features = normFeat;
    settings.sppNominal = Math.max(0, Number(settings.sppNominal ?? 100000) || 0);
    const due = parseInt(settings.sppJatuhTempo, 10);
    settings.sppJatuhTempo = (due >= 1 && due <= 28) ? due : 10;
    const rawSub = (settings.subscription && typeof settings.subscription === 'object') ? settings.subscription : {};
    const parsedGrace = parseInt(rawSub.graceDays, 10);
    const parsedNominal = Number(rawSub.nominal);
    settings.subscription = {
      status: rawSub.status === 'suspended' ? 'suspended' : 'active',
      billingDate: String(rawSub.billingDate || ''),
      validUntil: String(rawSub.validUntil || ''),
      graceDays: Number.isFinite(parsedGrace) ? Math.max(0, Math.min(30, parsedGrace)) : 7,
      nominal: Number.isFinite(parsedNominal) && parsedNominal > 0 ? Math.round(parsedNominal) : 0,
      note: String(rawSub.note || '')
    };
    settings.sesiHalaqah = normalizeSesiHalaqah(settings.sesiHalaqah);
    settings.raportModel = ['model1', 'model2', 'model3'].includes(settings.raportModel) ? settings.raportModel : 'model1';
    settings.raportPaper = String(settings.raportPaper || '').toUpperCase() === 'F4' ? 'F4' : 'A4';
    const rawRm = (settings.raportMargin && typeof settings.raportMargin === 'object') ? settings.raportMargin : {};
    const normMm = v => { const n = Number(v); return Number.isFinite(n) ? Math.max(2, Math.min(35, Math.round(n))) : 10; };
    settings.raportMargin = { top: normMm(rawRm.top), right: normMm(rawRm.right), bottom: normMm(rawRm.bottom), left: normMm(rawRm.left) };
    const normBool = (val, def = true) => (val === undefined || val === null ? def : (val === true || val === 1 || val === '1' || val === 'true'));
    settings.laporanSertakanKehadiran = normBool(settings.laporanSertakanKehadiran, true);
    settings.raportSertakanKehadiran = normBool(settings.raportSertakanKehadiran, true);
    settings.ujianMode = settings.ujianMode === 'khusus' ? 'khusus' : 'halaqah';
    settings.halaqahUjian = normalizeHalaqahUjian(settings.halaqahUjian);
    return settings;
  }

  function normalizeHalaqahUjian(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    return raw.filter(item => item && item.id && item.nama).map(item => {
      const id = String(item.id).trim();
      const nama = String(item.nama).trim();
      if (!id || !nama || seen.has(id)) return null;
      seen.add(id);
      const jenisUjian = ['Semua', 'Tahsin', 'Tahfidz'].includes(item.jenisUjian) ? item.jenisUjian : 'Semua';
      const ustadzIds = [...new Set((Array.isArray(item.ustadzIds) ? item.ustadzIds : []).map(String).filter(Boolean))];
      const santriIds = [...new Set((Array.isArray(item.santriIds) ? item.santriIds : []).map(String).filter(Boolean))];
      return {
        id,
        nama,
        namaArab: String(item.namaArab || '').trim(),
        jenisUjian,
        ustadzIds,
        santriIds,
        ruangan: String(item.ruangan || '').trim(),
        jadwal: String(item.jadwal || '').trim()
      };
    }).filter(Boolean);
  }

  function sppConfig() {
    normalizeSettings();
    return { nominal: db.settings.sppNominal, dueDay: db.settings.sppJatuhTempo };
  }
  function sppNominalFor(santri) {
    if (santri && santri.sppNominal !== undefined && santri.sppNominal !== null && santri.sppNominal !== '') {
      const n = Number(santri.sppNominal);
      if (!Number.isNaN(n) && n >= 0) return n;
    }
    return sppConfig().nominal;
  }
  function sppStatusSantri(santri, bulan) {
    const b = bulan || todayStr().slice(0, 7);
    const cfg = sppConfig();
    const nominal = sppNominalFor(santri);
    const dueDate = `${b}-${String(cfg.dueDay).padStart(2, '0')}`;
    const paidRec = santri ? (db.pembayaranSpp || []).find(p => p.santriId === santri.id && p.bulan === b) : null;
    let status = 'Belum Bayar';
    if (paidRec) status = 'Lunas';
    else if (nominal <= 0) status = 'Bebas';
    else if (todayStr() > dueDate) status = 'Jatuh Tempo';
    return { nominal, dueDay: cfg.dueDay, dueDate, paidRec, status };
  }
  function isoDaysDiff(a, b) {
    return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
  }
  function subscriptionNotice() {
    normalizeSettings();
    const sub = db.settings.subscription;
    if (!sub) return null;
    if (!sub.validUntil && !sub.billingDate && sub.status !== 'suspended') return null;
    const today = todayStr();
    const graceDays = Number.isFinite(Number(sub.graceDays)) ? Number(sub.graceDays) : 7;
    const suspendDate = sub.validUntil ? tambahHari(sub.validUntil, graceDays > 0 ? graceDays : 1) : '';
    const effectiveBillingDate = sub.billingDate || (sub.validUntil ? tambahHari(sub.validUntil, -7) : '');
    const daysLeft = sub.validUntil ? isoDaysDiff(sub.validUntil, today) : null;
    const daysToSuspend = suspendDate ? isoDaysDiff(suspendDate, today) : null;
    const isGrace = !!(sub.validUntil && today > sub.validUntil && (!suspendDate || today < suspendDate));
    const isAutoSuspended = sub.status === 'suspended' || !!(suspendDate && today >= suspendDate);
    const isBillingDue = !!(effectiveBillingDate && today >= effectiveBillingDate);
    return {
      status: sub.status,
      billingDate: sub.billingDate,
      effectiveBillingDate,
      validUntil: sub.validUntil,
      graceDays,
      suspendDate,
      nominal: sub.nominal || 0,
      note: sub.note || '',
      daysLeft,
      daysToSuspend,
      isBillingDue,
      isGrace,
      isAutoSuspended
    };
  }

  // Pengaturan Ta'lim Malam: ustadz pengampu + materi default untuk jurnal.
  function talimMalamSettings() {
    normalizeSettings();
    const value = db.settings.talimMalam;
    return {
      ustadzIds: value.ustadzIds.filter(id => db.ustadz.some(u => u.id === id)),
      judulKitab: value.judulKitab,
      bab: value.bab
    };
  }

  function educationSettings() {
    const settings = db.settings || {};
    const tingkat = Array.isArray(settings.tingkat) && settings.tingkat.length
      ? settings.tingkat.filter(Boolean)
      : DEFAULT_TINGKAT.slice();
    const source = settings.kelasPerTingkat && typeof settings.kelasPerTingkat === 'object'
      ? settings.kelasPerTingkat : DEFAULT_KELAS_PER_TINGKAT;
    const kelasPerTingkat = {};
    tingkat.forEach(name => {
      const values = Array.isArray(source[name]) && source[name].length ? source[name] : (DEFAULT_KELAS_PER_TINGKAT[name] || []);
      // Daftar bisa berada di luar urutan natural setelah admin menambah kelas
      // baru lewat Settings, jadi selalu diurutkan saat dibaca.
      kelasPerTingkat[name] = values.map(String).filter(Boolean).sort(naturalKelasSort);
    });
    return { tingkat, kelasPerTingkat };
  }

  function tingkatOptions() { return educationSettings().tingkat; }
  function kelasOptions(tingkat) { return educationSettings().kelasPerTingkat[tingkat] || []; }

  /* ---------------- CRUD tingkat & kelas (Settings) ----------------
     Nilai disimpan apa adanya di settings; normalisasi hanya ditegakkan di
     educationSettings() supaya perubahan admin langsung terlihat tanpa perlu
     memuat ulang. */

  function tingkatAda(nama) {
    const target = String(nama || '').trim();
    return !!target && tingkatOptions().includes(target);
  }

  function simpanTingkat(nama) {
    const value = String(nama || '').trim();
    if (!value) return { ok: false, msg: 'Nama tingkat wajib diisi.' };
    if (tingkatAda(value)) return { ok: false, msg: 'Tingkat "' + value + '" sudah ada.' };
    normalizeSettings();
    db.settings.tingkat.push(value);
    db.settings.kelasPerTingkat[value] = [];
    save();
    return { ok: true };
  }
  function hapusTingkat(nama) {
    normalizeSettings();
    db.settings.tingkat = db.settings.tingkat.filter(item => item !== nama);
    delete db.settings.kelasPerTingkat[nama];
    Object.keys(db.settings.murobbiKelas).forEach(key => {
      if (key.startsWith(nama + '|')) delete db.settings.murobbiKelas[key];
    });
    save();
    return { ok: true };
  }
  function simpanKelas(tingkat, kelas) {
    const t = String(tingkat || '').trim();
    const value = String(kelas || '').trim();
    if (!t) return { ok: false, msg: 'Pilih tingkat lebih dulu.' };
    if (!value) return { ok: false, msg: 'Nama kelas wajib diisi.' };
    normalizeSettings();
    const list = Array.isArray(db.settings.kelasPerTingkat[t]) ? db.settings.kelasPerTingkat[t] : [];
    if (list.map(String).some(item => item.toLowerCase() === value.toLowerCase())) {
      return { ok: false, msg: 'Kelas "' + value + '" sudah ada di ' + t + '.' };
    }
    list.push(value);
    db.settings.kelasPerTingkat[t] = list;
    save();
    return { ok: true };
  }
  function hapusKelas(tingkat, kelas) {
    normalizeSettings();
    const list = Array.isArray(db.settings.kelasPerTingkat[tingkat]) ? db.settings.kelasPerTingkat[tingkat] : [];
    db.settings.kelasPerTingkat[tingkat] = list.filter(item => item !== kelas);
    delete db.settings.murobbiKelas[talimClassKey(tingkat, kelas)];
    save();
    return { ok: true };
  }

  /* ---------------- Murobbi / wali kelas per kelas ---------------- */
  function murobbiKelasMap() {
    normalizeSettings();
    return db.settings.murobbiKelas || {};
  }
  function murobbiUntukKelas(tingkat, kelas) {
    const key = talimClassKey(tingkat, kelas);
    if (!key || key === '|') return null;
    const id = murobbiKelasMap()[key];
    return id ? (findUstadz(id) || null) : null;
  }
  function murobbiUntukSantri(santri) {
    if (!santri) return null;
    return murobbiUntukKelas(tingkatForSantri(santri), kelasForSantri(santri));
  }
  function isMurobbiUstadz(id) {
    if (!id) return false;
    return Object.values(murobbiKelasMap()).some(v => String(v) === String(id));
  }
  // Menu/halaman Raport hanya untuk murobbi (admin murni tanpa profil ustadz tetap boleh; wali selalu boleh).
  function raportMenuAllowed() {
    const s = getSession();
    if (!s) return false;
    if (s.role === 'wali') return true;
    const linkedId = s.refId && findUstadz(s.refId) ? String(s.refId) : '';
    if (!linkedId && (s.role === 'admin' || s.role === 'superuser')) return true;
    return !!linkedId && isMurobbiUstadz(linkedId);
  }
  function simpanMurobbiKelas(tingkat, kelas, ustadzId) {
    const t = String(tingkat || '').trim();
    const k = String(kelas || '').trim();
    if (!t || !k) return { ok: false, msg: 'Tingkat dan kelas wajib dipilih.' };
    normalizeSettings();
    const id = String(ustadzId || '').trim();
    const key = talimClassKey(t, k);
    if (!id) {
      delete db.settings.murobbiKelas[key];
    } else {
      if (!findUstadz(id)) return { ok: false, msg: 'Ustadz tidak ditemukan.' };
      db.settings.murobbiKelas[key] = id;
    }
    save();
    return { ok: true };
  }
  function hapusMurobbiKelas(tingkat, kelas) {
    normalizeSettings();
    delete db.settings.murobbiKelas[talimClassKey(tingkat, kelas)];
    save();
    return { ok: true };
  }

  // Semua kunci kelas yang pernah dipakai penugasan Ta'lim, supaya Settings
  // bisa memperingatkan sebelum kelas dihapus dan assignment jadi yatim.
  function talimAssignmentsKelasKeys() {
    const keys = [];
    db.ustadz.forEach(ustadz => {
      (Array.isArray(ustadz.talimMengajar) ? ustadz.talimMengajar : []).forEach(item => {
        (Array.isArray(item.kelasKeys) ? item.kelasKeys : []).forEach(key => keys.push(key));
      });
    });
    return keys;
  }
  function kelasDipakaiDiTalim(tingkat, kelas) {
    return talimAssignmentsKelasKeys().includes(talimClassKey(tingkat, kelas));
  }
  function jumlahSantriKelas(tingkat, kelas) {
    return db.santri.filter(s =>
      tingkatForSantri(s) === tingkat && kelasForSantri(s) === kelas).length;
  }

  function tingkatForSantri(santri) {
    if (!santri) return '';
    const available = tingkatOptions();
    if (available.includes(santri.tingkat)) return santri.tingkat;
    const legacy = String(santri.kelas || '').trim();
    if (legacy === 'TK Al-Qur\'an' || legacy === 'TK Alquran' || legacy === 'TKQ') return 'TPQ';
    return available.includes(legacy) ? legacy : '';
  }

  function kelasForSantri(santri) {
    if (!santri) return '';
    const stored = String(santri.kelas || '').trim();
    const legacyTingkat = tingkatOptions().includes(stored) || ['TK Al-Qur\'an', 'TK Alquran', 'TKQ'].includes(stored);
    return legacyTingkat ? '' : stored;
  }

  function normalizeSantriEducation(santri) {
    if (!santri) return santri;
    const tingkat = tingkatForSantri(santri);
    if (tingkat) santri.tingkat = tingkat;
    santri.kelas = kelasForSantri(santri);
    return santri;
  }

  function kelasLabel(tingkat, kelas) {
    return kelas ? `${tingkat || '-'} · Kelas ${kelas}` : `${tingkat || '-'} · Kelas belum diisi`;
  }

  function educationLabel(santri) {
    return kelasLabel(tingkatForSantri(santri), kelasForSantri(santri));
  }

  async function uploadKitab(file) {
    const token = localStorage.getItem(TOKEN_KEY);
    const fd = new FormData();
    fd.append('file', file);
    const headers = {};
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(API_BASE + '?action=upload_kitab', {
      method: 'POST',
      headers,
      body: fd
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const msg = (data && data.error) ? data.error : ('Gagal upload (HTTP ' + res.status + ')');
      throw new Error(msg);
    }
    return data;
  }

  function talimMapel() {
    return Array.isArray(db.settings?.talimMapel) ? db.settings.talimMapel.filter(mapel => mapel && mapel.id && mapel.nama) : [];
  }

  function findTalimMapel(id) { return talimMapel().find(mapel => mapel.id === id) || null; }
  function previewKajianMapelMigration({ fromTa, toTa, semester, mapelId }) {
    if (!fromTa || !toTa || !semester || !mapelId) throw new Error('Pilih tahun asal, tahun tujuan, semester, dan mapel.');
    if (fromTa === toTa) throw new Error('Tahun asal dan tujuan tidak boleh sama.');

    const source = (db.raport || []).filter(r =>
      r.tahunAjaran === fromTa &&
      r.semester === semester &&
      r.nilaiKajian &&
      r.nilaiKajian[mapelId]
    );
    const conflicts = source.filter(r => (db.raport || []).some(t =>
      t.santriId === r.santriId &&
      t.tahunAjaran === toTa &&
      t.semester === semester &&
      t.nilaiKajian &&
      t.nilaiKajian[mapelId]
    ));

    return {
      count: source.length,
      conflictCount: conflicts.length,
      conflicts: conflicts.map(r => findSantri(r.santriId)?.nama || r.santriId),
      sourceIds: source.map(r => r.id)
    };
  }

  async function migrateKajianMapel({ fromTa, toTa, semester, mapelId }) {
    const preview = previewKajianMapelMigration({ fromTa, toTa, semester, mapelId });
    if (!preview.count) throw new Error('Tidak ada nilai mapel yang ditemukan pada periode asal.');
    if (preview.conflictCount) throw new Error(`Ada ${preview.conflictCount} data tujuan yang sudah terisi. Proses dihentikan agar tidak menimpa nilai.`);

    const rollback = snapshot({ raport: db.raport || [], settings: db.settings || {} });
    try { localStorage.setItem('tahfidz_last_kajian_migration', JSON.stringify(rollback)); } catch (e) {}

    const mapel = findTalimMapel(mapelId);
    if (!mapel) throw new Error('Mapel Kajian tidak ditemukan.');

    const sourceRows = (db.raport || []).filter(r =>
      r.tahunAjaran === fromTa &&
      r.semester === semester &&
      r.nilaiKajian &&
      r.nilaiKajian[mapelId]
    );

    sourceRows.forEach(source => {
      const moved = source.nilaiKajian[mapelId];
      let target = (db.raport || []).find(r =>
        r.santriId === source.santriId &&
        r.tahunAjaran === toTa &&
        r.semester === semester
      );
      if (!target) {
        target = {
          id: uid('rp'),
          santriId: source.santriId,
          ustadzId: source.ustadzId || '',
          tahunAjaran: toTa,
          semester,
          sikap: source.sikap || 'Baik',
          catatan: source.catatan || '',
          rekomendasi: source.rekomendasi || '',
          nilaiKajian: {},
          _created: Date.now()
        };
        db.raport.push(target);
      }
      if (!target.nilaiKajian || typeof target.nilaiKajian !== 'object') target.nilaiKajian = {};
      target.nilaiKajian[mapelId] = snapshot(moved);
      target._created = Date.now();

      delete source.nilaiKajian[mapelId];
      source._created = Date.now();
      const hasOtherRaportData = !!(
        source.catatan || source.rekomendasi ||
        source.nilaiTahsin || source.nilaiTahfidz || Object.keys(source.nilaiKajian).length
      );
      if (!hasOtherRaportData) db.raport = (db.raport || []).filter(r => r.id !== source.id);
    });

    db.settings.tahunAjaran = toTa;
    db.settings.tahunAjaranList = Array.isArray(db.settings.tahunAjaranList)
      ? [...new Set([...db.settings.tahunAjaranList, fromTa, toTa])]
      : [fromTa, toTa];
    log(`Pindah nilai mapel ${mapel.nama}: ${fromTa} -> ${toTa}, ${semester}, ${preview.count} santri`);
    invalidateDerivedDataCaches();
    const saved = await save();
    if (!saved) throw new Error('Perpindahan gagal disimpan ke server.');
    return preview;
  }

  async function rollbackLastKajianMigration() {
    let rollback;
    try { rollback = JSON.parse(localStorage.getItem('tahfidz_last_kajian_migration') || 'null'); } catch (e) { rollback = null; }
    if (!rollback || !Array.isArray(rollback.raport)) throw new Error('Tidak ada riwayat perpindahan yang dapat dibatalkan.');

    db.raport = snapshot(rollback.raport);
    if (rollback.settings) {
      db.settings.tahunAjaran = rollback.settings.tahunAjaran;
      if (Array.isArray(rollback.settings.tahunAjaranList)) {
        db.settings.tahunAjaranList = snapshot(rollback.settings.tahunAjaranList);
      }
    }
    log('Batalkan perpindahan nilai mapel Kajian terakhir');
    invalidateDerivedDataCaches();
    const saved = await save();
    if (!saved) throw new Error('Rollback gagal disimpan ke server.');
    localStorage.removeItem('tahfidz_last_kajian_migration');
    return true;
  }
  function talimClassKey(tingkat, kelas) { return `${tingkat || ''}|${kelas || ''}`; }

  function talimClassFromKey(key) {
    const [tingkat, kelas] = String(key || '').split('|');
    return { tingkat: tingkat || '', kelas: kelas || '' };
  }

  function talimClassLabel(key) {
    const item = talimClassFromKey(key);
    return kelasLabel(item.tingkat, item.kelas);
  }

  function talimAssignmentsForUstadz(ustadz) {
    const assignments = Array.isArray(ustadz?.talimMengajar) ? ustadz.talimMengajar : [];
    return assignments.map(assignment => {
      const mapel = findTalimMapel(assignment.mapelId);
      const kelasKeys = Array.isArray(assignment.kelasKeys) ? assignment.kelasKeys.filter(Boolean) : [];
      return mapel ? { mapel, kelasKeys } : null;
    }).filter(Boolean);
  }

  function talimTeachersForSantriMapel(santri, mapelKey) {
    if (!mapelKey) return [];
    const classKey = santri ? talimClassKey(tingkatForSantri(santri), kelasForSantri(santri)) : '';
    const hasClass = !!(classKey && classKey !== '|');
    const targetName = (findTalimMapel(mapelKey)?.nama || String(mapelKey)).trim().toLowerCase();
    return (db.ustadz || []).filter(u =>
      talimAssignmentsForUstadz(u).some(a => {
        const mapelMatch = a.mapel.id === mapelKey || String(a.mapel.nama || '').trim().toLowerCase() === targetName;
        if (!mapelMatch) return false;
        return !hasClass || a.kelasKeys.includes(classKey);
      })
    );
  }

  function search(q) {
    const s = q.toLowerCase().trim();
    if (!s || s.length < 1) return { santri: [], wali: [], ustadz: [], halaqah: [], users: [], surah: [] };
    return {
      santri: db.santri.filter(x => (x.nama + ' ' + x.nis).toLowerCase().includes(s)),
      wali: db.wali.filter(x => x.nama.toLowerCase().includes(s)),
      ustadz: db.ustadz.filter(x => x.nama.toLowerCase().includes(s)),
      halaqah: db.halaqah.filter(x => x.nama.toLowerCase().includes(s)),
      users: db.users.filter(x => x.username.toLowerCase().includes(s)),
      surah: SURAHS.filter(x => x.latin.toLowerCase().includes(s) || x.arab.toLowerCase().includes(s)).slice(0, 10)
    };
  }

  /* Setoran bisa diinput dengan tanggal lama (bayar setoran tertinggal),
     sehingga tanggal terbesar belum tentu ayat terakhir. Patokan melanjutkan
     setoran adalah catatan yang paling baru DIINPUT, supaya ayat yang sudah
     disetor tidak terulang walaupun tanggalnya lebih lama. */
  function lastSetoran(a, b) {
    const byInput = (b._created || 0) - (a._created || 0);
    if (byInput !== 0) return byInput;
    return String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
  }

  function lastZiyadah(santriId) {
    const all = [
      ...db.ziyadahHafalan.filter(z => z.santriId === santriId),
      ...db.ziyadahBacaan.filter(z => z.santriId === santriId),
    ].sort(lastSetoran);
    return all[0] || null;
  }

  function lastHafalan(santriId) {
    const haf = db.ziyadahHafalan.filter(z => z.santriId === santriId).sort(lastSetoran);
    return haf[0] || null;
  }

  // Total hafalan dihitung dari halaman yang benar-benar penuh. Setoran yang
  // dipecah beberapa kali tetap dihitung satu halaman begitu seluruh ayatnya
  // tercakup; setoran sebagian belum menambah angka halaman.
  function totalHafalanSantri(santriId) {
    if (totalHafalanCache.has(santriId)) return totalHafalanCache.get(santriId);
    const records = getHafalanRecordsBySantri().get(santriId) || [];
    const cakupan = records.length ? cakupanHalaman(records) : null;
    if (!cakupan || !cakupan.merged.length) {
      totalHafalanCache.set(santriId, null);
      return null;
    }
    const ayahs = cakupan.merged.reduce((n, r) => n + (r[1] - r[0] + 1), 0);
    const pages = cakupan.full.size;
    const touched = [...cakupan.touched];
    const juzStart = pageToJuz(Math.min(...touched));
    const juzEnd = pageToJuz(Math.max(...touched));
    const result = {
      ayahs, pages, juzStart, juzEnd, juzRange: Math.max(1, juzEnd - juzStart + 1),
      fullPages: cakupan.full, partPages: cakupan.part
    };
    totalHafalanCache.set(santriId, result);
    return result;
  }

  // Murojaah memakai cara hitung halaman yang sama dengan ziyadah (memakai
  // cakupanHalaman), TAPI sengaja tidak ikut masuk total hafalan dan peta
  // hafalan. Nilainya juga tidak memengaruhi rata-rata nilai setoran.
  function totalMurojaahSantri(santriId, dari, sampai) {
    const key = santriId + '|' + (dari || '') + '|' + (sampai || '');
    if (murojaahTotals.has(key)) return murojaahTotals.get(key);
    const records = (db.murojaah || []).filter(r => r && r.santriId === santriId &&
      (!dari || String(r.tanggal || '') >= dari) &&
      (!sampai || String(r.tanggal || '') <= sampai));
    if (!records.length) {
      murojaahTotals.set(key, null);
      return null;
    }
    const cakupan = cakupanHalaman(records);
    const ayahs = cakupan.merged.reduce((n, r) => n + (r[1] - r[0] + 1), 0);
    const touched = [...cakupan.touched];
    const juzStart = touched.length ? pageToJuz(Math.min(...touched)) : 1;
    const juzEnd = touched.length ? pageToJuz(Math.max(...touched)) : 1;
    const nilaiList = records
      .map(r => Number(r.nilai))
      .filter(n => Number.isFinite(n) && n > 0);
    const result = {
      ayahs, pages: cakupan.full.size, juzStart, juzEnd,
      juzRange: Math.max(1, juzEnd - juzStart + 1),
      fullPages: cakupan.full, partPages: cakupan.part,
      setoran: records.length,
      nilaiRata: nilaiList.length
        ? Math.round(nilaiList.reduce((a, b) => a + b, 0) / nilaiList.length) : null,
      terakhir: records.slice().sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')))[0]
    };
    murojaahTotals.set(key, result);
    return result;
  }

  function avgNilai(santriId) {
    const records = getGradeRecordsBySantri().get(santriId) || [];
    if (!records.length) return 0;
    return Math.round(records.reduce((total, record) => total + record.nilai, 0) / records.length);
  }

  function kehadiranBulan(santriId, bulan) {
    return dedupeKehadiran((getAttendanceBySantri().get(santriId) || []).filter(k => k && String(k.tanggal || '').startsWith(bulan)));
  }

  function kehadiranRentang(santriId, dari, sampai) {
    return dedupeKehadiran((getAttendanceBySantri().get(santriId) || []).filter(k => padaRentang(k.tanggal, dari, sampai)));
  }

  // Laporan memakai rentang tanggal (bukan bulan tetap), jadi tiga helper
  // berikut menyaring catatan apa pun yang jatuh di antara dari–sampai.
  function padaRentang(tanggal, dari, sampai) {
    return !!tanggal && tanggal >= dari && tanggal <= sampai;
  }

  // Setoran hafalan pertama & terakhir dalam periode (urut waktu, bukan urutan
  // input), supaya "Setoran Awal/Akhir" di laporan sesuai bacaan sang santri.
  function setoranRentang(santriId, dari, sampai) {
    const records = [
      ...(getHafalanRecordsBySantri().get(santriId) || []).filter(r => padaRentang(r.tanggal, dari, sampai))
    ].sort(lastSetoran);
    if (!records.length) return null;
    return { awal: records[records.length - 1], akhir: records[0], jumlah: records.length };
  }

  // Tampilan juz hafalan yang mengantisipasi urutan 30→29→…→26→1→2→…→25.
  // Jika rentang melintasi batas 30→1 (mis. juz 26-30 dan 1-4), tampilkan
  // sebagai "Juz 26–30 dan 1–4", bukan "Juz 1–30".
  function juzHafalanDisplay(santriId) {
    const records = getHafalanRecordsBySantri().get(santriId) || [];
    if (!records.length) return null;
    const ranges = records.map(r => {
      const h = computeHafalan(r.sAwal, r.aAwal, r.sAkhir, r.aAkhir);
      return h ? [h.juzStart, h.juzEnd] : null;
    }).filter(Boolean);
    if (!ranges.length) return null;
    const juzOrder = [30, 29, 28, 27, 26, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25];
    ranges.sort((a, b) => juzOrder.indexOf(a[0]) - juzOrder.indexOf(b[0]));
    const merged = [];
    ranges.forEach(r => {
      const last = merged[merged.length - 1];
      const crossesBoundary = last && last[1] === 30 && r[0] === 1;
      if (last && !crossesBoundary && r[0] <= last[1] + 1) {
        last[1] = Math.max(last[1], r[1]);
      } else {
        merged.push([r[0], r[1]]);
      }
    });
    return merged.map(([s, e]) => {
      if (s === e) return 'Juz ' + s;
      if (s >= 26 && e <= 25) return 'Juz ' + s + '–30 dan 1–' + e;
      return 'Juz ' + s + '–' + e;
    }).join(', ');
  }

  function avgNilaiRentang(santriId, dari, sampai) {
    const records = (getGradeRecordsBySantri().get(santriId) || [])
      .filter(record => padaRentang(record.tanggal, dari, sampai));
    if (!records.length) return 0;
    return Math.round(records.reduce((total, record) => total + record.nilai, 0) / records.length);
  }

  /* ---------- Absensi ustadz ----------
     Satu halaqah boleh diampu lebih dari satu ustadz, sehingga absensi ustadz
     dan absensi santrinya disimpan terpisah dan tidak saling menimpa. */
  function absensiUstadzOf(ustadzId, tanggal, sesi) {
    const rec = absensiUstadzRow(ustadzId, tanggal, sesi);
    if (!rec) return null;
    // Buang record yang tidak konsisten: id cocok tapi nama tidak (data
    // tertukar/tertinggal dari versi lama). Tanpa ini banner "tersimpan"
    // milik ustadz lain bisa muncul saat ustadz ini belum absen.
    const u = findUstadz(ustadzId);
    if (u && rec.ustadz && rec.ustadz !== u.nama) return null;
    return rec;
  }

  // Baris mentah per (ustadz, tanggal, sesi) tanpa cek nama. Dipakai saat
  // menyimpan supaya baris rusak yang sama persis ditimpa (memperbaiki
  // unique index) alih-alih membuat baris kedua yang ditolak database.
  function absensiUstadzRow(ustadzId, tanggal, sesi) {
    if (!ustadzId) return null;
    return db.absensiUstadz.find(a => a.ustadzId === ustadzId && a.tanggal === tanggal && a.sesi === sesi) || null;
  }

  function absensiUstadzTanggal(ustadzId, tanggal) {
    if (!ustadzId) return [];
    return db.absensiUstadz.filter(a => a.ustadzId === ustadzId && a.tanggal === tanggal);
  }

  function absensiUstadzBulan(ustadzId, bulan) {
    if (!ustadzId) return [];
    return db.absensiUstadz.filter(a => a.ustadzId === ustadzId && String(a.tanggal || '').startsWith(bulan));
  }

  /** Catat/koreksi absensi ustadz untuk satu sesi. Satu ustadz hanya punya
   * satu catatan per (tanggal, sesi) sehingga koreksi memperbarui baris yang
   * sama, bukan membuat baris baru. */
  async function simpanAbsensiUstadz(ustadzId, sesi, status, catatan, tanggal) {
    const ustadz = findUstadz(ustadzId);
    if (!ustadz || !status) return false;
    const t = tanggal || todayStr();
    // Pakai baris mentah: record lama yang tidak konsisten akan dikoreksi di
    // tempat, bukan menggandakan baris (unique index akan menolaknya).
    const existing = absensiUstadzRow(ustadzId, t, sesi);
    const halaqah = findHalaqahForUstadz(ustadz);
    const record = {
      id: existing ? existing.id : uid('au'),
      ustadzId,
      ustadz: ustadz.nama || '',
      halaqahId: halaqah ? halaqah.id : '',
      halaqah: halaqah ? halaqah.nama : (ustadz.halaqah || ''),
      tanggal: t,
      sesi,
      status,
      waktu: existing ? (existing.waktu || nowISO()) : nowISO(),
      catatan: catatan === undefined ? (existing ? (existing.catatan || '') : '') : catatan
    };
    db.absensiUstadz = db.absensiUstadz.filter(a => a.id !== record.id);
    db.absensiUstadz.push(record);
    return save();
  }

  // Meliburkan halaqah untuk satu atau beberapa sesi karena ada kegiatan / acara.
  // Ustadz dicatat Libur di absensiUstadz, dan semua santri aktif di halaqah ini
  // dicatat Libur di kehadiran santri agar tidak dihitung Alfa.
  async function liburkanHalaqah(ustadzId, sesiList, halaqahNama, catatan, tanggal) {
    const t = tanggal || todayStr();
    const ustadz = findUstadz(ustadzId);
    if (!ustadz) return false;
    const sesiArr = (Array.isArray(sesiList) ? sesiList : [sesiList]).filter(Boolean);
    if (!sesiArr.length) return false;

    const halaqah = halaqahNama ? findHalaqahByName(halaqahNama) : findHalaqahForUstadz(ustadz);
    const halaqahId = halaqah ? halaqah.id : '';
    const hNama = halaqah ? halaqah.nama : (ustadz.halaqah || halaqahNama || '');
    const alasan = catatan || 'Ada kegiatan / Libur';

    // Santri di halaqah ini
    const santriList = db.santri.filter(s =>
      s.status !== 'Nonaktif' && (halaqah ? santriHasHalaqah(s, halaqah) : (!hNama || santriHasHalaqah(s, hNama)))
    );

    sesiArr.forEach(sesi => {
      // 1. Catat absensi ustadz status Libur
      const existingAU = absensiUstadzRow(ustadzId, t, sesi);
      const auRecord = {
        id: existingAU ? existingAU.id : uid('au'),
        ustadzId,
        ustadz: ustadz.nama || '',
        halaqahId,
        halaqah: hNama,
        tanggal: t,
        sesi,
        status: 'Libur',
        waktu: nowISO(),
        catatan: alasan
      };
      db.absensiUstadz = db.absensiUstadz.filter(a => a.id !== auRecord.id);
      db.absensiUstadz.push(auRecord);

      // 2. Catat kehadiran seluruh santri di halaqah ini sebagai 'Libur'
      santriList.forEach(s => {
        const existingK = db.kehadiran.find(k =>
          k.santriId === s.id && k.tanggal === t && k.sesi === sesi && (k.ustadzId || '') === ustadzId
        );
        const kRecord = {
          id: existingK ? existingK.id : uid('k'),
          santriId: s.id,
          halaqahId: halaqahId || (existingK ? existingK.halaqahId : ''),
          ustadzId,
          tanggal: t,
          sesi,
          status: 'Libur',
          _created: existingK ? (existingK._created || Date.now()) : Date.now()
        };
        db.kehadiran = db.kehadiran.filter(k => k.id !== kRecord.id);
        db.kehadiran.push(kRecord);
      });
    });

    log('Meliburkan halaqah ' + (hNama || ustadz.nama) + ' (' + sesiArr.join(', ') + '): ' + alasan);
    return save();
  }

  // Batalkan status libur untuk satu atau beberapa sesi agar halaqah dapat diabsen kembali.
  async function batalkanLiburHalaqah(ustadzId, sesiList, halaqahNama, tanggal) {
    const t = tanggal || todayStr();
    const ustadz = findUstadz(ustadzId);
    if (!ustadz) return false;
    const sesiArr = (Array.isArray(sesiList) ? sesiList : [sesiList]).filter(Boolean);
    if (!sesiArr.length) return false;

    const halaqah = halaqahNama ? findHalaqahByName(halaqahNama) : findHalaqahForUstadz(ustadz);
    const hNama = halaqah ? halaqah.nama : (ustadz.halaqah || halaqahNama || '');
    const santriList = db.santri.filter(s =>
      halaqah ? santriHasHalaqah(s, halaqah) : (!hNama || santriHasHalaqah(s, hNama))
    );

    sesiArr.forEach(sesi => {
      // Hapus absensi ustadz status Libur
      db.absensiUstadz = db.absensiUstadz.filter(a =>
        !(a.ustadzId === ustadzId && a.tanggal === t && a.sesi === sesi && a.status === 'Libur')
      );

      // Hapus absensi santri status Libur untuk ustadz ini
      db.kehadiran = db.kehadiran.filter(k =>
        !(k.tanggal === t && k.sesi === sesi && (k.ustadzId || '') === ustadzId && santriList.some(s => s.id === k.santriId) && k.status === 'Libur')
      );
    });

    log('Membatalkan libur halaqah ' + (hNama || ustadz.nama) + ' (' + sesiArr.join(', ') + ')');
    return save();
  }

  // ─── Libur Lembaga ────────────────────────────────────────────────────────
  function getLiburLembaga() {
    normalizeSettings();
    return (db.settings.liburLembaga || []).slice().sort((a, b) =>
      String(a.tanggal).localeCompare(String(b.tanggal))
    );
  }

  function isLiburLembaga(tanggal) {
    const t = tanggal || todayStr();
    return (db.settings.liburLembaga || []).some(item => item.tanggal === t);
  }

  function getLiburLembagaInfo(tanggal) {
    const t = tanggal || todayStr();
    return (db.settings.liburLembaga || []).find(item => item.tanggal === t) || null;
  }

  async function tambahLiburLembaga(tanggal, keterangan, sesiList) {
    if (!tanggal) return false;
    normalizeSettings();
    if (!db.settings.liburLembaga) db.settings.liburLembaga = [];
    db.settings.liburLembaga = db.settings.liburLembaga.filter(item => item.tanggal !== tanggal);
    db.settings.liburLembaga.push({
      tanggal,
      keterangan: keterangan || 'Libur Lembaga',
      sesi: Array.isArray(sesiList) && sesiList.length ? sesiList : 'semua'
    });
    log('Tambah libur lembaga ' + tanggal + ': ' + (keterangan || 'Libur Lembaga'));
    return save();
  }

  async function hapusLiburLembaga(tanggal) {
    if (!tanggal) return false;
    normalizeSettings();
    if (!db.settings.liburLembaga) db.settings.liburLembaga = [];
    db.settings.liburLembaga = db.settings.liburLembaga.filter(item => item.tanggal !== tanggal);
    log('Hapus libur lembaga ' + tanggal);
    return save();
  }

  async function terapkanLiburLembaga(tanggal) {
    const t = tanggal || todayStr();
    const info = getLiburLembagaInfo(t);
    const SESI_ALL = sesiList();
    const sesiArr = (info && info.sesi !== 'semua' && Array.isArray(info.sesi)) ? info.sesi : SESI_ALL;
    const alasan = (info && info.keterangan) ? info.keterangan : 'Libur Lembaga';

    for (const halaqah of db.halaqah) {
      const ustadzIds = ustadzIdsForHalaqah(halaqah);
      const uid_h = ustadzIds[0];
      if (!uid_h) continue;
      await liburkanHalaqah(uid_h, sesiArr, halaqah.nama, alasan, t);
    }

    // Beri tahu seluruh ustadz agar mereka tidak mengabsen sendiri.
    if (db.settings.notifActive) {
      db.ustadz.forEach(u => {
        const user = db.users.find(x => x.role === 'ustadz' && x.refId === u.id);
        if (!user) return;
        const pesan = 'Libur Lembaga ' + todayLocal(new Date(t + 'T00:00:00')) + ': ' + alasan +
          ' (sesi: ' + sesiArr.join(', ') + '). Halaqah tidak perlu diabsen.';
        if (!db.notifikasi.some(n => n.userId === user.id && n.pesan === pesan)) {
          addNotif(user.id, 'ustadz', pesan);
        }
      });
    }

    log('Terapkan libur lembaga ' + t + ': ' + alasan);
    return save();
  }

  function halaqahLiburInfo(halaqahRef, tanggal, sesi, ustadzId) {
    const t = tanggal || todayStr();
    const h = resolveHalaqah(halaqahRef);
    const hName = h ? h.nama : String(halaqahRef || '');
    const uIds = h ? ustadzIdsForHalaqah(h) : (ustadzId ? [ustadzId] : []);

    const au = db.absensiUstadz.find(a =>
      a.tanggal === t && a.sesi === sesi && a.status === 'Libur' &&
      ((uIds.length && uIds.includes(a.ustadzId)) || (hName && a.halaqah === hName) || (ustadzId && a.ustadzId === ustadzId))
    );
    if (au) return { isLibur: true, catatan: au.catatan || 'Ada kegiatan / Libur', ustadz: au.ustadz || '', record: au };
    return null;
  }

  /* ---------- Rekap absensi ---------- */
  // Satu halaqah boleh diampu lebih dari satu ustadz sehingga satu sesi dapat
  // memuat lebih dari satu catatan untuk Santri yang sama. Rekap tetap memakai
  // satu status per sesi: catatan paling baru yang dihitung, sehingga koreksi
  // terakhir tampil sekali dan angka rekap tidak pernah dobel.
  function dedupeKehadiran(records) {
    const latest = {};
    (records || []).forEach(k => {
      const key = [k.santriId, k.tanggal, k.sesi || 'Subuh'].join('|');
      const prev = latest[key];
      if (!prev || (k._created || 0) >= (prev._created || 0)) latest[key] = k;
    });
    return Object.keys(latest).sort().map(key => latest[key]);
  }

  /* ---------- Rekap kehadiran (totalan per periode) ----------
     Alfa hanya dihitung dari catatan berstatus "Alfa" yang dipilih guru/ustadz,
     bukan otomatis dari slot yang belum diabsen. */
  const SESI_REKAP = ['Subuh', 'Ashar', 'Maghrib', 'Isya'];

  // Daftar tanggal inklusif. String YYYY-MM-DD bisa dibandingkan leksikografis
  // sama dengan urutan kronologis.
  function tanggalRange(dari, sampai) {
    if (!dari || !sampai || sampai < dari) return [];
    const list = [];
    let cursor = dari;
    while (cursor <= sampai && list.length <= 366) {
      list.push(cursor);
      const next = new Date(cursor + 'T12:00:00');
      next.setDate(next.getDate() + 1);
      cursor = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
    }
    return list;
  }

  function tambahHari(iso, jumlah) {
    const date = new Date(iso + 'T12:00:00');
    date.setDate(date.getDate() + jumlah);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function kosongkanAngka(status) {
    return { Hadir: 0, Izin: 0, Sakit: 0, Libur: 0, Alfa: 0, ...status };
  }

  function rekapKehadiranOrang(records, days, slotPerHari, sesiListArg) {
    const activeSesi = sesiListArg && sesiListArg.length ? sesiListArg : sesiList();
    const fallbackSesi = defaultSesi();
    const total = kosongkanAngka();
    activeSesi.forEach(sesi => { total[sesi] = 0; });
    const perSesi = {};
    activeSesi.forEach(sesi => { perSesi[sesi] = kosongkanAngka(); });

    const daysSet = new Set(days);
    (records || []).forEach(r => {
      if (!daysSet.has(r.tanggal)) return;
      const sesi = r.sesi || fallbackSesi;
      if (!activeSesi.includes(sesi)) return;
      perSesi[sesi][r.status] = (perSesi[sesi][r.status] || 0) + 1;
      total[r.status] = (total[r.status] || 0) + 1;
      total[sesi] += 1;
    });

    const recordedEfektif = (total.Hadir || 0) + (total.Izin || 0) + (total.Sakit || 0) + (total.Alfa || 0);
    total.slot = recordedEfektif + (total.Libur || 0);
    total.slotEfektif = recordedEfektif;
    total.persen = total.slotEfektif > 0 ? Math.round((total.Hadir / total.slotEfektif) * 100) : 0;
    return { total, perSesi };
  }

  function rekapKehadiranSantri(santriId, dari, sampai, sesiArg) {
    const list = sesiArg && sesiArg.length ? sesiArg : sesiList();
    const allDays = tanggalRange(dari, sampai);
    const records = dedupeKehadiran(db.kehadiran.filter(k => k.santriId === santriId && allDays.includes(k.tanggal)));
    return rekapKehadiranOrang(records, allDays, list, list);
  }
  function _oldRekapKehadiranSantri(santriId, dari, sampai, sesiArg) {
    return rekapKehadiranSantri(santriId, dari, sampai, sesiArg);
  }

  function rekapKehadiranUstadz(ustadzId, dari, sampai, sesiArg) {
    const list = sesiArg && sesiArg.length ? sesiArg : sesiList();
    const allDays = tanggalRange(dari, sampai);
    const records = dedupeAbsensiUstadz(db.absensiUstadz.filter(a => a.ustadzId === ustadzId && allDays.includes(a.tanggal)));
    return rekapKehadiranOrang(records, allDays, list, list);
  }
  function _oldRekapKehadiranUstadz(ustadzId, dari, sampai, sesiArg) {
    return rekapKehadiranUstadz(ustadzId, dari, sampai, sesiArg);
  }

  function dedupeAbsensiUstadz(records) {
    const latest = {};
    const fallbackSesi = defaultSesi();
    (records || []).forEach(a => {
      const key = [a.ustadzId, a.tanggal, a.sesi || fallbackSesi].join('|');
      const prev = latest[key];
      if (!prev || (a._created || 0) >= (prev._created || 0)) latest[key] = a;
    });
    return Object.keys(latest).sort().map(key => latest[key]);
  }

  function addNotif(userId, tipe, pesan, persist = true) {
    const item = { id: uid('n'), userId, tipe, pesan, tanggal: nowISO(), read: false };
    db.notifikasi.unshift(item);
    if (persist) save();
    try {
      const sess = getSession();
      if (sess && sess.userId === userId && typeof PWA !== 'undefined' && PWA.sendNotification) {
        PWA.sendNotification('Tahfidzku', {
          body: pesan,
          tag: 'notif-' + item.id,
          data: './index.html#' + (sess.role + '_notif')
        });
      }
    } catch (e) {}
  }
  function notifFor(userId) { return db.notifikasi.filter(n => n.userId === userId); }
  function clearNotifs(userId) {
    db.notifikasi = db.notifikasi.filter(n => n.userId !== userId);
    save();
  }

  /* ---------- Cek setoran terlewat ----------
     Aturan: tiap santri wajib setoran 1x per hari kerja (Senin-Jumat).
     Jika pada hari berikutnya santri belum setoran di hari kerja tsb,
     notifikasi dikirim ke akun wali (ortu) & ustadz pengampu halaqah.
     Agar tidak duplikat, pasangan (santriId|tanggal) disimpan di db.setoranNotif. */
  function isHariKerja(d) { const h = d.getDay(); return h >= 1 && h <= 5; } // 1=Sen, 5=Jum

  function todayLocal(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function checkSetoranTerlewat() {
    if (!hasFeature('notifikasi') || !db.settings.notifActive) return;
    const today = todayStr();
    if (!db.setoranNotif) db.setoranNotif = [];
    const key = (sid, tgl) => sid + '\u0000' + tgl;
    const checkedDays = new Set(db.setoranNotif.map(x => key(x.santriId, x.tanggal)));
    if (!missedSetoranDays) {
      missedSetoranDays = new Set();
      [db.ziyadahHafalan, db.ziyadahBacaan, db.tahsin].forEach(records => {
        (records || []).forEach(record => missedSetoranDays.add(key(record.santriId, record.tanggal)));
      });
    }
    if (!missedAttendanceDays) {
      missedAttendanceDays = new Map();
      (db.kehadiran || []).forEach(record => {
        const attendanceKey = key(record.santriId, record.tanggal);
        const state = missedAttendanceDays.get(attendanceKey) || { count: 0, excused: true };
        state.count++;
        state.excused = state.excused && (record.status === 'Sakit' || record.status === 'Izin' || record.status === 'Libur');
        missedAttendanceDays.set(attendanceKey, state);
      });
    }
    if (!notificationKeysCache) notificationKeysCache = new Set((db.notifikasi || []).map(n => n.userId + '\u0000' + n.pesan));
    const setoranDays = missedSetoranDays;
    const attendanceDays = missedAttendanceDays;
    const notificationKeys = notificationKeysCache;
    const waliUsers = new Map(db.users.filter(u => u.role === 'wali').map(user => [user.refId, user]));
    const ustadzUsers = new Map(db.users.filter(u => u.role === 'ustadz').map(user => [user.refId, user]));
    const maxNotif = db.settings.notifMaxPerDay || 3;
    let notifCount = 0;
    let changed = false;

    db.santri.filter(s => s.status === 'Aktif').forEach(s => {
      const kemarin = new Date(); kemarin.setDate(kemarin.getDate() - 1);
      const mulai = new Date(kemarin); mulai.setDate(mulai.getDate() - 6);
      const cek = new Date(mulai);
      while (cek <= kemarin) {
        // Tanggal libur lembaga tidak dihitung sebagai hari setoran.
        if (isHariKerja(cek) && !isLiburLembaga(todayLocal(cek))) {
          const tgl = todayLocal(cek);
          const dayKey = key(s.id, tgl);
          if (!checkedDays.has(dayKey) && notifCount < maxNotif) {
            const adaSetoran = setoranDays.has(dayKey);
            const dayAbs = attendanceDays.get(dayKey);
            const isAbsenSakitIzin = !!(dayAbs && dayAbs.count > 0 && dayAbs.excused);
            if (!adaSetoran && !isAbsenSakitIzin) {
              const wUser = db.settings.notifWali && waliUsers.get(s.waliId);
              const halaqahSantri = halaqahForSantri(s);
              const ustadzPengampu = db.ustadz.filter(u => halaqahSantri.some(h => halaqahHasUstadz(h, u)));
              const uUsers = db.settings.notifUstadz
                ? ustadzPengampu.map(u => ustadzUsers.get(u.id)).filter(Boolean)
                : [];
              const tglTxt = UI.fmtDate(tgl);
              const pesan = s.nama + ' belum setoran pada ' + tglTxt + '. Mohon dampingi anak untuk setoran.';
              const pesanU = s.nama + ' belum setoran pada ' + tglTxt + '.';
              const waliKey = wUser && (wUser.id + '\u0000' + pesan);
              if (wUser && !notificationKeys.has(waliKey)) {
                addNotif(wUser.id, 'wali', pesan, false);
                notificationKeys.add(waliKey);
                notifCount++;
                changed = true;
              }
              uUsers.forEach(uUser => {
                const ustadzKey = uUser.id + '\u0000' + pesanU;
                if (notifCount < maxNotif && !notificationKeys.has(ustadzKey)) {
                  addNotif(uUser.id, 'ustadz', pesanU, false);
                  notificationKeys.add(ustadzKey);
                  notifCount++;
                  changed = true;
                }
              });
              if (!checkedDays.has(dayKey)) {
                db.setoranNotif.push({ santriId: s.id, tanggal: tgl });
                checkedDays.add(dayKey);
                changed = true;
              }
            }
          }
        }
        cek.setDate(cek.getDate() + 1);
      }
    });
    if (changed) save();
  }

  function raportFor(santriId, tahunAjaran, semester) {
    return (db.raport || [])
      .filter(r => r && r.santriId === santriId && (!tahunAjaran || r.tahunAjaran === tahunAjaran) && (!semester || r.semester === semester))
      .slice()
      .sort((a, b) => (b._created || 0) - (a._created || 0))[0] || null;
  }

  function ujianMode() {
    normalizeSettings();
    return db.settings.ujianMode === 'khusus' ? 'khusus' : 'halaqah';
  }

  function halaqahUjianList() {
    normalizeSettings();
    return db.settings.halaqahUjian || [];
  }

  function findHalaqahUjian(id) {
    if (!id) return null;
    return halaqahUjianList().find(h => h.id === id) || null;
  }

  function santriHasTahsin(santri) {
    if (!santri) return false;
    if (santriHasProgram(santri, 'Tahsin')) return true;
    if (halaqahForSantri(santri).some(h => h && h.level === 'Tahsin')) return true;
    return (db.tahsin || []).some(t => t && t.santriId === santri.id);
  }

  function defaultUjianJenisForHalaqah(h) {
    if (!h) return 'Semua';
    const members = (db.santri || []).filter(s => s && s.status !== 'Nonaktif' && santriHasHalaqah(s, h));
    const hasTahsin = h.level === 'Tahsin' || members.some(s => santriHasTahsin(s));
    const hasTahfidz = (h.level === 'Ziyadah' || h.level === 'Mutqin')
      || members.some(s => santriHasHalaqah(s, h, 'Ziyadah') || santriHasHalaqah(s, h, 'Mutqin'));
    if (hasTahsin && hasTahfidz) return 'Semua';
    if (hasTahsin) return 'Tahsin';
    if (hasTahfidz) return 'Tahfidz';
    return h.level === 'Tahsin' ? 'Tahsin' : 'Tahfidz';
  }

  function ujianHalaqahs(opts = {}) {
    const mode = ujianMode();
    const ustadzId = opts && opts.ustadzId ? String(opts.ustadzId) : '';
    const activeSantriIds = new Set((db.santri || []).filter(s => s && s.status !== 'Nonaktif').map(s => s.id));
    let list;
    if (mode === 'khusus') {
      list = halaqahUjianList().map(hu => ({
        id: hu.id,
        nama: hu.nama,
        namaArab: hu.namaArab || '',
        jenisUjian: hu.jenisUjian || 'Semua',
        ustadzIds: (hu.ustadzIds || []).filter(id => !!findUstadz(id)),
        santriIds: (hu.santriIds || []).filter(id => activeSantriIds.has(id)),
        ruangan: hu.ruangan || '',
        jadwal: hu.jadwal || '',
        isReguler: false
      }));
    } else {
      list = (db.halaqah || []).map(h => ({
        id: h.id,
        nama: h.nama,
        namaArab: h.namaArab || '',
        jenisUjian: defaultUjianJenisForHalaqah(h),
        ustadzIds: ustadzIdsForHalaqah(h),
        santriIds: (db.santri || []).filter(s => s && s.status !== 'Nonaktif' && santriHasHalaqah(s, h)).map(s => s.id),
        ruangan: h.ruangan || '',
        jadwal: [h.hari, h.jam].filter(Boolean).join(' · '),
        isReguler: true
      }));
    }
    if (ustadzId) {
      const u = findUstadz(ustadzId);
      list = list.filter(item => item.ustadzIds.includes(ustadzId) || (item.isReguler && u && halaqahHasUstadz(findHalaqahById(item.id), u)));
    }
    return list;
  }

  function ujianSantriForHalaqah(hu) {
    if (!hu) return [];
    const idSet = new Set(hu.santriIds || []);
    return (db.santri || [])
      .filter(s => s && s.status !== 'Nonaktif' && idSet.has(s.id))
      .slice()
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }

  function ujianUnassignedSantri() {
    if (ujianMode() !== 'khusus') return [];
    const assigned = new Set();
    halaqahUjianList().forEach(hu => (hu.santriIds || []).forEach(id => assigned.add(id)));
    return (db.santri || [])
      .filter(s => s && s.status !== 'Nonaktif' && !assigned.has(s.id))
      .slice()
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }

  function ujianHalaqahsForSantri(santri) {
    if (!santri) return [];
    return ujianHalaqahs().filter(hu => hu.santriIds.includes(santri.id));
  }

  function normalizeUjianEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const num = Number(raw.nilai);
    const nilai = (raw.nilai !== '' && raw.nilai !== null && raw.nilai !== undefined && Number.isFinite(num) && num > 0)
      ? Math.max(0, Math.min(100, Math.round(num)))
      : 0;
    const materi = String(raw.materi || '').trim();
    const materiArab = String(raw.materiArab || '').trim();
    const kesalahan = String(raw.kesalahan || '').trim();
    const kesalahanArab = String(raw.kesalahanArab || '').trim();
    const catatan = String(raw.catatan || '').trim();
    if (!nilai && !materi && !materiArab && !kesalahan && !kesalahanArab && !catatan) return null;
    return {
      nilai,
      materi,
      materiArab,
      kesalahan,
      kesalahanArab,
      catatan,
      pengujiId: String(raw.pengujiId || ''),
      pengujiNama: String(raw.pengujiNama || ''),
      halaqahUjianId: String(raw.halaqahUjianId || ''),
      halaqahUjianNama: String(raw.halaqahUjianNama || ''),
      tanggal: String(raw.tanggal || ''),
      updatedAt: Number(raw.updatedAt) || 0
    };
  }

  function ujianNilaiFor(santriId, tahunAjaran, semester) {
    const rp = raportFor(santriId, tahunAjaran, semester);
    const nu = (rp && rp.nilaiUjian && typeof rp.nilaiUjian === 'object') ? rp.nilaiUjian : {};
    return {
      tahsin: normalizeUjianEntry(nu.tahsin),
      tahfidz: normalizeUjianEntry(nu.tahfidz)
    };
  }

  function santriCanHaveUjianTahsin(santri) {
    if (!santri) return false;
    if (santriHasTahsin(santri)) return true;
    return ujianMode() === 'khusus' && ujianHalaqahsForSantri(santri).some(hu => hu.jenisUjian === 'Tahsin');
  }

  function santriAllowUjianInHalaqah(santri, hu, jenis) {
    if (!santri) return false;
    const targetJenis = jenis === 'tahsin' ? 'Tahsin' : (jenis === 'tahfidz' ? 'Tahfidz' : 'Semua');
    if (targetJenis === 'Tahfidz') {
      return !hu || hu.jenisUjian === 'Semua' || hu.jenisUjian === 'Tahfidz';
    }
    if (targetJenis === 'Tahsin') {
      if (!hu) return santriHasTahsin(santri);
      if (hu.isReguler) return santriHasTahsin(santri);
      if (hu.jenisUjian === 'Tahfidz') return false;
      return hu.jenisUjian === 'Tahsin' || santriHasTahsin(santri);
    }
    return true;
  }

  function canUstadzGradeUjian(ustadzId, santriId, jenis) {
    if (!ustadzId || !santriId) return false;
    const santri = findSantri(santriId);
    if (!santri) return false;
    return ujianHalaqahs({ ustadzId }).some(hu => {
      if (!hu.santriIds.includes(santriId)) return false;
      if (jenis === 'tahsin' || jenis === 'tahfidz') {
        return santriAllowUjianInHalaqah(santri, hu, jenis);
      }
      return true;
    });
  }

  function jurnalTalimForSantri(santri, dari, sampai) {
    if (!santri) return [];
    const key = talimClassKey(tingkatForSantri(santri), kelasForSantri(santri));
    return (db.jurnalTalim || [])
      .filter(j => {
        if (!j || !padaRentang(j.tanggal, dari, sampai)) return false;
        const keys = Array.isArray(j.kelasKeys) && j.kelasKeys.length
          ? j.kelasKeys
          : (j.tingkat || j.kelas ? [talimClassKey(j.tingkat, j.kelas)] : []);
        return keys.includes(key);
      })
      .slice()
      .sort((a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')) || ((a._created || 0) - (b._created || 0)));
  }

  // Materi dicapai dihitung dari jurnal pada periode terkait: bab pertama
  // sampai bab terakhir dan rentang halaman. Jurnal
  // bersifat per kelas/mapel, jadi hasilnya sama untuk santri sekelas.
  // Teks hasil generate ini adalah default; guru tetap bisa menimpanya
  // lewat field manual (capaianSource: 'manual') tanpa diubah diam-diam.
  function capaianDariJurnal(journals) {
    const list = (journals || []).slice()
      .sort((a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')) || ((a._created || 0) - (b._created || 0)));
    const first = list[0] || {};
    const last = list[list.length - 1] || {};
    const babAwal = first.bab || '';
    const babAkhir = last.bab || '';
    const babSpan = (babAwal && babAkhir && babAwal !== babAkhir) ? `${babAwal} → ${babAkhir}` : (babAkhir || babAwal);
    const halAwal = first.halaman || '';
    const halAkhir = last.halaman || '';
    const halSpan = halAwal && halAkhir && halAwal !== halAkhir
      ? `${String(halAwal).split(/[–-]/)[0].trim()}–${String(halAkhir).split(/[–-]/).pop().trim()}`
      : (halAkhir || halAwal);
    const halPart = halSpan ? `Hal ${halSpan}` : '';
    const text = [babSpan, halPart].filter(Boolean).join(' · ') || 'Belum ada jurnal materi';
    const arabMap = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    const toArDigits = value => String(value == null ? '' : value).replace(/\d/g, d => arabMap[Number(d)]);
    const textAr = [babSpan, halSpan ? 'ص ' + toArDigits(halSpan) : ''].filter(Boolean).join(' · ') || 'لم تُسجل دروس بعد';
    return { text, textAr, count: list.length, babSpan, halSpan, hasJurnal: list.length > 0 };
  }

  // Entri lama belum punya capaianSource: nilai yang tersimpan persis
  // mengikuti pola generate lama ("… · N x kajian · Hal …") dianggap
  // hasil generate, bukan editan manual, supaya ikut terbarui.
  function isLegacyGeneratedCapaian(text) {
    return /\d+\s*x\s+kajian(\s*·\s*Hal\s+.+)?\s*$/.test(String(text || '').trim());
  }

  function resolveCapaian(savedEntry, generated) {
    const gen = generated || capaianDariJurnal([]);
    const savedText = (savedEntry && typeof savedEntry === 'object' && typeof savedEntry.capaian === 'string')
      ? savedEntry.capaian.trim() : '';
    let source = 'auto';
    if (savedText) {
      if (savedEntry.capaianSource === 'manual') source = 'manual';
      else if (savedEntry.capaianSource === 'auto') source = 'auto';
      else if (savedText !== gen.text && !isLegacyGeneratedCapaian(savedText)) source = 'manual';
      else if (isLegacyGeneratedCapaian(savedText)) source = 'auto';
    }
    return {
      text: source === 'manual' && savedText ? savedText : gen.text,
      textAr: gen.textAr,
      source,
      isManual: source === 'manual',
      generated: gen
    };
  }

  return {
    api, load, laporanData, save, get, reset, uid, log, nowISO, todayStr, invalidateDerivedDataCaches,
    santri: () => (db.santri || []),
    getSettings: () => (db.settings || {}),
    DEFAULT_FEATURES, hasFeature,
    setToken, getToken, setSession: () => {}, getSession, clearSession, login, logout, changePassword,
    recalcHalaqah, findSantri, findWali, findUstadz, findUstadzByName, findHalaqahById, findHalaqahByName, ustadzIdsForHalaqah, ustadzNamesForHalaqah, halaqahHasUstadz, findHalaqahForUstadz,
    activeProgramsForSantri, enabledPrograms, halaqahForSantriProgram, halaqahForSantri, santriHasProgram, santriHasHalaqah, programsForSantriHalaqah, configureSantriPrograms, programSummaryForSantri, halaqahSummaryForSantri,
    tingkatOptions, kelasOptions, tingkatForSantri, kelasForSantri, normalizeSantriEducation, kelasLabel, educationLabel,
    simpanTingkat, hapusTingkat, simpanKelas, hapusKelas, tingkatAda, kelasDipakaiDiTalim, jumlahSantriKelas, naturalKelasSort,
    murobbiKelasMap, murobbiUntukKelas, murobbiUntukSantri, isMurobbiUstadz, raportMenuAllowed, simpanMurobbiKelas, hapusMurobbiKelas,
    uploadKitab, talimMapel, findTalimMapel, previewKajianMapelMigration, migrateKajianMapel, rollbackLastKajianMigration, talimClassKey, talimClassFromKey, talimClassLabel, talimAssignmentsForUstadz, talimTeachersForSantriMapel, talimMalamSettings, jurnalTalimForSantri, capaianDariJurnal, resolveCapaian, TALIM_SESI, TALIM_SESI_ALIASES, isTalimSesi, search,
    waSend, waLog, waReady, waAutoEnabled, waSendWali, waNomorWali, waCleanPhone, healWaliRelations, waStatus, waQrDataUrl, waLogServer,
    waAutoTriggerSettings, waReportContentSettings, waAutoHour, waAutoReminder, waQueueStatus, waStopQueue, waLogout, waPreviewTest, waSendTestRecap, waAbsensiMessage,
    lastZiyadah, lastHafalan, totalHafalanSantri, totalMurojaahSantri, avgNilai, kehadiranBulan, kehadiranRentang, dedupeKehadiran,
    setoranRentang, avgNilaiRentang, padaRentang, juzHafalanDisplay,
    absensiUstadzOf, absensiUstadzRow, absensiUstadzTanggal, absensiUstadzBulan, simpanAbsensiUstadz,
    liburkanHalaqah, batalkanLiburHalaqah, halaqahLiburInfo, getLiburLembaga, isLiburLembaga, getLiburLembagaInfo, tambahLiburLembaga, hapusLiburLembaga, terapkanLiburLembaga,
    rekapKehadiranSantri, rekapKehadiranUstadz, tanggalRange, tambahHari, SESI_REKAP,
    sesiConfig, sesiList, sesiRangeLabel, defaultSesi,
    sppConfig, sppNominalFor, sppStatusSantri, subscriptionNotice, raportFor,
    ujianMode, halaqahUjianList, findHalaqahUjian, ujianHalaqahs, ujianSantriForHalaqah, ujianUnassignedSantri, ujianHalaqahsForSantri, ujianNilaiFor, canUstadzGradeUjian, santriHasTahsin, santriHasTahsinHalaqah: santriHasTahsin, defaultUjianJenisForHalaqah, santriCanHaveUjianTahsin, santriAllowUjianInHalaqah,
    addNotif, notifFor, clearNotifs, checkSetoranTerlewat
  };
})();
