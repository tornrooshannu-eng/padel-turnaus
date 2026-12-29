# Testit

| Testi | Mitä | Aja |
|---|---|---|
| Yksikkötestit (`tests/unit/`) | Tennispisteet (`tennis.js`), sarjataulukko, sijoitukset, ranking ja otteluennuste (`stats.js`), alle sekunnissa | repon juuressa `npm test` |
| Mutaatiotestaus (Stryker) | Kuinka hyvin yksikkötestit huomaavat virheitä | repon juuressa `npm run test:mutation` |
| Pilvitesti (`tests/cloud.test.js`) | Porukat ja synkronointi selaimella Firebase-emulaattoria vastaan | `tests`-kansiossa `npm test` |

Yksikkö- ja mutaatiotestit tarvitsevat vain Node.js 20+:n. Asenna ensin repon juuressa `npm install`.

## Mutaatiotestaus

Stryker tekee `tennis.js`:ään ja `stats.js`:ään pieniä tahallisia virheitä (mutantteja), esim. `>=` → `>`
tai `&&` → `||`, ja ajaa yksikkötestit jokaista vastaan. Jos testit huomaavat virheen, mutantti "kuolee".
Jos eivät, se "selviää" – silloin kyseistä kohtaa ei testata kunnolla, tai muutos ei vaikuta toimintaan.

Ajo kestää noin puolitoista minuuttia. Raportti: `reports/mutation/mutation.html` (selvinneet mutantit koodirivien kohdalla).

| Tiedosto | Pistemäärä | Selvinneet |
|---|---|---|
| `tennis.js` (tennispisteet, myös loppuottelun tiebreak-muoto) | 94,6 % | 23, kaikki ekvivalentteja |
| `stats.js` (sarjataulukko, sijat, ranking, otteluennuste) | 99,7 % | 1, ekvivalentti |

Ekvivalentti mutantti ei muuta toimintaa, joten mikään testi ei voi huomata sitä. Selvinneet on todettu
ekvivalenteiksi vertaamalla niitä alkuperäiseen koodiin kaikilla erätulosyhdistelmillä, satunnaisilla
pistelokeilla ja satunnaisilla turnaushistorioilla. Ne kertovat päällekkäisestä koodista:

- `tennisReplay`: alkuarvot asetetaan kahdesti (rivit 19–21), ja supertiebreakin oma haara (rivi 32)
  tuottaa saman tuloksen kuin tavallinen tiebreak-haara.
- `setsToLog`: erävertailu ja pistelokin pituuden tarkistus (rivit 86–91) hylkäävät osin samat tapaukset.
- `tennisMatchText`: lopetusmerkintä ei vaikuta tulostekstiin, vain voittajaan.
- `stats.js`: `matchResult`-funktion nollalla jakamisen suoja.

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
