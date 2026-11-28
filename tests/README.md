# Pilvitesti (porukat)

Testaa porukkatoiminnot kahdella simuloidulla puhelimella Firebase-emulaattoria vastaan:
porukan luonti, liittyminen kutsulinkillä, toinen porukka omana näkymänään, porukan vaihto,
reaaliaikainen tulosten synkronointi, porukasta poistuminen ja vanhan tallennusmuodon siirto.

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
