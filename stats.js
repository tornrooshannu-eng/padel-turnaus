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
  const s = new Map();
  for (const p of T.players) s.set(p.id, { id: p.id, name: p.name, pts: 0, against: 0, played: 0, w: 0, d: 0, l: 0, byes: 0, setsW: 0, setsL: 0 });
  for (const r of T.rounds) {
    for (const id of r.byes) if (s.has(id)) s.get(id).byes++;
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
    }
  }
  const diff = x => x.pts - x.against;
  return [...s.values()].sort(ten
    ? (x, y) => y.w - x.w || (y.setsW - y.setsL) - (x.setsW - x.setsL) || diff(y) - diff(x) || byName(x.name, y.name)
    : (x, y) => y.pts - x.pts || y.w - x.w || diff(y) - diff(x) || byName(x.name, y.name));
}
// Pelaajan tulos lyhyesti: "24 p" tai tenniksessä "2/3 V"
// Sijoitukset: yhdessä ottelussa voittajapari jakaa 1. sijan ja häviäjät 3. sijan, muuten järjestysnumero
// Kiinteillä pareilla (tennisottelu / loppuottelu) tasatulokset jakavat sijan: 1 + paremmin sijoittuneiden määrä.
const fixedT = T => isTennis(T) && T.tennisMode === 'fixed';
const tkey = x => [x.w, x.setsW - x.setsL, x.pts - x.against];
const better = (x, y) => { const a = tkey(x), b = tkey(y); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
const placeOf = (T, rows, i) => fixedT(T) ? 1 + rows.filter(r => better(r, rows[i])).length : i + 1;
const winnerName = (T, rows) => fixedT(T) ? rows.filter((r, i) => placeOf(T, rows, i) === 1).map(r => r.name).join(" & ") : rows[0].name;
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
function rateTours(tours) {
  const P = new Map(); // key -> { name, r, games, hist: [{date, r}] }
  const get = (players, id) => {
    const name = nameIn(players, id), key = nameKey(name);
    if (!P.has(key)) P.set(key, { key, name, r: RATING_START, games: 0, hist: [] });
    return P.get(key);
  };
  for (const h of tours) {
    const touched = new Set();
    for (const r of h.rounds) for (const m of r.matches) {
      const res = matchResult(m, h);
      if (!res) continue;
      const A = m.a.map(id => get(h.players, id)), B = m.b.map(id => get(h.players, id));
      const ra = (A[0].r + A[1].r) / 2, rb = (B[0].r + B[1].r) / 2;
      const exp = 1 / (1 + Math.pow(10, (rb - ra) / 400));
      const delta = RATING_K * (res.share - exp);
      A.forEach(p => { p.r += delta; p.games++; touched.add(p); });
      B.forEach(p => { p.r -= delta; p.games++; touched.add(p); });
    }
    touched.forEach(p => p.hist.push({ date: h.date, r: p.r, tid: h.id }));
  }
  return P;
}

// Stryker disable next-line all: Node-vienti, selaimessa ei käytössä
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { byName, nameIn, nameKey, RATING_START, RATING_K, isScored, computeStandings, fixedT, placeOf, winnerName, scoreLabel, matchResult, rateTours };
}
