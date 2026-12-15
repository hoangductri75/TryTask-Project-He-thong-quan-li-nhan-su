// Lấy vị trí thiết bị và tính khoảng cách tới văn phòng

export type Position = { lat: number; lng: number; accuracy: number };

export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export class GeoError extends Error {
  kind: 'denied' | 'unavailable' | 'timeout' | 'unsupported';
  constructor(kind: 'denied' | 'unavailable' | 'timeout' | 'unsupported') {
    super(kind);
    this.kind = kind;
  }
}

export function geoErrorText(err: unknown): string {
  if (!(err instanceof GeoError)) return 'Không lấy được vị trí của thiết bị.';
  switch (err.kind) {
    case 'denied':
      return 'Trình duyệt chưa được phép dùng vị trí. Hãy bấm biểu tượng ổ khóa cạnh địa chỉ trang, chọn Vị trí rồi Cho phép (iPhone: Cài đặt → Safari → Vị trí).';
    case 'timeout':
      return 'Lấy vị trí quá lâu. Hãy ra nơi thoáng hơn, bật GPS rồi thử lại.';
    case 'unsupported':
      return 'Thiết bị này không hỗ trợ định vị.';
    default:
      return 'Không xác định được vị trí. Hãy bật GPS (Dịch vụ vị trí) rồi thử lại.';
  }
}

export function getPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new GeoError('unsupported'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new GeoError(e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}
