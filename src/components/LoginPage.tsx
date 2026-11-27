import { useEffect, useState, type FormEvent } from 'react';
import { GraduationCap } from 'lucide-react';
import {
  checkHasAnyAdmin,
  loginWithIdentifier,
  registerUserAccount,
} from '../lib/attendanceService';
import { isSafeMediaUrl, isSupabaseConfigured } from '../lib/supabase';
import type { AppConfig, UserProfile } from '../types';

interface LoginPageProps {
  config: AppConfig;
  onLoginSuccess: (profile: UserProfile) => void;
}

export function LoginPage({ config, onLoginSuccess }: LoginPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [roleTab, setRoleTab] = useState<'mahasiswa' | 'staff'>('mahasiswa');

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [regRole, setRegRole] = useState<'mahasiswa' | 'dosen' | 'tendik' | 'admin'>('mahasiswa');
  const [regNama, setRegNama] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regNimOrUser, setRegNimOrUser] = useState('');
  const [regProdi, setRegProdi] = useState('');
  const [regKelas, setRegKelas] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [hasAdmin, setHasAdmin] = useState(true);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [bgFailed, setBgFailed] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    checkHasAnyAdmin().then(setHasAdmin).catch(() => {});
  }, []);

  const bgUrl =
    config.app_bg && isSafeMediaUrl(config.app_bg)
      ? config.app_bg
      : '/src/assets/images/campus_login_bg_1795782483589.jpg';
  const logoUrl = config.app_logo && isSafeMediaUrl(config.app_logo) ? config.app_logo : '';

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!isSupabaseConfigured) {
      setErrorMsg(
        'Koneksi Supabase belum dikonfigurasi. Buka Panduan Konfigurasi Supabase & Vercel di bawah untuk memasang VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.'
      );
      return;
    }

    setLoading(true);
    try {
      const profile = await loginWithIdentifier(identifier, password, roleTab);
      onLoginSuccess(profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!isSupabaseConfigured) {
      setErrorMsg(
        'Koneksi Supabase belum dikonfigurasi. Silakan lihat Panduan Setup terlebih dahulu.'
      );
      return;
    }

    if (regPassword.length < 6) {
      setErrorMsg('Password minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      const res = await registerUserAccount({
        email: regEmail,
        password: regPassword,
        nama: regNama,
        role: regRole,
        nim: regRole === 'mahasiswa' ? regNimOrUser : undefined,
        username: regRole !== 'mahasiswa' ? regNimOrUser : undefined,
        prodi: regProdi,
        kelasAngkatan: regRole === 'mahasiswa' ? regKelas : undefined,
      });

      if (res.needsEmailConfirm) {
        setInfoMsg(
          'Pendaftaran berhasil! Silakan periksa email Anda untuk mengonfirmasi akun sebelum login.'
        );
        setAuthMode('login');
      } else if (res.profile) {
        onLoginSuccess(res.profile);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pendaftaran gagal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl bg-white rounded-2xl overflow-hidden border border-slate-200 grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-2xl">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[520px] bg-slate-900 text-white p-6 sm:p-9 flex flex-col justify-between overflow-hidden">
          {!bgFailed && bgUrl && (
            <img
              src={bgUrl}
              alt="Gedung Kampus"
              referrerPolicy="no-referrer"
              onError={() => setBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/75 to-indigo-950/70" />

          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 border border-white/20">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Logo Kampus"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <GraduationCap className="w-6 h-6 text-indigo-700" />
                )}
              </div>
              <span className="text-xs font-semibold tracking-wide text-indigo-200">
                {config.app_subtitle || 'UNIVERSITAS DIGITAL INDONESIA'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
              {config.app_name || 'E-ABSENSI KAMPUS'}
            </h1>
          </div>

          <div className="relative z-10 space-y-2">
            <div className="text-xs text-slate-300">Portal Presensi Akademik Kampus</div>
          </div>
        </div>

        {/* Right Auth Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-md w-full mx-auto">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {authMode === 'login' ? 'Masuk ke Portal' : 'Aktivasi / Daftar Akun'}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {authMode === 'login'
                    ? 'Pilih peran Anda dan masukkan kredensial akun.'
                    : 'Buat akun Supabase Auth baru yang terhubung ke peran akademik.'}
                </p>
              </div>
            </div>

            {!isSupabaseConfigured && (
              <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <div className="font-bold">Konfigurasi Supabase Belum Terdeteksi</div>
                <p className="leading-relaxed">
                  Hubungi Administrator untuk mengatur{' '}
                  <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_URL</code> dan{' '}
                  <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_ANON_KEY</code>{' '}
                  pada variabel lingkungan serta menjalankan skema SQL Supabase.
                </p>
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
                {infoMsg}
              </div>
            )}

            {authMode === 'login' ? (
              <>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-6 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setRoleTab('mahasiswa');
                      setErrorMsg('');
                    }}
                    className={`py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      roleTab === 'mahasiswa'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Mahasiswa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleTab('staff');
                      setErrorMsg('');
                    }}
                    className={`py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      roleTab === 'staff'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Dosen / Tendik / Admin
                  </button>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {roleTab === 'mahasiswa'
                        ? 'NIM atau Email Mahasiswa'
                        : 'Username / NIDN / NIP atau Email'}
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={
                        roleTab === 'mahasiswa'
                          ? 'Contoh: 202601001 atau mahasiswa@kampus.ac.id'
                          : 'Contoh: admin, dosen1, atau email@kampus.ac.id'
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Password Akun
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
                  >
                    {loading ? 'Memeriksa akun...' : 'Masuk ke Portal'}
                  </button>
                </form>

                <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Belum mengaktifkan akun?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="font-semibold text-indigo-700 hover:underline"
                  >
                    Daftar / Aktivasi Akun Baru
                  </button>
                </div>
              </>
            ) : (
              <>
                <form onSubmit={handleRegisterSubmit} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Peran Akun *</label>
                      <select
                        value={regRole}
                        onChange={(e) =>
                          setRegRole(e.target.value as 'mahasiswa' | 'dosen' | 'tendik' | 'admin')
                        }
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                      >
                        <option value="mahasiswa">Mahasiswa</option>
                        <option value="dosen">Dosen</option>
                        <option value="tendik">Tendik</option>
                        {!hasAdmin && <option value="admin">Administrator Utama</option>}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        {regRole === 'mahasiswa' ? 'NIM *' : 'Username / NIDN / NIP *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={regNimOrUser}
                        onChange={(e) => setRegNimOrUser(e.target.value)}
                        placeholder={regRole === 'mahasiswa' ? '202601001' : 'dosen1'}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
                    <input
                      type="text"
                      required
                      value={regNama}
                      onChange={(e) => setRegNama(e.target.value)}
                      placeholder="Nama lengkap sesuai data kampus"
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Email Aktif *</label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="nama@kampus.ac.id"
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Program Studi</label>
                      <input
                        type="text"
                        value={regProdi}
                        onChange={(e) => setRegProdi(e.target.value)}
                        placeholder="Teknik Informatika"
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                      />
                    </div>
                    {regRole === 'mahasiswa' && (
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Kelas / Angkatan
                        </label>
                        <input
                          type="text"
                          value={regKelas}
                          onChange={(e) => setRegKelas(e.target.value)}
                          placeholder="TI-2024A"
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Password (min. 6 karakter) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
                  >
                    {loading ? 'Mendaftarkan akun...' : 'Buat Akun Sekarang'}
                  </button>
                </form>

                <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Sudah memiliki akun?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setErrorMsg('');
                    }}
                    className="font-semibold text-indigo-700 hover:underline"
                  >
                    Kembali ke Login
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
