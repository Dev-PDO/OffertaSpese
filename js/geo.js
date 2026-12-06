// Posizione utente: GPS del browser, con fallback su indirizzo (Nominatim/OSM).
const NOMINATIM = 'https://nominatim.openstreetmap.org';

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Geolocalizzazione non supportata'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    );
  });
}

export async function geocode(query) {
  const r = await fetch(`${NOMINATIM}/search?format=json&limit=1&countrycodes=it&q=${encodeURIComponent(query)}`);
  const [hit] = await r.json();
  if (!hit) throw new Error('Indirizzo non trovato');
  return { lat: +hit.lat, lon: +hit.lon, label: hit.display_name.split(',').slice(0, 2).join(',') };
}

export async function reverseLabel({ lat, lon }) {
  try {
    const r = await fetch(`${NOMINATIM}/reverse?format=json&zoom=14&lat=${lat}&lon=${lon}`);
    const j = await r.json();
    const a = j.address || {};
    return a.suburb || a.city || a.town || a.village || j.display_name?.split(',')[0] || '';
  } catch { return ''; }
}

export function distance(a, b) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
