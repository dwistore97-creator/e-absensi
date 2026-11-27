import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AbsensiRecord, AppConfig, MahasiswaRecord, StaffRecord } from '../types';

export function compressImageFile(
  file: File,
  maxDim = 240,
  maxBytes = 65000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let compressed = canvas.toDataURL('image/jpeg', 0.8);
        if (compressed.length > maxBytes) {
          compressed = canvas.toDataURL('image/jpeg', 0.58);
        }
        resolve(compressed);
      };
      img.src = String(e.target?.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function normHeader(h: unknown): string {
  return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cellStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date && !isNaN(v.getTime())) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(v).replace(/^'/, '').trim();
}

function getField(obj: Record<string, unknown>, aliases: string[]): unknown {
  const keys = Object.keys(obj);
  for (const alias of aliases) {
    const target = normHeader(alias);
    for (const k of keys) {
      if (normHeader(k) === target) return obj[k];
    }
  }
  return undefined;
}

export function downloadMhsTemplate(): void {
  const headers = [
    'Nama Lengkap',
    'NIM',
    'Email',
    'Kelas / Angkatan',
    'Program Studi',
    'Jenis Kelamin',
    'Tanggal Lahir',
    'Agama',
    'Nama Ayah',
    'Nama Ibu',
    'No Handphone',
    'Alamat',
    'Mata Kuliah Diikuti',
  ];
  const samples = [
    [
      'Bima Saputra',
      '202601099',
      'bima.202601099@kampus.ac.id',
      'TI-2024A',
      'Teknik Informatika',
      'Laki-laki',
      '2005-05-14',
      'Islam',
      'Slamet',
      'Nurhayati',
      '081234560001',
      'Jl. Merdeka No. 10',
      'Algoritma & Pemrograman, Basis Data',
    ],
    [
      'Citra Ayu Lestari',
      '202602099',
      'citra.202602099@kampus.ac.id',
      'SI-2025A',
      'Sistem Informasi',
      'Perempuan',
      '2006-09-21',
      'Islam',
      'Darmawan',
      'Wulan',
      '081298760002',
      'Jl. Sudirman No. 25',
      'Analisis Sistem Informasi, Manajemen Proyek TI',
    ],
  ];
  const guide = [
    ['Kolom', 'Keterangan & Format'],
    ['Nama Lengkap', 'Wajib diisi. Nama lengkap mahasiswa.'],
    ['NIM', 'Wajib diisi & unik.'],
    ['Email', 'Opsional. Digunakan untuk tautan akun Supabase Auth saat mahasiswa mendaftar.'],
    ['Kelas / Angkatan', 'Wajib diisi. Contoh: TI-2024A.'],
    ['Program Studi', 'Wajib diisi. Contoh: Teknik Informatika.'],
    ['Mata Kuliah Diikuti', 'Pisahkan lebih dari satu mata kuliah dengan koma (,).'],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...samples]), 'Data_Mahasiswa');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guide), 'Petunjuk_Pengisian');
  XLSX.writeFile(wb, 'Template_Import_Mahasiswa.xlsx');
}

export function exportMhsToExcel(rows: MahasiswaRecord[], config: AppConfig, searchQuery = ''): void {
  const headers = [
    'No',
    'Nama Lengkap',
    'NIM',
    'Email',
    'Kelas / Angkatan',
    'Program Studi',
    'Jenis Kelamin',
    'Tanggal Lahir',
    'Agama',
    'Nama Ayah',
    'Nama Ibu',
    'No Handphone',
    'Alamat',
    'Mata Kuliah Diikuti',
  ];
  const dataRows = rows.map((m, idx) => [
    idx + 1,
    m.nama || '',
    m.nim || '',
    m.email || '',
    m.kelasAngkatan || '',
    m.prodi || '',
    m.jenisKelamin || '',
    m.tanggalLahir || '',
    m.agama || '',
    m.namaAyah || '',
    m.namaIbu || '',
    m.noHp || '',
    m.alamat || '',
    (m.mataKuliahDiikuti || []).join(', '),
  ]);
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const ymd = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const hm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const wsData = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  wsData['!cols'] = [
    { wch: 6 }, { wch: 24 }, { wch: 15 }, { wch: 26 }, { wch: 16 }, { wch: 22 },
    { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
    { wch: 16 }, { wch: 28 }, { wch: 40 },
  ];
  const wsInfo = XLSX.utils.aoa_to_sheet([
    ['Keterangan', 'Nilai'],
    ['Aplikasi', config.app_name || 'E-Absensi Kampus'],
    ['Tanggal Ekspor', `${ymd} ${hm}`],
    ['Filter Pencarian', searchQuery || '-'],
    ['Total Mahasiswa Diekspor', rows.length],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsData, 'Data_Mahasiswa');
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Info_Ekspor');
  XLSX.writeFile(wb, `Data_Mahasiswa_${ymd}.xlsx`);
}

function csvSafeCell(v: unknown): string {
  let s = String(v ?? '');
  if (s !== '-' && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportMhsToCsv(rows: MahasiswaRecord[]): void {
  const headers = [
    'No',
    'Nama Lengkap',
    'NIM',
    'Email',
    'Kelas / Angkatan',
    'Program Studi',
    'Jenis Kelamin',
    'Tanggal Lahir',
    'Agama',
    'Nama Ayah',
    'Nama Ibu',
    'No Handphone',
    'Alamat',
    'Mata Kuliah Diikuti',
  ];
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...rows.map((m, idx) =>
      [
        idx + 1,
        m.nama || '',
        m.nim || '',
        m.email || '',
        m.kelasAngkatan || '',
        m.prodi || '',
        m.jenisKelamin || '',
        m.tanggalLahir || '',
        m.agama || '',
        m.namaAyah || '',
        m.namaIbu || '',
        m.noHp || '',
        m.alamat || '',
        (m.mataKuliahDiikuti || []).join(', '),
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];
  const today = new Date().toISOString().slice(0, 10);
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Data_Mahasiswa_${today}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadStaffTemplate(): void {
  const headers = ['Username / NIDN / NIP', 'Email', 'Peran', 'Homebase Prodi', 'Nama Lengkap & Gelar', 'Mata Kuliah Diajarkan'];
  const samples = [
    ['dosen3', 'dosen3@kampus.ac.id', 'dosen', 'Teknik Informatika', 'Dr. Hendra Wijaya, M.Kom', 'Kecerdasan Buatan, Pemrograman Web'],
    ['tendik3', 'tendik3@kampus.ac.id', 'tendik', 'Umum', 'Siti Aminah, S.Kom', 'Layanan Akademik & Laboratorium'],
  ];
  const guide = [
    ['Kolom', 'Keterangan & Format'],
    ['Username / NIDN / NIP', 'Wajib diisi & unik.'],
    ['Email', 'Opsional. Digunakan untuk tautan akun Supabase Auth saat dosen/tendik mendaftar.'],
    ['Peran', 'Isi: dosen atau tendik.'],
    ['Nama Lengkap & Gelar', 'Wajib diisi.'],
    ['Mata Kuliah Diajarkan', 'Pisahkan dengan koma (,).'],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...samples]), 'Data_Dosen_Tendik');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guide), 'Petunjuk_Pengisian');
  XLSX.writeFile(wb, 'Template_Import_Dosen_Tendik.xlsx');
}

export function exportStaffToExcel(rows: StaffRecord[], searchQuery = ''): void {
  const headers = [
    'No',
    'Username / NIDN / NIP',
    'Email',
    'Peran',
    'Homebase Prodi',
    'Nama Lengkap & Gelar',
    'Mata Kuliah Diajarkan',
  ];
  const dataRows = rows.map((s, idx) => [
    idx + 1,
    s.username || '',
    s.email || '',
    s.role || '',
    s.prodi || '-',
    s.nama || '',
    (s.mataKuliah || []).join(', '),
  ]);
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const ymd = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const hm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

  const wsData = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  wsData['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 26 },
    { wch: 12 },
    { wch: 22 },
    { wch: 28 },
    { wch: 42 },
  ];
  const wsInfo = XLSX.utils.aoa_to_sheet([
    ['Keterangan', 'Nilai'],
    ['Tanggal Ekspor', `${ymd} ${hm}`],
    ['Filter Pencarian', searchQuery || '-'],
    ['Total Dosen & Tendik Diekspor', rows.length],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsData, 'Data_Dosen_Tendik');
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Info_Ekspor');
  XLSX.writeFile(wb, `Data_Dosen_Tendik_${ymd}.xlsx`);
}

export function exportStaffToCsv(rows: StaffRecord[]): void {
  const headers = [
    'No',
    'Username / NIDN / NIP',
    'Email',
    'Peran',
    'Homebase Prodi',
    'Nama Lengkap & Gelar',
    'Mata Kuliah Diajarkan',
  ];
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...rows.map((s, idx) =>
      [
        idx + 1,
        s.username || '',
        s.email || '',
        s.role || '',
        s.prodi || '-',
        s.nama || '',
        (s.mataKuliah || []).join(', '),
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];
  const today = new Date().toISOString().slice(0, 10);
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Data_Dosen_Tendik_${today}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseMahasiswaExcel(
  file: File
): Promise<{ rows: MahasiswaRecord[]; skippedEmpty: number }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const firstName = wb.SheetNames[0];
  if (!firstName) throw new Error('File Excel kosong.');
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstName], { defval: '', raw: true });
  const rows: MahasiswaRecord[] = [];
  let skippedEmpty = 0;

  for (const obj of raw) {
    const nama = cellStr(getField(obj, ['Nama Lengkap', 'Nama', 'nama_lengkap', 'nama']));
    const nim = cellStr(getField(obj, ['NIM', 'nim', 'No Induk']));
    if (!nama || !nim) {
      skippedEmpty++;
      continue;
    }
    const jkR = cellStr(getField(obj, ['Jenis Kelamin', 'JK', 'Gender'])).toLowerCase();
    const tglRaw = getField(obj, ['Tanggal Lahir', 'Tgl Lahir']);
    let tglStr = '';
    if (typeof tglRaw === 'number' && tglRaw > 20000 && tglRaw < 80000) {
      const p = XLSX.SSF.parse_date_code(tglRaw);
      tglStr = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
    } else {
      tglStr = cellStr(tglRaw);
    }

    rows.push({
      nama,
      nim,
      email: cellStr(getField(obj, ['Email', 'E-Mail', 'email'])).toLowerCase(),
      kelasAngkatan: cellStr(getField(obj, ['Kelas / Angkatan', 'Kelas/Angkatan', 'Kelas', 'Angkatan', 'kelasAngkatan'])),
      prodi: cellStr(getField(obj, ['Program Studi', 'Prodi', 'prodi'])),
      jenisKelamin: jkR.startsWith('p') || jkR.includes('wanita') ? 'Perempuan' : 'Laki-laki',
      tanggalLahir: tglStr,
      agama: cellStr(getField(obj, ['Agama'])),
      namaAyah: cellStr(getField(obj, ['Nama Ayah', 'Ayah'])),
      namaIbu: cellStr(getField(obj, ['Nama Ibu', 'Ibu'])),
      noHp: cellStr(getField(obj, ['No Handphone', 'No HP', 'HP', 'Telepon', 'WhatsApp'])),
      alamat: cellStr(getField(obj, ['Alamat'])),
      mataKuliahDiikuti: cellStr(getField(obj, ['Mata Kuliah Diikuti', 'Mata Kuliah', 'Matkul']))
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      foto: cellStr(getField(obj, ['Foto', 'Foto URL', 'Foto_URL'])),
    });
  }
  return { rows, skippedEmpty };
}

export async function parseStaffExcel(
  file: File
): Promise<{ rows: StaffRecord[]; skippedEmpty: number }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const firstName = wb.SheetNames[0];
  if (!firstName) throw new Error('File Excel kosong.');
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstName], { defval: '', raw: true });
  const rows: StaffRecord[] = [];
  let skippedEmpty = 0;

  for (const obj of raw) {
    const username = cellStr(getField(obj, ['Username / NIDN / NIP', 'Username', 'NIDN', 'NIP', 'NIDN/NIP']));
    const nama = cellStr(getField(obj, ['Nama Lengkap & Gelar', 'Nama Lengkap', 'Nama', 'nama']));
    if (!username || !nama) {
      skippedEmpty++;
      continue;
    }
    const roleR = cellStr(getField(obj, ['Peran', 'Role', 'Jabatan'])).toLowerCase();
    rows.push({
      username,
      email: cellStr(getField(obj, ['Email', 'E-Mail', 'email'])).toLowerCase(),
      role: roleR === 'tendik' ? 'tendik' : 'dosen',
      prodi: cellStr(getField(obj, ['Homebase Prodi', 'Program Studi', 'Prodi', 'Unit'])),
      nama,
      mataKuliah: cellStr(getField(obj, ['Mata Kuliah Diajarkan', 'Mata Kuliah Diampu', 'Mata Kuliah', 'Matkul']))
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      foto: cellStr(getField(obj, ['Foto', 'Foto URL', 'Foto_URL'])),
    });
  }
  return { rows, skippedEmpty };
}

export function exportLaporanCsv(rows: AbsensiRecord[]): void {
  const headers = [
    'Tanggal',
    'NIM',
    'Nama',
    'Prodi',
    'Kelas/Angkatan',
    'Mata Kuliah',
    'Jam Datang',
    'Jam Pulang',
    'Keterangan',
    'Status',
  ];
  const csvEsc = (v: unknown) => {
    let s = String(v ?? '');
    if (s !== '-' && /^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    headers.map(csvEsc).join(','),
    ...rows.map((r) =>
      [
        r.tanggal,
        r.nim,
        r.nama,
        r.prodi,
        r.kelasAngkatan,
        r.mataKuliah,
        r.jamDatang,
        r.jamPulang,
        r.keterangan,
        r.status,
      ]
        .map(csvEsc)
        .join(',')
    ),
  ];
  const today = new Date().toISOString().slice(0, 10);
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Laporan_Absensi_Kampus_${today}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportLaporanExcel(rows: AbsensiRecord[], config: AppConfig): void {
  const headers = [
    'No',
    'Tanggal',
    'NIM',
    'Nama',
    'Program Studi',
    'Kelas / Angkatan',
    'Mata Kuliah',
    'Jam Datang',
    'Jam Pulang',
    'Keterangan',
    'Status',
  ];
  const body = rows.map((r, idx) => [
    idx + 1,
    r.tanggal,
    r.nim,
    r.nama,
    r.prodi || '-',
    r.kelasAngkatan || '-',
    r.mataKuliah || '-',
    r.jamDatang || '-',
    r.jamPulang || '-',
    r.keterangan || '-',
    r.status,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 13 },
    { wch: 15 },
    { wch: 24 },
    { wch: 20 },
    { wch: 16 },
    { wch: 24 },
    { wch: 12 },
    { wch: 12 },
    { wch: 22 },
    { wch: 12 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan_Kehadiran');
  const today = new Date().toISOString().slice(0, 10);
  const safeName = (config.app_name || 'Laporan_Absensi').replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `${safeName}_Kehadiran_${today}.xlsx`);
}

export interface LaporanPdfOptions {
  orientation?: 'landscape' | 'portrait';
  tanggalMulai?: string;
  tanggalAkhir?: string;
  prodi?: string;
  kelasAngkatan?: string;
  mataKuliah?: string;
  includeSignature?: boolean;
  signerTitle?: string;
  signerName?: string;
}

export function exportLaporanPdf(
  rows: AbsensiRecord[],
  config: AppConfig,
  printedBy: string,
  options: LaporanPdfOptions = {}
): void {
  const orientation = options.orientation === 'portrait' ? 'portrait' : 'landscape';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  const now = new Date();
  const todayYmd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
  const printedDateLong = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const printedTime = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  // Kop Surat Resmi
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text((config.app_name || 'E-ABSENSI KAMPUS').toUpperCase(), pageWidth / 2, 13, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    (config.app_subtitle || 'PORTAL PRESENSI AKADEMIK KAMPUS').toUpperCase(),
    pageWidth / 2,
    18.5,
    { align: 'center' }
  );

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(marginX, 22, pageWidth - marginX, 22);
  doc.setLineWidth(0.2);
  doc.line(marginX, 23.2, pageWidth - marginX, 23.2);

  // Judul Dokumen
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('LAPORAN RESMI REKAPITULASI PRESENSI MAHASISWA', pageWidth / 2, 30, {
    align: 'center',
  });

  // Metadata Filter
  const periodeLabel =
    options.tanggalMulai && options.tanggalAkhir
      ? `${options.tanggalMulai} s/d ${options.tanggalAkhir}`
      : options.tanggalMulai
      ? `Mulai ${options.tanggalMulai}`
      : options.tanggalAkhir
      ? `Sampai ${options.tanggalAkhir}`
      : 'Semua Tanggal';

  const rightColX = pageWidth / 2 + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);

  doc.text(`Periode Tanggal  : ${periodeLabel}`, marginX, 37);
  doc.text(`Program Studi    : ${options.prodi || 'Semua Prodi'}`, marginX, 41.5);
  doc.text(`Kelas / Angkatan : ${options.kelasAngkatan || 'Semua Kelas'}`, marginX, 46);

  doc.text(`Mata Kuliah      : ${options.mataKuliah || 'Semua Mata Kuliah'}`, rightColX, 37);
  doc.text(`Dicetak Oleh     : ${printedBy || 'Administrator'}`, rightColX, 41.5);
  doc.text(`Waktu Cetak      : ${printedDateLong}, ${printedTime} WIB`, rightColX, 46);

  // Ringkasan Rekapitulasi
  let hadir = 0;
  let sakit = 0;
  let izin = 0;
  let alpa = 0;
  for (const r of rows) {
    if (r.status === 'Hadir') hadir++;
    else if (r.status === 'Sakit') sakit++;
    else if (r.status === 'Izin') izin++;
    else if (r.status === 'Alpa') alpa++;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, 49.5, pageWidth - marginX * 2, 7.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Ringkasan: Total ${rows.length} Data   |   Hadir: ${hadir}   |   Sakit: ${sakit}   |   Izin: ${izin}   |   Alpa: ${alpa}`,
    marginX + 3,
    54.4
  );

  autoTable(doc, {
    startY: 60,
    margin: { left: marginX, right: marginX, bottom: 20 },
    head: [
      [
        'No',
        'Tanggal',
        'NIM',
        'Nama Mahasiswa',
        'Prodi',
        'Kelas',
        'Mata Kuliah',
        'Datang',
        'Pulang',
        'Keterangan',
        'Status',
      ],
    ],
    body: rows.map((r, idx) => [
      idx + 1,
      r.tanggal,
      r.nim,
      r.nama,
      r.prodi || '-',
      r.kelasAngkatan || '-',
      r.mataKuliah || '-',
      r.jamDatang || '-',
      r.jamPulang || '-',
      r.keterangan || '-',
      r.status,
    ]),
    styles: {
      fontSize: orientation === 'portrait' ? 6.8 : 7.8,
      cellPadding: orientation === 'portrait' ? 1.8 : 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: orientation === 'portrait' ? 7 : 9 },
      1: { cellWidth: orientation === 'portrait' ? 18 : 22 },
      7: { halign: 'center' },
      8: { halign: 'center' },
      10: { halign: 'center', fontStyle: 'bold' },
    },
  });

  // Blok Tanda Tangan Administrasi
  if (options.includeSignature !== false) {
    const tableInfo = doc as unknown as { lastAutoTable?: { finalY?: number } };
    const finalY = tableInfo.lastAutoTable?.finalY ?? 65;
    let sigY = finalY + 11;

    if (sigY + 34 > pageHeight - 16) {
      doc.addPage();
      sigY = 24;
    }

    const sigX = pageWidth - marginX - 66;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`Dikeluarkan pada ${printedDateLong}`, sigX, sigY);
    doc.text('Mengetahui,', sigX, sigY + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.text(options.signerTitle?.trim() || 'Kepala Bagian Akademik', sigX, sigY + 9);

    const nameY = sigY + 27;
    const signerDisplay = options.signerName?.trim()
      ? options.signerName.trim()
      : '______________________________';
    doc.text(signerDisplay, sigX, nameY);
  }

  // Penomoran Halaman & Footer pada setiap halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${config.app_name || 'E-ABSENSI KAMPUS'} · Dokumen Resmi Administrasi Akademik`,
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const safeApp = (config.app_name || 'E-Absensi').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Laporan_Resmi_${safeApp}_${todayYmd}.pdf`);
}
