// Supermercati vicini da OpenStreetMap (Overpass API, gratuita).
import { distance } from './geo.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cacheKey = (pos, radius) => `offertespesa.stores.${pos.lat.toFixed(2)}.${pos.lon.toFixed(2)}.${radius}`;

// Alias nome/brand OSM -> catena del catalogo prezzi.
const ALIASES = [
  ['eurospar', 'Despar'], ['interspar', 'Despar'], ['spar', 'Despar'], ['despar', 'Despar'],
  ['penny', 'Penny'], ['in\'s', 'Ins'], ['ins mercato', 'Ins'], ['md ', 'MD'], ['md discount', 'MD'],
  ['conad', 'Conad'], ['coop', 'Coop'], ['ipercoop', 'Coop'], ['esselunga', 'Esselunga'], ['lidl', 'Lidl'],
  ['eurospin', 'Eurospin'], ['carrefour', 'Carrefour'], ['pam', 'Pam'], ['panorama', 'Pam'],
  ['iper', 'Iper'], ['tigre', 'Tigre'], ['aldi', 'Aldi'], ['famila', 'Famila'], ['sigma', 'Sigma'],
  ['crai', 'Crai'], ['todis', 'Todis'],
];

export function chainOf(tags = {}) {
  const s = ` ${(tags.brand || '')} ${(tags.name || '')} `.toLowerCase() + ' ';
  for (const [k, chain] of ALIASES) if (s.includes(' ' + k)) return chain;
  return null;
}

async function queryOverpass(q) {
  // Prova ogni server, due tentativi ciascuno con attesa crescente (502/503/504/429 sono temporanei).
  let lastErr;
  for (const url of ENDPOINTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
        if (r.ok) {
          const text = await r.text();
          try { return JSON.parse(text).elements; }
          catch { lastErr = new Error('risposta non valida'); break; } // XML/HTML: server sbagliato, passa al successivo
        }
        lastErr = new Error('Overpass ' + r.status);
        if (![429, 500, 502, 503, 504].includes(r.status)) break;
      } catch (e) { lastErr = e; }
      await sleep(800 * (attempt + 1));
    }
  }
  throw lastErr || new Error('Overpass non disponibile');
}

export async function nearbyStores(pos, radius = 2000) {
  const q = `[out:json][timeout:25];nwr["shop"~"^(supermarket|discount)$"](around:${radius},${pos.lat},${pos.lon});out center tags;`;
  let elements;
  try {
    elements = await queryOverpass(q);
  } catch (e) {
    // Fallback: ultimo risultato salvato per questa zona e raggio.
    const cached = localStorage.getItem(cacheKey(pos, radius));
    if (cached) return { list: JSON.parse(cached), stale: true };
    throw e;
  }
  const list = elements.map(e => {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    const t = e.tags || {};
    return {
      id: e.type + e.id,
      name: t.name || t.brand || 'Supermercato',
      chain: chainOf(t),
      address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
      hours: t.opening_hours || '',
      lat, lon,
      dist: distance(pos, { lat, lon }),
    };
  }).filter(s => s.lat != null).sort((a, b) => a.dist - b.dist);
  try { localStorage.setItem(cacheKey(pos, radius), JSON.stringify(list)); } catch {}
  return { list, stale: false };
}

export const fmtDist = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';

export const keyOf = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

// Volantini validi ora nella zona (Prezzi in Vista, /flyers): mappa nome negozio normalizzato -> url.
export async function flyersByChain(pos, radiusKm = 15) {
  const u = new URL('https://www.prezzinvista.it/api/v1/flyers');
  u.searchParams.set('latitude', pos.lat.toFixed(4));
  u.searchParams.set('longitude', pos.lon.toFixed(4));
  u.searchParams.set('radius_km', radiusKm);
  u.searchParams.set('limit', 100);
  const r = await fetch(u);
  if (!r.ok) throw new Error('volantini non disponibili');
  const { flyers = [] } = await r.json();
  const map = new Map();
  for (const f of flyers) if (f.url) map.set(keyOf(f.store), f.url);
  return map;
}
