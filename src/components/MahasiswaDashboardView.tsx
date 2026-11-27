import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  fetchJadwalList,
  fetchMahasiswaDashboardData,
  fetchPengumumanList,
} from '../lib/attendanceService';
import { supabase } from '../lib/supabase';
import type {
  ActiveView,
  JadwalRecord,
  MahasiswaCourseProgress,
  MahasiswaRecord,
  PengumumanRecord,
  UserProfile,
} from '../types';
import { Avatar } from './Avatar';
import { QrCodeBox } from './QrCodeBox';
import { PengumumanFeed } from './PengumumanFeed';
import { PengajuanIzinMahasiswaSection } from './PengajuanIzinMahasiswaSection';

interface MahasiswaDashboardViewProps {
  user: UserProfile;
  onNavigate: (view: ActiveView) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

function formatHolidayDate(ymd: string): string {
  const p = String(ymd || '').split('-');
  if (p.length !== 3) return ymd || '';
  const dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function MahasiswaDashboardView({
  user,
  onNavigate,
  onShowToast,
}: MahasiswaDashboardViewProps) {
  const [loading, setLoading] = useState(true);
  const [dashData, setDashData] = useState<{
    today: {
      record: { status: string; mataKuliah: string } | null;
      isLibur: boolean;
      keteranganLibur: string;
      upcomingHoliday: { tanggal: string; keterangan: string } | null;
    };
    overallPercent: number;
    courses: MahasiswaCourseProgress[];
    mahasiswaInfo: MahasiswaRecord | null;
  } | null>(null);
  const [jadwalList, setJadwalList] = useState<JadwalRecord[]>([]);
  const [pengumuman, setPengumuman] = useState<PengumumanRecord[]>([]);
  const [izinFormOpen, setIzinFormOpen] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [dash, jadwal, info] = await Promise.all([
        fetchMahasiswaDashboardData(user),
        fetchJadwalList(user),
        fetchPengumumanList('mahasiswa'),
      ]);
      setDashData(dash);
      setJadwalList(jadwal);
      setPengumuman(info);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user, onShowToast]);

  useEffect(() => {
    loadAll();
    if (!supabase) return;
    const studentNim = user.nim || user.username;
    const channel = supabase
      .channel(`mhs-dashboard-${studentNim}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absensi' }, (payload) => {
        const row = (payload.new || payload.old) as { nim?: string } | null;
        if (!row?.nim || row.nim === studentNim) {
          loadAll();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pengumuman' }, () => {
        loadAll();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadAll, user.nim, user.username]);

  if (loading || !dashData) {
    return <div className="p-8 text-center text-xs text-slate-500">Memuat dashboard mahasiswa...</div>;
  }

  const mInfo = dashData.mahasiswaInfo;
  const foto = mInfo?.foto || user.foto || '';
  const nim = user.nim || user.username;
  const qrToken = `MHS-QR:${nim}`;
  const today = dashData.today;
  const statusText = today.isLibur
    ? `Hari Libur: ${today.keteranganLibur}`
    : today.record
    ? `${today.record.status} (${today.record.mataKuliah})`
    : 'Belum Melakukan Presensi Hari Ini';

  const copyQr = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(qrToken).then(() => {
        onShowToast('success', 'Kode QR disalin ke clipboard.');
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Avatar fotoUrl={foto} name={mInfo?.nama || user.nama} sizeClass="w-14 h-14" />
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              {mInfo?.nama || user.nama}
            </h1>
            <p className="text-xs text-slate-500 font-mono">
              NIM: {nim} · {mInfo?.kelasAngkatan || user.kelasAngkatan || '-'} ·{' '}
              {mInfo?.prodi || user.prodi || '-'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setIzinFormOpen(true);
              document.getElementById('pengajuan-izin-section')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Ajukan Izin / Sakit
          </button>
          <button
            type="button"
            onClick={() => onNavigate('mahasiswa-scanner')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Scan QR Absensi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('kartu-mahasiswa')}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            Kartu Mahasiswa
          </button>
        </div>
      </div>

      {today.upcomingHoliday && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-xl p-4 sm:p-5 flex items-start gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-amber-800">Peringatan Jadwal Libur Besok</div>
            <div className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
              {today.upcomingHoliday.keterangan || 'Hari Libur / Cuti Bersama'}
            </div>
            <p className="text-xs sm:text-sm text-amber-900 mt-1 leading-relaxed">
              Besok, <strong>{formatHolidayDate(today.upcomingHoliday.tanggal)}</strong>, merupakan
              hari libur atau cuti bersama yang ditetapkan kampus. Kegiatan perkuliahan dan presensi
              QR ditutup sementara pada tanggal tersebut.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-semibold text-slate-500">Status Presensi Hari Ini</div>
          <div className="text-base font-bold text-slate-900 mt-1.5">{statusText}</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-semibold text-slate-500">
            Rata-rata Kehadiran Keseluruhan
          </div>
          <div className="text-2xl font-bold tabular-nums text-indigo-700 mt-1">
            {dashData.overallPercent}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3.5">
          <div className="p-1.5 bg-white border border-slate-200 rounded-xl shrink-0">
            <QrCodeBox value={qrToken} size={88} />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs font-bold text-slate-900">QR Code Akun Saya</div>
            <div className="text-[11px] font-mono text-indigo-700 truncate">{qrToken}</div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Tunjukkan ke Dosen, Tendik, atau Admin untuk dipindai.
            </p>
            <button
              type="button"
              onClick={copyQr}
              className="text-[11px] font-semibold text-indigo-700 hover:underline"
            >
              Salin Kode QR
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Persentase Kehadiran per Mata Kuliah</h3>
        {dashData.courses.length === 0 ? (
          <p className="text-xs text-slate-500">Belum ada data mata kuliah yang diikuti.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {dashData.courses.map((c) => {
              const barColor =
                c.persentaseHadir >= 75
                  ? 'bg-emerald-600'
                  : c.persentaseHadir >= 50
                  ? 'bg-amber-500'
                  : 'bg-rose-600';
              return (
                <div key={c.mataKuliah} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold text-slate-900">{c.mataKuliah}</span>
                    <span className="text-xs font-bold tabular-nums text-indigo-700">
                      {c.persentaseHadir}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-2">
                    <div className={`h-full ${barColor}`} style={{ width: `${c.persentaseHadir}%` }} />
                  </div>
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    Hadir: {c.hadir} · Sakit: {c.sakit} · Izin: {c.izin} · Alpa: {c.alpa} (Total{' '}
                    {c.totalPertemuan} sesi)
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          Jadwal Mata Kuliah Kelas {mInfo?.kelasAngkatan || user.kelasAngkatan || ''}
        </h3>
        {jadwalList.length === 0 ? (
          <p className="text-xs text-slate-500">Belum ada jadwal kuliah untuk kelas Anda.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {jadwalList.map((j) => (
              <div key={j.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-indigo-700">{j.hari}</span>
                  <span className="font-mono text-slate-600 tabular-nums">
                    {j.jamMulai}–{j.jamSelesai}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900">{j.mataKuliah}</div>
                <div className="text-[11px] text-slate-600">
                  {j.dosenNama} · {j.ruangan || '-'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PengajuanIzinMahasiswaSection
        user={user}
        courseOptions={Array.from(
          new Set([
            ...dashData.courses.map((c) => c.mataKuliah),
            ...jadwalList.map((j) => j.mataKuliah),
          ])
        ).sort()}
        formExpanded={izinFormOpen}
        onToggleForm={setIzinFormOpen}
        onShowToast={onShowToast}
      />

      <div>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Pengumuman &amp; Informasi</h3>
        <PengumumanFeed list={pengumuman} />
      </div>
    </div>
  );
}
