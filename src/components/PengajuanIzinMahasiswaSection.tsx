import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, CheckCircle2, Clock, FileCheck2, ImagePlus, Trash2, X, XCircle } from 'lucide-react';
import {
  deletePengajuanIzin,
  fetchPengajuanIzinList,
  getJakartaTodayYmd,
  submitPengajuanIzin,
} from '../lib/attendanceService';
import { compressImageFile } from '../lib/excelPdfUtils';
import { isSafeMediaUrl, supabase } from '../lib/supabase';
import type { PengajuanIzinRecord, UserProfile } from '../types';

interface PengajuanIzinMahasiswaSectionProps {
  user: UserProfile;
  courseOptions: string[];
  formExpanded: boolean;
  onToggleForm: (open: boolean) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function PengajuanIzinMahasiswaSection({
  user,
  courseOptions,
  formExpanded,
  onToggleForm,
  onShowToast,
}: PengajuanIzinMahasiswaSectionProps) {
  const [list, setList] = useState<PengajuanIzinRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [jenis, setJenis] = useState<'Izin' | 'Sakit'>('Sakit');
  const [tanggal, setTanggal] = useState(() => getJakartaTodayYmd());
  const [mataKuliah, setMataKuliah] = useState('Semua Perkuliahan');
  const [alasan, setAlasan] = useState('');
  const [buktiFotoUrl, setBuktiFotoUrl] = useState('');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const nim = user.nim || user.username;

  const loadList = useCallback(async () => {
    try {
      const data = await fetchPengajuanIzinList({ nim });
      setList(data);
    } catch {
      // Keep quiet on initial missing table if SQL hasn't been re-run yet
    } finally {
      setLoading(false);
    }
  }, [nim]);

  useEffect(() => {
    loadList();
    if (!supabase) return;
    const channel = supabase
      .channel(`mhs-pengajuan-izin-${nim}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pengajuan_izin' }, (payload) => {
        const row = (payload.new || payload.old) as { nim?: string } | null;
        if (!row?.nim || row.nim === nim) {
          loadList();
        }
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadList, nim]);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 960, 220000);
      setBuktiFotoUrl(dataUrl);
      onShowToast('success', 'Foto surat keterangan berhasil dimuat.');
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memproses foto.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!buktiFotoUrl) {
      onShowToast('error', 'Harap ambil atau unggah foto surat keterangan terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      await submitPengajuanIzin({
        user,
        tanggal,
        mataKuliah,
        jenis,
        alasan,
        buktiFotoUrl,
      });
      onShowToast(
        'success',
        `Pengajuan ${jenis} berhasil dikirim dan menunggu persetujuan Admin.`
      );
      setAlasan('');
      setBuktiFotoUrl('');
      onToggleForm(false);
      await loadList();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal mengirim pengajuan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (item: PengajuanIzinRecord) => {
    try {
      await deletePengajuanIzin(item.id);
      onShowToast('success', 'Pengajuan berhasil dibatalkan.');
      await loadList();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal membatalkan pengajuan.');
    }
  };

  const renderStatusBadge = (st: PengajuanIzinRecord['status']) => {
    if (st === 'Disetujui') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Disetujui Admin
        </span>
      );
    }
    if (st === 'Ditolak') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
          <XCircle className="w-3.5 h-3.5" />
          Ditolak
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
        <Clock className="w-3.5 h-3.5" />
        Menunggu Persetujuan
      </span>
    );
  };

  return (
    <div id="pengajuan-izin-section" className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-indigo-600" />
            Pengajuan Izin / Sakit &amp; Status Persetujuan Admin
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Unggah foto surat keterangan dokter atau surat izin langsung dari kamera perangkat Anda.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggleForm(!formExpanded)}
          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
        >
          {formExpanded ? 'Tutup Form Pengajuan' : '+ Ajukan Izin / Sakit'}
        </button>
      </div>

      {formExpanded && (
        <form
          onSubmit={handleSubmit}
          className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Jenis Pengajuan *</label>
              <select
                value={jenis}
                onChange={(e) => setJenis(e.target.value as 'Izin' | 'Sakit')}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold"
              >
                <option value="Sakit">Sakit (Surat Dokter / Klinik)</option>
                <option value="Izin">Izin (Keperluan Resmi / Keluarga)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tanggal *</label>
              <input
                type="date"
                required
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mata Kuliah</label>
              <select
                value={mataKuliah}
                onChange={(e) => setMataKuliah(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
              >
                <option value="Semua Perkuliahan">Semua Perkuliahan Hari Ini</option>
                {courseOptions.map((mk) => (
                  <option key={mk} value={mk}>
                    {mk}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Keterangan / Alasan Lengkap *
            </label>
            <textarea
              rows={2}
              required
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              placeholder="Contoh: Demam tinggi, dilampirkan surat keterangan dokter klinik..."
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
            />
          </div>

          <div className="space-y-2.5">
            <label className="block font-semibold text-slate-700">
              Foto Surat Keterangan (Wajib) *
            </label>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl cursor-pointer whitespace-nowrap">
                <Camera className="w-4 h-4" />
                <span>Ambil Foto via Kamera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold rounded-xl cursor-pointer whitespace-nowrap">
                <ImagePlus className="w-4 h-4" />
                <span>Pilih Foto dari Perangkat</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              {buktiFotoUrl && (
                <button
                  type="button"
                  onClick={() => setBuktiFotoUrl('')}
                  className="px-3 py-2 text-rose-700 hover:bg-rose-50 rounded-xl font-semibold cursor-pointer"
                >
                  Hapus Foto
                </button>
              )}
            </div>

            {buktiFotoUrl && (
              <div className="mt-2 inline-block border border-slate-200 rounded-xl overflow-hidden bg-white p-1.5">
                <img
                  src={buktiFotoUrl}
                  alt="Pratinjau surat keterangan"
                  className="max-h-48 w-auto rounded-lg object-contain"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => onToggleForm(false)}
              className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-xs text-slate-500 py-3">Memuat riwayat pengajuan izin/sakit...</div>
      ) : list.length === 0 ? (
        <div className="p-4 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-xs text-slate-500 text-center">
          Belum ada riwayat pengajuan izin atau sakit.
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((item) => (
            <div
              key={item.id}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {item.buktiFotoUrl && isSafeMediaUrl(item.buktiFotoUrl) && (
                  <button
                    type="button"
                    onClick={() => setPreviewPhotoUrl(item.buktiFotoUrl)}
                    className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0 hover:opacity-90 cursor-pointer"
                    title="Klik untuk memperbesar surat keterangan"
                  >
                    <img
                      src={item.buktiFotoUrl}
                      alt={`Surat ${item.jenis}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">
                      {item.jenis} · {item.tanggal}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-indigo-700">{item.mataKuliah}</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{item.alasan}</p>
                  {item.catatanAdmin && (
                    <div className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                      <strong>Catatan Admin:</strong> {item.catatanAdmin}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                {renderStatusBadge(item.status)}
                {item.status === 'Menunggu' && (
                  <button
                    type="button"
                    onClick={() => handleCancel(item)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Batalkan
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-[85] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full overflow-hidden border border-slate-200 shadow-2xl"
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between text-xs font-bold">
              <span>Foto Surat Keterangan</span>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewPhotoUrl}
                alt="Surat keterangan"
                className="max-w-full max-h-[68vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
