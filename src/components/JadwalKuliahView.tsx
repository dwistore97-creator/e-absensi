import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Play, QrCode, RefreshCw } from 'lucide-react';
import {
  addJadwal,
  deleteJadwal,
  fetchActiveQrSessions,
  fetchJadwalList,
  fetchStaffList,
  getAutoQrTokenForSchedule,
  getJakartaDayName,
  getJakartaTimeParts,
  resyncAllJadwal,
  runAutoQrScheduler,
  toggleJadwalAutoQr,
  updateJadwal,
} from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type {
  ActiveQrSessionRecord,
  ActiveView,
  JadwalRecord,
  StaffRecord,
  UserProfile,
} from '../types';
import { QrCodeBox } from './QrCodeBox';

interface JadwalKuliahViewProps {
  user: UserProfile;
  onJumpToQr: (view: ActiveView, prefill: JadwalRecord) => void;
  onRequestConfirm: (title: string, msg: string, onConfirm: () => void) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function JadwalKuliahView({
  user,
  onJumpToQr,
  onRequestConfirm,
  onShowToast,
}: JadwalKuliahViewProps) {
  const [jadwalList, setJadwalList] = useState<JadwalRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffRecord[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveQrSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterKelas, setFilterKelas] = useState('');
  const [runningScheduler, setRunningScheduler] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [previewQr, setPreviewQr] = useState<ActiveQrSessionRecord | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [mataKuliah, setMataKuliah] = useState('');
  const [kelasAngkatan, setKelasAngkatan] = useState('');
  const [prodi, setProdi] = useState('');
  const [dosenUsername, setDosenUsername] = useState('');
  const [hari, setHari] = useState<JadwalRecord['hari']>('Senin');
  const [jamMulai, setJamMulai] = useState('08:00');
  const [jamSelesai, setJamSelesai] = useState('10:30');
  const [ruangan, setRuangan] = useState('');
  const [autoQrEnabled, setAutoQrEnabled] = useState(true);
  const [autoQrLeadMinutes, setAutoQrLeadMinutes] = useState(10);
  const [autoQrDurationMinutes, setAutoQrDurationMinutes] = useState(30);
  const [syncCheck, setSyncCheck] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [jd, st, qrList] = await Promise.all([
        fetchJadwalList(user),
        fetchStaffList(),
        fetchActiveQrSessions(),
      ]);
      setJadwalList(jd);
      setStaffList(st);
      setActiveSessions(qrList);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat jadwal.');
    } finally {
      setLoading(false);
    }
  }, [user, onShowToast]);

  useEffect(() => {
    loadData();
    if (!supabase) return;
    const channel = supabase
      .channel('jadwal-auto-qr-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'qr_sessions' }, () => {
        fetchActiveQrSessions().then(setActiveSessions).catch(() => {});
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadData]);

  const openModal = (j: JadwalRecord | null) => {
    if (j) {
      setEditId(j.id);
      setMataKuliah(j.mataKuliah);
      setKelasAngkatan(j.kelasAngkatan);
      setProdi(j.prodi);
      setDosenUsername(j.dosenUsername);
      setHari(j.hari);
      setJamMulai(j.jamMulai);
      setJamSelesai(j.jamSelesai);
      setRuangan(j.ruangan === '-' ? '' : j.ruangan);
      setAutoQrEnabled(Boolean(j.autoQrEnabled));
      setAutoQrLeadMinutes(j.autoQrLeadMinutes ?? 10);
      setAutoQrDurationMinutes(j.autoQrDurationMinutes ?? 30);
    } else {
      setEditId(null);
      setMataKuliah('');
      setKelasAngkatan('');
      setProdi('');
      setDosenUsername(staffList[0]?.username || '');
      setHari('Senin');
      setJamMulai('08:00');
      setJamSelesai('10:30');
      setRuangan('');
      setAutoQrEnabled(true);
      setAutoQrLeadMinutes(10);
      setAutoQrDurationMinutes(30);
    }
    setSyncCheck(true);
    setModalOpen(true);
  };

  const handleDosenChange = (uname: string) => {
    setDosenUsername(uname);
    const st = staffList.find((x) => x.username === uname);
    if (st?.prodi && !prodi.trim()) {
      setProdi(st.prodi);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const st = staffList.find((x) => x.username === dosenUsername);
    const payload: Omit<JadwalRecord, 'id'> = {
      mataKuliah: mataKuliah.trim(),
      kelasAngkatan: kelasAngkatan.trim(),
      prodi: prodi.trim(),
      dosenUsername,
      dosenNama: st?.nama || dosenUsername,
      hari,
      jamMulai,
      jamSelesai,
      ruangan: ruangan.trim() || '-',
      autoQrEnabled,
      autoQrLeadMinutes: Math.max(0, Math.min(120, Number(autoQrLeadMinutes) || 0)),
      autoQrDurationMinutes: Math.max(5, Math.min(240, Number(autoQrDurationMinutes) || 30)),
    };
    try {
      if (editId) {
        await updateJadwal(editId, payload, syncCheck);
        onShowToast('success', 'Jadwal mata kuliah berhasil diperbarui.');
      } else {
        await addJadwal(payload, syncCheck);
        onShowToast('success', 'Jadwal mata kuliah berhasil ditambahkan.');
      }
      setModalOpen(false);
      if (payload.autoQrEnabled) {
        await runAutoQrScheduler(user).catch(() => {});
      }
      await loadData();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan jadwal.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoQr = async (j: JadwalRecord) => {
    const nextVal = !j.autoQrEnabled;
    setTogglingId(j.id);
    try {
      await toggleJadwalAutoQr(j, nextVal);
      if (nextVal) {
        await runAutoQrScheduler(user).catch(() => {});
      }
      await loadData();
      onShowToast(
        'success',
        nextVal
          ? `QR otomatis diaktifkan untuk ${j.mataKuliah} (${j.kelasAngkatan}).`
          : `QR otomatis dinonaktifkan untuk ${j.mataKuliah}.`
      );
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal mengubah status QR otomatis.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleRunScheduler = async (forceAllToday: boolean) => {
    setRunningScheduler(true);
    try {
      const res = await runAutoQrScheduler(user, { forceAllToday });
      await loadData();
      if (res.skippedHoliday) {
        onShowToast('error', `Hari ini tercatat libur (${res.skippedHoliday}). Penjadwalan dilewati.`);
      } else if (res.created.length > 0) {
        onShowToast(
          'success',
          `${res.created.length} sesi QR otomatis berhasil dibuat untuk jadwal hari ${res.hari}.`
        );
      } else {
        onShowToast(
          'success',
          forceAllToday
            ? `Semua jadwal QR otomatis hari ${res.hari} sudah memiliki sesi aktif atau belum diaktifkan.`
            : `Tidak ada jadwal QR otomatis baru yang memasuki rentang jam kuliah saat ini (${res.hari}).`
        );
      }
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menjalankan penjadwalan.');
    } finally {
      setRunningScheduler(false);
    }
  };

  const handleDelete = (j: JadwalRecord) => {
    onRequestConfirm(
      'Hapus Jadwal',
      `Yakin ingin menghapus jadwal ${j.mataKuliah} (${j.kelasAngkatan})?`,
      async () => {
        try {
          await deleteJadwal(j.id);
          onShowToast('success', 'Jadwal mata kuliah berhasil dihapus.');
          await loadData();
        } catch (err) {
          onShowToast('error', err instanceof Error ? err.message : 'Gagal menghapus jadwal.');
        }
      }
    );
  };

  const handleResyncAll = async () => {
    try {
      const count = await resyncAllJadwal(user);
      onShowToast('success', `${count} jadwal disinkronkan ke dosen & mahasiswa kelas terkait.`);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal sinkronisasi.');
    }
  };

  const copyToken = (token: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(token).then(() => {
        onShowToast('success', 'Token QR disalin ke clipboard.');
      });
    }
  };

  const kelasOpts = Array.from(
    new Set(jadwalList.map((j) => j.kelasAngkatan).filter(Boolean))
  ).sort();
  const rows = jadwalList.filter((j) => !filterKelas || j.kelasAngkatan === filterKelas);

  const jakartaDay = getJakartaDayName();
  const { hhmm } = getJakartaTimeParts();
  const autoEnabledCount = jadwalList.filter((j) => j.autoQrEnabled).length;
  const todayAutoSchedules = jadwalList.filter(
    (j) => j.autoQrEnabled && j.hari === jakartaDay
  );
  const autoSessions = activeSessions.filter((s) => s.isAuto);

  const activeSessionByToken = new Map(activeSessions.map((s) => [s.qrToken, s]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Jadwal Mata Kuliah &amp; QR Otomatis</h2>
          <p className="text-xs text-slate-500">
            Atur jadwal kuliah dan aktifkan pembuatan sesi QR Code otomatis saat perkuliahan dimulai.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleResyncAll}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Sinkronkan Semua
          </button>
          <button
            type="button"
            onClick={() => openModal(null)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            + Tambah Jadwal
          </button>
        </div>
      </div>

      {/* Automatic QR Scheduler Panel */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                Penjadwalan Sesi QR Otomatis
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Waktu server: <span className="font-semibold text-slate-700">{jakartaDay}, {hhmm} WIB</span>
                {' · '}
                <span className="font-semibold text-indigo-700 tabular-nums">{autoEnabledCount}</span> dari{' '}
                <span className="tabular-nums">{jadwalList.length}</span> jadwal aktifkan Auto-QR
                {todayAutoSchedules.length > 0 && (
                  <> · <span className="tabular-nums font-semibold text-emerald-700">{todayAutoSchedules.length}</span> jadwal hari ini</>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runningScheduler}
              onClick={() => handleRunScheduler(false)}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {runningScheduler ? 'Memeriksa...' : 'Cek & Buat Sesuai Jam'}
            </button>
            <button
              type="button"
              disabled={runningScheduler || todayAutoSchedules.length === 0}
              onClick={() => handleRunScheduler(true)}
              className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Generate Semua Hari Ini
            </button>
          </div>
        </div>

        {autoSessions.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-2">
              Sesi QR Otomatis Aktif Sekarang ({autoSessions.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {autoSessions.map((ses) => (
                <div
                  key={ses.id}
                  className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{ses.mataKuliah}</div>
                    <div className="text-[11px] text-slate-600 truncate">
                      {ses.kelasAngkatanTarget || 'Semua Kelas'} · s/d{' '}
                      <span className="font-mono font-semibold tabular-nums">{ses.expiresAtDisplay} WIB</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewQr(ses)}
                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Lihat QR
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="">Semua Kelas / Angkatan</option>
          {kelasOpts.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500">Memuat jadwal kuliah...</div>
          ) : rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Belum ada jadwal mata kuliah.
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Hari &amp; Jam</th>
                  <th className="px-3 py-2.5">Mata Kuliah</th>
                  <th className="px-3 py-2.5">Kelas/Angkatan</th>
                  <th className="px-3 py-2.5">Dosen / Tendik</th>
                  <th className="px-3 py-2.5">Ruangan</th>
                  <th className="px-3 py-2.5">QR Otomatis</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((j) => {
                  const expectedToken = getAutoQrTokenForSchedule(j.id);
                  const liveSession = activeSessionByToken.get(expectedToken);
                  return (
                    <tr key={j.id}>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{j.hari}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {j.jamMulai} – {j.jamSelesai}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{j.mataKuliah}</div>
                        <div className="text-[11px] text-slate-500">{j.prodi || '-'}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-indigo-700">
                        {j.kelasAngkatan}
                      </td>
                      <td className="px-3 py-2.5">{j.dosenNama}</td>
                      <td className="px-3 py-2.5 text-slate-600">{j.ruangan || '-'}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={togglingId === j.id}
                            onClick={() => handleToggleAutoQr(j)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              j.autoQrEnabled
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            {togglingId === j.id
                              ? 'Menyimpan...'
                              : j.autoQrEnabled
                              ? `Aktif · H-${j.autoQrLeadMinutes ?? 10}m (${j.autoQrDurationMinutes ?? 30}m)`
                              : 'Nonaktif'}
                          </button>
                          {liveSession && (
                            <button
                              type="button"
                              onClick={() => setPreviewQr(liveSession)}
                              className="text-[11px] font-semibold text-indigo-700 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Lihat QR
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onJumpToQr('buat-qr', j)}
                          className="text-emerald-700 hover:underline font-semibold cursor-pointer"
                        >
                          Buat Manual
                        </button>
                        <button
                          type="button"
                          onClick={() => openModal(j)}
                          className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(j)}
                          className="text-rose-600 hover:underline font-semibold cursor-pointer"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add/Edit Schedule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editId ? 'Edit Jadwal Mata Kuliah' : 'Tambah Jadwal Mata Kuliah'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-300 hover:text-white text-sm px-2"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mata Kuliah *</label>
                <input
                  type="text"
                  required
                  value={mataKuliah}
                  onChange={(e) => setMataKuliah(e.target.value)}
                  placeholder="Contoh: Algoritma & Pemrograman"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kelas / Angkatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={kelasAngkatan}
                    onChange={(e) => setKelasAngkatan(e.target.value)}
                    placeholder="Contoh: TI-2024A"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Program Studi</label>
                  <input
                    type="text"
                    value={prodi}
                    onChange={(e) => setProdi(e.target.value)}
                    placeholder="Teknik Informatika"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Dosen / Tendik Pengampu *
                </label>
                <select
                  required
                  value={dosenUsername}
                  onChange={(e) => handleDosenChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">-- Pilih Dosen / Tendik --</option>
                  {staffList.map((st) => (
                    <option key={st.username} value={st.username}>
                      {st.nama} ({st.role.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hari *</label>
                  <select
                    value={hari}
                    onChange={(e) => setHari(e.target.value as JadwalRecord['hari'])}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jam Mulai *</label>
                  <input
                    type="time"
                    required
                    value={jamMulai}
                    onChange={(e) => setJamMulai(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jam Selesai *</label>
                  <input
                    type="time"
                    required
                    value={jamSelesai}
                    onChange={(e) => setJamSelesai(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ruangan</label>
                <input
                  type="text"
                  value={ruangan}
                  onChange={(e) => setRuangan(e.target.value)}
                  placeholder="Contoh: Lab Komputer 1"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              {/* Auto-QR Configuration */}
              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2.5">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoQrEnabled}
                    onChange={(e) => setAutoQrEnabled(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-emerald-950">
                      Aktifkan Pembuatan QR Code Otomatis
                    </div>
                    <div className="text-[11px] text-emerald-800">
                      Sistem akan menerbitkan sesi QR absensi secara otomatis sesuai hari &amp; jam
                      perkuliahan (kecuali hari libur).
                    </div>
                  </div>
                </label>

                {autoQrEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block font-semibold text-emerald-900 mb-1">
                        Buka Sebelum Kuliah (Menit)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={autoQrLeadMinutes}
                        onChange={(e) => setAutoQrLeadMinutes(Number(e.target.value) || 0)}
                        className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-emerald-900 mb-1">
                        Masa Berlaku QR (Menit)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={autoQrDurationMinutes}
                        onChange={(e) => setAutoQrDurationMinutes(Number(e.target.value) || 30)}
                        className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncCheck}
                  onChange={(e) => setSyncCheck(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-slate-700">
                  Sinkronkan otomatis mata kuliah ke profil dosen &amp; mahasiswa kelas terkait.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Jadwal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto QR Preview Modal */}
      {previewQr && (
        <div className="fixed inset-0 z-[75] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-center">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="text-xs font-bold">Sesi QR Otomatis Aktif</div>
              <button
                type="button"
                onClick={() => setPreviewQr(null)}
                className="text-slate-300 hover:text-white text-sm px-2"
              >
                ✕
              </button>
            </div>
            <div className="p-5 flex flex-col items-center">
              <div className="text-sm font-bold text-slate-900">{previewQr.mataKuliah}</div>
              <div className="text-[11px] text-slate-500 mt-0.5 mb-3">
                {previewQr.kelasAngkatanTarget || 'Semua Kelas'}
                {previewQr.prodiTarget ? ` · ${previewQr.prodiTarget}` : ''}
                <br />
                Jam {previewQr.jamDatang} – {previewQr.jamPulang} WIB
              </div>
              <div className="p-3 bg-white border border-slate-200 rounded-xl inline-block mb-3">
                <QrCodeBox value={previewQr.qrToken} size={220} />
              </div>
              <div className="text-xs font-mono font-bold text-indigo-700 mb-1">
                {previewQr.qrToken}
              </div>
              <div className="text-[11px] text-slate-500 mb-4 tabular-nums">
                Berlaku sampai: {previewQr.expiresAtDisplay} WIB
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => copyToken(previewQr.qrToken)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Salin Token QR
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewQr(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
