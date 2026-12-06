// Supermercati vicini da OpenStreetMap (Overpass API, gratuita) e volantini Prezzi in Vista.
import { distance } from './geo.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cacheKey = (pos, radius) => `offertespesa.stores.${pos.lat.toFixed(2)}.${pos.lon.toFixed(2)}.${radius}`;

// Alias nome/brand OSM -> nome del negozio come lo usa Prezzi in Vista.
const ALIASES = [
  ['eurospar', 'Despar'], ['interspar', 'Despar'], ['spar', 'Despar'], ['despar', 'Despar'],
  ['penny', 'Penny'], ['in\'s', 'Ins'], ['ins mercato', 'Ins'], ['md ', 'MD'], ['md discount', 'MD'],
  ['conad', 'Conad'], ['coop', 'Coop'], ['ipercoop', 'Coop'], ['esselunga', 'Esselunga'], ['lidl', 'Lidl'],
  ['eurospin', 'Eurospin'], ['carrefour', 'Carrefour'], ['pam', 'Pam'], ['panorama', 'Pam'],
  ['iper', 'Iper'], ['tigre', 'Tigre'], ['aldi', 'Aldi'], ['famila', 'Famila'], ['sigma', 'Sigma'],
  ['crai', 'Crai'], ['todis', 'Todis'],
  ['decò', 'Decò'], ['deco', 'Decò'], ['dok', 'Dok'], ['alter discount', 'Alter Discount'],
];

export function chainOf(tags = {}) {
  const s = ` ${(tags.brand || '')} ${(tags.name || '')} `.toLowerCase() + ' ';
  for (const [k, chain] of ALIASES) if (s.includes(' ' + k)) return chain;
  return null;
}

// Prova ogni server; due tentativi per server. Risposte non JSON (XML/HTML) passano al server successivo.
async function queryOverpass(q) {
  let lastErr;
  for (const url of ENDPOINTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(q),
          signal: AbortSignal.timeout(15000),
        });
        if (r.ok) {
          const text = (await r.text()).trim();
          if (!text.startsWith('{')) { lastErr = new Error('risposta non valida'); break; }
          return JSON.parse(text).elements;
        }
        lastErr = new Error('HTTP ' + r.status);
        if (![429, 500, 502, 503, 504].includes(r.status)) break;
      } catch (e) { lastErr = e; }
      await sleep(800 * (attempt + 1));
    }
  }
  throw lastErr || new Error('servizio non disponibile');
}

// Restituisce { list, stale }: stale = true se il servizio non risponde e si usa l'ultimo risultato salvato.
export async function nearbyStores(pos, radius = 2000) {
  const q = `[out:json][timeout:25];nwr["shop"~"^(supermarket|discount)$"](around:${radius},${pos.lat},${pos.lon});out center tags;`;
  let elements;
  try {
    elements = await queryOverpass(q);
  } catch (e) {
    const cached = localStorage.getItem(cacheKey(pos, radius));
    if (cached) return { list: JSON.parse(cached), stale: true };
    throw new Error('servizio mappe non disponibile');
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

// Volantini validi ora nella zona (Prezzi in Vista, /flyers). Chiavi: nome completo e prima parola
// (es. "Coop Alleanza 3.0" risponde anche a "coop").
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
  for (const f of flyers) {
    if (!f.url) continue;
    map.set(keyOf(f.store), f.url);
    const first = keyOf(String(f.store).split(/\s+/)[0]);
    if (first && !map.has(first)) map.set(first, f.url);
  }
  return map;
}

// Trova il volantino di un negozio (chiave esatta, poi confronto parziale per nomi di almeno 4 lettere).
export function flyerFor(map, name) {
  const k = keyOf(name);
  if (!k) return null;
  if (map.has(k)) return map.get(k);
  for (const [key, url] of map) if (key.length >= 4 && (k.startsWith(key) || key.startsWith(k))) return url;
  return null;
}
