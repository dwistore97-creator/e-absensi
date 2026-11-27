import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  fetchAbsensiReport,
  fetchDropdownOptions,
  fetchJadwalList,
  getJakartaTodayYmd,
  scanMahasiswaQrByStaff,
} from '../lib/attendanceService';
import type { AbsensiRecord, AppConfig, DropdownOptions, JadwalRecord, UserProfile } from '../types';

interface StaffScannerViewProps {
  user: UserProfile;
  config: AppConfig;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function StaffScannerView({ user, config, onShowToast }: StaffScannerViewProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const [dropdowns, setDropdowns] = useState<DropdownOptions>({
    prodiList: [],
    kelasList: [],
    mataKuliahList: [],
  });
  const [jadwalList, setJadwalList] = useState<JadwalRecord[]>([]);
  const [todayAbsensi, setTodayAbsensi] = useState<AbsensiRecord[]>([]);

  const [selectedSchedId, setSelectedSchedId] = useState('');
  const [mataKuliah, setMataKuliah] = useState(user.mataKuliah[0] || 'Kuliah Umum');
  const [prodiTarget, setProdiTarget] = useState('');
  const [kelasTarget, setKelasTarget] = useState('');
  const [jamDatang, setJamDatang] = useState(config.jam_masuk_akhir || '08:00');
  const [jamPulang, setJamPulang] = useState(config.jam_pulang_mulai || '15:00');
  const [scanMode, setScanMode] = useState<'masuk' | 'pulang' | 'auto'>('masuk');

  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [scanResult, setScanResult] = useState<{
    tone: 'neutral' | 'success' | 'warning' | 'error';
    message: string;
    studentLine?: string;
    sessionLine?: string;
  } | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const today = getJakartaTodayYmd();
      const [dd, jd, abs] = await Promise.all([
        fetchDropdownOptions(),
        fetchJadwalList(user),
        fetchAbsensiReport({ tanggalMulai: today, tanggalAkhir: today }),
      ]);
      setDropdowns(dd);
      setJadwalList(jd);
      setTodayAbsensi(abs);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat scanner.');
    }
  }, [user, onShowToast]);

  useEffect(() => {
    loadInitial();
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
      }
    };
  }, [loadInitial]);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
  };

  const processStudentQr = useCallback(
    async (rawCode: string, bypassCooldown: boolean) => {
      const clean = rawCode.trim();
      if (!clean) return;
      const nowMs = Date.now();
      if (!bypassCooldown && lastScanRef.current.code === clean && nowMs - lastScanRef.current.ts < 3500) {
        return;
      }
      lastScanRef.current = { code: clean, ts: nowMs };

      setScanResult({
        tone: 'neutral',
        message: 'Mencatat kehadiran mahasiswa ke Supabase...',
      });

      try {
        const res = await scanMahasiswaQrByStaff({
          rawCode: clean,
          mataKuliah: mataKuliah.trim(),
          prodiTarget,
          kelasTarget,
          jamDatang,
          jamPulang,
          scanMode,
        });

        if (res.success) {
          setScanResult({
            tone: 'success',
            message: res.message,
            studentLine: res.student
              ? `Mahasiswa: ${res.student.nama} (${res.student.nim} · ${res.student.kelasAngkatan || '-'})`
              : undefined,
            sessionLine: `Sesi: ${res.sesi || mataKuliah} · Jam: ${res.jam || '-'}`,
          });
          onShowToast('success', res.message);
          const today = getJakartaTodayYmd();
          const refreshed = await fetchAbsensiReport({ tanggalMulai: today, tanggalAkhir: today });
          setTodayAbsensi(refreshed);
        } else {
          setScanResult({
            tone: res.alreadyRecorded ? 'warning' : 'error',
            message: res.message,
          });
          onShowToast('error', res.message);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mencatat presensi.';
        setScanResult({ tone: 'error', message: msg });
        onShowToast('error', msg);
      }
    },
    [mataKuliah, prodiTarget, kelasTarget, jamDatang, jamPulang, scanMode, onShowToast]
  );

  const startCamera = async () => {
    await stopCamera();
    setCameraError('');
    const scanner = new Html5Qrcode('staffQrReaderEl');
    scannerRef.current = scanner;
    const cfg = { fps: 10, qrbox: { width: 220, height: 220 } };

    try {
      let cameraArg: string | { facingMode: string } = { facingMode: 'environment' };
      try {
        const cams = await Html5Qrcode.getCameras();
        if (cams && cams.length > 0) {
          const backCam = cams.find((c) => /back|rear|environment|belakang/i.test(c.label || ''));
          cameraArg = (backCam || cams[0]).id;
        }
      } catch {
        // fallback
      }

      try {
        await scanner.start(
          cameraArg,
          cfg,
          (decoded) => processStudentQr(decoded, false),
          () => {}
        );
      } catch {
        await scanner.start(
          { facingMode: 'user' },
          cfg,
          (decoded) => processStudentQr(decoded, false),
          () => {}
        );
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Izin kamera ditolak';
      setCameraError(
        `Kamera live gagal diakses (${detail}). Gunakan "Scan Foto QR" atau input kode manual.`
      );
      onShowToast('error', 'Kamera live gagal diakses.');
    }
  };

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const fileScanner = new Html5Qrcode('staffQrFileTmp');
      const decoded = await fileScanner.scanFile(file, false);
      try {
        fileScanner.clear();
      } catch {
        // ignore
      }
      processStudentQr(decoded, true);
    } catch {
      setScanResult({
        tone: 'error',
        message: 'QR Code mahasiswa tidak terbaca pada foto tersebut. Pastikan gambar QR jelas.',
      });
      onShowToast('error', 'QR Code tidak terbaca dari foto.');
    }
  };

  const handleManual = (e: FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    const val = manualCode.trim();
    setManualCode('');
    processStudentQr(val, true);
  };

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

  const presets = [
    'Kuliah Umum',
    'Seminar Akademik',
    'Praktikum Laboratorium',
    'Bimbingan Akademik',
    'Kegiatan Kemahasiswaan',
    'Ujian / Evaluasi',
  ];
  const suggestions = Array.from(
    new Set([...user.mataKuliah, ...dropdowns.mataKuliahList, ...presets].filter(Boolean))
  );

  const filteredToday = todayAbsensi.filter(
    (r) =>
      !mataKuliah.trim() ||
      r.mataKuliah.trim().toLowerCase() === mataKuliah.trim().toLowerCase()
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
        <div>
          <h2 className="text-base font-bold text-slate-900">Scan QR Code Mahasiswa</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pindai QR pada akun/KTM mahasiswa untuk mencatat kehadiran mata kuliah atau kegiatan.
          </p>
        </div>

        {jadwalList.length > 0 && (
          <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
            <label className="block text-xs font-semibold text-indigo-900 mb-1">
              Isi Cepat dari Jadwal Mata Kuliah
            </label>
            <select
              value={selectedSchedId}
              onChange={(e) => handleScheduleChange(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs"
            >
              <option value="">-- Pilih Jadwal atau Kegiatan Bebas --</option>
              {jadwalList.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.hari} ({j.jamMulai}–{j.jamSelesai}) · {j.mataKuliah} · {j.kelasAngkatan}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="text-xs space-y-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Mata Kuliah / Kegiatan Perkuliahan *
            </label>
            <input
              type="text"
              list="staffScanMkList"
              value={mataKuliah}
              onChange={(e) => setMataKuliah(e.target.value)}
              placeholder="Pilih atau ketik mata kuliah / kegiatan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
            <datalist id="staffScanMkList">
              {suggestions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Filter Prodi</label>
              <select
                value={prodiTarget}
                onChange={(e) => setProdiTarget(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl"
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
              <label className="block font-semibold text-slate-700 mb-1">Filter Kelas</label>
              <select
                value={kelasTarget}
                onChange={(e) => setKelasTarget(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl"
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

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Jam Masuk</label>
              <input
                type="time"
                value={jamDatang}
                onChange={(e) => setJamDatang(e.target.value)}
                className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Jam Pulang</label>
              <input
                type="time"
                value={jamPulang}
                onChange={(e) => setJamPulang(e.target.value)}
                className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mode Scan</label>
              <select
                value={scanMode}
                onChange={(e) => setScanMode(e.target.value as 'masuk' | 'pulang' | 'auto')}
                className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="masuk">Absen Masuk</option>
                <option value="pulang">Absen Pulang</option>
                <option value="auto">Otomatis</option>
              </select>
            </div>
          </div>
        </div>

        <div id="staffQrReaderEl" className="w-full rounded-xl overflow-hidden bg-slate-900 min-h-[220px]" />
        <div id="staffQrFileTmp" className="hidden" />

        {cameraError && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
            {cameraError}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={startCamera}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl"
          >
            Aktifkan Kamera Live
          </button>
          <button
            type="button"
            onClick={stopCamera}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
          >
            Matikan Kamera
          </button>
          <label className="inline-flex items-center px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl cursor-pointer">
            <span>Scan Foto QR</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageFile}
              className="hidden"
            />
          </label>
        </div>

        <form onSubmit={handleManual} className="pt-3 border-t border-slate-200 flex gap-2">
          <input
            type="text"
            required
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Masukkan kode MHS-QR:... atau NIM"
            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl"
          >
            Catat
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <div
          className={`p-5 rounded-2xl text-xs border ${
            !scanResult
              ? 'bg-white border-slate-200 text-slate-500 text-center'
              : scanResult.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : scanResult.tone === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : scanResult.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-slate-100 border-slate-200 text-slate-700'
          }`}
        >
          {!scanResult ? (
            'Aktifkan kamera atau scan foto QR mahasiswa. Kamera tetap menyala agar pemindaian beruntun lebih cepat.'
          ) : (
            <div>
              <div className="font-bold text-sm">{scanResult.message}</div>
              {scanResult.studentLine && <div className="mt-1.5">{scanResult.studentLine}</div>}
              {scanResult.sessionLine && (
                <div className="mt-1 font-mono">{scanResult.sessionLine}</div>
              )}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">Mahasiswa Tercatat Hari Ini</span>
            <span className="text-xs font-bold font-mono tabular-nums text-indigo-700">
              {filteredToday.length} tercatat
            </span>
          </div>
          <div className="overflow-x-auto">
            {filteredToday.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada mahasiswa tercatat untuk sesi ini hari ini.
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Mahasiswa</th>
                    <th className="px-3 py-2">NIM</th>
                    <th className="px-3 py-2">Kelas</th>
                    <th className="px-3 py-2">Masuk</th>
                    <th className="px-3 py-2">Pulang</th>
                    <th className="px-3 py-2">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredToday.map((r, i) => (
                    <tr key={r.id || `${r.nim}-${i}`}>
                      <td className="px-3 py-2 font-semibold text-slate-900">{r.nama}</td>
                      <td className="px-3 py-2 font-mono">{r.nim}</td>
                      <td className="px-3 py-2 font-semibold text-indigo-700">
                        {r.kelasAngkatan || '-'}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">{r.jamDatang || '-'}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{r.jamPulang || '-'}</td>
                      <td
                        className={`px-3 py-2 font-semibold ${
                          r.keterangan.includes('Terlambat') ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {r.keterangan || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
