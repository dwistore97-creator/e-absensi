import { useEffect, useState } from 'react';
import { fetchMahasiswaDashboardData } from '../lib/attendanceService';
import type { AppConfig, MahasiswaRecord, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { QrCodeBox } from './QrCodeBox';

interface KtmViewProps {
  user: UserProfile;
  config: AppConfig;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function KtmView({ user, config, onShowToast }: KtmViewProps) {
  const [mhsInfo, setMhsInfo] = useState<MahasiswaRecord | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchMahasiswaDashboardData(user)
      .then((res) => {
        if (mounted && res.mahasiswaInfo) setMhsInfo(res.mahasiswaInfo);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [user]);

  const nim = mhsInfo?.nim || user.nim || user.username;
  const qrToken = `MHS-QR:${nim}`;

  const copyQr = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(qrToken).then(() => {
        onShowToast('success', 'Kode QR disalin ke clipboard.');
      });
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex items-center justify-between no-print">
        <h2 className="text-base font-bold text-slate-900">Kartu Tanda Mahasiswa</h2>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl"
        >
          Cetak KTM
        </button>
      </div>

      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl border border-slate-700 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3">
          <div>
            <div className="text-xs font-bold tracking-wide text-indigo-300">
              {config.app_subtitle}
            </div>
            <div className="text-sm font-bold">{config.app_name}</div>
          </div>
          <div className="text-[11px] font-mono text-slate-300">KTM DIGITAL</div>
        </div>

        <div className="flex items-center gap-4">
          <Avatar
            fotoUrl={mhsInfo?.foto || user.foto}
            name={mhsInfo?.nama || user.nama}
            sizeClass="w-20 h-24"
          />
          <div className="space-y-1 text-xs">
            <div className="text-base font-bold text-white">{mhsInfo?.nama || user.nama}</div>
            <div className="font-mono text-indigo-200">NIM: {nim}</div>
            <div className="text-slate-300">
              Kelas/Angkatan: {mhsInfo?.kelasAngkatan || user.kelasAngkatan || '-'}
            </div>
            <div className="text-slate-300">
              Prodi: {mhsInfo?.prodi || user.prodi || '-'}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-700 flex flex-col items-center text-center gap-2">
          <div className="text-[11px] uppercase tracking-wide text-indigo-200 font-semibold">
            QR Code Kehadiran Mahasiswa
          </div>
          <div className="p-2.5 bg-white rounded-xl inline-block">
            <QrCodeBox value={qrToken} size={136} />
          </div>
          <div className="text-[11px] font-mono text-slate-300">{qrToken}</div>
          <button
            type="button"
            onClick={copyQr}
            className="no-print px-3 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg text-[11px] font-semibold text-white"
          >
            Salin Kode QR
          </button>
        </div>
      </div>
    </div>
  );
}
