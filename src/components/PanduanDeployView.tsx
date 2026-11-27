import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

interface PanduanDeployViewProps {
  onShowToast: (type: 'success' | 'error', msg: string) => void;
  onBackToLogin?: () => void;
}

const ENV_TEMPLATE = `VITE_SUPABASE_URL=https://kode-proyek-anda.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`;

const VERCEL_JSON = `{
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}`;

export function PanduanDeployView({ onShowToast, onBackToLogin }: PanduanDeployViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = (id: string, text: string) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      onShowToast('success', 'Teks berhasil disalin ke clipboard.');
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Panduan Konfigurasi Supabase, Variabel Lingkungan &amp; Deployment Vercel
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Dokumentasi lengkap menghubungkan database Supabase (Auth, RLS &amp; Realtime) serta deploy ke Vercel.
          </p>
        </div>
        {onBackToLogin && (
          <button
            type="button"
            onClick={onBackToLogin}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
          >
            Kembali ke Halaman Login
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <div className="font-bold text-slate-900">Status Koneksi Environment Saat Ini</div>
          <div className="text-slate-600 mt-0.5">
            {isSupabaseConfigured
              ? 'Variabel VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY telah terdeteksi.'
              : 'Variabel lingkungan Supabase belum terpasang di environment saat ini (.env / Vercel).'}
          </div>
        </div>
        <span
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${
            isSupabaseConfigured
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {isSupabaseConfigured ? 'Terhubung' : 'Menunggu Konfigurasi'}
        </span>
      </div>

      {/* Bagian 1: Konfigurasi Supabase */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            01. Konfigurasi Database &amp; Autentikasi Supabase
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Siapkan tabel PostgreSQL, Row Level Security (RLS), fungsi QR atomik, dan Supabase Realtime.
          </p>
        </div>

        <ol className="space-y-3 text-xs text-slate-700 leading-relaxed list-decimal pl-5">
          <li>
            Buka{' '}
            <a
              href="https://supabase.com/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-700 font-semibold hover:underline inline-flex items-center gap-1"
            >
              Supabase Dashboard <ExternalLink className="w-3 h-3" />
            </a>{' '}
            lalu klik <strong>New Project</strong>. Tentukan nama proyek (misal: <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">e-absensi-kampus</code>), password database yang kuat, dan pilih region terdekat (misal: Singapore).
          </li>
          <li>
            Setelah proyek aktif, buka menu <strong>SQL Editor</strong> → klik <strong>New Query</strong>. Salin seluruh isi file{' '}
            <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">supabase/schema.sql</code> dari repositori proyek ini, lalu klik <strong>Run</strong>.
          </li>
          <li>
            Pastikan skrip selesai tanpa error. Skrip tersebut otomatis membuat seluruh tabel, kebijakan RLS, RPC QR presensi, publikasi <strong>Supabase Realtime</strong>, serta akun <strong>Admin default</strong> (Username: <code className="font-mono bg-slate-100 px-1 rounded">admin</code>, Email: <code className="font-mono bg-slate-100 px-1 rounded">admin@kampus.ac.id</code>, Password: <code className="font-mono bg-slate-100 px-1 rounded">AdminKampus2026!</code> — segera ubah setelah login pertama).
          </li>
          <li>
            Buka menu <strong>Authentication → Providers → Email</strong>:
            <ul className="list-disc pl-5 mt-1 space-y-1 text-slate-600">
              <li>Pastikan <strong>Enable Email provider</strong> aktif.</li>
              <li>Untuk uji coba cepat di kampus, Anda dapat menonaktifkan sementara opsi <em>Confirm email</em> (atau biarkan aktif jika SMTP sudah dikonfigurasi).</li>
            </ul>
          </li>
          <li>
            Buka menu <strong>Authentication → URL Configuration</strong> dan isi:
            <ul className="list-disc pl-5 mt-1 space-y-1 text-slate-600">
              <li><strong>Site URL</strong>: URL domain Vercel Anda (misal: <code className="font-mono">https://absensi-kampus.vercel.app</code>).</li>
              <li><strong>Redirect URLs</strong>: Tambahkan <code className="font-mono">http://localhost:3000/**</code> dan <code className="font-mono">https://*.vercel.app/**</code>.</li>
            </ul>
          </li>
          <li>
            Untuk mendapatkan kredensial koneksi aplikasi, buka <strong>Project Settings → API</strong> lalu salin <strong>Project URL</strong> dan <strong>anon public key</strong>. <em>Jangan pernah mengekspos service_role key di kode frontend.</em> Admin juga dapat menguji serta menyimpan koneksi ini secara instan di menu <strong>Pengaturan &amp; API Supabase</strong>.
          </li>
          <li>
            Untuk <strong>koneksi langsung ke database PostgreSQL</strong> (misalnya via DBeaver, pgAdmin, atau <code className="font-mono">psql</code>), klik tombol <strong>Connect</strong> di bagian atas dashboard Supabase → pilih <strong>Session Pooler</strong> (port <code className="font-mono">5432</code>, mendukung IPv4) atau <strong>Direct Connection</strong> (<code className="font-mono">db.&lt;ref&gt;.supabase.co:5432</code>) dengan <strong>SSL Mode: require</strong>.
          </li>
        </ol>
      </section>

      {/* Bagian 2: Variabel Lingkungan */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              02. Pengaturan Variabel Lingkungan (.env &amp; Vercel)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Variabel berawalan <code className="font-mono">VITE_</code> akan disuntikkan ke aplikasi React saat proses build Vite.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('env', ENV_TEMPLATE)}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
          >
            {copiedId === 'env' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            Salin Template .env
          </button>
        </div>

        <pre className="p-4 bg-slate-900 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
          {ENV_TEMPLATE}
        </pre>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Nama Variabel</th>
                <th className="px-3 py-2.5">Sumber Nilai di Supabase</th>
                <th className="px-3 py-2.5">Keamanan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-3 py-2.5 font-mono font-semibold text-indigo-700">VITE_SUPABASE_URL</td>
                <td className="px-3 py-2.5">Project Settings → API → Project URL</td>
                <td className="px-3 py-2.5 text-slate-600">Publik (Aman untuk frontend)</td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-mono font-semibold text-indigo-700">VITE_SUPABASE_ANON_KEY</td>
                <td className="px-3 py-2.5">Project Settings → API → Project API keys (anon / public)</td>
                <td className="px-3 py-2.5 text-slate-600">Dilindungi Row Level Security (RLS)</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 space-y-1">
          <div className="font-bold text-slate-900">Pengaturan di Lokal vs Production:</div>
          <p>
            • <strong>Pengembangan Lokal</strong>: Duplikat <code className="font-mono">.env.example</code> menjadi <code className="font-mono">.env</code> lalu isi nilainya. File <code className="font-mono">.env</code> otomatis diabaikan oleh Git (<code className="font-mono">.gitignore</code>).
          </p>
          <p>
            • <strong>Production Vercel</strong>: Masukkan kedua variabel tersebut pada menu <strong>Settings → Environment Variables</strong> di dashboard proyek Vercel (centang Production, Preview, dan Development), lalu lakukan Redeploy.
          </p>
        </div>
      </section>

      {/* Bagian 3: Deployment ke Vercel */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              03. Cara Deployment Aplikasi ke Platform Vercel
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              File <code className="font-mono">vercel.json</code> sudah disertakan agar routing SPA berjalan mulus.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('vercel', VERCEL_JSON)}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
          >
            {copiedId === 'vercel' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            Salin vercel.json
          </button>
        </div>

        <ol className="space-y-3 text-xs text-slate-700 leading-relaxed list-decimal pl-5">
          <li>
            Unggah kode proyek ini ke repositori <strong>GitHub / GitLab / Bitbucket</strong> Anda. Pastikan file <code className="font-mono">.env</code> tidak ikut ter-commit.
          </li>
          <li>
            Masuk ke{' '}
            <a
              href="https://vercel.com/new"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-700 font-semibold hover:underline inline-flex items-center gap-1"
            >
              Vercel Dashboard <ExternalLink className="w-3 h-3" />
            </a>{' '}
            → klik <strong>Add New → Project</strong> → pilih repositori Anda.
          </li>
          <li>
            Pada konfigurasi Build &amp; Output:
            <ul className="list-disc pl-5 mt-1 space-y-1 text-slate-600">
              <li>Framework Preset: <strong>Vite</strong></li>
              <li>Build Command: <code className="font-mono">npm run build</code></li>
              <li>Output Directory: <code className="font-mono">dist</code></li>
            </ul>
          </li>
          <li>
            Buka bagian <strong>Environment Variables</strong> sebelum menekan Deploy, lalu tambahkan <code className="font-mono">VITE_SUPABASE_URL</code> dan <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>.
          </li>
          <li>
            Klik <strong>Deploy</strong>. Setelah selesai, buka URL Vercel Anda → daftar akun pertama melalui tab <strong>Aktivasi / Daftar Akun</strong> lalu klik tombol <strong>Tetapkan Sebagai Admin Utama</strong> (fitur bootstrap otomatis saat sistem belum memiliki Admin).
          </li>
        </ol>
      </section>
    </div>
  );
}
