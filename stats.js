'use strict';
/* Padel-turnaus: sarjataulukko, sijoitukset ja ranking (puhtaat funktiot, ei käyttöliittymää eikä tilaa).
   Tarvitsee tennis.js:n. Ladataan selaimessa tennis.js:n jälkeen ja ennen app.js:ää;
   Nodessa (yksikkö- ja mutaatiotestit) require('./stats.js'). */
/* global isTennis, tcfg, tennisResult, tennisMatchText */
// Stryker disable next-line all: Node-tuonti, selaimessa tennis.js on jo ladattu
if (typeof module !== 'undefined' && module.exports && typeof tennisResult === 'undefined') {
  Object.assign(globalThis, require('./tennis.js'));
}

const byName = (a, b) => a.localeCompare(b, 'fi');
const nameIn = (players, id) => (players.find(p => p.id === id) || { name: '?' }).name;
const nameKey = n => String(n).toLocaleLowerCase('fi');
const RATING_START = 1000, RATING_K = 40;

/* Onko ottelulla kelvollinen tulos turnauksen T säännöillä. */
function isScored(m, T) {
  if (isTennis(T)) return Number.isInteger(m.sa) && Number.isInteger(m.sb) && (m.sa !== m.sb || !!m.end);
  return Number.isInteger(m.sa) && Number.isInteger(m.sb) && m.sa >= 0 && m.sb >= 0 && m.sa + m.sb === T.points;
}

/* ---------- sarjataulukko ----------
   Pisteturnaus: pisteet, voitot, piste-ero. Tennis: voitot, erä-ero, peliero (pts = voitetut pelit). */
function computeStandings(T) {
  const ten = isTennis(T), cfg = ten ? tcfg(T) : null;
  const s = new Map(), results = []; // results: kirjatut ottelut keskinäisiä otteluita varten
  for (const p of T.players) s.set(p.id, { id: p.id, name: p.name, pts: 0, against: 0, played: 0, w: 0, d: 0, l: 0, byes: 0, setsW: 0, setsL: 0 });
  for (const r of T.rounds) {
    // tauko lasketaan vasta, kun kierrosta on pelattu (Americanossa koko ohjelma on auki alusta asti)
    if (r.matches.some(m => isScored(m, T))) for (const id of r.byes) if (s.has(id)) s.get(id).byes++;
    for (const m of r.matches) {
      if (!isScored(m, T)) continue;
      let A = m.sa, B = m.sb, cmp = A - B;
      if (ten) { const o = tennisResult(m.log, !!m.end, tcfg(T)); [A, B] = o.r.games; cmp = o.w === 'a' ? 1 : o.w === 'b' ? -1 : 0; }
      const add = (ids, own, opp, sOwn, sOpp, c) => ids.forEach(id => {
        const x = s.get(id); if (!x) return;
        x.pts += own; x.against += opp; x.played++;
        if (ten) { x.setsW += sOwn; x.setsL += sOpp; }
        if (c > 0) x.w++; else if (c < 0) x.l++; else x.d++;
      });
      add(m.a, A, B, m.sa, m.sb, cmp);
      add(m.b, B, A, m.sb, m.sa, -cmp);
      results.push({ m, A, B, cmp });
    }
  }
  const rows = [...s.values()];
  // Tasatilanteen ratkaisu: keskinäiset ottelut (voitot, sitten piste-/peliero) niissä otteluissa,
  // joissa samassa tasatilanteessa olevat pelasivat toisiaan vastaan.
  const tied = (x, y) => cmpKeys(mainKey(T, x), mainKey(T, y)) === 0;
  for (const x of rows) x.h2h = [0, 0];
  for (const { m, A, B, cmp } of results) {
    const side = (ids, opp, own, other, c) => ids.forEach(id => {
      const x = s.get(id);
      if (!x || !opp.some(o => s.has(o) && tied(s.get(o), x))) return;
      if (c > 0) x.h2h[0]++;
      x.h2h[1] += own - other;
    });
    side(m.a, m.b, A, B, cmp);
    side(m.b, m.a, B, A, -cmp);
  }
  return rows.sort((x, y) => cmpKeys(rankKey(T, x), rankKey(T, y)) || byName(x.name, y.name));
}
/* Järjestysavaimet (suurempi parempi). Pisteturnaus: pisteet, voitot, piste-ero.
   Tennis: voitot, erä-ero, peliero. rankKey lisää perään keskinäiset ottelut. */
const mainKey = (T, x) => isTennis(T) ? [x.w, x.setsW - x.setsL, x.pts - x.against] : [x.pts, x.w, x.pts - x.against];
const rankKey = (T, x) => [...mainKey(T, x), ...x.h2h];
const cmpKeys = (a, b) => { const i = a.findIndex((v, k) => v !== b[k]); return i < 0 ? 0 : b[i] - a[i]; };
// Pelaajan tulos lyhyesti: "24 p" tai tenniksessä "2/3 V"
// Sijoitukset: tasatulokset jakavat sijan (1 + paremmin sijoittuneiden määrä), esim. 1., 1., 3.
// Kaikissa muodoissa (myös kiinteät parit) ratkaisevat järjestysavain ja keskinäiset ottelut.
const fixedT = T => isTennis(T) && T.tennisMode === 'fixed';
const placeOf = (T, rows, i) => 1 + rows.filter(r => cmpKeys(rankKey(T, r), rankKey(T, rows[i])) < 0).length;
const winnerName = (T, rows) => rows.filter((r, i) => placeOf(T, rows, i) === 1).map(r => r.name).join(" & ");
const scoreLabel = (T, row) => isTennis(T) ? `${row.w}/${row.played} V` : `${row.pts} p`;

/* Ottelun tulos yhtenäisessä muodossa kaikille pistelaskuille:
   aw/bw = voittiko joukkue, share = A:n "tulososuus" rankingiin (0–1), margin = voiton selvyys (0–1),
   own/opp = pisteet (vain pisteturnauksissa), txt(flip) = tulos tekstinä. */
function matchResult(m, h) {
  if (!isScored(m, h)) return null;
  if (isTennis(h)) {
    const { r, w } = tennisResult(m.log, !!m.end, tcfg(h));
    const [ga, gb] = r.games, aw = w === 'a', bw = w === 'b';
    const margin = w ? Math.max(0, ga + gb ? (aw ? ga - gb : gb - ga) / (ga + gb) : 0) : 0;
    const ws = 0.6 + 0.4 * margin; // voittaja saa aina yli puolet, selvä voitto enemmän
    return { aw, bw, share: w ? (aw ? ws : 1 - ws) : 0.5, margin, tennis: true, txt: flip => tennisMatchText(m, h, flip) };
  }
  if (m.sa + m.sb === 0) return null;
  return { aw: m.sa > m.sb, bw: m.sb > m.sa, share: m.sa / (m.sa + m.sb), margin: Math.abs(m.sa - m.sb) / h.points,
    own: m.sa, opp: m.sb, txt: flip => flip ? `${m.sb}–${m.sa}` : `${m.sa}–${m.sb}` };
}

/* Elo-tyyppinen ranking otteluista: joukkueen vahvuus = pelaajien keskiarvo,
   tours = valmiit turnaukset aikajärjestyksessä (vanhin ensin).
   tulos = pisteosuus (esim. 15–9 → 0,625), joten myös voiton marginaali vaikuttaa. */
function rateTours(tours, onMatch) {
  const P = new Map(); // key -> { name, r, games, hist: [{date, r}] }
  const get = (players, id) => {
    const name = nameIn(players, id), key = nameKey(name);
    if (!P.has(key)) P.set(key, { key, name, r: RATING_START, games: 0, hist: [] });
    return P.get(key);
  };
  for (const h of tours) {
    const touched = new Set();
    for (const r of h.rounds) for (const m of r.matches) {
      // ennuste myös pelaamattomalle ottelulle; pelaaja kirjataan rankingiin vasta ensimmäisestä tuloksesta
      const peek = id => P.get(nameKey(nameIn(h.players, id))) || { r: RATING_START, games: 0 };
      const pa = m.a.map(peek), pb = m.b.map(peek);
      const avg = ps => ps.reduce((t, p) => t + p.r, 0) / ps.length; // 1v1: yksi pelaaja
      const ra = avg(pa), rb = avg(pb);
      const exp = 1 / (1 + Math.pow(10, (rb - ra) / 400));
      if (onMatch) onMatch(m, exp, [...pa, ...pb].some(p => p.games < PRED_MIN_GAMES));
      const res = matchResult(m, h);
      if (!res) continue;
      const A = m.a.map(id => get(h.players, id)), B = m.b.map(id => get(h.players, id));
      const delta = RATING_K * (res.share - exp);
      A.forEach(p => { p.r += delta; p.games++; touched.add(p); });
      B.forEach(p => { p.r -= delta; p.games++; touched.add(p); });
    }
    touched.forEach(p => p.hist.push({ date: h.date, r: p.r, tid: h.id }));
  }
  return P;
}

/* ---------- otteluennuste ----------
   Ennuste = A-parin voittotodennäköisyys samalla Elo-kaavalla kuin ranking, pelaajien rankingista
   juuri ennen ottelua (aiemmat turnaukset ja saman turnauksen aiemmat ottelut).
   tours = turnaukset aikajärjestyksessä; palauttaa Map(ottelu → { pa, unsure }).
   unsure = jollakin pelaajalla alle PRED_MIN_GAMES pelattua ottelua. */
const PRED_MIN_GAMES = 3, UPSET_LIMIT = 0.3;
function predictMatches(tours) {
  const out = new Map();
  rateTours(tours, (m, pa, unsure) => out.set(m, { pa, unsure }));
  return out;
}
/* Voittajan ennuste (0–1) tai null, jos ottelulla ei ole voittajaa. */
function winnerChance(pred, res) {
  if (!pred || !res || res.aw === res.bw) return null;
  return res.aw ? pred.pa : 1 - pred.pa;
}
const isUpset = (pred, res) => { const c = winnerChance(pred, res); return c !== null && c < UPSET_LIMIT; };

/* ---------- head-to-head: kahden pelaajan vertailu ----------
   ka, kb = pelaajien avaimet (nameKey), tours = valmiit turnaukset vanhin ensin.
   vs: ottelut vastakkain (a/b = voitot, d = tasapelit, ptsA/ptsB = pisteet pisteotteluista, pg = niiden määrä,
       list = ottelut: w = 'a' | 'b' | null, score pelaajan a näkökulmasta, a/b = joukkueet)
   mates: ottelut samassa parissa (diff = piste-ero yhteensä, pg = pisteotteluiden määrä)
   tours: yhteiset turnaukset ilman loppuotteluita (a/b = parempi sijoitus, tied = sama sija)
   Tennisottelun tulos ei ole samaa mittakaavaa, joten se ei ole mukana pisteissä. */
function headToHead(tours, ka, kb) {
  const out = { vs: { g: 0, a: 0, b: 0, d: 0, ptsA: 0, ptsB: 0, pg: 0, list: [] },
    mates: { g: 0, w: 0, d: 0, l: 0, diff: 0, pg: 0 }, tours: { n: 0, a: 0, b: 0, tied: 0 } };
  for (const h of tours) {
    const [pa, pb] = [ka, kb].map(k => h.players.find(p => nameKey(p.name) === k));
    if (!pa || !pb) continue;
    if (!h.finalOf) {
      const rows = computeStandings(h);
      const [x, y] = [pa, pb].map(p => placeOf(h, rows, rows.findIndex(r => r.id === p.id)));
      out.tours.n++; out.tours[x < y ? 'a' : y < x ? 'b' : 'tied']++;
    }
    for (const r of h.rounds) for (const m of r.matches) {
      const res = matchResult(m, h);
      const side = id => m.a.includes(id) ? 'a' : m.b.includes(id) ? 'b' : null;
      const sa = side(pa.id), sb = side(pb.id);
      if (!res || !sa || !sb) continue;
      const flip = sa === 'b', won = flip ? res.bw : res.aw, lost = flip ? res.aw : res.bw;
      const own = flip ? res.opp : res.own, opp = flip ? res.own : res.opp;
      const t = sa === sb ? out.mates : out.vs;
      t.g++;
      if (!res.tennis) t.pg++;
      if (t === out.mates) {
        t[won ? 'w' : lost ? 'l' : 'd']++;
        if (!res.tennis) t.diff += own - opp;
      } else {
        t[won ? 'a' : lost ? 'b' : 'd']++;
        if (!res.tennis) { t.ptsA += own; t.ptsB += opp; }
        t.list.push({ h, w: won ? 'a' : lost ? 'b' : null, score: res.txt(flip), a: flip ? m.b : m.a, b: flip ? m.a : m.b });
      }
    }
  }
  return out;
}

// Stryker disable next-line all: Node-vienti, selaimessa ei käytössä
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { byName, nameIn, nameKey, RATING_START, RATING_K, isScored, computeStandings, fixedT, placeOf, winnerName, scoreLabel, matchResult, rateTours,
    PRED_MIN_GAMES, UPSET_LIMIT, predictMatches, winnerChance, isUpset, headToHead };
}
