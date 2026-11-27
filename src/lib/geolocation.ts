import type { AppConfig } from '../types';

export interface ParsedGeolocationConfig {
  enabled: boolean;
  targetLat: number | null;
  targetLng: number | null;
  radiusMeters: number;
  locationName: string;
  isTargetValid: boolean;
}

export interface GeolocationValidationResult {
  allowed: boolean;
  distanceMeters: number | null;
  radiusMeters: number;
  message: string;
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusMeters = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusMeters * c;
}

export function parseCoordinateValue(raw: string): number | null {
  const trimmed = String(raw || '').trim().replace(',', '.');
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return num;
}

export function parseGeolocationConfig(config: AppConfig): ParsedGeolocationConfig {
  const lat = parseCoordinateValue(config.geolokasi_lat);
  const lng = parseCoordinateValue(config.geolokasi_lng);
  const isTargetValid =
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  const rawRadius = Number(config.geolokasi_radius_m);
  const radiusMeters =
    Number.isFinite(rawRadius) && rawRadius >= 10 ? Math.round(rawRadius) : 100;

  return {
    enabled: Boolean(config.geolokasi_aktif),
    targetLat: isTargetValid ? lat : null,
    targetLng: isTargetValid ? lng : null,
    radiusMeters,
    locationName: (config.geolokasi_nama_lokasi || 'Titik Lokasi Kampus').trim(),
    isTargetValid,
  };
}

export function validateGeolocationRadius(
  userLat: number | null | undefined,
  userLng: number | null | undefined,
  config: AppConfig
): GeolocationValidationResult {
  const parsed = parseGeolocationConfig(config);

  if (!parsed.enabled) {
    return {
      allowed: true,
      distanceMeters: null,
      radiusMeters: parsed.radiusMeters,
      message: 'Validasi lokasi geolokasi sedang dinonaktifkan oleh Admin.',
    };
  }

  if (!parsed.isTargetValid || parsed.targetLat === null || parsed.targetLng === null) {
    return {
      allowed: false,
      distanceMeters: null,
      radiusMeters: parsed.radiusMeters,
      message:
        'Fitur geolokasi aktif, namun koordinat titik pusat belum ditentukan oleh Admin.',
    };
  }

  if (
    userLat === null ||
    userLat === undefined ||
    userLng === null ||
    userLng === undefined ||
    !Number.isFinite(userLat) ||
    !Number.isFinite(userLng)
  ) {
    return {
      allowed: false,
      distanceMeters: null,
      radiusMeters: parsed.radiusMeters,
      message:
        'Lokasi GPS perangkat belum terdeteksi. Aktifkan izin lokasi/GPS browser untuk melanjutkan presensi.',
    };
  }

  const distanceMeters = Math.round(
    calculateDistanceMeters(userLat, userLng, parsed.targetLat, parsed.targetLng)
  );

  if (distanceMeters > parsed.radiusMeters) {
    return {
      allowed: false,
      distanceMeters,
      radiusMeters: parsed.radiusMeters,
      message: `Presensi ditolak! Posisi Anda berjarak ${distanceMeters} meter dari ${parsed.locationName} (maksimal ${parsed.radiusMeters} meter).`,
    };
  }

  return {
    allowed: true,
    distanceMeters,
    radiusMeters: parsed.radiusMeters,
    message: `Dalam jangkauan lokasi: ${distanceMeters} meter dari ${parsed.locationName} (batas ${parsed.radiusMeters} m).`,
  };
}

export function getCurrentBrowserPosition(): Promise<{
  lat: number;
  lng: number;
  accuracy: number;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Perangkat atau browser ini tidak mendukung fitur geolokasi GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Izin akses lokasi GPS ditolak. Aktifkan izin lokasi di browser agar dapat mendeteksi posisi Anda.'
            )
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(
            new Error('Waktu deteksi GPS habis. Pastikan sinyal lokasi aktif lalu coba lagi.')
          );
          return;
        }
        reject(new Error('Gagal mendeteksi lokasi GPS perangkat Anda.'));
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 5000,
      }
    );
  });
}
