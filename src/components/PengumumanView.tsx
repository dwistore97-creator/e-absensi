import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  addPengumuman,
  deletePengumuman,
  fetchPengumumanList,
  updatePengumuman,
} from '../lib/attendanceService';
import { compressImageFile } from '../lib/excelPdfUtils';
import { supabase } from '../lib/supabase';
import type { PengumumanRecord, UserProfile } from '../types';
import { PengumumanMedia } from './PengumumanFeed';

interface PengumumanViewProps {
  user: UserProfile;
  onRequestConfirm: (title: string, msg: string, onConfirm: () => void) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

export function PengumumanView({
  user,
  onRequestConfirm,
  onShowToast,
}: PengumumanViewProps) {
  const [list, setList] = useState<PengumumanRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [judul, setJudul] = useState('');
  const [isi, setIsi] = useState('');
  const [tipeMedia, setTipeMedia] = useState<'teks' | 'gambar' | 'video'>('teks');
  const [targetRole, setTargetRole] = useState<'semua' | 'mahasiswa' | 'dosen'>('semua');
  const [prioritas, setPrioritas] = useState<'normal' | 'mendesak'>('normal');
  const [mediaUrl, setMediaUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const data = await fetchPengumumanList('');
      setList(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat pengumuman.');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadList();
    if (!supabase) return;
    const channel = supabase
      .channel('pengumuman-manage-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pengumuman' }, () => {
        loadList();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadList]);

  const openModal = (item: PengumumanRecord | null) => {
    if (item) {
      setEditId(item.id);
      setJudul(item.judul);
      setIsi(item.isi);
      setTipeMedia(item.tipeMedia);
      setTargetRole(item.targetRole);
      setPrioritas(item.prioritas || 'normal');
      setMediaUrl(item.mediaUrl || '');
    } else {
      setEditId(null);
      setJudul('');
      setIsi('');
      setTipeMedia('teks');
      setTargetRole('semua');
      setPrioritas('normal');
      setMediaUrl('');
    }
    setModalOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 720);
      setMediaUrl(dataUrl);
      onShowToast('success', 'Gambar berhasil dimuat dan dioptimalkan.');
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat gambar.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      judul: judul.trim(),
      isi: isi.trim(),
      tipeMedia,
      targetRole,
      prioritas,
      mediaUrl: mediaUrl.trim(),
      penulis: `${user.nama || user.username} (${user.role.toUpperCase()})`,
    };
    try {
      if (editId) {
        await updatePengumuman(editId, payload);
        onShowToast('success', 'Pengumuman berhasil diperbarui.');
      } else {
        await addPengumuman(payload);
        onShowToast('success', 'Pengumuman berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadList();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (item: PengumumanRecord) => {
    onRequestConfirm(
      'Hapus Pengumuman',
      `Yakin ingin menghapus pengumuman "${item.judul}"?`,
      async () => {
        try {
          await deletePengumuman(item.id);
          onShowToast('success', 'Pengumuman berhasil dihapus.');
          await loadList();
        } catch (err) {
          onShowToast('error', err instanceof Error ? err.message : 'Gagal menghapus.');
        }
      }
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Pengumuman &amp; Informasi</h2>
          <p className="text-xs text-slate-500">
            Tambah, ubah, atau hapus pengumuman teks, gambar, maupun video.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal(null)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl"
        >
          + Buat Pengumuman
        </button>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-xs text-slate-500">
            Memuat pengumuman...
          </div>
        ) : list.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-xs text-slate-500">
            Belum ada pengumuman.
          </div>
        ) : (
          list.map((item) => (
            <div
              key={item.id}
              className={`bg-white rounded-2xl p-4 sm:p-5 border ${
                item.prioritas === 'mendesak' ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="text-[11px] text-slate-500 font-semibold uppercase flex flex-wrap items-center gap-1.5">
                  {item.prioritas === 'mendesak' && (
                    <span className="text-rose-700 font-bold">Mendesak ·</span>
                  )}
                  <span>
                    {item.tipeMedia} · Target: {item.targetRole} · {item.tanggal}
                  </span>
                </div>
                <div className="space-x-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => openModal(item)}
                    className="text-indigo-600 hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="text-rose-600 hover:underline cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              </div>
              <h4 className="text-sm font-bold text-slate-900">{item.judul}</h4>
              <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{item.isi}</p>
              <PengumumanMedia item={item} />
            </div>
          ))
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editId ? 'Edit Pengumuman' : 'Tambah Pengumuman / Informasi'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-300 hover:text-white text-sm px-2"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Judul Pengumuman *
                </label>
                <input
                  type="text"
                  required
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Isi Pengumuman *</label>
                <textarea
                  rows={3}
                  required
                  value={isi}
                  onChange={(e) => setIsi(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Format Media</label>
                  <select
                    value={tipeMedia}
                    onChange={(e) =>
                      setTipeMedia(e.target.value as 'teks' | 'gambar' | 'video')
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="teks">Teks Saja</option>
                    <option value="gambar">Gambar</option>
                    <option value="video">Video (YouTube / Google Drive / MP4)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Penerima</label>
                  <select
                    value={targetRole}
                    onChange={(e) =>
                      setTargetRole(e.target.value as 'semua' | 'mahasiswa' | 'dosen')
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="semua">Semua (Mahasiswa, Dosen &amp; Tendik)</option>
                    <option value="mahasiswa">Khusus Mahasiswa</option>
                    <option value="dosen">Khusus Dosen &amp; Tendik</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tingkat Prioritas &amp; Notifikasi In-App
                </label>
                <select
                  value={prioritas}
                  onChange={(e) => setPrioritas(e.target.value as 'normal' | 'mendesak')}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                >
                  <option value="normal">Normal (Ditampilkan di feed pengumuman)</option>
                  <option value="mendesak">
                    Mendesak (Kirim notifikasi &amp; banner peringatan real-time ke pengguna)
                  </option>
                </select>
              </div>

              {tipeMedia !== 'teks' && (
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700">
                    URL Media (Gambar / Video)
                  </label>
                  <input
                    type="text"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  {tipeMedia === 'gambar' && (
                    <label className="inline-block px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold rounded-lg cursor-pointer">
                      Atau Unggah Gambar
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              )}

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
                  {saving ? 'Menyimpan...' : 'Simpan Pengumuman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
