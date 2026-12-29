'use strict';
// Sarjataulukon, sijoitusten ja rankingin yksikkötestit (node:test). Aja juuresta: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../stats.js');

const P = names => names.map((name, i) => ({ id: i + 1, name }));
const M = (a, b, sa, sb, extra = {}) => ({ court: 1, a, b, sa, sb, ...extra });
const tour = (matchesPerRound, opts = {}) => ({
  id: opts.id || 't1', date: opts.date || '2026-09-01T15:00:00.000Z', format: 'americano', points: 24,
  players: P(opts.names || ['Antti', 'Pekka', 'Juha', 'Mikko']), finished: true,
  rounds: matchesPerRound.map(ms => ({ matches: ms, byes: [] })), ...opts,
});

test('sarjataulukko: pisteet, voitot ja järjestys', () => {
  const rows = S.computeStandings(tour([[M([1, 2], [3, 4], 15, 9)]]));
  assert.deepEqual(rows.map(r => r.name), ['Antti', 'Pekka', 'Juha', 'Mikko']);
  assert.equal(rows[0].pts, 15);
  assert.equal(rows[0].w, 1);
  assert.equal(rows[2].pts, 9);
  assert.equal(rows[2].l, 1);
});

test('sarjataulukko: tauot lasketaan', () => {
  const T = tour([[M([1, 2], [3, 4], 12, 12)]], { names: ['A', 'B', 'C', 'D', 'E'] });
  T.rounds[0].byes = [5];
  const e = S.computeStandings(T).find(r => r.name === 'E');
  assert.equal(e.byes, 1);
  assert.equal(e.played, 0);
});

test('sijoitus: parit, joilla samat pisteet, voitot ja piste-ero, jakavat sijan', () => {
  const T = tour([[M([1, 2], [3, 4], 15, 9)]]);
  const rows = S.computeStandings(T);
  assert.deepEqual(rows.map((r, i) => S.placeOf(T, rows, i)), [1, 1, 3, 3]);
  assert.equal(S.winnerName(T, rows), 'Antti & Pekka');
});

test('sijoitus: keskinäinen ottelu ratkaisee tasapisteet', () => {
  // A ja C päätyvät tasan (24 p, 1 voitto, ±0), mutta C voitti A:n keskinäisessä ottelussa.
  const Tr = tour([
    [M([3, 2], [1, 4], 14, 10)],  // C+B 14–10 A+D, E tauolla
    [M([1, 2], [4, 5], 14, 10)],  // A+B 14–10 D+E, C tauolla
    [M([3, 5], [2, 4], 10, 14)],  // C+E 10–14 B+D, A tauolla
  ], { names: ['A', 'B', 'C', 'D', 'E'] });
  const rows = S.computeStandings(Tr);
  const by = n => rows.find(r => r.name === n);
  assert.deepEqual([by('A').pts, by('A').w, by('A').pts - by('A').against], [24, 1, 0]);
  assert.deepEqual([by('C').pts, by('C').w, by('C').pts - by('C').against], [24, 1, 0]);
  assert.deepEqual(by('C').h2h, [1, 4]);
  assert.deepEqual(by('A').h2h, [0, -4]);
  assert.deepEqual(rows.map(r => r.name), ['B', 'D', 'C', 'A', 'E'], 'C ennen A:ta aakkosista huolimatta');
  assert.deepEqual(rows.map((r, i) => S.placeOf(Tr, rows, i)), [1, 2, 3, 4, 5]);
});

test('sijoitus: tasan myös keskinäisissä otteluissa → jaettu sija', () => {
  const Tr = tour([
    [M([1, 2], [3, 4], 16, 8)],   // Antti+Pekka 16–8 Juha+Mikko
    [M([3, 2], [1, 4], 16, 8)],   // Juha+Pekka 16–8 Antti+Mikko
  ]);
  const rows = S.computeStandings(Tr);
  const place = n => S.placeOf(Tr, rows, rows.findIndex(r => r.name === n));
  assert.deepEqual(['Pekka', 'Antti', 'Juha', 'Mikko'].map(place), [1, 2, 2, 4]);
  assert.equal(S.winnerName(Tr, rows), 'Pekka');
});

test('sijoitus: tasapeli keskinäisessä ottelussa ei ole voitto', () => {
  // Kaikki ottelut tasan: A ja B 36 p, C, D ja E 24 p. D ja E pelasivat toisiaan vastaan (tasapeli),
  // C ei pelannut kummankaan kanssa vastakkain → keskinäiset ottelut eivät erottele, sija jaetaan.
  const Tr = tour([
    [M([5, 2], [4, 1], 12, 12)],
    [M([1, 2], [3, 4], 12, 12)],
    [M([1, 2], [3, 5], 12, 12)],
  ], { names: ['A', 'B', 'C', 'D', 'E'] });
  Tr.rounds[0].byes = [3]; Tr.rounds[1].byes = [5]; Tr.rounds[2].byes = [4];
  const rows = S.computeStandings(Tr);
  assert.deepEqual(rows.find(r => r.name === 'D').h2h, [0, 0]);
  assert.deepEqual(rows.map(r => r.name), ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(rows.map((r, i) => S.placeOf(Tr, rows, i)), [1, 1, 3, 3, 3]);
});

test('ranking: voittajat nousevat ja häviäjät laskevat yhtä paljon', () => {
  const R = S.rateTours([tour([[M([1, 2], [3, 4], 18, 6)]])]);
  const r = n => R.get(n.toLowerCase()).r;
  assert.ok(r('Antti') > 1000);
  assert.ok(r('Juha') < 1000);
  assert.equal(r('Antti') - 1000, 1000 - r('Juha'));
});

/* ---------- toinen kierros: mutaatiotestauksen paljastamat aukot ---------- */
const T = require('../../tennis.js');
const CFG = { sets: 3, games: 6, golden: true, stb: true, entry: 'points' };
const games = (w, n) => w.repeat(4 * n);
// tennisottelu lokista (sa/sb = erävoitot, kuten sovellus tallentaa)
const TM = (a, b, log, end = false) => {
  const { r } = T.tennisResult(log, end, CFG);
  const m = { court: 1, a, b, log, sa: r.winner || end ? r.sw[0] : null, sb: r.winner || end ? r.sw[1] : null };
  if (end) m.end = true;
  return m;
};
const tennisTour = (matches, mode = 'rotate', names = ['Antti', 'Pekka', 'Juha', 'Mikko']) =>
  ({ id: 'x', date: '2026-09-01T10:00:00.000Z', format: 'tennis', tennis: CFG, tennisMode: mode, points: 24, finished: true,
    players: P(names), rounds: [{ matches, byes: [] }] });

test('tuloksen hyväksyntä: pistepeli', () => {
  const T24 = { format: 'americano', points: 24 };
  assert.equal(S.isScored(M([1, 2], [3, 4], 15, 9), T24), true);
  assert.equal(S.isScored(M([1, 2], [3, 4], 24, 0), T24), true);
  assert.equal(S.isScored(M([1, 2], [3, 4], 0, 24), T24), true);
  assert.equal(S.isScored(M([1, 2], [3, 4], 15, 10), T24), false, 'summa ei täsmää');
  assert.equal(S.isScored(M([1, 2], [3, 4], 25, -1), T24), false, 'negatiivinen');
  assert.equal(S.isScored(M([1, 2], [3, 4], -1, 25), T24), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], 15, null), T24), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], null, 9), T24), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], 14.5, 9.5), T24), false, 'ei kokonaisluku');
});

test('tuloksen hyväksyntä: tennis', () => {
  const TT = { format: 'tennis' };
  assert.equal(S.isScored(M([1, 2], [3, 4], 2, 0), TT), true);
  assert.equal(S.isScored(M([1, 2], [3, 4], 0, 1), TT), true);
  assert.equal(S.isScored(M([1, 2], [3, 4], 1, 1), TT), false, 'tasan ilman lopetusta = kesken');
  assert.equal(S.isScored(M([1, 2], [3, 4], 1, 1, { end: true }), TT), true, 'lopetettu tasatilanteessa');
  assert.equal(S.isScored(M([1, 2], [3, 4], null, null), TT), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], 2, null), TT), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], null, 2), TT), false);
});

test('sarjataulukko: tasapisteissä ratkaisevat voitot, sitten piste-ero, sitten nimi', () => {
  const names = ['Ö', 'B', 'A', 'C', 'D', 'E', 'F', 'G'];
  // kierros 1: Ö+B 16–8 A+C, D+E 12–12 F+G ; kierros 2: Ö+A 8–16 B+D, C+E 12–12 F+G
  const rows = S.computeStandings(tour([
    [M([1, 2], [3, 4], 16, 8), M([5, 6], [7, 8], 12, 12)],
    [M([1, 3], [2, 5], 8, 16), M([4, 6], [7, 8], 12, 12)],
  ], { names }));
  const by = n => rows.find(r => r.name === n);
  assert.deepEqual([by('B').pts, by('B').w, by('B').against], [32, 2, 16]);
  assert.deepEqual([by('E').pts, by('E').w, by('E').d, by('E').l], [24, 0, 2, 0]);
  assert.deepEqual([by('Ö').pts, by('Ö').w, by('Ö').l, by('Ö').against], [24, 1, 1, 24]);
  assert.deepEqual([by('D').pts, by('D').w, by('D').d], [28, 1, 1]);
  // pisteet: B 32, D 28, sitten 24 pistettä: Ö (1 voitto) ennen G/F/E (0 voittoa, tasapelit) ja C, A
  assert.deepEqual(rows.map(r => r.name), ['B', 'D', 'Ö', 'E', 'F', 'G', 'C', 'A']);
});

test('sarjataulukko: piste-ero ratkaisee, kun pisteet ja voitot tasan', () => {
  // Pistepelissä piste-ero eroaa vain, jos otteluita on eri määrä (tauot).
  // A: 1 ottelu 20–4. B: 14–10 ja 6–18 → myös 20 pistettä ja 1 voitto, mutta piste-ero −8.
  const Tr = tour([
    [M([2, 3], [4, 5], 20, 4)],
    [M([1, 3], [4, 5], 14, 10)],
    [M([1, 4], [3, 5], 6, 18)],
  ], { names: ['B', 'A', 'C', 'D', 'E'] });
  Tr.rounds[0].byes = [1]; Tr.rounds[1].byes = [2]; Tr.rounds[2].byes = [2];
  const rows = S.computeStandings(Tr);
  const a = rows.find(r => r.name === 'A'), b = rows.find(r => r.name === 'B');
  assert.deepEqual([a.pts, a.w, a.against, a.byes], [20, 1, 4, 2]);
  assert.deepEqual([b.pts, b.w, b.l, b.against, b.byes], [20, 1, 1, 28, 1]);
  assert.ok(rows.indexOf(a) < rows.indexOf(b));
});

test('sarjataulukko: suomalainen aakkosjärjestys viimeisenä ratkaisijana', () => {
  const rows = S.computeStandings(tour([[M([1, 2], [3, 4], 12, 12)]], { names: ['Öljy', 'Ähtäri', 'Zeta', 'Aada'] }));
  assert.deepEqual(rows.map(r => r.name), ['Aada', 'Zeta', 'Ähtäri', 'Öljy']);
  assert.ok(S.byName('Ä', 'Z') > 0 && S.byName('A', 'B') < 0 && S.byName('Ö', 'Ä') > 0);
});

test('sarjataulukko: kirjaamattomat ja virheelliset tulokset ohitetaan', () => {
  const rows = S.computeStandings(tour([[M([1, 2], [3, 4], null, null)], [M([1, 3], [2, 4], 20, 3)]]));
  for (const r of rows) { assert.equal(r.played, 0); assert.equal(r.pts, 0); assert.equal(r.w + r.d + r.l, 0); }
});

test('sarjataulukko: tuntemattomat pelaajatunnukset ohitetaan', () => {
  const Tr = tour([[M([1, 2], [3, 99], 15, 9)]]);
  Tr.rounds[0].byes = [98];
  const rows = S.computeStandings(Tr);
  assert.equal(rows.length, 4);
  assert.equal(rows.find(r => r.name === 'Juha').pts, 9);
  assert.equal(rows.find(r => r.name === 'Mikko').played, 0);
});

test('sarjataulukko tenniksessä: pelit, erät ja järjestys voitot → erä-ero → peliero', () => {
  const rows = S.computeStandings(tennisTour([
    TM([1, 2], [3, 4], games('a', 6) + games('b', 6) + 'a'.repeat(10)),   // A,B voittavat 6–0 0–6 [10–0]
  ]));
  const a = rows.find(r => r.name === 'Antti'), j = rows.find(r => r.name === 'Juha');
  assert.deepEqual([a.w, a.l, a.setsW, a.setsL, a.pts, a.against, a.played], [1, 0, 2, 1, 7, 6, 1]);
  assert.deepEqual([j.w, j.l, j.setsW, j.setsL, j.pts, j.against], [0, 1, 1, 2, 6, 7]);
  assert.deepEqual(rows.map(r => r.name), ['Antti', 'Pekka', 'Juha', 'Mikko']);
  // useampi ottelu: erä-ero ratkaisee voittojen ollessa tasan
  const r2 = S.computeStandings(tennisTour([
    TM([1, 2], [3, 4], games('a', 12)),                                     // A,P 2–0
    TM([3, 4], [1, 2], games('a', 6) + games('b', 6) + 'a'.repeat(10)),    // J,M 2–1
  ]));
  assert.deepEqual(r2.map(r => r.name), ['Antti', 'Pekka', 'Juha', 'Mikko'], 'A,P erä-ero +1, J,M −1');
  // peliero ratkaisee, kun voitot ja erä-ero tasan (kaksi kenttää: 6–0 6–0 vs 6–4 6–4)
  const r3 = S.computeStandings({ ...tennisTour([], 'rotate', ['Ö', 'Ä', 'E', 'F', 'A', 'B', 'C', 'D']),
    rounds: [{ matches: [TM([1, 2], [3, 4], games('a', 12)), TM([5, 6], [7, 8], (games('a', 1) + games('b', 1)).repeat(4) + games('a', 2) + (games('a', 1) + games('b', 1)).repeat(4) + games('a', 2))], byes: [] }] });
  const x = r3.find(r => r.name === 'Ö'), y = r3.find(r => r.name === 'A');
  assert.deepEqual([x.w, x.setsW - x.setsL, x.pts - x.against], [1, 2, 12]);
  assert.deepEqual([y.w, y.setsW - y.setsL, y.pts - y.against], [1, 2, 4]);
  assert.deepEqual(r3.map(r => r.name), ['Ä', 'Ö', 'A', 'B', 'C', 'D', 'E', 'F']);
});

test('sarjataulukko tenniksessä: lopetettu tasaottelu on tasapeli', () => {
  const rows = S.computeStandings(tennisTour([TM([1, 2], [3, 4], games('a', 1) + games('b', 1), true)]));
  for (const r of rows) { assert.equal(r.d, 1); assert.equal(r.w + r.l, 0); }
  const r2 = S.computeStandings(tennisTour([TM([1, 2], [3, 4], games('a', 2) + games('b', 1), true)]));
  assert.equal(r2.find(r => r.name === 'Antti').w, 1, 'lopetettu: johtaja voittaa');
  assert.equal(r2.find(r => r.name === 'Juha').l, 1);
});

test('kiinteät parit: voittajat jakavat 1. sijan, häviäjät 3. sijan', () => {
  const Tt = tennisTour([TM([1, 4], [2, 3], games('b', 12))], 'fixed');
  const rows = S.computeStandings(Tt);
  const place = n => S.placeOf(Tt, rows, rows.findIndex(r => r.name === n));
  assert.deepEqual(['Pekka', 'Juha', 'Antti', 'Mikko'].map(place), [1, 1, 3, 3]);
  assert.equal(S.winnerName(Tt, rows), 'Juha & Pekka', 'aakkosjärjestyksessä');
  // tasan (lopetettu tasatilanteessa): kaikki jakavat 1. sijan
  const T2 = tennisTour([TM([1, 2], [3, 4], games('a', 1) + games('b', 1), true)], 'fixed');
  const rows2 = S.computeStandings(T2);
  assert.deepEqual(rows2.map((r, i) => S.placeOf(T2, rows2, i)), [1, 1, 1, 1]);
  assert.equal(S.winnerName(T2, rows2).split(' & ').length, 4);
});

test('kiinteät parit: sija ratkeaa voitoista, sitten erä- ja pelierosta', () => {
  const Tt = tennisTour([
    TM([1, 2], [3, 4], games('a', 12)),                                     // A,P 2–0
    TM([1, 3], [2, 4], games('b', 6) + games('a', 6) + 'a'.repeat(10)),    // A,J 2–1
  ], 'fixed');
  const rows = S.computeStandings(Tt);
  const place = n => S.placeOf(Tt, rows, rows.findIndex(r => r.name === n));
  assert.equal(place('Antti'), 1);                     // 2 voittoa
  assert.equal(place('Pekka'), 2);                     // 1 voitto, erät 2–2 +2? (2–0 ja 1–2) = +1
  assert.equal(place('Juha'), 3);                      // 1 voitto, erät 0–2 ja 2–1 = −1
  assert.equal(place('Mikko'), 4);
  assert.equal(S.winnerName(Tt, rows), 'Antti');
  // pelkkä peliero erottaa (voitot ja erät tasan)
  const T3 = tennisTour([TM([1, 2], [3, 4], games('a', 6) + games('b', 4) + games('a', 2), true)], 'fixed');
  const rows3 = S.computeStandings(T3);
  assert.deepEqual(rows3.map((r, i) => S.placeOf(T3, rows3, i)), [1, 1, 3, 3]);
});

test('sijat ja voittaja vaihtuvilla pareilla tenniksessä: tasatulokset jakavat sijan', () => {
  const Tt = tennisTour([TM([1, 4], [2, 3], games('b', 12))], 'rotate');
  const rows = S.computeStandings(Tt);
  assert.deepEqual(rows.map((r, i) => S.placeOf(Tt, rows, i)), [1, 1, 3, 3]);
  assert.equal(S.winnerName(Tt, rows), 'Juha & Pekka');
  assert.equal(S.fixedT(Tt), false);
  assert.equal(S.fixedT({ format: 'americano', tennisMode: 'fixed' }), false);
  assert.equal(S.winnerName(tour([[M([1, 2], [3, 4], 15, 9)]]), S.computeStandings(tour([[M([1, 2], [3, 4], 15, 9)]]))), 'Antti & Pekka');
});

test('vaihtuvat parit tenniksessä: erä-ero ratkaisee ennen peli-eroa ja keskinäisiä otteluita', () => {
  const tb = w => games('a', 5) + games('b', 5) + games(w, 1) + games(w === 'a' ? 'b' : 'a', 1) + w.repeat(7); // 7–6
  const Tt = tennisTour([
    { court: 1, a: [1, 2], b: [3, 4], log: games('a', 4) + games('b', 6) + tb('b') },        // Juha+Mikko 6–4, 7–6
    { court: 1, a: [1, 3], b: [2, 4], log: games('b', 2) + games('a', 6) + games('a', 4) + games('b', 6) + 'a'.repeat(10) }, // Antti+Juha 6–2, 4–6, 10–0
  ]);
  for (const m of Tt.rounds[0].matches) { const { r } = T.tennisResult(m.log, false, CFG); m.sa = r.sw[0]; m.sb = r.sw[1]; }
  const rows = S.computeStandings(Tt);
  const by = n => rows.find(r => r.name === n);
  // Antti ja Mikko: 1 voitto ja pelit 21–21, mutta erät Antti 2–3, Mikko 3–2
  assert.deepEqual([by('Antti').w, by('Antti').setsW, by('Antti').setsL, by('Antti').pts, by('Antti').against], [1, 2, 3, 21, 21]);
  assert.deepEqual([by('Mikko').w, by('Mikko').setsW, by('Mikko').setsL, by('Mikko').pts, by('Mikko').against], [1, 3, 2, 21, 21]);
  assert.deepEqual(rows.map(r => r.name), ['Juha', 'Mikko', 'Antti', 'Pekka']);
  assert.deepEqual(rows.map((r, i) => S.placeOf(Tt, rows, i)), [1, 2, 3, 4]);
  assert.equal(S.fixedT(Tt), false);
  assert.equal(S.fixedT({ ...Tt, tennisMode: 'fixed' }), true);
});

test('tuloksen nimike', () => {
  const tt = tennisTour([]);
  assert.equal(S.scoreLabel(tt, { w: 2, played: 3, pts: 30 }), '2/3 V');
  assert.equal(S.scoreLabel({ format: 'americano' }, { w: 2, played: 3, pts: 30 }), '30 p');
});

test('ottelun tulos: pistepeli', () => {
  const Tp = { format: 'americano', points: 24 };
  const r = S.matchResult(M([1, 2], [3, 4], 18, 6), Tp);
  assert.deepEqual({ ...r, txt: undefined }, { aw: true, bw: false, share: 0.75, margin: 0.5, own: 18, opp: 6, txt: undefined });
  assert.equal(r.txt(false), '18–6');
  assert.equal(r.txt(true), '6–18');
  const d = S.matchResult(M([1, 2], [3, 4], 12, 12), Tp);
  assert.deepEqual([d.aw, d.bw, d.share, d.margin], [false, false, 0.5, 0]);
  const l = S.matchResult(M([1, 2], [3, 4], 4, 20), Tp);
  assert.deepEqual([l.aw, l.bw], [false, true]);
  assert.equal(S.matchResult(M([1, 2], [3, 4], 15, 10), Tp), null, 'virheellinen');
  assert.equal(S.matchResult(M([1, 2], [3, 4], 0, 0), { format: 'americano', points: 0 }), null, 'ei pisteitä');
});

test('ottelun tulos: tennis (osuus 0,6–1,0 pelieron mukaan)', () => {
  const Tt = tennisTour([]);
  const r = S.matchResult(TM([1, 2], [3, 4], games('a', 12)), Tt);
  assert.deepEqual([r.aw, r.bw, r.margin, r.share, r.tennis], [true, false, 1, 1, true]);
  assert.equal(r.txt(false), '6–0 6–0');
  assert.equal(r.txt(true), '0–6 0–6');
  const b = S.matchResult(TM([1, 2], [3, 4], games('a', 4) + games('b', 6) + games('b', 6)), Tt);   // 4–6 0–6: pelit 4–12
  assert.deepEqual([b.aw, b.bw, b.margin], [false, true, 0.5]);
  assert.equal(b.share, 1 - (0.6 + 0.4 * 0.5));
  const c = S.matchResult(TM([1, 2], [3, 4], (games('a', 1) + games('b', 1)).repeat(6) + 'a'.repeat(7) + games('a', 6)), Tt);   // 7–6 6–0
  assert.equal(c.margin, 7 / 19);
  const t = S.matchResult(TM([1, 2], [3, 4], games('a', 1) + games('b', 1), true), Tt);
  assert.deepEqual([t.aw, t.bw, t.share, t.margin], [false, false, 0.5, 0]);
  assert.equal(t.txt(false), '1–1 (lopetettu)');
  const z = S.matchResult({ ...TM([1, 2], [3, 4], 'ab', true) }, Tt);   // lopetettu ilman pelejä, pisteet tasan
  assert.deepEqual([z.share, z.margin], [0.5, 0]);
  const p = S.matchResult(TM([1, 2], [3, 4], 'aab', true), Tt);          // lopetettu, johto pisteissä, ei pelejä
  assert.deepEqual([p.aw, p.margin, p.share], [true, 0, 0.6]);
  assert.equal(S.matchResult(TM([1, 2], [3, 4], games('a', 3)), Tt), null, 'kesken');
});

test('ranking: tarkat arvot (Elo, K = 40, tulos = pisteosuus)', () => {
  const t1 = tour([[M([1, 2], [3, 4], 18, 6)]], { id: 'a', date: '2026-09-01T10:00:00Z' });
  const R = S.rateTours([t1]);
  const r = n => R.get(n).r;
  assert.equal(r('antti'), 1010);           // 40 * (0,75 − 0,5)
  assert.equal(r('juha'), 990);
  // toinen turnaus: odotusarvo vahvuuserosta (ra − rb = 20)
  const t2 = tour([[M([1, 2], [3, 4], 12, 12)]], { id: 'b', date: '2026-09-08T10:00:00Z' });
  const R2 = S.rateTours([t1, t2]);
  const exp = 1 / (1 + Math.pow(10, (990 - 1010) / 400));
  const delta = 40 * (0.5 - exp);
  assert.ok(Math.abs(R2.get('antti').r - (1010 + delta)) < 1e-9);
  assert.ok(Math.abs(R2.get('mikko').r - (990 - delta)) < 1e-9);
  assert.ok(delta < 0, 'vahvempi pari menettää tasapelissä');
  assert.equal(S.RATING_START, 1000);
  assert.equal(S.RATING_K, 40);
});

test('ranking: joukkueen vahvuus on pelaajien keskiarvo', () => {
  const t1 = tour([[M([1, 2], [3, 4], 24, 0)]], { id: 'a' });                 // A,P 1020; J,M 980
  const t2 = tour([[M([1, 3], [2, 4], 12, 12)]], { id: 'b', date: '2026-09-02T10:00:00Z' });   // A+J vs P+M: keskiarvot 1000 vs 1000
  const R = S.rateTours([t1, t2]);
  assert.equal(R.get('antti').r, 1020);
  assert.equal(R.get('juha').r, 980);
  assert.equal(R.get('pekka').r, 1020);
});

test('ranking: ottelumäärät, historia ja nimien yhdistäminen', () => {
  const t1 = tour([[M([1, 2], [3, 4], 15, 9)], [M([1, 3], [2, 4], null, null)]], { id: 'a', date: '2026-09-01T10:00:00Z' });
  const t2 = tour([[M([1, 2], [3, 4], 9, 15)]], { id: 'b', date: '2026-09-08T10:00:00Z', names: ['antti', 'Pekka', 'Juha', 'Ville'] });
  const R = S.rateTours([t1, t2]);
  const a = R.get('antti');
  assert.equal(a.name, 'Antti', 'ensimmäinen kirjoitusasu säilyy');
  assert.equal(a.key, 'antti');
  assert.equal(a.games, 2, 'kirjaamaton ottelu ei lasketa');
  assert.deepEqual(a.hist.map(h => [h.tid, h.date]), [['a', '2026-09-01T10:00:00Z'], ['b', '2026-09-08T10:00:00Z']]);
  assert.equal(a.hist[0].r, 1000 + 40 * (15 / 24 - 0.5));
  assert.equal(R.get('mikko').hist.length, 1, 'Mikko ei pelannut 2. turnauksessa');
  assert.equal(R.get('ville').games, 1);
  assert.equal(R.size, 5);
  assert.equal(S.rateTours([]).size, 0);
  // turnaus, jossa ei yhtään kirjattua ottelua: ei historiamerkintää
  const R3 = S.rateTours([tour([[M([1, 2], [3, 4], null, null)]])]);
  assert.equal(R3.size, 0, 'pelaaja tulee rankingiin vasta ensimmäisestä kirjatusta ottelusta');
});

test('nimet: tuntematon tunnus ja avain', () => {
  assert.equal(S.nameIn(P(['A']), 7), '?');
  assert.equal(S.nameIn(P(['A', 'B']), 2), 'B');
  assert.equal(S.nameKey('ÄIJÄ'), 'äijä');
  assert.equal(S.nameKey(5), '5');
});

test('tennis: tulos tekstinä (myös lopetettu)', () => {
  const tt = { tennis: CFG };
  assert.equal(T.tennisMatchText({ log: games('a', 12) }, tt), '6–0 6–0');
  assert.equal(T.tennisMatchText({ log: games('a', 12) }, tt, true), '0–6 0–6');
  assert.equal(T.tennisMatchText({ log: games('a', 6) + games('b', 2), end: true }, tt), '6–0 0–2 (lopetettu)');
  assert.equal(T.tennisMatchText({ log: games('a', 6) + games('b', 2) }, tt), '6–0 0–2', 'kesken, ei lopetettu');
  assert.equal(T.tennisMatchText({ log: games('a', 12) + 'b', end: true }, tt), '6–0 6–0', 'valmis ottelu ei ole lopetettu');
  assert.equal(T.tennisMatchText({ log: games('a', 4), end: true }, { tennis: { ...CFG, games: 4, sets: 1 } }), '4–0');
});

/* ---------- kolmas kierros ---------- */
test('tuloksen hyväksyntä: vain toisen joukkueen pisteet kirjattu', () => {
  const T24 = { format: 'americano', points: 24 };
  // null >= 0 on JavaScriptissä tosi ja 24 + null = 24, joten tarkistus ei saa nojata summaan
  assert.equal(S.isScored(M([1, 2], [3, 4], 24, null), T24), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], null, 24), T24), false);
  assert.equal(S.isScored(M([1, 2], [3, 4], 24, undefined), T24), false);
});

test('sarjataulukko tenniksessä: b:n voitto on a:lle tappio', () => {
  const rows = S.computeStandings(tennisTour([TM([1, 2], [3, 4], games('b', 12))]));
  const a = rows.find(r => r.name === 'Antti'), j = rows.find(r => r.name === 'Juha');
  assert.deepEqual([a.w, a.d, a.l, a.setsW, a.setsL], [0, 0, 1, 0, 2]);
  assert.deepEqual([j.w, j.d, j.l, j.setsW, j.setsL], [1, 0, 0, 2, 0]);
});

test('sarjataulukko pistepelissä: erätilastot pysyvät nollassa', () => {
  for (const r of S.computeStandings(tour([[M([1, 2], [3, 4], 15, 9)]]))) assert.deepEqual([r.setsW, r.setsL], [0, 0]);
});

test('sarjataulukko tenniksessä: voitot ratkaisevat ennen erä- ja pelieroa', () => {
  // X-pelaajat: voitto 2–1 ja tappio 1–2 (1 voitto, erä- ja peliero 0). A-pelaajat: kaksi lopetettua tasapeliä.
  const sw = games('a', 6) + games('b', 6);
  const rows = S.computeStandings({ ...tennisTour([], 'rotate', ['X1', 'X2', 'X3', 'X4', 'A1', 'A2', 'A3', 'A4']), rounds: [
    { matches: [TM([1, 2], [3, 4], sw + 'a'.repeat(10)), TM([5, 6], [7, 8], games('a', 1) + games('b', 1), true)], byes: [] },
    { matches: [TM([1, 2], [3, 4], sw + 'b'.repeat(10)), TM([5, 6], [7, 8], games('a', 1) + games('b', 1), true)], byes: [] },
  ] });
  assert.deepEqual(rows.map(r => r.name), ['X1', 'X2', 'X3', 'X4', 'A1', 'A2', 'A3', 'A4']);
  assert.deepEqual(rows.map(r => r.w), [1, 1, 1, 1, 0, 0, 0, 0]);
});

test('kiinteät parit: useampi ottelu joukkueita vaihtaen, sija erä- ja pelieron mukaan', () => {
  // joukkueiden vaihto lennossa tekee uuden ottelun samoilla neljällä pelaajalla
  const byGames = tennisTour([
    TM([1, 2], [3, 4], games('a', 12)),                                                    // 6–0 6–0
    TM([1, 3], [2, 4], (games('a', 1) + games('b', 1)).repeat(4) + games('a', 2) + (games('a', 1) + games('b', 1)).repeat(4) + games('a', 2)),   // 6–4 6–4
  ], 'fixed');
  let rows = S.computeStandings(byGames);
  let place = n => S.placeOf(byGames, rows, rows.findIndex(r => r.name === n));
  // Pekka ja Juha: 1 voitto, erät 2–2; pelit Pekka 20–12, Juha 12–20
  assert.deepEqual(['Antti', 'Pekka', 'Juha', 'Mikko'].map(place), [1, 2, 3, 4]);
  const bySets = tennisTour([
    TM([1, 2], [3, 4], games('a', 6) + games('b', 6) + 'a'.repeat(10)),                  // 2–1
    TM([1, 3], [2, 4], games('a', 12)),                                                    // 2–0
  ], 'fixed');
  rows = S.computeStandings(bySets);
  place = n => S.placeOf(bySets, rows, rows.findIndex(r => r.name === n));
  // Pekka: erät 2–1 + 0–2 = −1, Juha: 1–2 + 2–0 = +1
  assert.deepEqual(['Antti', 'Juha', 'Pekka', 'Mikko'].map(place), [1, 2, 3, 4]);
  // eräero ratkaisee, vaikka peliero osoittaisi toiseen suuntaan
  const alt6 = (games('a', 1) + games('b', 1)).repeat(6);                                 // 6–6 → tiebreak
  const setsVsGames = tennisTour([
    TM([1, 2], [3, 4], games('a', 6) + (games('a', 1) + games('b', 1)).repeat(4) + games('b', 2) + 'a'.repeat(10)),   // 6–0 4–6 [10–0]: pelit 11–6
    TM([1, 3], [2, 4], alt6 + 'a'.repeat(7) + alt6 + 'a'.repeat(7)),                       // 7–6 7–6: Pekka (b) pelit 12–14
  ], 'fixed');
  rows = S.computeStandings(setsVsGames);
  const pek = rows.find(r => r.name === 'Pekka'), juh = rows.find(r => r.name === 'Juha');
  assert.ok(pek.setsW - pek.setsL < juh.setsW - juh.setsL && pek.pts - pek.against > juh.pts - juh.against);
  place = n => S.placeOf(setsVsGames, rows, rows.findIndex(r => r.name === n));
  assert.deepEqual(['Antti', 'Juha', 'Pekka', 'Mikko'].map(place), [1, 2, 3, 4]);
});

/* ---------- otteluennuste ---------- */
test('ennuste: sama Elo-kaava kuin rankingissa, ranking juuri ennen ottelua', () => {
  const m1 = M([1, 2], [3, 4], 18, 6), m2 = M([1, 2], [3, 4], 12, 12), m3 = M([1, 3], [2, 4], null, null);
  const P = S.predictMatches([tour([[m1], [m2], [m3]])]);
  assert.equal(P.get(m1).pa, 0.5, 'kaikki aloittavat 1000:sta');
  // m1: 18–6 → tulos 0,75, odotus 0,5 → Antti ja Pekka 1010, Juha ja Mikko 990
  assert.ok(Math.abs(P.get(m2).pa - 1 / (1 + Math.pow(10, -20 / 400))) < 1e-12);
  assert.ok(P.get(m2).pa > 0.5);
  // pelaamaton ottelu saa ennusteen; m2 tasan 12–12 → ei muutosta. Antti+Juha (1010+990) vs Pekka+Mikko (1010+990)
  assert.ok(Math.abs(P.get(m3).pa - 0.5) < 1e-12);
});

test('ennuste: esimerkki 1050 vs 975 → 61 %', () => {
  // ranking-eroa 75 vastaava odotus Elo-kaavalla
  assert.equal(Math.round(100 / (1 + Math.pow(10, -75 / 400))), 61);
});

test('ennuste: epävarma, kunnes kaikilla pelaajilla on vähintään 3 ottelua', () => {
  const ms = [0, 1, 2, 3].map(() => M([1, 2], [3, 4], 12, 12));
  const P = S.predictMatches([tour(ms.map(m => [m]))]);
  assert.deepEqual(ms.map(m => P.get(m).unsure), [true, true, true, false]);
  // yksikin uusi pelaaja tekee ennusteesta epävarman
  const veterans = [0, 1, 2].map(() => M([1, 2], [3, 4], 12, 12)), rookie = M([1, 2], [3, 5], 12, 12);
  const P2 = S.predictMatches([tour([...veterans.map(m => [m]), [rookie]], { names: ['Antti', 'Pekka', 'Juha', 'Mikko', 'Uusi'] })]);
  assert.equal(P2.get(rookie).unsure, true);
  assert.equal(S.PRED_MIN_GAMES, 3);
  // pelaamaton ottelu ei kasvata ottelumäärää eikä lisää pelaajaa rankingiin
  const R = S.rateTours([tour([[M([1, 2], [3, 4], null, null)]])]);
  assert.equal(R.size, 0);
});

test('ennuste: yllätysvoitto, kun voittajan ennuste oli alle 30 %', () => {
  const win = (aw, bw) => ({ aw, bw });
  assert.equal(S.winnerChance({ pa: 0.25 }, win(true, false)), 0.25);
  assert.equal(S.winnerChance({ pa: 0.25 }, win(false, true)), 0.75);
  assert.equal(S.winnerChance({ pa: 0.25 }, win(false, false)), null, 'tasapeli');
  assert.equal(S.winnerChance(null, win(true, false)), null);
  assert.equal(S.winnerChance({ pa: 0.25 }, null), null);
  assert.equal(S.isUpset({ pa: 0.29 }, win(true, false)), true);
  assert.equal(S.isUpset({ pa: 0.3 }, win(true, false)), false, 'raja 30 % ei ole yllätys');
  assert.equal(S.isUpset({ pa: 0.71 }, win(false, true)), true);
  assert.equal(S.isUpset({ pa: 0.1 }, win(false, false)), false);
  assert.equal(S.UPSET_LIMIT, 0.3);
});

test('tauko lasketaan vasta pelatulta kierrokselta (koko ohjelma auki)', () => {
  const m = (sa, sb) => ({ court: 1, a: [1, 2], b: [3, 4], sa, sb });
  const h = { format: 'americano', points: 24, players: [1, 2, 3, 4, 5].map(id => ({ id, name: 'P' + id })),
    rounds: [{ matches: [m(14, 10), m(null, null)], byes: [5] }, { matches: [m(null, null)], byes: [5] }] };
  assert.equal(S.computeStandings(h).find(r => r.id === 5).byes, 1);
});

test('1v1-tennisottelu: sarjataulukko ja ranking yhden pelaajan joukkueilla', () => {
  const log = 'a'.repeat(4 * 6) + 'a'.repeat(4 * 6); // 6–0 6–0
  const T1 = tour([[M([1], [2], 2, 0, { log })]], {
    names: ['Antti', 'Pekka'], format: 'tennis', tennisMode: 'fixed', tennis: { sets: 3, games: 6, golden: true, stb: true, entry: 'points' },
  });
  const rows = S.computeStandings(T1);
  assert.deepEqual(rows.map(r => [r.name, r.w, r.l, r.pts]), [['Antti', 1, 0, 12], ['Pekka', 0, 1, 0]]);
  assert.equal(S.winnerName(T1, rows), 'Antti');
  const R = S.rateTours([T1]);
  const r = n => R.get(n.toLowerCase()).r;
  assert.ok(Number.isFinite(r('Antti')) && r('Antti') > 1000);
  assert.equal(r('Antti') - 1000, 1000 - r('Pekka'));
});

/* ---------- head-to-head ---------- */
test('head-to-head: vastakkain, samassa parissa ja turnaukset (käsin laskettu)', () => {
  // 1 Antti, 2 Pekka, 3 Juha, 4 Mikko; vertailu Antti (a) – Mikko (b)
  const t1 = tour([[M([1, 2], [3, 4], 15, 9)], [M([3, 4], [1, 2], 14, 10)], [M([1, 3], [2, 4], 12, 12)], [M([2, 3], [4, 1], 8, 16)], [M([1, 4], [2, 3], 6, 18)], [M([1, 4], [2, 3], 12, 12)], [M([1, 2], [3, 4], null, null)]]);
  const H = S.headToHead([t1], 'antti', 'mikko');
  const { list, ...vs } = H.vs;
  assert.deepEqual(vs, { g: 3, a: 1, b: 1, d: 1, ptsA: 15 + 10 + 12, ptsB: 9 + 14 + 12, pg: 3 });
  assert.deepEqual(list.map(x => [x.w, x.score, x.a, x.b]), [['a', '15–9', [1, 2], [3, 4]], ['b', '10–14', [1, 2], [3, 4]], [null, '12–12', [1, 3], [2, 4]]]);
  assert.equal(list[0].h, t1);
  assert.deepEqual(H.mates, { g: 3, w: 1, d: 1, l: 1, diff: 8 - 12 + 0, pg: 3 });
  // Antti 15+10+12+16+6+12 = 71, Mikko 9+14+12+16+6+12 = 69
  assert.deepEqual(H.tours, { n: 1, a: 1, b: 0, tied: 0 });
});

test('head-to-head on symmetrinen: pelaajien järjestyksen vaihto kääntää luvut', () => {
  const t1 = tour([[M([1, 2], [3, 4], 15, 9)], [M([3, 4], [1, 2], 20, 4)], [M([1, 4], [2, 3], 16, 8)]]);
  const x = S.headToHead([t1], 'antti', 'mikko'), y = S.headToHead([t1], 'mikko', 'antti');
  assert.deepEqual([x.vs.a, x.vs.b, x.vs.ptsA, x.vs.ptsB], [y.vs.b, y.vs.a, y.vs.ptsB, y.vs.ptsA]);
  assert.deepEqual(x.mates, y.mates);
  assert.deepEqual([x.tours.a, x.tours.b], [y.tours.b, y.tours.a]);
  assert.deepEqual(y.vs.list.map(m => m.score), ['9–15', '20–4']);
});

test('head-to-head: tunnus on nimi, joten eri id:t eri turnauksissa kelpaavat; puuttuva pelaaja ohitetaan', () => {
  const t1 = tour([[M([1, 2], [3, 4], 15, 9)]]);
  const t2 = tour([[M([1, 2], [3, 4], 15, 9)]], { id: 't2', names: ['Mikko', 'Juha', 'ANTTI', 'Pekka'] });
  const t3 = tour([[M([1, 2], [3, 4], 15, 9)]], { id: 't3', names: ['Antti', 'Juha', 'Pekka', 'Olli'] });
  const t4 = tour([[M([1, 2], [3, 4], 15, 9)]], { id: 't4', names: ['Mikko', 'Juha', 'Pekka', 'Olli'] });
  const H = S.headToHead([t1, t2, t3, t4], 'antti', 'mikko');
  assert.deepEqual([H.vs.g, H.vs.a, H.vs.b, H.tours.n, H.tours.a, H.tours.b], [2, 1, 1, 2, 1, 1]);
  assert.deepEqual(H.vs.list.map(x => x.h.id), ['t1', 't2'], 'vanhin ensin');
});

test('head-to-head: toinen tauolla ei ole yhteinen ottelu, sama sija lasketaan erikseen', () => {
  const names = ['Antti', 'Pekka', 'Juha', 'Mikko', 'Olli'];
  const t1 = tour([[M([1, 2], [3, 5], 15, 9)], [M([4, 2], [3, 5], 15, 9)]], { names });
  const H = S.headToHead([t1], 'antti', 'mikko');
  assert.deepEqual([H.vs.g, H.mates.g], [0, 0]);
  assert.deepEqual(H.tours, { n: 1, a: 0, b: 0, tied: 1 });
});

test('head-to-head: loppuottelu lasketaan otteluihin muttei turnauksiin, eikä tennis pisteisiin', () => {
  const love = w => w.repeat(4 * 6);
  const opts = { id: 'f', finalOf: 't1', format: 'tennis', tennisMode: 'fixed', tennis: { sets: 1, games: 6, golden: true, stb: true, entry: 'points' } };
  const f1 = tour([[M([1, 2], [3, 4], 0, 1, { log: love('b') })]], opts), f2 = tour([[M([4, 1], [2, 3], 1, 0, { log: love('a') })]], opts);
  const H = S.headToHead([f1, f2], 'antti', 'mikko');
  assert.deepEqual([H.vs.g, H.vs.b, H.vs.ptsA, H.vs.ptsB, H.vs.pg, H.vs.list[0].score], [1, 1, 0, 0, 0, '0–6']);
  assert.deepEqual(H.mates, { g: 1, w: 1, d: 0, l: 0, diff: 0, pg: 0 });
  assert.equal(H.tours.n, 0);
});
