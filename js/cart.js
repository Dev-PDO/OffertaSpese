// Carrello salvato in localStorage. Ogni voce è un'offerta di un negozio preciso.
const KEY = 'offertespesa.cart.v2';
const cents = n => Math.round(n * 100) / 100;

export class Cart {
  constructor(onChange) {
    this.onChange = onChange;
    try { this.items = JSON.parse(localStorage.getItem(KEY)) || []; } catch { this.items = []; }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.items)); } catch {} this.onChange?.(this); }
  add(offer) {
    const it = this.items.find(i => i.id === offer.id);
    it ? it.qty++ : this.items.push({ ...offer, qty: 1 });
    this.save();
  }
  setQty(id, qty) {
    this.items = qty > 0 ? this.items.map(i => i.id === id ? { ...i, qty } : i) : this.items.filter(i => i.id !== id);
    this.save();
  }
  clear() { this.items = []; this.save(); }
  get count() { return this.items.reduce((n, i) => n + i.qty, 0); }
  get total() { return cents(this.items.reduce((t, i) => t + i.price * i.qty, 0)); }
  // Voci raggruppate per negozio: la lista della spesa per ogni supermercato.
  byStore() {
    const g = new Map();
    for (const i of this.items) g.set(i.store, [...(g.get(i.store) || []), i]);
    return [...g].map(([store, items]) => ({ store, items, total: cents(items.reduce((t, i) => t + i.price * i.qty, 0)) }))
      .sort((a, b) => b.total - a.total);
  }
}
