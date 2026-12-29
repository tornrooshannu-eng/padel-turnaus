'use strict';
// Otteluohjelmien yksikkötestit (node:test). Aja juuresta: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../../schedule.js');

// toistettava satunnaisuus ja kello
const lcg = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const clock = () => { let t = 0; return () => (t += 1); };
const ids = n => Array.from({ length: n }, (_, i) => i + 1);

test('kentät ja kierrosmäärä', () => {
  assert.equal(O.courtsFor(8), 2);
  assert.equal(O.roundsFor(8), 7);
  assert.equal(O.roundsFor(4), 3);
});

test('Americano: 8 pelaajan ohjelma, kaksi ottelua per kierros', () => {
  const s = O.americanoSchedule(ids(8), 7, { budgetMs: 5, now: clock(), rnd: lcg(1) });
  assert.equal(s.length, 7);
  for (const r of s) assert.equal(r.matches.length, 2);
});

test('Mexicano: kentällä 1.+4. vastaan 2.+3.', () => {
  const r = O.mexicanoRound(ids(4), [], [3, 1, 4, 2]);
  assert.deepEqual(r.matches[0].a, [3, 2]);
  assert.deepEqual(r.matches[0].b, [1, 4]);
});

test('tauot: oikea määrä', () => {
  assert.equal(O.pickByes(1, ids(5), []).length, 1);
});

/* ---------- toinen kierros: ominaisuudet, jotka pätevät jokaisella arvonnalla ---------- */
const SEEDS = [1, 2, 3, 7, 42];
const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
const byeCounts = (rounds, list) => { const b = new Map(list.map(i => [i, 0])); rounds.forEach(r => r.byes.forEach(i => b.set(i, b.get(i) + 1))); return b; };
function checkRound(r, list, label) {
  const c = O.courtsFor(list.length);
  assert.equal(r.matches.length, c, label + ': kenttiä');
  assert.deepEqual(r.matches.map(m => m.court), Array.from({ length: c }, (_, i) => i + 1), label + ': kenttänumerot');
  for (const m of r.matches) { assert.equal(m.sa, null); assert.equal(m.sb, null); assert.equal(m.a.length, 2); assert.equal(m.b.length, 2); }
  const on = r.matches.flatMap(m => [...m.a, ...m.b]);
  assert.equal(r.byes.length, list.length - 4 * c, label + ': taukoja');
  assert.deepEqual([...on, ...r.byes].sort((x, y) => x - y), [...list].sort((x, y) => x - y), label + ': jokainen täsmälleen kerran');
}

test('Americano-kierros: jokainen pelaaja kerran, oikea määrä kenttiä ja taukoja (4–13 pelaajaa)', () => {
  for (let n = 4; n <= 13; n++) for (const seed of SEEDS) {
    const list = ids(n).map(i => i * 3);                   // tunnukset eivät ole 1..n
    const rounds = [];
    for (let k = 0; k < 3; k++) { const r = O.americanoRound(list, rounds, 4, lcg(seed + k)); checkRound(r, list, `n=${n} s=${seed}`); rounds.push(r); }
  }
});

test('Americano-ohjelma: tauot tasan (ero enintään 1) kaikilla pelaajamäärillä', () => {
  for (let n = 4; n <= 13; n++) for (const seed of SEEDS.slice(0, 3)) {
    const s = O.americanoSchedule(ids(n), O.roundsFor(n), { budgetMs: 0, now: clock(), rnd: lcg(seed) });
    assert.equal(s.length, O.roundsFor(n));
    s.forEach((r, i) => checkRound(r, ids(n), `n=${n} k=${i}`));
    const b = [...byeCounts(s, ids(n)).values()];
    assert.ok(Math.max(...b) - Math.min(...b) <= 1, `n=${n}: tauot ${b}`);
  }
});

test('Americano-ohjelma: 4, 5 ja 8 pelaajalla jokainen pari täsmälleen kerran', () => {
  for (const n of [4, 5, 8]) for (const seed of SEEDS) {
    const s = O.americanoSchedule(ids(n), O.roundsFor(n), { budgetMs: 50, now: clock(), rnd: lcg(seed) });
    const { partner, opp } = O.pairCounts(s);
    assert.equal(partner.size, n * (n - 1) / 2, `n=${n} s=${seed}`);
    assert.ok([...partner.values()].every(v => v === 1));
    assert.ok(Math.max(...opp.values()) <= 2, 'vastustajat tasaisesti');
  }
});

test('Americano-kierros välttää toistuvat parit: viimeinen kierros täydentää ohjelman', () => {
  // 8 pelaajan täydellinen ohjelma ilman viimeistä kierrosta → uuden kierroksen parit ovat juuri puuttuvat 4 paria
  for (const seed of SEEDS) {
    const full = O.americanoSchedule(ids(8), 7, { budgetMs: 50, now: clock(), rnd: lcg(seed) });
    const missing = full[6].matches.flatMap(m => [key(...m.a), key(...m.b)]).sort();
    const r = O.americanoRound(ids(8), full.slice(0, 6), 60, lcg(seed + 100));
    assert.deepEqual(r.matches.flatMap(m => [key(...m.a), key(...m.b)]).sort(), missing);
  }
});

test('Americano-kierros: vastustajat tasaisesti, kun parit eivät rajoita', () => {
  // 4 pelaajaa: aiemmin 1+2 vs 3+4 ja 1+3 vs 2+4 → ainoa uusi parijako 1+4 vs 2+3
  const prev = [
    { matches: [{ court: 1, a: [1, 2], b: [3, 4] }], byes: [] },
    { matches: [{ court: 1, a: [1, 3], b: [2, 4] }], byes: [] },
  ];
  for (const seed of SEEDS) {
    const r = O.americanoRound(ids(4), prev, 60, lcg(seed));
    const m = r.matches[0];
    assert.deepEqual([key(...m.a), key(...m.b)].sort(), ['1-4', '2-3']);
  }
  // 8 pelaajaa, ei aiempia kierroksia: kenttien vastustajat eivät toistu (kustannus 0 löytyy)
  const r8 = O.americanoRound(ids(8), [], 60, lcg(5));
  const { opp, partner } = O.pairCounts([r8]);
  assert.equal(partner.size, 4);
  assert.equal(opp.size, 8);
});

test('Americano-ohjelma: lisää hakuaikaa ei koskaan huononna tulosta', () => {
  const quality = s => { const { partner, opp } = O.pairCounts(s); const b = [...byeCounts(s, ids(7)).values()];
    return partner.size * 1000 - (Math.max(...b) - Math.min(...b)) * 100 - Math.max(0, ...opp.values()); };
  for (const seed of SEEDS) {
    const q0 = quality(O.americanoSchedule(ids(7), 11, { budgetMs: 0, now: clock(), rnd: lcg(seed) }));
    const q1 = quality(O.americanoSchedule(ids(7), 11, { budgetMs: 30, now: clock(), rnd: lcg(seed) }));
    assert.ok(q1 >= q0, `seed ${seed}: ${q1} < ${q0}`);
  }
});

test('Americano-ohjelma: haku loppuu hakuajan täyttyessä tai heti täydelliseen ohjelmaan', () => {
  let calls = 0; const counting = () => { calls++; return calls; };      // kello etenee 1 ms per kutsu
  O.americanoSchedule(ids(7), 11, { budgetMs: 20, now: counting, rnd: lcg(1) });
  assert.ok(calls >= 20 && calls <= 22, `kellon kutsuja ${calls}`);       // 7 pelaajaa: täydellistä ei löydy, koko aika käytetään
  calls = 0;
  O.americanoSchedule(ids(8), 7, { budgetMs: 1e9, now: counting, rnd: lcg(1) });
  assert.ok(calls < 1000, 'täydellinen ohjelma löytyy ja haku lopetetaan');
  calls = 0;
  O.americanoSchedule(ids(7), 11, { budgetMs: 0, now: counting, rnd: lcg(1) });
  assert.equal(calls, 2, 'hakuaika 0: yksi yritys');
});

test('Americano-ohjelma: oletuskello ja -satunnaisuus toimivat', () => {
  const s = O.americanoSchedule(ids(4), 3, { budgetMs: 1 });
  assert.equal(s.length, 3);
  const r = O.americanoRound(ids(5), []);
  checkRound(r, ids(5), 'oletukset');
});

test('tauot: vähiten taukoja ensin, sitten pisimpään pelanneet, sitten annettu järjestys', () => {
  const R = byes => ({ matches: [], byes });
  assert.deepEqual(O.pickByes(0, ids(5), []), []);
  assert.deepEqual(O.pickByes(-1, ids(5), []), []);
  assert.deepEqual(O.pickByes(2, [5, 4, 3, 2, 1], []), [5, 4], 'ei taukoja: järjestyksen mukaan');
  assert.deepEqual(O.pickByes(1, [5, 4, 3, 2, 1], [R([5])]), [4], 'tauolla ollut ohitetaan');
  assert.deepEqual(O.pickByes(2, [1, 2, 3, 4, 5], [R([1, 2]), R([3, 4]), R([5, 1])]), [2, 3], 'yksi tauko kullakin: aikaisin pidetty ensin');
  assert.deepEqual(O.pickByes(1, [3, 4, 5], [R([3]), R([4])]), [5], 'vähiten taukoja voittaa järjestyksen');
  assert.deepEqual(O.pickByes(1, [4, 3], [R([3]), R([4])]), [3], 'sama määrä: aiemmin tauolla ollut ensin');
  assert.deepEqual(O.pickByes(2, [9, 8, 7], [R([7]), R([7]), R([8])]), [9, 8]);
  assert.deepEqual(O.pickByes(1, [1, 2], [R([1]), R([]), R([2])]), [1], 'viimeisin tauko ratkaisee, ei ensimmäinen');
  assert.deepEqual(O.pickByes(1, [2, 1], [R([1]), R([2]), R([1, 2])]), [2], 'viimeisin tauko samalla kierroksella: järjestys ratkaisee');
});

test('parilaskurit: parit ja vastustajat avaimella pienempi-suurempi', () => {
  const { partner, opp, k } = O.pairCounts([
    { matches: [{ a: [2, 1], b: [4, 3] }], byes: [] },
    { matches: [{ a: [1, 2], b: [3, 5] }], byes: [] },
  ]);
  assert.equal(k(5, 3), '3-5');
  assert.equal(k(3, 5), '3-5');
  assert.deepEqual([...partner].sort(), [['1-2', 2], ['3-4', 1], ['3-5', 1]]);
  assert.deepEqual([...opp].sort(), [['1-3', 2], ['1-4', 1], ['1-5', 1], ['2-3', 2], ['2-4', 1], ['2-5', 1]]);
  assert.equal(O.pairCounts([]).partner.size, 0);
});

test('sekoitus: kaikki alkiot säilyvät, toistettava, Fisher–Yates', () => {
  const a = [1, 2, 3, 4, 5, 6];
  const s1 = O.shuffle([...a], lcg(9)), s2 = O.shuffle([...a], lcg(9));
  assert.deepEqual(s1, s2);
  assert.deepEqual([...s1].sort(), a);
  assert.deepEqual(O.shuffle([1, 2, 3, 4], () => 0), [2, 3, 4, 1]);
  assert.deepEqual(O.shuffle([1, 2, 3, 4], () => 0.9999), [1, 2, 3, 4]);
  assert.deepEqual(O.shuffle([1, 2, 3, 4], () => 0.5), [1, 4, 2, 3]);
  const arr = [1, 2, 3]; assert.equal(O.shuffle(arr, lcg(1)), arr, 'sekoittaa paikallaan');
  assert.deepEqual(O.shuffle([], lcg(1)), []);
  assert.equal(O.shuffle([1, 2, 3, 4, 5]).length, 5);
});

test('kierrosmäärä: jokainen ehtii pelata jokaisen kanssa', () => {
  assert.deepEqual([0, 3, 4, 5, 6, 7, 8, 9, 12, 13, 16].map(O.roundsFor), [0, 0, 3, 5, 8, 11, 7, 9, 11, 13, 15]);
  assert.deepEqual([0, 3, 4, 7, 8, 11, 12].map(O.courtsFor), [0, 0, 1, 1, 2, 2, 3]);
});

test('Mexicano: kentät järjestyksessä 1+4 vs 2+3, 5+8 vs 6+7', () => {
  const order = [8, 3, 5, 1, 7, 2, 6, 4];
  const r = O.mexicanoRound(ids(8), [], order);
  assert.deepEqual(r.matches.map(m => [m.court, m.a, m.b]), [[1, [8, 1], [3, 5]], [2, [7, 4], [2, 6]]]);
  assert.deepEqual(r.byes, []);
  checkRound(r, ids(8), 'mexicano');
});

test('Mexicano: tauolle taulukon alapäästä, vähiten taukoja pitäneet ensin', () => {
  const order = [5, 4, 3, 2, 1];
  let r = O.mexicanoRound(ids(5), [], order);
  assert.deepEqual(r.byes, [1], 'viimeinen tauolle');
  assert.deepEqual(r.matches[0].a, [5, 2]);
  r = O.mexicanoRound(ids(5), [{ matches: [], byes: [1] }], order);
  assert.deepEqual(r.byes, [2], 'jo tauolla ollut ohitetaan');
  assert.deepEqual([r.matches[0].a, r.matches[0].b], [[5, 1], [4, 3]], 'tauolla oleva ei ole kentällä');
  r = O.mexicanoRound(ids(6), [], [6, 5, 4, 3, 2, 1]);
  assert.deepEqual(r.byes.sort(), [1, 2]);
  assert.deepEqual(r.matches[0].a, [6, 3]);
  assert.deepEqual(r.matches[0].b, [5, 4]);
});

/* ---------- kolmas kierros ---------- */
test('sekoitus: Fisher–Yates käyttää täsmälleen n−1 satunnaislukua', () => {
  let calls = 0; const r = lcg(3); const counting = () => { calls++; return r(); };
  O.shuffle([1, 2, 3, 4, 5], counting);
  assert.equal(calls, 4);
});

test('Americano-ohjelma: oletuskello on oikea kello (hakuaika käytetään)', () => {
  const t = Date.now();
  O.americanoSchedule(ids(7), 11, { budgetMs: 40, rnd: lcg(1) });   // 7 pelaajaa: täydellistä ei löydy → koko hakuaika
  assert.ok(Date.now() - t >= 30, `haku kesti vain ${Date.now() - t} ms`);
});

/* Laadun regressiotesti: kiinteillä arvonnoilla parien kattavuus ja vastustajien tasaisuus
   eivät saa heiketä nykyisestä. Jos algoritmia tarkoituksella parannetaan, päivitä rajat. */
test('Americano-ohjelma: laatu ei heikkene (7 ja 9 pelaajaa, 10 arvontaa)', () => {
  for (const [n, minPairs, maxOpp] of [[7, 205, 38], [9, 360, 30]]) {
    let pairs = 0, opp = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = O.americanoSchedule(ids(n), O.roundsFor(n), { budgetMs: 20, now: clock(), rnd: lcg(seed) });
      const pc = O.pairCounts(s); pairs += pc.partner.size; opp += Math.max(...pc.opp.values());
    }
    assert.ok(pairs >= minPairs, `n=${n}: eri pareja ${pairs} < ${minPairs}`);
    assert.ok(opp <= maxOpp, `n=${n}: vastustajien toistot ${opp} > ${maxOpp}`);
  }
});

test('Americano-ohjelma: haku ei lopu ennen kuin kaikki parit on saatu mukaan', () => {
  // 7 pelaajaa: täydellistä ohjelmaa (kaikki parit + tasaiset vastustajat) ei löydy → koko hakuaika käytetään joka arvonnalla
  for (let seed = 1; seed <= 8; seed++) {
    let calls = 0;
    O.americanoSchedule(ids(7), 11, { budgetMs: 20, now: () => ++calls, rnd: lcg(seed) });
    assert.ok(calls >= 20, `seed ${seed}: haku lopetettiin ${calls} ms:n jälkeen`);
  }
});

/* ---------- Americanon vapaa pelijärjestys ---------- */
test('fillRounds: ohjelman puuttuvat kierrokset perään kopioina, avatut säilyvät', () => {
  const m = (a, b) => ({ matches: [{ court: 1, a, b, sa: null, sb: null }], byes: [] });
  const schedule = [m([1, 2], [3, 4]), m([1, 3], [2, 4]), m([1, 4], [2, 3])];
  const played = [{ matches: [{ court: 1, a: [1, 2], b: [3, 4], sa: 15, sb: 9 }], byes: [] }];
  const r = O.fillRounds(played, schedule);
  assert.equal(r.length, 3);
  assert.equal(r[0], played[0], 'kirjattu tulos säilyy');
  assert.deepEqual(r.slice(1), schedule.slice(1));
  r[1].matches[0].sa = 10;
  assert.equal(schedule[1].matches[0].sa, null, 'ohjelma ei muutu tuloksia kirjattaessa');
  assert.equal(played.length, 1, 'alkuperäinen lista ei muutu');
  const extra = [...r, m([1, 2], [3, 4])];
  assert.deepEqual(O.fillRounds(extra, schedule), extra, 'lisäkierros säilyy');
  assert.deepEqual(O.fillRounds(played, null), played, 'vanha turnaus ilman ohjelmaa');
  assert.deepEqual(O.fillRounds([], null), [], 'ei ohjelmaa eikä kierroksia');
});

test('nextOpenRound: seuraava kesken oleva, lopusta alkuun, ei nykyistä', () => {
  assert.equal(O.nextOpenRound([false, false, false], 0), 1);
  assert.equal(O.nextOpenRound([false, true, false], 0), 2, 'valmis kierros ohitetaan');
  assert.equal(O.nextOpenRound([false, false, true], 1), 0, 'jatkaa alusta');
  assert.equal(O.nextOpenRound([false, true, true], 2), 0);
  assert.equal(O.nextOpenRound([true, false, true], 1), -1, 'vain nykyinen kesken');
  assert.equal(O.nextOpenRound([true, true], 0), -1);
});

/* ---------- kokoonpanon korjaus ---------- */
test('swapPlayers: paikat vaihtuvat kentällä ja tauolla, tulokset pysyvät, alkuperäinen ei muutu', () => {
  const r = { matches: [{ court: 1, a: [1, 2], b: [3, 4], sa: 15, sb: 9 }, { court: 2, a: [5, 6], b: [7, 8], sa: null, sb: null }], byes: [9] };
  const before = JSON.stringify(r);
  assert.deepEqual(O.swapPlayers(r, 2, 7), { matches: [{ court: 1, a: [1, 7], b: [3, 4], sa: 15, sb: 9 }, { court: 2, a: [5, 6], b: [2, 8], sa: null, sb: null }], byes: [9] });
  const t = O.swapPlayers(r, 9, 3);
  assert.deepEqual([t.matches[0].b, t.byes], [[9, 4], [3]]);
  assert.equal(JSON.stringify(r), before);
});

test('redrawRounds: lukitut paikoillaan, muut arvotaan ne huomioiden', () => {
  const ids = [1, 2, 3, 4, 5];
  const pk = m => [m.a, m.b].map(p => [...p].sort().join('-'));
  for (let k = 0; k < 20; k++) {
    const rounds = O.americanoSchedule(ids, 5, { budgetMs: 200 });
    const locked = [true, false, true, false, false];
    const out = O.redrawRounds(ids, rounds, locked, { budgetMs: 200 });
    assert.equal(out.length, 5);
    assert.equal(out[0], rounds[0]); assert.equal(out[2], rounds[2]);
    for (const i of [1, 3, 4]) assert.notEqual(out[i], rounds[i]);
    out.forEach(r => assert.deepEqual([...r.matches.flatMap(m => [...m.a, ...m.b]), ...r.byes].sort(), ids));
    assert.deepEqual(out.flatMap(r => r.byes).sort(), ids, 'jokainen tauolla kerran');
    assert.ok(new Set(out.flatMap(r => r.matches.flatMap(pk))).size >= 9, 'parit eivät juuri toistu');
  }
});

test('redrawRounds: neljä pelaajaa, väärä ensimmäinen peli → loput parit ilman toistoa', () => {
  const ids = [1, 2, 3, 4];
  const rounds = O.americanoSchedule(ids, 3);
  const first = O.swapPlayers(rounds[0], rounds[0].matches[0].a[1], rounds[0].matches[0].b[0]);
  const out = O.redrawRounds(ids, [first, rounds[1], rounds[2]], [true, false, false]);
  const pairs = out.flatMap(r => r.matches.flatMap(m => [m.a, m.b].map(p => [...p].sort().join('-'))));
  assert.equal(new Set(pairs).size, 6);
});

test('americanoSchedule base: haku loppuu heti, kun lukitut ja uudet kierrokset yhdessä kattavat kaikki parit', () => {
  const ids = [1, 2, 3, 4];
  const base = O.americanoSchedule(ids, 1);
  let calls = 0;
  const out = O.americanoSchedule(ids, 2, { base, now: () => ++calls });
  assert.equal(out.length, 2, 'vain uudet kierrokset');
  assert.ok(calls <= 3, 'ei käytä koko hakuaikaa');
});

test('redrawRounds: kun kaikki on lukittu, mitään ei arvota', () => {
  const ids = [1, 2, 3, 4];
  const rounds = O.americanoSchedule(ids, 2);
  let draws = 0;
  assert.deepEqual(O.redrawRounds(ids, rounds, [true, true], { budgetMs: 0, rnd: () => { draws++; return Math.random(); } }), rounds);
  assert.equal(draws, 0);
});
