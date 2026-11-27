// ============================================================================
// KONFIGURASI SPREADSHEET DEFAULT & HELPER DINAMIS (GOOGLE SITES EMBED)
// ============================================================================
const SPREADSHEET_ID = 'wajib_diubah_id_nya';

function sanitizeSheetId(rawId) {
  if (!rawId || typeof rawId !== 'string') return '';
  const trimmed = rawId.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

function getSpreadsheet(customSheetId) {
  const cleanCustomId = sanitizeSheetId(customSheetId);
  const targetId = cleanCustomId || sanitizeSheetId(SPREADSHEET_ID);
  if (!targetId || targetId === 'wajib_diubah_id_nya') {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
    throw new Error('SPREADSHEET_ID belum diatur. Silakan isi SPREADSHEET_ID di Code.gs atau atur di menu Pengaturan Admin.');
  }
  return SpreadsheetApp.openById(targetId);
}

function syncSheetSchema(sheet, targetHeaders, defaultsMap, aliasesMap, textCols) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    sheet.getRange(1, 1, 1, targetHeaders.length).setValues([targetHeaders]);
    sheet.getRange(1, 1, 1, targetHeaders.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    return false;
  }

  const data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const oldHeaders = data[0].map(h => String(h || '').trim());
  const alreadyExact =
    oldHeaders.length === targetHeaders.length &&
    targetHeaders.every((h, idx) => oldHeaders[idx] === h);

  if (alreadyExact) {
    sheet.getRange(1, 1, 1, targetHeaders.length).setFontWeight('bold');
    return false;
  }

  const colIndexByNorm = {};
  oldHeaders.forEach((h, idx) => {
    const norm = h.toLowerCase();
    colIndexByNorm[norm] = idx;
  });

  const migrated = [targetHeaders];
  for (let r = 1; r < data.length; r++) {
    const rowHasData = data[r].some(cell => cell !== '' && cell !== null && cell !== undefined);
    if (!rowHasData) continue;
    const newRow = targetHeaders.map(header => {
      let srcIdx = colIndexByNorm[header.toLowerCase()];
      if (srcIdx === undefined && aliasesMap && aliasesMap[header]) {
        const aliasList = Array.isArray(aliasesMap[header]) ? aliasesMap[header] : [aliasesMap[header]];
        for (let a = 0; a < aliasList.length; a++) {
          const idx = colIndexByNorm[String(aliasList[a]).toLowerCase()];
          if (idx !== undefined) {
            srcIdx = idx;
            break;
          }
        }
      }
      let val = srcIdx !== undefined ? data[r][srcIdx] : (defaultsMap && defaultsMap[header] !== undefined ? defaultsMap[header] : '');
      if (textCols && textCols.indexOf(header) !== -1 && val !== '' && val !== null && val !== undefined && !(val instanceof Date)) {
        const s = String(val).replace(/^'/, '');
        val = s !== '' ? "'" + s : '';
      }
      return val;
    });
    migrated.push(newRow);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, migrated.length, targetHeaders.length).setValues(migrated);
  sheet.getRange(1, 1, 1, targetHeaders.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return true;
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function getCacheScopeKey(customSheetId) {
  return sanitizeSheetId(customSheetId) || sanitizeSheetId(SPREADSHEET_ID) || 'default';
}

function invalidateSheetCaches(customSheetId) {
  try {
    const scope = getCacheScopeKey(customSheetId);
    CacheService.getScriptCache().removeAll(['cfg_' + scope, 'dd_' + scope]);
  } catch (e) {}
}

function formatDateYmd(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const t = val.getTime();
    if (isNaN(t)) return '';
    const d = new Date(t + 25200000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  const str = String(val).replace(/^'/, '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
    const p = str.split('-');
    return p[2] + '-' + p[1] + '-' + p[0];
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const d = new Date(parsed.getTime() + 25200000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  return str;
}

function formatTimeStr(val, withSeconds) {
  if (!val) return '';
  if (val instanceof Date) {
    const t = val.getTime();
    if (isNaN(t)) return '';
    const d = new Date(t + 25200000);
    const hhmm = pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
    return withSeconds ? hhmm + ':' + pad2(d.getUTCSeconds()) : hhmm;
  }
  const s = String(val).replace(/^'/, '').trim();
  if (!s || s === '-') return s;
  return withSeconds ? s : s.substring(0, 5);
}

function calculateTimeDiff(startTime, endTime) {
  const p1 = String(startTime || '00:00').split(':').map(Number);
  const p2 = String(endTime || '00:00').split(':').map(Number);
  if (isNaN(p1[0]) || isNaN(p2[0])) return 0;
  return (p2[0] * 60 + (p2[1] || 0)) - (p1[0] * 60 + (p1[1] || 0));
}

// ============================================================================
// MAIN ENTRY POINT (GOOGLE WEB APP & GOOGLE SITES IFRAME EMBED)
// ============================================================================
function doGet(e) {
  let paramSheetId = '';
  if (e && e.parameter) {
    paramSheetId = sanitizeSheetId(e.parameter.sheetId || e.parameter.sheet_id || e.parameter.id || '');
  }

  let config = getDefaultConfigObject();
  try {
    const cfgRes = getAppConfig(paramSheetId);
    if (cfgRes && cfgRes.success && cfgRes.data) config = cfgRes.data;
  } catch (err) {}

  const template = HtmlService.createTemplateFromFile('Index');
  template.initialSheetId = paramSheetId;
  template.initialConfigJson = JSON.stringify(config).replace(/</g, '\\u003c');
  let webAppUrl = '';
  try {
    webAppUrl = ScriptApp.getService().getUrl() || '';
  } catch (uErr) {}
  template.webAppUrl = webAppUrl;

  return template.evaluate()
    .setTitle(config.app_name || 'Sistem Absensi Kampus')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ============================================================================
// SETUP & MIGRASI OTOMATIS DATABASE KAMPUS
// ============================================================================
function setupInitialData(customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const updatedSheets = [];

    // 1. Sheet 'users' (Admin, Dosen & Tendik + Mata Kuliah + Foto_URL)
    const usersHeaders = ['Username', 'Password', 'Role', 'Prodi', 'Nama Lengkap', 'Mata Kuliah', 'Foto_URL'];
    let usersSheet = ss.getSheetByName('users');
    if (!usersSheet) {
      usersSheet = ss.insertSheet('users');
      usersSheet.appendRow(usersHeaders);
      usersSheet.appendRow(['admin', "'123", 'admin', '', 'Administrator Kampus', '', '']);
      usersSheet.appendRow(['dosen1', "'123", 'dosen', 'Teknik Informatika', 'Dr. Budi Santoso, M.Kom', 'Algoritma & Pemrograman, Basis Data', '']);
      usersSheet.appendRow(['dosen2', "'123", 'dosen', 'Sistem Informasi', 'Ir. Siti Rahmawati, M.T.', 'Analisis Sistem Informasi, Manajemen Proyek TI', '']);
      usersSheet.appendRow(['tendik1', "'123", 'tendik', 'Teknik Informatika', 'Ahmad Fauzi, S.Kom', 'Praktikum Jaringan Komputer', '']);
      usersSheet.appendRow(['tendik2', "'123", 'tendik', 'Umum', 'Rina Kusuma, S.E.', 'Administrasi Akademik', '']);
      usersSheet.getRange(1, 1, 1, usersHeaders.length).setFontWeight('bold');
      usersSheet.setFrozenRows(1);
      updatedSheets.push('users (dibuat)');
    } else if (syncSheetSchema(usersSheet, usersHeaders, { 'Mata Kuliah': '', 'Foto_URL': '' }, null, ['Username', 'Password'])) {
      updatedSheets.push('users (dimigrasi)');
    }

    // 2. Sheet 'mahasiswa' (Password, Kelas/Angkatan, Mata Kuliah Diikuti, Foto_URL)
    const mhsHeaders = [
      'Nama Lengkap', 'NIM', 'Password', 'Kelas/Angkatan', 'Jenis Kelamin',
      'Tanggal Lahir', 'Agama', 'Nama Ayah', 'Nama Ibu', 'No Handphone',
      'Prodi', 'Alamat', 'Mata Kuliah Diikuti', 'Foto_URL'
    ];
    let mhsSheet = ss.getSheetByName('mahasiswa');
    if (!mhsSheet) {
      mhsSheet = ss.insertSheet('mahasiswa');
      mhsSheet.appendRow(mhsHeaders);
      mhsSheet.appendRow([
        'Andi Pratama', "'202601001", "'123", 'TI-2024A', 'Laki-laki',
        "'2005-08-17", 'Islam', 'Hendra', 'Ratna', "'081234567890",
        'Teknik Informatika', 'Jl. Kampus Merdeka No. 1', 'Algoritma & Pemrograman, Basis Data, Praktikum Jaringan Komputer', ''
      ]);
      mhsSheet.appendRow([
        'Dewi Lestari', "'202601002", "'123", 'TI-2024A', 'Perempuan',
        "'2005-04-12", 'Islam', 'Sugeng', 'Sari', "'081298765432",
        'Teknik Informatika', 'Jl. Pendidikan No. 14', 'Algoritma & Pemrograman, Basis Data, Praktikum Jaringan Komputer', ''
      ]);
      mhsSheet.appendRow([
        'Salsabila Putri', "'202602001", "'123", 'SI-2025A', 'Perempuan',
        "'2006-06-15", 'Islam', 'Fajar', 'Lina', "'081223344556",
        'Sistem Informasi', 'Jl. Sudirman No. 45', 'Analisis Sistem Informasi, Manajemen Proyek TI', ''
      ]);
      mhsSheet.getRange(1, 1, 1, mhsHeaders.length).setFontWeight('bold');
      mhsSheet.setFrozenRows(1);
      updatedSheets.push('mahasiswa (dibuat)');
    } else if (syncSheetSchema(
      mhsSheet,
      mhsHeaders,
      { 'Password': "'123", 'Kelas/Angkatan': '', 'Mata Kuliah Diikuti': '', 'Foto_URL': '' },
      null,
      ['NIM', 'Password', 'No Handphone', 'Tanggal Lahir']
    )) {
      updatedSheets.push('mahasiswa (dimigrasi)');
    }

    // 3. Sheet 'absensi' (Kelas/Angkatan & Mata Kuliah)
    const absHeaders = [
      'Tanggal', 'NIM', 'Nama', 'Prodi', 'Kelas/Angkatan', 'Mata Kuliah',
      'Jam Datang', 'Jam Pulang', 'Keterangan Waktu', 'Status', 'Pembuat Sesi QR'
    ];
    let absensiSheet = ss.getSheetByName('absensi');
    if (!absensiSheet) {
      absensiSheet = ss.insertSheet('absensi');
      absensiSheet.appendRow(absHeaders);
      absensiSheet.getRange(1, 1, 1, absHeaders.length).setFontWeight('bold');
      absensiSheet.setFrozenRows(1);
      updatedSheets.push('absensi (dibuat)');
    } else if (syncSheetSchema(
      absensiSheet,
      absHeaders,
      { 'Kelas/Angkatan': '-', 'Mata Kuliah': 'Umum' },
      null,
      ['NIM', 'Jam Datang', 'Jam Pulang']
    )) {
      updatedSheets.push('absensi (dimigrasi)');
    }

    // 4. Sheet 'qr_sessions'
    const qrHeaders = [
      'QR_Token', 'Pembuat_Username', 'Pembuat_Nama', 'Role_Pembuat',
      'Prodi_Target', 'Kelas_Angkatan_Target', 'Mata_Kuliah',
      'Jam_Datang', 'Jam_Pulang', 'Created_At', 'Expires_At'
    ];
    let qrSheet = ss.getSheetByName('qr_sessions');
    if (!qrSheet) {
      qrSheet = ss.insertSheet('qr_sessions');
      qrSheet.appendRow(qrHeaders);
      qrSheet.getRange(1, 1, 1, qrHeaders.length).setFontWeight('bold');
      qrSheet.setFrozenRows(1);
      updatedSheets.push('qr_sessions (dibuat)');
    } else if (syncSheetSchema(
      qrSheet,
      qrHeaders,
      { 'Kelas_Angkatan_Target': '', 'Mata_Kuliah': 'Perkuliahan Umum', 'Jam_Datang': "'08:00", 'Jam_Pulang': "'15:00" },
      { 'Mata_Kuliah': ['Keterangan_Sesi'] },
      ['Jam_Datang', 'Jam_Pulang']
    )) {
      updatedSheets.push('qr_sessions (dimigrasi)');
    }

    // 5. Sheet 'absensi_dosen'
    const absDosenHeaders = [
      'Tanggal', 'Username', 'Nama', 'Role', 'Prodi', 'Jam Datang',
      'Lokasi Datang (Lat,Lng)', 'Jam Pulang', 'Lokasi Pulang (Lat,Lng)',
      'Keterangan Waktu', 'Status'
    ];
    let absensiDosenSheet = ss.getSheetByName('absensi_dosen');
    if (!absensiDosenSheet) {
      absensiDosenSheet = ss.insertSheet('absensi_dosen');
      absensiDosenSheet.appendRow(absDosenHeaders);
      absensiDosenSheet.getRange(1, 1, 1, absDosenHeaders.length).setFontWeight('bold');
      absensiDosenSheet.setFrozenRows(1);
      updatedSheets.push('absensi_dosen (dibuat)');
    } else if (syncSheetSchema(
      absensiDosenSheet,
      absDosenHeaders,
      { 'Role': 'dosen' },
      null,
      ['Username', 'Jam Datang', 'Jam Pulang']
    )) {
      updatedSheets.push('absensi_dosen (dimigrasi)');
    }

    // 6. Sheet 'hari_libur'
    let liburSheet = ss.getSheetByName('hari_libur');
    if (!liburSheet) {
      liburSheet = ss.insertSheet('hari_libur');
      liburSheet.appendRow(['Tanggal', 'Keterangan']);
      liburSheet.getRange(1, 1, 1, 2).setFontWeight('bold');
      liburSheet.setFrozenRows(1);
      updatedSheets.push('hari_libur (dibuat)');
    }

    // 7. Sheet 'pengumuman'
    const infoHeaders = ['ID', 'Judul', 'Isi', 'Tipe_Media', 'Media_URL', 'Target_Role', 'Tanggal', 'Penulis'];
    let infoSheet = ss.getSheetByName('pengumuman');
    if (!infoSheet) {
      infoSheet = ss.insertSheet('pengumuman');
      infoSheet.appendRow(infoHeaders);
      const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
      infoSheet.appendRow([
        'INFO-001',
        'Selamat Datang di Portal Presensi Akademik',
        'Pastikan selalu memindai QR Code sesuai jadwal mata kuliah dan kelas/angkatan Anda.',
        'teks',
        '',
        'semua',
        todayStr,
        'Administrator Kampus'
      ]);
      infoSheet.getRange(1, 1, 1, infoHeaders.length).setFontWeight('bold');
      infoSheet.setFrozenRows(1);
      updatedSheets.push('pengumuman (dibuat)');
    } else if (syncSheetSchema(infoSheet, infoHeaders, {}, null, null)) {
      updatedSheets.push('pengumuman (dimigrasi)');
    }

    // 8. Sheet 'jadwal_kuliah'
    const jadwalHeaders = [
      'ID', 'Mata_Kuliah', 'Kelas_Angkatan', 'Prodi',
      'Dosen_Username', 'Dosen_Nama', 'Hari', 'Jam_Mulai', 'Jam_Selesai', 'Ruangan'
    ];
    let jadwalSheet = ss.getSheetByName('jadwal_kuliah');
    if (!jadwalSheet) {
      jadwalSheet = ss.insertSheet('jadwal_kuliah');
      jadwalSheet.appendRow(jadwalHeaders);
      jadwalSheet.appendRow(['JDW-001', 'Algoritma & Pemrograman', 'TI-2024A', 'Teknik Informatika', "'dosen1", 'Dr. Budi Santoso, M.Kom', 'Senin', "'08:00", "'10:30", 'Lab Komputer 1']);
      jadwalSheet.appendRow(['JDW-002', 'Basis Data', 'TI-2024A', 'Teknik Informatika', "'dosen1", 'Dr. Budi Santoso, M.Kom', 'Rabu', "'13:00", "'15:30", 'Ruang R.302']);
      jadwalSheet.appendRow(['JDW-003', 'Analisis Sistem Informasi', 'SI-2025A', 'Sistem Informasi', "'dosen2", 'Ir. Siti Rahmawati, M.T.', 'Senin', "'10:00", "'12:30", 'Ruang R.204']);
      jadwalSheet.getRange(1, 1, 1, jadwalHeaders.length).setFontWeight('bold');
      jadwalSheet.setFrozenRows(1);
      updatedSheets.push('jadwal_kuliah (dibuat)');
    } else if (syncSheetSchema(jadwalSheet, jadwalHeaders, {}, null, ['Dosen_Username', 'Jam_Mulai', 'Jam_Selesai'])) {
      updatedSheets.push('jadwal_kuliah (dimigrasi)');
    }

    // 9. Sheet 'konfigurasi'
    const defaultCfgRows = [
      ['jam_masuk_mulai', "'06:00", 'Waktu absen datang dibuka'],
      ['jam_masuk_akhir', "'08:00", 'Batas waktu terlambat'],
      ['jam_pulang_mulai', "'15:00", 'Waktu absen pulang dibuka'],
      ['jam_pulang_akhir', "'21:00", 'Batas akhir absen pulang'],
      ['app_name', 'E-ABSENSI KAMPUS', 'Nama Utama Aplikasi'],
      ['app_subtitle', 'UNIVERSITAS DIGITAL INDONESIA', 'Sub-judul / Nama Kampus'],
      ['app_logo', '', 'URL Logo Kampus'],
      ['app_bg', '', 'URL Background Login']
    ];
    let configSheet = ss.getSheetByName('konfigurasi');
    if (!configSheet) {
      configSheet = ss.insertSheet('konfigurasi');
      configSheet.appendRow(['Key', 'Value', 'Keterangan']);
      defaultCfgRows.forEach(r => configSheet.appendRow(r));
      configSheet.getRange(1, 1, 1, 3).setFontWeight('bold');
      configSheet.setFrozenRows(1);
      updatedSheets.push('konfigurasi (dibuat)');
    } else {
      const cfgData = configSheet.getDataRange().getValues();
      const existingKeys = {};
      for (let i = 1; i < cfgData.length; i++) {
        existingKeys[String(cfgData[i][0]).trim()] = true;
      }
      let addedCfg = false;
      defaultCfgRows.forEach(r => {
        if (!existingKeys[r[0]]) {
          configSheet.appendRow(r);
          addedCfg = true;
        }
      });
      if (addedCfg) updatedSheets.push('konfigurasi (dilengkapi)');
    }

    SpreadsheetApp.flush();
    invalidateSheetCaches(customSheetId);
    const summaryMsg = updatedSheets.length > 0
      ? 'Sinkronisasi tabel Google Sheet berhasil: ' + updatedSheets.join(', ')
      : 'Semua 9 tabel Google Sheet sudah sesuai dengan struktur terbaru.';
    Logger.log(summaryMsg);
    return { success: true, message: summaryMsg };
  } catch (error) {
    Logger.log('setupInitialData error: ' + error.toString());
    return { success: false, message: error.toString() };
  }
}

// ============================================================================
// KONFIGURASI & BRANDING
// ============================================================================
function getDefaultConfigObject() {
  return {
    jam_masuk_mulai: '06:00',
    jam_masuk_akhir: '08:00',
    jam_pulang_mulai: '15:00',
    jam_pulang_akhir: '21:00',
    app_name: 'E-ABSENSI KAMPUS',
    app_subtitle: 'UNIVERSITAS DIGITAL INDONESIA',
    app_logo: '',
    app_bg: ''
  };
}

function getAppConfig(customSheetId) {
  try {
    const cacheKey = 'cfg_' + getCacheScopeKey(customSheetId);
    try {
      const cached = CacheService.getScriptCache().get(cacheKey);
      if (cached) return { success: true, data: JSON.parse(cached) };
    } catch (cErr) {}

    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('konfigurasi');
    let config = getDefaultConfigObject();
    if (sheet) {
      const data = sheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        const key = String(data[i][0]).trim();
        const val = data[i][1];
        if (Object.prototype.hasOwnProperty.call(config, key)) {
          if (val instanceof Date) {
            config[key] = formatTimeStr(val, false);
          } else if (val !== '' && val !== null && val !== undefined) {
            const cleaned = String(val).replace(/^'/, '').trim();
            if (cleaned !== '') config[key] = cleaned;
          }
        }
      }
    }
    try {
      CacheService.getScriptCache().put(cacheKey, JSON.stringify(config), 300);
    } catch (cErr) {}
    return { success: true, data: config };
  } catch (e) {
    return { success: false, message: e.toString(), data: getDefaultConfigObject() };
  }
}

function saveAppConfig(token, newConfig, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('konfigurasi');
    if (!sheet) {
      const res = setupInitialData(customSheetId);
      if (!res.success) throw new Error(res.message);
      sheet = ss.getSheetByName('konfigurasi');
    }

    const data = sheet.getDataRange().getValues();
    const updateOrAppend = (key, val, desc) => {
      if (val === undefined || val === null) return;
      const cleanVal = String(val).trim();
      const storedVal = /^([01]\d|2[0-3]):([0-5]\d)$/.test(cleanVal) ? "'" + cleanVal : cleanVal;
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]).trim() === key) {
          sheet.getRange(i + 1, 2).setValue(storedVal);
          return;
        }
      }
      sheet.appendRow([key, storedVal, desc]);
    };

    if (newConfig.jam_masuk_mulai !== undefined) updateOrAppend('jam_masuk_mulai', newConfig.jam_masuk_mulai, 'Waktu absen datang dibuka');
    if (newConfig.jam_masuk_akhir !== undefined) updateOrAppend('jam_masuk_akhir', newConfig.jam_masuk_akhir, 'Batas waktu terlambat');
    if (newConfig.jam_pulang_mulai !== undefined) updateOrAppend('jam_pulang_mulai', newConfig.jam_pulang_mulai, 'Waktu absen pulang dibuka');
    if (newConfig.jam_pulang_akhir !== undefined) updateOrAppend('jam_pulang_akhir', newConfig.jam_pulang_akhir, 'Batas akhir absen pulang');
    if (newConfig.app_name !== undefined) updateOrAppend('app_name', newConfig.app_name, 'Nama Utama Aplikasi');
    if (newConfig.app_subtitle !== undefined) updateOrAppend('app_subtitle', newConfig.app_subtitle, 'Sub-judul / Nama Kampus');
    if (newConfig.app_logo !== undefined) updateOrAppend('app_logo', newConfig.app_logo, 'URL Logo Kampus');
    if (newConfig.app_bg !== undefined) updateOrAppend('app_bg', newConfig.app_bg, 'URL Background Login');

    invalidateSheetCaches(customSheetId);
    return { success: true, message: 'Pengaturan sistem berhasil disimpan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// AUTENTIKASI & SESSION (TERMASUK PASSWORD MAHASISWA & FOTO PROFIL)
// ============================================================================
function login(username, password, nim, customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const usersSheet = ss.getSheetByName('users');
    const mhsSheet = ss.getSheetByName('mahasiswa');
    let userFound = null;

    if (nim && String(nim).trim() !== '') {
      if (!mhsSheet) return { success: false, message: 'Database mahasiswa belum diinisialisasi.' };
      const mhsData = mhsSheet.getDataRange().getValues();
      const targetNim = String(nim).replace(/^'/, '').trim();
      const targetPass = String(password || '').replace(/^'/, '').trim();

      for (let i = 1; i < mhsData.length; i++) {
        const rowNim = String(mhsData[i][1]).replace(/^'/, '').trim();
        const rowPass = String(mhsData[i][2]).replace(/^'/, '').trim();
        if (rowNim === targetNim) {
          if (rowPass !== targetPass) {
            return { success: false, message: 'Password mahasiswa salah.' };
          }
          userFound = {
            role: 'mahasiswa',
            identifier: targetNim,
            nama: String(mhsData[i][0] || ''),
            kelasAngkatan: String(mhsData[i][3] || ''),
            prodi: String(mhsData[i][10] || ''),
            mataKuliah: String(mhsData[i][12] || '').split(',').map(s => s.trim()).filter(Boolean),
            foto: String(mhsData[i][13] || '').trim()
          };
          break;
        }
      }
      if (!userFound) return { success: false, message: 'NIM tidak ditemukan di sistem.' };
    } else {
      if (!usersSheet) return { success: false, message: 'Database users belum diinisialisasi.' };
      const userData = usersSheet.getDataRange().getValues();
      const targetUser = String(username || '').replace(/^'/, '').trim();
      const targetPass = String(password || '').replace(/^'/, '').trim();

      for (let i = 1; i < userData.length; i++) {
        const rowUser = String(userData[i][0]).replace(/^'/, '').trim();
        const rowPass = String(userData[i][1]).replace(/^'/, '').trim();
        if (rowUser === targetUser && rowPass === targetPass) {
          userFound = {
            role: String(userData[i][2]).trim(),
            identifier: rowUser,
            nama: String(userData[i][4] || rowUser),
            prodi: String(userData[i][3] || ''),
            mataKuliah: String(userData[i][5] || '').split(',').map(s => s.trim()).filter(Boolean),
            foto: String(userData[i][6] || '').trim()
          };
          break;
        }
      }
      if (!userFound) return { success: false, message: 'Username/NIDN/NIP atau password salah.' };
    }

    const token = Utilities.getUuid();
    const nowObj = new Date();
    const expiry = new Date(nowObj.getTime() + 24 * 60 * 60 * 1000);
    let sessionSheet = ss.getSheetByName('sessions');
    if (!sessionSheet) {
      sessionSheet = ss.insertSheet('sessions');
      sessionSheet.appendRow(['Token', 'Identifier', 'Role', 'Expiry']);
    } else if (sessionSheet.getLastRow() > 150) {
      const sData = sessionSheet.getDataRange().getValues();
      const kept = [sData[0]];
      for (let i = 1; i < sData.length; i++) {
        if (sData[i][3] instanceof Date && sData[i][3] > nowObj) {
          kept.push(sData[i]);
        }
      }
      if (kept.length < sData.length) {
        sessionSheet.clearContents();
        sessionSheet.getRange(1, 1, kept.length, kept[0].length).setValues(kept);
      }
    }
    sessionSheet.appendRow([token, userFound.identifier, userFound.role, expiry]);

    return {
      success: true,
      token: token,
      role: userFound.role,
      username: userFound.identifier,
      nama: userFound.nama,
      prodi: userFound.prodi,
      kelasAngkatan: userFound.kelasAngkatan || '',
      mataKuliah: userFound.mataKuliah || [],
      foto: userFound.foto || '',
      nim: userFound.role === 'mahasiswa' ? userFound.identifier : null
    };
  } catch (error) {
    return { success: false, message: 'Login Error: ' + error.toString() };
  }
}

function verifyUser(token, requiredRole, customSheetId) {
  const ss = getSpreadsheet(customSheetId);
  const sheet = ss.getSheetByName('sessions');
  if (!sheet) throw new Error('Sesi tidak valid. Silakan login ulang.');
  const data = sheet.getDataRange().getValues();
  const now = new Date();
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][0] === token) {
      if (data[i][3] instanceof Date && data[i][3] > now) {
        const userRole = String(data[i][2]).trim();
        if (requiredRole) {
          const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
          if (!allowed.includes(userRole) && userRole !== 'admin') {
            throw new Error('Akses Ditolak: Anda tidak memiliki izin.');
          }
        }
        return { identifier: String(data[i][1]).replace(/^'/, '').trim(), role: userRole };
      }
      throw new Error('Sesi berakhir. Silakan login ulang.');
    }
  }
  throw new Error('Token tidak valid atau telah kedaluwarsa.');
}

// ============================================================================
// DROPDOWN PRODI, KELAS/ANGKATAN & MATA KULIAH
// ============================================================================
function getDropdownOptions(customSheetId) {
  try {
    const cacheKey = 'dd_' + getCacheScopeKey(customSheetId);
    try {
      const cached = CacheService.getScriptCache().get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        return { success: true, prodiList: parsed.prodiList || [], kelasList: parsed.kelasList || [], mataKuliahList: parsed.mataKuliahList || [] };
      }
    } catch (cErr) {}

    const ss = getSpreadsheet(customSheetId);
    const mhsSheet = ss.getSheetByName('mahasiswa');
    const usersSheet = ss.getSheetByName('users');
    const absSheet = ss.getSheetByName('absensi');
    const jadwalSheet = ss.getSheetByName('jadwal_kuliah');

    const prodiSet = new Set();
    const kelasSet = new Set();
    const mkSet = new Set();

    if (mhsSheet) {
      const mData = mhsSheet.getDataRange().getValues();
      for (let i = 1; i < mData.length; i++) {
        if (mData[i][3]) kelasSet.add(String(mData[i][3]).trim());
        if (mData[i][10]) prodiSet.add(String(mData[i][10]).trim());
        if (mData[i][12]) {
          String(mData[i][12]).split(',').forEach(s => { if (s.trim()) mkSet.add(s.trim()); });
        }
      }
    }

    if (usersSheet) {
      const uData = usersSheet.getDataRange().getValues();
      for (let i = 1; i < uData.length; i++) {
        if (uData[i][5]) {
          String(uData[i][5]).split(',').forEach(s => { if (s.trim()) mkSet.add(s.trim()); });
        }
      }
    }

    if (jadwalSheet) {
      const jData = jadwalSheet.getDataRange().getValues();
      for (let i = 1; i < jData.length; i++) {
        if (jData[i][1]) mkSet.add(String(jData[i][1]).trim());
        if (jData[i][2]) kelasSet.add(String(jData[i][2]).trim());
        if (jData[i][3]) prodiSet.add(String(jData[i][3]).trim());
      }
    }

    if (absSheet) {
      const aData = absSheet.getDataRange().getValues();
      for (let i = 1; i < aData.length; i++) {
        if (aData[i][5]) mkSet.add(String(aData[i][5]).trim());
      }
    }

    const resultObj = {
      prodiList: Array.from(prodiSet).sort(),
      kelasList: Array.from(kelasSet).sort(),
      mataKuliahList: Array.from(mkSet).sort()
    };
    try {
      CacheService.getScriptCache().put(cacheKey, JSON.stringify(resultObj), 300);
    } catch (cErr) {}

    return {
      success: true,
      prodiList: resultObj.prodiList,
      kelasList: resultObj.kelasList,
      mataKuliahList: resultObj.mataKuliahList
    };
  } catch (error) {
    return { success: false, message: error.toString(), prodiList: [], kelasList: [], mataKuliahList: [] };
  }
}

// ============================================================================
// DASHBOARD STATISTIK ADMIN, DOSEN/TENDIK & MAHASISWA
// ============================================================================
function getAdminDashboardOverview(customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

    const mhsSheet = ss.getSheetByName('mahasiswa');
    const usersSheet = ss.getSheetByName('users');
    const absMhsSheet = ss.getSheetByName('absensi');
    const absDosenSheet = ss.getSheetByName('absensi_dosen');

    const mhsData = mhsSheet ? mhsSheet.getDataRange().getValues() : [];
    const usersData = usersSheet ? usersSheet.getDataRange().getValues() : [];
    const absMhsData = absMhsSheet ? absMhsSheet.getDataRange().getValues() : [];
    const absDosenData = absDosenSheet ? absDosenSheet.getDataRange().getValues() : [];

    const mhsStatusMap = {};
    for (let i = 1; i < absMhsData.length; i++) {
      if (!absMhsData[i][0]) continue;
      const tgl = formatDateYmd(absMhsData[i][0]);
      if (tgl === todayStr) {
        mhsStatusMap[String(absMhsData[i][1]).replace(/^'/, '').trim()] = String(absMhsData[i][9] || 'Hadir').trim();
      }
    }

    const staffStatusMap = {};
    for (let i = 1; i < absDosenData.length; i++) {
      if (!absDosenData[i][0]) continue;
      const tgl = formatDateYmd(absDosenData[i][0]);
      if (tgl === todayStr) {
        staffStatusMap[String(absDosenData[i][1]).replace(/^'/, '').trim()] = String(absDosenData[i][10] || 'Hadir').trim();
      }
    }

    const initStat = () => ({ total: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0, belumAbsen: 0 });
    const tally = (statObj, status) => {
      statObj.total++;
      if (status === 'Hadir') statObj.hadir++;
      else if (status === 'Sakit') statObj.sakit++;
      else if (status === 'Izin') statObj.izin++;
      else if (status === 'Alpa') statObj.alpa++;
      else statObj.belumAbsen++;
    };

    const mhsStat = initStat();
    for (let i = 1; i < mhsData.length; i++) {
      if (!mhsData[i][0]) continue;
      const nim = String(mhsData[i][1]).replace(/^'/, '').trim();
      tally(mhsStat, mhsStatusMap[nim] || 'Belum Absen');
    }

    const dosenStat = initStat();
    const tendikStat = initStat();
    for (let i = 1; i < usersData.length; i++) {
      const role = String(usersData[i][2]).trim();
      const uname = String(usersData[i][0]).replace(/^'/, '').trim();
      if (role === 'dosen') tally(dosenStat, staffStatusMap[uname] || 'Belum Absen');
      if (role === 'tendik') tally(tendikStat, staffStatusMap[uname] || 'Belum Absen');
    }

    return { success: true, data: { mahasiswa: mhsStat, dosen: dosenStat, tendik: tendikStat } };
  } catch (e) {
    return { success: false, message: e.toString() };
  }
}

function getDosenDashboardCourseStats(token, customSheetId) {
  try {
    const auth = verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

    const usersSheet = ss.getSheetByName('users');
    const mhsSheet = ss.getSheetByName('mahasiswa');
    const absSheet = ss.getSheetByName('absensi');

    const uData = usersSheet ? usersSheet.getDataRange().getValues() : [];
    const mData = mhsSheet ? mhsSheet.getDataRange().getValues() : [];
    const aData = absSheet ? absSheet.getDataRange().getValues() : [];

    let userProdi = '';
    let userCourses = [];
    for (let i = 1; i < uData.length; i++) {
      if (String(uData[i][0]).replace(/^'/, '').trim() === auth.identifier) {
        userProdi = String(uData[i][3] || '').trim();
        userCourses = String(uData[i][5] || '').split(',').map(s => s.trim()).filter(Boolean);
        break;
      }
    }

    if (userCourses.length === 0) {
      const opts = getDropdownOptions(customSheetId);
      userCourses = opts.mataKuliahList || [];
    }

    const result = userCourses.map(mk => {
      const enrolled = [];
      for (let i = 1; i < mData.length; i++) {
        if (!mData[i][0]) continue;
        const mNim = String(mData[i][1]).replace(/^'/, '').trim();
        const mProdi = String(mData[i][10] || '').trim();
        const mCourses = String(mData[i][12] || '').split(',').map(s => s.trim()).filter(Boolean);
        if (mCourses.length > 0 ? mCourses.includes(mk) : (!userProdi || mProdi === userProdi)) {
          enrolled.push(mNim);
        }
      }

      const statusByNim = {};
      for (let i = 1; i < aData.length; i++) {
        if (!aData[i][0]) continue;
        if (formatDateYmd(aData[i][0]) === todayStr && String(aData[i][5] || '').trim() === mk) {
          statusByNim[String(aData[i][1]).replace(/^'/, '').trim()] = String(aData[i][9] || 'Hadir').trim();
        }
      }

      let hadir = 0, sakit = 0, izin = 0, alpa = 0, belumAbsen = 0;
      enrolled.forEach(nim => {
        const st = statusByNim[nim] || 'Belum Absen';
        if (st === 'Hadir') hadir++;
        else if (st === 'Sakit') sakit++;
        else if (st === 'Izin') izin++;
        else if (st === 'Alpa') alpa++;
        else belumAbsen++;
      });

      return {
        mataKuliah: mk,
        totalMahasiswa: enrolled.length,
        hadir: hadir,
        sakit: sakit,
        izin: izin,
        alpa: alpa,
        belumAbsen: belumAbsen
      };
    });

    return { success: true, data: result };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getMahasiswaDashboardData(token, nimInput, customSheetId) {
  try {
    const auth = verifyUser(token, ['mahasiswa', 'admin'], customSheetId);
    const nim = String(nimInput || auth.identifier).replace(/^'/, '').trim();
    const ss = getSpreadsheet(customSheetId);
    const nowObj = new Date();
    const todayStr = formatDateYmd(nowObj);
    const tomorrowStr = formatDateYmd(new Date(nowObj.getTime() + 86400000));

    // Libur hari ini & H-1 besok
    let isLibur = false;
    let keteranganLibur = '';
    let upcomingHoliday = null;
    const tomorrowDescList = [];
    const liburSheet = ss.getSheetByName('hari_libur');
    if (liburSheet) {
      const lData = liburSheet.getDataRange().getValues();
      for (let i = 1; i < lData.length; i++) {
        if (!lData[i][0]) continue;
        const tglLibur = formatDateYmd(lData[i][0]);
        const ketLibur = String(lData[i][1] || '').trim();
        if (tglLibur === todayStr && !isLibur) {
          isLibur = true;
          keteranganLibur = ketLibur;
        } else if (tglLibur === tomorrowStr && ketLibur) {
          tomorrowDescList.push(ketLibur);
        }
      }
    }
    if (tomorrowDescList.length > 0) {
      upcomingHoliday = { tanggal: tomorrowStr, keterangan: tomorrowDescList.join(', ') };
    }

    // Mahasiswa info
    const mhsSheet = ss.getSheetByName('mahasiswa');
    const mData = mhsSheet ? mhsSheet.getDataRange().getValues() : [];
    let mhsInfo = null;
    for (let i = 1; i < mData.length; i++) {
      if (String(mData[i][1]).replace(/^'/, '').trim() === nim) {
        mhsInfo = {
          nama: String(mData[i][0] || ''),
          nim: nim,
          kelasAngkatan: String(mData[i][3] || ''),
          jenisKelamin: String(mData[i][4] || ''),
          tanggalLahir: formatDateYmd(mData[i][5]),
          agama: String(mData[i][6] || ''),
          namaAyah: String(mData[i][7] || ''),
          namaIbu: String(mData[i][8] || ''),
          noHp: String(mData[i][9] || '').replace(/^'/, ''),
          prodi: String(mData[i][10] || ''),
          alamat: String(mData[i][11] || ''),
          mataKuliahDiikuti: String(mData[i][12] || '').split(',').map(s => s.trim()).filter(Boolean),
          foto: String(mData[i][13] || '').trim()
        };
        break;
      }
    }

    const absSheet = ss.getSheetByName('absensi');
    const aData = absSheet ? absSheet.getDataRange().getValues() : [];
    let todayRecord = null;
    const studentRecords = [];

    for (let i = 1; i < aData.length; i++) {
      if (!aData[i][0]) continue;
      const tgl = formatDateYmd(aData[i][0]);
      const rowNim = String(aData[i][1]).replace(/^'/, '').trim();
      const mk = String(aData[i][5] || 'Umum').trim();
      const status = String(aData[i][9] || 'Hadir').trim();
      const rowProdi = String(aData[i][3] || '').trim();
      const rowKelas = String(aData[i][4] || '').trim();

      if (rowNim === nim) {
        const rec = {
          tanggal: tgl,
          mataKuliah: mk,
          jamDatang: formatTimeStr(aData[i][6], true),
          jamPulang: formatTimeStr(aData[i][7], true),
          keterangan: String(aData[i][8] || ''),
          status: status,
          sesi: String(aData[i][10] || '-')
        };
        studentRecords.push(rec);
        if (tgl === todayStr) todayRecord = rec;
      }
    }

    const courseSet = new Set(mhsInfo ? mhsInfo.mataKuliahDiikuti : []);
    studentRecords.forEach(r => { if (r.mataKuliah) courseSet.add(r.mataKuliah); });

    const courses = Array.from(courseSet).map(mk => {
      const recs = studentRecords.filter(r => r.mataKuliah === mk);
      const sessionDates = new Set();
      for (let i = 1; i < aData.length; i++) {
        if (!aData[i][0]) continue;
        if (String(aData[i][5] || '').trim() === mk &&
          (!mhsInfo || String(aData[i][3] || '').trim() === mhsInfo.prodi || String(aData[i][4] || '').trim() === mhsInfo.kelasAngkatan)) {
          sessionDates.add(formatDateYmd(aData[i][0]));
        }
      }
      recs.forEach(r => sessionDates.add(r.tanggal));

      const hadir = recs.filter(r => r.status === 'Hadir').length;
      const sakit = recs.filter(r => r.status === 'Sakit').length;
      const izin = recs.filter(r => r.status === 'Izin').length;
      const alpa = recs.filter(r => r.status === 'Alpa').length;
      const hasAny = sessionDates.size > 0 || recs.length > 0;
      const totalPertemuan = hasAny ? Math.max(sessionDates.size, recs.length, 1) : 0;
      const persentaseHadir = totalPertemuan > 0 ? Math.round((hadir / totalPertemuan) * 100) : 0;

      return {
        mataKuliah: mk,
        totalPertemuan: totalPertemuan,
        hadir: hadir,
        sakit: sakit,
        izin: izin,
        alpa: alpa,
        persentaseHadir: persentaseHadir
      };
    });

    const totalSessions = courses.reduce((acc, c) => acc + c.totalPertemuan, 0);
    const totalHadir = courses.reduce((acc, c) => acc + c.hadir, 0);
    const overallPercent = totalSessions > 0 ? Math.round((totalHadir / totalSessions) * 100) : 0;

    return {
      success: true,
      today: { record: todayRecord, isLibur: isLibur, keteranganLibur: keteranganLibur, upcomingHoliday: upcomingHoliday },
      overallPercent: overallPercent,
      courses: courses,
      mahasiswaInfo: mhsInfo
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// QR CODE GENERATOR & SCANNER
// ============================================================================
function generateSessionQR(token, mataKuliah, durasiMenit, prodiTarget, kelasAngkatanTarget, jamDatang, jamPulang, customSheetId) {
  try {
    const userAuth = verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let qrSheet = ss.getSheetByName('qr_sessions');
    if (!qrSheet) {
      qrSheet = ss.insertSheet('qr_sessions');
      qrSheet.appendRow([
        'QR_Token', 'Pembuat_Username', 'Pembuat_Nama', 'Role_Pembuat',
        'Prodi_Target', 'Kelas_Angkatan_Target', 'Mata_Kuliah',
        'Jam_Datang', 'Jam_Pulang', 'Created_At', 'Expires_At'
      ]);
    }

    const usersSheet = ss.getSheetByName('users');
    const uData = usersSheet ? usersSheet.getDataRange().getValues() : [];
    let pembuatNama = userAuth.identifier;
    for (let i = 1; i < uData.length; i++) {
      if (String(uData[i][0]).replace(/^'/, '').trim() === userAuth.identifier) {
        pembuatNama = String(uData[i][4] || uData[i][0]);
        break;
      }
    }

    const qrToken = 'CAMPUS-QR-' + Utilities.getUuid().substring(0, 10).toUpperCase();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (parseInt(durasiMenit || 15, 10) * 60 * 1000));

    qrSheet.appendRow([
      qrToken,
      userAuth.identifier,
      pembuatNama,
      userAuth.role,
      prodiTarget || '',
      kelasAngkatanTarget || '',
      mataKuliah || 'Perkuliahan Umum',
      "'" + (jamDatang || '08:00'),
      "'" + (jamPulang || '15:00'),
      now,
      expiresAt
    ]);

    return {
      success: true,
      qrToken: qrToken,
      pembuatNama: pembuatNama,
      prodiTarget: prodiTarget || 'Semua Prodi',
      kelasAngkatanTarget: kelasAngkatanTarget || 'Semua Kelas/Angkatan',
      mataKuliah: mataKuliah || 'Perkuliahan Umum',
      jamDatang: jamDatang || '08:00',
      jamPulang: jamPulang || '15:00',
      expiresAtDisplay: Utilities.formatDate(expiresAt, 'Asia/Jakarta', 'HH:mm:ss')
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

function scanAbsensiMahasiswa(token, scannedQrToken, customSheetId) {
  try {
    const auth = verifyUser(token, 'mahasiswa', customSheetId);
    const nim = auth.identifier;
    const ss = getSpreadsheet(customSheetId);

    const nowObj = new Date();
    const todayStr = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'yyyy-MM-dd');
    const nowTime = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'HH:mm');
    const nowFull = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'HH:mm:ss');

    const liburSheet = ss.getSheetByName('hari_libur');
    if (liburSheet) {
      const lData = liburSheet.getDataRange().getValues();
      for (let i = 1; i < lData.length; i++) {
        if (lData[i][0] && formatDateYmd(lData[i][0]) === todayStr) {
          return { success: false, message: 'Absensi DITUTUP. Hari ini libur: ' + lData[i][1] };
        }
      }
    }

    const qrSheet = ss.getSheetByName('qr_sessions');
    if (!qrSheet) return { success: false, message: 'QR Code tidak valid atau belum terdaftar.' };

    const qrData = qrSheet.getDataRange().getValues();
    let validSession = null;
    for (let i = qrData.length - 1; i >= 1; i--) {
      if (String(qrData[i][0]).trim() === String(scannedQrToken).trim()) {
        const expDate = new Date(qrData[i][10]);
        if (nowObj > expDate) {
          return { success: false, message: 'QR Code sudah KADALUARSA! Minta Dosen/Admin untuk membuat QR baru.' };
        }
        validSession = {
          pembuatNama: String(qrData[i][2] || ''),
          prodiTarget: String(qrData[i][4] || '').trim(),
          kelasTarget: String(qrData[i][5] || '').trim(),
          mataKuliah: String(qrData[i][6] || 'Perkuliahan Umum').trim(),
          jamDatangRef: formatTimeStr(qrData[i][7], false) || '08:00',
          jamPulangRef: formatTimeStr(qrData[i][8], false) || '15:00'
        };
        break;
      }
    }

    if (!validSession) {
      return { success: false, message: 'QR Code tidak dikenali. Pastikan Anda memindai QR Code sesi resmi.' };
    }

    const mhsSheet = ss.getSheetByName('mahasiswa');
    const mData = mhsSheet ? mhsSheet.getDataRange().getValues() : [];
    let mhs = null;
    for (let i = 1; i < mData.length; i++) {
      if (String(mData[i][1]).replace(/^'/, '').trim() === nim) {
        mhs = {
          nama: String(mData[i][0] || ''),
          nim: nim,
          kelasAngkatan: String(mData[i][3] || '').trim(),
          prodi: String(mData[i][10] || '').trim()
        };
        break;
      }
    }
    if (!mhs) return { success: false, message: 'Data Mahasiswa tidak ditemukan.' };

    if (validSession.prodiTarget && validSession.prodiTarget.toLowerCase() !== mhs.prodi.toLowerCase()) {
      return { success: false, message: 'Ditolak! QR khusus Prodi ' + validSession.prodiTarget + ', sedangkan Anda terdaftar di ' + mhs.prodi + '.' };
    }
    if (validSession.kelasTarget && validSession.kelasTarget.toLowerCase() !== mhs.kelasAngkatan.toLowerCase()) {
      return { success: false, message: 'Ditolak! QR khusus Kelas/Angkatan ' + validSession.kelasTarget + ', sedangkan Anda terdaftar di ' + mhs.kelasAngkatan + '.' };
    }

    let absSheet = ss.getSheetByName('absensi');
    if (!absSheet) {
      absSheet = ss.insertSheet('absensi');
      absSheet.appendRow([
        'Tanggal', 'NIM', 'Nama', 'Prodi', 'Kelas/Angkatan', 'Mata Kuliah',
        'Jam Datang', 'Jam Pulang', 'Keterangan Waktu', 'Status', 'Pembuat Sesi QR'
      ]);
    }

    const aData = absSheet.getDataRange().getValues();
    for (let i = 1; i < aData.length; i++) {
      if (!aData[i][0]) continue;
      if (formatDateYmd(aData[i][0]) === todayStr &&
        String(aData[i][1]).replace(/^'/, '').trim() === nim &&
        String(aData[i][5] || '').trim() === validSession.mataKuliah) {
        if (aData[i][7]) {
          return { success: false, message: 'Anda sudah melakukan absen datang dan pulang untuk mata kuliah ' + validSession.mataKuliah + ' hari ini.' };
        }
        const ketLama = String(aData[i][8] || 'Tepat Waktu');
        let ketBaru = ketLama;
        let msgPulang = 'Absen Pulang Berhasil';
        if (nowTime < validSession.jamPulangRef) {
          ketBaru = ketLama + ' & Pulang Cepat';
          msgPulang = 'Absen Pulang (Pulang Cepat)';
        }
        absSheet.getRange(i + 1, 8).setValue("'" + nowFull);
        absSheet.getRange(i + 1, 9).setValue(ketBaru);
        return {
          success: true,
          message: msgPulang,
          type: 'pulang',
          jam: nowFull,
          sesi: validSession.mataKuliah,
          pembuat: validSession.pembuatNama,
          kelasAngkatan: mhs.kelasAngkatan
        };
      }
    }

    let keteranganWaktu = 'Tepat Waktu';
    if (nowTime > validSession.jamDatangRef) {
      const late = calculateTimeDiff(validSession.jamDatangRef, nowTime);
      keteranganWaktu = 'Terlambat (' + late + ' m)';
    }

    absSheet.appendRow([
      todayStr,
      "'" + nim,
      mhs.nama,
      mhs.prodi,
      mhs.kelasAngkatan,
      validSession.mataKuliah,
      "'" + nowFull,
      '',
      keteranganWaktu,
      'Hadir',
      validSession.pembuatNama + ' (' + validSession.mataKuliah + ')'
    ]);

    return {
      success: true,
      message: keteranganWaktu.indexOf('Terlambat') !== -1 ? 'Absen Masuk (' + keteranganWaktu + ')' : 'Absen Masuk Berhasil',
      type: 'datang',
      jam: nowFull,
      sesi: validSession.mataKuliah,
      pembuat: validSession.pembuatNama,
      kelasAngkatan: mhs.kelasAngkatan
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

function extractNimFromStudentQrGas(rawCode) {
  const raw = String(rawCode || '').trim();
  if (!raw) return '';
  if (/^MHS-QR[:|]/i.test(raw)) {
    return raw.replace(/^MHS-QR[:|]/i, '').trim();
  }
  if (raw.charAt(0) === '{' && raw.charAt(raw.length - 1) === '}') {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.nim === 'string') return obj.nim.trim();
    } catch (e) {}
  }
  return raw;
}

function scanMahasiswaQrByStaff(token, scannedCode, mataKuliah, prodiTarget, kelasAngkatanTarget, jamDatang, jamPulang, scanMode, customSheetId) {
  try {
    const auth = verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const ss = getSpreadsheet(customSheetId);

    const nowObj = new Date();
    const todayStr = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'yyyy-MM-dd');
    const nowTime = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'HH:mm');
    const nowFull = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'HH:mm:ss');

    const liburSheet = ss.getSheetByName('hari_libur');
    if (liburSheet) {
      const lData = liburSheet.getDataRange().getValues();
      for (let i = 1; i < lData.length; i++) {
        if (lData[i][0] && formatDateYmd(lData[i][0]) === todayStr) {
          return { success: false, message: 'Absensi DITUTUP. Hari ini libur: ' + lData[i][1] };
        }
      }
    }

    const courseOrActivity = String(mataKuliah || '').trim();
    if (!courseOrActivity) {
      return { success: false, message: 'Pilih atau isi nama mata kuliah / kegiatan terlebih dahulu sebelum memindai.' };
    }

    const extractedNim = extractNimFromStudentQrGas(scannedCode);
    if (!extractedNim) {
      return { success: false, message: 'Kode QR / NIM mahasiswa tidak terbaca.' };
    }

    const mhsSheet = ss.getSheetByName('mahasiswa');
    const mData = mhsSheet ? mhsSheet.getDataRange().getValues() : [];
    let mhs = null;
    for (let i = 1; i < mData.length; i++) {
      const rowNim = String(mData[i][1] || '').replace(/^'/, '').trim();
      if (rowNim && rowNim.toLowerCase() === extractedNim.toLowerCase()) {
        mhs = {
          nama: String(mData[i][0] || ''),
          nim: rowNim,
          kelasAngkatan: String(mData[i][3] || '').trim(),
          prodi: String(mData[i][10] || '').trim(),
          foto: String(mData[i][13] || '').trim()
        };
        break;
      }
    }
    if (!mhs) {
      return { success: false, message: 'QR Code atau NIM "' + extractedNim + '" tidak terdaftar di data mahasiswa.' };
    }

    const pTarget = String(prodiTarget || '').trim();
    if (pTarget && pTarget.toLowerCase() !== mhs.prodi.toLowerCase()) {
      return {
        success: false,
        message: 'Ditolak! Sesi ini khusus Prodi ' + pTarget + ', sedangkan ' + mhs.nama + ' terdaftar di ' + mhs.prodi + '.',
        student: mhs
      };
    }

    const kTarget = String(kelasAngkatanTarget || '').trim();
    if (kTarget && kTarget.toLowerCase() !== mhs.kelasAngkatan.toLowerCase()) {
      return {
        success: false,
        message: 'Ditolak! Sesi ini khusus Kelas ' + kTarget + ', sedangkan ' + mhs.nama + ' terdaftar di ' + (mhs.kelasAngkatan || '-') + '.',
        student: mhs
      };
    }

    const usersSheet = ss.getSheetByName('users');
    const uData = usersSheet ? usersSheet.getDataRange().getValues() : [];
    let staffNama = auth.identifier;
    for (let i = 1; i < uData.length; i++) {
      if (String(uData[i][0] || '').replace(/^'/, '').trim() === auth.identifier) {
        staffNama = String(uData[i][4] || uData[i][0]);
        break;
      }
    }

    const cfg = getAppConfig(customSheetId).data || getDefaultConfigObject();
    const refJamDatang = String(jamDatang || '').trim() || cfg.jam_masuk_akhir || '08:00';
    const refJamPulang = String(jamPulang || '').trim() || cfg.jam_pulang_mulai || '15:00';
    const mode = String(scanMode || 'masuk').trim().toLowerCase();

    let absSheet = ss.getSheetByName('absensi');
    if (!absSheet) {
      absSheet = ss.insertSheet('absensi');
      absSheet.appendRow([
        'Tanggal', 'NIM', 'Nama', 'Prodi', 'Kelas/Angkatan', 'Mata Kuliah',
        'Jam Datang', 'Jam Pulang', 'Keterangan Waktu', 'Status', 'Pembuat Sesi QR'
      ]);
    }

    const aData = absSheet.getDataRange().getValues();
    for (let i = 1; i < aData.length; i++) {
      if (!aData[i][0]) continue;
      if (formatDateYmd(aData[i][0]) === todayStr &&
        String(aData[i][1] || '').replace(/^'/, '').trim().toLowerCase() === mhs.nim.toLowerCase() &&
        String(aData[i][5] || '').trim().toLowerCase() === courseOrActivity.toLowerCase()) {

        if (mode === 'masuk') {
          return {
            success: false,
            alreadyRecorded: true,
            message: mhs.nama + ' (' + mhs.nim + ') sudah tercatat hadir pada ' + courseOrActivity + ' hari ini.',
            jam: formatTimeStr(aData[i][6], true),
            sesi: courseOrActivity,
            student: mhs
          };
        }

        if (aData[i][7]) {
          return {
            success: false,
            alreadyRecorded: true,
            message: mhs.nama + ' (' + mhs.nim + ') sudah tercatat masuk dan pulang pada ' + courseOrActivity + ' hari ini.',
            jam: formatTimeStr(aData[i][7], true),
            sesi: courseOrActivity,
            student: mhs
          };
        }

        const ketLama = String(aData[i][8] || 'Tepat Waktu');
        let ketBaru = ketLama;
        let msgPulang = 'Absen Pulang Berhasil (' + mhs.nama + ')';
        if (nowTime < refJamPulang) {
          ketBaru = ketLama + ' & Pulang Cepat';
          msgPulang = 'Absen Pulang (Pulang Cepat) - ' + mhs.nama;
        }
        absSheet.getRange(i + 1, 8).setValue("'" + nowFull);
        absSheet.getRange(i + 1, 9).setValue(ketBaru);
        return {
          success: true,
          message: msgPulang,
          type: 'pulang',
          jam: nowFull,
          sesi: courseOrActivity,
          student: mhs
        };
      }
    }

    if (mode === 'pulang') {
      return {
        success: false,
        message: mhs.nama + ' (' + mhs.nim + ') belum melakukan absen masuk pada ' + courseOrActivity + ' hari ini.',
        sesi: courseOrActivity,
        student: mhs
      };
    }

    let keteranganWaktu = 'Tepat Waktu';
    if (nowTime > refJamDatang) {
      const late = calculateTimeDiff(refJamDatang, nowTime);
      keteranganWaktu = 'Terlambat (' + late + ' m)';
    }

    absSheet.appendRow([
      todayStr,
      "'" + mhs.nim,
      mhs.nama,
      mhs.prodi,
      mhs.kelasAngkatan,
      courseOrActivity,
      "'" + nowFull,
      '',
      keteranganWaktu,
      'Hadir',
      staffNama + ' (Scan QR - ' + courseOrActivity + ')'
    ]);

    return {
      success: true,
      message: keteranganWaktu.indexOf('Terlambat') !== -1 ? 'Hadir (' + keteranganWaktu + ') · ' + mhs.nama : 'Hadir Tepat Waktu · ' + mhs.nama,
      type: 'datang',
      jam: nowFull,
      sesi: courseOrActivity,
      student: mhs
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

// ============================================================================
// CRUD MAHASISWA (ADMIN) - DENGAN PASSWORD, KELAS/ANGKATAN, MATKUL & FOTO
// ============================================================================
function getMahasiswaList(token, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('mahasiswa');
    if (!sheet) return { success: true, data: [] };
    const data = sheet.getDataRange().getValues();
    const list = [];
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      list.push({
        nama: String(data[i][0] || ''),
        nim: String(data[i][1] || '').replace(/^'/, '').trim(),
        password: String(data[i][2] || '').replace(/^'/, '').trim(),
        kelasAngkatan: String(data[i][3] || ''),
        jenisKelamin: String(data[i][4] || 'Laki-laki'),
        tanggalLahir: formatDateYmd(data[i][5]),
        agama: String(data[i][6] || ''),
        namaAyah: String(data[i][7] || ''),
        namaIbu: String(data[i][8] || ''),
        noHp: String(data[i][9] || '').replace(/^'/, ''),
        prodi: String(data[i][10] || ''),
        alamat: String(data[i][11] || ''),
        mataKuliahDiikuti: String(data[i][12] || '').split(',').map(s => s.trim()).filter(Boolean),
        foto: String(data[i][13] || '').trim()
      });
    }
    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function addMahasiswa(token, mhsData, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('mahasiswa');
    if (!sheet) {
      setupInitialData(customSheetId);
      sheet = ss.getSheetByName('mahasiswa');
    }
    const cleanNim = String(mhsData.nim || '').replace(/^'/, '').trim();
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]).replace(/^'/, '').trim() === cleanNim) {
        return { success: false, message: 'NIM sudah terdaftar di sistem.' };
      }
    }

    const mkStr = Array.isArray(mhsData.mataKuliahDiikuti) ? mhsData.mataKuliahDiikuti.join(', ') : String(mhsData.mataKuliahDiikuti || '');
    sheet.appendRow([
      mhsData.nama || '',
      "'" + cleanNim,
      "'" + String(mhsData.password || '123').replace(/^'/, ''),
      mhsData.kelasAngkatan || '',
      mhsData.jenisKelamin || 'Laki-laki',
      mhsData.tanggalLahir ? "'" + mhsData.tanggalLahir : '',
      mhsData.agama || '',
      mhsData.namaAyah || '',
      mhsData.namaIbu || '',
      "'" + String(mhsData.noHp || '').replace(/^'/, ''),
      mhsData.prodi || '',
      mhsData.alamat || '',
      mkStr,
      mhsData.foto || ''
    ]);
    invalidateSheetCaches(customSheetId);
    return { success: true, message: 'Data mahasiswa berhasil ditambahkan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function updateMahasiswa(token, oldNim, mhsData, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('mahasiswa');
    if (!sheet) return { success: false, message: 'Sheet mahasiswa tidak ditemukan.' };
    const data = sheet.getDataRange().getValues();
    const targetOldNim = String(oldNim).replace(/^'/, '').trim();
    const mkStr = Array.isArray(mhsData.mataKuliahDiikuti) ? mhsData.mataKuliahDiikuti.join(', ') : String(mhsData.mataKuliahDiikuti || '');

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]).replace(/^'/, '').trim() === targetOldNim) {
        sheet.getRange(i + 1, 1, 1, 14).setValues([[
          mhsData.nama || '',
          "'" + String(mhsData.nim || '').replace(/^'/, '').trim(),
          "'" + String(mhsData.password || '123').replace(/^'/, ''),
          mhsData.kelasAngkatan || '',
          mhsData.jenisKelamin || 'Laki-laki',
          mhsData.tanggalLahir ? "'" + mhsData.tanggalLahir : '',
          mhsData.agama || '',
          mhsData.namaAyah || '',
          mhsData.namaIbu || '',
          "'" + String(mhsData.noHp || '').replace(/^'/, ''),
          mhsData.prodi || '',
          mhsData.alamat || '',
          mkStr,
          mhsData.foto || ''
        ]]);
        invalidateSheetCaches(customSheetId);
        return { success: true, message: 'Data mahasiswa berhasil diperbarui.' };
      }
    }
    return { success: false, message: 'Mahasiswa tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function deleteMahasiswa(token, nim, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('mahasiswa');
    const data = sheet.getDataRange().getValues();
    const target = String(nim).replace(/^'/, '').trim();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]).replace(/^'/, '').trim() === target) {
        sheet.deleteRow(i + 1);
        invalidateSheetCaches(customSheetId);
        return { success: true, message: 'Data mahasiswa berhasil dihapus.' };
      }
    }
    return { success: false, message: 'Data tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// CRUD DOSEN & TENDIK (ADMIN) - DENGAN MATA KULIAH & FOTO
// ============================================================================
function getStaffList(token, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('users');
    if (!sheet) return { success: true, data: [] };
    const data = sheet.getDataRange().getValues();
    const list = [];
    for (let i = 1; i < data.length; i++) {
      const role = String(data[i][2] || '').trim();
      if (role === 'dosen' || role === 'tendik') {
        list.push({
          username: String(data[i][0] || '').replace(/^'/, '').trim(),
          password: String(data[i][1] || '').replace(/^'/, '').trim(),
          role: role,
          prodi: String(data[i][3] || ''),
          nama: String(data[i][4] || data[i][0]),
          mataKuliah: String(data[i][5] || '').split(',').map(s => s.trim()).filter(Boolean),
          foto: String(data[i][6] || '').trim()
        });
      }
    }
    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function addStaff(token, staffData, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('users');
    if (!sheet) {
      setupInitialData(customSheetId);
      sheet = ss.getSheetByName('users');
    }
    const cleanUser = String(staffData.username || '').replace(/^'/, '').trim();
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).replace(/^'/, '').trim() === cleanUser) {
        return { success: false, message: 'Username/NIDN/NIP sudah terdaftar.' };
      }
    }
    const mkStr = Array.isArray(staffData.mataKuliah) ? staffData.mataKuliah.join(', ') : String(staffData.mataKuliah || '');
    sheet.appendRow([
      "'" + cleanUser,
      "'" + String(staffData.password || '123').replace(/^'/, ''),
      staffData.role === 'tendik' ? 'tendik' : 'dosen',
      staffData.prodi || '',
      staffData.nama || cleanUser,
      mkStr,
      staffData.foto || ''
    ]);
    invalidateSheetCaches(customSheetId);
    return { success: true, message: 'Akun Dosen/Tendik berhasil ditambahkan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function updateStaff(token, oldUsername, staffData, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('users');
    const data = sheet.getDataRange().getValues();
    const targetOld = String(oldUsername).replace(/^'/, '').trim();
    const mkStr = Array.isArray(staffData.mataKuliah) ? staffData.mataKuliah.join(', ') : String(staffData.mataKuliah || '');

    for (let i = 1; i < data.length; i++) {
      const role = String(data[i][2] || '').trim();
      if (String(data[i][0]).replace(/^'/, '').trim() === targetOld && (role === 'dosen' || role === 'tendik')) {
        sheet.getRange(i + 1, 1, 1, 7).setValues([[
          "'" + String(staffData.username || '').replace(/^'/, '').trim(),
          "'" + String(staffData.password || '123').replace(/^'/, ''),
          staffData.role === 'tendik' ? 'tendik' : 'dosen',
          staffData.prodi || '',
          staffData.nama || '',
          mkStr,
          staffData.foto || ''
        ]]);
        invalidateSheetCaches(customSheetId);
        return { success: true, message: 'Akun Dosen/Tendik berhasil diperbarui.' };
      }
    }
    return { success: false, message: 'Data tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function deleteStaff(token, username, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('users');
    const data = sheet.getDataRange().getValues();
    const target = String(username).replace(/^'/, '').trim();
    for (let i = 1; i < data.length; i++) {
      const role = String(data[i][2] || '').trim();
      if (String(data[i][0]).replace(/^'/, '').trim() === target && (role === 'dosen' || role === 'tendik')) {
        sheet.deleteRow(i + 1);
        invalidateSheetCaches(customSheetId);
        return { success: true, message: 'Akun berhasil dihapus.' };
      }
    }
    return { success: false, message: 'Data tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function importMahasiswaBatch(token, rows, mode, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    if (!Array.isArray(rows) || rows.length === 0) {
      return { success: false, message: 'Tidak ada data mahasiswa untuk diimport.' };
    }
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('mahasiswa');
    if (!sheet) {
      setupInitialData(customSheetId);
      sheet = ss.getSheetByName('mahasiswa');
    }

    const existing = sheet.getDataRange().getValues();
    const rowByNim = {};
    for (let i = 1; i < existing.length; i++) {
      const n = String(existing[i][1] || '').replace(/^'/, '').trim();
      if (n) rowByNim[n] = i + 1;
    }

    let added = 0;
    let updated = 0;
    let skipped = 0;
    const toAppend = [];

    rows.forEach(item => {
      const cleanNim = String(item.nim || '').replace(/^'/, '').trim();
      const nama = String(item.nama || '').trim();
      if (!cleanNim || !nama) {
        skipped++;
        return;
      }
      const mkStr = Array.isArray(item.mataKuliahDiikuti)
        ? item.mataKuliahDiikuti.join(', ')
        : String(item.mataKuliahDiikuti || '');
      const rowValues = [
        nama,
        "'" + cleanNim,
        "'" + String(item.password || '123').replace(/^'/, ''),
        String(item.kelasAngkatan || '').trim(),
        item.jenisKelamin === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        item.tanggalLahir ? "'" + String(item.tanggalLahir).replace(/^'/, '').trim() : '',
        String(item.agama || '').trim(),
        String(item.namaAyah || '').trim(),
        String(item.namaIbu || '').trim(),
        item.noHp ? "'" + String(item.noHp).replace(/^'/, '').trim() : '',
        String(item.prodi || '').trim(),
        String(item.alamat || '').trim(),
        mkStr,
        String(item.foto || '').trim()
      ];

      if (rowByNim[cleanNim]) {
        if (mode === 'update') {
          const targetRow = rowByNim[cleanNim];
          if (!rowValues[13] && existing[targetRow - 1] && existing[targetRow - 1][13]) {
            rowValues[13] = existing[targetRow - 1][13];
          }
          sheet.getRange(targetRow, 1, 1, 14).setValues([rowValues]);
          updated++;
        } else {
          skipped++;
        }
      } else {
        rowByNim[cleanNim] = existing.length + toAppend.length + 1;
        toAppend.push(rowValues);
        added++;
      }
    });

    if (toAppend.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, 14).setValues(toAppend);
    }
    invalidateSheetCaches(customSheetId);

    return {
      success: true,
      added: added,
      updated: updated,
      skipped: skipped,
      message: 'Import selesai: ' + added + ' ditambahkan, ' + updated + ' diperbarui, ' + skipped + ' dilewati.'
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function importStaffBatch(token, rows, mode, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    if (!Array.isArray(rows) || rows.length === 0) {
      return { success: false, message: 'Tidak ada data Dosen/Tendik untuk diimport.' };
    }
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('users');
    if (!sheet) {
      setupInitialData(customSheetId);
      sheet = ss.getSheetByName('users');
    }

    const existing = sheet.getDataRange().getValues();
    const infoByUser = {};
    for (let i = 1; i < existing.length; i++) {
      const uname = String(existing[i][0] || '').replace(/^'/, '').trim().toLowerCase();
      if (uname) {
        infoByUser[uname] = { rowNum: i + 1, role: String(existing[i][2] || '').trim(), foto: existing[i][6] || '' };
      }
    }

    let added = 0;
    let updated = 0;
    let skipped = 0;
    const toAppend = [];

    rows.forEach(item => {
      const cleanUser = String(item.username || '').replace(/^'/, '').trim();
      const nama = String(item.nama || '').trim();
      if (!cleanUser || !nama) {
        skipped++;
        return;
      }
      const key = cleanUser.toLowerCase();
      const mkStr = Array.isArray(item.mataKuliah)
        ? item.mataKuliah.join(', ')
        : String(item.mataKuliah || '');
      const roleVal = String(item.role || '').toLowerCase() === 'tendik' ? 'tendik' : 'dosen';
      const rowValues = [
        "'" + cleanUser,
        "'" + String(item.password || '123').replace(/^'/, ''),
        roleVal,
        String(item.prodi || '').trim(),
        nama,
        mkStr,
        String(item.foto || '').trim()
      ];

      if (infoByUser[key]) {
        if (infoByUser[key].role === 'admin' || mode !== 'update') {
          skipped++;
        } else {
          if (!rowValues[6] && infoByUser[key].foto) {
            rowValues[6] = infoByUser[key].foto;
          }
          sheet.getRange(infoByUser[key].rowNum, 1, 1, 7).setValues([rowValues]);
          updated++;
        }
      } else {
        infoByUser[key] = { rowNum: existing.length + toAppend.length + 1, role: roleVal, foto: rowValues[6] };
        toAppend.push(rowValues);
        added++;
      }
    });

    if (toAppend.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, 7).setValues(toAppend);
    }
    invalidateSheetCaches(customSheetId);

    return {
      success: true,
      added: added,
      updated: updated,
      skipped: skipped,
      message: 'Import selesai: ' + added + ' ditambahkan, ' + updated + ' diperbarui, ' + skipped + ' dilewati.'
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// MONITORING REALTIME & LAPORAN (DENGAN KELAS/ANGKATAN & MATA KULIAH)
// ============================================================================
function getMonitoringRealtime(filterProdi, filterKelas, sortKelas, customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const mhsSheet = ss.getSheetByName('mahasiswa');
    const absSheet = ss.getSheetByName('absensi');
    if (!mhsSheet) return { success: true, data: [] };

    const mData = mhsSheet.getDataRange().getValues();
    const aData = absSheet ? absSheet.getDataRange().getValues() : [];

    const absMap = {};
    for (let i = 1; i < aData.length; i++) {
      if (!aData[i][0]) continue;
      if (formatDateYmd(aData[i][0]) === todayStr) {
        const nim = String(aData[i][1]).replace(/^'/, '').trim();
        absMap[nim] = {
          mataKuliah: String(aData[i][5] || '-'),
          jamDatang: formatTimeStr(aData[i][6], false) || '-',
          jamPulang: formatTimeStr(aData[i][7], false) || '-',
          keterangan: String(aData[i][8] || '-'),
          status: String(aData[i][9] || 'Hadir'),
          sesi: String(aData[i][10] || '-')
        };
      }
    }

    const result = [];
    for (let i = 1; i < mData.length; i++) {
      if (!mData[i][0]) continue;
      const nama = String(mData[i][0] || '');
      const nim = String(mData[i][1] || '').replace(/^'/, '').trim();
      const kelasAngkatan = String(mData[i][3] || '-');
      const prodi = String(mData[i][10] || '');

      if (filterProdi && prodi !== filterProdi) continue;
      if (filterKelas && kelasAngkatan !== filterKelas) continue;

      const info = absMap[nim];
      result.push({
        nama: nama,
        nim: nim,
        prodi: prodi,
        kelasAngkatan: kelasAngkatan,
        mataKuliah: info ? info.mataKuliah : '-',
        jamDatang: info ? info.jamDatang : '-',
        jamPulang: info ? info.jamPulang : '-',
        status: info ? info.status : 'Belum Absen',
        keterangan: info ? info.keterangan : '-',
        sesi: info ? info.sesi : '-'
      });
    }

    if (sortKelas === 'kelas_desc') {
      result.sort((a, b) => b.kelasAngkatan.localeCompare(a.kelasAngkatan) || a.nama.localeCompare(b.nama));
    } else {
      result.sort((a, b) => a.kelasAngkatan.localeCompare(b.kelasAngkatan) || a.nama.localeCompare(b.nama));
    }
    return { success: true, data: result };
  } catch (e) {
    return { success: false, message: e.toString() };
  }
}

function updateAbsensiStatus(token, nim, nama, prodi, kelasAngkatan, mataKuliah, newStatus, customSheetId) {
  try {
    verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('absensi');
    if (!sheet) {
      setupInitialData(customSheetId);
      sheet = ss.getSheetByName('absensi');
    }
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const data = sheet.getDataRange().getValues();
    const targetNim = String(nim).replace(/^'/, '').trim();

    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      if (formatDateYmd(data[i][0]) === todayStr && String(data[i][1]).replace(/^'/, '').trim() === targetNim) {
        if (newStatus === 'Belum Absen') {
          sheet.deleteRow(i + 1);
          return { success: true, message: 'Status direset ke Belum Absen.' };
        }
        sheet.getRange(i + 1, 10).setValue(newStatus);
        return { success: true, message: 'Status berhasil diperbarui.' };
      }
    }

    if (newStatus === 'Belum Absen') return { success: true, message: 'Status sudah Belum Absen.' };

    const nowFull = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'HH:mm:ss');
    sheet.appendRow([
      todayStr,
      "'" + targetNim,
      nama,
      prodi,
      kelasAngkatan || '-',
      mataKuliah || 'Umum',
      newStatus === 'Hadir' ? "'" + nowFull : '-',
      '',
      'Input Manual Dosen/Admin',
      newStatus,
      'Input Manual Dosen/Admin'
    ]);
    return { success: true, message: 'Status kehadiran dicatat.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getAbsensiList(filter, customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('absensi');
    if (!sheet) return { success: true, data: [] };
    const data = sheet.getDataRange().getValues();
    const f = filter || {};
    const list = [];

    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      const tgl = formatDateYmd(data[i][0]);
      const item = {
        tanggal: tgl,
        nim: String(data[i][1] || '').replace(/^'/, '').trim(),
        nama: String(data[i][2] || ''),
        prodi: String(data[i][3] || ''),
        kelasAngkatan: String(data[i][4] || '-'),
        mataKuliah: String(data[i][5] || 'Umum'),
        jamDatang: formatTimeStr(data[i][6], true) || '-',
        jamPulang: formatTimeStr(data[i][7], true) || '-',
        keterangan: String(data[i][8] || '-'),
        status: String(data[i][9] || 'Hadir'),
        sesi: String(data[i][10] || '-')
      };
      if (f.tanggalMulai && tgl < f.tanggalMulai) continue;
      if (f.tanggalAkhir && tgl > f.tanggalAkhir) continue;
      if (f.prodi && item.prodi !== f.prodi) continue;
      if (f.kelasAngkatan && item.kelasAngkatan !== f.kelasAngkatan) continue;
      if (f.mataKuliah && item.mataKuliah !== f.mataKuliah) continue;
      list.push(item);
    }

    if (f.sortBy === 'kelas_asc') {
      list.sort((a, b) => a.kelasAngkatan.localeCompare(b.kelasAngkatan) || b.tanggal.localeCompare(a.tanggal));
    } else if (f.sortBy === 'kelas_desc') {
      list.sort((a, b) => b.kelasAngkatan.localeCompare(a.kelasAngkatan) || b.tanggal.localeCompare(a.tanggal));
    } else if (f.sortBy === 'matkul_asc') {
      list.sort((a, b) => a.mataKuliah.localeCompare(b.mataKuliah) || b.tanggal.localeCompare(a.tanggal));
    } else {
      list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    }

    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.toString() };
  }
}

// ============================================================================
// ABSENSI DOSEN & TENDIK (GPS) + MONITORING
// ============================================================================
function getAbsensiDosenToday(token, customSheetId) {
  try {
    const auth = verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

    let isLibur = false;
    let keteranganLibur = '';
    const liburSheet = ss.getSheetByName('hari_libur');
    if (liburSheet) {
      const lData = liburSheet.getDataRange().getValues();
      for (let i = 1; i < lData.length; i++) {
        if (lData[i][0] && formatDateYmd(lData[i][0]) === todayStr) {
          isLibur = true;
          keteranganLibur = String(lData[i][1] || '');
          break;
        }
      }
    }

    const sheet = ss.getSheetByName('absensi_dosen');
    if (!sheet) return { success: true, data: null, isLibur: isLibur, keteranganLibur: keteranganLibur };
    const data = sheet.getDataRange().getValues();
    let rec = null;

    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      if (formatDateYmd(data[i][0]) === todayStr && String(data[i][1]).replace(/^'/, '').trim() === auth.identifier) {
        rec = {
          tanggal: todayStr,
          jamDatang: formatTimeStr(data[i][5], true),
          lokasiDatang: String(data[i][6] || '-'),
          jamPulang: formatTimeStr(data[i][7], true),
          lokasiPulang: String(data[i][8] || '-'),
          keterangan: String(data[i][9] || '-'),
          status: String(data[i][10] || 'Hadir')
        };
        break;
      }
    }
    return { success: true, data: rec, isLibur: isLibur, keteranganLibur: keteranganLibur };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function submitAbsensiDosen(token, tipe, lat, lng, customSheetId) {
  try {
    const auth = verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const nowObj = new Date();
    const todayStr = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'yyyy-MM-dd');
    const nowTime = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'HH:mm');
    const nowFull = Utilities.formatDate(nowObj, 'Asia/Jakarta', 'HH:mm:ss');

    if (lat === null || lat === undefined || lng === null || lng === undefined || lat === '' || lng === '') {
      return { success: false, message: 'Koordinat lokasi GPS tidak terdeteksi. Pastikan izin lokasi aktif.' };
    }
    const coordsStr = Number(lat).toFixed(6) + ',' + Number(lng).toFixed(6);

    const liburSheet = ss.getSheetByName('hari_libur');
    if (liburSheet) {
      const lData = liburSheet.getDataRange().getValues();
      for (let i = 1; i < lData.length; i++) {
        if (lData[i][0] && formatDateYmd(lData[i][0]) === todayStr) {
          return { success: false, message: 'Absensi DITUTUP. Hari ini libur: ' + lData[i][1] };
        }
      }
    }

    const usersSheet = ss.getSheetByName('users');
    const uData = usersSheet ? usersSheet.getDataRange().getValues() : [];
    let nama = auth.identifier;
    let role = auth.role;
    let prodi = 'Umum';
    for (let i = 1; i < uData.length; i++) {
      if (String(uData[i][0]).replace(/^'/, '').trim() === auth.identifier) {
        nama = String(uData[i][4] || uData[i][0]);
        role = String(uData[i][2] || auth.role);
        prodi = String(uData[i][3] || 'Umum');
        break;
      }
    }

    let sheet = ss.getSheetByName('absensi_dosen');
    if (!sheet) {
      sheet = ss.insertSheet('absensi_dosen');
      sheet.appendRow([
        'Tanggal', 'Username', 'Nama', 'Role', 'Prodi', 'Jam Datang',
        'Lokasi Datang (Lat,Lng)', 'Jam Pulang', 'Lokasi Pulang (Lat,Lng)',
        'Keterangan Waktu', 'Status'
      ]);
    }

    const config = getAppConfig(customSheetId).data;
    const data = sheet.getDataRange().getValues();
    let rowIdx = -1;
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      if (formatDateYmd(data[i][0]) === todayStr && String(data[i][1]).replace(/^'/, '').trim() === auth.identifier) {
        rowIdx = i + 1;
        break;
      }
    }

    if (tipe === 'datang') {
      if (rowIdx !== -1) return { success: false, message: 'Anda sudah mengisi absen datang hari ini.' };
      let ket = 'Tepat Waktu';
      if (nowTime > config.jam_masuk_akhir) {
        ket = 'Terlambat (' + calculateTimeDiff(config.jam_masuk_akhir, nowTime) + ' m)';
      }
      sheet.appendRow([todayStr, "'" + auth.identifier, nama, role, prodi, "'" + nowFull, coordsStr, '', '', ket, 'Hadir']);
      return { success: true, message: 'Absen Datang berhasil dicatat (' + nowFull + ')' };
    } else if (tipe === 'pulang') {
      if (rowIdx === -1) return { success: false, message: 'Anda belum mengisi absen datang hari ini.' };
      if (data[rowIdx - 1][7]) return { success: false, message: 'Anda sudah mengisi absen pulang hari ini.' };
      let ketBaru = String(data[rowIdx - 1][9] || 'Tepat Waktu');
      if (nowTime < config.jam_pulang_mulai) ketBaru += ' & Pulang Cepat';
      sheet.getRange(rowIdx, 8).setValue("'" + nowFull);
      sheet.getRange(rowIdx, 9).setValue(coordsStr);
      sheet.getRange(rowIdx, 10).setValue(ketBaru);
      return { success: true, message: 'Absen Pulang berhasil dicatat (' + nowFull + ')' };
    }
    return { success: false, message: 'Tipe absensi tidak valid.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getMonitoringAbsensiDosen(token, filterTanggal, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const targetDate = filterTanggal || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const sheet = ss.getSheetByName('absensi_dosen');
    if (!sheet) return { success: true, data: [] };
    const data = sheet.getDataRange().getValues();
    const list = [];
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      if (formatDateYmd(data[i][0]) === targetDate) {
        list.push({
          tanggal: targetDate,
          username: String(data[i][1] || '').replace(/^'/, '').trim(),
          nama: String(data[i][2] || ''),
          role: String(data[i][3] || 'dosen'),
          prodi: String(data[i][4] || 'Umum'),
          jamDatang: formatTimeStr(data[i][5], true) || '-',
          lokasiDatang: String(data[i][6] || ''),
          jamPulang: formatTimeStr(data[i][7], true) || '-',
          lokasiPulang: String(data[i][8] || ''),
          keterangan: String(data[i][9] || '-'),
          status: String(data[i][10] || 'Hadir')
        });
      }
    }
    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// PENGUMUMAN & INFORMASI (TEKS, GAMBAR, VIDEO) - CRUD ADMIN
// ============================================================================
function getPengumumanList(targetRoleFilter, customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('pengumuman');
    if (!sheet) return { success: true, data: [] };
    const data = sheet.getDataRange().getValues();
    const list = [];
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      const target = String(data[i][5] || 'semua').trim();
      if (targetRoleFilter && target !== 'semua' && target !== targetRoleFilter) continue;
      list.push({
        id: String(data[i][0]),
        judul: String(data[i][1] || ''),
        isi: String(data[i][2] || ''),
        tipeMedia: String(data[i][3] || 'teks'),
        mediaUrl: String(data[i][4] || ''),
        targetRole: target,
        tanggal: formatDateYmd(data[i][6]),
        penulis: String(data[i][7] || 'Admin')
      });
    }
    list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.toString(), data: [] };
  }
}

function addPengumuman(token, payload, customSheetId) {
  try {
    const auth = verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('pengumuman');
    if (!sheet) {
      sheet = ss.insertSheet('pengumuman');
      sheet.appendRow(['ID', 'Judul', 'Isi', 'Tipe_Media', 'Media_URL', 'Target_Role', 'Tanggal', 'Penulis']);
    }
    const id = 'INFO-' + Utilities.getUuid().substring(0, 8).toUpperCase();
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    sheet.appendRow([
      id,
      payload.judul || '',
      payload.isi || '',
      payload.tipeMedia || 'teks',
      payload.mediaUrl || '',
      payload.targetRole || 'semua',
      todayStr,
      payload.penulis || auth.identifier
    ]);
    return { success: true, message: 'Pengumuman berhasil ditambahkan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function updatePengumuman(token, id, payload, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('pengumuman');
    if (!sheet) return { success: false, message: 'Sheet pengumuman belum ada.' };
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(id)) {
        sheet.getRange(i + 1, 2, 1, 5).setValues([[
          payload.judul || '',
          payload.isi || '',
          payload.tipeMedia || 'teks',
          payload.mediaUrl || '',
          payload.targetRole || 'semua'
        ]]);
        return { success: true, message: 'Pengumuman berhasil diperbarui.' };
      }
    }
    return { success: false, message: 'Pengumuman tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function deletePengumuman(token, id, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('pengumuman');
    if (!sheet) return { success: false, message: 'Sheet pengumuman belum ada.' };
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(id)) {
        sheet.deleteRow(i + 1);
        return { success: true, message: 'Pengumuman berhasil dihapus.' };
      }
    }
    return { success: false, message: 'Pengumuman tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// HARI LIBUR
// ============================================================================
function getHariLibur(customSheetId) {
  try {
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('hari_libur');
    if (!sheet) return { success: true, data: [] };
    const data = sheet.getDataRange().getValues();
    const list = [];
    for (let i = 1; i < data.length; i++) {
      if (data[i][0]) {
        list.push({ tanggal: formatDateYmd(data[i][0]), keterangan: String(data[i][1] || '') });
      }
    }
    list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.toString(), data: [] };
  }
}

function addHariLibur(token, tanggal, keterangan, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('hari_libur');
    if (!sheet) {
      sheet = ss.insertSheet('hari_libur');
      sheet.appendRow(['Tanggal', 'Keterangan']);
    }
    sheet.appendRow(["'" + tanggal, keterangan]);
    return { success: true, message: 'Hari libur berhasil ditambahkan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function deleteHariLibur(token, tanggalStr, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('hari_libur');
    if (!sheet) return { success: false, message: 'Sheet hari_libur tidak ditemukan.' };
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] && formatDateYmd(data[i][0]) === tanggalStr) {
        sheet.deleteRow(i + 1);
        return { success: true, message: 'Hari libur berhasil dihapus.' };
      }
    }
    return { success: false, message: 'Data tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// JADWAL MATA KULIAH & SINKRONISASI PRESENSI DOSEN / MAHASISWA
// ============================================================================
function syncJadwalToMembersSheet(ss, jadwalItem) {
  const mk = String(jadwalItem.mataKuliah || '').trim();
  if (!mk) return;

  // 1. Sync ke profil dosen/tendik di sheet 'users'
  const usersSheet = ss.getSheetByName('users');
  const targetDosen = String(jadwalItem.dosenUsername || '').replace(/^'/, '').trim();
  if (usersSheet && targetDosen) {
    const uData = usersSheet.getDataRange().getValues();
    for (let i = 1; i < uData.length; i++) {
      if (String(uData[i][0]).replace(/^'/, '').trim() === targetDosen) {
        const list = String(uData[i][5] || '').split(',').map(s => s.trim()).filter(Boolean);
        if (list.indexOf(mk) === -1) {
          list.push(mk);
          usersSheet.getRange(i + 1, 6).setValue(list.join(', '));
        }
        break;
      }
    }
  }

  // 2. Sync ke seluruh mahasiswa dalam kelas/angkatan di sheet 'mahasiswa'
  const mhsSheet = ss.getSheetByName('mahasiswa');
  const targetKelas = String(jadwalItem.kelasAngkatan || '').trim().toLowerCase();
  if (mhsSheet && targetKelas) {
    const mData = mhsSheet.getDataRange().getValues();
    for (let i = 1; i < mData.length; i++) {
      if (!mData[i][0]) continue;
      if (String(mData[i][3] || '').trim().toLowerCase() === targetKelas) {
        const list = String(mData[i][12] || '').split(',').map(s => s.trim()).filter(Boolean);
        if (list.indexOf(mk) === -1) {
          list.push(mk);
          mhsSheet.getRange(i + 1, 13).setValue(list.join(', '));
        }
      }
    }
  }
}

function getJadwalList(token, customSheetId) {
  try {
    const auth = verifyUser(token, ['admin', 'dosen', 'tendik', 'mahasiswa'], customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('jadwal_kuliah');
    if (!sheet) return { success: true, data: [] };

    const data = sheet.getDataRange().getValues();
    const list = [];
    let filterKelas = '';
    if (auth.role === 'mahasiswa') {
      const mhsSheet = ss.getSheetByName('mahasiswa');
      if (mhsSheet) {
        const mData = mhsSheet.getDataRange().getValues();
        for (let m = 1; m < mData.length; m++) {
          if (String(mData[m][1]).replace(/^'/, '').trim() === auth.identifier) {
            filterKelas = String(mData[m][3] || '').trim().toLowerCase();
            break;
          }
        }
      }
    }

    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      const item = {
        id: String(data[i][0]),
        mataKuliah: String(data[i][1] || ''),
        kelasAngkatan: String(data[i][2] || ''),
        prodi: String(data[i][3] || ''),
        dosenUsername: String(data[i][4] || '').replace(/^'/, '').trim(),
        dosenNama: String(data[i][5] || ''),
        hari: String(data[i][6] || 'Senin'),
        jamMulai: formatTimeStr(data[i][7], false) || '08:00',
        jamSelesai: formatTimeStr(data[i][8], false) || '10:30',
        ruangan: String(data[i][9] || '-')
      };
      if ((auth.role === 'dosen' || auth.role === 'tendik') && item.dosenUsername !== auth.identifier) {
        continue;
      }
      if (auth.role === 'mahasiswa' && filterKelas && item.kelasAngkatan.trim().toLowerCase() !== filterKelas) {
        continue;
      }
      list.push(item);
    }

    const dayOrder = { Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
    list.sort((a, b) => ((dayOrder[a.hari] || 99) - (dayOrder[b.hari] || 99)) || a.jamMulai.localeCompare(b.jamMulai));
    return { success: true, data: list };
  } catch (e) {
    return { success: false, message: e.message, data: [] };
  }
}

function addJadwal(token, payload, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    let sheet = ss.getSheetByName('jadwal_kuliah');
    if (!sheet) {
      setupInitialData(customSheetId);
      sheet = ss.getSheetByName('jadwal_kuliah');
    }
    const id = 'JDW-' + Utilities.getUuid().substring(0, 8).toUpperCase();
    const row = [
      id,
      payload.mataKuliah || '',
      payload.kelasAngkatan || '',
      payload.prodi || '',
      "'" + String(payload.dosenUsername || '').replace(/^'/, '').trim(),
      payload.dosenNama || '',
      payload.hari || 'Senin',
      "'" + (payload.jamMulai || '08:00'),
      "'" + (payload.jamSelesai || '10:30'),
      payload.ruangan || '-'
    ];
    sheet.appendRow(row);
    if (payload.syncToMembers !== false) {
      syncJadwalToMembersSheet(ss, payload);
    }
    invalidateSheetCaches(customSheetId);
    return { success: true, message: 'Jadwal mata kuliah berhasil ditambahkan dan disinkronkan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function updateJadwal(token, id, payload, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('jadwal_kuliah');
    if (!sheet) return { success: false, message: 'Sheet jadwal_kuliah tidak ditemukan.' };
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(id)) {
        sheet.getRange(i + 1, 2, 1, 9).setValues([[
          payload.mataKuliah || '',
          payload.kelasAngkatan || '',
          payload.prodi || '',
          "'" + String(payload.dosenUsername || '').replace(/^'/, '').trim(),
          payload.dosenNama || '',
          payload.hari || 'Senin',
          "'" + (payload.jamMulai || '08:00'),
          "'" + (payload.jamSelesai || '10:30'),
          payload.ruangan || '-'
        ]]);
        if (payload.syncToMembers !== false) {
          syncJadwalToMembersSheet(ss, payload);
        }
        invalidateSheetCaches(customSheetId);
        return { success: true, message: 'Jadwal mata kuliah berhasil diperbarui dan disinkronkan.' };
      }
    }
    return { success: false, message: 'Jadwal tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function deleteJadwal(token, id, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('jadwal_kuliah');
    if (!sheet) return { success: false, message: 'Sheet jadwal_kuliah tidak ditemukan.' };
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(id)) {
        sheet.deleteRow(i + 1);
        invalidateSheetCaches(customSheetId);
        return { success: true, message: 'Jadwal mata kuliah berhasil dihapus.' };
      }
    }
    return { success: false, message: 'Jadwal tidak ditemukan.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function resyncAllJadwal(token, customSheetId) {
  try {
    verifyUser(token, 'admin', customSheetId);
    const ss = getSpreadsheet(customSheetId);
    const sheet = ss.getSheetByName('jadwal_kuliah');
    if (!sheet) return { success: true, count: 0, message: 'Belum ada data jadwal.' };
    const data = sheet.getDataRange().getValues();
    let count = 0;
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      syncJadwalToMembersSheet(ss, {
        mataKuliah: data[i][1],
        kelasAngkatan: data[i][2],
        dosenUsername: String(data[i][4] || '').replace(/^'/, '').trim()
      });
      count++;
    }
    invalidateSheetCaches(customSheetId);
    return { success: true, count: count, message: count + ' jadwal disinkronkan ke dosen & mahasiswa kelas terkait.' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ============================================================================
// SINGLE-ROUNDTRIP BUNDLE RPCs (MEMPERCEPAT PEMUATAN LAYAR WEB APP)
// ============================================================================
function getDosenDashboardBundle(token, customSheetId) {
  try {
    const statsRes = getDosenDashboardCourseStats(token, customSheetId);
    if (!statsRes || !statsRes.success) return statsRes;
    const infoRes = getPengumumanList('dosen', customSheetId);
    const jadwalRes = getJadwalList(token, customSheetId);
    return {
      success: true,
      courseStats: statsRes.data || [],
      pengumuman: (infoRes && infoRes.data) || [],
      jadwal: (jadwalRes && jadwalRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getMahasiswaDashboardBundle(token, nimInput, customSheetId) {
  try {
    const dashRes = getMahasiswaDashboardData(token, nimInput, customSheetId);
    if (!dashRes || !dashRes.success) return dashRes;
    const infoRes = getPengumumanList('mahasiswa', customSheetId);
    const jadwalRes = getJadwalList(token, customSheetId);
    return {
      success: true,
      dashboard: dashRes,
      pengumuman: (infoRes && infoRes.data) || [],
      jadwal: (jadwalRes && jadwalRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getBuatQrBundle(token, customSheetId) {
  try {
    const opts = getDropdownOptions(customSheetId);
    const jRes = getJadwalList(token, customSheetId);
    return {
      success: true,
      dropdowns: { prodiList: opts.prodiList || [], kelasList: opts.kelasList || [], mataKuliahList: opts.mataKuliahList || [] },
      jadwal: (jRes && jRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getStaffScannerBundle(token, customSheetId) {
  try {
    verifyUser(token, ['dosen', 'tendik', 'admin'], customSheetId);
    const opts = getDropdownOptions(customSheetId);
    const jRes = getJadwalList(token, customSheetId);
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const absRes = getAbsensiList({ tanggal: todayStr }, customSheetId);
    return {
      success: true,
      dropdowns: { prodiList: opts.prodiList || [], kelasList: opts.kelasList || [], mataKuliahList: opts.mataKuliahList || [] },
      jadwal: (jRes && jRes.data) || [],
      todayAbsensi: (absRes && absRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getJadwalAdminBundle(token, customSheetId) {
  try {
    const jRes = getJadwalList(token, customSheetId);
    const sRes = getStaffList(token, customSheetId);
    if (!jRes || !jRes.success) return jRes;
    return {
      success: true,
      jadwal: jRes.data || [],
      staff: (sRes && sRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getMonitoringBundle(filterProdi, filterKelas, sortKelas, customSheetId) {
  try {
    const opts = getDropdownOptions(customSheetId);
    const monRes = getMonitoringRealtime(filterProdi, filterKelas, sortKelas, customSheetId);
    return {
      success: true,
      dropdowns: { prodiList: opts.prodiList || [], kelasList: opts.kelasList || [], mataKuliahList: opts.mataKuliahList || [] },
      rows: (monRes && monRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getLaporanBundle(filter, customSheetId) {
  try {
    const opts = getDropdownOptions(customSheetId);
    const lapRes = getAbsensiList(filter, customSheetId);
    return {
      success: true,
      dropdowns: { prodiList: opts.prodiList || [], kelasList: opts.kelasList || [], mataKuliahList: opts.mataKuliahList || [] },
      rows: (lapRes && lapRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function getPengaturanBundle(customSheetId) {
  try {
    const cfgRes = getAppConfig(customSheetId);
    const libRes = getHariLibur(customSheetId);
    return {
      success: true,
      config: (cfgRes && cfgRes.data) || getDefaultConfigObject(),
      hariLibur: (libRes && libRes.data) || []
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}
