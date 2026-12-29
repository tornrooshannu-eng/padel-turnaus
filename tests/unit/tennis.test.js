'use strict';
// Tennispisteiden yksikkötestit (node:test). Aja juuresta: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../tennis.js');

const CFG = { sets: 3, games: 6, golden: true, stb: true, entry: 'points' };   // oletus: paras 3:sta, supertiebreak
const game = w => w.repeat(4);                                                // peli nollaan
const games = (w, n) => game(w).repeat(n);

test('peli: neljä pistettä peräkkäin voittaa pelin', () => {
  const r = T.tennisReplay(game('a'), CFG);
  assert.equal(r.ga, 1);
  assert.equal(r.gb, 0);
  assert.deepEqual(r.pts, [0, 0]);
});

test('erä 6–0 ja ottelu 2–0', () => {
  const r = T.tennisReplay(games('a', 12), CFG);
  assert.equal(r.winner, 'a');
  assert.deepEqual(r.sw, [2, 0]);
  assert.deepEqual(r.sets.map(s => [s.a, s.b]), [[6, 0], [6, 0]]);
});

test('pistetilanteen tekstit 0–15–30–40', () => {
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('', CFG)), ['0', '0']);
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('a', CFG)), ['15', '0']);
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('aab', CFG)), ['30', '15']);
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('aaa', CFG)), ['40', '0']);
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('aabbb', CFG)), ['30', '40']);
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('abbb', CFG)), ['15', '40']);
});

test('erätulokset → loki → samat erät takaisin', () => {
  const log = T.setsToLog([[6, 4], [6, 3]], CFG);
  assert.ok(log);
  const r = T.tennisReplay(log, CFG);
  assert.equal(r.winner, 'a');
  assert.deepEqual(r.sets.map(s => [s.a, s.b]), [[6, 4], [6, 3]]);
});

test('mahdoton erätulos hylätään', () => {
  assert.equal(T.setsToLog([[6, 5]], CFG), null);
  assert.equal(T.setsToLog([[8, 2]], CFG), null);
});

test('erätulos tekstinä', () => {
  const r = T.tennisReplay(T.setsToLog([[6, 4], [3, 6], [10, 8]], CFG), CFG);
  assert.equal(T.tennisScoreText(r), '6–4 3–6 [10–8]');
});

/* ---------- toinen kierros: mutaatiotestauksen paljastamat aukot ---------- */
const alt = (n, a, b) => (a + b).repeat(n);                                  // vuorotellen n kertaa
const toSixAll = alt(6, game('a'), game('b'));                               // 6–6 (pelit vuorotellen)
const ONE = { ...CFG, sets: 1 };
const AD = { ...CFG, golden: false };
const NOSTB = { ...CFG, stb: false };
const FOUR = { ...CFG, games: 4 };

test('kultainen piste: 40–40 jälkeen seuraava piste ratkaisee', () => {
  assert.deepEqual(T.tennisPointLabels(T.tennisReplay('aaabbb', CFG)), ['40', '40']);
  assert.equal(T.tennisReplay('aaabbba', CFG).ga, 1);
  assert.equal(T.tennisReplay('aaabbbb', CFG).gb, 1);
});

test('etu (AD): peli vaatii kahden pisteen eron', () => {
  let r = T.tennisReplay('aaabbba', AD);
  assert.equal(r.ga, 0);
  assert.deepEqual(T.tennisPointLabels(r), ['AD', '40']);
  r = T.tennisReplay('aaabbbab', AD);
  assert.deepEqual(T.tennisPointLabels(r), ['40', '40']);
  r = T.tennisReplay('aaabbbb', AD);
  assert.deepEqual(T.tennisPointLabels(r), ['40', 'AD']);
  assert.equal(T.tennisReplay('aaabbbaa', AD).ga, 1);
  assert.equal(T.tennisReplay('aaabbbbb', AD).gb, 1);
  assert.equal(T.tennisReplay('aaabbbababab', AD).ga, 0, 'etu vaihtuu, peli jatkuu');
});

test('erä vaatii kahden pelin eron: 6–5 ei riitä, 7–5 riittää', () => {
  const to65 = alt(5, game('a'), game('b')) + game('a');
  let r = T.tennisReplay(to65, CFG);
  assert.equal(r.sets.length, 0);
  assert.deepEqual([r.ga, r.gb], [6, 5]);
  r = T.tennisReplay(to65 + game('a'), CFG);
  assert.deepEqual(r.sets.map(s => [s.a, s.b]), [[7, 5]]);
  r = T.tennisReplay(alt(5, game('a'), game('b')) + game('b') + game('b'), CFG);
  assert.deepEqual(r.sets.map(s => [s.a, s.b]), [[5, 7]]);
});

test('tiebreak 6–6:ssa: pisteet numeroina, 7 pisteeseen kahden eron kanssa', () => {
  let r = T.tennisReplay(toSixAll, CFG);
  assert.equal(r.tb, true);
  assert.equal(r.stb, false);
  r = T.tennisReplay(toSixAll + 'aaab', CFG);
  assert.deepEqual(T.tennisPointLabels(r), ['3', '1']);
  r = T.tennisReplay(toSixAll + alt(6, 'a', 'b') + 'a', CFG);     // 7–6 tiebreakissa: ei vielä
  assert.equal(r.sets.length, 0);
  r = T.tennisReplay(toSixAll + alt(6, 'a', 'b') + 'aa', CFG);    // 8–6
  assert.deepEqual(r.sets[0], { a: 7, b: 6, tb: [8, 6], stb: false });
  r = T.tennisReplay(toSixAll + 'bbbbbbb', CFG);                   // 0–7
  assert.deepEqual(r.sets[0], { a: 6, b: 7, tb: [0, 7], stb: false });
  assert.equal(r.tb, false, 'uusi erä alkaa normaalina');
});

test('kultainen piste ei koske tiebreakia', () => {
  const r = T.tennisReplay(toSixAll + 'aaabbbba', CFG);   // 4–4 tiebreakissa
  assert.equal(r.sets.length, 0);
  assert.deepEqual(r.pts, [4, 4]);
});

test('supertiebreak erissä 1–1: 10 pisteeseen kahden eron kanssa', () => {
  const oneAll = games('a', 6) + games('b', 6);
  let r = T.tennisReplay(oneAll, CFG);
  assert.deepEqual(r.sw, [1, 1]);
  assert.equal(r.stb, true);
  assert.equal(r.tb, true);
  r = T.tennisReplay(oneAll + alt(9, 'a', 'b') + 'a', CFG);        // 10–9: jatkuu
  assert.equal(r.winner, null);
  r = T.tennisReplay(oneAll + alt(9, 'a', 'b') + 'aa', CFG);       // 11–9
  assert.equal(r.winner, 'a');
  assert.deepEqual(r.sets[2], { a: 1, b: 0, tb: [11, 9], stb: true });
  r = T.tennisReplay(oneAll + 'b'.repeat(10), CFG);
  assert.equal(r.winner, 'b');
  assert.deepEqual(r.sets[2], { a: 0, b: 1, tb: [0, 10], stb: true });
  assert.deepEqual(r.games, [6, 7], 'supertiebreak lasketaan yhdeksi peliksi');
});

test('ilman supertiebreakia kolmas erä on normaali erä', () => {
  const r = T.tennisReplay(games('a', 6) + games('b', 6), NOSTB);
  assert.equal(r.stb, false);
  assert.equal(r.tb, false);
  assert.equal(T.tennisReplay(games('a', 6) + games('b', 6) + games('a', 6), NOSTB).winner, 'a');
});

test('supertiebreak vain paras kolmesta -otteluissa ja vain erissä 1–1', () => {
  assert.equal(T.tennisReplay(games('a', 6), CFG).stb, false, 'erät 1–0');
  assert.equal(T.tennisReplay('', CFG).stb, false);
  assert.equal(T.tennisReplay('', ONE).stb, false);
});

test('yksi erä: ensimmäinen erävoitto ratkaisee ottelun', () => {
  const r = T.tennisReplay(games('b', 6), ONE);
  assert.equal(r.winner, 'b');
  assert.deepEqual(r.sw, [0, 1]);
  assert.equal(T.tennisReplay(games('a', 5), ONE).winner, null);
});

test('neljän pelin erä: 4–2 voittaa, tiebreak 4–4:ssä', () => {
  assert.deepEqual(T.tennisReplay(games('a', 4), FOUR).sets.map(s => [s.a, s.b]), [[4, 0]]);
  assert.equal(T.tennisReplay(alt(4, game('a'), game('b')), FOUR).tb, true);
  assert.equal(T.tennisReplay(alt(3, game('a'), game('b')) + game('a'), FOUR).sets.length, 0, '4–3 ei riitä');
});

test('ottelun jälkeiset pisteet ohitetaan (used)', () => {
  const log = games('a', 12);
  const r = T.tennisReplay(log + 'bbbb', CFG);
  assert.equal(r.used, log.length);
  assert.equal(r.winner, 'a');
  assert.equal(T.tennisReplay(undefined, CFG).used, 0);
});

test('pelit yhteensä: valmiit erät + kesken oleva erä', () => {
  const r = T.tennisReplay(games('a', 6) + games('b', 2) + game('a'), CFG);
  assert.deepEqual(r.games, [7, 2]);
  assert.deepEqual([r.ga, r.gb], [1, 2]);
  assert.deepEqual(T.tennisReplay(games('a', 12) , CFG).games, [12, 0]);
});

test('tulosteksti: käännetty järjestys ja tiebreakin pisteet', () => {
  const log = toSixAll + alt(5, 'a', 'b') + 'aa' + games('b', 6) + 'a'.repeat(10);
  const r = T.tennisReplay(log, CFG);
  assert.equal(T.tennisScoreText(r), '7–6(5) 0–6 [10–0]');
  assert.equal(T.tennisScoreText(r, true), '6–7(5) 6–0 [0–10]');
  // erätuloksina kirjatussa tiebreakissa pisteitä ei tiedetä: ei sulkuja
  const r2 = T.tennisReplay(T.setsToLog([[7, 6], [6, 7]], CFG), CFG);
  assert.equal(T.tennisScoreText(r2), '7–6 6–7');
});

test('näytettävät erät: kesken oleva erä mukana, valmiissa ottelussa vain pelatut', () => {
  let r = T.tennisReplay(games('a', 6) + game('b'), CFG);
  assert.deepEqual(T.shownSets(r).map(s => [s.a, s.b]), [[6, 0], [0, 1]]);
  r = T.tennisReplay(games('a', 6), CFG);
  assert.equal(T.shownSets(r).length, 1, 'uusi erä ei vielä alkanut');
  r = T.tennisReplay(games('a', 6) + games('b', 6), CFG);
  assert.equal(T.shownSets(r).length, 2, 'supertiebreak ei vielä alkanut');
  r = T.tennisReplay(games('a', 6) + games('b', 6) + 'ab', CFG);
  assert.deepEqual(T.shownSets(r)[2], { stb: true, tb: [1, 1] });
  r = T.tennisReplay(games('a', 6) + games('b', 6) + 'b', CFG);
  assert.deepEqual(T.shownSets(r)[2], { stb: true, tb: [0, 1] });
  r = T.tennisReplay(games('a', 12) + game('b'), CFG);
  assert.equal(T.shownSets(r).length, 2);
});

test('erätulokset: tiebreak-erät, b:n voitot ja supertiebreak', () => {
  const ok = (list, cfg = CFG) => {
    const log = T.setsToLog(list, cfg);
    assert.ok(log, JSON.stringify(list) + ' pitäisi kelvata');
    return T.tennisReplay(log, cfg);
  };
  assert.deepEqual(ok([[7, 5], [7, 6]]).sets.map(s => [s.a, s.b]), [[7, 5], [7, 6]]);
  assert.equal(ok([[4, 6], [6, 7]]).winner, 'b');
  assert.equal(ok([[4, 6], [6, 7]]).sets[1].tb.join(), '0,7');
  assert.deepEqual(ok([[6, 4], [4, 6], [12, 10]]).sets[2].tb, [12, 10]);
  assert.equal(ok([[6, 4], [4, 6], [8, 10]]).winner, 'b');
  assert.equal(ok([[6, 4], [4, 6], [6, 4]], NOSTB).winner, 'a');
  assert.equal(ok([[6, 4]], ONE).winner, 'a');
  assert.equal(ok([[4, 2]], { ...FOUR, sets: 1 }).winner, 'a');
  assert.equal(ok([[5, 4]], { ...FOUR, sets: 1 }).sets[0].tb.join(), '7,0');
});

test('erätulokset: mahdottomat hylätään', () => {
  const no = (list, cfg = CFG, partial = false) => assert.equal(T.setsToLog(list, cfg, partial), null, JSON.stringify(list));
  no([[6, 4], [4, 6], [10, 9]]);          // supertiebreak vaatii kahden eron
  no([[6, 4], [4, 6], [9, 7]]);           // supertiebreak 10:een
  no([[6, 0], [6, 0], [6, 0]]);           // ottelu ratkesi jo
  no([[7, 7]]);
  no([[6, 6]]);                            // keskeneräinen ilman partial
  no([[6, 4], [6, 3]], ONE);               // yhden erän ottelussa vain yksi erä
  no([[6, 4]], FOUR);                      // 4 pelin erässä 6–4 mahdoton
  no([[0, 5]], FOUR);                      // 4 pelin erä päättyy jo 0–4:ään
  no([[4, 2], [0, 5]], FOUR);
  no([[6, 4], [0, 4]], FOUR);
});

test('erätulokset: kesken oleva viimeinen erä (partial)', () => {
  const log = T.setsToLog([[6, 4], [3, 2]], CFG, true);
  assert.ok(log);
  const r = T.tennisReplay(log, CFG);
  assert.deepEqual([r.ga, r.gb], [3, 2]);
  assert.equal(T.setsToLog([[6, 4], [3, 2]], CFG), null, 'ilman partial-tilaa kesken oleva erä ei kelpaa');
  assert.ok(T.setsToLog([[6, 4], [4, 6], [5, 3]], CFG, true), 'kesken oleva supertiebreak');
  assert.equal(T.setsToLog([[6, 4], [6, 6]], CFG, true), null, '6–6 on jo tiebreak, ei pelitilanne');
  assert.equal(T.setsToLog([[6, 4], [6, 1]], CFG, true), T.setsToLog([[6, 4], [6, 1]], CFG), 'valmis ottelu kelpaa myös partial-tilassa');
  assert.equal(T.setsToLog([[6, 4], [4, 6], [10, 8], [1, 0]], CFG, true), null);
  assert.equal(T.setsToLog([[3, 2]], CFG, true) !== null, true);
  assert.equal(T.setsToLog([[9, 2]], CFG, true), null);
  assert.equal(T.setsToLog([[6, 4], [2, 4], [2, 5]], CFG, true), null, 'keskimmäinen erä 2–4 ei ole valmis erä');
  assert.equal(T.setsToLog([[4, 4]], { ...FOUR, sets: 1 }, true), null, '4–4 on jo tiebreak');
});

test('kesken lopetettu ottelu: johtaja erien, pelien ja pisteiden mukaan', () => {
  const w = (log, end = true) => T.tennisResult(log, end, CFG).w;
  assert.equal(w(games('a', 6) + games('b', 2)), 'a', 'erät 1–0');
  assert.equal(w(games('b', 6)), 'b');
  assert.equal(w(games('a', 6) + games('b', 6) + 'ab'), null, 'erät 1–1, supertiebreak 1–1: tasan');
  assert.equal(w(games('a', 6) + games('b', 6) + 'aab'), 'a', 'supertiebreakin pisteet ratkaisevat');
  assert.equal(w(games('a', 3) + games('b', 2)), 'a', 'pelit 3–2');
  assert.equal(w(games('a', 2) + games('b', 3)), 'b');
  assert.equal(w(game('a') + game('b') + 'aab'), 'a', 'pisteet 2–1');
  assert.equal(w(game('a') + game('b') + 'abb'), 'b');
  assert.equal(w(game('a') + game('b')), null, 'täysin tasan');
  assert.equal(w(games('a', 3), false), null, 'ei lopetettu: ei voittajaa ennen ottelun loppua');
  assert.equal(w(games('b', 12), false), 'b');
  assert.equal(w(games('b', 12), true), 'b', 'valmis ottelu: voittaja vaikka merkitty lopetetuksi');
  const res = T.tennisResult(games('a', 3), true, CFG);
  assert.deepEqual([res.r.ga, res.r.gb], [3, 0]);
});

test('asetukset: oletukset ja tennistunnistus', () => {
  assert.deepEqual(T.tcfg({}), { sets: 3, games: 6, golden: true, stb: true, entry: 'sets', tb: 0 });
  assert.deepEqual(T.tcfg(null), T.TENNIS_DEFAULT);
  assert.deepEqual(T.tcfg({ tennis: { sets: 1, golden: false } }), { sets: 1, games: 6, golden: false, stb: true, entry: 'sets', tb: 0 });
  assert.notEqual(T.tcfg({}), T.TENNIS_DEFAULT, 'palauttaa kopion');
  assert.equal(T.isTennis({ format: 'tennis' }), true);
  assert.equal(T.isTennis({ format: 'americano' }), false);
  assert.equal(T.isTennis(null), false);
});

/* ---------- loppuottelu: tiebreak erän sijaan (cfg.tb) ---------- */
const TB7 = { ...CFG, sets: 1, tb: 7 };
const pts = (w, n) => w.repeat(n);

test('tiebreak erän sijaan: vain loppuottelussa', () => {
  assert.equal(T.tcfg({ tennis: { tb: 7 } }).tb, 0, 'tavallinen tennisottelu ei käytä tiebreak-muotoa');
  assert.equal(T.tcfg({ tennis: { tb: 7 }, finalOf: 'x' }).tb, 7);
  assert.equal(T.tcfg({ tennis: { tb: 10 }, finalOf: 'x' }).tb, 10);
  assert.equal(T.tcfg({ finalOf: 'x' }).tb, 0, 'oletuksena erä');
});

test('pisteinä pelattava erä: tiebreak-muoto tai ratkaiseva supertiebreak', () => {
  assert.equal(T.pointSet(TB7, 0), true);
  assert.equal(T.pointSet({ ...CFG, tb: 10 }, 1), true);
  assert.equal(T.pointSet(CFG, 2), true);
  assert.equal(T.pointSet(CFG, 1), false);
  assert.equal(T.pointSet({ ...CFG, stb: false }, 2), false);
  assert.equal(T.pointSet({ ...CFG, sets: 1 }, 2), false);
});

test('tiebreak 7: alusta asti pisteet, 7 pisteeseen kahden eron kanssa', () => {
  let r = T.tennisReplay(pts('a', 4), TB7);
  assert.equal(r.tb, true);
  assert.equal(r.stb, true);
  assert.deepEqual(T.tennisPointLabels(r), ['4', '0']);
  assert.equal(r.ga, 0, 'pisteet eivät muutu peleiksi');
  r = T.tennisReplay(pts('ab', 6) + 'a', TB7);
  assert.equal(r.winner, null, '7–6 ei riitä');
  assert.deepEqual(r.pts, [7, 6]);
  r = T.tennisReplay(pts('ab', 6) + 'aa', TB7);
  assert.equal(r.winner, 'a');
  assert.deepEqual(r.sets, [{ a: 1, b: 0, tb: [8, 6], stb: true }]);
  r = T.tennisReplay(pts('b', 7), TB7);
  assert.equal(r.winner, 'b');
  assert.equal(T.tennisScoreText(r), '[0–7]');
  assert.equal(T.tennisScoreText(r, true), '[7–0]');
});

test('tiebreak 10: 9–7 ei riitä, 10–8 riittää', () => {
  const c = { ...TB7, tb: 10 };
  assert.equal(T.tennisReplay(pts('ab', 7) + 'aa', c).winner, null);
  const r = T.tennisReplay(pts('ab', 8) + 'aa', c);
  assert.equal(r.winner, 'a');
  assert.deepEqual(r.sets[0].tb, [10, 8]);
});

test('paras kolmesta tiebreakista: jokainen erä on tiebreak', () => {
  const c = { ...CFG, tb: 7, stb: false };
  const r = T.tennisReplay(pts('a', 7) + pts('b', 7) + pts('ab', 5) + 'bb', c);
  assert.equal(r.winner, 'b');
  assert.deepEqual(r.sw, [1, 2]);
  assert.deepEqual(r.sets.map(s => s.tb), [[7, 0], [0, 7], [5, 7]]);
  assert.equal(T.tennisScoreText(r), '[7–0] [0–7] [5–7]');
});

test('tiebreakin lopputulos kirjattuna → loki', () => {
  const log = T.setsToLog([[7, 5]], TB7);
  assert.equal(T.tennisReplay(log, TB7).winner, 'a');
  assert.ok(T.setsToLog([[9, 11]], TB7));
  assert.equal(T.setsToLog([[7, 6]], TB7), null, 'yhden pisteen ero ei riitä');
  assert.equal(T.setsToLog([[6, 4]], TB7), null, 'kumpikaan ei ole 7:ssä');
  assert.equal(T.setsToLog([[9, 5]], TB7), null, 'peli olisi päättynyt jo 7–3');
  assert.equal(T.setsToLog([[4, 3]], TB7, true).length, 7, 'kesken oleva tiebreak');
  assert.equal(T.setsToLog([[10, 8]], { ...TB7, tb: 10 }).length, 18);
});

test('tiebreak-loppuottelu lopetettuna kesken: pisteiden johtaja voittaa', () => {
  const res = T.tennisResult('aab', true, TB7);
  assert.equal(res.w, 'a');
  assert.equal(T.tennisMatchText({ log: 'aab', end: true }, { format: 'tennis', finalOf: 'x', tennis: TB7 }), '[2–1] (lopetettu)');
});
