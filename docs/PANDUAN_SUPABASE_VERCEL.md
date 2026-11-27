# Panduan Konfigurasi Supabase, Variabel Lingkungan & Deployment Vercel

Dokumentasi ini menjelaskan langkah demi langkah menghubungkan aplikasi **E-Absensi Kampus** ke database **Supabase** (PostgreSQL, Authentication, Row Level Security, dan Realtime) serta cara melakukan deployment ke platform **Vercel**.

---

## 1. Konfigurasi Database & Autentikasi Supabase

1. **Buat Proyek Supabase Baru**
   - Masuk ke [Supabase Dashboard](https://supabase.com/dashboard) dan klik **New Project**.
   - Masukkan nama proyek (misalnya `e-absensi-kampus`), buat password database yang kuat, dan pilih region server terdekat (misal `Southeast Asia (Singapore)`).

2. **Jalankan Skema SQL (`supabase/schema.sql`)**
   - Di dashboard proyek Supabase Anda, buka menu **SQL Editor** → klik **New Query**.
   - Salin seluruh isi file `supabase/schema.sql` di repositori ini ke editor, lalu klik **Run**.
   - Skrip ini secara otomatis membuat:
     - **10 Tabel PostgreSQL**: `app_config`, `profiles`, `mahasiswa`, `staff_directory`, `jadwal_kuliah`, `qr_sessions`, `absensi`, `absensi_dosen`, `hari_libur`, dan `pengumuman`.
     - **Trigger Autentikasi (`handle_new_user`)**: Menghubungkan akun Supabase Auth ke tabel `profiles`, `mahasiswa`, atau `staff_directory` saat pengguna mendaftar.
     - **Fungsi RPC Aman (`SECURITY DEFINER`)**:
       - `resolve_login_email`: Mengizinkan login menggunakan NIM atau Username/NIDN/NIP tanpa membuka data tabel `profiles` ke publik.
       - `scan_absensi_qr` & `scan_mahasiswa_qr_by_staff`: Validasi QR, kedaluwarsa, hari libur, prodi/kelas, serta pencatatan waktu server Asia/Jakarta secara atomik.
       - `claim_initial_admin`: Menetapkan Admin pertama secara aman ketika sistem belum memiliki akun Admin.
     - **Row Level Security (RLS)**: Membatasi akses baca/tulis sesuai peran (`admin`, `dosen`, `tendik`, `mahasiswa`).
     - **Supabase Realtime**: Mengaktifkan `supabase_realtime` pada tabel `absensi`, `absensi_dosen`, `qr_sessions`, `pengumuman`, `jadwal_kuliah`, dan `hari_libur` agar dasbor admin diperbarui secara real-time.

3. **Konfigurasi Supabase Authentication**
   - Buka **Authentication → Providers → Email** dan pastikan **Enable Email provider** aktif.
   - *(Opsional untuk uji coba cepat)*: Nonaktifkan **Confirm email** jika belum menyiapkan SMTP khusus agar akun baru langsung aktif setelah registrasi.
   - Buka **Authentication → URL Configuration**:
     - **Site URL**: Isi dengan URL produksi Vercel Anda (contoh: `https://e-absensi-kampus.vercel.app`).
     - **Redirect URLs**: Tambahkan:
       - `http://localhost:3000/**`
       - `https://*.vercel.app/**`

4. **Ambil Kredensial API Supabase**
   - Buka **Project Settings → API**.
   - Salin:
     - **Project URL** (`VITE_SUPABASE_URL`)
     - **anon / public key** (`VITE_SUPABASE_ANON_KEY`)
   - *Catatan keamanan*: Jangan pernah memasukkan `service_role` key ke kode frontend (`VITE_*`).

---

## 2. Langkah-Langkah Pengaturan Variabel Lingkungan

Aplikasi ini menggunakan Vite, sehingga variabel lingkungan sisi klien wajib diawali `VITE_`.

### A. Untuk Pengembangan Lokal

1. Salin file `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
2. Isi variabel berikut di file `.env`:
   ```env
   VITE_SUPABASE_URL=https://kode-proyek-anda.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
   ```
3. Pastikan file `.env` tidak pernah di-commit ke Git (sudah terdaftar di `.gitignore`).
4. Jalankan server pengembangan:
   ```bash
   npm install
   npm run dev
   ```
   Aplikasi berjalan di `http://localhost:3000`.

### B. Untuk Production di Vercel

1. Buka proyek Anda di **Vercel Dashboard**.
2. Masuk ke tab **Settings → Environment Variables**.
3. Tambahkan dua variabel berikut (centang **Production**, **Preview**, dan **Development**):
   | Key | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL dari Supabase (`https://xxxx.supabase.co`) |
   | `VITE_SUPABASE_ANON_KEY` | Anon Public Key dari Supabase |
4. Jika Anda menambahkan variabel setelah proses deploy pertama, lakukan **Redeploy** agar Vite menyuntikkan variabel baru ke bundle produksi.

---

## 3. Cara Deployment ke Platform Vercel

File `vercel.json` sudah tersedia di root repositori untuk menangani build Vite dan SPA routing (`rewrites` ke `/index.html`).

### Opsi 1: Deploy via GitHub (Direkomendasikan)

1. Push seluruh kode proyek ini ke repositori GitHub Anda.
2. Buka [Vercel New Project](https://vercel.com/new) dan hubungkan akun GitHub Anda.
3. Pilih repositori aplikasi **E-Absensi Kampus** dan klik **Import**.
4. Pastikan pengaturan build sesuai (otomatis terdeteksi dari `vercel.json`):
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
5. Buka bagian **Environment Variables**, lalu masukkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
6. Klik **Deploy** dan tunggu hingga URL produksi (`https://nama-proyek.vercel.app`) aktif.

### Opsi 2: Deploy via Vercel CLI

```bash
npm i -g vercel
vercel login
vercel
# Tambahkan env var saat diminta atau melalui dashboard, lalu deploy production:
vercel --prod
```

---

## 4. Akun Admin Default & Aktivasi Administrator

Setelah menjalankan `supabase/schema.sql` di SQL Editor Supabase, sistem otomatis membuat akun Administrator utama dengan kredensial berikut:

- **Tab Login**: Dosen / Tendik / Admin
- **Username**: `admin` (atau Email: `admin@kampus.ac.id`)
- **Password**: `AdminKampus2026!`

> **Penting:** Demi keamanan, segera ubah password akun Admin default setelah login pertama kali melalui menu **Authentication → Users** di Supabase Dashboard.

Jika Anda menghapus akun bawaan atau belum memiliki akun Admin sama sekali:
1. Klik **Daftar / Aktivasi Akun Baru** pada halaman login, pilih peran **Administrator Utama** (atau daftar sebagai staff lalu login).
2. Jika masih berstatus staff, klik tombol **Tetapkan Sebagai Admin Utama** pada panel setup di bagian atas dasbor (aktif satu kali saat belum ada Admin di tabel `profiles`).
3. Setelah menjadi Admin, Anda dapat mengelola data Mahasiswa, Dosen/Tendik (termasuk import Excel), Jadwal Kuliah & QR Otomatis, Pengumuman, Hari Libur, serta memantau kehadiran secara real-time.

