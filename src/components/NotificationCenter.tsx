import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bell, CheckCheck, CheckCircle2, Info, Trash2, X } from 'lucide-react';
import type { ActiveView, InAppNotification } from '../types';

interface NotificationBellProps {
  notifications: InAppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onNavigate: (view: ActiveView) => void;
}

export function NotificationBell({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClearAll,
  onNavigate,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Buka Notifikasi"
        className="relative inline-flex items-center gap-2 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-indigo-600' : 'text-slate-600'}`} />
        <span className="hidden sm:inline">Notifikasi</span>
        {unreadCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-sm bg-white border border-slate-200 rounded-2xl shadow-2xl z-[80] overflow-hidden">
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
            <div className="text-xs font-bold">
              Notifikasi In-App ({unreadCount} belum dibaca)
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 text-indigo-300 hover:text-white font-semibold cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Tandai Dibaca
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  title="Bersihkan notifikasi"
                  className="text-slate-300 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada notifikasi terbaru. Notifikasi presensi dan pengumuman mendesak akan muncul
                secara otomatis di sini.
              </div>
            ) : (
              notifications.map((item) => {
                const iconEl =
                  item.type === 'attendance' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : item.type === 'urgent' ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  );

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onMarkRead(item.id);
                      if (item.targetView) {
                        onNavigate(item.targetView);
                        setOpen(false);
                      }
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      item.read
                        ? 'bg-white hover:bg-slate-50'
                        : item.type === 'urgent'
                        ? 'bg-rose-50/70 hover:bg-rose-50'
                        : 'bg-indigo-50/50 hover:bg-indigo-50/80'
                    }`}
                  >
                    {iconEl}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 leading-snug">
                          {item.title}
                        </div>
                        {!item.read && (
                          <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed line-clamp-3">
                        {item.message}
                      </p>
                      <div className="text-[10px] font-mono text-slate-400 mt-1 tabular-nums">
                        {item.timestamp}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface UrgentBannerProps {
  urgentNotifications: InAppNotification[];
  onDismiss: (id: string) => void;
  onOpenTarget?: (view: ActiveView, id: string) => void;
}

export function UrgentAnnouncementBanner({
  urgentNotifications,
  onDismiss,
  onOpenTarget,
}: UrgentBannerProps) {
  if (urgentNotifications.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {urgentNotifications.slice(0, 2).map((u) => (
        <div
          key={u.id}
          role="alert"
          className="bg-rose-50 border border-rose-300 rounded-2xl p-4 flex items-start gap-3.5 shadow-sm"
        >
          <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold tracking-wider uppercase text-rose-700">
                Pengumuman Mendesak
              </span>
              <span className="text-[10px] font-mono text-rose-600 tabular-nums">{u.timestamp}</span>
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{u.title}</div>
            <p className="text-xs text-slate-700 mt-1 leading-relaxed">{u.message}</p>
            <div className="flex flex-wrap items-center gap-3 mt-2.5">
              {u.targetView && onOpenTarget && (
                <button
                  type="button"
                  onClick={() => onOpenTarget(u.targetView!, u.id)}
                  className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
                >
                  Lihat Detail Pengumuman →
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(u.id)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Tandai Sudah Dibaca
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(u.id)}
            aria-label="Tutup pemberitahuan"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
