import { getPosition, geocode, reverseLabel } from './geo.js';
import { nearbyStores, fmtDist, flyersByChain, keyOf } from './stores.js';
import { searchOffers, sampleOffers, lookupEan, SOURCE } from './prices.js';
import { Cart } from './cart.js';
import { startScan, stopScan } from './scanner.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => (+n).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const day = d => new Date(d + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const COLORS = ['#0f7b4b', '#e8412c', '#2b6cb0', '#b7791f', '#6b46c1', '#2c7a7b'];

const state = { pos: null, stores: [], offers: {}, storeSel: null };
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
  $('#stores').innerHTML = '<p class="muted">Cerco supermercati vicini…</p>';
  try {
    const { list, stale } = await nearbyStores(state.pos, +$('#radius').value);
    state.stores = list;
    state.storesStale = stale;
  } catch (e) {
    $('#stores').innerHTML = `<p class="muted">Servizio mappe non disponibile al momento (${esc(e.message)}). <button class="link" id="retry">Riprova</button></p>`;
    $('#retry').onclick = loadStores;
    return;
  }
  try { state.flyers = await flyersByChain(state.pos, Math.max(radiusKm(), 1)); } catch { state.flyers = new Map(); }
  renderStores();
}

function renderStores() {
  const flyers = state.flyers || new Map();
  const note = state.storesStale ? '<p class="muted">Lista salvata l\'ultima volta: il servizio mappe non risponde.</p>' : '';
  $('#stores').innerHTML = note + (state.stores.length ? state.stores.map(s => {
    const url = flyers.get(keyOf(s.chain || s.name));
    const name = url
      ? `<a class="store-name" href="${esc(url)}" target="_blank" rel="noopener">${esc(s.name)} ↗</a>`
      : `<b>${esc(s.name)}</b>`;
    const sel = state.storeSel === (s.chain || s.name) ? ' sel' : '';
    return `
    <div class="store${sel}" data-store="${esc(s.chain || s.name)}">
      ${name}<span class="dist">${fmtDist(s.dist)}</span>
      <div class="muted">${esc(s.address)}</div>
      ${s.hours ? `<div class="muted">${esc(s.hours)}</div>` : ''}
      ${url ? '' : '<div class="muted">Volantino non disponibile</div>'}
      <a class="link" href="https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=18/${s.lat}/${s.lon}" target="_blank" rel="noopener">Mappa</a>
    </div>`;}).join('') : '<p class="muted">Nessun supermercato nel raggio scelto.</p>');
}

// ---------- Offerte (Prezzi in Vista, fallback esempio) ----------
async function getOffers(opts) {
  try { return { ...(await searchOffers({ pos: state.pos, radiusKm: Math.max(radiusKm(), 1), ...opts })), sample: false }; }
  catch (e) { console.warn(e); return { offers: (await sampleOffers(opts.query)).filter(o => !opts.stores || o.store === opts.stores), sample: true, error: e.message }; }
}

async function loadOffers() {
  $('#offers').innerHTML = '<p class="muted">Carico le offerte…</p>';
  let r = await getOffers({ sort: 'discount', discounted: true, stores: state.storeSel, radiusKm: Math.max(radiusKm(), 1) });
  let km = radiusKm();
  if (!r.sample && !r.offers.length && !state.storeSel) {
    r = await getOffers({ sort: 'discount', discounted: true, radiusKm: 15 });
    km = 15;
  }
  const cnt = r.sample ? '' : `${r.total ?? r.offers.length} offerte entro ${km} km`;
  $('#offerNote').innerHTML = (state.storeSel ? `Solo ${esc(state.storeSel)} · <button class="link" id="allOffers">Tutte le offerte</button>` : cnt);
  $('#offers').innerHTML = r.offers.map(card).join('') || `<p class="muted">${state.storeSel ? 'Nessuna offerta per ' + esc(state.storeSel) + ' in questa zona.' : 'Nessuna offerta in zona.'}</p>`;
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
  const color = COLORS[[...o.store].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const img = o.image ? `<img src="${esc(o.image)}" alt="" loading="lazy">` : `<div class="img" style="background:${color}">${esc(o.name[0] || '?')}</div>`;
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

async function search(query, extraHtml = '') {
  showResults(`Cerco “${query}”…`, extraHtml + '<p class="muted">Confronto i prezzi…</p>');
  const r = await getOffers({ query, sort: 'price' });
  const typ = r.typical ? `<p class="muted typical">Prezzo tipico a volantino: ${eur(r.typical.price_eur)} ${esc(r.typical.per)}${r.typical.change_note ? ' · ' + esc(r.typical.change_note) : ''}</p>` : '';
  showResults(`“${query}”: dal più economico`, extraHtml + typ + (r.offers.map(card).join('') || '<p class="muted">Nessuna offerta trovata in zona.</p>'), r);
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
  $('#q').value = [p.name, p.brand].filter(Boolean).join(' ');
  search([p.name, p.brand].filter(Boolean).join(' ').slice(0, 80), head);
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

// ---------- Carrello ----------
document.addEventListener('click', e => {
  if (e.target.id === 'allOffers') { state.storeSel = null; renderStores(); loadOffers(); return; }
  const st = e.target.closest?.('.store');
  if (st && !e.target.closest('a')) { const n = st.dataset.store; state.storeSel = state.storeSel === n ? null : n; renderStores(); loadOffers(); $('#offers').scrollIntoView({ behavior: 'smooth' }); return; }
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
