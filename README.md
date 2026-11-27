# E-Absensi Kampus (Supabase + Vercel)

Portal presensi akademik kampus responsif berbasis QR Code, GPS, dan dasbor pemantauan kehadiran real-time menggunakan **React + TypeScript + Tailwind CSS + Supabase**, siap di-deploy ke **Vercel**.

## Fitur Utama

- **Autentikasi Aman (Supabase Auth + RLS)**: Login dengan NIM / Username / NIDN / NIP atau Email, dilengkapi Row Level Security (RLS) dan pendaftaran akun terhubung profil akademik.
- **Dasbor Admin Real-Time**: Pemantauan statistik kehadiran Mahasiswa, Dosen, dan Tendik secara langsung melalui **Supabase Realtime** (`postgres_changes`).
- **QR Code Sesi & Scan KTM**: Pembuatan QR Code per mata kuliah/kelas/jam oleh Admin/Dosen/Tendik, pemindaian kamera live atau unggah foto QR oleh Mahasiswa, serta fitur pemindaian QR KTM Mahasiswa oleh Dosen/Admin.
- **Presensi GPS Dosen & Tendik**: Check-in / check-out dengan koordinat geolokasi perangkat.
- **Manajemen Akademik Lengkap**: CRUD Mahasiswa & Dosen/Tendik (termasuk foto & import/ekspor Excel `.xlsx`), Jadwal Kuliah dengan sinkronisasi otomatis, Pengumuman (teks, gambar, video), Hari Libur (termasuk peringatan H-1 di dashboard mahasiswa), serta ekspor laporan PDF & CSV.

## Panduan Konfigurasi & Deployment

Lihat panduan lengkap langkah demi langkah di:
- [`docs/PANDUAN_SUPABASE_VERCEL.md`](./docs/PANDUAN_SUPABASE_VERCEL.md)
- Skema database & RLS: [`supabase/schema.sql`](./supabase/schema.sql)
- Template variabel lingkungan: [`.env.example`](./.env.example)

## Menjalankan Secara Lokal

```bash
cp .env.example .env
# Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env
npm install
npm run dev
```
