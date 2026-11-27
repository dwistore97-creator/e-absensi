import { useState } from 'react';
import { isSafeMediaUrl } from '../lib/supabase';

interface AvatarProps {
  fotoUrl?: string;
  name: string;
  sizeClass?: string;
}

function getInitials(name: string): string {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

export function Avatar({ fotoUrl, name, sizeClass = 'w-10 h-10' }: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const safeUrl = fotoUrl && isSafeMediaUrl(fotoUrl) ? fotoUrl.trim() : '';
  const initials = getInitials(name);

  if (safeUrl && !imgError) {
    return (
      <div
        className={`${sizeClass} rounded-xl overflow-hidden bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 border border-slate-200`}
      >
        <img
          src={safeUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 border border-indigo-200`}
    >
      {initials}
    </div>
  );
}
