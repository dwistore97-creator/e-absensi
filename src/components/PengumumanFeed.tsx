import type { PengumumanRecord } from '../types';
import { isSafeMediaUrl } from '../lib/supabase';

export function PengumumanMedia({ item }: { item: PengumumanRecord }) {
  const url = String(item.mediaUrl || '').trim();
  if (!url || item.tipeMedia === 'teks' || !isSafeMediaUrl(url)) return null;

  if (item.tipeMedia === 'gambar') {
    return (
      <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-72 flex items-center justify-center">
        <img
          src={url}
          alt={item.judul}
          referrerPolicy="no-referrer"
          className="w-full max-h-72 object-cover"
        />
      </div>
    );
  }

  if (item.tipeMedia === 'video') {
    const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (ytMatch) {
      return (
        <div className="mt-3 aspect-video rounded-xl overflow-hidden border border-slate-200 bg-black">
          <iframe
            src={`https://www.youtube.com/embed/${ytMatch[1]}`}
            title={item.judul}
            className="w-full h-full"
            allowFullScreen
          />
        </div>
      );
    }
    const gdMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (gdMatch) {
      return (
        <div className="mt-3 aspect-video rounded-xl overflow-hidden border border-slate-200 bg-black">
          <iframe
            src={`https://drive.google.com/file/d/${gdMatch[1]}/preview`}
            title={item.judul}
            className="w-full h-full"
            allowFullScreen
          />
        </div>
      );
    }
    return (
      <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 bg-black">
        <video src={url} controls className="w-full max-h-72" />
      </div>
    );
  }

  return null;
}

export function PengumumanFeed({ list }: { list: PengumumanRecord[] }) {
  if (!list || list.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5 text-xs text-slate-500">
        Belum ada pengumuman terbaru.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {list.map((item) => {
        const isUrgent = item.prioritas === 'mendesak';
        return (
          <div
            key={item.id}
            className={`rounded-2xl p-4 sm:p-5 border ${
              isUrgent ? 'bg-rose-50/40 border-rose-300' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 mb-1.5">
              <div className="flex items-center gap-2">
                {isUrgent && (
                  <span className="font-bold uppercase tracking-wide text-rose-700">
                    Mendesak ·
                  </span>
                )}
                <span className="font-semibold text-indigo-700">{item.penulis || 'Admin'}</span>
              </div>
              <span className="tabular-nums">{item.tanggal}</span>
            </div>
            <h4 className="text-sm font-bold text-slate-900">{item.judul}</h4>
            <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{item.isi}</p>
            <PengumumanMedia item={item} />
          </div>
        );
      })}
    </div>
  );
}
