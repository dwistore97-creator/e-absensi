import { useEffect, useState } from 'react';
import {
  fetchDosenCourseStats,
  fetchJadwalList,
  fetchPengumumanList,
} from '../lib/attendanceService';
import type { ActiveView, CourseStat, JadwalRecord, PengumumanRecord, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { PengumumanFeed } from './PengumumanFeed';

interface DosenDashboardViewProps {
  user: UserProfile;
  onNavigate: (view: ActiveView, prefill?: JadwalRecord) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function DosenDashboardView({ user, onNavigate, onShowToast }: DosenDashboardViewProps) {
  const [loading, setLoading] = useState(true);
  const [courseStats, setCourseStats] = useState<CourseStat[]>([]);
  const [jadwalList, setJadwalList] = useState<JadwalRecord[]>([]);
  const [pengumuman, setPengumuman] = useState<PengumumanRecord[]>([]);
  const [selectedMatkul, setSelectedMatkul] = useState('');

  useEffect(() => {
    let mounted = true;
    Promise.all([
      fetchDosenCourseStats(user),
      fetchJadwalList(user),
      fetchPengumumanList('dosen'),
    ])
      .then(([stats, jadwal, info]) => {
        if (!mounted) return;
        setCourseStats(stats);
        setJadwalList(jadwal);
        setPengumuman(info);
      })
      .catch((err) => {
        if (mounted) onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat dashboard.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [user, onShowToast]);

  if (loading) {
    return <div className="p-8 text-center text-xs text-slate-500">Memuat data dashboard...</div>;
  }

  const filtered = selectedMatkul
    ? courseStats.filter((c) => c.mataKuliah === selectedMatkul)
    : courseStats;

  const agg = filtered.reduce(
    (acc, c) => {
      acc.total += c.totalMahasiswa;
      acc.hadir += c.hadir;
      acc.sakit += c.sakit;
      acc.izin += c.izin;
      acc.alpa += c.alpa;
      acc.belum += c.belumAbsen;
      return acc;
    },
    { total: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0, belum: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Avatar fotoUrl={user.foto} name={user.nama} sizeClass="w-14 h-14" />
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">{user.nama}</h1>
            <p className="text-xs text-slate-500">
              {user.role.toUpperCase()}
              {user.prodi ? ` · ${user.prodi}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMatkul}
            onChange={(e) => setSelectedMatkul(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
          >
            <option value="">Semua Mata Kuliah ({courseStats.length})</option>
            {courseStats.map((c) => (
              <option key={c.mataKuliah} value={c.mataKuliah}>
                {c.mataKuliah}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onNavigate('absensi-manual')}
            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Absensi Manual
          </button>
          <button
            type="button"
            onClick={() => onNavigate('scan-mahasiswa-qr')}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Scan QR Mahasiswa
          </button>
          <button
            type="button"
            onClick={() => onNavigate('buat-qr')}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Buat QR
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-slate-900">{agg.total}</div>
          <div className="text-[11px] text-slate-500 mt-1">Total Mahasiswa</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-emerald-700">{agg.hadir}</div>
          <div className="text-[11px] text-emerald-700 mt-1">Hadir</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-amber-700">{agg.sakit}</div>
          <div className="text-[11px] text-amber-700 mt-1">Sakit</div>
        </div>
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-sky-700">{agg.izin}</div>
          <div className="text-[11px] text-sky-700 mt-1">Izin</div>
        </div>
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-rose-700">{agg.alpa}</div>
          <div className="text-[11px] text-rose-700 mt-1">Alpa</div>
        </div>
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-slate-700">{agg.belum}</div>
          <div className="text-[11px] text-slate-600 mt-1">Belum Absen</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-xs text-slate-800">
          Rincian Kehadiran per Mata Kuliah Diampu
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3">Mata Kuliah</th>
                <th className="px-3 py-3 text-center">Total</th>
                <th className="px-3 py-3 text-center">Hadir</th>
                <th className="px-3 py-3 text-center">Sakit</th>
                <th className="px-3 py-3 text-center">Izin</th>
                <th className="px-3 py-3 text-center">Alpa</th>
                <th className="px-3 py-3 text-center">Belum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-slate-500">
                    Belum ada mata kuliah terdaftar.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.mataKuliah}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{c.mataKuliah}</td>
                    <td className="px-3 py-3 text-center tabular-nums font-bold">{c.totalMahasiswa}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-emerald-700 font-semibold">
                      {c.hadir}
                    </td>
                    <td className="px-3 py-3 text-center tabular-nums text-amber-700">{c.sakit}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-sky-700">{c.izin}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-rose-700">{c.alpa}</td>
                    <td className="px-3 py-3 text-center tabular-nums text-slate-600">{c.belumAbsen}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Jadwal Mata Kuliah &amp; Kelas Diampu</h3>
        {jadwalList.length === 0 ? (
          <p className="text-xs text-slate-500">Belum ada jadwal mata kuliah yang dikaitkan Administrator.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {jadwalList.map((j) => (
              <div
                key={j.id}
                className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-indigo-700">{j.hari}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {j.jamMulai}–{j.jamSelesai}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-1">{j.mataKuliah}</div>
                  <div className="text-[11px] text-slate-600">
                    Kelas {j.kelasAngkatan} · {j.ruangan || '-'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('buat-qr', j)}
                    className="py-1.5 px-2 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Buat QR Sesi
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('absensi-manual', j)}
                    className="py-1.5 px-2 bg-white hover:bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Absensi Manual
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Pengumuman &amp; Informasi Kampus</h3>
        <PengumumanFeed list={pengumuman} />
      </div>
    </div>
  );
}
