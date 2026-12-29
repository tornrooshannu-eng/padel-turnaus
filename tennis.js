'use strict';
/* Padel-turnaus: tennispisteiden laskenta (puhtaat funktiot, ei käyttöliittymää eikä tilaa).
   Ladataan selaimessa ennen app.js:ää; Nodessa (yksikkö- ja mutaatiotestit) require('./tennis.js'). */

/* ---------- tennispisteet: 0-15-30-40, pelit, erät, tiebreak ----------
   Ottelun kulku tallennetaan pistelokina (m.log = 'abba…', a/b = kumpi joukkue voitti pisteen).
   Kaikki muu (pelit, erät, voittaja) lasketaan lokista, joten peruminen on vain viimeisen merkin poisto.
   Valmiissa ottelussa m.sa / m.sb = voitetut erät. */
const TENNIS_DEFAULT = { sets: 3, games: 6, golden: true, stb: true, entry: 'sets', tb: 0 }; // entry: 'sets' = vain erätulokset, 'points' = piste kerrallaan
/* tb (vain loppuottelu): 0 = pelataan erät, 7 / 10 = erän sijaan tiebreak 7 tai 10 pisteeseen (2 pisteen erolla). */
const isTennis = T => !!T && T.format === 'tennis';
const tcfg = T => { const c = Object.assign({}, TENNIS_DEFAULT, (T && T.tennis) || {}); if (!(T && T.finalOf)) c.tb = 0; return c; };
// Pelataanko erä i pelkkinä pisteinä (tiebreak erän sijaan tai ratkaiseva supertiebreak)
const pointSet = (cfg, i) => !!cfg.tb || (cfg.sets === 3 && cfg.stb && i === 2);

function tennisReplay(log, cfg) {
  const need = cfg.sets === 3 ? 2 : 1;
  const sets = [], sw = [0, 0];
  let ga = 0, gb = 0, pa = 0, pb = 0, tb = false, stb = false, winner = null, used = 0;
  const newSet = () => { ga = gb = pa = pb = 0; stb = pointSet(cfg, sw[0] + sw[1]); tb = stb; };
  newSet();
  for (const ch of String(log || '')) {
    if (winner) break;
    used++;
    if (ch === 'a') pa++; else pb++;
    let g = null;
    if (tb) { const t = stb ? cfg.tb || 10 : 7; if (pa >= t && pa - pb >= 2) g = 'a'; else if (pb >= t && pb - pa >= 2) g = 'b'; }
    else if (pa >= 4 && (pa - pb >= 2 || cfg.golden)) g = 'a';
    else if (pb >= 4 && (pb - pa >= 2 || cfg.golden)) g = 'b';
    if (!g) continue;
    let setWon = null, tbp = null;
    if (stb) { setWon = g; tbp = [pa, pb]; ga = g === 'a' ? 1 : 0; gb = 1 - ga; }
    else {
      if (g === 'a') ga++; else gb++;
      if (tb) { setWon = g; tbp = [pa, pb]; }
      else if (ga >= cfg.games && ga - gb >= 2) setWon = 'a';
      else if (gb >= cfg.games && gb - ga >= 2) setWon = 'b';
      else if (ga === cfg.games && gb === cfg.games) tb = true;
    }
    pa = pb = 0;
    if (setWon) {
      sets.push({ a: ga, b: gb, tb: tbp, stb });
      sw[setWon === 'a' ? 0 : 1]++;
      if (sw[0] === need || sw[1] === need) winner = sw[0] === need ? 'a' : 'b';
      else newSet();
    }
  }
  const games = sets.reduce((s, x) => [s[0] + x.a, s[1] + x.b], [0, 0]);
  if (!winner) { games[0] += ga; games[1] += gb; }
  return { sets, sw, winner, games, pts: [pa, pb], ga, gb, tb, stb, used };
}
function tennisPointLabels(r) {
  const [a, b] = r.pts;
  if (r.tb) return [String(a), String(b)];
  if (a >= 3 && b >= 3) return a === b ? ['40', '40'] : a > b ? ['AD', '40'] : ['40', 'AD'];
  const L = ['0', '15', '30', '40'];
  return [L[a], L[b]];
}
// Erätulos tekstinä, esim. "6–4 6–7(5) [10–8]"; flip = joukkue b ensin
function setText(s, flip) {
  if (s.stb) { const [p, q] = flip ? [s.tb[1], s.tb[0]] : s.tb; return `[${p}–${q}]`; }
  const [x, y] = flip ? [s.b, s.a] : [s.a, s.b];
  return `${x}–${y}${s.tb && Math.min(...s.tb) ? `(${Math.min(...s.tb)})` : ''}`; // erätuloksina kirjatussa tiebreakissa pisteitä ei tiedetä (7–0)
}
const tennisScoreText = (r, flip) => r.sets.map(s => setText(s, flip)).join(' ');
// Näytettävät erät: pelatut + kesken jäänyt erä
const shownSets = r => r.winner ? r.sets : r.sets.concat(r.stb ? (r.pts[0] || r.pts[1] ? [{ stb: true, tb: [...r.pts] }] : []) : r.ga || r.gb ? [{ a: r.ga, b: r.gb }] : []);
/* Käsin syötetyt erätulokset → pisteloki (pelit vuorotellen, voittaja lopuksi). null = virheellinen tulos.
   partial: viimeinen erä saa olla kesken (esim. 3–2). Tiebreak-erän pisteitä ei tiedetä, joten se kirjataan 7–0. */
function setsToLog(list, cfg, partial = false) {
  const alt = (x, y, unit) => {
    const lo = Math.min(x, y), w = x > y ? 'a' : 'b';
    let s = '';
    for (let i = 0; i < lo; i++) s += unit('a') + unit('b');
    for (let i = lo; i < Math.max(x, y); i++) s += unit(w);
    return s;
  };
  const game = w => w.repeat(4), pt = w => w;
  let log = '';
  list.forEach(([x, y], i) => {
    if (pointSet(cfg, i)) log += alt(x, y, pt);
    else if (Math.max(x, y) === cfg.games + 1 && Math.min(x, y) === cfg.games) log += alt(cfg.games, cfg.games, game) + (x > y ? alt(7, 0, pt) : alt(0, 7, pt));
    else log += alt(x, y, game);
  });
  const r = tennisReplay(log, cfg);
  const same = (s, i) => s.stb ? s.tb[0] === list[i][0] && s.tb[1] === list[i][1] : s.a === list[i][0] && s.b === list[i][1];
  const n = list.length, last = list[n - 1];
  let ok = r.used === log.length && r.sets.length === n && r.sets.every(same);
  // kesken oleva viimeinen erä: aiemmat erät valmiit, viimeisen tilanne täsmää
  if (!ok && partial && n && !r.winner && r.used === log.length && r.sets.length === n - 1 && r.sets.every(same))
    ok = r.stb ? r.pts[0] === last[0] && r.pts[1] === last[1] : r.ga === last[0] && r.gb === last[1] && !r.tb;
  return ok ? log : null;
}
/* Ottelun voittaja lokista. Kesken lopetettu ottelu (end) ratkeaa johtotilanteen mukaan: erät, pelit, pisteet. w = null: tasan. */
function tennisResult(log, end, cfg) {
  const r = tennisReplay(log, cfg);
  if (r.winner || !end) return { r, w: r.winner };
  const d = (r.sw[0] - r.sw[1]) || (r.games[0] - r.games[1]) || (r.pts[0] - r.pts[1]);
  return { r, w: d > 0 ? 'a' : d < 0 ? 'b' : null };
}

// Tulos tekstinä, kesken lopetetussa ottelussa myös kesken jäänyt erä ja merkintä
/* T = ottelun turnaus (asetukset) */
const tennisMatchText = (m, T, flip) => { const { r } = tennisResult(m.log, !!m.end, tcfg(T)); return tennisScoreText({ sets: shownSets(r) }, flip) + (m.end && !r.winner ? ' (lopetettu)' : ''); };

// Stryker disable next-line all: Node-vienti, selaimessa ei käytössä
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TENNIS_DEFAULT, isTennis, tcfg, pointSet, tennisReplay, tennisPointLabels, setText, tennisScoreText, shownSets, setsToLog, tennisResult, tennisMatchText };
}
