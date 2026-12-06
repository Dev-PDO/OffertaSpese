# Test OfferteSpesa – 6 dic 2026

Test: `node test/run.mjs <cartella-app>` (mock di fetch/localStorage). 12 pass, 6 fail (attesi: documentano i bug sotto).
API reali verificate: Prezzi in Vista sì (offers, flyers). Overpass/Nominatim/OFF non raggiungibili dall'ambiente di test.

## Alta
1. Supermercati: errore "Unexpected token '<'..." – `stores.js queryOverpass`: chiama `r.json()` su qualunque 200 senza controllare il content-type; i server Overpass (spec. mirror) rispondono a volte 200 con pagina XML/HTML di errore. Se tutti e 3 falliscono si mostra l'errore grezzo. Inoltre: body inviato come text/plain (manca `Content-Type: application/x-www-form-urlencoded`) e nessun timeout client (AbortController), quindi 6 tentativi possono durare minuti. Fix: header form-urlencoded, timeout ~15 s, leggere `text()` e fare JSON.parse solo se inizia con `{`, messaggio utente generico.
2. "0 offerte entro 2 km": non è un bug di codice. L'API risponde davvero total 0 per piccoli centri (verificato Monticelli Brusati e Monticelli Terme a 2 km: 0; a 15 km: 4491). Fix: se total 0, ripetere con raggio 15 km e dirlo ("nessuna offerta entro 2 km, mostro entro 15 km"); il raggio offerte non dovrebbe dipendere dal raggio supermercati.

## Media
3. Home piena di offerte non alimentari (Unieuro TV/smartwatch, Happy Casa, Tigotà): primi risultati per sconto in tutte le zone provate. Fix: filtrare per catene alimentari o categoria.
4. Link volantino mancante per Coop e altre: confronto esatto `keyOf(chain)` vs `keyOf(f.store)` ("coop" ≠ "coopalleanza30"). Fix: match per prefisso/includes.
5. Catene non riconosciute in ALIASES: Decò, Dok, Alter Discount (presenti nei volantini di Bari). Il filtro per negozio passa allora il nome OSM completo all'API.
6. Ricerca da codice a barre: query = nome + marca (fino a 80 car.), spesso troppo specifica → 0 risultati. Fix: riprovare con solo nome/generico.

## Bassa
7. Senza posizione (GPS negato) le offerte vengono caricate senza coordinate ma la nota dice "entro 2 km".
8. Race: cambiando raggio/negozio velocemente, risposte vecchie possono sovrascrivere le nuove (nessun controllo di richiesta corrente).
9. Supermercati mostrati solo dopo la chiamata volantini (await sequenziale): se Prezzi in Vista è lento ritarda anche la lista negozi.
10. `card()` va in errore se un'offerta ha `store` nullo (`[...o.store]`); `eur(null)` mostra "NaN €".
