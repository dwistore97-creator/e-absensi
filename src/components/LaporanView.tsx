import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer, SlidersHorizontal } from 'lucide-react';
import { fetchAbsensiReport, fetchDropdownOptions } from '../lib/attendanceService';
import { exportLaporanCsv, exportLaporanExcel, exportLaporanPdf } from '../lib/excelPdfUtils';
import { supabase } from '../lib/supabase';
import type { AbsensiRecord, AppConfig, DropdownOptions, UserProfile } from '../types';

interface LaporanViewProps {
  user: UserProfile;
  config: AppConfig;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function LaporanView({ user, config, onShowToast }: LaporanViewProps) {
  const [dropdowns, setDropdowns] = useState<DropdownOptions>({
    prodiList: [],
    kelasList: [],
    mataKuliahList: [],
  });
  const [rows, setRows] = useState<AbsensiRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalAkhir, setTanggalAkhir] = useState('');
  const [prodi, setProdi] = useState('');
  const [kelasAngkatan, setKelasAngkatan] = useState('');
  const [mataKuliah, setMataKuliah] = useState('');
  const [sortBy, setSortBy] = useState('tanggal_desc');

  // Opsi Dokumen PDF Resmi
  const [showPdfOptions, setShowPdfOptions] = useState(false);
  const [pdfOrientation, setPdfOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [includeSignature, setIncludeSignature] = useState(true);
  const [signerTitle, setSignerTitle] = useState(
    user.role === 'dosen' ? 'Dosen Pengampu Mata Kuliah' : 'Kepala Bagian Akademik'
  );
  const [signerName, setSignerName] = useState(
    user.role === 'dosen' ? user.nama || '' : ''
  );

  const canExport = user.role === 'admin' || user.role === 'dosen' || user.role === 'tendik';

  const loadRows = useCallback(async () => {
    try {
      const data = await fetchAbsensiReport({
        tanggalMulai,
        tanggalAkhir,
        prodi,
        kelasAngkatan,
        mataKuliah,
        sortBy,
      });
      setRows(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  }, [tanggalMulai, tanggalAkhir, prodi, kelasAngkatan, mataKuliah, sortBy, onShowToast]);

  useEffect(() => {
    fetchDropdownOptions()
      .then(setDropdowns)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadRows();
    if (!supabase) return;
    const channel = supabase
      .channel('laporan-absensi-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi' }, () => {
        loadRows();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadRows]);

  const handleExportPdf = () => {
    if (rows.length === 0) {
      onShowToast('error', 'Tidak ada data presensi untuk diekspor ke PDF.');
      return;
    }
    exportLaporanPdf(rows, config, user.nama || user.username, {
      orientation: pdfOrientation,
      tanggalMulai,
      tanggalAkhir,
      prodi,
      kelasAngkatan,
      mataKuliah,
      includeSignature,
      signerTitle,
      signerName,
    });
    onShowToast('success', 'Dokumen resmi laporan PDF berhasil diunduh.');
  };

  const handleExportExcel = () => {
    if (rows.length === 0) {
      onShowToast('error', 'Tidak ada data presensi untuk diekspor ke Excel.');
      return;
    }
    exportLaporanExcel(rows, config);
    onShowToast('success', 'Laporan Excel (.xlsx) berhasil diunduh.');
  };

  const handleExportCsv = () => {
    if (rows.length === 0) {
      onShowToast('error', 'Tidak ada data presensi untuk diekspor ke CSV.');
      return;
    }
    exportLaporanCsv(rows);
    onShowToast('success', 'Laporan CSV berhasil diunduh.');
  };

  const summary = rows.reduce(
    (acc, r) => {
      if (r.status === 'Hadir') acc.hadir++;
      else if (r.status === 'Sakit') acc.sakit++;
      else if (r.status === 'Izin') acc.izin++;
      else if (r.status === 'Alpa') acc.alpa++;
      return acc;
    },
    { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Laporan &amp; Rekapitulasi Absensi
          </h2>
          <p className="text-xs text-slate-500">
            Sortir dan filter berdasarkan tanggal, prodi, kelas/angkatan, serta mata kuliah secara
            real-time.
          </p>
        </div>
        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPdfOptions((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 border text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                showPdfOptions
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
              title="Atur orientasi halaman dan blok tanda tangan dokumen PDF resmi"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Opsi PDF Resmi
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={loading || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Ekspor PDF Resmi
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={loading || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor ke CSV
            </button>
          </div>
        )}
      </div>

      {canExport && showPdfOptions && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Printer className="w-4 h-4 text-rose-600" />
              <span>Pengaturan Dokumen Resmi PDF (Administrasi Kampus)</span>
            </div>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={loading || rows.length === 0}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold rounded-lg whitespace-nowrap"
            >
              Unduh PDF Sekarang
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Orientasi Kertas (A4)
              </label>
              <select
                value={pdfOrientation}
                onChange={(e) =>
                  setPdfOrientation(e.target.value === 'portrait' ? 'portrait' : 'landscape')
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="landscape">Landscape (Mendatar — Disarankan)</option>
                <option value="portrait">Portrait (Tegak)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Jabatan Penandatangan
              </label>
              <input
                type="text"
                value={signerTitle}
                onChange={(e) => setSignerTitle(e.target.value)}
                disabled={!includeSignature}
                placeholder="Kepala Bagian Akademik"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Nama &amp; Gelar Penandatangan (Opsional)
              </label>
              <input
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                disabled={!includeSignature}
                placeholder="Kosongkan untuk garis tanda tangan"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-50"
              />
            </div>

            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => setIncludeSignature(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>Sertakan Blok Tanda Tangan Resmi</span>
              </label>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Dokumen PDF otomatis memuat Kop Surat Kampus, detail filter periode/prodi/kelas/mata kuliah yang sedang aktif, ringkasan status kehadiran, penomoran halaman, dan kolom pengesahan.
          </p>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <input
          type="date"
          value={tanggalMulai}
          onChange={(e) => setTanggalMulai(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        />
        <input
          type="date"
          value={tanggalAkhir}
          onChange={(e) => setTanggalAkhir(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        />
        <select
          value={prodi}
          onChange={(e) => setProdi(e.target.value)}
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
          value={kelasAngkatan}
          onChange={(e) => setKelasAngkatan(e.target.value)}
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
          value={mataKuliah}
          onChange={(e) => setMataKuliah(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        >
          <option value="">Semua Mata Kuliah</option>
          {dropdowns.mataKuliahList.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
        >
          <option value="tanggal_desc">Tanggal Terbaru</option>
          <option value="kelas_asc">Kelas/Angkatan (A–Z)</option>
          <option value="kelas_desc">Kelas/Angkatan (Z–A)</option>
          <option value="matkul_asc">Mata Kuliah (A–Z)</option>
        </select>
      </div>

      {!loading && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 tabular-nums">
            Total Data: {rows.length}
          </span>
          <span className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl font-semibold text-emerald-700 tabular-nums">
            Hadir: {summary.hadir}
          </span>
          <span className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl font-semibold text-amber-700 tabular-nums">
            Sakit: {summary.sakit}
          </span>
          <span className="px-3 py-1.5 bg-sky-50 border border-sky-200 rounded-xl font-semibold text-sky-700 tabular-nums">
            Izin: {summary.izin}
          </span>
          <span className="px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-xl font-semibold text-rose-700 tabular-nums">
            Alpa: {summary.alpa}
          </span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Memuat laporan...</div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-3">Tanggal</th>
                <th className="px-3 py-3">NIM</th>
                <th className="px-3 py-3">Nama</th>
                <th className="px-3 py-3">Kelas/Angkatan</th>
                <th className="px-3 py-3">Mata Kuliah</th>
                <th className="px-3 py-3">Jam Datang</th>
                <th className="px-3 py-3">Jam Pulang</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Tidak ada data absensi untuk filter ini.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.id || `${r.tanggal}-${r.nim}-${i}`}>
                    <td className="px-3 py-2.5 font-mono tabular-nums">{r.tanggal}</td>
                    <td className="px-3 py-2.5 font-mono">{r.nim}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{r.nama}</td>
                    <td className="px-3 py-2.5 text-indigo-700 font-semibold">
                      {r.kelasAngkatan}
                    </td>
                    <td className="px-3 py-2.5">{r.mataKuliah}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">{r.jamDatang}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">{r.jamPulang}</td>
                    <td className="px-3 py-2.5 font-semibold">{r.status}</td>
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
