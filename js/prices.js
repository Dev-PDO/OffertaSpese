// Offerte e prezzi: API pubblica Prezzi in Vista (volantini, Italia, senza chiave, max 120 req/min).
// Condizioni: citare "Prezzi in Vista" come fonte e linkare l'url di ogni offerta.
// Se l'API non risponde si usano i dati di esempio (data/catalogo-esempio.json).
const API = 'https://www.prezzinvista.it/api/v1';
export const SOURCE = { name: 'Prezzi in Vista', url: 'https://www.prezzinvista.it/' };

const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7).toString(36);

// Forma comune di un'offerta usata da card e carrello.
function fromApi(o) {
  return {
    id: 'piv:' + hash([o.store, o.name, o.size, o.price_eur, o.valid_until].join('|')),
    name: o.name, brand: o.brand || '', size: o.size || '', store: o.store,
    price: o.price_eur, prev: o.previous_price_eur ?? null, discount: o.discount_percent ?? null,
    until: o.valid_until || '', distance: o.distance_km ?? null, card: !!o.requires_loyalty_card,
    conditions: o.conditions || '', unit: o.unit_price_eur ? `${o.unit_price_eur} €/${o.unit_price_per}` : '',
    image: o.image_url || '', url: o.url, sample: false,
  };
}

async function call(path, params) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  const r = await fetch(u);
  if (r.status === 429) throw new Error('Troppe richieste, riprova tra un minuto');
  if (!r.ok) throw new Error('Prezzi in Vista non disponibile (' + r.status + ')');
  return r.json();
}

const geo = pos => pos ? { latitude: pos.lat.toFixed(4), longitude: pos.lon.toFixed(4) } : {};

export async function searchOffers({ query, pos, radiusKm = 15, sort, discounted, stores, limit = 25, page = 1 }) {
  const params = r => ({ query, ...geo(pos), radius_km: r, sort, discounted_only: discounted ? 'true' : null, stores, limit, page });
  let j = await call('/offers', params(radiusKm));
  let widened = false;
  // Nei piccoli centri 2 km può non avere offerte: si allarga a 15 km e lo si dichiara.
  if (!j.total && pos && radiusKm < 15) { j = await call('/offers', params(15)); widened = true; }
  return { offers: (j.offers || []).map(fromApi), total: j.total, pages: j.pages, typical: j.typical_price || null, searchUrl: j.search_url, updated: j.updated_at, widened };
}

// ---------- Fallback: dati di esempio ----------
let sample;
export async function sampleOffers(query) {
  sample ??= await (await fetch('data/catalogo-esempio.json')).json();
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const words = query ? norm(query).split(/\s+/).filter(Boolean) : [];
  const prods = new Map(sample.products.map(p => [p.id, p]));
  return sample.prices
    .filter(p => words.length ? words.every(w => norm(prods.get(p.product).name + ' ' + prods.get(p.product).category).includes(w)) : p.promo)
    .map(p => {
      const pr = prods.get(p.product);
      return { id: 'es:' + p.product + ':' + p.chain, name: pr.name, brand: '', size: pr.size, store: p.chain,
        price: p.promo ?? p.price, prev: p.promo ? p.price : null, discount: p.promo ? Math.round((1 - p.promo / p.price) * 100) : null,
        until: p.until || '', distance: null, card: false, conditions: '', unit: '', image: '', url: '', sample: true };
    })
    .sort((a, b) => query ? a.price - b.price : b.discount - a.discount).slice(0, 25);
}

// Open Food Facts: anagrafica prodotto da codice a barre (nome, marca, foto). Nessun prezzo.
export async function lookupEan(ean) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=product_name,product_name_it,brands,quantity,image_small_url,generic_name_it`);
  const j = await r.json();
  if (j.status !== 1) return null;
  const p = j.product;
  return { ean, name: p.product_name_it || p.product_name || '', brand: (p.brands || '').split(',')[0], size: p.quantity || '', image: p.image_small_url || '', generic: p.generic_name_it || '' };
}
