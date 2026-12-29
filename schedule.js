'use strict';
/* Padel-turnaus: otteluohjelmat (puhtaat funktiot, ei käyttöliittymää eikä tilaa).
   Kentät ja kierrosmäärä, tauot, Americanon parijako ja koko ohjelma, Mexicanon kierros.
   Satunnaisuus (rnd) ja kello (now) annetaan parametrina, jotta testit ovat toistettavia.
   Ladataan selaimessa ennen app.js:ää; Nodessa require('./schedule.js'). */

/* Kentät: 4 pelaajaa per kenttä. Kierrokset: niin monta, että jokainen ehtii pelata
   jokaisen kanssa parina (parien määrä / pareja per kierros, pyöristettynä ylös). */
const courtsFor = n => Math.floor(n / 4);
function roundsFor(n) {
  const c = courtsFor(n);
  return c ? Math.ceil((n * (n - 1) / 2) / (2 * c)) : 0;
}

/* rnd = satunnaislukufunktio (0–1); testeissä toistettava */
function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- taukojen valinta ---------- */
function pickByes(count, order, rounds) {
  // order = kaikki pelaajat etusijajärjestyksessä (tasatilanteessa). Tauolle ne, joilla vähiten taukoja.
  if (count <= 0) return [];
  const byeCount = new Map(order.map(id => [id, 0]));
  const lastBye = new Map();
  rounds.forEach((r, i) => r.byes.forEach(id => { byeCount.set(id, (byeCount.get(id) || 0) + 1); lastBye.set(id, i); }));
  const idx = new Map(order.map((id, i) => [id, i]));
  const sorted = [...order].sort((a, b) =>
    byeCount.get(a) - byeCount.get(b) ||
    (lastBye.has(a) ? lastBye.get(a) : -1) - (lastBye.has(b) ? lastBye.get(b) : -1) ||
    idx.get(a) - idx.get(b));
  return sorted.slice(0, count);
}

/* ---------- Americano: mahdollisimman tasainen kumppani/vastustajajako ---------- */
function pairCounts(rounds) {
  const partner = new Map(), opp = new Map();
  const k = (a, b) => a < b ? a + '-' + b : b + '-' + a;
  const inc = (map, a, b) => map.set(k(a, b), (map.get(k(a, b)) || 0) + 1);
  for (const r of rounds) for (const m of r.matches) {
    inc(partner, m.a[0], m.a[1]); inc(partner, m.b[0], m.b[1]);
    for (const x of m.a) for (const y of m.b) inc(opp, x, y);
  }
  return { partner, opp, k };
}

/* ids = pelaajien tunnukset, rounds = aiemmat kierrokset */
function americanoRound(ids, rounds, restarts = 60, rnd = Math.random) {
  const courts = courtsFor(ids.length);
  const { partner, opp, k } = pairCounts(rounds);
  const pc = (a, b) => partner.get(k(a, b)) || 0;
  const oc = (a, b) => opp.get(k(a, b)) || 0;
  // Tauolle: vähiten taukoja; tasatilanteessa mieluiten ne, joilla on vähiten uusia pareja jäljellä
  const unmet = id => ids.filter(o => o !== id && pc(id, o) === 0).length;
  const byes = pickByes(ids.length - courts * 4, shuffle([...ids], rnd).sort((a, b) => unmet(a) - unmet(b)), rounds);
  const active = ids.filter(id => !byes.includes(id));
  // järjestys: [a0,a1,b0,b1, a0,a1,b0,b1, ...]
  const cost = arr => {
    let c = 0;
    for (let i = 0; i < arr.length; i += 4) {
      const [a0, a1, b0, b1] = arr.slice(i, i + 4);
      const p1 = pc(a0, a1), p2 = pc(b0, b1);
      c += 1000 * (p1 * p1 + p2 * p2);
      for (const x of [a0, a1]) for (const y of [b0, b1]) { const o = oc(x, y); c += 10 * o * o; }
    }
    return c;
  };
  let best = null, bestCost = Infinity;
  for (let t = 0; t < restarts && bestCost > 0; t++) {
    const arr = shuffle([...active], rnd);
    let c = cost(arr), improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
        if ((i >> 2) === (j >> 2) && ((i & 2) === (j & 2))) continue; // sama joukkue: ei muutosta
        [arr[i], arr[j]] = [arr[j], arr[i]];
        const nc = cost(arr);
        if (nc < c) { c = nc; improved = true; } else { [arr[i], arr[j]] = [arr[j], arr[i]]; }
      }
    }
    if (c < bestCost) { bestCost = c; best = [...arr]; }
  }
  const matches = [];
  for (let i = 0; i < courts; i++) {
    const g = best.slice(i * 4, i * 4 + 4);
    matches.push({ court: i + 1, a: [g[0], g[1]], b: [g[2], g[3]], sa: null, sb: null });
  }
  return { matches, byes };
}

/* Koko Americano-ohjelma etukäteen: useita yrityksiä, paras talteen.
   Tavoite: jokainen pelaa jokaisen kanssa parina, tauot tasan, vastustajat tasaisesti.
   opts: budgetMs = hakuaika, now = kello (ms), rnd = satunnaisluvut; testeissä toistettavat.
   base = jo lukitut kierrokset, jotka otetaan huomioon jaossa; palautetaan vain uudet R kierrosta. */
function americanoSchedule(ids, R, { budgetMs = 1500, now = () => performance.now(), rnd = Math.random, base = [] } = {}) {
  const n = ids.length, allPairs = n * (n - 1) / 2;
  const t0 = now();
  let best = null, bestScore = -Infinity;
  for (let attempt = 0; attempt === 0 || now() - t0 < budgetMs; attempt++) {
    const rounds = [...base];
    for (let r = 0; r < R; r++) rounds.push(americanoRound(ids, rounds, 12, rnd));
    const { partner, opp } = pairCounts(rounds);
    const b = new Map(ids.map(id => [id, 0]));
    rounds.forEach(r => r.byes.forEach(id => b.set(id, b.get(id) + 1)));
    const byeSpread = Math.max(...b.values()) - Math.min(...b.values());
    const oppMax = Math.max(0, ...opp.values());
    const score = partner.size * 1000 - byeSpread * 100 - oppMax;
    if (score > bestScore) { bestScore = score; best = rounds; }
    if (partner.size === Math.min(allPairs, rounds.length * courtsFor(n) * 2) && byeSpread <= 1 && oppMax <= 2) break;
  }
  return best.slice(base.length);
}

/* ---------- Mexicano: kierros annetusta järjestyksestä (sarjataulukko), kentittäin 1+4 vs 2+3 ----------
   order = kaikki pelaajat järjestyksessä (paras ensin). */
function mexicanoRound(ids, rounds, order) {
  const courts = courtsFor(ids.length);
  // Tasatilanteessa tauolle mieluummin taulukon alapäästä (käännetty järjestys)
  const byes = pickByes(ids.length - courts * 4, [...order].reverse(), rounds);
  const active = order.filter(id => !byes.includes(id));
  const matches = [];
  for (let i = 0; i < courts; i++) {
    const [p1, p2, p3, p4] = active.slice(i * 4, i * 4 + 4);
    matches.push({ court: i + 1, a: [p1, p4], b: [p2, p3], sa: null, sb: null });
  }
  return { matches, byes };
}

/* ---------- Americanon vapaa pelijärjestys ----------
   Koko ohjelma on auki alusta asti, joten tuloksen voi kirjata mihin tahansa otteluun. */
// Ohjelman puuttuvat kierrokset jo avattujen perään (kopioina; avattuja ei muuteta)
const fillRounds = (rounds, schedule) => rounds.concat(JSON.parse(JSON.stringify((schedule || []).slice(rounds.length))));
// Seuraava kesken oleva kierros kierroksen from jälkeen, lopusta jatketaan alusta. done = [onko kierros valmis]. -1 = ei muita.
function nextOpenRound(done, from) {
  for (let i = 1; i < done.length; i++) { const k = (from + i) % done.length; if (!done[k]) return k; }
  return -1;
}

/* ---------- kokoonpanon korjaus ----------
   Pelaajat x ja y vaihtavat paikkaa kierroksella (kentällä tai tauolla), joten jokainen on mukana täsmälleen kerran.
   Tulokset pysyvät paikoillaan. Palauttaa uuden kierroksen. */
function swapPlayers(round, x, y) {
  const sw = ids => ids.map(id => id === x ? y : id === y ? x : id);
  return { ...round, matches: round.matches.map(m => ({ ...m, a: sw(m.a), b: sw(m.b) })), byes: sw(round.byes) };
}
/* Arvo kierrokset uudelleen niiltä osin kuin locked[i] on epätosi. Lukitut säilyvät paikoillaan ja vaikuttavat jakoon. */
function redrawRounds(ids, rounds, locked, opts) {
  const base = rounds.filter((r, i) => locked[i]);
  const fresh = americanoSchedule(ids, rounds.length - base.length, { ...opts, base });
  return rounds.map((r, i) => locked[i] ? r : fresh.shift());
}

// Stryker disable next-line all: Node-vienti, selaimessa ei käytössä
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { courtsFor, roundsFor, shuffle, pickByes, pairCounts, americanoRound, americanoSchedule, mexicanoRound, fillRounds, nextOpenRound, swapPlayers, redrawRounds };
}
