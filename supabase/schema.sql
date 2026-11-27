-- ============================================================================
-- E-ABSENSI KAMPUS — SUPABASE POSTGRESQL SCHEMA, RLS, RPC & REALTIME
-- Jalankan seluruh skrip ini di Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABEL UTAMA
-- ----------------------------------------------------------------------------

create table if not exists public.app_config (
  key text primary key,
  value text not null default '',
  description text default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  username text unique,
  nim text unique,
  nama text not null,
  role text not null check (role in ('admin', 'dosen', 'tendik', 'mahasiswa')),
  prodi text default '',
  kelas_angkatan text default '',
  mata_kuliah text[] not null default '{}',
  foto_url text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mahasiswa (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  nama text not null,
  nim text unique not null,
  email text default '',
  kelas_angkatan text not null default '',
  prodi text not null default '',
  jenis_kelamin text not null default 'Laki-laki',
  tanggal_lahir date,
  agama text default '',
  nama_ayah text default '',
  nama_ibu text default '',
  no_hp text default '',
  alamat text default '',
  mata_kuliah_diikuti text[] not null default '{}',
  foto_url text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_directory (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  username text unique not null,
  email text default '',
  nama text not null,
  role text not null check (role in ('admin', 'dosen', 'tendik')),
  prodi text default '',
  mata_kuliah text[] not null default '{}',
  foto_url text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.jadwal_kuliah (
  id uuid primary key default gen_random_uuid(),
  mata_kuliah text not null,
  kelas_angkatan text not null,
  prodi text default '',
  dosen_username text not null,
  dosen_nama text not null,
  hari text not null check (hari in ('Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu')),
  jam_mulai text not null default '08:00',
  jam_selesai text not null default '10:30',
  ruangan text default '-',
  auto_qr_enabled boolean not null default false,
  auto_qr_lead_minutes int not null default 10,
  auto_qr_duration_minutes int not null default 30,
  created_at timestamptz not null default now()
);

alter table public.jadwal_kuliah add column if not exists auto_qr_enabled boolean not null default false;
alter table public.jadwal_kuliah add column if not exists auto_qr_lead_minutes int not null default 10;
alter table public.jadwal_kuliah add column if not exists auto_qr_duration_minutes int not null default 30;

create table if not exists public.qr_sessions (
  id uuid primary key default gen_random_uuid(),
  qr_token text unique not null,
  pembuat_username text not null,
  pembuat_nama text not null,
  role_pembuat text not null,
  prodi_target text not null default '',
  kelas_angkatan_target text not null default '',
  mata_kuliah text not null default 'Perkuliahan Umum',
  jam_datang text not null default '08:00',
  jam_pulang text not null default '15:00',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.absensi (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default ((now() at time zone 'Asia/Jakarta')::date),
  nim text not null,
  nama text not null,
  prodi text default '',
  kelas_angkatan text default '-',
  mata_kuliah text not null default 'Umum',
  jam_datang text default '',
  jam_pulang text default '',
  keterangan_waktu text default '-',
  status text not null default 'Hadir' check (status in ('Hadir', 'Sakit', 'Izin', 'Alpa')),
  pembuat_sesi_qr text default '',
  created_at timestamptz not null default now(),
  constraint absensi_unique_day_student_course unique (tanggal, nim, mata_kuliah)
);

create table if not exists public.absensi_dosen (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default ((now() at time zone 'Asia/Jakarta')::date),
  username text not null,
  nama text not null,
  role text not null default 'dosen',
  prodi text default 'Umum',
  jam_datang text default '',
  lokasi_datang text default '',
  jam_pulang text default '',
  lokasi_pulang text default '',
  keterangan_waktu text default '-',
  status text not null default 'Hadir',
  created_at timestamptz not null default now(),
  constraint absensi_dosen_unique_day_user unique (tanggal, username)
);

create table if not exists public.hari_libur (
  id uuid primary key default gen_random_uuid(),
  tanggal date unique not null,
  keterangan text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.pengumuman (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  isi text not null,
  tipe_media text not null default 'teks' check (tipe_media in ('teks', 'gambar', 'video')),
  media_url text default '',
  target_role text not null default 'semua' check (target_role in ('semua', 'mahasiswa', 'dosen')),
  prioritas text not null default 'normal' check (prioritas in ('normal', 'mendesak')),
  tanggal date not null default ((now() at time zone 'Asia/Jakarta')::date),
  penulis text not null default 'Administrator Kampus',
  created_at timestamptz not null default now()
);

alter table public.pengumuman add column if not exists prioritas text not null default 'normal';

create table if not exists public.pengajuan_izin (
  id uuid primary key default gen_random_uuid(),
  nim text not null,
  nama text not null,
  prodi text default '',
  kelas_angkatan text default '-',
  tanggal date not null default ((now() at time zone 'Asia/Jakarta')::date),
  mata_kuliah text not null default 'Semua Perkuliahan',
  jenis text not null check (jenis in ('Izin', 'Sakit')),
  alasan text not null,
  bukti_foto_url text not null default '',
  status text not null default 'Menunggu' check (status in ('Menunggu', 'Disetujui', 'Ditolak')),
  catatan_admin text default '',
  diproses_oleh text default '',
  diproses_pada timestamptz,
  created_at timestamptz not null default now()
);

-- Indeks untuk query dashboard & monitoring real-time
create index if not exists idx_absensi_tanggal on public.absensi(tanggal desc);
create index if not exists idx_absensi_nim on public.absensi(nim);
create index if not exists idx_absensi_dosen_tanggal on public.absensi_dosen(tanggal desc);
create index if not exists idx_qr_sessions_token on public.qr_sessions(qr_token);
create index if not exists idx_jadwal_kelas on public.jadwal_kuliah(kelas_angkatan);
create index if not exists idx_pengajuan_izin_nim on public.pengajuan_izin(nim, created_at desc);
create index if not exists idx_pengajuan_izin_status on public.pengajuan_izin(status, tanggal desc);

-- ----------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.get_my_nim()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nim from public.profiles where id = auth.uid();
$$;

create or replace function public.get_my_username()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select username from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.get_my_role() = 'admin', false);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.get_my_role() in ('admin', 'dosen', 'tendik'), false);
$$;

-- Resolve Email dari NIM / Username / Email saat login tanpa membuka tabel profiles ke publik
create or replace function public.resolve_login_email(p_identifier text, p_role_group text default 'all')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := trim(coalesce(p_identifier, ''));
  v_email text;
begin
  if v_clean = '' then
    return null;
  end if;

  if position('@' in v_clean) > 0 then
    return lower(v_clean);
  end if;

  if p_role_group = 'mahasiswa' then
    select email into v_email
    from public.profiles
    where role = 'mahasiswa' and lower(nim) = lower(v_clean)
    limit 1;
  elsif p_role_group = 'staff' then
    select email into v_email
    from public.profiles
    where role in ('admin', 'dosen', 'tendik') and lower(username) = lower(v_clean)
    limit 1;
  else
    select email into v_email
    from public.profiles
    where lower(nim) = lower(v_clean) or lower(username) = lower(v_clean)
    limit 1;
  end if;

  return v_email;
end;
$$;

grant execute on function public.resolve_login_email(text, text) to anon, authenticated;

-- Cek apakah sudah ada admin terdaftar (untuk bootstrap admin pertama)
create or replace function public.has_any_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists(select 1 from public.profiles where role = 'admin');
$$;

grant execute on function public.has_any_admin() to anon, authenticated;

-- Klaim Admin pertama secara atomik (hanya berhasil jika belum ada admin sama sekali)
create or replace function public.claim_initial_admin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_count int;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'message', 'Silakan login terlebih dahulu.');
  end if;

  perform pg_advisory_xact_lock(948271);

  select count(*) into v_admin_count from public.profiles where role = 'admin';
  if v_admin_count > 0 then
    return jsonb_build_object('success', false, 'message', 'Akun Administrator sudah ada di sistem.');
  end if;

  update public.profiles
  set role = 'admin', updated_at = now()
  where id = v_uid;

  return jsonb_build_object('success', true, 'message', 'Akun Anda berhasil ditetapkan sebagai Administrator utama.');
end;
$$;

grant execute on function public.claim_initial_admin() to authenticated;

-- Sinkronisasi / buat otomatis baris profiles jika user sudah ada di auth.users tapi belum ada di public.profiles
create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_auth record;
  v_prof public.profiles%rowtype;
  v_meta jsonb;
  v_app_meta jsonb;
  v_email text;
  v_req_role text;
  v_role text;
  v_nim text;
  v_username text;
  v_nama text;
  v_prodi text;
  v_kelas text;
  v_mk text[] := '{}'::text[];
  v_foto text := '';
  v_mhs record;
  v_staff record;
begin
  if v_uid is null then
    raise exception 'Sesi login tidak valid.';
  end if;

  select * into v_prof from public.profiles where id = v_uid;
  if found then
    return v_prof;
  end if;

  select * into v_auth from auth.users where id = v_uid;
  if not found then
    raise exception 'Akun autentikasi tidak ditemukan.';
  end if;

  v_meta := coalesce(v_auth.raw_user_meta_data, '{}'::jsonb);
  v_app_meta := coalesce(v_auth.raw_app_meta_data, '{}'::jsonb);
  v_email := lower(coalesce(nullif(trim(v_auth.email), ''), v_uid::text || '@user.local'));
  v_req_role := lower(coalesce(nullif(trim(v_app_meta->>'role'), ''), nullif(trim(v_meta->>'role'), ''), 'mahasiswa'));
  v_nim := nullif(trim(coalesce(v_meta->>'nim', '')), '');
  v_username := nullif(trim(coalesce(v_meta->>'username', '')), '');
  v_nama := coalesce(nullif(trim(coalesce(v_meta->>'nama', '')), ''), split_part(v_email, '@', 1));
  v_prodi := coalesce(trim(coalesce(v_meta->>'prodi', '')), '');
  v_kelas := coalesce(trim(coalesce(v_meta->>'kelas_angkatan', '')), '');

  if v_email = 'admin@kampus.ac.id' or lower(coalesce(v_app_meta->>'role', '')) = 'admin' then
    v_role := 'admin';
  elsif v_req_role = 'admin' and not exists (select 1 from public.profiles where role = 'admin') then
    v_role := 'admin';
  elsif v_req_role in ('dosen', 'tendik', 'mahasiswa') then
    v_role := v_req_role;
  else
    v_role := 'mahasiswa';
  end if;

  -- Cek kecocokan di staff_directory terlebih dahulu (jika email/username terdaftar sebagai staff)
  select * into v_staff
  from public.staff_directory
  where (v_username is not null and lower(username) = lower(v_username))
     or (email <> '' and lower(email) = v_email)
  limit 1;

  if found then
    v_username := v_staff.username;
    v_nama := coalesce(nullif(trim(v_staff.nama), ''), v_nama);
    if v_role <> 'admin' and v_staff.role in ('dosen', 'tendik', 'admin') then
      v_role := v_staff.role;
    end if;
    v_prodi := coalesce(v_staff.prodi, v_prodi);
    v_mk := coalesce(v_staff.mata_kuliah, '{}'::text[]);
    v_foto := coalesce(v_staff.foto_url, '');
  elsif v_role = 'mahasiswa' then
    select * into v_mhs
    from public.mahasiswa
    where (v_nim is not null and lower(nim) = lower(v_nim))
       or (email <> '' and lower(email) = v_email)
    limit 1;

    if found then
      v_nim := v_mhs.nim;
      v_nama := coalesce(nullif(trim(v_mhs.nama), ''), v_nama);
      v_prodi := coalesce(v_mhs.prodi, v_prodi);
      v_kelas := coalesce(v_mhs.kelas_angkatan, v_kelas);
      v_mk := coalesce(v_mhs.mata_kuliah_diikuti, '{}'::text[]);
      v_foto := coalesce(v_mhs.foto_url, '');
    end if;
  end if;

  if v_username is null and v_role <> 'mahasiswa' then
    v_username := split_part(v_email, '@', 1);
  end if;

  if v_username is not null and exists (
    select 1 from public.profiles where lower(username) = lower(v_username) and id <> v_uid
  ) then
    v_username := v_username || '_' || substr(replace(v_uid::text, '-', ''), 1, 4);
  end if;

  if v_nim is not null and exists (
    select 1 from public.profiles where lower(nim) = lower(v_nim) and id <> v_uid
  ) then
    v_nim := null;
  end if;

  insert into public.profiles (id, email, username, nim, nama, role, prodi, kelas_angkatan, mata_kuliah, foto_url)
  values (v_uid, v_email, v_username, v_nim, v_nama, v_role, v_prodi, v_kelas, v_mk, v_foto)
  on conflict (id) do update set
    email = excluded.email,
    updated_at = now()
  returning * into v_prof;

  return v_prof;
end;
$$;

grant execute on function public.ensure_my_profile() to authenticated;

-- Trigger otomatis saat user baru mendaftar via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_app_meta jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_req_role text := lower(coalesce(nullif(trim(v_app_meta->>'role'), ''), nullif(trim(v_meta->>'role'), ''), 'mahasiswa'));
  v_role text;
  v_email text := lower(coalesce(nullif(trim(new.email), ''), new.id::text || '@user.local'));
  v_nim text := nullif(trim(coalesce(v_meta->>'nim', '')), '');
  v_username text := nullif(trim(coalesce(v_meta->>'username', '')), '');
  v_nama text := coalesce(nullif(trim(coalesce(v_meta->>'nama', '')), ''), split_part(v_email, '@', 1));
  v_prodi text := coalesce(trim(coalesce(v_meta->>'prodi', '')), '');
  v_kelas text := coalesce(trim(coalesce(v_meta->>'kelas_angkatan', '')), '');
  v_mk text[] := '{}'::text[];
  v_foto text := '';
  v_mhs record;
  v_staff record;
begin
  -- Tentukan role secara aman (admin hanya lewat app_meta atau saat belum ada admin sama sekali)
  if lower(coalesce(v_app_meta->>'role', '')) = 'admin' then
    v_role := 'admin';
  elsif v_req_role = 'admin' and not exists (select 1 from public.profiles where role = 'admin') then
    v_role := 'admin';
  elsif v_req_role in ('dosen', 'tendik', 'mahasiswa') then
    v_role := v_req_role;
  else
    v_role := 'mahasiswa';
  end if;

  -- Cocokkan jika Admin sudah mendaftarkan NIM atau Email di tabel mahasiswa
  if v_role = 'mahasiswa' then
    select * into v_mhs
    from public.mahasiswa
    where (v_nim is not null and lower(nim) = lower(v_nim))
       or (email <> '' and lower(email) = v_email)
    limit 1;

    if found then
      v_nim := v_mhs.nim;
      v_nama := coalesce(nullif(trim(v_mhs.nama), ''), v_nama);
      v_prodi := coalesce(v_mhs.prodi, v_prodi);
      v_kelas := coalesce(v_mhs.kelas_angkatan, v_kelas);
      v_mk := coalesce(v_mhs.mata_kuliah_diikuti, '{}'::text[]);
      v_foto := coalesce(v_mhs.foto_url, '');
    end if;
  end if;

  -- Cocokkan jika Admin sudah mendaftarkan Username atau Email di tabel staff_directory
  if v_role in ('admin', 'dosen', 'tendik') then
    select * into v_staff
    from public.staff_directory
    where (v_username is not null and lower(username) = lower(v_username))
       or (email <> '' and lower(email) = v_email)
    limit 1;

    if found then
      v_username := v_staff.username;
      v_nama := coalesce(nullif(trim(v_staff.nama), ''), v_nama);
      if v_role <> 'admin' and v_staff.role in ('dosen', 'tendik', 'admin') then
        v_role := v_staff.role;
      end if;
      v_prodi := coalesce(v_staff.prodi, v_prodi);
      v_mk := coalesce(v_staff.mata_kuliah, '{}'::text[]);
      v_foto := coalesce(v_staff.foto_url, '');
    end if;
  end if;

  if v_username is null and v_role <> 'mahasiswa' then
    v_username := split_part(v_email, '@', 1);
  end if;

  -- Hindari tabrakan unique constraint pada username atau nim di tabel profiles
  if v_username is not null and exists (
    select 1 from public.profiles where lower(username) = lower(v_username) and id <> new.id
  ) then
    v_username := v_username || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  if v_nim is not null and exists (
    select 1 from public.profiles where lower(nim) = lower(v_nim) and id <> new.id
  ) then
    v_nim := null;
  end if;

  insert into public.profiles (id, email, username, nim, nama, role, prodi, kelas_angkatan, mata_kuliah, foto_url)
  values (
    new.id,
    v_email,
    v_username,
    v_nim,
    v_nama,
    v_role,
    v_prodi,
    v_kelas,
    v_mk,
    v_foto
  )
  on conflict (id) do update set
    email = excluded.email,
    username = coalesce(excluded.username, public.profiles.username),
    nim = coalesce(excluded.nim, public.profiles.nim),
    nama = excluded.nama,
    role = excluded.role,
    updated_at = now();

  if v_role = 'mahasiswa' and v_nim is not null then
    insert into public.mahasiswa (profile_id, nama, nim, email, kelas_angkatan, prodi)
    values (new.id, v_nama, v_nim, v_email, v_kelas, v_prodi)
    on conflict (nim) do update set
      profile_id = new.id,
      email = v_email,
      updated_at = now();
  elsif v_role in ('admin', 'dosen', 'tendik') and v_username is not null then
    insert into public.staff_directory (profile_id, username, email, nama, role, prodi)
    values (new.id, v_username, v_email, v_nama, v_role, v_prodi)
    on conflict (username) do update set
      profile_id = new.id,
      email = v_email,
      updated_at = now();
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. RPC PRESENSI ATOMIK & AMAN (SERVER-SIDE TIMESTAMP & VALIDATION)
-- ----------------------------------------------------------------------------

create or replace function public.haversine_distance_meters(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
returns double precision
language sql
immutable
as $$
  select 6371000.0 * 2.0 * atan2(
    sqrt(
      power(sin(radians(lat2 - lat1) / 2.0), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2.0), 2)
    ),
    sqrt(
      greatest(
        0.0,
        1.0 - (
          power(sin(radians(lat2 - lat1) / 2.0), 2) +
          cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2.0), 2)
        )
      )
    )
  );
$$;

grant execute on function public.haversine_distance_meters(double precision, double precision, double precision, double precision) to authenticated;

drop function if exists public.scan_absensi_qr(text);

create or replace function public.scan_absensi_qr(
  p_qr_token text,
  p_lat double precision default null,
  p_lng double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prof record;
  v_mhs record;
  v_qr record;
  v_now_jkt timestamp := now() at time zone 'Asia/Jakarta';
  v_today date := v_now_jkt::date;
  v_now_hhmm text := to_char(v_now_jkt, 'HH24:MI');
  v_now_full text := to_char(v_now_jkt, 'HH24:MI:SS');
  v_libur record;
  v_existing record;
  v_late_mins int;
  v_ket text;
  v_ket_baru text;
  v_msg text;
  v_geo_aktif text;
  v_geo_lat_txt text;
  v_geo_lng_txt text;
  v_geo_radius_txt text;
  v_geo_nama text;
  v_target_lat double precision;
  v_target_lng double precision;
  v_radius_m int := 100;
  v_distance_m int;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'message', 'Sesi login tidak valid.');
  end if;

  select * into v_prof from public.profiles where id = v_uid;
  if not found or v_prof.role <> 'mahasiswa' then
    return jsonb_build_object('success', false, 'message', 'Fitur ini khusus akun Mahasiswa.');
  end if;

  select value into v_geo_aktif from public.app_config where key = 'geolokasi_aktif';
  if lower(coalesce(trim(v_geo_aktif), 'false')) in ('true', '1') then
    select value into v_geo_lat_txt from public.app_config where key = 'geolokasi_lat';
    select value into v_geo_lng_txt from public.app_config where key = 'geolokasi_lng';
    select value into v_geo_radius_txt from public.app_config where key = 'geolokasi_radius_m';
    select value into v_geo_nama from public.app_config where key = 'geolokasi_nama_lokasi';

    v_geo_lat_txt := replace(trim(coalesce(v_geo_lat_txt, '')), ',', '.');
    v_geo_lng_txt := replace(trim(coalesce(v_geo_lng_txt, '')), ',', '.');
    v_geo_nama := coalesce(nullif(trim(v_geo_nama), ''), 'Titik Lokasi Kampus');

    if trim(coalesce(v_geo_radius_txt, '')) ~ '^[0-9]+$' then
      v_radius_m := greatest(10, trim(v_geo_radius_txt)::int);
    end if;

    if not (v_geo_lat_txt ~ '^-?[0-9]+(\.[0-9]+)?$' and v_geo_lng_txt ~ '^-?[0-9]+(\.[0-9]+)?$') then
      return jsonb_build_object('success', false, 'message', 'Validasi geolokasi aktif, namun koordinat lokasi kampus belum diatur oleh Admin.');
    end if;

    v_target_lat := v_geo_lat_txt::double precision;
    v_target_lng := v_geo_lng_txt::double precision;

    if p_lat is null or p_lng is null then
      return jsonb_build_object('success', false, 'message', 'Validasi lokasi GPS aktif. Izinkan akses lokasi (GPS) pada perangkat Anda untuk melakukan presensi.');
    end if;

    v_distance_m := round(public.haversine_distance_meters(p_lat, p_lng, v_target_lat, v_target_lng))::int;
    if v_distance_m > v_radius_m then
      return jsonb_build_object(
        'success', false,
        'message', 'Presensi ditolak! Posisi Anda berjarak ' || v_distance_m || ' meter dari ' || v_geo_nama || ' (maksimal ' || v_radius_m || ' meter).'
      );
    end if;
  end if;

  select * into v_libur from public.hari_libur where tanggal = v_today limit 1;
  if found then
    return jsonb_build_object('success', false, 'message', 'Absensi DITUTUP. Hari ini libur: ' || v_libur.keterangan);
  end if;

  select * into v_qr
  from public.qr_sessions
  where qr_token = trim(coalesce(p_qr_token, ''))
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('success', false, 'message', 'QR Code tidak dikenali. Pastikan Anda memindai QR Code sesi resmi.');
  end if;

  if now() > v_qr.expires_at then
    return jsonb_build_object('success', false, 'message', 'QR Code sudah KADALUARSA! Minta Dosen/Admin membuat QR baru.');
  end if;

  select * into v_mhs from public.mahasiswa where nim = v_prof.nim limit 1;

  declare
    v_mhs_nama text := coalesce(v_mhs.nama, v_prof.nama);
    v_mhs_nim text := coalesce(v_mhs.nim, v_prof.nim);
    v_mhs_prodi text := coalesce(v_mhs.prodi, v_prof.prodi, '');
    v_mhs_kelas text := coalesce(v_mhs.kelas_angkatan, v_prof.kelas_angkatan, '');
  begin
    if v_mhs_nim is null or v_mhs_nim = '' then
      return jsonb_build_object('success', false, 'message', 'NIM mahasiswa belum terhubung ke profil Anda.');
    end if;

    if v_qr.prodi_target <> '' and lower(v_qr.prodi_target) <> lower(v_mhs_prodi) then
      return jsonb_build_object('success', false, 'message', 'Ditolak! QR khusus Prodi ' || v_qr.prodi_target || ', sedangkan Anda terdaftar di ' || v_mhs_prodi || '.');
    end if;

    if v_qr.kelas_angkatan_target <> '' and lower(v_qr.kelas_angkatan_target) <> lower(v_mhs_kelas) then
      return jsonb_build_object('success', false, 'message', 'Ditolak! QR khusus Kelas/Angkatan ' || v_qr.kelas_angkatan_target || ', sedangkan Anda terdaftar di ' || v_mhs_kelas || '.');
    end if;

    select * into v_existing
    from public.absensi
    where tanggal = v_today
      and nim = v_mhs_nim
      and mata_kuliah = v_qr.mata_kuliah
    limit 1;

    if found then
      if coalesce(v_existing.jam_pulang, '') <> '' then
        return jsonb_build_object('success', false, 'message', 'Anda sudah melakukan absen datang dan pulang untuk mata kuliah ' || v_qr.mata_kuliah || ' hari ini.');
      end if;

      v_ket_baru := coalesce(nullif(v_existing.keterangan_waktu, ''), 'Tepat Waktu');
      v_msg := 'Absen Pulang Berhasil';
      if v_now_hhmm < v_qr.jam_pulang then
        v_ket_baru := v_ket_baru || ' & Pulang Cepat';
        v_msg := 'Absen Pulang (Pulang Cepat)';
      end if;

      update public.absensi
      set jam_pulang = v_now_full,
          keterangan_waktu = v_ket_baru
      where id = v_existing.id;

      return jsonb_build_object(
        'success', true,
        'message', v_msg,
        'type', 'pulang',
        'jam', v_now_full,
        'sesi', v_qr.mata_kuliah,
        'pembuat', v_qr.pembuat_nama,
        'kelasAngkatan', v_mhs_kelas
      );
    end if;

    v_ket := 'Tepat Waktu';
    if v_now_hhmm > v_qr.jam_datang then
      v_late_mins := greatest(1, extract(epoch from ((v_now_hhmm::time) - (v_qr.jam_datang::time)))::int / 60);
      v_ket := 'Terlambat (' || v_late_mins || ' m)';
    end if;

    insert into public.absensi (
      tanggal, nim, nama, prodi, kelas_angkatan, mata_kuliah,
      jam_datang, jam_pulang, keterangan_waktu, status, pembuat_sesi_qr
    ) values (
      v_today, v_mhs_nim, v_mhs_nama, v_mhs_prodi, v_mhs_kelas, v_qr.mata_kuliah,
      v_now_full, '', v_ket, 'Hadir', v_qr.pembuat_nama || ' (' || v_qr.mata_kuliah || ')'
    );

    return jsonb_build_object(
      'success', true,
      'message', case when position('Terlambat' in v_ket) > 0 then 'Absen Masuk (' || v_ket || ')' else 'Absen Masuk Berhasil' end,
      'type', 'datang',
      'jam', v_now_full,
      'sesi', v_qr.mata_kuliah,
      'pembuat', v_qr.pembuat_nama,
      'kelasAngkatan', v_mhs_kelas
    );
  end;
end;
$$;

grant execute on function public.scan_absensi_qr(text, double precision, double precision) to authenticated;

create or replace function public.scan_mahasiswa_qr_by_staff(
  p_raw_code text,
  p_mata_kuliah text,
  p_prodi_target text default '',
  p_kelas_target text default '',
  p_jam_datang text default '08:00',
  p_jam_pulang text default '15:00',
  p_scan_mode text default 'masuk'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_staff record;
  v_now_jkt timestamp := now() at time zone 'Asia/Jakarta';
  v_today date := v_now_jkt::date;
  v_now_hhmm text := to_char(v_now_jkt, 'HH24:MI');
  v_now_full text := to_char(v_now_jkt, 'HH24:MI:SS');
  v_libur record;
  v_clean text := trim(coalesce(p_raw_code, ''));
  v_nim text;
  v_mhs record;
  v_existing record;
  v_mk text := trim(coalesce(p_mata_kuliah, ''));
  v_mode text := lower(trim(coalesce(p_scan_mode, 'masuk')));
  v_late_mins int;
  v_ket text;
  v_ket_baru text;
  v_msg text;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'message', 'Sesi login tidak valid.');
  end if;

  select * into v_staff from public.profiles where id = v_uid;
  if not found or v_staff.role not in ('admin', 'dosen', 'tendik') then
    return jsonb_build_object('success', false, 'message', 'Akses ditolak. Khusus Dosen, Tendik, atau Admin.');
  end if;

  if v_mk = '' then
    return jsonb_build_object('success', false, 'message', 'Pilih atau isi mata kuliah / kegiatan terlebih dahulu.');
  end if;

  select * into v_libur from public.hari_libur where tanggal = v_today limit 1;
  if found then
    return jsonb_build_object('success', false, 'message', 'Absensi DITUTUP. Hari ini libur: ' || v_libur.keterangan);
  end if;

  if v_clean ~* '^MHS-QR[:|]' then
    v_nim := trim(regexp_replace(v_clean, '^MHS-QR[:|]', '', 'i'));
  else
    v_nim := v_clean;
  end if;

  select * into v_mhs from public.mahasiswa where lower(nim) = lower(v_nim) limit 1;
  if not found then
    return jsonb_build_object('success', false, 'message', 'QR Code atau NIM "' || v_nim || '" tidak terdaftar di data mahasiswa.');
  end if;

  if trim(coalesce(p_prodi_target, '')) <> '' and lower(trim(p_prodi_target)) <> lower(v_mhs.prodi) then
    return jsonb_build_object(
      'success', false,
      'message', 'Ditolak! Sesi khusus Prodi ' || p_prodi_target || ', sedangkan ' || v_mhs.nama || ' terdaftar di ' || v_mhs.prodi || '.',
      'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
    );
  end if;

  if trim(coalesce(p_kelas_target, '')) <> '' and lower(trim(p_kelas_target)) <> lower(v_mhs.kelas_angkatan) then
    return jsonb_build_object(
      'success', false,
      'message', 'Ditolak! Sesi khusus Kelas ' || p_kelas_target || ', sedangkan ' || v_mhs.nama || ' terdaftar di ' || v_mhs.kelas_angkatan || '.',
      'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
    );
  end if;

  select * into v_existing
  from public.absensi
  where tanggal = v_today
    and lower(nim) = lower(v_mhs.nim)
    and lower(mata_kuliah) = lower(v_mk)
  limit 1;

  if found then
    if v_mode = 'masuk' then
      return jsonb_build_object(
        'success', false,
        'alreadyRecorded', true,
        'message', v_mhs.nama || ' (' || v_mhs.nim || ') sudah tercatat hadir pada ' || v_mk || ' hari ini.',
        'jam', v_existing.jam_datang,
        'sesi', v_mk,
        'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
      );
    end if;

    if coalesce(v_existing.jam_pulang, '') <> '' then
      return jsonb_build_object(
        'success', false,
        'alreadyRecorded', true,
        'message', v_mhs.nama || ' (' || v_mhs.nim || ') sudah tercatat masuk dan pulang pada ' || v_mk || ' hari ini.',
        'jam', v_existing.jam_pulang,
        'sesi', v_mk,
        'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
      );
    end if;

    v_ket_baru := coalesce(nullif(v_existing.keterangan_waktu, ''), 'Tepat Waktu');
    v_msg := 'Absen Pulang Berhasil (' || v_mhs.nama || ')';
    if v_now_hhmm < coalesce(nullif(trim(p_jam_pulang), ''), '15:00') then
      v_ket_baru := v_ket_baru || ' & Pulang Cepat';
      v_msg := 'Absen Pulang (Pulang Cepat) - ' || v_mhs.nama;
    end if;

    update public.absensi
    set jam_pulang = v_now_full,
        keterangan_waktu = v_ket_baru
    where id = v_existing.id;

    return jsonb_build_object(
      'success', true,
      'message', v_msg,
      'type', 'pulang',
      'jam', v_now_full,
      'sesi', v_mk,
      'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
    );
  end if;

  if v_mode = 'pulang' then
    return jsonb_build_object(
      'success', false,
      'message', v_mhs.nama || ' (' || v_mhs.nim || ') belum melakukan absen masuk pada ' || v_mk || ' hari ini.',
      'sesi', v_mk,
      'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
    );
  end if;

  v_ket := 'Tepat Waktu';
  if v_now_hhmm > coalesce(nullif(trim(p_jam_datang), ''), '08:00') then
    v_late_mins := greatest(1, extract(epoch from ((v_now_hhmm::time) - (coalesce(nullif(trim(p_jam_datang), ''), '08:00')::time)))::int / 60);
    v_ket := 'Terlambat (' || v_late_mins || ' m)';
  end if;

  insert into public.absensi (
    tanggal, nim, nama, prodi, kelas_angkatan, mata_kuliah,
    jam_datang, jam_pulang, keterangan_waktu, status, pembuat_sesi_qr
  ) values (
    v_today, v_mhs.nim, v_mhs.nama, v_mhs.prodi, v_mhs.kelas_angkatan, v_mk,
    v_now_full, '', v_ket, 'Hadir', v_staff.nama || ' (Scan QR - ' || v_mk || ')'
  );

  return jsonb_build_object(
    'success', true,
    'message', case when position('Terlambat' in v_ket) > 0 then 'Hadir (' || v_ket || ') · ' || v_mhs.nama else 'Hadir Tepat Waktu · ' || v_mhs.nama end,
    'type', 'datang',
    'jam', v_now_full,
    'sesi', v_mk,
    'student', jsonb_build_object('nama', v_mhs.nama, 'nim', v_mhs.nim, 'kelasAngkatan', v_mhs.kelas_angkatan, 'prodi', v_mhs.prodi)
  );
end;
$$;

grant execute on function public.scan_mahasiswa_qr_by_staff(text, text, text, text, text, text, text) to authenticated;

-- Pembuatan sesi QR otomatis berdasarkan jadwal_kuliah (idempoten & anti-duplikat)
create or replace function public.generate_scheduled_qr_sessions(p_force_all_today boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now_jkt timestamp := now() at time zone 'Asia/Jakarta';
  v_today date := v_now_jkt::date;
  v_now_time time := v_now_jkt::time;
  v_dow int := extract(isodow from v_now_jkt)::int;
  v_hari text;
  v_libur record;
  v_sched record;
  v_token text;
  v_lead int;
  v_dur int;
  v_start_time time;
  v_end_time time;
  v_window_start time;
  v_window_end time;
  v_expires_at timestamptz;
  v_created jsonb := '[]'::jsonb;
begin
  -- Izinkan pemanggilan dari staff terautentikasi atau dari cron postgres (v_uid is null)
  if v_uid is not null and not public.is_staff() then
    return jsonb_build_object('success', false, 'message', 'Khusus Admin, Dosen, atau Tendik.', 'created', '[]'::jsonb);
  end if;

  v_hari := case v_dow
    when 1 then 'Senin'
    when 2 then 'Selasa'
    when 3 then 'Rabu'
    when 4 then 'Kamis'
    when 5 then 'Jumat'
    when 6 then 'Sabtu'
    else 'Minggu'
  end;

  if v_hari = 'Minggu' then
    return jsonb_build_object('success', true, 'hari', v_hari, 'skippedHoliday', false, 'created', '[]'::jsonb);
  end if;

  select * into v_libur from public.hari_libur where tanggal = v_today limit 1;
  if found then
    return jsonb_build_object('success', true, 'hari', v_hari, 'skippedHoliday', true, 'holidayNote', v_libur.keterangan, 'created', '[]'::jsonb);
  end if;

  perform pg_advisory_xact_lock(948272);

  for v_sched in
    select *
    from public.jadwal_kuliah
    where hari = v_hari
      and auto_qr_enabled = true
    order by jam_mulai asc
  loop
    v_lead := greatest(0, least(120, coalesce(v_sched.auto_qr_lead_minutes, 10)));
    v_dur := greatest(5, least(240, coalesce(v_sched.auto_qr_duration_minutes, 30)));
    v_start_time := coalesce(nullif(trim(v_sched.jam_mulai), ''), '08:00')::time;
    v_end_time := coalesce(nullif(trim(v_sched.jam_selesai), ''), '10:30')::time;
    v_window_start := v_start_time - make_interval(mins => v_lead);
    v_window_end := greatest(v_end_time, v_start_time + make_interval(mins => v_dur));

    if p_force_all_today or (v_now_time >= v_window_start and v_now_time <= v_window_end) then
      v_token := 'AUTO-QR-' || to_char(v_today, 'YYYYMMDD') || '-' || upper(left(replace(v_sched.id::text, '-', ''), 8));

      if not exists (select 1 from public.qr_sessions where qr_token = v_token) then
        v_expires_at := greatest(
          now() + make_interval(mins => v_dur),
          ((v_today::timestamp + v_start_time) + make_interval(mins => v_dur)) at time zone 'Asia/Jakarta'
        );

        insert into public.qr_sessions (
          qr_token,
          pembuat_username,
          pembuat_nama,
          role_pembuat,
          prodi_target,
          kelas_angkatan_target,
          mata_kuliah,
          jam_datang,
          jam_pulang,
          expires_at
        ) values (
          v_token,
          coalesce(nullif(v_sched.dosen_username, ''), 'system-scheduler'),
          'Auto Scheduler (' || coalesce(nullif(v_sched.dosen_nama, ''), 'Sistem') || ')',
          'scheduler',
          coalesce(v_sched.prodi, ''),
          coalesce(v_sched.kelas_angkatan, ''),
          coalesce(v_sched.mata_kuliah, 'Perkuliahan Umum'),
          coalesce(v_sched.jam_mulai, '08:00'),
          coalesce(v_sched.jam_selesai, '10:30'),
          v_expires_at
        )
        on conflict (qr_token) do nothing;

        v_created := v_created || jsonb_build_object(
          'qrToken', v_token,
          'mataKuliah', v_sched.mata_kuliah,
          'kelasAngkatan', v_sched.kelas_angkatan,
          'jamMulai', v_sched.jam_mulai,
          'jamSelesai', v_sched.jam_selesai
        );
      end if;
    end if;
  end loop;

  return jsonb_build_object('success', true, 'hari', v_hari, 'skippedHoliday', false, 'created', v_created);
end;
$$;

grant execute on function public.generate_scheduled_qr_sessions(boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. HAK AKSES TABEL & ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select on public.app_config to anon, authenticated;
grant select, insert, update, delete on
  public.app_config,
  public.profiles,
  public.mahasiswa,
  public.staff_directory,
  public.jadwal_kuliah,
  public.qr_sessions,
  public.absensi,
  public.absensi_dosen,
  public.hari_libur,
  public.pengumuman,
  public.pengajuan_izin
to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.get_my_role() to authenticated;
grant execute on function public.get_my_nim() to authenticated;
grant execute on function public.get_my_username() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;

alter table public.app_config enable row level security;
alter table public.profiles enable row level security;
alter table public.mahasiswa enable row level security;
alter table public.staff_directory enable row level security;
alter table public.jadwal_kuliah enable row level security;
alter table public.qr_sessions enable row level security;
alter table public.absensi enable row level security;
alter table public.absensi_dosen enable row level security;
alter table public.hari_libur enable row level security;
alter table public.pengumuman enable row level security;
alter table public.pengajuan_izin enable row level security;

-- app_config: publik boleh baca branding login, hanya admin boleh ubah
drop policy if exists "app_config_read_all" on public.app_config;
create policy "app_config_read_all" on public.app_config for select using (true);
drop policy if exists "app_config_admin_write" on public.app_config;
create policy "app_config_admin_write" on public.app_config for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- profiles: baca milik sendiri atau staff/admin; admin boleh kelola
drop policy if exists "profiles_read_self_or_staff" on public.profiles;
create policy "profiles_read_self_or_staff" on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles for insert to authenticated with check (id = auth.uid() and role in ('mahasiswa', 'dosen', 'tendik'));
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and role = public.get_my_role());
drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- mahasiswa: staff & admin baca; mahasiswa baca datanya sendiri; admin kelola CRUD
drop policy if exists "mahasiswa_read" on public.mahasiswa;
create policy "mahasiswa_read" on public.mahasiswa for select to authenticated using (public.is_staff() or nim = public.get_my_nim());
drop policy if exists "mahasiswa_admin_all" on public.mahasiswa;
create policy "mahasiswa_admin_all" on public.mahasiswa for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- staff_directory: authenticated baca; admin kelola CRUD
drop policy if exists "staff_read_auth" on public.staff_directory;
create policy "staff_read_auth" on public.staff_directory for select to authenticated using (true);
drop policy if exists "staff_admin_all" on public.staff_directory;
create policy "staff_admin_all" on public.staff_directory for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- jadwal_kuliah: authenticated baca; admin kelola CRUD
drop policy if exists "jadwal_read_auth" on public.jadwal_kuliah;
create policy "jadwal_read_auth" on public.jadwal_kuliah for select to authenticated using (true);
drop policy if exists "jadwal_admin_all" on public.jadwal_kuliah;
create policy "jadwal_admin_all" on public.jadwal_kuliah for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- qr_sessions: staff & admin baca/buat; admin hapus
drop policy if exists "qr_sessions_staff_read" on public.qr_sessions;
create policy "qr_sessions_staff_read" on public.qr_sessions for select to authenticated using (public.is_staff());
drop policy if exists "qr_sessions_staff_insert" on public.qr_sessions;
create policy "qr_sessions_staff_insert" on public.qr_sessions for insert to authenticated with check (public.is_staff());
drop policy if exists "qr_sessions_admin_delete" on public.qr_sessions;
create policy "qr_sessions_admin_delete" on public.qr_sessions for delete to authenticated using (public.is_admin());

-- absensi: staff & admin baca/kelola; mahasiswa baca miliknya sendiri
drop policy if exists "absensi_read" on public.absensi;
create policy "absensi_read" on public.absensi for select to authenticated using (public.is_staff() or nim = public.get_my_nim());
drop policy if exists "absensi_staff_write" on public.absensi;
create policy "absensi_staff_write" on public.absensi for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- absensi_dosen: admin baca semua; staff baca & kelola miliknya sendiri
drop policy if exists "absensi_dosen_read" on public.absensi_dosen;
create policy "absensi_dosen_read" on public.absensi_dosen for select to authenticated using (public.is_admin() or username = public.get_my_username());
drop policy if exists "absensi_dosen_insert_own" on public.absensi_dosen;
create policy "absensi_dosen_insert_own" on public.absensi_dosen for insert to authenticated with check (public.is_staff() and (public.is_admin() or username = public.get_my_username()));
drop policy if exists "absensi_dosen_update_own" on public.absensi_dosen;
create policy "absensi_dosen_update_own" on public.absensi_dosen for update to authenticated using (public.is_admin() or username = public.get_my_username()) with check (public.is_admin() or username = public.get_my_username());

-- hari_libur: authenticated baca; admin kelola CRUD
drop policy if exists "libur_read_auth" on public.hari_libur;
create policy "libur_read_auth" on public.hari_libur for select to authenticated using (true);
drop policy if exists "libur_admin_all" on public.hari_libur;
create policy "libur_admin_all" on public.hari_libur for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- pengumuman: authenticated baca; admin & dosen/staff kelola pengumuman
drop policy if exists "pengumuman_read_auth" on public.pengumuman;
create policy "pengumuman_read_auth" on public.pengumuman for select to authenticated using (true);
drop policy if exists "pengumuman_admin_all" on public.pengumuman;
drop policy if exists "pengumuman_staff_write" on public.pengumuman;
create policy "pengumuman_staff_write" on public.pengumuman for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- pengajuan_izin: mahasiswa ajukan & lihat miliknya; staff baca; admin setujui/tolak
alter table public.pengajuan_izin enable row level security;
drop policy if exists "pengajuan_izin_read" on public.pengajuan_izin;
create policy "pengajuan_izin_read" on public.pengajuan_izin for select to authenticated using (public.is_staff() or nim = public.get_my_nim());
drop policy if exists "pengajuan_izin_insert_mhs" on public.pengajuan_izin;
create policy "pengajuan_izin_insert_mhs" on public.pengajuan_izin for insert to authenticated with check (public.get_my_role() = 'mahasiswa' and nim = public.get_my_nim() and status = 'Menunggu');
drop policy if exists "pengajuan_izin_admin_update" on public.pengajuan_izin;
create policy "pengajuan_izin_admin_update" on public.pengajuan_izin for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "pengajuan_izin_delete" on public.pengajuan_izin;
create policy "pengajuan_izin_delete" on public.pengajuan_izin for delete to authenticated using (public.is_admin() or (nim = public.get_my_nim() and status = 'Menunggu'));

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.absensi;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.absensi_dosen;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.qr_sessions;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.pengumuman;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.jadwal_kuliah;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.hari_libur;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.pengajuan_izin;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.app_config;
exception when duplicate_object then null;
end $$;

-- ----------------------------------------------------------------------------
-- 6. SEED DATA AWAL (AMAN & IDEMPOTEN)
-- ----------------------------------------------------------------------------

insert into public.app_config (key, value, description) values
  ('jam_masuk_mulai', '06:00', 'Waktu absen datang dibuka'),
  ('jam_masuk_akhir', '08:00', 'Batas waktu terlambat'),
  ('jam_pulang_mulai', '15:00', 'Waktu absen pulang dibuka'),
  ('jam_pulang_akhir', '21:00', 'Batas akhir absen pulang'),
  ('app_name', 'E-ABSENSI KAMPUS', 'Nama Utama Aplikasi'),
  ('app_subtitle', 'UNIVERSITAS DIGITAL INDONESIA', 'Sub-judul / Nama Kampus'),
  ('app_logo', '', 'URL Logo Kampus'),
  ('app_bg', '', 'URL Background Login'),
  ('geolokasi_aktif', 'false', 'Aktifkan validasi radius lokasi geolokasi (true/false)'),
  ('geolokasi_lat', '', 'Latitude titik pusat lokasi presensi'),
  ('geolokasi_lng', '', 'Longitude titik pusat lokasi presensi'),
  ('geolokasi_radius_m', '100', 'Radius maksimal presensi dalam meter (default 100m)'),
  ('geolokasi_nama_lokasi', 'Kampus Utama', 'Nama titik lokasi presensi')
on conflict (key) do nothing;

insert into public.pengumuman (judul, isi, tipe_media, target_role, penulis)
select
  'Selamat Datang di Portal Presensi Akademik',
  'Pastikan selalu memindai QR Code sesuai jadwal mata kuliah dan kelas/angkatan Anda.',
  'teks',
  'semua',
  'Administrator Kampus'
where not exists (select 1 from public.pengumuman);

-- Akun Admin Default (Username: admin | Email: admin@kampus.ac.id | Password: AdminKampus2026!)
-- Segera ubah password setelah login pertama kali.
do $$
declare
  v_admin_id uuid;
  v_admin_email text := 'admin@kampus.ac.id';
  v_admin_pass text := 'AdminKampus2026!';
begin
  perform set_config('search_path', 'public, auth, extensions', true);

  select id into v_admin_id
  from auth.users
  where lower(email) = v_admin_email
  limit 1;

  if v_admin_id is null then
    v_admin_id := gen_random_uuid();

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_admin_id,
      'authenticated',
      'authenticated',
      v_admin_email,
      crypt(v_admin_pass, gen_salt('bf', 10)),
      now(),
      '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
      '{"username":"admin","nama":"Administrator Kampus","role":"admin"}'::jsonb,
      now(),
      now(),
      '',
      '',
      '',
      ''
    );
  else
    update auth.users
    set encrypted_password = crypt(v_admin_pass, gen_salt('bf', 10)),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        deleted_at = null,
        banned_until = null,
        confirmation_token = coalesce(confirmation_token, ''),
        email_change = coalesce(email_change, ''),
        email_change_token_new = coalesce(email_change_token_new, ''),
        recovery_token = coalesce(recovery_token, ''),
        raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
        raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"username":"admin","nama":"Administrator Kampus","role":"admin"}'::jsonb,
        updated_at = now()
    where id = v_admin_id;
  end if;

  if not exists (
    select 1 from auth.identities
    where user_id = v_admin_id and provider = 'email'
  ) then
    insert into auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    ) values (
      gen_random_uuid(),
      v_admin_id,
      v_admin_id::text,
      jsonb_build_object(
        'sub', v_admin_id::text,
        'email', v_admin_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      now(),
      now(),
      now()
    )
    on conflict do nothing;
  end if;

  update public.profiles
  set username = username || '_' || substr(replace(id::text, '-', ''), 1, 4)
  where lower(username) = 'admin' and id <> v_admin_id;

  insert into public.profiles (id, email, username, nim, nama, role, prodi, kelas_angkatan)
  values (v_admin_id, v_admin_email, 'admin', null, 'Administrator Kampus', 'admin', 'Administrasi Akademik', '')
  on conflict (id) do update set
    email = v_admin_email,
    role = 'admin',
    username = 'admin',
    nama = 'Administrator Kampus',
    updated_at = now();

  delete from public.staff_directory
  where lower(username) = 'admin' and profile_id is distinct from v_admin_id;

  insert into public.staff_directory (profile_id, username, email, nama, role, prodi)
  values (v_admin_id, 'admin', v_admin_email, 'Administrator Kampus', 'admin', 'Administrasi Akademik')
  on conflict (username) do update set
    profile_id = v_admin_id,
    email = v_admin_email,
    role = 'admin',
    updated_at = now();
end $$;

-- Backfill otomatis: buat baris profiles untuk akun auth.users yang sudah ada sebelumnya
insert into public.profiles (id, email, username, nim, nama, role, prodi, kelas_angkatan)
select
  u.id,
  lower(u.email),
  case
    when lower(coalesce(u.raw_app_meta_data->>'role', u.raw_user_meta_data->>'role', 'mahasiswa')) in ('admin', 'dosen', 'tendik')
    then coalesce(nullif(trim(u.raw_user_meta_data->>'username'), ''), split_part(lower(u.email), '@', 1)) || '_' || substr(replace(u.id::text, '-', ''), 1, 4)
    else null
  end,
  nullif(trim(coalesce(u.raw_user_meta_data->>'nim', '')), ''),
  coalesce(nullif(trim(u.raw_user_meta_data->>'nama'), ''), split_part(u.email, '@', 1)),
  case
    when lower(u.email) = 'admin@kampus.ac.id' or lower(coalesce(u.raw_app_meta_data->>'role', '')) = 'admin' then 'admin'
    when lower(coalesce(u.raw_user_meta_data->>'role', '')) in ('dosen', 'tendik', 'mahasiswa') then lower(u.raw_user_meta_data->>'role')
    else 'mahasiswa'
  end,
  coalesce(trim(u.raw_user_meta_data->>'prodi'), ''),
  coalesce(trim(u.raw_user_meta_data->>'kelas_angkatan'), '')
from auth.users u
where u.email is not null
  and not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

