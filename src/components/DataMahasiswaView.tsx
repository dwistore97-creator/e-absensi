import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  addMahasiswa,
  deleteMahasiswa,
  fetchMahasiswaList,
  importMahasiswaBatch,
  updateMahasiswa,
} from '../lib/attendanceService';
import {
  compressImageFile,
  downloadMhsTemplate,
  exportMhsToCsv,
  exportMhsToExcel,
  parseMahasiswaExcel,
} from '../lib/excelPdfUtils';
import type { AppConfig, MahasiswaRecord } from '../types';
import { Avatar } from './Avatar';

interface DataMahasiswaViewProps {
  config: AppConfig;
  onRequestConfirm: (title: string, msg: string, onConfirm: () => void) => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
}

const EMPTY_MHS: MahasiswaRecord = {
  nama: '',
  nim: '',
  email: '',
  kelasAngkatan: '',
  prodi: '',
  jenisKelamin: 'Laki-laki',
  tanggalLahir: '',
  agama: '',
  namaAyah: '',
  namaIbu: '',
  noHp: '',
  alamat: '',
  mataKuliahDiikuti: [],
  foto: '',
};

export function DataMahasiswaView({
  config,
  onRequestConfirm,
  onShowToast,
}: DataMahasiswaViewProps) {
  const [list, setList] = useState<MahasiswaRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editOldNim, setEditOldNim] = useState<string | null>(null);
  const [form, setForm] = useState<MahasiswaRecord>(EMPTY_MHS);
  const [matkulText, setMatkulText] = useState('');
  const [saving, setSaving] = useState(false);

  // Excel Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRows, setImportRows] = useState<MahasiswaRecord[]>([]);
  const [skippedEmpty, setSkippedEmpty] = useState(0);
  const [importFileName, setImportFileName] = useState('');
  const [importMode, setImportMode] = useState<'skip' | 'update'>('skip');
  const [importing, setImporting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const data = await fetchMahasiswaList();
      setList(data);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memuat data mahasiswa.');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openModal = (m: MahasiswaRecord | null) => {
    if (m) {
      setEditOldNim(m.nim);
      setForm({ ...m });
      setMatkulText((m.mataKuliahDiikuti || []).join(', '));
    } else {
      setEditOldNim(null);
      setForm({ ...EMPTY_MHS });
      setMatkulText('');
    }
    setModalOpen(true);
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 240);
      setForm((prev) => ({ ...prev, foto: dataUrl }));
      onShowToast('success', 'Foto berhasil dimuat dan dioptimalkan.');
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal memproses foto.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload: MahasiswaRecord = {
      ...form,
      mataKuliahDiikuti: matkulText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      if (editOldNim) {
        await updateMahasiswa(editOldNim, payload);
        onShowToast('success', 'Data mahasiswa berhasil diperbarui.');
      } else {
        await addMahasiswa(payload);
        onShowToast('success', 'Data mahasiswa berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal menyimpan data.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (m: MahasiswaRecord) => {
    onRequestConfirm(
      'Hapus Mahasiswa',
      `Yakin ingin menghapus data ${m.nama} (${m.nim})?`,
      async () => {
        try {
          await deleteMahasiswa(m.nim);
          onShowToast('success', 'Data mahasiswa berhasil dihapus.');
          await loadData();
        } catch (err) {
          onShowToast('error', err instanceof Error ? err.message : 'Gagal menghapus.');
        }
      }
    );
  };

  const handleExcelFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await parseMahasiswaExcel(file);
      setImportRows(res.rows);
      setSkippedEmpty(res.skippedEmpty);
      setImportFileName(file.name);
      if (res.rows.length === 0) {
        onShowToast('error', 'Tidak ditemukan baris data valid di file tersebut.');
      }
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    }
  };

  const submitExcelImport = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    try {
      const res = await importMahasiswaBatch(importRows, importMode);
      setImportModalOpen(false);
      setImportRows([]);
      onShowToast(
        'success',
        `Import selesai: ${res.added} ditambahkan, ${res.updated} diperbarui, ${res.skipped} dilewati.`
      );
      await loadData();
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Gagal import ke Supabase.');
    } finally {
      setImporting(false);
    }
  };

  const q = search.toLowerCase();
  const filtered = list.filter(
    (m) =>
      !q ||
      m.nama.toLowerCase().includes(q) ||
      m.nim.toLowerCase().includes(q) ||
      m.kelasAngkatan.toLowerCase().includes(q)
  );

  const existingNimSet = new Set(list.map((m) => m.nim.trim()));
  let importBaru = 0;
  let importDup = 0;
  importRows.forEach((r) => {
    if (existingNimSet.has(r.nim.trim())) importDup++;
    else importBaru++;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Data Mahasiswa</h2>
          <p className="text-xs text-slate-500">
            Kelola profil, foto, kelas/angkatan, mata kuliah, atau import massal dari Excel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              downloadMhsTemplate();
              onShowToast('success', 'Template_Import_Mahasiswa.xlsx diunduh.');
            }}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl"
          >
            Format Excel
          </button>
          <button
            type="button"
            onClick={() => {
              if (filtered.length === 0) {
                onShowToast('error', 'Tidak ada data mahasiswa untuk diekspor.');
                return;
              }
              exportMhsToExcel(filtered, config, search);
              onShowToast(
                'success',
                `${filtered.length} data mahasiswa berhasil diekspor ke Excel (.xlsx).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Ekspor Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              if (filtered.length === 0) {
                onShowToast('error', 'Tidak ada data mahasiswa untuk diekspor.');
                return;
              }
              exportMhsToCsv(filtered);
              onShowToast(
                'success',
                `${filtered.length} data mahasiswa berhasil diekspor ke CSV.`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setImportRows([]);
              setImportFileName('');
              setSkippedEmpty(0);
              setImportModalOpen(true);
            }}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
          >
            Import Excel
          </button>
          <button
            type="button"
            onClick={() => openModal(null)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl"
          >
            + Tambah Mahasiswa
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, NIM, atau kelas/angkatan..."
          className="w-full sm:w-80 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs mb-4"
        />

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500">Memuat data mahasiswa...</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Belum ada data mahasiswa yang cocok.
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Mahasiswa</th>
                  <th className="px-3 py-2.5">NIM</th>
                  <th className="px-3 py-2.5">Kelas/Angkatan</th>
                  <th className="px-3 py-2.5">Prodi</th>
                  <th className="px-3 py-2.5">Mata Kuliah</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => (
                  <tr key={m.nim}>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar fotoUrl={m.foto} name={m.nama} sizeClass="w-8 h-8" />
                        <div>
                          <div className="font-semibold text-slate-900">{m.nama}</div>
                          {m.email && <div className="text-[11px] text-slate-500">{m.email}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{m.nim}</td>
                    <td className="px-3 py-2.5 font-semibold text-indigo-700">
                      {m.kelasAngkatan || '-'}
                    </td>
                    <td className="px-3 py-2.5">{m.prodi}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {(m.mataKuliahDiikuti || []).join(', ') || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openModal(m)}
                        className="text-indigo-600 hover:underline font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className="text-rose-600 hover:underline font-semibold"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Form Mahasiswa */}
      {modalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editOldNim ? 'Edit Data Mahasiswa' : 'Tambah Mahasiswa'}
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
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center gap-4">
                <Avatar fotoUrl={form.foto} name={form.nama || 'MHS'} sizeClass="w-14 h-14" />
                <div className="flex-1 min-w-[200px] space-y-2">
                  <label className="block font-semibold text-slate-700">
                    Foto Mahasiswa (URL atau Unggah File)
                  </label>
                  <input
                    type="text"
                    value={form.foto}
                    onChange={(e) => setForm({ ...form, foto: e.target.value })}
                    placeholder="https://... atau unggah file foto"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg"
                  />
                  <div className="flex items-center gap-2">
                    <label className="inline-block px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold rounded-lg cursor-pointer">
                      Unggah Foto
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, foto: '' })}
                      className="px-2.5 py-1.5 text-slate-600 hover:text-rose-600"
                    >
                      Hapus Foto
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    value={form.nama}
                    onChange={(e) => setForm({ ...form, nama: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">NIM *</label>
                  <input
                    type="text"
                    required
                    value={form.nim}
                    onChange={(e) => setForm({ ...form, nim: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email Kampus (Tautan Auth)
                  </label>
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="mahasiswa@kampus.ac.id"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kelas / Angkatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.kelasAngkatan}
                    onChange={(e) => setForm({ ...form, kelasAngkatan: e.target.value })}
                    placeholder="Contoh: TI-2024A"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Program Studi *</label>
                  <input
                    type="text"
                    required
                    value={form.prodi}
                    onChange={(e) => setForm({ ...form, prodi: e.target.value })}
                    placeholder="Contoh: Teknik Informatika"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                  <select
                    value={form.jenisKelamin}
                    onChange={(e) => setForm({ ...form, jenisKelamin: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="Laki-laki">Laki-laki</option>
                    <option value="Perempuan">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal Lahir</label>
                  <input
                    type="date"
                    value={form.tanggalLahir}
                    onChange={(e) => setForm({ ...form, tanggalLahir: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Agama</label>
                  <input
                    type="text"
                    value={form.agama}
                    onChange={(e) => setForm({ ...form, agama: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nama Ayah</label>
                  <input
                    type="text"
                    value={form.namaAyah}
                    onChange={(e) => setForm({ ...form, namaAyah: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nama Ibu</label>
                  <input
                    type="text"
                    value={form.namaIbu}
                    onChange={(e) => setForm({ ...form, namaIbu: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">No Handphone</label>
                  <input
                    type="text"
                    value={form.noHp}
                    onChange={(e) => setForm({ ...form, noHp: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Alamat</label>
                  <input
                    type="text"
                    value={form.alamat}
                    onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mata Kuliah Diikuti (pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={matkulText}
                  onChange={(e) => setMatkulText(e.target.value)}
                  placeholder="Algoritma & Pemrograman, Basis Data"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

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
                  {saving ? 'Menyimpan...' : 'Simpan Mahasiswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Import Excel */}
      {importModalOpen && (
        <div className="fixed inset-0 z-[75] bg-slate-950/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Import Data Mahasiswa dari Excel</h3>
                <p className="text-[11px] text-slate-300">
                  Unduh format Excel Mahasiswa lalu unggah untuk import massal ke Supabase.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="text-slate-300 hover:text-white text-sm px-2"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-800">1. Unduh Format Excel Resmi (.xlsx)</div>
                  <div className="text-slate-500 mt-0.5">
                    Gunakan template agar urutan kolom sesuai dengan skema database.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadMhsTemplate}
                  className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold rounded-lg"
                >
                  Unduh Format (.xlsx)
                </button>
              </div>

              <div className="space-y-2">
                <label className="block font-bold text-slate-800">
                  2. Pilih File Excel (.xlsx, .xls, atau .csv)
                </label>
                <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-xl bg-slate-50/50 cursor-pointer">
                  <span className="font-semibold text-slate-800">
                    {importFileName
                      ? `File terpilih: ${importFileName}`
                      : 'Klik untuk memilih file Excel'}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5">
                    Mendukung Microsoft Excel (.xlsx / .xls) dan CSV
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleExcelFile}
                    className="hidden"
                  />
                </label>
              </div>

              {importRows.length > 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <div className="text-[11px] text-emerald-700">Data Baru</div>
                      <div className="text-base font-bold text-emerald-900 tabular-nums">
                        {importBaru}
                      </div>
                    </div>
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg">
                      <div className="text-[11px] text-amber-700">Sudah Ada</div>
                      <div className="text-base font-bold text-amber-900 tabular-nums">
                        {importDup}
                      </div>
                    </div>
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="text-[11px] text-slate-600">Tidak Lengkap</div>
                      <div className="text-base font-bold text-slate-800 tabular-nums">
                        {skippedEmpty}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">Jika NIM sudah terdaftar:</span>
                    <div className="flex items-center gap-4">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={importMode === 'skip'}
                          onChange={() => setImportMode('skip')}
                        />
                        <span>Lewati (Pertahankan lama)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={importMode === 'update'}
                          onChange={() => setImportMode('update')}
                        />
                        <span>Timpa / Perbarui</span>
                      </label>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-100 font-semibold text-slate-700">
                      Pratinjau Data ({importRows.length} baris terbaca)
                    </div>
                    <div className="max-h-48 overflow-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2 px-3">NIM</th>
                            <th className="py-2 px-3">Nama Lengkap</th>
                            <th className="py-2 px-3">Kelas</th>
                            <th className="py-2 px-3">Prodi</th>
                            <th className="py-2 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {importRows.slice(0, 25).map((r) => {
                            const isDup = existingNimSet.has(r.nim.trim());
                            return (
                              <tr key={r.nim}>
                                <td className="py-1.5 px-3 font-mono">{r.nim}</td>
                                <td className="py-1.5 px-3 font-medium text-slate-900">{r.nama}</td>
                                <td className="py-1.5 px-3">{r.kelasAngkatan || '-'}</td>
                                <td className="py-1.5 px-3">{r.prodi || '-'}</td>
                                <td
                                  className={`py-1.5 px-3 font-semibold ${
                                    isDup ? 'text-amber-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {isDup ? 'Sudah Ada' : 'Baru'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importRows.length === 0 || importing}
                  onClick={submitExcelImport}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg"
                >
                  {importing ? 'Mengimport...' : 'Import Data ke Supabase'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
