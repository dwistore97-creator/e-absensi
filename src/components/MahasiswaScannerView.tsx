import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { MapPin, RefreshCw } from 'lucide-react';
import { fetchAppConfig, scanAbsensiQr } from '../lib/attendanceService';
import {
  getCurrentBrowserPosition,
  parseGeolocationConfig,
  validateGeolocationRadius,
} from '../lib/geolocation';
import type { AppConfig } from '../types';

interface MahasiswaScannerViewProps {
  config: AppConfig;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
  onAttendanceSuccess?: (info: { message: string; sesi?: string; jam?: string; type?: string }) => void;
}

export function MahasiswaScannerView({
  config,
  onShowToast,
  onAttendanceSuccess,
}: MahasiswaScannerViewProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [activeConfig, setActiveConfig] = useState<AppConfig>(config);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [gpsError, setGpsError] = useState('');
  const [detectingGps, setDetectingGps] = useState(false);
  const [resultBox, setResultBox] = useState<{
    type: 'loading' | 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    setActiveConfig(config);
  }, [config]);

  const refreshLocation = useCallback(async () => {
    setDetectingGps(true);
    setGpsError('');
    try {
      const pos = await getCurrentBrowserPosition();
      setCoords(pos);
      return pos;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mendeteksi lokasi GPS.';
      setGpsError(msg);
      return null;
    } finally {
      setDetectingGps(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchAppConfig()
      .then((fresh) => {
        if (!mounted) return;
        setActiveConfig(fresh);
        if (fresh.geolokasi_aktif) {
          refreshLocation();
        }
      })
      .catch(() => {
        if (mounted && config.geolokasi_aktif) {
          refreshLocation();
        }
      });
    return () => {
      mounted = false;
    };
  }, [config.geolokasi_aktif, refreshLocation]);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors when already idle
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
      }
    };
  }, []);

  const processToken = async (qrToken: string) => {
    setResultBox({ type: 'loading', message: 'Memvalidasi lokasi & QR Code ke Supabase...' });
    try {
      const latestCfg = await fetchAppConfig().catch(() => activeConfig);
      setActiveConfig(latestCfg);

      let currentCoords = coords;
      if (latestCfg.geolokasi_aktif) {
        const freshPos = await refreshLocation();
        if (freshPos) currentCoords = freshPos;
        const geoCheck = validateGeolocationRadius(
          currentCoords?.lat,
          currentCoords?.lng,
          latestCfg
        );
        if (!geoCheck.allowed) {
          setResultBox({ type: 'error', message: geoCheck.message });
          onShowToast('error', geoCheck.message);
          return;
        }
      }

      const res = await scanAbsensiQr(qrToken, currentCoords);
      if (res.success) {
        setResultBox({
          type: 'success',
          message: res.message,
          detail: `Mata Kuliah: ${res.sesi || '-'} · Jam: ${res.jam || '-'}`,
        });
        onShowToast('success', res.message);
        onAttendanceSuccess?.({
          message: res.message,
          sesi: res.sesi,
          jam: res.jam,
          type: res.type,
        });
      } else {
        setResultBox({ type: 'error', message: res.message });
        onShowToast('error', res.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scan gagal.';
      setResultBox({ type: 'error', message: msg });
      onShowToast('error', msg);
    }
  };

  const startCamera = async () => {
    await stopCamera();
    setCameraError('');
    const scanner = new Html5Qrcode('mhsQrReaderEl');
    scannerRef.current = scanner;
    const scanCfg = { fps: 10, qrbox: { width: 220, height: 220 } };

    try {
      let cameraArg: string | { facingMode: string } = { facingMode: 'environment' };
      try {
        const cams = await Html5Qrcode.getCameras();
        if (cams && cams.length > 0) {
          const backCam = cams.find((c) => /back|rear|environment|belakang/i.test(c.label || ''));
          cameraArg = (backCam || cams[0]).id;
        }
      } catch {
        // fallback to facingMode
      }

      try {
        await scanner.start(
          cameraArg,
          scanCfg,
          (decoded) => {
            stopCamera();
            processToken(decoded);
          },
          () => {}
        );
      } catch {
        await scanner.start(
          { facingMode: 'user' },
          scanCfg,
          (decoded) => {
            stopCamera();
            processToken(decoded);
          },
          () => {}
        );
      }
      setCameraActive(true);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Izin kamera ditolak';
      setCameraError(
        `Kamera live gagal diakses (${detail}). Gunakan tombol "Scan Foto / Gambar QR" atau masukkan token manual.`
      );
      onShowToast('error', 'Kamera live tidak dapat diakses.');
    }
  };

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const fileScanner = new Html5Qrcode('mhsQrFileTmp');
      const decoded = await fileScanner.scanFile(file, false);
      try {
        fileScanner.clear();
      } catch {
        // ignore
      }
      processToken(decoded);
    } catch {
      setResultBox({
        type: 'error',
        message: 'QR Code tidak terbaca pada gambar tersebut. Pastikan foto QR fokus dan jelas.',
      });
      onShowToast('error', 'QR Code gagal terbaca dari gambar.');
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processToken(manualCode.trim());
  };

  const parsedGeo = parseGeolocationConfig(activeConfig);
  const geoStatus = validateGeolocationRadius(coords?.lat, coords?.lng, activeConfig);

  return (
    <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">Scan QR Absensi</h2>
        <p className="text-xs text-slate-500 mt-1">
          Gunakan kamera live, foto QR dari kamera HP, atau masukkan token manual.
        </p>
      </div>

      {parsedGeo.enabled && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2.5 ${
            detectingGps
              ? 'bg-slate-50 border-slate-200 text-slate-700'
              : geoStatus.allowed
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                Validasi Lokasi Aktif ({parsedGeo.locationName} · Maks {parsedGeo.radiusMeters} m)
              </div>
              <div className="mt-0.5 leading-relaxed">
                {detectingGps
                  ? 'Mendeteksi koordinat GPS perangkat Anda...'
                  : gpsError || geoStatus.message}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={refreshLocation}
            disabled={detectingGps}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-current/20 rounded-lg font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${detectingGps ? 'animate-spin' : ''}`} />
            Perbarui GPS
          </button>
        </div>
      )}

      <div id="mhsQrReaderEl" className="w-full rounded-xl overflow-hidden bg-slate-900 min-h-[240px]" />
      <div id="mhsQrFileTmp" className="hidden" />

      {cameraError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-2">
          <div className="font-medium leading-relaxed">{cameraError}</div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={startCamera}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
        >
          {cameraActive ? 'Kamera Aktif' : 'Aktifkan Kamera Live'}
        </button>
        <button
          type="button"
          onClick={stopCamera}
          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl whitespace-nowrap"
        >
          Matikan Kamera
        </button>
        <label className="inline-flex items-center px-4 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap">
          <span>Scan Foto / Gambar QR</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageFile}
            className="hidden"
          />
        </label>
      </div>

      <form onSubmit={handleManualSubmit} className="pt-3 border-t border-slate-200 flex gap-2">
        <input
          type="text"
          required
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder="Tempel kode token QR (misal: CAMPUS-QR-...)"
          className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono"
        />
        <button
          type="submit"
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
        >
          Kirim
        </button>
      </form>

      {resultBox && (
        <div
          className={`p-3.5 rounded-xl text-xs border ${
            resultBox.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : resultBox.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-slate-100 border-slate-200 text-slate-700'
          }`}
        >
          <div className="font-bold">{resultBox.message}</div>
          {resultBox.detail && <div className="mt-1">{resultBox.detail}</div>}
        </div>
      )}
    </div>
  );
}
