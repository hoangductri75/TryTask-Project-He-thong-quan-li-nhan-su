import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Props = {
  lat: number;
  lng: number;
  radiusM: number;
  onPick: (lat: number, lng: number) => void;
};

// Bản đồ OpenStreetMap (miễn phí). Bấm vào bản đồ hoặc kéo chấm xanh để chọn vị trí văn phòng.
export default function OfficeMap({ lat, lng, radiusM, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const dotRef = useRef<L.CircleMarker | null>(null);
  const areaRef = useRef<L.Circle | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    if (!box.current || mapRef.current) return;
    const map = L.map(box.current).setView([lat, lng], 17);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(map);
    dotRef.current = L.circleMarker([lat, lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#1d4ed8', fillOpacity: 1 }).addTo(map);
    areaRef.current = L.circle([lat, lng], { radius: radiusM, color: '#1d4ed8', weight: 1, fillOpacity: 0.12 }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => pickRef.current(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    dotRef.current?.setLatLng([lat, lng]);
    areaRef.current?.setLatLng([lat, lng]);
    areaRef.current?.setRadius(radiusM);
    map.panTo([lat, lng]);
  }, [lat, lng, radiusM]);

  return <div ref={box} className="office-map" />;
}
