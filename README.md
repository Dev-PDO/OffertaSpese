# OfferteSpesa — prima versione (web app)

Web app statica (HTML/CSS/JS moduli, nessun build). Installabile su telefono come PWA (manifest).

## Avvio
- Computer: nella cartella `offertespesa` esegui `python3 -m http.server 8000` e apri http://localhost:8000
- Telefono: serve HTTPS (geolocalizzazione e fotocamera non funzionano su http). Opzione semplice: GitHub Pages o Netlify.

## Struttura
| File | Funzione |
|---|---|
| index.html | Layout: header con carrello, barra ricerca + codice a barre, supermercati vicini, offerte, drawer carrello |
| js/geo.js | GPS del browser; fallback indirizzo e nome zona via Nominatim (OSM) |
| js/stores.js | Supermercati nel raggio (1/2/5 km) via Overpass API (OSM); riconosce la catena dal nome |
| js/prices.js | Offerte e ricerca prezzi da API Prezzi in Vista; fallback su dati di esempio; lookup codice a barre su Open Food Facts |
| js/scanner.js | Scansione EAN con fotocamera (html5-qrcode) |
| js/cart.js | Carrello (localStorage), raggruppato per negozio con totali |
| js/app.js | Collega tutto e disegna le card |
| data/catalogo-esempio.json | Dati DI ESEMPIO usati solo se l'API non risponde |

## Fonti dati
- Supermercati: OpenStreetMap (reale, gratuito).
- Anagrafica prodotto da codice a barre: Open Food Facts (reale, gratuito, senza prezzi).
- Prezzi/offerte: API pubblica Prezzi in Vista (https://www.prezzinvista.it/api/v1, senza chiave, max 120 richieste/min per IP). Condizioni: citare Prezzi in Vista come fonte e linkare ogni offerta; vietato copiare l'archivio in blocco. Prezzi dei volantini indicativi.
