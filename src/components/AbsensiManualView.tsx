import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckSquare, ClipboardEdit, Trash2, Users } from 'lucide-react';
import {
  deleteAbsensiRecord,
  fetchAbsensiReport,
  fetchDropdownOptions,
  fetchMahasiswaList,
  getJakartaTimeParts,
  getJakartaTodayYmd,
  submitAbsensiManual,
  submitAbsensiManualBatch,
} from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type {
  AbsensiRecord,
  DropdownOptions,
  JadwalRecord,
  MahasiswaRecord,
  UserProfile,
} from '../types';

interface AbsensiManualViewProps {
  user: UserProfile;
  prefilledSchedule: JadwalRecord | null;
  onClearPrefill: () => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

type ManualStatus = 'Hadir' | 'Sakit' | 'Izin' | 'Alpa';

const ALASAN_PRESETS = [
  'Kendala Kamera / Perangkat Mahasiswa',
  'Gangguan Jaringan / Internet Kampus',
  'Kendala Akun / Login Mahasiswa',
  'Izin / Sakit Terkonfirmasi',
];

export function AbsensiManualView({
  user,
  prefilledSchedule,
  onClearPrefill,
  onShowToast,
}: AbsensiManualViewProps) {
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [students, setStudents] = useState<MahasiswaRecord[]>([]);
  const [dropdowns, setDropdowns] = useState<DropdownOptions>({
    prodiList: [],
    kelasList: [],
    mataKuliahList: [],
  });
  const [records, setRecords] = useState<AbsensiRecord[]>([]);

  // Shared session fields
  const [tanggal, setTanggal] = useState(() => getJakartaTodayYmd());
  const [mataKuliah, setMataKuliah] = useState('');
  const [customMatkul, setCustomMatkul] = useState('');

  // Single mode fields
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNim, setSelectedNim] = useState('');
  const [status, setStatus] = useState<ManualStatus>('Hadir');
  const [jamDatang, setJamDatang] = useState(() => getJakartaTimeParts().full);
  const [jamPulang, setJamPulang] = useState('');
  const [keterangan, setKeterangan] = useState('Kendala Kamera / Perangkat Mahasiswa');

  // Batch mode fields
  const [batchProdi, setBatchProdi] = useState('');
  const [batchKelas, setBatchKelas] = useState('');
  const [batchKeterangan, setBatchKeterangan] = useState('Gangguan Jaringan / Sistem QR');
  const [batchStatusMap, setBatchStatusMap] = useState<Record<string, ManualStatus | ''>>({});

  const effectiveMatkul = (mataKuliah === '__custom__' ? customMatkul : mataKuliah).trim();

  const loadBaseData = useCallback(async () => {
    try {
      const [mhsList, dd] = await Promise.all([fetchMahasiswaList(), fetchDropdownOptions()]);
      setStudents(mhsList);
      setDropdowns(dd);
      if (mhsList.length > 0 && !selectedNim) {
        setSelectedNim(mhsList[0].nim);
      }
      if (!prefilledSchedule && !mataKuliah && dd.mataKuliahList.length > 0) {
        setMataKuliah(dd.mataKuliahList[0]);
      }
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat data mahasiswa.');
    } finally {
      setLoading(false);
    }
  }, [mataKuliah, onShowToast, prefilledSchedule, selectedNim]);

  const loadDayRecords = useCallback(async () => {
    try {
      const data = await fetchAbsensiReport({
        tanggalMulai: tanggal,
        tanggalAkhir: tanggal,
        sortBy: 'tanggal_desc',
      });
      setRecords(data);
    } catch {
      // Ignore silent background refresh errors
    }
  }, [tanggal]);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    if (prefilledSchedule) {
      setMataKuliah(prefilledSchedule.mataKuliah);
      setBatchKelas(prefilledSchedule.kelasAngkatan);
      if (prefilledSchedule.prodi) setBatchProdi(prefilledSchedule.prodi);
      onShowToast(
        'success',
        `Sesi dimuat: ${prefilledSchedule.mataKuliah} (${prefilledSchedule.kelasAngkatan})`
      );
      onClearPrefill();
    }
  }, [prefilledSchedule, onClearPrefill, onShowToast]);

  useEffect(() => {
    loadDayRecords();
    if (!supabase) return;
    const channel = supabase
      .channel('absensi-manual-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi' }, () => {
        loadDayRecords();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadDayRecords]);

  const filteredSingleStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        s.nim.toLowerCase().includes(q) ||
        s.kelasAngkatan.toLowerCase().includes(q) ||
        s.prodi.toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.nim === selectedNim) || null,
    [students, selectedNim]
  );

  const batchStudents = useMemo(() => {
    return students.filter((s) => {
      if (batchProdi && s.prodi !== batchProdi) return false;
      if (batchKelas && s.kelasAngkatan !== batchKelas) return false;
      return true;
    });
  }, [students, batchProdi, batchKelas]);

  const handleSingleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveMatkul) {
      onShowToast('error', 'Pilih atau ketik nama mata kuliah terlebih dahulu.');
      return;
    }
    if (!selectedNim) {
      onShowToast('error', 'Pilih mahasiswa terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      await submitAbsensiManual({
        nim: selectedNim,
        tanggal,
        mataKuliah: effectiveMatkul,
        status,
        jamDatang: status === 'Hadir' ? jamDatang : '-',
        jamPulang: status === 'Hadir' ? jamPulang : '',
        keterangan,
        operatorNama: user.nama || user.username,
      });
      onShowToast(
        'success',
        `Absensi manual ${selectedStudent?.nama || selectedNim} (${status}) berhasil disimpan.`
      );
      await loadDayRecords();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan absensi manual.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchMarkAll = (st: ManualStatus | '') => {
    const next: Record<string, ManualStatus | ''> = { ...batchStatusMap };
    for (const s of batchStudents) {
      next[s.nim] = st;
    }
    setBatchStatusMap(next);
  };

  const handleBatchSubmit = async () => {
    if (!effectiveMatkul) {
      onShowToast('error', 'Pilih atau ketik nama mata kuliah terlebih dahulu.');
      return;
    }
    const items = batchStudents
      .filter((s) => Boolean(batchStatusMap[s.nim]))
      .map((s) => ({
        nim: s.nim,
        tanggal,
        mataKuliah: effectiveMatkul,
        status: batchStatusMap[s.nim] as ManualStatus,
        jamDatang: batchStatusMap[s.nim] === 'Hadir' ? jamDatang : '-',
        keterangan: batchKeterangan,
        operatorNama: user.nama || user.username,
      }));

    if (items.length === 0) {
      onShowToast('error', 'Pilih status minimal satu mahasiswa pada daftar kelas.');
      return;
    }

    setSubmitting(true);
    try {
      const count = await submitAbsensiManualBatch(items);
      onShowToast('success', `${count} data absensi manual berhasil disimpan.`);
      setBatchStatusMap({});
      await loadDayRecords();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan absensi massal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRecord = async (id?: string) => {
    if (!id) return;
    try {
      await deleteAbsensiRecord(id);
      onShowToast('success', 'Catatan kehadiran dihapus.');
      await loadDayRecords();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menghapus catatan.');
    }
  };

  const courseOptions = useMemo(() => {
    const set = new Set<string>(dropdowns.mataKuliahList);
    if (Array.isArray(user.mataKuliah)) {
      user.mataKuliah.forEach((mk) => mk.trim() && set.add(mk.trim()));
    }
    if (prefilledSchedule?.mataKuliah) set.add(prefilledSchedule.mataKuliah);
    return Array.from(set).sort();
  }, [dropdowns.mataKuliahList, user.mataKuliah, prefilledSchedule]);

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Memuat data mahasiswa dan mata kuliah...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">
            Absensi Manual (Cadangan Kendala Teknis)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Catat atau perbaiki kehadiran mahasiswa secara manual jika perangkat mahasiswa, kamera QR,
            atau koneksi jaringan mengalami kendala.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'single'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardEdit className="w-3.5 h-3.5" />
            Input per Mahasiswa
          </button>
          <button
            type="button"
            onClick={() => setMode('batch')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'batch'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Input Massal Kelas
          </button>
        </div>
      </div>

      {/* Shared Tanggal & Mata Kuliah Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Tanggal Presensi *</label>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Mata Kuliah / Sesi *</label>
          <select
            value={mataKuliah}
            onChange={(e) => setMataKuliah(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          >
            <option value="">-- Pilih Mata Kuliah --</option>
            {courseOptions.map((mk) => (
              <option key={mk} value={mk}>
                {mk}
              </option>
            ))}
            <option value="__custom__">+ Ketik Mata Kuliah / Kegiatan Lain</option>
          </select>
        </div>

        {mataKuliah === '__custom__' ? (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Nama Mata Kuliah / Sesi Kustom *
            </label>
            <input
              type="text"
              value={customMatkul}
              onChange={(e) => setCustomMatkul(e.target.value)}
              placeholder="Contoh: Praktikum Jaringan Komputer"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        ) : (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Petugas Pencatat</label>
            <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold">
              {user.nama} ({user.role.toUpperCase()})
            </div>
          </div>
        )}
      </div>

      {mode === 'single' ? (
        <form
          onSubmit={handleSingleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block font-semibold text-slate-700">
                Cari &amp; Pilih Mahasiswa (NIM / Nama / Kelas) *
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik NIM atau nama mahasiswa..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
              <select
                required
                value={selectedNim}
                onChange={(e) => setSelectedNim(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
              >
                <option value="">-- Pilih Mahasiswa ({filteredSingleStudents.length}) --</option>
                {filteredSingleStudents.map((s) => (
                  <option key={s.nim} value={s.nim}>
                    {s.nim} — {s.nama} ({s.kelasAngkatan || '-'} · {s.prodi || '-'})
                  </option>
                ))}
              </select>
              {selectedStudent && (
                <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{selectedStudent.nama}</div>
                    <div className="text-[11px] text-indigo-800 font-mono">
                      NIM: {selectedStudent.nim} · {selectedStudent.kelasAngkatan || '-'}
                    </div>
                  </div>
                  <div className="text-[11px] font-semibold text-indigo-700">
                    {selectedStudent.prodi || 'Umum'}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status *</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ManualStatus)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  >
                    <option value="Hadir">Hadir</option>
                    <option value="Sakit">Sakit</option>
                    <option value="Izin">Izin</option>
                    <option value="Alpa">Alpa</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Jam Datang (WIB)
                  </label>
                  <input
                    type="text"
                    value={jamDatang}
                    onChange={(e) => setJamDatang(e.target.value)}
                    disabled={status !== 'Hadir'}
                    placeholder="08:00:00"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Jam Pulang (Opsional)
                  </label>
                  <input
                    type="text"
                    value={jamPulang}
                    onChange={(e) => setJamPulang(e.target.value)}
                    disabled={status !== 'Hadir'}
                    placeholder="10:30:00"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Alasan / Keterangan Kendala Teknis *
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {ALASAN_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setKeterangan(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        keterangan === preset
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Jelaskan alasan input manual..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              Jika mahasiswa sudah memiliki data pada tanggal dan mata kuliah yang sama, data akan
              diperbarui otomatis.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Absensi Manual'}
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={batchProdi}
              onChange={(e) => setBatchProdi(e.target.value)}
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
              value={batchKelas}
              onChange={(e) => setBatchKelas(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="">Semua Kelas/Angkatan</option>
              {dropdowns.kelasList.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={batchKeterangan}
              onChange={(e) => setBatchKeterangan(e.target.value)}
              placeholder="Catatan kendala teknis massal"
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="font-semibold text-slate-700">
              Menampilkan {batchStudents.length} mahasiswa
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBatchMarkAll('Hadir')}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Tandai Semua Hadir
              </button>
              <button
                type="button"
                onClick={() => handleBatchMarkAll('')}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Reset Pilihan
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[340px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2.5">NIM</th>
                  <th className="px-3 py-2.5">Nama</th>
                  <th className="px-3 py-2.5">Kelas</th>
                  <th className="px-3 py-2.5">Prodi</th>
                  <th className="px-3 py-2.5">Status Manual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batchStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-5 text-center text-slate-500">
                      Tidak ada mahasiswa untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  batchStudents.map((s) => (
                    <tr key={s.nim} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono">{s.nim}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">{s.nama}</td>
                      <td className="px-3 py-2 text-indigo-700 font-semibold">
                        {s.kelasAngkatan || '-'}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{s.prodi || '-'}</td>
                      <td className="px-3 py-2">
                        <select
                          value={batchStatusMap[s.nim] || ''}
                          onChange={(e) =>
                            setBatchStatusMap((prev) => ({
                              ...prev,
                              [s.nim]: e.target.value as ManualStatus | '',
                            }))
                          }
                          className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                        >
                          <option value="">-- Lewati --</option>
                          <option value="Hadir">Hadir</option>
                          <option value="Sakit">Sakit</option>
                          <option value="Izin">Izin</option>
                          <option value="Alpa">Alpa</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={handleBatchSubmit}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Absensi Massal'}
            </button>
          </div>
        </div>
      )}

      {/* Riwayat Presensi Pada Tanggal Dipilih */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Data Kehadiran Tercatat ({tanggal})
            </h3>
            <p className="text-[11px] text-slate-500">
              Menampilkan data presensi QR maupun input manual pada tanggal terpilih secara real-time.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600 font-semibold">
            {records.length} catatan
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5">NIM</th>
                <th className="px-3 py-2.5">Nama</th>
                <th className="px-3 py-2.5">Kelas</th>
                <th className="px-3 py-2.5">Mata Kuliah</th>
                <th className="px-3 py-2.5">Jam Datang</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Keterangan &amp; Pencatat</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Belum ada catatan absensi pada tanggal {tanggal}.
                  </td>
                </tr>
              ) : (
                records.map((r, idx) => (
                  <tr key={r.id || `${r.nim}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono">{r.nim}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{r.nama}</td>
                    <td className="px-3 py-2.5 font-semibold text-indigo-700">{r.kelasAngkatan}</td>
                    <td className="px-3 py-2.5">{r.mataKuliah}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">{r.jamDatang}</td>
                    <td className="px-3 py-2.5 font-semibold text-emerald-700">{r.status}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      <div>{r.keterangan}</div>
                      <div className="text-[11px] text-slate-400">{r.sesi}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {r.id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRecord(r.id)}
                          title="Hapus catatan"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-rose-700 hover:bg-rose-50 rounded-lg font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      )}
                    </td>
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
