import { requireSupabase, supabase } from './supabase';
import { parseGeolocationConfig, validateGeolocationRadius } from './geolocation';
import type {
  AbsensiDosenRecord,
  AbsensiRecord,
  ActiveQrSessionRecord,
  AppConfig,
  CourseStat,
  DailyAttendancePoint,
  DropdownOptions,
  HariLiburRecord,
  JadwalRecord,
  MahasiswaCourseProgress,
  MahasiswaRecord,
  PengajuanIzinRecord,
  PengumumanRecord,
  ProdiAttendanceStat,
  RoleStats,
  StaffRecord,
  UserProfile,
} from '../types';

export const DEFAULT_CONFIG: AppConfig = {
  jam_masuk_mulai: '06:00',
  jam_masuk_akhir: '08:00',
  jam_pulang_mulai: '15:00',
  jam_pulang_akhir: '21:00',
  app_name: 'E-ABSENSI KAMPUS',
  app_subtitle: 'UNIVERSITAS DIGITAL INDONESIA',
  app_logo: '',
  app_bg: '/src/assets/images/campus_login_bg_1795782483589.jpg',
  geolokasi_aktif: false,
  geolokasi_lat: '',
  geolokasi_lng: '',
  geolokasi_radius_m: 100,
  geolokasi_nama_lokasi: 'Kampus Utama',
};

export function getJakartaTodayYmd(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export function getJakartaTimeParts(): { hhmm: string; full: string } {
  const now = new Date();
  const full = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
  return { hhmm: full.slice(0, 5), full };
}

export function getJakartaDayName():
  | 'Senin'
  | 'Selasa'
  | 'Rabu'
  | 'Kamis'
  | 'Jumat'
  | 'Sabtu'
  | 'Minggu' {
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
  }).format(new Date());
  const map: Record<string, 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu'> = {
    Mon: 'Senin',
    Tue: 'Selasa',
    Wed: 'Rabu',
    Thu: 'Kamis',
    Fri: 'Jumat',
    Sat: 'Sabtu',
    Sun: 'Minggu',
  };
  return map[short] || 'Senin';
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  if (isNaN(h)) return 0;
  return h * 60 + (isNaN(m) ? 0 : m);
}

function calcMinutesDiff(startHhmm: string, endHhmm: string): number {
  const [h1, m1] = String(startHhmm || '00:00').split(':').map(Number);
  const [h2, m2] = String(endHhmm || '00:00').split(':').map(Number);
  if (isNaN(h1) || isNaN(h2)) return 0;
  return h2 * 60 + (m2 || 0) - (h1 * 60 + (m1 || 0));
}

// ============================================================================
// CONFIG
// ============================================================================
export async function fetchAppConfig(): Promise<AppConfig> {
  if (!supabase) return DEFAULT_CONFIG;
  const { data, error } = await supabase.from('app_config').select('key, value');
  if (error || !data) return DEFAULT_CONFIG;
  const cfg: AppConfig = { ...DEFAULT_CONFIG };
  for (const row of data) {
    const key = String(row.key || '') as keyof AppConfig;
    const rawVal = row.value !== null && row.value !== undefined ? String(row.value).trim() : '';

    if (key === 'geolokasi_aktif') {
      cfg.geolokasi_aktif = rawVal === 'true' || rawVal === '1';
      continue;
    }
    if (key === 'geolokasi_radius_m') {
      const parsedNum = Number(rawVal);
      cfg.geolokasi_radius_m =
        Number.isFinite(parsedNum) && parsedNum >= 10 ? Math.round(parsedNum) : 100;
      continue;
    }
    if (key === 'geolokasi_lat' || key === 'geolokasi_lng' || key === 'geolokasi_nama_lokasi') {
      cfg[key] = rawVal;
      continue;
    }
    if (key in cfg && rawVal !== '') {
      cfg[key] = rawVal as never;
    }
  }
  return cfg;
}

export async function saveAppConfig(newConfig: AppConfig): Promise<void> {
  const sb = requireSupabase();
  const parsedGeo = parseGeolocationConfig(newConfig);
  if (parsedGeo.enabled && !parsedGeo.isTargetValid) {
    throw new Error(
      'Titik koordinat Latitude dan Longitude yang valid wajib diisi sebelum mengaktifkan validasi geolokasi.'
    );
  }

  const sanitizedRadius =
    Number.isFinite(Number(newConfig.geolokasi_radius_m)) &&
    Number(newConfig.geolokasi_radius_m) >= 10
      ? Math.round(Number(newConfig.geolokasi_radius_m))
      : 100;

  const entries: Array<{ key: keyof AppConfig; value: string; description: string }> = [
    { key: 'app_name', value: newConfig.app_name || '', description: 'Nama Utama Aplikasi' },
    {
      key: 'app_subtitle',
      value: newConfig.app_subtitle || '',
      description: 'Sub-judul / Nama Kampus',
    },
    { key: 'app_logo', value: newConfig.app_logo || '', description: 'URL Logo Kampus' },
    { key: 'app_bg', value: newConfig.app_bg || '', description: 'URL Background Login' },
    {
      key: 'jam_masuk_mulai',
      value: newConfig.jam_masuk_mulai || '06:00',
      description: 'Waktu absen datang dibuka',
    },
    {
      key: 'jam_masuk_akhir',
      value: newConfig.jam_masuk_akhir || '08:00',
      description: 'Batas waktu terlambat',
    },
    {
      key: 'jam_pulang_mulai',
      value: newConfig.jam_pulang_mulai || '15:00',
      description: 'Waktu absen pulang dibuka',
    },
    {
      key: 'jam_pulang_akhir',
      value: newConfig.jam_pulang_akhir || '21:00',
      description: 'Batas akhir absen pulang',
    },
    {
      key: 'geolokasi_aktif',
      value: newConfig.geolokasi_aktif ? 'true' : 'false',
      description: 'Aktifkan validasi radius lokasi geolokasi (true/false)',
    },
    {
      key: 'geolokasi_lat',
      value: (newConfig.geolokasi_lat || '').trim(),
      description: 'Latitude titik pusat lokasi presensi',
    },
    {
      key: 'geolokasi_lng',
      value: (newConfig.geolokasi_lng || '').trim(),
      description: 'Longitude titik pusat lokasi presensi',
    },
    {
      key: 'geolokasi_radius_m',
      value: String(sanitizedRadius),
      description: 'Radius maksimal presensi dalam meter (default 100m)',
    },
    {
      key: 'geolokasi_nama_lokasi',
      value: (newConfig.geolokasi_nama_lokasi || 'Kampus Utama').trim(),
      description: 'Nama titik lokasi presensi',
    },
  ];
  const rows = entries.map((e) => ({
    key: e.key,
    value: e.value,
    description: e.description,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await sb.from('app_config').upsert(rows, { onConflict: 'key' });
  if (error) throw new Error(error.message);
}

// ============================================================================
// AUTHENTICATION & PROFILES
// ============================================================================
export async function fetchCurrentProfile(userId?: string): Promise<UserProfile | null> {
  const sb = requireSupabase();
  let uid = userId;
  let authUser: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
  } | null = null;

  if (!uid) {
    const { data: userData } = await sb.auth.getUser();
    uid = userData.user?.id;
    authUser = userData.user ?? null;
  }
  if (!uid) return null;

  const mapProfile = (row: Record<string, unknown>): UserProfile => ({
    id: String(row.id),
    email: String(row.email || ''),
    username: String(row.username || row.nim || row.email || ''),
    nim: row.nim ? String(row.nim) : null,
    nama: String(row.nama || row.email || ''),
    role: row.role as UserProfile['role'],
    prodi: String(row.prodi || ''),
    kelasAngkatan: String(row.kelas_angkatan || ''),
    mataKuliah: Array.isArray(row.mata_kuliah) ? (row.mata_kuliah as string[]) : [],
    foto: String(row.foto_url || ''),
  });

  const { data, error } = await sb
    .from('profiles')
    .select('id, email, username, nim, nama, role, prodi, kelas_angkatan, mata_kuliah, foto_url')
    .eq('id', uid)
    .maybeSingle();

  if (error) {
    if (/does not exist|could not find the table/i.test(error.message)) {
      throw new Error(
        'Tabel public.profiles belum ada di database Supabase yang terhubung. Jalankan seluruh skrip supabase/schema.sql di SQL Editor Supabase.'
      );
    }
    if (/permission denied/i.test(error.message)) {
      throw new Error(
        'Izin akses tabel database belum diberikan ke role authenticated (permission denied for table profiles). Jalankan ulang skrip GRANT & RLS terbaru dari supabase/schema.sql di SQL Editor Supabase.'
      );
    }
    throw new Error('Gagal membaca profil akun: ' + error.message);
  }

  if (data) {
    return mapProfile(data as unknown as Record<string, unknown>);
  }

  // Self-heal: jika user sudah login di auth.users namun baris public.profiles belum ada
  const { data: ensured, error: ensureErr } = await sb.rpc('ensure_my_profile');
  if (!ensureErr && ensured) {
    return mapProfile(ensured as unknown as Record<string, unknown>);
  }

  if (!authUser) {
    const { data: userData } = await sb.auth.getUser();
    authUser = userData.user ?? null;
  }

  if (authUser && authUser.id === uid) {
    const meta = authUser.user_metadata || {};
    const email = String(authUser.email || '').toLowerCase();
    const rawRole = String(meta.role || '').toLowerCase();
    const safeRole: 'dosen' | 'tendik' | 'mahasiswa' =
      rawRole === 'dosen' || rawRole === 'tendik' ? rawRole : 'mahasiswa';
    const rawUsername = String(meta.username || '').trim();
    const rawNim = String(meta.nim || '').trim();
    const fallbackUsername =
      safeRole !== 'mahasiswa'
        ? rawUsername || (email.includes('@') ? email.split('@')[0] : uid.slice(0, 8))
        : null;

    const { data: inserted } = await sb
      .from('profiles')
      .insert({
        id: uid,
        email,
        username: fallbackUsername,
        nim: safeRole === 'mahasiswa' ? rawNim || null : null,
        nama: String(meta.nama || '').trim() || (email.split('@')[0] || 'Pengguna'),
        role: safeRole,
        prodi: String(meta.prodi || '').trim(),
        kelas_angkatan: String(meta.kelas_angkatan || '').trim(),
      })
      .select('id, email, username, nim, nama, role, prodi, kelas_angkatan, mata_kuliah, foto_url')
      .maybeSingle();

    if (inserted) {
      return mapProfile(inserted as unknown as Record<string, unknown>);
    }
  }

  return null;
}

export async function loginWithIdentifier(
  identifier: string,
  password: string,
  roleGroup: 'mahasiswa' | 'staff'
): Promise<UserProfile> {
  const sb = requireSupabase();
  const cleanId = identifier.trim();
  if (!cleanId || !password) {
    throw new Error('Kredensial dan password wajib diisi.');
  }

  let resolvedEmail = cleanId;
  if (!cleanId.includes('@')) {
    const { data: emailRes, error: rpcErr } = await sb.rpc('resolve_login_email', {
      p_identifier: cleanId,
      p_role_group: roleGroup,
    });
    if (rpcErr) {
      throw new Error('Gagal memeriksa akun: ' + rpcErr.message);
    }
    if (!emailRes) {
      throw new Error(
        roleGroup === 'mahasiswa'
          ? 'NIM tidak ditemukan. Pastikan NIM sudah terdaftar atau gunakan email akun Anda.'
          : 'Username / NIDN / NIP tidak ditemukan. Gunakan email terdaftar jika belum memiliki username.'
      );
    }
    resolvedEmail = String(emailRes);
  }

  const { data: authData, error: signErr } = await sb.auth.signInWithPassword({
    email: resolvedEmail.trim().toLowerCase(),
    password,
  });

  if (signErr || !authData.user) {
    const rawMsg = signErr?.message || '';
    if (/invalid login credentials/i.test(rawMsg)) {
      throw new Error(
        'Email/Username atau Password salah (Invalid login credentials). Pastikan huruf besar/kecil password sesuai, atau jalankan ulang blok akun Admin pada supabase/schema.sql di SQL Editor Supabase.'
      );
    }
    if (/email not confirmed/i.test(rawMsg)) {
      throw new Error(
        'Email akun belum dikonfirmasi. Buka link konfirmasi di inbox email Anda atau nonaktifkan "Confirm email" di Supabase Authentication → Providers → Email.'
      );
    }
    throw new Error(rawMsg || 'Kredensial atau password salah.');
  }

  const profile = await fetchCurrentProfile(authData.user.id);
  if (!profile) {
    throw new Error('Profil akun belum tersedia di tabel profiles. Jalankan skema SQL Supabase terlebih dahulu.');
  }

  if (roleGroup === 'mahasiswa' && profile.role !== 'mahasiswa') {
    await sb.auth.signOut();
    throw new Error('Akun ini terdaftar sebagai ' + profile.role.toUpperCase() + '. Gunakan tab Dosen / Tendik / Admin.');
  }
  if (roleGroup === 'staff' && profile.role === 'mahasiswa') {
    await sb.auth.signOut();
    throw new Error('Akun ini terdaftar sebagai Mahasiswa. Gunakan tab Mahasiswa.');
  }

  return profile;
}

export async function registerUserAccount(params: {
  email: string;
  password: string;
  nama: string;
  role: 'mahasiswa' | 'dosen' | 'tendik' | 'admin';
  nim?: string;
  username?: string;
  prodi?: string;
  kelasAngkatan?: string;
}): Promise<{ needsEmailConfirm: boolean; profile: UserProfile | null }> {
  const sb = requireSupabase();
  const cleanEmail = params.email.trim().toLowerCase();
  const identifierToCheck =
    params.role === 'mahasiswa' ? params.nim?.trim() : params.username?.trim();

  if (identifierToCheck) {
    const { data: existingEmail } = await sb.rpc('resolve_login_email', {
      p_identifier: identifierToCheck,
      p_role_group: params.role === 'mahasiswa' ? 'mahasiswa' : 'staff',
    });
    if (existingEmail && String(existingEmail).toLowerCase() !== cleanEmail) {
      throw new Error(
        params.role === 'mahasiswa'
          ? `NIM ${identifierToCheck} sudah terdaftar pada akun lain.`
          : `Username ${identifierToCheck} sudah terdaftar pada akun lain.`
      );
    }
  }

  const { data, error } = await sb.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: {
      emailRedirectTo: window.location.origin,
      data: {
        nama: params.nama.trim(),
        role: params.role,
        nim: params.nim?.trim() || '',
        username: params.username?.trim() || '',
        prodi: params.prodi?.trim() || '',
        kelas_angkatan: params.kelasAngkatan?.trim() || '',
      },
    },
  });

  if (error) {
    if (/database error saving new user/i.test(error.message)) {
      throw new Error(
        'Gagal menyimpan user baru di database (trigger handle_new_user). Jalankan ulang skrip terbaru dari supabase/schema.sql di SQL Editor Supabase untuk memperbaikinya.'
      );
    }
    throw new Error(error.message);
  }
  if (!data.session) {
    return { needsEmailConfirm: true, profile: null };
  }
  const profile = await fetchCurrentProfile(data.user?.id);
  return { needsEmailConfirm: false, profile };
}

export async function checkHasAnyAdmin(): Promise<boolean> {
  if (!supabase) return true;
  const { data, error } = await supabase.rpc('has_any_admin');
  if (error) return true;
  return Boolean(data);
}

export async function claimInitialAdmin(): Promise<string> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('claim_initial_admin');
  if (error) throw new Error(error.message);
  const res = data as { success: boolean; message: string };
  if (!res.success) throw new Error(res.message);
  return res.message;
}

export async function signOutAccount(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

// ============================================================================
// DROPDOWNS & DASHBOARDS
// ============================================================================
export async function fetchDropdownOptions(): Promise<DropdownOptions> {
  const sb = requireSupabase();
  const [mhsRes, staffRes, jadwalRes, absRes] = await Promise.all([
    sb.from('mahasiswa').select('prodi, kelas_angkatan, mata_kuliah_diikuti'),
    sb.from('staff_directory').select('prodi, mata_kuliah'),
    sb.from('jadwal_kuliah').select('mata_kuliah, kelas_angkatan, prodi'),
    sb.from('absensi').select('mata_kuliah').limit(250),
  ]);

  const prodiSet = new Set<string>();
  const kelasSet = new Set<string>();
  const mkSet = new Set<string>();

  for (const m of mhsRes.data || []) {
    if (m.prodi) prodiSet.add(String(m.prodi).trim());
    if (m.kelas_angkatan) kelasSet.add(String(m.kelas_angkatan).trim());
    if (Array.isArray(m.mata_kuliah_diikuti)) {
      m.mata_kuliah_diikuti.forEach((mk: string) => mk.trim() && mkSet.add(mk.trim()));
    }
  }
  for (const s of staffRes.data || []) {
    if (s.prodi) prodiSet.add(String(s.prodi).trim());
    if (Array.isArray(s.mata_kuliah)) {
      s.mata_kuliah.forEach((mk: string) => mk.trim() && mkSet.add(mk.trim()));
    }
  }
  for (const j of jadwalRes.data || []) {
    if (j.mata_kuliah) mkSet.add(String(j.mata_kuliah).trim());
    if (j.kelas_angkatan) kelasSet.add(String(j.kelas_angkatan).trim());
    if (j.prodi) prodiSet.add(String(j.prodi).trim());
  }
  for (const a of absRes.data || []) {
    if (a.mata_kuliah) mkSet.add(String(a.mata_kuliah).trim());
  }

  return {
    prodiList: Array.from(prodiSet).sort(),
    kelasList: Array.from(kelasSet).sort(),
    mataKuliahList: Array.from(mkSet).sort(),
  };
}

export async function fetchAdminOverview(): Promise<{
  mahasiswa: RoleStats;
  dosen: RoleStats;
  tendik: RoleStats;
  recentAbsensi: AbsensiRecord[];
  dailyTrend: DailyAttendancePoint[];
  prodiStatsToday: ProdiAttendanceStat[];
  prodiStats7d: ProdiAttendanceStat[];
  summaryInsights: {
    totalMahasiswaAktif: number;
    mahasiswaAkunAktif: number;
    mahasiswaHadirHariIni: number;
    dosenBertugasHariIni: number;
    dosenTerjadwalHariIni: number;
    dosenHadirHariIni: number;
    hariIni: string;
    totalKelasHariIni: number;
    dosenBertugasList: string[];
  };
}> {
  const sb = requireSupabase();
  const today = getJakartaTodayYmd(0);
  const sevenDaysAgo = getJakartaTodayYmd(-6);
  const todayDayName = getJakartaDayName();

  const [mhsRes, staffRes, absMhsRes, absDosenRes, mhsProfilesCountRes, todayJadwalRes] =
    await Promise.all([
      sb.from('mahasiswa').select('nim, prodi'),
      sb.from('staff_directory').select('username, role, nama'),
      sb
        .from('absensi')
        .select(
          'id, tanggal, nim, nama, prodi, kelas_angkatan, mata_kuliah, jam_datang, jam_pulang, keterangan_waktu, status, pembuat_sesi_qr, created_at'
        )
        .gte('tanggal', sevenDaysAgo)
        .lte('tanggal', today)
        .order('created_at', { ascending: false }),
      sb.from('absensi_dosen').select('username, role, nama, status').eq('tanggal', today),
      sb
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'mahasiswa'),
      sb
        .from('jadwal_kuliah')
        .select('dosen_username, dosen_nama')
        .eq('hari', todayDayName),
    ]);

  const initStat = (): RoleStats => ({ total: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0, belumAbsen: 0 });
  const tally = (stat: RoleStats, st: string) => {
    stat.total++;
    if (st === 'Hadir') stat.hadir++;
    else if (st === 'Sakit') stat.sakit++;
    else if (st === 'Izin') stat.izin++;
    else if (st === 'Alpa') stat.alpa++;
    else stat.belumAbsen++;
  };

  const allMhs = mhsRes.data || [];
  const allAbs7d = absMhsRes.data || [];
  const todayAbs = allAbs7d.filter((a) => a.tanggal === today);

  const statusPriority = (st: string): number => {
    if (st === 'Hadir') return 4;
    if (st === 'Izin') return 3;
    if (st === 'Sakit') return 2;
    if (st === 'Alpa') return 1;
    return 0;
  };

  const mhsStatusMap: Record<string, string> = {};
  for (const a of todayAbs) {
    const prev = mhsStatusMap[a.nim];
    if (!prev || statusPriority(a.status) > statusPriority(prev)) {
      mhsStatusMap[a.nim] = a.status;
    }
  }

  const mhsStat = initStat();
  const prodiTotalMap: Record<string, number> = {};
  const prodiHadirTodayMap: Record<string, number> = {};
  const mhsProdiByNim: Record<string, string> = {};

  for (const m of allMhs) {
    const st = mhsStatusMap[m.nim] || 'Belum Absen';
    tally(mhsStat, st);
    const prodiName = String(m.prodi || '').trim() || 'Lainnya';
    mhsProdiByNim[m.nim] = prodiName;
    prodiTotalMap[prodiName] = (prodiTotalMap[prodiName] || 0) + 1;
    if (st === 'Hadir') {
      prodiHadirTodayMap[prodiName] = (prodiHadirTodayMap[prodiName] || 0) + 1;
    }
  }

  // Hitung tren kehadiran harian 7 hari terakhir (per mahasiswa unik per hari)
  const dayStudentStatus: Record<string, Record<string, string>> = {};
  const activeDatesSet = new Set<string>();
  const prodiDayHadirSets: Record<string, Set<string>> = {};

  for (const a of allAbs7d) {
    const tgl = String(a.tanggal);
    activeDatesSet.add(tgl);
    if (!dayStudentStatus[tgl]) dayStudentStatus[tgl] = {};
    const prev = dayStudentStatus[tgl][a.nim];
    if (!prev || statusPriority(a.status) > statusPriority(prev)) {
      dayStudentStatus[tgl][a.nim] = a.status;
    }

    if (a.status === 'Hadir') {
      const prodiName = String(a.prodi || mhsProdiByNim[a.nim] || '').trim() || 'Lainnya';
      if (!prodiDayHadirSets[prodiName]) prodiDayHadirSets[prodiName] = new Set();
      prodiDayHadirSets[prodiName].add(`${tgl}::${a.nim}`);
    }
  }

  const shortDateFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
  });

  const dailyTrend: DailyAttendancePoint[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const ymd = getJakartaTodayYmd(offset);
    const [y, m, d] = ymd.split('-').map(Number);
    const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 5, 0, 0));
    const label = offset === 0 ? 'Hari Ini' : shortDateFmt.format(utcDate);

    const perMhs = dayStudentStatus[ymd] || {};
    let hadir = 0;
    let izinSakit = 0;
    let alpa = 0;
    for (const st of Object.values(perMhs)) {
      if (st === 'Hadir') hadir++;
      else if (st === 'Sakit' || st === 'Izin') izinSakit++;
      else if (st === 'Alpa') alpa++;
    }
    dailyTrend.push({
      tanggal: ymd,
      label,
      hadir,
      izinSakit,
      alpa,
      totalTercatat: hadir + izinSakit + alpa,
    });
  }

  const allProdiNames = Array.from(
    new Set([...Object.keys(prodiTotalMap), ...Object.keys(prodiDayHadirSets)])
  ).sort((a, b) => a.localeCompare(b));

  const prodiStatsToday: ProdiAttendanceStat[] = allProdiNames.map((prodiName) => {
    const totalMahasiswa = prodiTotalMap[prodiName] || 0;
    const hadir = prodiHadirTodayMap[prodiName] || 0;
    const persentase = totalMahasiswa > 0 ? Math.min(100, Math.round((hadir / totalMahasiswa) * 100)) : 0;
    return { prodi: prodiName, totalMahasiswa, hadir, persentase };
  });

  const activeDaysCount = Math.max(1, activeDatesSet.size);
  const prodiStats7d: ProdiAttendanceStat[] = allProdiNames.map((prodiName) => {
    const totalMahasiswa = prodiTotalMap[prodiName] || 0;
    const totalHadirUnits = prodiDayHadirSets[prodiName]?.size || 0;
    const denom = totalMahasiswa * activeDaysCount;
    const persentase = denom > 0 ? Math.min(100, Math.round((totalHadirUnits / denom) * 100)) : 0;
    return {
      prodi: prodiName,
      totalMahasiswa,
      hadir: totalHadirUnits,
      persentase,
    };
  });

  const staffNameByUsername: Record<string, string> = {};
  const staffRoleByUsername: Record<string, string> = {};
  for (const s of staffRes.data || []) {
    const uname = String(s.username || '').trim().toLowerCase();
    if (uname) {
      staffNameByUsername[uname] = String(s.nama || s.username || '');
      staffRoleByUsername[uname] = String(s.role || '');
    }
  }

  const staffStatusMap: Record<string, string> = {};
  const dosenHadirSet = new Set<string>();
  const dosenBertugasNameMap = new Map<string, string>();

  for (const ad of absDosenRes.data || []) {
    const rawUname = String(ad.username || '').trim();
    const uname = rawUname.toLowerCase();
    staffStatusMap[rawUname] = ad.status;
    const isDosen =
      String(ad.role || '').toLowerCase() === 'dosen' ||
      staffRoleByUsername[uname] === 'dosen';
    if (isDosen && ad.status === 'Hadir' && uname) {
      dosenHadirSet.add(uname);
      dosenBertugasNameMap.set(
        uname,
        String(ad.nama || staffNameByUsername[uname] || rawUname)
      );
    }
  }

  const dosenTerjadwalSet = new Set<string>();
  const todayJadwals = todayJadwalRes.data || [];
  for (const j of todayJadwals) {
    const rawUname = String(j.dosen_username || '').trim();
    const uname = rawUname.toLowerCase();
    const key = uname || String(j.dosen_nama || '').trim().toLowerCase();
    if (!key) continue;
    dosenTerjadwalSet.add(key);
    if (!dosenBertugasNameMap.has(key)) {
      dosenBertugasNameMap.set(
        key,
        String(j.dosen_nama || staffNameByUsername[uname] || rawUname)
      );
    }
  }

  const dosenBertugasKeys = new Set<string>([...dosenHadirSet, ...dosenTerjadwalSet]);

  const dosenStat = initStat();
  const tendikStat = initStat();
  for (const s of staffRes.data || []) {
    if (s.role === 'dosen') tally(dosenStat, staffStatusMap[s.username] || 'Belum Absen');
    if (s.role === 'tendik') tally(tendikStat, staffStatusMap[s.username] || 'Belum Absen');
  }

  const recentAbsensi: AbsensiRecord[] = todayAbs.slice(0, 12).map((a) => ({
    id: a.id,
    tanggal: a.tanggal,
    nim: a.nim,
    nama: a.nama,
    prodi: a.prodi || '',
    kelasAngkatan: a.kelas_angkatan || '-',
    mataKuliah: a.mata_kuliah,
    jamDatang: a.jam_datang || '-',
    jamPulang: a.jam_pulang || '-',
    keterangan: a.keterangan_waktu || '-',
    status: a.status,
    sesi: a.pembuat_sesi_qr || '-',
  }));

  return {
    mahasiswa: mhsStat,
    dosen: dosenStat,
    tendik: tendikStat,
    recentAbsensi,
    dailyTrend,
    prodiStatsToday,
    prodiStats7d,
    summaryInsights: {
      totalMahasiswaAktif: mhsStat.total,
      mahasiswaAkunAktif: mhsProfilesCountRes.count ?? 0,
      mahasiswaHadirHariIni: mhsStat.hadir,
      dosenBertugasHariIni: dosenBertugasKeys.size,
      dosenTerjadwalHariIni: dosenTerjadwalSet.size,
      dosenHadirHariIni: Math.max(dosenStat.hadir, dosenHadirSet.size),
      hariIni: todayDayName,
      totalKelasHariIni: todayJadwals.length,
      dosenBertugasList: Array.from(dosenBertugasNameMap.values()),
    },
  };
}

export async function fetchDosenCourseStats(user: UserProfile): Promise<CourseStat[]> {
  const sb = requireSupabase();
  const today = getJakartaTodayYmd();

  const [mhsRes, absRes, dd] = await Promise.all([
    sb.from('mahasiswa').select('nim, prodi, mata_kuliah_diikuti'),
    sb.from('absensi').select('nim, mata_kuliah, status').eq('tanggal', today),
    user.mataKuliah.length === 0 ? fetchDropdownOptions() : Promise.resolve(null),
  ]);

  const userCourses = user.mataKuliah.length > 0 ? user.mataKuliah : dd?.mataKuliahList || [];
  const allMhs = mhsRes.data || [];
  const todayAbs = absRes.data || [];

  return userCourses.map((mk) => {
    const enrolledNims: string[] = [];
    for (const m of allMhs) {
      const mCourses: string[] = Array.isArray(m.mata_kuliah_diikuti) ? m.mata_kuliah_diikuti : [];
      if (mCourses.length > 0 ? mCourses.includes(mk) : !user.prodi || m.prodi === user.prodi) {
        enrolledNims.push(m.nim);
      }
    }
    const statusByNim: Record<string, string> = {};
    for (const a of todayAbs) {
      if (a.mata_kuliah === mk) statusByNim[a.nim] = a.status;
    }
    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    let belumAbsen = 0;
    for (const nim of enrolledNims) {
      const st = statusByNim[nim] || 'Belum Absen';
      if (st === 'Hadir') hadir++;
      else if (st === 'Sakit') sakit++;
      else if (st === 'Izin') izin++;
      else if (st === 'Alpa') alpa++;
      else belumAbsen++;
    }
    return {
      mataKuliah: mk,
      totalMahasiswa: enrolledNims.length,
      hadir,
      sakit,
      izin,
      alpa,
      belumAbsen,
    };
  });
}

export async function fetchMahasiswaDashboardData(user: UserProfile): Promise<{
  today: {
    record: AbsensiRecord | null;
    isLibur: boolean;
    keteranganLibur: string;
    upcomingHoliday: HariLiburRecord | null;
  };
  overallPercent: number;
  courses: MahasiswaCourseProgress[];
  mahasiswaInfo: MahasiswaRecord | null;
}> {
  const sb = requireSupabase();
  const nim = user.nim || user.username;
  const todayStr = getJakartaTodayYmd(0);
  const tomorrowStr = getJakartaTodayYmd(1);

  const [liburRes, mhsRes, absRes] = await Promise.all([
    sb.from('hari_libur').select('tanggal, keterangan').in('tanggal', [todayStr, tomorrowStr]),
    sb.from('mahasiswa').select('*').eq('nim', nim).maybeSingle(),
    sb.from('absensi').select('*').eq('nim', nim).order('tanggal', { ascending: false }),
  ]);

  let isLibur = false;
  let keteranganLibur = '';
  let upcomingHoliday: HariLiburRecord | null = null;
  const tomorrowNotes: string[] = [];

  for (const l of liburRes.data || []) {
    if (l.tanggal === todayStr && !isLibur) {
      isLibur = true;
      keteranganLibur = l.keterangan;
    } else if (l.tanggal === tomorrowStr) {
      tomorrowNotes.push(l.keterangan);
    }
  }
  if (tomorrowNotes.length > 0) {
    upcomingHoliday = { tanggal: tomorrowStr, keterangan: tomorrowNotes.join(', ') };
  }

  const mData = mhsRes.data;
  const mhsInfo: MahasiswaRecord | null = mData
    ? {
        id: mData.id,
        nama: mData.nama,
        nim: mData.nim,
        email: mData.email || '',
        kelasAngkatan: mData.kelas_angkatan || '',
        prodi: mData.prodi || '',
        jenisKelamin: mData.jenis_kelamin || 'Laki-laki',
        tanggalLahir: mData.tanggal_lahir || '',
        agama: mData.agama || '',
        namaAyah: mData.nama_ayah || '',
        namaIbu: mData.nama_ibu || '',
        noHp: mData.no_hp || '',
        alamat: mData.alamat || '',
        mataKuliahDiikuti: Array.isArray(mData.mata_kuliah_diikuti) ? mData.mata_kuliah_diikuti : [],
        foto: mData.foto_url || '',
      }
    : null;

  const studentRecords: AbsensiRecord[] = (absRes.data || []).map((r) => ({
    id: r.id,
    tanggal: r.tanggal,
    nim: r.nim,
    nama: r.nama,
    prodi: r.prodi || '',
    kelasAngkatan: r.kelas_angkatan || '-',
    mataKuliah: r.mata_kuliah,
    jamDatang: r.jam_datang || '-',
    jamPulang: r.jam_pulang || '-',
    keterangan: r.keterangan_waktu || '-',
    status: r.status,
    sesi: r.pembuat_sesi_qr || '-',
  }));

  const todayRecord = studentRecords.find((r) => r.tanggal === todayStr) || null;
  const courseSet = new Set<string>(mhsInfo?.mataKuliahDiikuti || user.mataKuliah || []);
  studentRecords.forEach((r) => r.mataKuliah && courseSet.add(r.mataKuliah));

  const courses: MahasiswaCourseProgress[] = Array.from(courseSet).map((mk) => {
    const recs = studentRecords.filter((r) => r.mataKuliah === mk);
    const hadir = recs.filter((r) => r.status === 'Hadir').length;
    const sakit = recs.filter((r) => r.status === 'Sakit').length;
    const izin = recs.filter((r) => r.status === 'Izin').length;
    const alpa = recs.filter((r) => r.status === 'Alpa').length;
    const totalPertemuan = recs.length;
    const persentaseHadir = totalPertemuan > 0 ? Math.round((hadir / totalPertemuan) * 100) : 0;
    return { mataKuliah: mk, totalPertemuan, hadir, sakit, izin, alpa, persentaseHadir };
  });

  const totalSessions = courses.reduce((acc, c) => acc + c.totalPertemuan, 0);
  const totalHadir = courses.reduce((acc, c) => acc + c.hadir, 0);
  const overallPercent = totalSessions > 0 ? Math.round((totalHadir / totalSessions) * 100) : 0;

  return {
    today: { record: todayRecord, isLibur, keteranganLibur, upcomingHoliday },
    overallPercent,
    courses,
    mahasiswaInfo: mhsInfo,
  };
}

// ============================================================================
// QR GENERATOR & ATOMIC SCANNING
// ============================================================================
export async function generateSessionQr(params: {
  user: UserProfile;
  mataKuliah: string;
  durasiMenit: number;
  prodiTarget: string;
  kelasTarget: string;
  jamDatang: string;
  jamPulang: string;
}): Promise<{
  qrToken: string;
  mataKuliah: string;
  prodiTarget: string;
  kelasAngkatanTarget: string;
  jamDatang: string;
  jamPulang: string;
  expiresAtDisplay: string;
}> {
  const sb = requireSupabase();
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
  const qrToken = `CAMPUS-QR-${rand}`;
  const expiresAt = new Date(Date.now() + Math.max(1, params.durasiMenit) * 60000);

  const { error } = await sb.from('qr_sessions').insert({
    qr_token: qrToken,
    pembuat_username: params.user.username,
    pembuat_nama: params.user.nama,
    role_pembuat: params.user.role,
    prodi_target: params.prodiTarget || '',
    kelas_angkatan_target: params.kelasTarget || '',
    mata_kuliah: params.mataKuliah || 'Perkuliahan Umum',
    jam_datang: params.jamDatang || '08:00',
    jam_pulang: params.jamPulang || '15:00',
    expires_at: expiresAt.toISOString(),
  });
  if (error) throw new Error(error.message);

  const expiresAtDisplay = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(expiresAt);

  return {
    qrToken,
    mataKuliah: params.mataKuliah || 'Perkuliahan Umum',
    prodiTarget: params.prodiTarget || 'Semua Prodi',
    kelasAngkatanTarget: params.kelasTarget || 'Semua Kelas/Angkatan',
    jamDatang: params.jamDatang || '08:00',
    jamPulang: params.jamPulang || '15:00',
    expiresAtDisplay,
  };
}

export async function fetchActiveQrSessions(): Promise<ActiveQrSessionRecord[]> {
  const sb = requireSupabase();
  const nowIso = new Date().toISOString();
  const { data, error } = await sb
    .from('qr_sessions')
    .select('*')
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) throw new Error(error.message);

  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return (data || []).map((row) => {
    const expDate = new Date(row.expires_at);
    return {
      id: row.id,
      qrToken: row.qr_token,
      pembuatUsername: row.pembuat_username || '',
      pembuatNama: row.pembuat_nama || 'Sistem',
      rolePembuat: row.role_pembuat || 'staff',
      prodiTarget: row.prodi_target || '',
      kelasAngkatanTarget: row.kelas_angkatan_target || '',
      mataKuliah: row.mata_kuliah || 'Perkuliahan Umum',
      jamDatang: row.jam_datang || '08:00',
      jamPulang: row.jam_pulang || '15:00',
      createdAt: row.created_at || '',
      expiresAt: row.expires_at,
      expiresAtDisplay: isNaN(expDate.getTime()) ? '-' : fmt.format(expDate),
      isAuto:
        String(row.qr_token || '').startsWith('AUTO-QR-') || row.role_pembuat === 'scheduler',
    };
  });
}

export async function scanAbsensiQr(
  qrToken: string,
  coords?: { lat: number; lng: number } | null
): Promise<{
  success: boolean;
  message: string;
  type?: string;
  jam?: string;
  sesi?: string;
}> {
  const sb = requireSupabase();
  const latestConfig = await fetchAppConfig();
  const geoCheck = validateGeolocationRadius(coords?.lat, coords?.lng, latestConfig);
  if (!geoCheck.allowed) {
    return {
      success: false,
      message: geoCheck.message,
    };
  }

  const rpcWithCoords = await sb.rpc('scan_absensi_qr', {
    p_qr_token: qrToken.trim(),
    p_lat: coords?.lat ?? null,
    p_lng: coords?.lng ?? null,
  });

  if (
    rpcWithCoords.error &&
    /could not find the function|scan_absensi_qr/i.test(rpcWithCoords.error.message)
  ) {
    const legacyRpc = await sb.rpc('scan_absensi_qr', { p_qr_token: qrToken.trim() });
    if (legacyRpc.error) throw new Error(legacyRpc.error.message);
    return legacyRpc.data;
  }

  if (rpcWithCoords.error) throw new Error(rpcWithCoords.error.message);
  return rpcWithCoords.data;
}

export async function scanMahasiswaQrByStaff(params: {
  rawCode: string;
  mataKuliah: string;
  prodiTarget: string;
  kelasTarget: string;
  jamDatang: string;
  jamPulang: string;
  scanMode: string;
}): Promise<{
  success: boolean;
  alreadyRecorded?: boolean;
  message: string;
  type?: string;
  jam?: string;
  sesi?: string;
  student?: { nama: string; nim: string; kelasAngkatan: string; prodi: string };
}> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('scan_mahasiswa_qr_by_staff', {
    p_raw_code: params.rawCode,
    p_mata_kuliah: params.mataKuliah,
    p_prodi_target: params.prodiTarget || '',
    p_kelas_target: params.kelasTarget || '',
    p_jam_datang: params.jamDatang || '08:00',
    p_jam_pulang: params.jamPulang || '15:00',
    p_scan_mode: params.scanMode || 'masuk',
  });
  if (error) throw new Error(error.message);
  return data;
}

// ============================================================================
// CRUD MAHASISWA
// ============================================================================
export async function fetchMahasiswaList(): Promise<MahasiswaRecord[]> {
  const sb = requireSupabase();
  const { data, error } = await sb.from('mahasiswa').select('*').order('kelas_angkatan').order('nama');
  if (error) throw new Error(error.message);
  return (data || []).map((m) => ({
    id: m.id,
    nama: m.nama,
    nim: m.nim,
    email: m.email || '',
    kelasAngkatan: m.kelas_angkatan || '',
    prodi: m.prodi || '',
    jenisKelamin: m.jenis_kelamin || 'Laki-laki',
    tanggalLahir: m.tanggal_lahir || '',
    agama: m.agama || '',
    namaAyah: m.nama_ayah || '',
    namaIbu: m.nama_ibu || '',
    noHp: m.no_hp || '',
    alamat: m.alamat || '',
    mataKuliahDiikuti: Array.isArray(m.mata_kuliah_diikuti) ? m.mata_kuliah_diikuti : [],
    foto: m.foto_url || '',
  }));
}

export async function addMahasiswa(m: MahasiswaRecord): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('mahasiswa').insert({
    nama: m.nama,
    nim: m.nim.trim(),
    email: m.email?.trim().toLowerCase() || '',
    kelas_angkatan: m.kelasAngkatan,
    prodi: m.prodi,
    jenis_kelamin: m.jenisKelamin || 'Laki-laki',
    tanggal_lahir: m.tanggalLahir || null,
    agama: m.agama || '',
    nama_ayah: m.namaAyah || '',
    nama_ibu: m.namaIbu || '',
    no_hp: m.noHp || '',
    alamat: m.alamat || '',
    mata_kuliah_diikuti: m.mataKuliahDiikuti || [],
    foto_url: m.foto || '',
  });
  if (error) throw new Error(error.message);
}

export async function updateMahasiswa(oldNim: string, m: MahasiswaRecord): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb
    .from('mahasiswa')
    .update({
      nama: m.nama,
      nim: m.nim.trim(),
      email: m.email?.trim().toLowerCase() || '',
      kelas_angkatan: m.kelasAngkatan,
      prodi: m.prodi,
      jenis_kelamin: m.jenisKelamin || 'Laki-laki',
      tanggal_lahir: m.tanggalLahir || null,
      agama: m.agama || '',
      nama_ayah: m.namaAyah || '',
      nama_ibu: m.namaIbu || '',
      no_hp: m.noHp || '',
      alamat: m.alamat || '',
      mata_kuliah_diikuti: m.mataKuliahDiikuti || [],
      foto_url: m.foto || '',
      updated_at: new Date().toISOString(),
    })
    .eq('nim', oldNim);
  if (error) throw new Error(error.message);
}

export async function deleteMahasiswa(nim: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('mahasiswa').delete().eq('nim', nim);
  if (error) throw new Error(error.message);
}

export async function importMahasiswaBatch(
  rows: MahasiswaRecord[],
  mode: 'skip' | 'update'
): Promise<{ added: number; updated: number; skipped: number }> {
  const sb = requireSupabase();
  const existing = await fetchMahasiswaList();
  const byNim = new Map(existing.map((e) => [e.nim.trim(), e]));

  let added = 0;
  let updated = 0;
  let skipped = 0;
  const toInsert: Record<string, unknown>[] = [];

  for (const r of rows) {
    const nim = r.nim.trim();
    if (!nim || !r.nama.trim()) {
      skipped++;
      continue;
    }
    const prev = byNim.get(nim);
    const payload = {
      nama: r.nama.trim(),
      nim,
      email: r.email?.trim().toLowerCase() || prev?.email || '',
      kelas_angkatan: r.kelasAngkatan || '',
      prodi: r.prodi || '',
      jenis_kelamin: r.jenisKelamin === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
      tanggal_lahir: r.tanggalLahir || null,
      agama: r.agama || '',
      nama_ayah: r.namaAyah || '',
      nama_ibu: r.namaIbu || '',
      no_hp: r.noHp || '',
      alamat: r.alamat || '',
      mata_kuliah_diikuti: r.mataKuliahDiikuti || [],
      foto_url: r.foto || prev?.foto || '',
    };

    if (prev) {
      if (mode === 'update') {
        const { error } = await sb.from('mahasiswa').update(payload).eq('nim', nim);
        if (error) throw new Error(error.message);
        updated++;
      } else {
        skipped++;
      }
    } else {
      toInsert.push(payload);
      added++;
    }
  }

  if (toInsert.length > 0) {
    const { error } = await sb.from('mahasiswa').insert(toInsert);
    if (error) throw new Error(error.message);
  }
  return { added, updated, skipped };
}

// ============================================================================
// CRUD DOSEN & TENDIK
// ============================================================================
export async function fetchStaffList(): Promise<StaffRecord[]> {
  const sb = requireSupabase();
  const { data, error } = await sb.from('staff_directory').select('*').order('role').order('nama');
  if (error) throw new Error(error.message);
  return (data || [])
    .filter((s) => s.role === 'dosen' || s.role === 'tendik')
    .map((s) => ({
      id: s.id,
      username: s.username,
      email: s.email || '',
      role: s.role,
      prodi: s.prodi || '',
      nama: s.nama,
      mataKuliah: Array.isArray(s.mata_kuliah) ? s.mata_kuliah : [],
      foto: s.foto_url || '',
    }));
}

export async function addStaff(s: StaffRecord): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('staff_directory').insert({
    username: s.username.trim(),
    email: s.email?.trim().toLowerCase() || '',
    role: s.role === 'tendik' ? 'tendik' : 'dosen',
    prodi: s.prodi || '',
    nama: s.nama.trim(),
    mata_kuliah: s.mataKuliah || [],
    foto_url: s.foto || '',
  });
  if (error) throw new Error(error.message);
}

export async function updateStaff(oldUsername: string, s: StaffRecord): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb
    .from('staff_directory')
    .update({
      username: s.username.trim(),
      email: s.email?.trim().toLowerCase() || '',
      role: s.role === 'tendik' ? 'tendik' : 'dosen',
      prodi: s.prodi || '',
      nama: s.nama.trim(),
      mata_kuliah: s.mataKuliah || [],
      foto_url: s.foto || '',
      updated_at: new Date().toISOString(),
    })
    .eq('username', oldUsername);
  if (error) throw new Error(error.message);
}

export async function deleteStaff(username: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('staff_directory').delete().eq('username', username);
  if (error) throw new Error(error.message);
}

export async function importStaffBatch(
  rows: StaffRecord[],
  mode: 'skip' | 'update'
): Promise<{ added: number; updated: number; skipped: number }> {
  const sb = requireSupabase();
  const existing = await fetchStaffList();
  const byUser = new Map(existing.map((e) => [e.username.toLowerCase(), e]));

  let added = 0;
  let updated = 0;
  let skipped = 0;
  const toInsert: Record<string, unknown>[] = [];

  for (const r of rows) {
    const uname = r.username.trim();
    if (!uname || !r.nama.trim()) {
      skipped++;
      continue;
    }
    const prev = byUser.get(uname.toLowerCase());
    const payload = {
      username: uname,
      email: r.email?.trim().toLowerCase() || prev?.email || '',
      role: r.role === 'tendik' ? 'tendik' : 'dosen',
      prodi: r.prodi || '',
      nama: r.nama.trim(),
      mata_kuliah: r.mataKuliah || [],
      foto_url: r.foto || prev?.foto || '',
    };

    if (prev) {
      if (mode === 'update') {
        const { error } = await sb.from('staff_directory').update(payload).eq('username', prev.username);
        if (error) throw new Error(error.message);
        updated++;
      } else {
        skipped++;
      }
    } else {
      toInsert.push(payload);
      added++;
    }
  }

  if (toInsert.length > 0) {
    const { error } = await sb.from('staff_directory').insert(toInsert);
    if (error) throw new Error(error.message);
  }
  return { added, updated, skipped };
}

// ============================================================================
// JADWAL KULIAH, SINKRONISASI & PENJADWALAN QR OTOMATIS
// ============================================================================
const AUTO_QR_CONFIG_KEY = 'auto_qr_schedule_prefs';

interface AutoQrPrefEntry {
  enabled: boolean;
  leadMinutes: number;
  durationMinutes: number;
}

async function fetchAutoQrPrefsMap(): Promise<Record<string, AutoQrPrefEntry>> {
  const sb = requireSupabase();
  const { data } = await sb
    .from('app_config')
    .select('value')
    .eq('key', AUTO_QR_CONFIG_KEY)
    .maybeSingle();
  if (!data?.value) return {};
  try {
    const parsed = JSON.parse(String(data.value));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AutoQrPrefEntry>) : {};
  } catch {
    return {};
  }
}

async function saveAutoQrPrefEntry(
  jadwalId: string,
  entry: AutoQrPrefEntry | null
): Promise<void> {
  const sb = requireSupabase();
  const current = await fetchAutoQrPrefsMap();
  if (entry === null) {
    delete current[jadwalId];
  } else {
    current[jadwalId] = entry;
  }
  const { error } = await sb.from('app_config').upsert(
    {
      key: AUTO_QR_CONFIG_KEY,
      value: JSON.stringify(current),
      description: 'Preferensi penjadwalan QR otomatis per jadwal kuliah',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  if (error) throw new Error(error.message);
}

export async function fetchJadwalList(user: UserProfile): Promise<JadwalRecord[]> {
  const sb = requireSupabase();
  let query = sb.from('jadwal_kuliah').select('*');
  if (user.role === 'dosen' || user.role === 'tendik') {
    query = query.eq('dosen_username', user.username);
  } else if (user.role === 'mahasiswa' && user.kelasAngkatan) {
    query = query.eq('kelas_angkatan', user.kelasAngkatan);
  }
  const [{ data, error }, prefsMap] = await Promise.all([query, fetchAutoQrPrefsMap()]);
  if (error) throw new Error(error.message);

  const dayOrder: Record<string, number> = { Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
  const list: JadwalRecord[] = (data || []).map((j) => {
    const pref = prefsMap[j.id];
    const hasCols = typeof j.auto_qr_enabled === 'boolean';
    return {
      id: j.id,
      mataKuliah: j.mata_kuliah,
      kelasAngkatan: j.kelas_angkatan,
      prodi: j.prodi || '',
      dosenUsername: j.dosen_username,
      dosenNama: j.dosen_nama,
      hari: j.hari,
      jamMulai: j.jam_mulai || '08:00',
      jamSelesai: j.jam_selesai || '10:30',
      ruangan: j.ruangan || '-',
      autoQrEnabled: hasCols
        ? Boolean(j.auto_qr_enabled) || Boolean(pref?.enabled)
        : Boolean(pref?.enabled),
      autoQrLeadMinutes: hasCols
        ? Number(j.auto_qr_lead_minutes ?? pref?.leadMinutes ?? 10)
        : Number(pref?.leadMinutes ?? 10),
      autoQrDurationMinutes: hasCols
        ? Number(j.auto_qr_duration_minutes ?? pref?.durationMinutes ?? 30)
        : Number(pref?.durationMinutes ?? 30),
    };
  });
  list.sort((a, b) => (dayOrder[a.hari] || 99) - (dayOrder[b.hari] || 99) || a.jamMulai.localeCompare(b.jamMulai));
  return list;
}

async function syncJadwalToMembers(j: Omit<JadwalRecord, 'id'>): Promise<void> {
  const sb = requireSupabase();
  const mk = j.mataKuliah.trim();
  if (!mk) return;

  if (j.dosenUsername) {
    const { data: st } = await sb
      .from('staff_directory')
      .select('id, mata_kuliah')
      .eq('username', j.dosenUsername)
      .maybeSingle();
    if (st) {
      const list: string[] = Array.isArray(st.mata_kuliah) ? st.mata_kuliah : [];
      if (!list.includes(mk)) {
        await sb.from('staff_directory').update({ mata_kuliah: [...list, mk] }).eq('id', st.id);
      }
    }
  }

  if (j.kelasAngkatan) {
    const { data: mhsRows } = await sb
      .from('mahasiswa')
      .select('id, mata_kuliah_diikuti')
      .ilike('kelas_angkatan', j.kelasAngkatan.trim());
    for (const m of mhsRows || []) {
      const list: string[] = Array.isArray(m.mata_kuliah_diikuti) ? m.mata_kuliah_diikuti : [];
      if (!list.includes(mk)) {
        await sb.from('mahasiswa').update({ mata_kuliah_diikuti: [...list, mk] }).eq('id', m.id);
      }
    }
  }
}

export async function addJadwal(j: Omit<JadwalRecord, 'id'>, syncToMembers: boolean): Promise<void> {
  const sb = requireSupabase();
  const autoEnabled = Boolean(j.autoQrEnabled);
  const autoLead = Math.max(0, Math.min(120, Number(j.autoQrLeadMinutes ?? 10)));
  const autoDur = Math.max(5, Math.min(240, Number(j.autoQrDurationMinutes ?? 30)));

  const basePayload = {
    mata_kuliah: j.mataKuliah,
    kelas_angkatan: j.kelasAngkatan,
    prodi: j.prodi || '',
    dosen_username: j.dosenUsername,
    dosen_nama: j.dosenNama,
    hari: j.hari,
    jam_mulai: j.jamMulai,
    jam_selesai: j.jamSelesai,
    ruangan: j.ruangan || '-',
  };

  let insertedId: string | null = null;
  const { data, error } = await sb
    .from('jadwal_kuliah')
    .insert({
      ...basePayload,
      auto_qr_enabled: autoEnabled,
      auto_qr_lead_minutes: autoLead,
      auto_qr_duration_minutes: autoDur,
    })
    .select('id')
    .single();

  if (error) {
    if (/auto_qr_/i.test(error.message)) {
      const fallbackRes = await sb.from('jadwal_kuliah').insert(basePayload).select('id').single();
      if (fallbackRes.error) throw new Error(fallbackRes.error.message);
      insertedId = fallbackRes.data?.id || null;
    } else {
      throw new Error(error.message);
    }
  } else {
    insertedId = data?.id || null;
  }

  if (insertedId && autoEnabled) {
    await saveAutoQrPrefEntry(insertedId, {
      enabled: true,
      leadMinutes: autoLead,
      durationMinutes: autoDur,
    }).catch(() => {});
  }

  if (syncToMembers) await syncJadwalToMembers(j);
}

export async function updateJadwal(id: string, j: Omit<JadwalRecord, 'id'>, syncToMembers: boolean): Promise<void> {
  const sb = requireSupabase();
  const autoEnabled = Boolean(j.autoQrEnabled);
  const autoLead = Math.max(0, Math.min(120, Number(j.autoQrLeadMinutes ?? 10)));
  const autoDur = Math.max(5, Math.min(240, Number(j.autoQrDurationMinutes ?? 30)));

  const basePayload = {
    mata_kuliah: j.mataKuliah,
    kelas_angkatan: j.kelasAngkatan,
    prodi: j.prodi || '',
    dosen_username: j.dosenUsername,
    dosen_nama: j.dosenNama,
    hari: j.hari,
    jam_mulai: j.jamMulai,
    jam_selesai: j.jamSelesai,
    ruangan: j.ruangan || '-',
  };

  const { error } = await sb
    .from('jadwal_kuliah')
    .update({
      ...basePayload,
      auto_qr_enabled: autoEnabled,
      auto_qr_lead_minutes: autoLead,
      auto_qr_duration_minutes: autoDur,
    })
    .eq('id', id);

  if (error) {
    if (/auto_qr_/i.test(error.message)) {
      const fallbackRes = await sb.from('jadwal_kuliah').update(basePayload).eq('id', id);
      if (fallbackRes.error) throw new Error(fallbackRes.error.message);
    } else {
      throw new Error(error.message);
    }
  }

  await saveAutoQrPrefEntry(id, {
    enabled: autoEnabled,
    leadMinutes: autoLead,
    durationMinutes: autoDur,
  }).catch(() => {});

  if (syncToMembers) await syncJadwalToMembers(j);
}

export async function toggleJadwalAutoQr(
  jadwal: JadwalRecord,
  enabled: boolean,
  leadMinutes = jadwal.autoQrLeadMinutes ?? 10,
  durationMinutes = jadwal.autoQrDurationMinutes ?? 30
): Promise<void> {
  const sb = requireSupabase();
  const cleanLead = Math.max(0, Math.min(120, Number(leadMinutes)));
  const cleanDur = Math.max(5, Math.min(240, Number(durationMinutes)));

  const { error } = await sb
    .from('jadwal_kuliah')
    .update({
      auto_qr_enabled: enabled,
      auto_qr_lead_minutes: cleanLead,
      auto_qr_duration_minutes: cleanDur,
    })
    .eq('id', jadwal.id);

  if (error && !/auto_qr_/i.test(error.message)) {
    throw new Error(error.message);
  }

  await saveAutoQrPrefEntry(jadwal.id, {
    enabled,
    leadMinutes: cleanLead,
    durationMinutes: cleanDur,
  });
}

export async function deleteJadwal(id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('jadwal_kuliah').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await saveAutoQrPrefEntry(id, null).catch(() => {});
}

export async function resyncAllJadwal(user: UserProfile): Promise<number> {
  const list = await fetchJadwalList(user);
  for (const j of list) {
    await syncJadwalToMembers(j);
  }
  return list.length;
}

let autoQrSchedulerInFlight = false;

export function getAutoQrTokenForSchedule(jadwalId: string, ymd = getJakartaTodayYmd()): string {
  const compactDate = ymd.replace(/-/g, '');
  const shortId = jadwalId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `AUTO-QR-${compactDate}-${shortId}`;
}

export async function runAutoQrScheduler(
  user: UserProfile,
  options?: { forceAllToday?: boolean }
): Promise<{
  created: ActiveQrSessionRecord[];
  skippedHoliday: string | null;
  hari: string;
}> {
  if (user.role === 'mahasiswa') {
    return { created: [], skippedHoliday: null, hari: getJakartaDayName() };
  }
  if (autoQrSchedulerInFlight) {
    return { created: [], skippedHoliday: null, hari: getJakartaDayName() };
  }

  autoQrSchedulerInFlight = true;
  try {
    const sb = requireSupabase();
    const todayYmd = getJakartaTodayYmd();
    const hari = getJakartaDayName();
    if (hari === 'Minggu') {
      return { created: [], skippedHoliday: null, hari };
    }

    const { data: libur } = await sb
      .from('hari_libur')
      .select('keterangan')
      .eq('tanggal', todayYmd)
      .maybeSingle();
    if (libur) {
      return { created: [], skippedHoliday: libur.keterangan || 'Hari Libur', hari };
    }

    const allSchedules = await fetchJadwalList(user);
    const { hhmm } = getJakartaTimeParts();
    const nowMins = hhmmToMinutes(hhmm);

    const dueSchedules = allSchedules.filter((j) => {
      if (!j.autoQrEnabled || j.hari !== hari) return false;
      if (options?.forceAllToday) return true;
      const startMins = hhmmToMinutes(j.jamMulai);
      const endMins = hhmmToMinutes(j.jamSelesai);
      const lead = Math.max(0, Math.min(120, j.autoQrLeadMinutes ?? 10));
      const dur = Math.max(5, Math.min(240, j.autoQrDurationMinutes ?? 30));
      const windowStart = Math.max(0, startMins - lead);
      const windowEnd = Math.max(endMins, startMins + dur);
      return nowMins >= windowStart && nowMins <= windowEnd;
    });

    if (dueSchedules.length === 0) {
      return { created: [], skippedHoliday: null, hari };
    }

    const expectedTokens = dueSchedules.map((j) => getAutoQrTokenForSchedule(j.id, todayYmd));
    const { data: existingRows, error: exErr } = await sb
      .from('qr_sessions')
      .select('qr_token')
      .in('qr_token', expectedTokens);
    if (exErr) throw new Error(exErr.message);

    const existingSet = new Set((existingRows || []).map((r) => String(r.qr_token)));
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    const created: ActiveQrSessionRecord[] = [];
    for (const j of dueSchedules) {
      const qrToken = getAutoQrTokenForSchedule(j.id, todayYmd);
      if (existingSet.has(qrToken)) continue;

      const dur = Math.max(5, Math.min(240, j.autoQrDurationMinutes ?? 30));
      const [sh, sm] = String(j.jamMulai || '08:00').split(':').map(Number);
      const startEpoch = new Date(
        `${todayYmd}T${String(isNaN(sh) ? 8 : sh).padStart(2, '0')}:${String(isNaN(sm) ? 0 : sm).padStart(2, '0')}:00+07:00`
      ).getTime();
      const scheduledEndEpoch = !isNaN(startEpoch) ? startEpoch + dur * 60000 : Date.now() + dur * 60000;
      const expiresAt = new Date(Math.max(Date.now() + dur * 60000, scheduledEndEpoch));

      const pembuatNama = `Auto Scheduler (${j.dosenNama || user.nama})`;
      const { data: inserted, error: insErr } = await sb
        .from('qr_sessions')
        .insert({
          qr_token: qrToken,
          pembuat_username: j.dosenUsername || user.username,
          pembuat_nama: pembuatNama,
          role_pembuat: 'scheduler',
          prodi_target: j.prodi || '',
          kelas_angkatan_target: j.kelasAngkatan || '',
          mata_kuliah: j.mataKuliah || 'Perkuliahan Umum',
          jam_datang: j.jamMulai || '08:00',
          jam_pulang: j.jamSelesai || '10:30',
          expires_at: expiresAt.toISOString(),
        })
        .select('*')
        .maybeSingle();

      if (insErr) {
        if (insErr.code === '23505' || /duplicate/i.test(insErr.message)) {
          continue;
        }
        throw new Error(insErr.message);
      }

      if (inserted) {
        created.push({
          id: inserted.id,
          qrToken: inserted.qr_token,
          pembuatUsername: inserted.pembuat_username || '',
          pembuatNama: inserted.pembuat_nama || pembuatNama,
          rolePembuat: inserted.role_pembuat || 'scheduler',
          prodiTarget: inserted.prodi_target || '',
          kelasAngkatanTarget: inserted.kelas_angkatan_target || '',
          mataKuliah: inserted.mata_kuliah || j.mataKuliah,
          jamDatang: inserted.jam_datang || j.jamMulai,
          jamPulang: inserted.jam_pulang || j.jamSelesai,
          createdAt: inserted.created_at || new Date().toISOString(),
          expiresAt: inserted.expires_at,
          expiresAtDisplay: fmt.format(expiresAt),
          isAuto: true,
        });
      }
    }

    return { created, skippedHoliday: null, hari };
  } finally {
    autoQrSchedulerInFlight = false;
  }
}

// ============================================================================
// MONITORING REALTIME & LAPORAN
// ============================================================================
export async function fetchMonitoringRealtime(
  filterProdi = '',
  filterKelas = '',
  sortKelas: 'kelas_asc' | 'kelas_desc' = 'kelas_asc'
): Promise<AbsensiRecord[]> {
  const sb = requireSupabase();
  const today = getJakartaTodayYmd();

  const [mhsRes, absRes] = await Promise.all([
    sb.from('mahasiswa').select('nama, nim, prodi, kelas_angkatan'),
    sb.from('absensi').select('*').eq('tanggal', today),
  ]);

  interface AbsensiRow {
    id: string;
    nim: string;
    mata_kuliah: string;
    jam_datang: string;
    jam_pulang: string;
    keterangan_waktu: string;
    status: AbsensiRecord['status'];
    pembuat_sesi_qr: string;
  }

  const absMap: Record<string, AbsensiRow> = {};
  for (const a of (absRes.data || []) as AbsensiRow[]) {
    absMap[a.nim] = a;
  }

  const rows: AbsensiRecord[] = [];
  for (const m of mhsRes.data || []) {
    if (filterProdi && m.prodi !== filterProdi) continue;
    if (filterKelas && m.kelas_angkatan !== filterKelas) continue;
    const info = absMap[m.nim];
    rows.push({
      id: info?.id,
      tanggal: today,
      nim: m.nim,
      nama: m.nama,
      prodi: m.prodi || '',
      kelasAngkatan: m.kelas_angkatan || '-',
      mataKuliah: info?.mata_kuliah || '-',
      jamDatang: info?.jam_datang ? info.jam_datang.slice(0, 5) : '-',
      jamPulang: info?.jam_pulang ? info.jam_pulang.slice(0, 5) : '-',
      keterangan: info?.keterangan_waktu || '-',
      status: info?.status || 'Belum Absen',
      sesi: info?.pembuat_sesi_qr || '-',
    });
  }

  rows.sort((a, b) =>
    sortKelas === 'kelas_desc'
      ? b.kelasAngkatan.localeCompare(a.kelasAngkatan) || a.nama.localeCompare(b.nama)
      : a.kelasAngkatan.localeCompare(b.kelasAngkatan) || a.nama.localeCompare(b.nama)
  );
  return rows;
}

export async function updateAbsensiStatus(
  row: AbsensiRecord,
  newStatus: AbsensiRecord['status']
): Promise<void> {
  const sb = requireSupabase();
  const today = getJakartaTodayYmd();
  const { full } = getJakartaTimeParts();

  if (newStatus === 'Belum Absen') {
    const { error } = await sb.from('absensi').delete().eq('tanggal', today).eq('nim', row.nim);
    if (error) throw new Error(error.message);
    return;
  }

  const { data: existing } = await sb
    .from('absensi')
    .select('id')
    .eq('tanggal', today)
    .eq('nim', row.nim)
    .limit(1)
    .maybeSingle();

  if (existing) {
    const { error } = await sb.from('absensi').update({ status: newStatus }).eq('id', existing.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await sb.from('absensi').insert({
      tanggal: today,
      nim: row.nim,
      nama: row.nama,
      prodi: row.prodi,
      kelas_angkatan: row.kelasAngkatan || '-',
      mata_kuliah: row.mataKuliah && row.mataKuliah !== '-' ? row.mataKuliah : 'Umum',
      jam_datang: newStatus === 'Hadir' ? full : '-',
      jam_pulang: '',
      keterangan_waktu: 'Input Manual Dosen/Admin',
      status: newStatus,
      pembuat_sesi_qr: 'Input Manual Dosen/Admin',
    });
    if (error) throw new Error(error.message);
  }
}

export interface ManualAbsensiInput {
  nim: string;
  tanggal: string;
  mataKuliah: string;
  status: 'Hadir' | 'Sakit' | 'Izin' | 'Alpa';
  jamDatang?: string;
  jamPulang?: string;
  keterangan?: string;
  operatorNama: string;
}

export async function submitAbsensiManual(input: ManualAbsensiInput): Promise<void> {
  const sb = requireSupabase();
  const nim = input.nim.trim();
  const tanggal = input.tanggal.trim() || getJakartaTodayYmd();
  const mataKuliah = input.mataKuliah.trim();
  if (!nim) throw new Error('Pilih mahasiswa terlebih dahulu.');
  if (!mataKuliah) throw new Error('Mata kuliah / sesi wajib diisi.');

  const { data: libur } = await sb
    .from('hari_libur')
    .select('keterangan')
    .eq('tanggal', tanggal)
    .maybeSingle();
  if (libur) {
    throw new Error(`Tanggal ${tanggal} tercatat hari libur (${libur.keterangan}).`);
  }

  const { data: mhs, error: mhsErr } = await sb
    .from('mahasiswa')
    .select('nim, nama, prodi, kelas_angkatan')
    .eq('nim', nim)
    .maybeSingle();
  if (mhsErr) throw new Error(mhsErr.message);
  if (!mhs) throw new Error(`Mahasiswa dengan NIM ${nim} tidak ditemukan.`);

  const { full } = getJakartaTimeParts();
  const jamDatang =
    input.status === 'Hadir' ? (input.jamDatang?.trim() || full) : input.jamDatang?.trim() || '-';
  const jamPulang = input.jamPulang?.trim() || '';
  const keterangan =
    input.keterangan?.trim() || 'Input Manual (Kendala Perangkat / Teknis)';

  const { error } = await sb.from('absensi').upsert(
    {
      tanggal,
      nim: mhs.nim,
      nama: mhs.nama,
      prodi: mhs.prodi || '',
      kelas_angkatan: mhs.kelas_angkatan || '-',
      mata_kuliah: mataKuliah,
      jam_datang: jamDatang,
      jam_pulang: jamPulang,
      keterangan_waktu: keterangan,
      status: input.status,
      pembuat_sesi_qr: `Absensi Manual (${input.operatorNama})`,
    },
    { onConflict: 'tanggal,nim,mata_kuliah' }
  );
  if (error) throw new Error(error.message);
}

export async function submitAbsensiManualBatch(items: ManualAbsensiInput[]): Promise<number> {
  const sb = requireSupabase();
  if (items.length === 0) throw new Error('Pilih minimal satu mahasiswa.');

  const tanggal = items[0].tanggal.trim() || getJakartaTodayYmd();
  const { data: libur } = await sb
    .from('hari_libur')
    .select('keterangan')
    .eq('tanggal', tanggal)
    .maybeSingle();
  if (libur) {
    throw new Error(`Tanggal ${tanggal} tercatat hari libur (${libur.keterangan}).`);
  }

  const nims = Array.from(new Set(items.map((i) => i.nim.trim()).filter(Boolean)));
  const { data: mhsRows, error: mhsErr } = await sb
    .from('mahasiswa')
    .select('nim, nama, prodi, kelas_angkatan')
    .in('nim', nims);
  if (mhsErr) throw new Error(mhsErr.message);

  const mhsMap = new Map((mhsRows || []).map((m) => [m.nim, m]));
  const { full } = getJakartaTimeParts();

  const payload = items
    .map((item) => {
      const mhs = mhsMap.get(item.nim.trim());
      const mk = item.mataKuliah.trim();
      if (!mhs || !mk) return null;
      return {
        tanggal: item.tanggal.trim() || tanggal,
        nim: mhs.nim,
        nama: mhs.nama,
        prodi: mhs.prodi || '',
        kelas_angkatan: mhs.kelas_angkatan || '-',
        mata_kuliah: mk,
        jam_datang: item.status === 'Hadir' ? item.jamDatang?.trim() || full : '-',
        jam_pulang: item.jamPulang?.trim() || '',
        keterangan_waktu: item.keterangan?.trim() || 'Input Manual Massal (Kendala Teknis)',
        status: item.status,
        pembuat_sesi_qr: `Absensi Manual (${item.operatorNama})`,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  if (payload.length === 0) {
    throw new Error('Tidak ada data mahasiswa valid untuk disimpan.');
  }

  const { error } = await sb
    .from('absensi')
    .upsert(payload, { onConflict: 'tanggal,nim,mata_kuliah' });
  if (error) throw new Error(error.message);
  return payload.length;
}

export async function deleteAbsensiRecord(id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('absensi').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchAbsensiReport(filter: {
  tanggalMulai?: string;
  tanggalAkhir?: string;
  prodi?: string;
  kelasAngkatan?: string;
  mataKuliah?: string;
  sortBy?: string;
}): Promise<AbsensiRecord[]> {
  const sb = requireSupabase();
  let query = sb.from('absensi').select('*');
  if (filter.tanggalMulai) query = query.gte('tanggal', filter.tanggalMulai);
  if (filter.tanggalAkhir) query = query.lte('tanggal', filter.tanggalAkhir);
  if (filter.prodi) query = query.eq('prodi', filter.prodi);
  if (filter.kelasAngkatan) query = query.eq('kelas_angkatan', filter.kelasAngkatan);
  if (filter.mataKuliah) query = query.eq('mata_kuliah', filter.mataKuliah);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const list: AbsensiRecord[] = (data || []).map((r) => ({
    id: r.id,
    tanggal: r.tanggal,
    nim: r.nim,
    nama: r.nama,
    prodi: r.prodi || '',
    kelasAngkatan: r.kelas_angkatan || '-',
    mataKuliah: r.mata_kuliah || 'Umum',
    jamDatang: r.jam_datang || '-',
    jamPulang: r.jam_pulang || '-',
    keterangan: r.keterangan_waktu || '-',
    status: r.status,
    sesi: r.pembuat_sesi_qr || '-',
  }));

  if (filter.sortBy === 'kelas_asc') {
    list.sort((a, b) => a.kelasAngkatan.localeCompare(b.kelasAngkatan) || b.tanggal.localeCompare(a.tanggal));
  } else if (filter.sortBy === 'kelas_desc') {
    list.sort((a, b) => b.kelasAngkatan.localeCompare(a.kelasAngkatan) || b.tanggal.localeCompare(a.tanggal));
  } else if (filter.sortBy === 'matkul_asc') {
    list.sort((a, b) => a.mataKuliah.localeCompare(b.mataKuliah) || b.tanggal.localeCompare(a.tanggal));
  } else {
    list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }
  return list;
}

// ============================================================================
// ABSENSI DOSEN / TENDIK (GPS)
// ============================================================================
export async function fetchAbsensiDosenToday(username: string): Promise<AbsensiDosenRecord | null> {
  const sb = requireSupabase();
  const today = getJakartaTodayYmd();
  const { data, error } = await sb
    .from('absensi_dosen')
    .select('*')
    .eq('tanggal', today)
    .eq('username', username)
    .maybeSingle();

  if (error || !data) return null;
  return {
    id: data.id,
    tanggal: data.tanggal,
    username: data.username,
    nama: data.nama,
    role: data.role,
    prodi: data.prodi || 'Umum',
    jamDatang: data.jam_datang || '-',
    lokasiDatang: data.lokasi_datang || '-',
    jamPulang: data.jam_pulang || '-',
    lokasiPulang: data.lokasi_pulang || '-',
    keterangan: data.keterangan_waktu || '-',
    status: data.status,
  };
}

export async function submitAbsensiDosen(
  user: UserProfile,
  tipe: 'datang' | 'pulang',
  lat: number | null,
  lng: number | null,
  config: AppConfig
): Promise<string> {
  const sb = requireSupabase();
  const latestConfig = await fetchAppConfig().catch(() => config);
  const geoCheck = validateGeolocationRadius(lat, lng, latestConfig);
  if (!geoCheck.allowed) {
    throw new Error(geoCheck.message);
  }

  const today = getJakartaTodayYmd();
  const { hhmm, full } = getJakartaTimeParts();
  const coords =
    lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
      ? `${lat.toFixed(6)},${lng.toFixed(6)}`
      : '-';

  const { data: libur } = await sb.from('hari_libur').select('keterangan').eq('tanggal', today).maybeSingle();
  if (libur) throw new Error(`Absensi DITUTUP. Hari ini libur: ${libur.keterangan}`);

  const existing = await fetchAbsensiDosenToday(user.username);

  if (tipe === 'datang') {
    if (existing) throw new Error('Anda sudah mengisi absen datang hari ini.');
    let ket = 'Tepat Waktu';
    if (hhmm > (latestConfig.jam_masuk_akhir || '08:00')) {
      ket = `Terlambat (${calcMinutesDiff(latestConfig.jam_masuk_akhir || '08:00', hhmm)} m)`;
    }
    const { error } = await sb.from('absensi_dosen').insert({
      tanggal: today,
      username: user.username,
      nama: user.nama,
      role: user.role,
      prodi: user.prodi || 'Umum',
      jam_datang: full,
      lokasi_datang: coords,
      jam_pulang: '',
      lokasi_pulang: '',
      keterangan_waktu: ket,
      status: 'Hadir',
    });
    if (error) throw new Error(error.message);
    return `Absen Datang berhasil dicatat (${full})`;
  }

  if (!existing) throw new Error('Anda belum mengisi absen datang hari ini.');
  if (existing.jamPulang && existing.jamPulang !== '-') {
    throw new Error('Anda sudah mengisi absen pulang hari ini.');
  }
  let ketBaru = existing.keterangan || 'Tepat Waktu';
  if (hhmm < (latestConfig.jam_pulang_mulai || '15:00')) {
    ketBaru += ' & Pulang Cepat';
  }
  const { error } = await sb
    .from('absensi_dosen')
    .update({
      jam_pulang: full,
      lokasi_pulang: coords,
      keterangan_waktu: ketBaru,
    })
    .eq('id', existing.id);
  if (error) throw new Error(error.message);
  return `Absen Pulang berhasil dicatat (${full})`;
}

export async function fetchMonitoringDosen(targetDate: string): Promise<AbsensiDosenRecord[]> {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('absensi_dosen')
    .select('*')
    .eq('tanggal', targetDate)
    .order('jam_datang');
  if (error) throw new Error(error.message);
  return (data || []).map((r) => ({
    id: r.id,
    tanggal: r.tanggal,
    username: r.username,
    nama: r.nama,
    role: r.role,
    prodi: r.prodi || 'Umum',
    jamDatang: r.jam_datang || '-',
    lokasiDatang: r.lokasi_datang || '-',
    jamPulang: r.jam_pulang || '-',
    lokasiPulang: r.lokasi_pulang || '-',
    keterangan: r.keterangan_waktu || '-',
    status: r.status,
  }));
}

// ============================================================================
// PENGUMUMAN & HARI LIBUR
// ============================================================================
const URGENT_PREFIX = '[MENDESAK] ';

export function normalizePengumumanRow(p: {
  id: string;
  judul: string;
  isi: string;
  tipe_media: 'teks' | 'gambar' | 'video';
  media_url?: string;
  target_role: 'semua' | 'mahasiswa' | 'dosen';
  prioritas?: string;
  tanggal: string;
  penulis?: string;
}): PengumumanRecord {
  const rawTitle = String(p.judul || '');
  const hasPrefix = rawTitle.startsWith(URGENT_PREFIX);
  const isUrgent = p.prioritas === 'mendesak' || hasPrefix;
  return {
    id: p.id,
    judul: hasPrefix ? rawTitle.slice(URGENT_PREFIX.length) : rawTitle,
    isi: p.isi,
    tipeMedia: p.tipe_media,
    mediaUrl: p.media_url || '',
    targetRole: p.target_role,
    prioritas: isUrgent ? 'mendesak' : 'normal',
    tanggal: p.tanggal,
    penulis: p.penulis || 'Admin',
  };
}

export async function fetchPengumumanList(targetRoleFilter = ''): Promise<PengumumanRecord[]> {
  const sb = requireSupabase();
  let query = sb
    .from('pengumuman')
    .select('*')
    .order('tanggal', { ascending: false })
    .order('created_at', { ascending: false });
  if (targetRoleFilter) {
    query = query.in('target_role', ['semua', targetRoleFilter]);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []).map(normalizePengumumanRow);
}

export async function addPengumuman(p: Omit<PengumumanRecord, 'id' | 'tanggal'>): Promise<void> {
  const sb = requireSupabase();
  const isUrgent = p.prioritas === 'mendesak';
  const cleanTitle = p.judul.replace(/^\[MENDESAK\]\s*/i, '').trim();
  const basePayload = {
    judul: cleanTitle,
    isi: p.isi,
    tipe_media: p.tipeMedia,
    media_url: p.mediaUrl || '',
    target_role: p.targetRole,
    tanggal: getJakartaTodayYmd(),
    penulis: p.penulis,
  };

  const { error } = await sb.from('pengumuman').insert({
    ...basePayload,
    prioritas: isUrgent ? 'mendesak' : 'normal',
  });

  if (error) {
    if (/prioritas/i.test(error.message)) {
      const fallbackRes = await sb.from('pengumuman').insert({
        ...basePayload,
        judul: isUrgent ? `${URGENT_PREFIX}${cleanTitle}` : cleanTitle,
      });
      if (fallbackRes.error) throw new Error(fallbackRes.error.message);
      return;
    }
    throw new Error(error.message);
  }
}

export async function updatePengumuman(id: string, p: Omit<PengumumanRecord, 'id' | 'tanggal'>): Promise<void> {
  const sb = requireSupabase();
  const isUrgent = p.prioritas === 'mendesak';
  const cleanTitle = p.judul.replace(/^\[MENDESAK\]\s*/i, '').trim();
  const basePayload = {
    judul: cleanTitle,
    isi: p.isi,
    tipe_media: p.tipeMedia,
    media_url: p.mediaUrl || '',
    target_role: p.targetRole,
  };

  const { error } = await sb
    .from('pengumuman')
    .update({
      ...basePayload,
      prioritas: isUrgent ? 'mendesak' : 'normal',
    })
    .eq('id', id);

  if (error) {
    if (/prioritas/i.test(error.message)) {
      const fallbackRes = await sb
        .from('pengumuman')
        .update({
          ...basePayload,
          judul: isUrgent ? `${URGENT_PREFIX}${cleanTitle}` : cleanTitle,
        })
        .eq('id', id);
      if (fallbackRes.error) throw new Error(fallbackRes.error.message);
      return;
    }
    throw new Error(error.message);
  }
}

export async function deletePengumuman(id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('pengumuman').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchHariLibur(): Promise<HariLiburRecord[]> {
  const sb = requireSupabase();
  const { data, error } = await sb.from('hari_libur').select('*').order('tanggal', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((h) => ({
    id: h.id,
    tanggal: h.tanggal,
    keterangan: h.keterangan,
  }));
}

export async function addHariLibur(tanggal: string, keterangan: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('hari_libur').insert({ tanggal, keterangan });
  if (error) throw new Error(error.message);
}

export async function deleteHariLibur(tanggal: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('hari_libur').delete().eq('tanggal', tanggal);
  if (error) throw new Error(error.message);
}

// ============================================================================
// PENGAJUAN IZIN / SAKIT MAHASISWA & PERSETUJUAN ADMIN
// ============================================================================
export async function fetchPengajuanIzinList(options?: {
  nim?: string;
  status?: string;
}): Promise<PengajuanIzinRecord[]> {
  const sb = requireSupabase();
  let query = sb
    .from('pengajuan_izin')
    .select('*')
    .order('created_at', { ascending: false });

  if (options?.nim) {
    query = query.eq('nim', options.nim);
  }
  if (options?.status && options.status !== 'Semua') {
    query = query.eq('status', options.status);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []).map((r) => ({
    id: r.id,
    nim: r.nim,
    nama: r.nama,
    prodi: r.prodi || '',
    kelasAngkatan: r.kelas_angkatan || '-',
    tanggal: r.tanggal,
    mataKuliah: r.mata_kuliah || 'Semua Perkuliahan',
    jenis: r.jenis,
    alasan: r.alasan,
    buktiFotoUrl: r.bukti_foto_url || '',
    status: r.status,
    catatanAdmin: r.catatan_admin || '',
    diprosesOleh: r.diproses_oleh || '',
    diprosesPada: r.diproses_pada || '',
    createdAt: r.created_at || '',
  }));
}

export async function submitPengajuanIzin(input: {
  user: UserProfile;
  tanggal: string;
  mataKuliah: string;
  jenis: 'Izin' | 'Sakit';
  alasan: string;
  buktiFotoUrl: string;
}): Promise<void> {
  const sb = requireSupabase();
  const nim = (input.user.nim || input.user.username || '').trim();
  if (!nim) throw new Error('NIM mahasiswa tidak ditemukan pada profil Anda.');
  if (!input.alasan.trim()) throw new Error('Alasan izin/sakit wajib diisi.');
  if (!input.buktiFotoUrl.trim()) {
    throw new Error('Unggah foto surat keterangan dari kamera atau galeri terlebih dahulu.');
  }

  const { data: mhs } = await sb
    .from('mahasiswa')
    .select('nama, prodi, kelas_angkatan')
    .eq('nim', nim)
    .maybeSingle();

  const { error } = await sb.from('pengajuan_izin').insert({
    nim,
    nama: mhs?.nama || input.user.nama,
    prodi: mhs?.prodi || input.user.prodi || '',
    kelas_angkatan: mhs?.kelas_angkatan || input.user.kelasAngkatan || '-',
    tanggal: input.tanggal.trim() || getJakartaTodayYmd(),
    mata_kuliah: input.mataKuliah.trim() || 'Semua Perkuliahan',
    jenis: input.jenis,
    alasan: input.alasan.trim(),
    bukti_foto_url: input.buktiFotoUrl.trim(),
    status: 'Menunggu',
  });
  if (error) throw new Error(error.message);
}

export async function processPengajuanIzin(
  item: PengajuanIzinRecord,
  decision: 'Disetujui' | 'Ditolak',
  catatanAdmin: string,
  adminName: string
): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb
    .from('pengajuan_izin')
    .update({
      status: decision,
      catatan_admin: catatanAdmin.trim(),
      diproses_oleh: adminName,
      diproses_pada: new Date().toISOString(),
    })
    .eq('id', item.id);
  if (error) throw new Error(error.message);

  // Jika disetujui, sinkronkan otomatis ke rekap kehadiran sebagai Izin atau Sakit
  if (decision === 'Disetujui') {
    const mk = item.mataKuliah?.trim() || 'Semua Perkuliahan';
    const ket = catatanAdmin.trim()
      ? `Surat ${item.jenis} Disetujui (${catatanAdmin.trim()})`
      : `Surat ${item.jenis} Disetujui Admin`;

    const { error: absErr } = await sb.from('absensi').upsert(
      {
        tanggal: item.tanggal,
        nim: item.nim,
        nama: item.nama,
        prodi: item.prodi || '',
        kelas_angkatan: item.kelasAngkatan || '-',
        mata_kuliah: mk,
        jam_datang: '-',
        jam_pulang: '',
        keterangan_waktu: ket,
        status: item.jenis,
        pembuat_sesi_qr: `Persetujuan ${item.jenis} (${adminName})`,
      },
      { onConflict: 'tanggal,nim,mata_kuliah' }
    );
    if (absErr) throw new Error(absErr.message);
  }
}

export async function deletePengajuanIzin(id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.from('pengajuan_izin').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
