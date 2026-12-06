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

// Richiesta a un server: deve rispondere JSON valido entro 12 s.
async function askOne(url, q) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(q),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = (await r.text()).trim();
  if (!text.startsWith('{')) throw new Error('risposta non valida');
  return JSON.parse(text).elements;
}

// Interroga tutti i server in parallelo: vince il primo che risponde JSON. Due giri in caso di fallimento.
async function queryOverpass(q) {
  let lastErr;
  for (let round = 0; round < 2; round++) {
    try { return await Promise.any(ENDPOINTS.map(url => askOne(url, q))); }
    catch (e) { lastErr = e.errors?.[0] || e; await sleep(1000); }
  }
  throw lastErr;
}

const queryFor = (pos, radius) =>
  `[out:json][timeout:12];nwr["shop"~"^(supermarket|discount)$"](around:${radius},${pos.lat},${pos.lon});out center 80;`;

// Ultimo elenco salvato per zona e raggio: si mostra subito mentre si aggiorna.
export function cachedStores(pos, radius = 2000) {
  try { const c = localStorage.getItem(cacheKey(pos, radius)); return c ? JSON.parse(c) : null; } catch { return null; }
}

// Restituisce { list, stale }: stale = true se il servizio non risponde e si usa l'ultimo risultato salvato.
export async function nearbyStores(pos, radius = 2000) {
  let elements;
  try {
    elements = await queryOverpass(queryFor(pos, radius));
  } catch (e) {
    const cached = cachedStores(pos, radius);
    if (cached) return { list: cached, stale: true };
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
