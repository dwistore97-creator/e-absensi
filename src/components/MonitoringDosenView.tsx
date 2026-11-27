import { useCallback, useEffect, useState } from 'react';
import { fetchMonitoringDosen, getJakartaTodayYmd } from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type { AbsensiDosenRecord } from '../types';

interface MonitoringDosenViewProps {
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function MonitoringDosenView({ onShowToast }: MonitoringDosenViewProps) {
  const [targetDate, setTargetDate] = useState(getJakartaTodayYmd());
  const [rows, setRows] = useState<AbsensiDosenRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRows = useCallback(async () => {
    try {
      const data = await fetchMonitoringDosen(targetDate);
      setRows(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat monitoring dosen.');
    } finally {
      setLoading(false);
    }
  }, [targetDate, onShowToast]);

  useEffect(() => {
    loadRows();
    if (!supabase) return;
    const channel = supabase
      .channel('monitoring-dosen-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi_dosen' }, () => {
        loadRows();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadRows]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Monitoring Kehadiran Dosen &amp; Tendik
          </h2>
          <p className="text-xs text-slate-500">
            Data kehadiran GPS dosen dan tenaga kependidikan secara real-time.
          </p>
        </div>
        <input
          type="date"
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Memuat data presensi...</div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-3">Nama</th>
                <th className="px-3 py-3">Peran</th>
                <th className="px-3 py-3">Prodi</th>
                <th className="px-3 py-3">Datang</th>
                <th className="px-3 py-3">Pulang</th>
                <th className="px-3 py-3">Lokasi GPS</th>
                <th className="px-3 py-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    Belum ada presensi dosen/tendik pada tanggal ini.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id || r.username}>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{r.nama}</td>
                    <td className="px-3 py-2.5 uppercase">{r.role}</td>
                    <td className="px-3 py-2.5">{r.prodi}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">{r.jamDatang}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">{r.jamPulang}</td>
                    <td className="px-3 py-2.5 font-mono">{r.lokasiDatang || '-'}</td>
                    <td className="px-3 py-2.5">{r.keterangan}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
