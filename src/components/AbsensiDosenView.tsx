import { useCallback, useEffect, useState } from 'react';
import { MapPin, RefreshCw } from 'lucide-react';
import {
  fetchAbsensiDosenToday,
  fetchAppConfig,
  submitAbsensiDosen,
} from '../lib/attendanceService';
import {
  getCurrentBrowserPosition,
  parseGeolocationConfig,
  validateGeolocationRadius,
} from '../lib/geolocation';
import type { AbsensiDosenRecord, AppConfig, UserProfile } from '../types';
import { Avatar } from './Avatar';

interface AbsensiDosenViewProps {
  user: UserProfile;
  config: AppConfig;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function AbsensiDosenView({ user, config, onShowToast }: AbsensiDosenViewProps) {
  const [rec, setRec] = useState<AbsensiDosenRecord | null>(null);
  const [clock, setClock] = useState(new Date().toTimeString().slice(0, 8));
  const [activeConfig, setActiveConfig] = useState<AppConfig>(config);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('Mendeteksi lokasi GPS...');
  const [detectingGps, setDetectingGps] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setActiveConfig(config);
  }, [config]);

  const loadToday = useCallback(async () => {
    try {
      const data = await fetchAbsensiDosenToday(user.username);
      setRec(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat status presensi.');
    }
  }, [user.username, onShowToast]);

  const detectGps = useCallback(async () => {
    setDetectingGps(true);
    setGpsStatus('Mendeteksi lokasi GPS...');
    try {
      const pos = await getCurrentBrowserPosition();
      setCoords({ lat: pos.lat, lng: pos.lng });
      setGpsStatus(
        `GPS Aktif: ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)} (±${pos.accuracy} m)`
      );
      return { lat: pos.lat, lng: pos.lng };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mendeteksi lokasi GPS.';
      setGpsStatus(msg);
      return null;
    } finally {
      setDetectingGps(false);
    }
  }, []);

  useEffect(() => {
    loadToday();
    fetchAppConfig()
      .then((fresh) => setActiveConfig(fresh))
      .catch(() => {});
    detectGps();

    const timer = setInterval(() => {
      setClock(new Date().toTimeString().slice(0, 8));
    }, 1000);

    return () => clearInterval(timer);
  }, [loadToday, detectGps]);

  const handleAbsen = async (tipe: 'datang' | 'pulang') => {
    setSubmitting(true);
    try {
      const latestCfg = await fetchAppConfig().catch(() => activeConfig);
      setActiveConfig(latestCfg);

      let currentCoords = coords;
      if (!currentCoords) {
        currentCoords = await detectGps();
      }
      if (latestCfg.geolokasi_aktif && !currentCoords) {
        onShowToast('error', 'Lokasi GPS belum terdeteksi. Aktifkan izin lokasi browser.');
        return;
      }

      const msg = await submitAbsensiDosen(
        user,
        tipe,
        currentCoords?.lat ?? null,
        currentCoords?.lng ?? null,
        latestCfg
      );
      onShowToast('success', msg);
      await loadToday();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan presensi.');
    } finally {
      setSubmitting(false);
    }
  };

  const parsedGeo = parseGeolocationConfig(activeConfig);
  const geoCheck = validateGeolocationRadius(coords?.lat, coords?.lng, activeConfig);

  return (
    <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <Avatar fotoUrl={user.foto} name={user.nama} sizeClass="w-14 h-14" />
          <div>
            <h2 className="text-base font-bold text-slate-900">{user.nama}</h2>
            <p className="text-xs text-slate-500">
              {user.role.toUpperCase()} · {user.prodi || 'Umum'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={detectGps}
          disabled={detectingGps}
          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${detectingGps ? 'animate-spin' : ''}`} />
          Perbarui GPS
        </button>
      </div>

      <div className="p-4 bg-slate-900 text-white rounded-xl text-center">
        <div className="text-2xl font-mono font-bold tabular-nums">{clock}</div>
        <div className="text-[11px] text-indigo-200 mt-1">{gpsStatus}</div>
      </div>

      {parsedGeo.enabled && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            geoCheck.allowed
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              Radius Geolokasi Aktif: Maks {parsedGeo.radiusMeters} m dari {parsedGeo.locationName}
            </div>
            <div className="mt-0.5">{geoCheck.message}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
          <div className="text-slate-500">Jam Datang</div>
          <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
            {rec?.jamDatang || '-'}
          </div>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
          <div className="text-slate-500">Jam Pulang</div>
          <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
            {rec?.jamPulang || '-'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={submitting || (parsedGeo.enabled && !geoCheck.allowed)}
          onClick={() => handleAbsen('datang')}
          className="py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
        >
          Absen Datang
        </button>
        <button
          type="button"
          disabled={submitting || (parsedGeo.enabled && !geoCheck.allowed)}
          onClick={() => handleAbsen('pulang')}
          className="py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
        >
          Absen Pulang
        </button>
      </div>
    </div>
  );
}
