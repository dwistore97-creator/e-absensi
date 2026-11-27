import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, QrCode, RefreshCw } from 'lucide-react';
import {
  fetchActiveQrSessions,
  fetchDropdownOptions,
  fetchJadwalList,
  generateSessionQr,
} from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type {
  ActiveQrSessionRecord,
  AppConfig,
  DropdownOptions,
  JadwalRecord,
  UserProfile,
} from '../types';
import { QrCodeBox } from './QrCodeBox';

interface BuatQrViewProps {
  user: UserProfile;
  config: AppConfig;
  prefilledSchedule: JadwalRecord | null;
  onClearPrefill: () => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function BuatQrView({
  user,
  config,
  prefilledSchedule,
  onClearPrefill,
  onShowToast,
}: BuatQrViewProps) {
  const [dropdowns, setDropdowns] = useState<DropdownOptions>({
    prodiList: [],
    kelasList: [],
    mataKuliahList: [],
  });
  const [jadwalList, setJadwalList] = useState<JadwalRecord[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveQrSessionRecord[]>([]);
  const [selectedSchedId, setSelectedSchedId] = useState('');
  const [mataKuliah, setMataKuliah] = useState('');
  const [prodiTarget, setProdiTarget] = useState('');
  const [kelasTarget, setKelasTarget] = useState('');
  const [jamDatang, setJamDatang] = useState(config.jam_masuk_akhir || '08:00');
  const [jamPulang, setJamPulang] = useState(config.jam_pulang_mulai || '15:00');
  const [durasi, setDurasi] = useState(15);
  const [generating, setGenerating] = useState(false);

  const [qrResult, setQrResult] = useState<{
    qrToken: string;
    mataKuliah: string;
    prodiTarget: string;
    kelasAngkatanTarget: string;
    jamDatang: string;
    jamPulang: string;
    expiresAtDisplay: string;
    isAuto?: boolean;
  } | null>(null);

  const loadActiveSessions = useCallback(async () => {
    try {
      const list = await fetchActiveQrSessions();
      setActiveSessions(list);
    } catch {
      // ignore background refresh error
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([fetchDropdownOptions(), fetchJadwalList(user), fetchActiveQrSessions()])
      .then(([dd, jd, activeList]) => {
        if (!mounted) return;
        setDropdowns(dd);
        setJadwalList(jd);
        setActiveSessions(activeList);
        if (prefilledSchedule) {
          setSelectedSchedId(prefilledSchedule.id);
          setMataKuliah(prefilledSchedule.mataKuliah);
          setProdiTarget(prefilledSchedule.prodi || '');
          setKelasTarget(prefilledSchedule.kelasAngkatan || '');
          setJamDatang(prefilledSchedule.jamMulai || config.jam_masuk_akhir || '08:00');
          setJamPulang(prefilledSchedule.jamSelesai || config.jam_pulang_mulai || '15:00');
          onClearPrefill();
        } else if (user.mataKuliah.length > 0) {
          setMataKuliah(user.mataKuliah[0]);
        }
      })
      .catch((err) => {
        if (mounted) onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat opsi QR.');
      });

    if (!supabase) {
      return () => {
        mounted = false;
      };
    }

    const channel = supabase
      .channel('buat-qr-active-sessions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'qr_sessions' }, () => {
        loadActiveSessions();
      })
      .subscribe();

    return () => {
      mounted = false;
      supabase?.removeChannel(channel);
    };
  }, [user, config, prefilledSchedule, onClearPrefill, onShowToast, loadActiveSessions]);

  const userCourses =
    user.mataKuliah.length > 0 ? user.mataKuliah : dropdowns.mataKuliahList;

  const handleScheduleChange = (id: string) => {
    setSelectedSchedId(id);
    if (!id) return;
    const j = jadwalList.find((x) => x.id === id);
    if (!j) return;
    setMataKuliah(j.mataKuliah);
    if (j.prodi) setProdiTarget(j.prodi);
    if (j.kelasAngkatan) setKelasTarget(j.kelasAngkatan);
    if (j.jamMulai) setJamDatang(j.jamMulai);
    if (j.jamSelesai) setJamPulang(j.jamSelesai);
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await generateSessionQr({
        user,
        mataKuliah: mataKuliah.trim(),
        durasiMenit: durasi,
        prodiTarget,
        kelasTarget,
        jamDatang,
        jamPulang,
      });
      setQrResult({ ...res, isAuto: false });
      await loadActiveSessions();
      onShowToast('success', 'QR Code sesi berhasil dibuat.');
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal membuat QR.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectActiveSession = (ses: ActiveQrSessionRecord) => {
    setQrResult({
      qrToken: ses.qrToken,
      mataKuliah: ses.mataKuliah,
      prodiTarget: ses.prodiTarget || 'Semua Prodi',
      kelasAngkatanTarget: ses.kelasAngkatanTarget || 'Semua Kelas/Angkatan',
      jamDatang: ses.jamDatang,
      jamPulang: ses.jamPulang,
      expiresAtDisplay: ses.expiresAtDisplay,
      isAuto: ses.isAuto,
    });
  };

  const copyToken = () => {
    if (qrResult && navigator.clipboard) {
      navigator.clipboard.writeText(qrResult.qrToken).then(() => {
        onShowToast('success', 'Token QR disalin ke clipboard.');
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-base font-bold text-slate-900 mb-1">Buat Sesi QR Absensi</h2>
          <p className="text-xs text-slate-500 mb-4">
            Buat QR Code manual atau pilih sesi QR terjadwal otomatis yang sudah aktif di bawah.
          </p>

          <form onSubmit={handleGenerate} className="space-y-3.5 text-xs">
            {jadwalList.length > 0 && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
                <label className="block font-semibold text-indigo-900 mb-1">
                  Isi Cepat dari Jadwal Mata Kuliah
                </label>
                <select
                  value={selectedSchedId}
                  onChange={(e) => handleScheduleChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs"
                >
                  <option value="">-- Pilih Jadwal Terdaftar (Opsional) --</option>
                  {jadwalList.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.hari} ({j.jamMulai}–{j.jamSelesai}) · {j.mataKuliah} · Kelas {j.kelasAngkatan}
                      {j.autoQrEnabled ? ' [Auto-QR]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Mata Kuliah / Sesi *
              </label>
              <input
                type="text"
                list="qrMkList"
                required
                value={mataKuliah}
                onChange={(e) => setMataKuliah(e.target.value)}
                placeholder="Pilih atau ketik mata kuliah"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
              />
              <datalist id="qrMkList">
                {userCourses.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Target Program Studi
                </label>
                <select
                  value={prodiTarget}
                  onChange={(e) => setProdiTarget(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option value="">Semua Prodi</option>
                  {dropdowns.prodiList.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Target Kelas / Angkatan
                </label>
                <select
                  value={kelasTarget}
                  onChange={(e) => setKelasTarget(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option value="">Semua Kelas / Angkatan</option>
                  {dropdowns.kelasList.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jam Datang</label>
                <input
                  type="time"
                  value={jamDatang}
                  onChange={(e) => setJamDatang(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jam Pulang</label>
                <input
                  type="time"
                  value={jamPulang}
                  onChange={(e) => setJamPulang(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Durasi (Menit)</label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={durasi}
                  onChange={(e) => setDurasi(Number(e.target.value) || 15)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={generating}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl cursor-pointer"
            >
              {generating ? 'Membuat QR...' : 'Generate QR Code Sesi'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col items-center justify-center text-center">
          {!qrResult ? (
            <div className="text-xs text-slate-500 max-w-xs">
              Isi parameter di samping lalu klik Generate QR Code Sesi, atau pilih sesi QR aktif di
              bawah untuk ditampilkan.
            </div>
          ) : (
            <div>
              {qrResult.isAuto && (
                <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide mb-1">
                  Sesi QR Terjadwal Otomatis
                </div>
              )}
              <div className="text-sm font-bold text-slate-900 mb-1">{qrResult.mataKuliah}</div>
              <div className="text-[11px] text-slate-500 mb-3">
                {qrResult.kelasAngkatanTarget} · Datang {qrResult.jamDatang} · Pulang{' '}
                {qrResult.jamPulang}
              </div>
              <div className="p-3 bg-white border border-slate-200 rounded-xl inline-block mb-3">
                <QrCodeBox value={qrResult.qrToken} size={200} />
              </div>
              <div className="text-xs font-mono font-bold text-indigo-700 mb-1">
                {qrResult.qrToken}
              </div>
              <div className="text-[11px] text-slate-500 mb-3 tabular-nums">
                Berlaku sampai: {qrResult.expiresAtDisplay} WIB
              </div>
              <button
                type="button"
                onClick={copyToken}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Salin Token QR
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Active QR Sessions (Auto-scheduled + Manual) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-indigo-600" />
              Sesi QR Code Aktif Saat Ini ({activeSessions.length})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Mencakup sesi QR yang diterbitkan otomatis oleh penjadwalan kuliah maupun pembuatan
              manual.
            </p>
          </div>
          <button
            type="button"
            onClick={loadActiveSessions}
            className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>

        {activeSessions.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Belum ada sesi QR Code aktif saat ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeSessions.map((ses) => {
              const selected = qrResult?.qrToken === ses.qrToken;
              return (
                <div
                  key={ses.id}
                  className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 ${
                    selected
                      ? 'border-indigo-400 bg-indigo-50/60'
                      : ses.isAuto
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide ${
                          ses.isAuto ? 'text-emerald-700' : 'text-indigo-700'
                        }`}
                      >
                        {ses.isAuto ? 'Otomatis Jadwal' : 'Manual'}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        s/d {ses.expiresAtDisplay} WIB
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900">{ses.mataKuliah}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {ses.kelasAngkatanTarget || 'Semua Kelas'}
                      {ses.prodiTarget ? ` · ${ses.prodiTarget}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {ses.pembuatNama}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectActiveSession(ses)}
                    className="w-full py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                    Tampilkan QR
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
