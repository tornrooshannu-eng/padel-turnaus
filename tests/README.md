# Testit

| Testi | Mitä | Aja |
|---|---|---|
| Yksikkötestit (`tests/unit/`) | Tennispisteet (`tennis.js`), sarjataulukko, sijoitukset, ranking ja otteluennuste (`stats.js`), otteluohjelmat (`schedule.js`), noin sekunnissa | repon juuressa `npm test` |
| Mutaatiotestaus (Stryker) | Kuinka hyvin yksikkötestit huomaavat virheitä | repon juuressa `npm run test:mutation` |
| Pilvitesti (`tests/cloud.test.js`) | Porukat ja synkronointi selaimella Firebase-emulaattoria vastaan | `tests`-kansiossa `npm test` |

Yksikkö- ja mutaatiotestit tarvitsevat vain Node.js 20+:n. Asenna ensin repon juuressa `npm install`.

## Milloin mitäkin ajetaan

| Muutos | Aja |
|---|---|
| Mikä tahansa muutos | `npm test` (yksikkötestit, noin sekunti) |
| Tennispisteiden laskenta (`tennis.js`) | lisäksi `npm run test:mutation:tennis` (noin 3–4 minuuttia) |
| Sarjataulukko, sijat tai ranking (`stats.js`) | lisäksi `npm run test:mutation:stats` (noin 2 minuuttia) |
| Otteluohjelmat (`schedule.js`) | lisäksi `npm run test:mutation:schedule` (noin 10 minuuttia) |
| Porukat, pilvitallennus tai synkronointi (`cloud.js`, porukkakoodi `app.js`:ssä) | lisäksi pilvitesti (`tests`-kansiossa `npm test`) |
| Pelkkä käyttöliittymä tai ulkoasu | `npm test` riittää |

Mutaatiotestausta ei tarvitse ajaa jokaisen muutoksen yhteydessä: se mittaa testien laatua, ei koodin
toimintaa. Aja se, kun muutat laskentalogiikkaa, ja vain muuttuneelle tiedostolle. Käy uudet selvinneet
mutantit läpi ja lisää testi, jos mutantti paljastaa oikean aukon. Kaikki kolme kerralla: `npm run test:mutation`.

## Mutaatiotestaus

Stryker tekee `tennis.js`:ään, `stats.js`:ään ja `schedule.js`:ään pieniä tahallisia virheitä (mutantteja), esim. `>=` → `>`
tai `&&` → `||`, ja ajaa yksikkötestit jokaista vastaan. Jos testit huomaavat virheen, mutantti "kuolee".
Jos eivät, se "selviää" – silloin kyseistä kohtaa ei testata kunnolla, tai muutos ei vaikuta toimintaan.

Ajo kestää noin 15–20 minuuttia (otteluohjelmien hakusilmukoita rikkovat mutantit ajetaan aikakatkaisuun asti). Yhden tiedoston voi ajaa erikseen: `npx stryker run --mutate schedule.js`. Raportti: `reports/mutation/mutation.html` (selvinneet mutantit koodirivien kohdalla).

| Tiedosto | Pistemäärä | Selvinneet |
|---|---|---|
| `tennis.js` (tennispisteet, myös loppuottelun tiebreak-muoto) | 94,6 % | 23, kaikki ekvivalentteja |
| `stats.js` (sarjataulukko, sijat, ranking, otteluennuste) | 99,7 % | 1, ekvivalentti |
| `schedule.js` (otteluohjelmat) | 86 % | 35: 26 ekvivalenttia, 9 hakustrategian muunnelmaa |

Ekvivalentti mutantti ei muuta toimintaa, joten mikään testi ei voi huomata sitä. Selvinneet on todettu
ekvivalenteiksi vertaamalla niitä alkuperäiseen koodiin kaikilla erätulosyhdistelmillä, satunnaisilla
pistelokeilla ja satunnaisilla turnaushistorioilla. Ne kertovat päällekkäisestä koodista:

- `tennisReplay`: alkuarvot asetetaan kahdesti (rivit 19–21), ja supertiebreakin oma haara (rivi 32)
  tuottaa saman tuloksen kuin tavallinen tiebreak-haara.
- `setsToLog`: erävertailu ja pistelokin pituuden tarkistus (rivit 86–91) hylkäävät osin samat tapaukset.
- `tennisMatchText`: lopetusmerkintä ei vaikuta tulostekstiin, vain voittajaan.
- `stats.js`: `matchResult`-funktion nollalla jakamisen suoja.
- `schedule.js`: taukojen tasaisuuden pisteytys ohjelman valinnassa on tarpeeton (jokainen kierros valitsee tauot
  jo tasaisesti), `pickByes`-funktion viimeiset järjestysehdot ovat päällekkäisiä vakaan lajittelun kanssa, ja
  "sama joukkue" -ohitus on pelkkä nopeutus.

Otteluohjelmat arvotaan, joten testit tarkistavat ominaisuuksia (jokainen pelaaja kerran per kierros, tauot tasan,
parit eivät toistu kun se on mahdollista) monilla arvonnoilla. Lisäksi laadun regressiotesti vaatii, että parien
kattavuus ja vastustajien tasaisuus kiinteillä arvonnoilla eivät heikkene. Yhdeksän selvinnyttä mutanttia
(esim. useampi hakuyritys tai eri valinta tasapisteissä) tuottaa eri mutta yhtä kelvollisia ohjelmia, eikä
testien kuulu kieltää niitä. Jos hakualgoritmia tarkoituksella parannetaan, päivitä laatutestin rajat.

Kun lisäät näihin tiedostoihin toimintoja, aja mutaatiotestaus ja käy uudet selvinneet mutantit läpi.

Huom: Strykerin tekstiraportti ei näytä sulkeita. Esim. `a || b && c` voi tarkoittaa `(a || b) && c`.

## Pilvitesti (porukat)

Testaa porukkatoiminnot kahdella simuloidulla puhelimella Firebase-emulaattoria vastaan:
porukan luonti, liittyminen kutsulinkillä, toinen porukka omana näkymänään, porukan vaihto,
reaaliaikainen tulosten synkronointi, porukasta poistuminen, vanhan tallennusmuodon siirto ja
ennen pilviyhteyttä tehdyt poistot.

Testi ei koske oikeaan tietokantaan: se käyttää Firebasen demo-projektia (`demo-padel`) ja
estää yhteydet oikeisiin Googlen palvelimiin. Sovelluksen koodia ei muuteta testiä varten.

Vaatimukset: Node.js 20+ ja Java 11+ (Firestore-emulaattori).

```bash
cd tests
npm install
npx playwright install chromium   # jos Chromiumia ei ole valmiiksi asennettu
npm test
```

Suojaussäännöt: `firestore.test.rules` sallii kaiken. Kopioi oikeat säännöt Firebase-konsolista
(Firestore Database → Rules) tiedostoon, niin myös ylläpitäjä- ja poisto-oikeudet tulevat testatuiksi.
