import { useCallback, useEffect, useState } from 'react';
import { BarChart3, ClipboardEdit, GraduationCap, RefreshCw, UserCheck } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchAdminOverview } from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type {
  AbsensiRecord,
  ActiveView,
  DailyAttendancePoint,
  ProdiAttendanceStat,
  RoleStats,
} from '../types';

interface AdminDashboardViewProps {
  onNavigate: (view: ActiveView) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

const PRODI_COLORS = ['#4f46e5', '#0284c7', '#059669', '#7c3aed', '#d97706', '#0d9488'];

export function AdminDashboardView({ onNavigate, onShowToast }: AdminDashboardViewProps) {
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('-');
  const [realtimeActive, setRealtimeActive] = useState(false);
  const [prodiPeriod, setProdiPeriod] = useState<'today' | '7d'>('today');
  const [stats, setStats] = useState<{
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
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await fetchAdminOverview();
      setStats(data);
      setLastUpdated(
        new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(new Date())
      );
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat statistik.');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadData();

    if (!supabase) return;
    const channel = supabase
      .channel('admin-dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi_dosen' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mahasiswa' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_directory' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jadwal_kuliah' }, () => {
        loadData();
      })
      .subscribe((status) => {
        setRealtimeActive(status === 'SUBSCRIBED');
      });

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadData]);

  if (loading && !stats) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Memuat statistik real-time dari Supabase...
      </div>
    );
  }

  const renderStatCard = (title: string, st: RoleStats, accent: string) => (
    <div className="bg-white border border-slate-200 rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-slate-500">{title}</span>
        <span className={`text-2xl font-bold tabular-nums ${accent}`}>{st.total}</span>
      </div>
      <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
        <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
          <div className="font-bold tabular-nums">{st.hadir}</div>
          <div>Hadir</div>
        </div>
        <div className="p-2 rounded-lg bg-amber-50 text-amber-700">
          <div className="font-bold tabular-nums">{st.sakit}</div>
          <div>Sakit</div>
        </div>
        <div className="p-2 rounded-lg bg-sky-50 text-sky-700">
          <div className="font-bold tabular-nums">{st.izin}</div>
          <div>Izin</div>
        </div>
        <div className="p-2 rounded-lg bg-rose-50 text-rose-700">
          <div className="font-bold tabular-nums">{st.alpa}</div>
          <div>Alpa</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
          <div className="font-bold tabular-nums">{st.belumAbsen}</div>
          <div>Belum</div>
        </div>
      </div>
    </div>
  );

  const emptyRole: RoleStats = { total: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0, belumAbsen: 0 };
  const dailyTrend = stats?.dailyTrend || [];
  const prodiData =
    prodiPeriod === 'today' ? stats?.prodiStatsToday || [] : stats?.prodiStats7d || [];
  const prodiChartHeight = Math.max(240, prodiData.length * 46);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Dashboard Admin Kampus</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Ringkasan total mahasiswa, dosen, dan tendik beserta status kehadirannya hari ini.</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              {realtimeActive ? 'Real-Time Aktif' : 'Sinkronisasi'} · {lastUpdated} WIB
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('absensi-manual')}
            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ClipboardEdit className="w-3.5 h-3.5" />
            Absensi Manual
          </button>
          <button
            type="button"
            onClick={loadData}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Perbarui Data
          </button>
        </div>
      </div>

      {/* Ringkasan Insight Cepat */}
      {(() => {
        const insights = stats?.summaryInsights;
        const totalMhsAktif = insights?.totalMahasiswaAktif ?? 0;
        const mhsHadir = insights?.mahasiswaHadirHariIni ?? 0;
        const persenMhsHadir =
          totalMhsAktif > 0 ? Math.min(100, Math.round((mhsHadir / totalMhsAktif) * 100)) : 0;
        const dosenBertugas = insights?.dosenBertugasHariIni ?? 0;
        const dosenNamesPreview = (insights?.dosenBertugasList || []).slice(0, 3);
        const extraDosenCount = Math.max(0, (insights?.dosenBertugasList?.length || 0) - 3);

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                  <GraduationCap className="w-4 h-4" />
                  <span>Total Mahasiswa Aktif</span>
                </div>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-3xl font-bold text-slate-900 tabular-nums">
                    {totalMhsAktif}
                  </span>
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg tabular-nums">
                    {persenMhsHadir}% Hadir Hari Ini
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  <strong className="text-slate-700 tabular-nums">{mhsHadir}</strong> mahasiswa tercatat hadir hari ini ·{' '}
                  <strong className="text-slate-700 tabular-nums">
                    {insights?.mahasiswaAkunAktif ?? 0}
                  </strong>{' '}
                  akun portal terdaftar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('data-mahasiswa')}
                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kelola Data
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <UserCheck className="w-4 h-4" />
                  <span>Dosen Bertugas Hari Ini ({insights?.hariIni || 'Hari Ini'})</span>
                </div>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-3xl font-bold text-slate-900 tabular-nums">
                    {dosenBertugas}
                  </span>
                  <span className="text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-lg tabular-nums">
                    {insights?.totalKelasHariIni ?? 0} Jadwal Kelas
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  <strong className="text-slate-700 tabular-nums">
                    {insights?.dosenHadirHariIni ?? 0}
                  </strong>{' '}
                  hadir presensi GPS ·{' '}
                  <strong className="text-slate-700 tabular-nums">
                    {insights?.dosenTerjadwalHariIni ?? 0}
                  </strong>{' '}
                  terjadwal mengajar
                  {dosenNamesPreview.length > 0
                    ? ` (${dosenNamesPreview.join(', ')}${extraDosenCount > 0 ? ` +${extraDosenCount}` : ''})`
                    : ''}
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('monitoring-dosen')}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                Monitoring
              </button>
            </div>
          </div>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {renderStatCard('Total Mahasiswa', stats?.mahasiswa || emptyRole, 'text-indigo-700')}
        {renderStatCard('Total Dosen', stats?.dosen || emptyRole, 'text-emerald-700')}
        {renderStatCard('Total Tendik', stats?.tendik || emptyRole, 'text-sky-700')}
      </div>

      {/* Data Visualizations (Recharts) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Daily Student Attendance Bar Chart */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-600" />
                Kehadiran Mahasiswa Harian (7 Hari Terakhir)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Jumlah mahasiswa unik per hari berdasarkan status Hadir, Izin/Sakit, dan Alpa.
              </p>
            </div>
          </div>

          <div className="w-full h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  labelStyle={{ color: '#cbd5e1', fontWeight: 600, marginBottom: '4px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar dataKey="hadir" name="Hadir" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar
                  dataKey="izinSakit"
                  name="Izin / Sakit"
                  fill="#f59e0b"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
                <Bar dataKey="alpa" name="Alpa" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Attendance Percentage by Study Program */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Persentase Kehadiran per Program Studi
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {prodiPeriod === 'today'
                  ? 'Rasio mahasiswa hadir hari ini terhadap total mahasiswa prodi.'
                  : 'Rata-rata rasio kehadiran selama hari aktif 7 hari terakhir.'}
              </p>
            </div>
            <div className="inline-flex p-0.5 bg-slate-100 rounded-xl border border-slate-200 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setProdiPeriod('today')}
                className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  prodiPeriod === 'today'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setProdiPeriod('7d')}
                className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  prodiPeriod === '7d'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                7 Hari
              </button>
            </div>
          </div>

          {prodiData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex items-center justify-center text-xs text-slate-500 text-center border border-dashed border-slate-200 rounded-xl p-4">
              Belum ada data mahasiswa dan program studi untuk ditampilkan.
            </div>
          ) : (
            <div className="w-full" style={{ height: `${Math.min(320, prodiChartHeight)}px` }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={prodiData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="prodi"
                    width={126}
                    tick={{ fill: '#334155', fontSize: 11, fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value, _name, item) => {
                      const row = item?.payload as ProdiAttendanceStat | undefined;
                      const pct = Array.isArray(value) ? value[0] : (value ?? 0);
                      if (!row) return [`${pct}%`, 'Kehadiran'];
                      const detail =
                        prodiPeriod === 'today'
                          ? `${pct}% (${row.hadir}/${row.totalMahasiswa} mhs hadir)`
                          : `${pct}% (${row.hadir} presensi hadir · ${row.totalMahasiswa} mhs)`;
                      return [detail, 'Kehadiran'];
                    }}
                  />
                  <Bar dataKey="persentase" name="Persentase" radius={[0, 6, 6, 0]} maxBarSize={26}>
                    {prodiData.map((entry, idx) => (
                      <Cell
                        key={entry.prodi}
                        fill={PRODI_COLORS[idx % PRODI_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Akses Cepat Pengelolaan</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-semibold">
          <button
            type="button"
            onClick={() => onNavigate('buat-qr')}
            className="p-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-left transition-colors cursor-pointer"
          >
            Buat QR Absensi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('absensi-manual')}
            className="p-3 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-left transition-colors cursor-pointer"
          >
            Absensi Manual
          </button>
          <button
            type="button"
            onClick={() => onNavigate('scan-mahasiswa-qr')}
            className="p-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-left transition-colors cursor-pointer"
          >
            Scan QR Mahasiswa
          </button>
          <button
            type="button"
            onClick={() => onNavigate('jadwal-kuliah')}
            className="p-3 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-xl text-left transition-colors cursor-pointer"
          >
            Kelola Jadwal Kuliah
          </button>
          <button
            type="button"
            onClick={() => onNavigate('data-mahasiswa')}
            className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl text-left transition-colors cursor-pointer"
          >
            Data &amp; Foto Mahasiswa
          </button>
          <button
            type="button"
            onClick={() => onNavigate('data-staff')}
            className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl text-left transition-colors cursor-pointer"
          >
            Data &amp; Foto Dosen/Tendik
          </button>
          <button
            type="button"
            onClick={() => onNavigate('persetujuan-izin')}
            className="p-3 bg-rose-50 hover:bg-rose-100 text-rose-800 rounded-xl text-left transition-colors cursor-pointer"
          >
            Persetujuan Izin &amp; Sakit
          </button>
          <button
            type="button"
            onClick={() => onNavigate('panduan-deploy')}
            className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl text-left transition-colors cursor-pointer"
          >
            Panduan Supabase &amp; Vercel
          </button>
        </div>
      </div>

      {/* Live Attendance Feed Today */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Laporan Kehadiran Terbaru Hari Ini (Real-Time)</h3>
            <p className="text-[11px] text-slate-500">
              Otomatis diperbarui saat mahasiswa melakukan scan QR atau dosen/admin mencatat presensi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rekap-absensi')}
            className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap"
          >
            Lihat Semua Laporan →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5">NIM</th>
                <th className="px-4 py-2.5">Nama</th>
                <th className="px-4 py-2.5">Kelas</th>
                <th className="px-4 py-2.5">Mata Kuliah</th>
                <th className="px-4 py-2.5">Datang</th>
                <th className="px-4 py-2.5">Pulang</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!stats || stats.recentAbsensi.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Belum ada catatan kehadiran mahasiswa hari ini.
                  </td>
                </tr>
              ) : (
                stats.recentAbsensi.map((r, idx) => (
                  <tr key={r.id || `${r.nim}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono">{r.nim}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{r.nama}</td>
                    <td className="px-4 py-2.5 font-semibold text-indigo-700">{r.kelasAngkatan}</td>
                    <td className="px-4 py-2.5">{r.mataKuliah}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{r.jamDatang}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{r.jamPulang}</td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-700">{r.status}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.keterangan}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
