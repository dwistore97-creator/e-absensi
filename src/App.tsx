import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import {
  checkHasAnyAdmin,
  claimInitialAdmin,
  DEFAULT_CONFIG,
  fetchAppConfig,
  fetchCurrentProfile,
  fetchPengumumanList,
  normalizePengumumanRow,
  runAutoQrScheduler,
  signOutAccount,
} from './lib/attendanceService';
import { supabase } from './lib/supabase';
import type {
  ActiveView,
  AppConfig,
  InAppNotification,
  JadwalRecord,
  UserProfile,
  UserRole,
} from './types';
import { Avatar } from './components/Avatar';
import { ConfirmModal } from './components/ConfirmModal';
import { NotificationBell, UrgentAnnouncementBanner } from './components/NotificationCenter';
import { LoginPage } from './components/LoginPage';
import { PanduanDeployView } from './components/PanduanDeployView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { DosenDashboardView } from './components/DosenDashboardView';
import { MahasiswaDashboardView } from './components/MahasiswaDashboardView';
import { BuatQrView } from './components/BuatQrView';
import { AbsensiManualView } from './components/AbsensiManualView';
import { MahasiswaScannerView } from './components/MahasiswaScannerView';
import { StaffScannerView } from './components/StaffScannerView';
import { KtmView } from './components/KtmView';
import { DataMahasiswaView } from './components/DataMahasiswaView';
import { DataStaffView } from './components/DataStaffView';
import { JadwalKuliahView } from './components/JadwalKuliahView';
import { MonitoringView } from './components/MonitoringView';
import { MonitoringDosenView } from './components/MonitoringDosenView';
import { AbsensiDosenView } from './components/AbsensiDosenView';
import { LaporanView } from './components/LaporanView';
import { PengumumanView } from './components/PengumumanView';
import { PersetujuanIzinView } from './components/PersetujuanIzinView';
import { PengaturanView } from './components/PengaturanView';

interface MenuItem {
  id: ActiveView;
  label: string;
}

function getMenuForRole(role: UserRole): MenuItem[] {
  if (role === 'admin') {
    return [
      { id: 'admin-dashboard', label: 'Dashboard Admin' },
      { id: 'buat-qr', label: 'Buat QR Absensi' },
      { id: 'absensi-manual', label: 'Absensi Manual' },
      { id: 'scan-mahasiswa-qr', label: 'Scan QR Mahasiswa' },
      { id: 'jadwal-kuliah', label: 'Jadwal Mata Kuliah' },
      { id: 'data-mahasiswa', label: 'Data Mahasiswa' },
      { id: 'data-staff', label: 'Data Dosen & Tendik' },
      { id: 'monitoring', label: 'Monitoring Mahasiswa' },
      { id: 'monitoring-dosen', label: 'Monitoring Dosen & Tendik' },
      { id: 'rekap-absensi', label: 'Laporan & Rekap' },
      { id: 'persetujuan-izin', label: 'Persetujuan Izin & Sakit' },
      { id: 'pengumuman', label: 'Pengumuman & Info' },
      { id: 'kelola-absen', label: 'Pengaturan & API Supabase' },
      { id: 'panduan-deploy', label: 'Panduan Supabase & Vercel' },
    ];
  }
  if (role === 'dosen' || role === 'tendik') {
    return [
      { id: 'dosen-dashboard', label: `Dashboard ${role === 'tendik' ? 'Tendik' : 'Dosen'}` },
      { id: 'absensi-dosen', label: 'Absensi Saya (GPS)' },
      { id: 'buat-qr', label: 'Buat QR Absensi' },
      { id: 'absensi-manual', label: 'Absensi Manual' },
      { id: 'scan-mahasiswa-qr', label: 'Scan QR Mahasiswa' },
      { id: 'monitoring', label: 'Monitoring Mahasiswa' },
      { id: 'rekap-absensi', label: 'Laporan & Rekap' },
      { id: 'pengumuman', label: 'Pengumuman & Info' },
    ];
  }
  return [
    { id: 'mahasiswa-dashboard', label: 'Dashboard Mahasiswa' },
    { id: 'mahasiswa-scanner', label: 'Scan QR Absensi' },
    { id: 'kartu-mahasiswa', label: 'Kartu Mahasiswa (KTM)' },
  ];
}

function getDefaultView(role: UserRole): ActiveView {
  if (role === 'admin') return 'admin-dashboard';
  if (role === 'mahasiswa') return 'mahasiswa-dashboard';
  return 'dosen-dashboard';
}

export default function App() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);

  const [activeView, setActiveView] = useState<ActiveView>('admin-dashboard');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [prefilledSchedule, setPrefilledSchedule] = useState<JadwalRecord | null>(null);
  const [canClaimAdmin, setCanClaimAdmin] = useState(false);
  const [claimingAdmin, setClaimingAdmin] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const seenNotifKeysRef = useRef<Set<string>>(new Set());

  // Toast
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Load saved notifications for active user
  useEffect(() => {
    seenNotifKeysRef.current.clear();
    if (!user) {
      setNotifications([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`eabsensi_notif_${user.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((n: InAppNotification) => {
            if (n.dedupeKey) seenNotifKeysRef.current.add(n.dedupeKey);
          });
          setNotifications(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setNotifications([]);
  }, [user]);

  const persistNotifications = useCallback(
    (uid: string | undefined, next: InAppNotification[]) => {
      if (!uid) return;
      try {
        localStorage.setItem(`eabsensi_notif_${uid}`, JSON.stringify(next.slice(0, 40)));
      } catch {
        // ignore storage quota errors
      }
    },
    []
  );

  const pushNotification = useCallback(
    (
      item: Omit<InAppNotification, 'id' | 'timestamp' | 'read'> & { timestamp?: string },
      toastNotify = true
    ) => {
      if (item.dedupeKey) {
        if (seenNotifKeysRef.current.has(item.dedupeKey)) {
          return;
        }
        seenNotifKeysRef.current.add(item.dedupeKey);
      }

      const ts =
        item.timestamp ||
        new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date()) + ' WIB';

      const created: InAppNotification = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        dedupeKey: item.dedupeKey,
        type: item.type,
        title: item.title,
        message: item.message,
        timestamp: ts,
        read: false,
        targetView: item.targetView,
      };

      setNotifications((prev) => {
        const next = [created, ...prev].slice(0, 40);
        persistNotifications(user?.id, next);
        return next;
      });

      if (toastNotify) {
        showToast('success', `${item.title}: ${item.message}`);
      }
    },
    [persistNotifications, showToast, user?.id]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        persistNotifications(user?.id, next);
        return next;
      });
    },
    [persistNotifications, user?.id]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      persistNotifications(user?.id, next);
      return next;
    });
  }, [persistNotifications, user?.id]);

  const clearAllNotifications = useCallback(() => {
    seenNotifKeysRef.current.clear();
    setNotifications([]);
    persistNotifications(user?.id, []);
  }, [persistNotifications, user?.id]);

  // Confirm Modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const requestConfirm = useCallback(
    (title: string, message: string, onConfirm: () => void) => {
      setConfirmState({ open: true, title, message, onConfirm });
    },
    []
  );

  // Apply document title
  useEffect(() => {
    document.title = config.app_name || 'E-Absensi Kampus';
  }, [config.app_name]);

  // In-app notification sync & realtime subscriptions (attendance + urgent announcements)
  useEffect(() => {
    if (!user || !supabase) return;

    const roleTarget =
      user.role === 'mahasiswa' ? 'mahasiswa' : user.role === 'admin' ? '' : 'dosen';

    // Hydrate unread urgent announcements on login
    fetchPengumumanList(roleTarget)
      .then((list) => {
        const urgentList = list.filter((p) => p.prioritas === 'mendesak').slice(0, 5);
        for (const p of urgentList) {
          pushNotification(
            {
              dedupeKey: `urgent-${p.id}`,
              type: 'urgent',
              title: p.judul,
              message: `${p.isi.slice(0, 140)}${p.isi.length > 140 ? '…' : ''} — ${p.penulis}`,
              timestamp: p.tanggal,
              targetView: user.role === 'mahasiswa' ? 'mahasiswa-dashboard' : 'pengumuman',
            },
            false
          );
        }
      })
      .catch(() => {});

    const studentNim = user.nim || user.username;
    const channel = supabase
      .channel(`inapp-notif-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pengumuman' }, (payload) => {
        if (payload.eventType === 'DELETE') return;
        const row = payload.new as {
          id: string;
          judul: string;
          isi: string;
          tipe_media: 'teks' | 'gambar' | 'video';
          media_url?: string;
          target_role: 'semua' | 'mahasiswa' | 'dosen';
          prioritas?: string;
          tanggal: string;
          penulis?: string;
        };
        const item = normalizePengumumanRow(row);
        const matchesRole =
          user.role === 'admin' ||
          item.targetRole === 'semua' ||
          (user.role === 'mahasiswa' && item.targetRole === 'mahasiswa') ||
          ((user.role === 'dosen' || user.role === 'tendik') && item.targetRole === 'dosen');
        if (!matchesRole) return;

        const isUrgent = item.prioritas === 'mendesak';
        pushNotification(
          {
            dedupeKey: `${isUrgent ? 'urgent' : 'info'}-${item.id}-${payload.eventType}`,
            type: isUrgent ? 'urgent' : 'info',
            title: isUrgent ? `Mendesak: ${item.judul}` : `Pengumuman Baru: ${item.judul}`,
            message: `${item.isi.slice(0, 140)}${item.isi.length > 140 ? '…' : ''} — ${item.penulis}`,
            targetView: user.role === 'mahasiswa' ? 'mahasiswa-dashboard' : 'pengumuman',
          },
          true
        );
      });

    if (user.role === 'mahasiswa' && studentNim) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'absensi' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const row = payload.new as {
            id?: string;
            nim?: string;
            tanggal?: string;
            mata_kuliah?: string;
            jam_datang?: string;
            jam_pulang?: string;
            status?: string;
            pembuat_sesi_qr?: string;
          };
          if (!row?.nim || row.nim.toLowerCase() !== studentNim.toLowerCase()) return;

          const isPulang = Boolean(row.jam_pulang && row.jam_pulang !== '-');
          const timeUsed = isPulang ? row.jam_pulang : row.jam_datang;
          pushNotification(
            {
              dedupeKey: `abs-${row.tanggal}-${row.mata_kuliah}-${row.status}-${isPulang ? 'pulang' : 'masuk'}-${timeUsed}`,
              type: 'attendance',
              title: isPulang
                ? `Presensi Pulang Terekam — ${row.mata_kuliah || 'Perkuliahan'}`
                : `Presensi Berhasil Terekam — ${row.mata_kuliah || 'Perkuliahan'}`,
              message: `Status: ${row.status || 'Hadir'} · Jam: ${timeUsed || '-'} WIB (${row.pembuat_sesi_qr || 'Sistem Absensi'})`,
              targetView: 'mahasiswa-dashboard',
            },
            true
          );
        }
      );

      channel.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'pengajuan_izin' },
        (payload) => {
          const row = payload.new as {
            id?: string;
            nim?: string;
            jenis?: string;
            tanggal?: string;
            status?: string;
            catatan_admin?: string;
          };
          if (!row?.nim || row.nim.toLowerCase() !== studentNim.toLowerCase()) return;
          if (row.status !== 'Disetujui' && row.status !== 'Ditolak') return;
          pushNotification(
            {
              dedupeKey: `izin-${row.id}-${row.status}`,
              type: row.status === 'Disetujui' ? 'attendance' : 'urgent',
              title: `Pengajuan ${row.jenis || 'Izin'} ${row.status} — ${row.tanggal || ''}`,
              message: row.catatan_admin
                ? `Catatan Admin: ${row.catatan_admin}`
                : `Status pengajuan Anda telah diperbarui oleh Admin menjadi ${row.status}.`,
              targetView: 'mahasiswa-dashboard',
            },
            true
          );
        }
      );
    }

    channel.subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [user, pushNotification]);

  // Automatic QR session scheduler for Admin & Staff (runs on login, schedule change, and every 30s)
  useEffect(() => {
    if (!user || !supabase || user.role === 'mahasiswa') return;

    let cancelled = false;
    const executeCheck = async () => {
      try {
        const res = await runAutoQrScheduler(user);
        if (cancelled || res.created.length === 0) return;
        for (const s of res.created) {
          pushNotification(
            {
              dedupeKey: `autoqr-${s.qrToken}`,
              type: 'info',
              title: `Sesi QR Otomatis Aktif — ${s.mataKuliah}`,
              message: `Kelas ${s.kelasAngkatanTarget || 'Semua Kelas'} (${s.jamDatang}–${s.jamPulang} WIB) berlaku s/d ${s.expiresAtDisplay} WIB.`,
              targetView: 'buat-qr',
            },
            true
          );
        }
      } catch {
        // silent background check
      }
    };

    executeCheck();
    const timer = window.setInterval(executeCheck, 30000);
    const channel = supabase
      .channel(`auto-qr-sched-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jadwal_kuliah' }, () => {
        executeCheck();
      })
      .subscribe();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      supabase?.removeChannel(channel);
    };
  }, [user, pushNotification]);

  // Bootstrap config & auth session
  useEffect(() => {
    let mounted = true;
    fetchAppConfig().then((cfg) => {
      if (mounted) setConfig(cfg);
    });

    if (!supabase) {
      setBooting(false);
      return;
    }

    const configChannel = supabase
      .channel('app-config-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_config' }, () => {
        fetchAppConfig()
          .then((cfg) => {
            if (mounted) setConfig(cfg);
          })
          .catch(() => {});
      })
      .subscribe();

    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (!mounted) return;
        if (session?.user) {
          const prof = await fetchCurrentProfile(session.user.id);
          if (mounted && prof) {
            setUser(prof);
            setActiveView(getDefaultView(prof.role));
            if (prof.role !== 'admin') {
              const hasAdmin = await checkHasAnyAdmin();
              if (mounted) setCanClaimAdmin(!hasAdmin);
            }
          }
        }
      })
      .finally(() => {
        if (mounted) setBooting(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setUser(null);
        setCanClaimAdmin(false);
        return;
      }
      if (event === 'SIGNED_IN') {
        const prof = await fetchCurrentProfile(session.user.id);
        if (mounted && prof) {
          setUser(prof);
          setActiveView(getDefaultView(prof.role));
          if (prof.role !== 'admin') {
            const hasAdmin = await checkHasAnyAdmin();
            if (mounted) setCanClaimAdmin(!hasAdmin);
          }
        }
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      supabase?.removeChannel(configChannel);
    };
  }, []);

  const handleLoginSuccess = async (profile: UserProfile) => {
    setUser(profile);
    setActiveView(getDefaultView(profile.role));
    if (profile.role !== 'admin') {
      const hasAdmin = await checkHasAnyAdmin();
      setCanClaimAdmin(!hasAdmin);
    } else {
      setCanClaimAdmin(false);
    }
  };

  const handleClaimAdmin = async () => {
    setClaimingAdmin(true);
    try {
      const msg = await claimInitialAdmin();
      const updated = await fetchCurrentProfile(user?.id);
      if (updated) {
        setUser(updated);
        setActiveView('admin-dashboard');
      }
      setCanClaimAdmin(false);
      showToast('success', msg);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menetapkan Admin.');
    } finally {
      setClaimingAdmin(false);
    }
  };

  const handleLogout = async () => {
    await signOutAccount();
    setUser(null);
    setMobileSidebarOpen(false);
    setCanClaimAdmin(false);
  };

  const navigateTo = useCallback((view: ActiveView, prefill?: JadwalRecord) => {
    setPrefilledSchedule(prefill || null);
    setActiveView(view);
    setMobileSidebarOpen(false);
  }, []);

  const clearPrefill = useCallback(() => {
    setPrefilledSchedule(null);
  }, []);

  const toastElement = toast && (
    <div className="fixed top-4 right-4 z-[90] max-w-sm">
      <div
        className={`${
          toast.type === 'error' ? 'bg-rose-600' : 'bg-slate-900'
        } text-white px-4 py-3 rounded-xl shadow-xl text-xs font-semibold flex items-center justify-between gap-3`}
      >
        <span>{toast.msg}</span>
        <button
          type="button"
          onClick={() => setToast(null)}
          className="opacity-75 hover:opacity-100"
        >
          ✕
        </button>
      </div>
    </div>
  );

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 text-xs text-slate-300">
        Memuat Portal E-Absensi Kampus...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {toastElement}
        <LoginPage
          config={config}
          onLoginSuccess={handleLoginSuccess}
        />
      </>
    );
  }

  const menu = getMenuForRole(user.role);

  return (
    <div className="min-h-screen bg-slate-50">
      {toastElement}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
        onConfirm={() => {
          const cb = confirmState.onConfirm;
          setConfirmState((prev) => ({ ...prev, open: false }));
          cb();
        }}
      />

      {/* Mobile Top Bar */}
      <div className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Buka Menu"
            className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">{config.app_name}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {user.nama} ({user.role})
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <NotificationBell
            notifications={notifications}
            onMarkRead={markNotificationRead}
            onMarkAllRead={markAllNotificationsRead}
            onClearAll={clearAllNotifications}
            onNavigate={navigateTo}
          />
          <Avatar fotoUrl={user.foto} name={user.nama} sizeClass="w-8 h-8" />
        </div>
      </div>

      {/* Mobile Backdrop */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 no-print"
        />
      )}

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-screen w-64 bg-slate-900 text-slate-200 flex flex-col justify-between transition-transform duration-200 ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } no-print`}
        >
          <div className="overflow-y-auto">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{config.app_name}</div>
                <div className="text-[11px] text-slate-400 truncate">{config.app_subtitle}</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-4 border-b border-slate-800 flex items-center gap-3">
              <Avatar fotoUrl={user.foto} name={user.nama} sizeClass="w-10 h-10" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{user.nama}</div>
                <div className="text-[11px] text-indigo-300 truncate uppercase">
                  {user.role}
                  {user.kelasAngkatan
                    ? ` · ${user.kelasAngkatan}`
                    : user.prodi
                    ? ` · ${user.prodi}`
                    : ''}
                </div>
              </div>
            </div>

            <nav className="p-3 space-y-1">
              {menu.map((m) => {
                const active = activeView === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => navigateTo(m.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-3 border-t border-slate-800">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 px-3 bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-xs font-semibold rounded-xl transition-colors text-left flex items-center justify-between"
            >
              <span>Keluar Akun</span>
              <span>→</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-7">
          <div className="max-w-6xl mx-auto space-y-5">
            {/* Desktop Notification Bar */}
            <div className="hidden lg:flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-2.5 no-print">
              <div className="text-xs font-semibold text-slate-600">
                {menu.find((m) => m.id === activeView)?.label || 'Portal Presensi'}
              </div>
              <NotificationBell
                notifications={notifications}
                onMarkRead={markNotificationRead}
                onMarkAllRead={markAllNotificationsRead}
                onClearAll={clearAllNotifications}
                onNavigate={navigateTo}
              />
            </div>

            <UrgentAnnouncementBanner
              urgentNotifications={notifications.filter((n) => n.type === 'urgent' && !n.read)}
              onDismiss={markNotificationRead}
              onOpenTarget={(view, id) => {
                markNotificationRead(id);
                navigateTo(view);
              }}
            />

            {canClaimAdmin && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-indigo-950">
                  <div className="font-bold">Setup Pertama: Belum Ada Administrator</div>
                  <p className="text-indigo-800 mt-0.5">
                    Sistem mendeteksi belum ada akun Administrator di database. Jika Anda pengelola
                    sistem, tetapkan akun ini sebagai Admin Utama.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={claimingAdmin}
                  onClick={handleClaimAdmin}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  {claimingAdmin ? 'Memproses...' : 'Tetapkan Sebagai Admin Utama'}
                </button>
              </div>
            )}

            {activeView === 'admin-dashboard' && (
              <AdminDashboardView onNavigate={navigateTo} onShowToast={showToast} />
            )}
            {activeView === 'dosen-dashboard' && (
              <DosenDashboardView user={user} onNavigate={navigateTo} onShowToast={showToast} />
            )}
            {activeView === 'mahasiswa-dashboard' && (
              <MahasiswaDashboardView
                user={user}
                onNavigate={navigateTo}
                onShowToast={showToast}
              />
            )}
            {activeView === 'buat-qr' && (
              <BuatQrView
                user={user}
                config={config}
                prefilledSchedule={prefilledSchedule}
                onClearPrefill={clearPrefill}
                onShowToast={showToast}
              />
            )}
            {activeView === 'absensi-manual' && user.role !== 'mahasiswa' && (
              <AbsensiManualView
                user={user}
                prefilledSchedule={prefilledSchedule}
                onClearPrefill={clearPrefill}
                onShowToast={showToast}
              />
            )}
            {activeView === 'mahasiswa-scanner' && (
              <MahasiswaScannerView
                config={config}
                onShowToast={showToast}
                onAttendanceSuccess={(info) => {
                  const todayYmd = new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Asia/Jakarta',
                  }).format(new Date());
                  pushNotification(
                    {
                      dedupeKey: `abs-${todayYmd}-${info.sesi || 'Umum'}-Hadir-${info.type === 'pulang' ? 'pulang' : 'masuk'}-${info.jam || ''}`,
                      type: 'attendance',
                      title: `Presensi Berhasil Terekam — ${info.sesi || 'Perkuliahan'}`,
                      message: `${info.message} · Jam: ${info.jam || '-'} WIB`,
                      targetView: 'mahasiswa-dashboard',
                    },
                    false
                  );
                }}
              />
            )}
            {activeView === 'scan-mahasiswa-qr' && (
              <StaffScannerView user={user} config={config} onShowToast={showToast} />
            )}
            {activeView === 'kartu-mahasiswa' && (
              <KtmView user={user} config={config} onShowToast={showToast} />
            )}
            {activeView === 'data-mahasiswa' && (
              <DataMahasiswaView
                config={config}
                onRequestConfirm={requestConfirm}
                onShowToast={showToast}
              />
            )}
            {activeView === 'data-staff' && (
              <DataStaffView onRequestConfirm={requestConfirm} onShowToast={showToast} />
            )}
            {activeView === 'jadwal-kuliah' && (
              <JadwalKuliahView
                user={user}
                onJumpToQr={navigateTo}
                onRequestConfirm={requestConfirm}
                onShowToast={showToast}
              />
            )}
            {activeView === 'monitoring' && <MonitoringView onShowToast={showToast} />}
            {activeView === 'monitoring-dosen' && (
              <MonitoringDosenView onShowToast={showToast} />
            )}
            {activeView === 'absensi-dosen' && (
              <AbsensiDosenView user={user} config={config} onShowToast={showToast} />
            )}
            {activeView === 'rekap-absensi' && (
              <LaporanView user={user} config={config} onShowToast={showToast} />
            )}
            {activeView === 'persetujuan-izin' && user.role === 'admin' && (
              <PersetujuanIzinView user={user} onShowToast={showToast} />
            )}
            {activeView === 'pengumuman' && user.role !== 'mahasiswa' && (
              <PengumumanView
                user={user}
                onRequestConfirm={requestConfirm}
                onShowToast={showToast}
              />
            )}
            {activeView === 'kelola-absen' && user.role === 'admin' && (
              <PengaturanView
                config={config}
                onConfigUpdated={setConfig}
                onShowToast={showToast}
              />
            )}
            {activeView === 'panduan-deploy' && user.role === 'admin' && (
              <PanduanDeployView onShowToast={showToast} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
