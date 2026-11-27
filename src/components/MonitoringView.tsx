import { useCallback, useEffect, useState } from 'react';
import {
  fetchDropdownOptions,
  fetchMonitoringRealtime,
  updateAbsensiStatus,
} from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type { AbsensiRecord, DropdownOptions } from '../types';

interface MonitoringViewProps {
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function MonitoringView({ onShowToast }: MonitoringViewProps) {
  const [dropdowns, setDropdowns] = useState<DropdownOptions>({
    prodiList: [],
    kelasList: [],
    mataKuliahList: [],
  });
  const [rows, setRows] = useState<AbsensiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterProdi, setFilterProdi] = useState('');
  const [filterKelas, setFilterKelas] = useState('');
  const [sortKelas, setSortKelas] = useState<'kelas_asc' | 'kelas_desc'>('kelas_asc');

  const loadRows = useCallback(async () => {
    try {
      const data = await fetchMonitoringRealtime(filterProdi, filterKelas, sortKelas);
      setRows(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat monitoring.');
    } finally {
      setLoading(false);
    }
  }, [filterProdi, filterKelas, sortKelas, onShowToast]);

  useEffect(() => {
    fetchDropdownOptions()
      .then(setDropdowns)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadRows();
    if (!supabase) return;
    const channel = supabase
      .channel('monitoring-mahasiswa-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi' }, () => {
        loadRows();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadRows]);

  const handleStatusChange = async (r: AbsensiRecord, newStatus: AbsensiRecord['status']) => {
    try {
      await updateAbsensiStatus(r, newStatus);
      onShowToast('success', 'Status kehadiran diperbarui.');
      await loadRows();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  };

  const statuses: AbsensiRecord['status'][] = ['Hadir', 'Sakit', 'Izin', 'Alpa', 'Belum Absen'];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Monitoring Kehadiran Mahasiswa Hari Ini
        </h2>
        <p className="text-xs text-slate-500">
          Pemantauan real-time dilengkapi keterangan kelas/angkatan serta sortir per kelas/angkatan.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2.5 text-xs">
        <select
          value={filterProdi}
          onChange={(e) => setFilterProdi(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        >
          <option value="">Semua Prodi</option>
          {dropdowns.prodiList.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        >
          <option value="">Semua Kelas/Angkatan</option>
          {dropdowns.kelasList.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>

        <select
          value={sortKelas}
          onChange={(e) => setSortKelas(e.target.value as 'kelas_asc' | 'kelas_desc')}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        >
          <option value="kelas_asc">Sortir Kelas/Angkatan (A–Z)</option>
          <option value="kelas_desc">Sortir Kelas/Angkatan (Z–A)</option>
        </select>

        <button
          type="button"
          onClick={loadRows}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl"
        >
          Refresh
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Memuat data monitoring...</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada data mahasiswa yang sesuai filter.
          </div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-3">NIM</th>
                <th className="px-3 py-3">Nama</th>
                <th className="px-3 py-3">Kelas/Angkatan</th>
                <th className="px-3 py-3">Prodi</th>
                <th className="px-3 py-3">Mata Kuliah</th>
                <th className="px-3 py-3">Datang / Pulang</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.nim}>
                  <td className="px-3 py-2.5 font-mono">{r.nim}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">{r.nama}</td>
                  <td className="px-3 py-2.5 font-semibold text-indigo-700">{r.kelasAngkatan}</td>
                  <td className="px-3 py-2.5">{r.prodi}</td>
                  <td className="px-3 py-2.5">{r.mataKuliah}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">
                    {r.jamDatang} / {r.jamPulang}
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      value={r.status}
                      onChange={(e) =>
                        handleStatusChange(r, e.target.value as AbsensiRecord['status'])
                      }
                      className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold"
                    >
                      {statuses.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
