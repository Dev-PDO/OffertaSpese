import { getPosition, geocode, reverseLabel } from './geo.js';
import { nearbyStores, cachedStores, fmtDist, flyersByChain, flyerFor } from './stores.js';
import { searchOffers, sampleOffers, lookupEan, SOURCE } from './prices.js';
import { Cart } from './cart.js';
import { startScan, stopScan } from './scanner.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => n == null || isNaN(n) ? '—' : (+n).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const day = d => new Date(d + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const COLORS = ['#2f7d6d', '#e0785c', '#4a7fb0', '#b7893a', '#7a6bb0', '#3f8f9a'];

// Esclusioni per la home: negozi e prodotti non alimentari.
const NON_FOOD = /unieuro|happy ?casa|tigot|mediaworld|euronics|leroy|ikea|decathlon|primark|kiko|action|bricoman|hobby|\btv\b|televis|smartwatch|smartphone|cuffie|aspirapolv|frigo|lavatrice|lavastoviglie|pentol|padell|guanto|grembiul|utensil|arredo|giocatt|abbigliamento|scarp|tessil|cosmetic|profumo|shampoo|detersiv|sapone|carta igienica|elettrodomestic|materass/i;
const isFood = o => !NON_FOOD.test([o.store, o.name, o.brand].join(' '));

const state = { pos: null, stores: [], flyers: new Map(), stale: false, offers: {}, storeSel: null, req: { stores: 0, offers: 0, search: 0 } };
const cart = new Cart(renderCart);
const radiusKm = () => +$('#radius').value / 1000;

// ---------- Posizione e supermercati ----------
async function locate() {
  try {
    state.pos = await getPosition();
    $('#locLine').textContent = 'Posizione rilevata';
    reverseLabel(state.pos).then(l => l && ($('#locLine').textContent = 'Vicino a ' + l));
  } catch {
    $('#locLine').textContent = 'Posizione non disponibile';
    $('#cityDlg').showModal();
    loadOffers();
    return;
  }
  refresh();
}
const refresh = () => { loadStores(); loadOffers(); };

async function loadStores() {
  if (!state.pos) return;
  const id = ++state.req.stores;
  const radius = +$('#radius').value;
  // Volantini in parallelo alla lista negozi.
  const flyersP = flyersByChain(state.pos, Math.max(radiusKm(), 1)).catch(() => null);
  const cached = cachedStores(state.pos, radius);
  if (cached) { state.stores = cached; state.stale = false; renderStores(); }
  else $('#stores').innerHTML = '<p class="muted">Cerco supermercati vicini…</p>';
  let res;
  try { res = await nearbyStores(state.pos, radius); }
  catch {
    if (id !== state.req.stores) return;
    if (cached) { state.stale = true; renderStores(); }
    else {
      $('#stores').innerHTML = '<p class="muted">Servizio mappe non disponibile al momento. <button class="link" id="retry">Riprova</button></p>';
      $('#retry').onclick = loadStores;
    }
    return;
  }
  if (id !== state.req.stores) return;
  state.stores = res.list;
  state.stale = res.stale;
  renderStores();
  const f = await flyersP;
  if (f && id === state.req.stores) { state.flyers = f; renderStores(); }
}

function renderStores() {
  const note = state.stale ? '<p class="muted">Lista salvata l\'ultima volta: il servizio mappe non risponde.</p>' : '';
  const body = state.stores.length ? state.stores.map(s => {
    const key = s.chain || s.name;
    const url = flyerFor(state.flyers, key);
    const name = url
      ? `<a class="store-name" href="${esc(url)}" target="_blank" rel="noopener">${esc(s.name)} ↗</a>`
      : `<b>${esc(s.name)}</b>`;
    const sel = state.storeSel === key ? ' sel' : '';
    return `
    <div class="store${sel}" data-store="${esc(key)}">
      ${name}<span class="dist">${fmtDist(s.dist)}</span>
      <div class="muted">${esc(s.address)}</div>
      ${s.hours ? `<div class="muted">${esc(s.hours)}</div>` : ''}
      ${url ? '' : '<div class="muted">Volantino non disponibile</div>'}
      <a class="link" href="https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=18/${s.lat}/${s.lon}" target="_blank" rel="noopener">Mappa</a>
    </div>`;
  }).join('') : '<p class="muted">Nessun supermercato nel raggio scelto.</p>';
  $('#stores').innerHTML = note + body;
}

// ---------- Offerte (Prezzi in Vista, fallback esempio) ----------
async function getOffers(opts) {
  try { return { ...(await searchOffers({ pos: state.pos, ...opts })), sample: false }; }
  catch (e) {
    console.warn(e);
    return { offers: (await sampleOffers(opts.query)).filter(o => !opts.stores || o.store === opts.stores), sample: true, error: e.message };
  }
}

async function loadOffers() {
  const id = ++state.req.offers;
  $('#offers').innerHTML = '<p class="muted">Carico le offerte…</p>';
  const km = Math.max(radiusKm(), 1);
  const r = await getOffers({ sort: 'discount', discounted: true, stores: state.storeSel, radiusKm: km });
  if (id !== state.req.offers) return;
  const list = state.storeSel ? r.offers : r.offers.filter(isFood);
  const info = !state.pos ? 'offerte di tutta Italia'
    : r.widened ? `nessuna offerta entro ${km} km, mostro entro 15 km`
    : `${r.total ?? list.length} offerte entro ${km} km`;
  $('#offerNote').innerHTML = state.storeSel
    ? `Solo ${esc(state.storeSel)} · <button class="link" id="allOffers">Tutte le offerte</button>`
    : (r.sample ? '' : esc(info));
  $('#offers').innerHTML = list.map(card).join('') || `<p class="muted">${state.storeSel ? 'Nessuna offerta per ' + esc(state.storeSel) + ' in questa zona.' : 'Nessuna offerta in zona.'}</p>`;
  setSourceNote('#offerSrc', r);
}

function setSourceNote(sel, r) {
  $(sel).innerHTML = r.sample
    ? `Prezzi in Vista non raggiungibile (${esc(r.error)}): mostro dati di esempio, non reali.`
    : `Fonte: <a href="${SOURCE.url}" target="_blank" rel="noopener">${SOURCE.name}</a>, prezzi dei volantini indicativi: vale il prezzo in negozio.`;
}

// ---------- Card prodotto ----------
function card(o) {
  state.offers[o.id] = o;
  const color = COLORS[[...String(o.store || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const img = o.image
    ? `<img src="${esc(o.image)}" alt="" loading="lazy">`
    : `<div class="img" style="background:${color}">${esc((o.name || '?')[0])}</div>`;
  const where = [o.store, o.distance != null ? fmtDist(o.distance * 1000) : '', o.until ? 'fino al ' + day(o.until) : ''].filter(Boolean).join(' · ');
  return `<article class="card">${img}
    ${o.discount ? `<span class="badge">-${o.discount}%</span>` : ''}
    <div class="name">${esc(o.name)}</div>
    <div class="muted">${esc([o.brand, o.size, o.unit].filter(Boolean).join(' · '))}</div>
    <div><span class="price">${eur(o.price)}</span>${o.prev ? `<span class="old">${eur(o.prev)}</span>` : ''}</div>
    <div class="where">${esc(where)}${o.card ? ' · con carta fedeltà' : ''}</div>
    ${o.url ? `<a class="where" href="${esc(o.url)}" target="_blank" rel="noopener">Dettaglio offerta</a>` : ''}
    <button data-add="${esc(o.id)}">Aggiungi al carrello</button></article>`;
}

function showResults(title, html, r) {
  $('#results').hidden = false;
  $('#resTitle').textContent = title;
  $('#resGrid').innerHTML = html;
  $('#resSrc').innerHTML = '';
  if (r) setSourceNote('#resSrc', r);
  $('#results').scrollIntoView({ behavior: 'smooth' });
}

// alts: query alternative, provate in ordine finché una dà risultati (es. nome completo, poi solo nome).
async function search(query, extraHtml = '', alts = [query]) {
  const id = ++state.req.search;
  showResults(`Cerco “${query}”…`, extraHtml + '<p class="muted">Confronto i prezzi…</p>');
  let r, used = query;
  for (const q of alts) {
    used = q;
    r = await getOffers({ query: q, sort: 'price', radiusKm: Math.max(radiusKm(), 1) });
    if (id !== state.req.search) return;
    if (r.offers.length || r.sample) break;
  }
  const typ = r.typical ? `<p class="muted typical">Prezzo tipico a volantino: ${eur(r.typical.price_eur)} ${esc(r.typical.per)}${r.typical.change_note ? ' · ' + esc(r.typical.change_note) : ''}</p>` : '';
  showResults(`“${used}”: dal più economico`, extraHtml + typ + (r.offers.map(card).join('') || '<p class="muted">Nessuna offerta trovata in zona.</p>'), r);
}

// ---------- Ricerca testo e codice a barre ----------
$('#searchForm').onsubmit = e => { e.preventDefault(); const q = $('#q').value.trim(); if (q) search(q); };
$('#clearRes').onclick = () => { $('#results').hidden = true; };

async function byEan(ean) {
  if ($('#scanDlg').open) $('#scanDlg').close();
  showResults('Codice ' + ean, '<p class="muted">Cerco il prodotto…</p>');
  let p = null;
  try { p = await lookupEan(ean); } catch {}
  if (!p?.name) return showResults('Codice ' + ean, '<p class="muted">Prodotto non trovato su Open Food Facts. Prova la ricerca per nome.</p>');
  const head = `<article class="card scanned">${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}
    <span class="badge">Scansionato</span><div class="name">${esc(p.name)}</div>
    <div class="muted">${esc([p.brand, p.size].filter(Boolean).join(' · '))}</div></article>`;
  const words = p.name.split(/\s+/).filter(w => w.length > 2);
  const alts = [...new Set([
    [p.name, p.brand].filter(Boolean).join(' ').slice(0, 80),
    p.name.slice(0, 80),
    words.slice(0, 2).join(' '),
  ].map(s => s.trim()).filter(Boolean))];
  $('#q').value = alts[0];
  search(alts[0], head, alts);
}

$('#scanBtn').onclick = async () => {
  $('#scanDlg').showModal();
  try { await startScan('reader', byEan); }
  catch (e) { $('#reader').innerHTML = `<p class="muted" style="padding:12px;color:#fff">Fotocamera non disponibile (${esc(e.message || e)}). Digita il codice.</p>`; }
};
$('#closeScan').onclick = async () => { await stopScan(); $('#scanDlg').close(); };
$('#scanDlg').addEventListener('close', stopScan);
$('#eanForm').onsubmit = e => { e.preventDefault(); const v = $('#ean').value.replace(/\D/g, ''); if (v) byEan(v); };

$('#cityForm').onsubmit = async e => {
  e.preventDefault();
  try {
    const g = await geocode($('#city').value);
    state.pos = g; $('#locLine').textContent = 'Zona: ' + g.label; $('#cityDlg').close(); refresh();
  } catch (err) { $('#city').value = ''; $('#city').placeholder = err.message; }
};
$('#changeLoc').onclick = () => $('#cityDlg').showModal();
$('#radius').onchange = () => state.pos && refresh();

// ---------- Interazioni: negozi, carrello ----------
document.addEventListener('click', e => {
  if (e.target.id === 'allOffers') { state.storeSel = null; renderStores(); loadOffers(); return; }
  const st = e.target.closest?.('.store');
  if (st && !e.target.closest('a')) {
    const n = st.dataset.store;
    state.storeSel = state.storeSel === n ? null : n;
    renderStores(); loadOffers();
    $('#offers').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  const id = e.target.dataset?.add;
  if (id) { cart.add(state.offers[id]); e.target.textContent = 'Aggiunto ✓'; setTimeout(() => e.target.textContent = 'Aggiungi al carrello', 1200); }
  const q = e.target.dataset?.qty;
  if (q) { const [cid, d] = q.split('|'); const it = cart.items.find(i => i.id === cid); cart.setQty(cid, it.qty + +d); }
});
$('#cartBtn').onclick = () => { $('#cart').hidden = false; };
$('#closeCart').onclick = () => { $('#cart').hidden = true; };

function renderCart() {
  $('#cartCount').textContent = cart.count;
  if (!cart.items.length) { $('#cartBody').innerHTML = '<p class="muted">Il carrello è vuoto. Cerca un prodotto e aggiungi l\'offerta più conveniente.</p>'; return; }
  $('#cartBody').innerHTML = cart.byStore().map(g => `
    <h3 class="store-h">${esc(g.store)} <span>${eur(g.total)}</span></h3>
    ${g.items.map(i => `<div class="line"><div><b>${esc(i.name)}</b><div class="muted">${esc(i.size)} · ${eur(i.price)}${i.until ? ' · fino al ' + day(i.until) : ''}${i.sample ? ' · esempio' : ''}</div></div>
      <div class="qty"><button data-qty="${esc(i.id)}|-1" aria-label="Meno">−</button>${i.qty}<button data-qty="${esc(i.id)}|1" aria-label="Più">+</button></div></div>`).join('')}`).join('') + `
    <div class="best"><b>Totale ${eur(cart.total)}</b><div class="muted">${cart.byStore().length} negozi</div></div>
    <button class="link" id="emptyCart">Svuota carrello</button>`;
  $('#emptyCart').onclick = () => cart.clear();
}

renderCart();
locate();
