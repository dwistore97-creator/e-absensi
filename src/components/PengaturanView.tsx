import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  MapPin,
  Navigation,
  PlugZap,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  addHariLibur,
  deleteHariLibur,
  fetchHariLibur,
  saveAppConfig,
} from '../lib/attendanceService';
import {
  getCurrentBrowserPosition,
  parseGeolocationConfig,
  validateGeolocationRadius,
} from '../lib/geolocation';
import {
  clearSupabaseOverride,
  getSupabaseConnectionInfo,
  saveSupabaseOverride,
  testSupabaseConnection,
} from '../lib/supabase';
import type { AppConfig, HariLiburRecord } from '../types';

interface PengaturanViewProps {
  config: AppConfig;
  onConfigUpdated: (cfg: AppConfig) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

interface ConnectionTestState {
  ok: boolean;
  latencyMs: number;
  configTableOk: boolean;
  schemaReady: boolean;
  message: string;
}

export function PengaturanView({
  config,
  onConfigUpdated,
  onShowToast,
}: PengaturanViewProps) {
  const [form, setForm] = useState<AppConfig>(config);
  const [liburs, setLiburs] = useState<HariLiburRecord[]>([]);
  const [liburTgl, setLiburTgl] = useState('');
  const [liburKet, setLiburKet] = useState('');
  const [saving, setSaving] = useState(false);

  // State Koneksi API Supabase (khusus Admin)
  const connInfo = getSupabaseConnectionInfo();
  const [sbUrl, setSbUrl] = useState(connInfo.url);
  const [sbKey, setSbKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [savingConn, setSavingConn] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestState | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [guideTab, setGuideTab] = useState<'api' | 'direct-db'>('api');

  // State Geolokasi Absensi (khusus Admin)
  const [savingGeo, setSavingGeo] = useState(false);
  const [detectingGeo, setDetectingGeo] = useState(false);
  const [testingGeo, setTestingGeo] = useState(false);
  const [geoTestResult, setGeoTestResult] = useState<{
    ok: boolean;
    distanceMeters: number | null;
    message: string;
  } | null>(null);

  const loadLiburs = useCallback(async () => {
    try {
      const data = await fetchHariLibur();
      setLiburs(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat hari libur.');
    }
  }, [onShowToast]);

  useEffect(() => {
    setForm(config);
    loadLiburs();
  }, [config, loadLiburs]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAppConfig(form);
      onConfigUpdated(form);
      onShowToast('success', 'Pengaturan sistem berhasil disimpan ke Supabase.');
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddLibur = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await addHariLibur(liburTgl, liburKet.trim());
      setLiburTgl('');
      setLiburKet('');
      onShowToast('success', 'Hari libur berhasil ditambahkan.');
      await loadLiburs();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menambah hari libur.');
    }
  };

  const handleToggleGeolocation = async () => {
    const nextEnabled = !form.geolokasi_aktif;
    const nextCfg: AppConfig = { ...form, geolokasi_aktif: nextEnabled };
    const parsed = parseGeolocationConfig(nextCfg);

    if (nextEnabled && !parsed.isTargetValid) {
      setForm(nextCfg);
      onShowToast(
        'error',
        'Isi Latitude & Longitude lokasi kampus (atau klik "Gunakan Lokasi GPS Saya") lalu tekan Simpan Pengaturan Geolokasi.'
      );
      return;
    }

    setSavingGeo(true);
    try {
      await saveAppConfig(nextCfg);
      setForm(nextCfg);
      onConfigUpdated(nextCfg);
      onShowToast(
        'success',
        nextEnabled
          ? `Validasi geolokasi DIAKTIFKAN (radius ${parsed.radiusMeters} m).`
          : 'Validasi geolokasi DINONAKTIFKAN.'
      );
    } catch (err) {
      onShowToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengubah status geolokasi.'
      );
    } finally {
      setSavingGeo(false);
    }
  };

  const handleDetectAdminLocation = async () => {
    setDetectingGeo(true);
    try {
      const pos = await getCurrentBrowserPosition();
      setForm((prev) => ({
        ...prev,
        geolokasi_lat: pos.lat.toFixed(6),
        geolokasi_lng: pos.lng.toFixed(6),
      }));
      setGeoTestResult(null);
      onShowToast(
        'success',
        `Koordinat GPS terdeteksi (${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}, akurasi ±${pos.accuracy} m). Klik Simpan untuk menerapkan.`
      );
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal mendeteksi GPS.');
    } finally {
      setDetectingGeo(false);
    }
  };

  const handleTestGeoDistance = async () => {
    const parsed = parseGeolocationConfig({ ...form, geolokasi_aktif: true });
    if (!parsed.isTargetValid) {
      onShowToast('error', 'Masukkan Latitude dan Longitude titik lokasi yang valid terlebih dahulu.');
      return;
    }
    setTestingGeo(true);
    try {
      const pos = await getCurrentBrowserPosition();
      const res = validateGeolocationRadius(pos.lat, pos.lng, { ...form, geolokasi_aktif: true });
      setGeoTestResult({
        ok: res.allowed,
        distanceMeters: res.distanceMeters,
        message: `${res.message} (Akurasi GPS perangkat ±${pos.accuracy} m)`,
      });
      onShowToast(res.allowed ? 'success' : 'error', res.message);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menguji jarak GPS.';
      setGeoTestResult({ ok: false, distanceMeters: null, message });
      onShowToast('error', message);
    } finally {
      setTestingGeo(false);
    }
  };

  const handleSaveGeolocation = async (e: FormEvent) => {
    e.preventDefault();
    setSavingGeo(true);
    try {
      const normalized: AppConfig = {
        ...form,
        geolokasi_radius_m:
          Number.isFinite(Number(form.geolokasi_radius_m)) &&
          Number(form.geolokasi_radius_m) >= 10
            ? Math.round(Number(form.geolokasi_radius_m))
            : 100,
        geolokasi_nama_lokasi: form.geolokasi_nama_lokasi.trim() || 'Kampus Utama',
      };
      await saveAppConfig(normalized);
      setForm(normalized);
      onConfigUpdated(normalized);
      onShowToast(
        'success',
        normalized.geolokasi_aktif
          ? `Lokasi geolokasi disimpan & AKTIF (radius ${normalized.geolokasi_radius_m} m).`
          : 'Koordinat lokasi geolokasi disimpan (status saat ini: Nonaktif).'
      );
    } catch (err) {
      onShowToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan geolokasi.'
      );
    } finally {
      setSavingGeo(false);
    }
  };

  const handleLatInputChange = (val: string) => {
    const pairMatch = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (pairMatch) {
      setForm((prev) => ({
        ...prev,
        geolokasi_lat: pairMatch[1],
        geolokasi_lng: pairMatch[2],
      }));
      return;
    }
    setForm((prev) => ({ ...prev, geolokasi_lat: val }));
  };

  const handleDeleteLibur = async (tgl: string) => {
    try {
      await deleteHariLibur(tgl);
      onShowToast('success', 'Hari libur berhasil dihapus.');
      await loadLiburs();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menghapus hari libur.');
    }
  };

  const handleCopy = (id: string, text: string) => {
    if (!navigator.clipboard) {
      onShowToast('error', 'Clipboard browser tidak tersedia.');
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      onShowToast('success', 'Berhasil disalin ke clipboard.');
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const handleTestConnection = async () => {
    const cleanUrl = sbUrl.trim().replace(/\/+$/, '');
    const cleanKey = sbKey.trim();

    if (!cleanKey && (!connInfo.isConfigured || cleanUrl !== connInfo.url)) {
      onShowToast(
        'error',
        'Masukkan Supabase Anon / Public Key untuk menguji koneksi Project URL baru.'
      );
      return;
    }

    setTestingConn(true);
    setTestResult(null);
    try {
      const res = cleanKey
        ? await testSupabaseConnection(cleanUrl, cleanKey)
        : await testSupabaseConnection();
      setTestResult(res);
      onShowToast(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menguji koneksi Supabase.';
      setTestResult({
        ok: false,
        latencyMs: 0,
        configTableOk: false,
        schemaReady: false,
        message,
      });
      onShowToast('error', message);
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveSupabaseConnection = (e: FormEvent) => {
    e.preventDefault();
    try {
      setSavingConn(true);
      saveSupabaseOverride(sbUrl, sbKey);
      onShowToast('success', 'Konfigurasi koneksi API Supabase disimpan. Memuat ulang aplikasi...');
      setTimeout(() => {
        window.location.reload();
      }, 650);
    } catch (err) {
      setSavingConn(false);
      onShowToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Supabase.'
      );
    }
  };

  const handleResetSupabaseConnection = () => {
    clearSupabaseOverride();
    onShowToast(
      'success',
      'Override browser dihapus. Kembali ke konfigurasi default (.env). Memuat ulang...'
    );
    setTimeout(() => {
      window.location.reload();
    }, 650);
  };

  const derivedProjectRef = (() => {
    try {
      const target = sbUrl.trim();
      if (target) return new URL(target).hostname.split('.')[0] || 'kode-proyek-anda';
    } catch {
      // ignore invalid URL
    }
    return connInfo.projectRef || 'kode-proyek-anda';
  })();

  const envSnippet = `VITE_SUPABASE_URL=${sbUrl.trim() || 'https://kode-proyek-anda.supabase.co'}
VITE_SUPABASE_ANON_KEY=${sbKey.trim() || '<salin-anon-public-key-dari-supabase>'}`;

  const poolerUriTemplate = `postgresql://postgres.${derivedProjectRef}:[PASSWORD_DATABASE]@aws-0-[REGION].pooler.supabase.com:5432/postgres`;
  const directUriTemplate = `postgresql://postgres:[PASSWORD_DATABASE]@db.${derivedProjectRef}.supabase.co:5432/postgres`;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-base font-bold text-slate-900 mb-4">
            Pengaturan Aplikasi &amp; Jam Presensi
          </h2>
          <form onSubmit={handleSaveConfig} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Aplikasi</label>
                <input
                  type="text"
                  value={form.app_name}
                  onChange={(e) => setForm({ ...form, app_name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sub-judul Kampus</label>
                <input
                  type="text"
                  value={form.app_subtitle}
                  onChange={(e) => setForm({ ...form, app_subtitle: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">URL Logo Kampus</label>
                <input
                  type="text"
                  value={form.app_logo}
                  onChange={(e) => setForm({ ...form, app_logo: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  URL Background Login
                </label>
                <input
                  type="text"
                  value={form.app_bg}
                  onChange={(e) => setForm({ ...form, app_bg: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jam Masuk Mulai</label>
                <input
                  type="time"
                  value={form.jam_masuk_mulai}
                  onChange={(e) => setForm({ ...form, jam_masuk_mulai: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Batas Terlambat</label>
                <input
                  type="time"
                  value={form.jam_masuk_akhir}
                  onChange={(e) => setForm({ ...form, jam_masuk_akhir: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jam Pulang Mulai</label>
                <input
                  type="time"
                  value={form.jam_pulang_mulai}
                  onChange={(e) => setForm({ ...form, jam_pulang_mulai: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Batas Akhir Pulang</label>
                <input
                  type="time"
                  value={form.jam_pulang_akhir}
                  onChange={(e) => setForm({ ...form, jam_pulang_akhir: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl whitespace-nowrap"
              >
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Hari Libur Kampus</h2>
          <form onSubmit={handleAddLibur} className="space-y-2.5 text-xs">
            <input
              type="date"
              required
              value={liburTgl}
              onChange={(e) => setLiburTgl(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              required
              value={liburKet}
              onChange={(e) => setLiburKet(e.target.value)}
              placeholder="Keterangan libur"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
            <button
              type="submit"
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl whitespace-nowrap"
            >
              Tambah Hari Libur
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs">
            {liburs.length === 0 ? (
              <p className="text-slate-500 py-2">Belum ada hari libur terdaftar.</p>
            ) : (
              liburs.map((l) => (
                <div key={l.tanggal} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold">{l.tanggal}</div>
                    <div className="text-slate-500">{l.keterangan}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLibur(l.tanggal)}
                    className="text-rose-600 font-semibold hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pengaturan Lokasi Absensi Geolokasi (Khusus Admin) */}
      {(() => {
        const parsedGeo = parseGeolocationConfig(form);
        const mapsUrl =
          parsedGeo.isTargetValid && parsedGeo.targetLat !== null && parsedGeo.targetLng !== null
            ? `https://www.google.com/maps?q=${parsedGeo.targetLat},${parsedGeo.targetLng}`
            : '';

        return (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Lokasi Absensi Geolokasi (Radius {parsedGeo.radiusMeters} Meter)
                    </h2>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                        form.geolokasi_aktif
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {form.geolokasi_aktif ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Batasi presensi Mahasiswa (Scan QR) dan Dosen/Tendik (Absensi GPS) agar hanya valid dalam jarak tertentu (default 100 meter) dari titik koordinat kampus.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
                <div className="text-xs">
                  <div className="font-semibold text-slate-800">Status Fitur Geolokasi</div>
                  <div className="text-[11px] text-slate-500">
                    {form.geolokasi_aktif ? 'Validasi radius sedang aktif' : 'Bebas lokasi (Nonaktif)'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.geolokasi_aktif}
                  disabled={savingGeo}
                  onClick={handleToggleGeolocation}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-60 ${
                    form.geolokasi_aktif ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                  title={
                    form.geolokasi_aktif
                      ? 'Klik untuk menonaktifkan validasi geolokasi'
                      : 'Klik untuk mengaktifkan validasi geolokasi'
                  }
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
                      form.geolokasi_aktif ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveGeolocation} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                <div className="md:col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Titik Lokasi
                  </label>
                  <input
                    type="text"
                    value={form.geolokasi_nama_lokasi}
                    onChange={(e) =>
                      setForm({ ...form, geolokasi_nama_lokasi: e.target.value })
                    }
                    placeholder="Kampus Utama"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="md:col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Latitude Titik Pusat
                  </label>
                  <input
                    type="text"
                    value={form.geolokasi_lat}
                    onChange={(e) => handleLatInputChange(e.target.value)}
                    placeholder="-6.200000"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div className="md:col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Longitude Titik Pusat
                  </label>
                  <input
                    type="text"
                    value={form.geolokasi_lng}
                    onChange={(e) => setForm({ ...form, geolokasi_lng: e.target.value })}
                    placeholder="106.816666"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div className="md:col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Radius Maksimal (Meter)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    value={form.geolokasi_radius_m}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        geolokasi_radius_m: Number(e.target.value) || 100,
                      })
                    }
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  Tip: Anda dapat langsung menempel pasangan koordinat dari Google Maps (contoh:{' '}
                  <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">
                    -6.200000, 106.816666
                  </code>
                  ) ke kolom Latitude untuk mengisi otomatis Latitude &amp; Longitude.
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>Preset radius:</span>
                  {[50, 100, 150, 250, 500].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setForm({ ...form, geolokasi_radius_m: r })}
                      className={`px-2 py-0.5 rounded-md border font-mono tabular-nums transition-colors ${
                        Number(form.geolokasi_radius_m) === r
                          ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r} m
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleDetectAdminLocation}
                  disabled={detectingGeo}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {detectingGeo ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="w-3.5 h-3.5" />
                  )}
                  {detectingGeo ? 'Mendeteksi GPS...' : 'Gunakan Lokasi GPS Saya Sekarang'}
                </button>

                <button
                  type="button"
                  onClick={handleTestGeoDistance}
                  disabled={testingGeo}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {testingGeo ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Navigation className="w-3.5 h-3.5" />
                  )}
                  {testingGeo ? 'Menghitung Jarak...' : 'Uji Jarak Posisi Saya'}
                </button>

                <button
                  type="submit"
                  disabled={savingGeo}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl whitespace-nowrap"
                >
                  {savingGeo ? 'Menyimpan...' : 'Simpan Pengaturan Geolokasi'}
                </button>

                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Lihat Titik di Google Maps
                  </a>
                )}
              </div>
            </form>

            {geoTestResult && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  geoTestResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                <div className="font-medium">{geoTestResult.message}</div>
                {geoTestResult.distanceMeters !== null && (
                  <span className="font-mono font-bold tabular-nums px-2.5 py-0.5 rounded bg-white/80 border border-current/20">
                    Jarak: {geoTestResult.distanceMeters} m / {parsedGeo.radiusMeters} m
                  </span>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Setting Koneksi API Supabase (Khusus Admin) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Setting Koneksi API Supabase
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  Khusus Admin
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur Project URL dan Anon/Public Key untuk menghubungkan aplikasi ke proyek Supabase Anda, uji koneksi API secara langsung, dan ikuti panduan koneksi ke database PostgreSQL.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                connInfo.isConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {connInfo.isConfigured ? 'Terhubung' : 'Belum Terkonfigurasi'}
            </span>
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-50 text-slate-600 border border-slate-200">
              Sumber: {connInfo.isCustomOverride ? 'Override Browser Admin' : 'Environment (.env)'}
            </span>
          </div>
        </div>

        {/* Ringkasan Kredensial Aktif */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-slate-500 font-medium">Project Reference</div>
            <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">
              {connInfo.projectRef || '-'}
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-slate-500 font-medium">Project URL Aktif</div>
            <div className="font-mono text-slate-800 mt-0.5 truncate">
              {connInfo.url || 'Belum diisi'}
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-slate-500 font-medium">Anon / Public Key Aktif</div>
            <div className="font-mono text-slate-800 mt-0.5 truncate">
              {connInfo.anonKeyMasked || 'Belum diisi'}
            </div>
          </div>
        </div>

        {/* Form Pengaturan Koneksi */}
        <form onSubmit={handleSaveSupabaseConnection} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Supabase Project URL
              </label>
              <input
                type="url"
                required
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="https://kodeproyekanda.supabase.co"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Diambil dari <strong>Project Settings → API → Project URL</strong>.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Supabase Anon / Public Key
              </label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  required
                  value={sbKey}
                  onChange={(e) => setSbKey(e.target.value)}
                  placeholder={
                    connInfo.isConfigured
                      ? 'Tempel anon public key baru jika ingin mengganti'
                      : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
                  }
                  className="w-full pl-3 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
                  title={showKey ? 'Sembunyikan key' : 'Tampilkan key'}
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Hanya gunakan <strong>anon public</strong> / <strong>publishable key</strong>.{' '}
                <span className="text-rose-600 font-semibold">
                  Jangan masukkan service_role key!
                </span>
              </p>
            </div>
          </div>

          <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl flex items-start gap-2.5 text-[11px] text-indigo-950">
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong>Info Penyimpanan &amp; Keamanan:</strong> Menyimpan dari form ini akan menerapkan koneksi pada browser Admin secara instan (disimpan di <code className="font-mono">localStorage</code>) untuk uji integrasi cepat. Untuk konfigurasi permanen bagi semua mahasiswa &amp; dosen di production, salin format <code className="font-mono">.env</code> di bawah ke <strong>Vercel → Environment Variables</strong>.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testingConn}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {testingConn ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlugZap className="w-3.5 h-3.5" />
              )}
              {testingConn ? 'Menguji Koneksi...' : 'Uji Koneksi API'}
            </button>

            <button
              type="submit"
              disabled={savingConn}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {savingConn ? 'Menerapkan...' : 'Simpan & Terapkan Koneksi'}
            </button>

            {connInfo.isCustomOverride && (
              <button
                type="button"
                onClick={handleResetSupabaseConnection}
                className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset ke Default .env
              </button>
            )}

            <button
              type="button"
              onClick={() => handleCopy('env-snippet', envSnippet)}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedId === 'env-snippet' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Salin Format .env
            </button>
          </div>
        </form>

        {/* Hasil Uji Diagnostik */}
        {testResult && (
          <div
            className={`p-4 rounded-xl border text-xs space-y-2 ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold">
                {testResult.ok ? 'Diagnostik API Supabase: Terhubung' : 'Diagnostik API Supabase: Gagal'}
              </div>
              {testResult.latencyMs > 0 && (
                <span className="font-mono font-semibold tabular-nums px-2 py-0.5 rounded bg-white/80 border border-current/20">
                  Latensi: {testResult.latencyMs} ms
                </span>
              )}
            </div>
            <p>{testResult.message}</p>
            <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
              <span>
                Tabel <code className="font-mono">app_config</code>:{' '}
                <strong>{testResult.configTableOk ? 'Tersedia' : 'Belum tersedia'}</strong>
              </span>
              <span>
                Skema &amp; RPC SQL:{' '}
                <strong>{testResult.schemaReady ? 'Siap' : 'Perlu jalankan supabase/schema.sql'}</strong>
              </span>
            </div>
          </div>
        )}

        {/* Petunjuk Konfigurasi & Koneksi Langsung Database */}
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Petunjuk Konfigurasi &amp; Koneksi Langsung ke Database Supabase
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Panduan langkah demi langkah integrasi API aplikasi dan koneksi langsung ke PostgreSQL Supabase.
              </p>
            </div>

            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setGuideTab('api')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                  guideTab === 'api'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1. Konfigurasi API &amp; Skema
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('direct-db')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                  guideTab === 'direct-db'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2. Koneksi Langsung PostgreSQL
              </button>
            </div>
          </div>

          {guideTab === 'api' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>Langkah Konfigurasi Proyek Supabase</span>
                  <a
                    href="https://supabase.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-700 hover:underline inline-flex items-center gap-1 font-semibold"
                  >
                    Buka Supabase <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <ol className="list-decimal pl-4 space-y-2 text-slate-700 leading-relaxed">
                  <li>
                    Buat proyek baru di <strong>Supabase Dashboard → New Project</strong> dan catat password database Anda.
                  </li>
                  <li>
                    Buka menu <strong>SQL Editor → New Query</strong>, salin seluruh isi file{' '}
                    <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">
                      supabase/schema.sql
                    </code>
                    , lalu klik <strong>Run</strong> untuk membuat tabel, kebijakan RLS, hak akses <code className="font-mono">GRANT</code>, RPC, dan akun Admin bawaan (<code className="font-mono">admin</code> / <code className="font-mono">admin@kampus.ac.id</code>).
                  </li>
                  <li>
                    Buka <strong>Project Settings → API</strong> (atau <strong>Data API</strong>), lalu salin <strong>Project URL</strong> dan <strong>anon public key</strong> ke form di atas.
                  </li>
                  <li>
                    Klik <strong>Uji Koneksi API</strong> untuk memastikan tabel <code className="font-mono">app_config</code> dan fungsi RPC aktif, lalu klik <strong>Simpan &amp; Terapkan Koneksi</strong>.
                  </li>
                </ol>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
                  <span>Template Variabel Lingkungan (.env / Vercel)</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('guide-env', envSnippet)}
                    className="text-indigo-700 hover:underline inline-flex items-center gap-1 font-semibold"
                  >
                    {copiedId === 'guide-env' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Salin .env
                  </button>
                </div>
                <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto leading-relaxed">
                  {envSnippet}
                </pre>
                <ul className="list-disc pl-4 space-y-1 text-slate-600 leading-relaxed">
                  <li>
                    <strong>Pengembangan Lokal:</strong> Simpan pada file <code className="font-mono">.env</code> di root proyek lalu jalankan ulang dev server.
                  </li>
                  <li>
                    <strong>Deploy Vercel:</strong> Tambahkan kedua variabel pada <strong>Settings → Environment Variables</strong> lalu lakukan <strong>Redeploy</strong> agar semua perangkat terhubung ke database yang sama.
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-indigo-600" />
                  <span>Cara Mendapatkan Connection String PostgreSQL</span>
                </div>
                <ol className="list-decimal pl-4 space-y-2 text-slate-700 leading-relaxed">
                  <li>
                    Buka <strong>Supabase Dashboard</strong> proyek Anda, lalu klik tombol <strong>Connect</strong> di bagian atas halaman (atau buka <strong>Project Settings → Database → Connection string</strong>).
                  </li>
                  <li>
                    Pilih mode koneksi sesuai kebutuhan Anda:
                    <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-600">
                      <li>
                        <strong>Session Pooler (Port 5432 — Direkomendasikan):</strong> Mendukung jaringan IPv4 secara penuh. Cocok untuk aplikasi SQL desktop seperti <strong>DBeaver, pgAdmin, TablePlus, DataGrip, atau psql</strong>.
                      </li>
                      <li>
                        <strong>Transaction Pooler (Port 6543):</strong> Cocok untuk koneksi backend serverless jangka pendek.
                      </li>
                      <li>
                        <strong>Direct Connection (Port 5432):</strong> Terhubung langsung ke host <code className="font-mono">db.&lt;ref&gt;.supabase.co</code> (memerlukan koneksi IPv6 kecuali add-on IPv4 diaktifkan).
                      </li>
                    </ul>
                  </li>
                  <li>
                    Aktifkan <strong>SSL Mode: require</strong> pada klien SQL Anda dan masukkan password database yang dibuat saat membuat proyek Supabase (bisa direset di <strong>Project Settings → Database → Database password</strong>).
                  </li>
                </ol>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div>
                  <div className="font-bold text-slate-900 flex items-center justify-between gap-2 mb-1.5">
                    <span>Session Pooler URI (IPv4 — DBeaver / pgAdmin / psql)</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('pooler-uri', poolerUriTemplate)}
                      className="text-indigo-700 hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      {copiedId === 'pooler-uri' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Salin URI
                    </button>
                  </div>
                  <pre className="p-2.5 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto">
                    {poolerUriTemplate}
                  </pre>
                </div>

                <div>
                  <div className="font-bold text-slate-900 flex items-center justify-between gap-2 mb-1.5">
                    <span>Direct Connection URI (IPv6 / Host DB Langsung)</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('direct-uri', directUriTemplate)}
                      className="text-indigo-700 hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      {copiedId === 'direct-uri' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Salin URI
                    </button>
                  </div>
                  <pre className="p-2.5 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto">
                    {directUriTemplate}
                  </pre>
                </div>

                <p className="text-[11px] text-slate-600 leading-relaxed">
                  <strong>Catatan:</strong> Ganti <code className="font-mono">[PASSWORD_DATABASE]</code> dengan password database PostgreSQL Anda dan sesuaikan <code className="font-mono">[REGION]</code> (misal: <code className="font-mono">ap-southeast-1</code> untuk Singapore) sesuai yang tertera pada menu <strong>Connect</strong> di dashboard Supabase.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
