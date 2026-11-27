export type UserRole = 'admin' | 'dosen' | 'tendik' | 'mahasiswa';

export type ActiveView =
  | 'admin-dashboard'
  | 'dosen-dashboard'
  | 'mahasiswa-dashboard'
  | 'buat-qr'
  | 'absensi-manual'
  | 'scan-mahasiswa-qr'
  | 'mahasiswa-scanner'
  | 'kartu-mahasiswa'
  | 'jadwal-kuliah'
  | 'data-mahasiswa'
  | 'data-staff'
  | 'monitoring'
  | 'monitoring-dosen'
  | 'rekap-absensi'
  | 'pengumuman'
  | 'absensi-dosen'
  | 'persetujuan-izin'
  | 'kelola-absen'
  | 'panduan-deploy';

export interface AppConfig {
  jam_masuk_mulai: string;
  jam_masuk_akhir: string;
  jam_pulang_mulai: string;
  jam_pulang_akhir: string;
  app_name: string;
  app_subtitle: string;
  app_logo: string;
  app_bg: string;
  geolokasi_aktif: boolean;
  geolokasi_lat: string;
  geolokasi_lng: string;
  geolokasi_radius_m: number;
  geolokasi_nama_lokasi: string;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  nim: string | null;
  nama: string;
  role: UserRole;
  prodi: string;
  kelasAngkatan: string;
  mataKuliah: string[];
  foto: string;
}

export interface MahasiswaRecord {
  id?: string;
  nama: string;
  nim: string;
  email?: string;
  kelasAngkatan: string;
  prodi: string;
  jenisKelamin: string;
  tanggalLahir: string;
  agama: string;
  namaAyah: string;
  namaIbu: string;
  noHp: string;
  alamat: string;
  mataKuliahDiikuti: string[];
  foto: string;
}

export interface StaffRecord {
  id?: string;
  username: string;
  email?: string;
  role: 'dosen' | 'tendik' | 'admin';
  prodi: string;
  nama: string;
  mataKuliah: string[];
  foto: string;
}

export interface JadwalRecord {
  id: string;
  mataKuliah: string;
  kelasAngkatan: string;
  prodi: string;
  dosenUsername: string;
  dosenNama: string;
  hari: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';
  jamMulai: string;
  jamSelesai: string;
  ruangan: string;
  autoQrEnabled?: boolean;
  autoQrLeadMinutes?: number;
  autoQrDurationMinutes?: number;
}

export interface ActiveQrSessionRecord {
  id: string;
  qrToken: string;
  pembuatUsername: string;
  pembuatNama: string;
  rolePembuat: string;
  prodiTarget: string;
  kelasAngkatanTarget: string;
  mataKuliah: string;
  jamDatang: string;
  jamPulang: string;
  createdAt: string;
  expiresAt: string;
  expiresAtDisplay: string;
  isAuto: boolean;
}

export interface AbsensiRecord {
  id?: string;
  tanggal: string;
  nim: string;
  nama: string;
  prodi: string;
  kelasAngkatan: string;
  mataKuliah: string;
  jamDatang: string;
  jamPulang: string;
  keterangan: string;
  status: 'Hadir' | 'Sakit' | 'Izin' | 'Alpa' | 'Belum Absen';
  sesi: string;
}

export interface AbsensiDosenRecord {
  id?: string;
  tanggal: string;
  username: string;
  nama: string;
  role: string;
  prodi: string;
  jamDatang: string;
  lokasiDatang: string;
  jamPulang: string;
  lokasiPulang: string;
  keterangan: string;
  status: string;
}

export interface PengumumanRecord {
  id: string;
  judul: string;
  isi: string;
  tipeMedia: 'teks' | 'gambar' | 'video';
  mediaUrl: string;
  targetRole: 'semua' | 'mahasiswa' | 'dosen';
  prioritas?: 'normal' | 'mendesak';
  tanggal: string;
  penulis: string;
}

export interface HariLiburRecord {
  id?: string;
  tanggal: string;
  keterangan: string;
}

export interface RoleStats {
  total: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  belumAbsen: number;
}

export interface CourseStat {
  mataKuliah: string;
  totalMahasiswa: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  belumAbsen: number;
}

export interface MahasiswaCourseProgress {
  mataKuliah: string;
  totalPertemuan: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  persentaseHadir: number;
}

export interface DropdownOptions {
  prodiList: string[];
  kelasList: string[];
  mataKuliahList: string[];
}

export interface DailyAttendancePoint {
  tanggal: string;
  label: string;
  hadir: number;
  izinSakit: number;
  alpa: number;
  totalTercatat: number;
}

export interface ProdiAttendanceStat {
  prodi: string;
  totalMahasiswa: number;
  hadir: number;
  persentase: number;
}

export interface InAppNotification {
  id: string;
  dedupeKey?: string;
  type: 'attendance' | 'urgent' | 'info';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  targetView?: ActiveView;
}

export interface PengajuanIzinRecord {
  id: string;
  nim: string;
  nama: string;
  prodi: string;
  kelasAngkatan: string;
  tanggal: string;
  mataKuliah: string;
  jenis: 'Izin' | 'Sakit';
  alasan: string;
  buktiFotoUrl: string;
  status: 'Menunggu' | 'Disetujui' | 'Ditolak';
  catatanAdmin: string;
  diprosesOleh: string;
  diprosesPada: string;
  createdAt: string;
}
