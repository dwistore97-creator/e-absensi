import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, Trash2, X, XCircle } from 'lucide-react';
import {
  deletePengajuanIzin,
  fetchPengajuanIzinList,
  processPengajuanIzin,
} from '../lib/attendanceService';
import { isSafeMediaUrl, supabase } from '../lib/supabase';
import type { PengajuanIzinRecord, UserProfile } from '../types';

interface PersetujuanIzinViewProps {
  user: UserProfile;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function PersetujuanIzinView({ user, onShowToast }: PersetujuanIzinViewProps) {
  const [list, setList] = useState<PengajuanIzinRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Menunggu' | 'Disetujui' | 'Ditolak'>('Semua');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<PengajuanIzinRecord | null>(null);

  const loadList = useCallback(async () => {
    try {
      const data = await fetchPengajuanIzinList();
      setList(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat pengajuan izin.');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadList();
    if (!supabase) return;
    const channel = supabase
      .channel('admin-pengajuan-izin-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pengajuan_izin' }, () => {
        loadList();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadList]);

  const handleDecision = async (
    item: PengajuanIzinRecord,
    decision: 'Disetujui' | 'Ditolak'
  ) => {
    setProcessingId(item.id);
    try {
      await processPengajuanIzin(
        item,
        decision,
        notesById[item.id] ?? item.catatanAdmin ?? '',
        user.nama || user.username
      );
      onShowToast(
        'success',
        decision === 'Disetujui'
          ? `Pengajuan ${item.jenis} ${item.nama} disetujui dan dicatat ke absensi.`
          : `Pengajuan ${item.jenis} ${item.nama} ditolak.`
      );
      await loadList();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memproses pengajuan.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePengajuanIzin(id);
      onShowToast('success', 'Data pengajuan dihapus.');
      await loadList();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menghapus data.');
    }
  };

  const countPending = list.filter((i) => i.status === 'Menunggu').length;
  const countApproved = list.filter((i) => i.status === 'Disetujui').length;
  const countRejected = list.filter((i) => i.status === 'Ditolak').length;

  const filtered =
    statusFilter === 'Semua' ? list : list.filter((item) => item.status === statusFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">
            Persetujuan Izin &amp; Sakit Mahasiswa
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Verifikasi foto surat keterangan dari mahasiswa. Pengajuan yang disetujui otomatis masuk
            ke rekap absensi sebagai Izin atau Sakit.
          </p>
        </div>

        <button
          type="button"
          onClick={loadList}
          className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-amber-700">{countPending}</div>
          <div className="text-[11px] font-semibold text-amber-800 mt-0.5">Menunggu Review</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-emerald-700">{countApproved}</div>
          <div className="text-[11px] font-semibold text-emerald-800 mt-0.5">Disetujui</div>
        </div>
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-rose-700">{countRejected}</div>
          <div className="text-[11px] font-semibold text-rose-800 mt-0.5">Ditolak</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-2xl font-bold tabular-nums text-slate-900">{list.length}</div>
          <div className="text-[11px] font-semibold text-slate-600 mt-0.5">Total Pengajuan</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['Semua', 'Menunggu', 'Disetujui', 'Ditolak'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === tab
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
          Memuat daftar pengajuan...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
          Tidak ada pengajuan izin atau sakit untuk filter "{statusFilter}".
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 text-xs"
            >
              <div className="flex items-start gap-4 min-w-0 flex-1">
                {item.buktiFotoUrl && isSafeMediaUrl(item.buktiFotoUrl) ? (
                  <button
                    type="button"
                    onClick={() => setPreviewPhoto(item)}
                    className="w-24 h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:opacity-90 cursor-pointer"
                    title="Klik untuk memperbesar surat keterangan"
                  >
                    <img
                      src={item.buktiFotoUrl}
                      alt={`Bukti ${item.jenis} ${item.nama}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-[11px] text-slate-400 shrink-0">
                    Tanpa Foto
                  </div>
                )}

                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{item.nama}</span>
                    <span className="font-mono text-slate-500">({item.nim})</span>
                    <span className="font-semibold text-indigo-700">
                      {item.kelasAngkatan} · {item.prodi || '-'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="text-slate-800">
                      {item.jenis} · Tanggal {item.tanggal}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">{item.mataKuliah}</span>
                  </div>

                  <p className="text-slate-700 leading-relaxed">{item.alasan}</p>

                  {item.status !== 'Menunggu' && (
                    <div className="text-[11px] text-slate-500">
                      Diproses oleh <strong>{item.diprosesOleh || 'Admin'}</strong>
                      {item.catatanAdmin ? ` · Catatan: ${item.catatanAdmin}` : ''}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:w-72 shrink-0 space-y-2.5">
                <div className="flex items-center justify-between">
                  {item.status === 'Disetujui' ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" /> Disetujui
                    </span>
                  ) : item.status === 'Ditolak' ? (
                    <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                      <XCircle className="w-4 h-4" /> Ditolak
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                      <Clock className="w-4 h-4" /> Menunggu Persetujuan
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>

                {item.status === 'Menunggu' && (
                  <>
                    <input
                      type="text"
                      value={notesById[item.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Catatan persetujuan / penolakan (opsional)"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item, 'Disetujui')}
                        className="py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item, 'Ditolak')}
                        className="py-2 px-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        Tolak
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-[85] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden border border-slate-200 shadow-2xl"
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between text-xs font-bold">
              <span>
                Surat {previewPhoto.jenis} — {previewPhoto.nama} ({previewPhoto.nim})
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewPhoto.buktiFotoUrl}
                alt={`Surat ${previewPhoto.jenis}`}
                className="max-w-full max-h-[68vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
