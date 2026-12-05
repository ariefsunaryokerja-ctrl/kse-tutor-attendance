export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function getCurrentGpsPosition(): Promise<GpsReading> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Browser Anda tidak mendukung fitur GPS/Lokasi."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp,
        });
      },
      (error) => {
        switch (error.code) {
          case error.PERMISSION_DENIED:
            reject(
              new Error(
                "Izin lokasi ditolak. Buka Pengaturan Browser / Pengaturan HP -> Izin Situs -> Aktifkan Lokasi untuk KSE Tutor Attendance."
              )
            );
            break;
          case error.POSITION_UNAVAILABLE:
            reject(
              new Error(
                "Sinyal GPS tidak tersedia. Pastikan GPS/Layanan Lokasi di HP Anda dalam keadaan aktif."
              )
            );
            break;
          case error.TIMEOUT:
            reject(
              new Error(
                "Waktu pencarian GPS habis. Coba bergerak sedikit ke dekat jendela/area terbuka lalu tekan muat ulang GPS."
              )
            );
            break;
          default:
            reject(new Error("Gagal mendapatkan koordinat GPS."));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  });
}