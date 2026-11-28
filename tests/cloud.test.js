// Porukoiden pilvitesti: kaksi (+1) "puhelinta" Firebase-emulaattoria vastaan.
// Aja: cd tests && npm install && npm test   (ks. README.md)
// Sovelluksen koodia ei muuteta: testi tarjoilee tiedostot itse ja ohjaa pilviyhteyden
// emulaattoriin demo-projektilla (demo-padel), joka ei koskaan ota yhteyttä oikeaan Firebaseen.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FB = path.dirname(require.resolve('firebase/package.json'));
const PROJECT = 'demo-padel';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const ORIGIN = 'http://localhost:8765';
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) fails++; };

async function phone(b, label) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
  await ctx.route(ORIGIN + '/**', r => {
    let f = new URL(r.request().url()).pathname; if (f === '/') f = '/index.html';
    const fp = path.join(ROOT, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' });
    let body = fs.readFileSync(fp, 'utf8');
    if (f === '/cloud.js') {
      // testissä: yhteys emulaattoriin (sovelluksen koodiin ei muutoksia)
      const [fh, fp2] = FS_HOST.split(':');
      body = body.replace("fb = { fs, auth: authM.getAuth(app), A: authM, F };",
        `const auth = authM.getAuth(app); authM.connectAuthEmulator(auth, 'http://${AUTH_HOST}', { disableWarnings: true }); F.connectFirestoreEmulator(fs, '${fh}', ${fp2});\n  fb = { fs, auth, A: authM, F };`);
      if (!body.includes('connectFirestoreEmulator')) throw new Error('emulaattori-injektio epäonnistui – onko cloud.js:n loadSdk muuttunut?');
    }
    if (f === '/cloud-config.js') {
      body = body.replace(/projectId:\s*'[^']*'/, `projectId: '${PROJECT}'`);
      if (!body.includes(PROJECT)) throw new Error('projektin vaihto demo-projektiksi epäonnistui');
    }
    r.fulfill({ status: 200, contentType: types[path.extname(fp)] || 'application/octet-stream', body });
  });
  await ctx.route('https://www.gstatic.com/firebasejs/10.12.2/*', async r => {
    if (ctx.sdkDelay) await sleep(ctx.sdkDelay);   // hidas verkko: pilviyhteys muodostuu viiveellä
    const fp = path.join(FB, path.basename(new URL(r.request().url()).pathname));
    r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(fp) });
  });
  // turvaverkko: oikeaan Firebaseen ei saa koskaan päätyä
  await ctx.route(u => /(googleapis|firebaseio|firebaseapp)\.com$/.test(u.hostname), r => { console.log(`[${label}] ESTETTY OIKEA FIREBASE`, r.request().url()); fails++; r.abort(); });
  const p = await ctx.newPage();
  p.ctx = ctx;
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${label}] ${m.type()}`, m.text().slice(0, 160)); });
  p.answers = [];
  p.log = [];
  p.on('dialog', async d => {
    p.log.push(d.type() + ': ' + d.message().slice(0, 90));
    if (d.type() === 'prompt') await d.accept(p.answers.shift() || ''); else await d.accept();
  });
  p.on('pageerror', e => console.log(`[${label}] PAGEERR`, e.message));
  await p.goto(ORIGIN + '/');
  return p;
}
// porukan turnaukset suoraan emulaattorista (pääkäyttäjänä, säännöt ohittaen)
async function cloudTournaments(g) {
  const r = await fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/groups/${g}/tournaments`, { headers: { Authorization: 'Bearer owner' } });
  return (await r.json()).documents || [];
}
const groupName = p => p.locator('#groupBtn').textContent();
const cloud = (p, expr, arg) => p.evaluate(expr, arg);
async function waitOnline(p) {
  for (let i = 0; i < 50; i++) { if (await p.evaluate(() => window.PadelCloud && window.PadelCloud.status) === 'online') return true; await sleep(200); }
  return false;
}
async function reloadWait(p, action) { await Promise.all([p.waitForNavigation({ timeout: 20000 }), action()]); await waitOnline(p); await sleep(500); }

async function startTournament(p, names) {
  await p.click('[data-page="tournament"]');
  await p.fill('#nameInput', names.join(', '));
  await p.press('#nameInput', 'Enter');
  await p.click('#startBtn');
  await p.waitForSelector('input[data-m]');
  await p.fill('input[data-m="0"][data-side="a"]', '15');
  await p.fill('input[data-m="0"][data-side="b"]', '9');
  await p.press('input[data-m="0"][data-side="b"]', 'Tab');
  await sleep(1500);
}
// historian pelaajat (paikallinen tietokanta, jonka pilvi synkronoi)
const historyText = async p => { await sleep(300); return p.evaluate(() => PadelApp.getDb().history.map(h => h.players.map(x => x.name).join(',')).join(' | ')); };
async function openLink(p, url, gid) {
  await p.goto('about:blank');
  await p.goto(url.replace(/^https?:\/\/[^/]+/, ORIGIN));
  for (let i = 0; i < 100; i++) {
    const ok = await p.evaluate(g => { try { return window.PadelCloud && PadelCloud.group && PadelCloud.group.id === g && PadelCloud.status === 'online'; } catch (e) { return false; } }, gid).catch(() => false);
    if (ok) break; await sleep(200);
  }
  await sleep(800);
}

(async () => {
  // sivu tarjoillaan Playwrightin kautta: sallitaan yhteys paikalliseen emulaattoriin
  const b = await chromium.launch({ args: ['--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,LocalNetworkAccessChecks'] });
  const A = await phone(b, 'A'), B = await phone(b, 'B');

  console.log('1. A luo ensimmäisen porukan "Tiistai" (laitteella ei aiempia tietoja)');
  await A.click('[data-page="history"]');
  A.answers.push('Tiistai');
  await reloadWait(A, () => A.click('#cloudCreate'));
  check((await groupName(A)).includes('Tiistai'), 'yläpalkissa näkyy Tiistai');
  check(await cloud(A, () => PadelCloud.isAdmin), 'A on Tiistain ylläpitäjä');
  const inviteTi = await cloud(A, () => PadelCloud.inviteLink());

  console.log('2. A pelaa Tiistain turnauksen');
  await startTournament(A, ['Antti', 'Pekka', 'Juha', 'Mikko']);
  check((await historyText(A)).includes('Antti'), 'Tiistain historiassa Antin turnaus');

  console.log('3. B liittyy Tiistaihin kutsulinkillä');
  await openLink(B, inviteTi, inviteTi.split('liity=')[1]);
  check((await groupName(B)).includes('Tiistai'), 'B:n yläpalkissa Tiistai');
  check((await historyText(B)).includes('Antti'), 'B näkee Tiistain turnauksen');

  console.log('4. A luo toisen porukan "Torstai"');
  await A.click('#groupBtn');
  A.answers.push('Torstai');
  await reloadWait(A, () => A.click('#gpCreate'));
  check((await groupName(A)).includes('Torstai'), 'A:n yläpalkissa Torstai');
  check(await cloud(A, () => PadelCloud.isAdmin), 'A on Torstain ylläpitäjä');
  check(!(await historyText(A)).includes('Antti'), 'Torstain historia on tyhjä (Tiistain peli ei näy)');
  const inviteTo = await cloud(A, () => PadelCloud.inviteLink());

  console.log('5. A pelaa Torstain turnauksen');
  await startTournament(A, ['Ville', 'Lauri', 'Timo', 'Kari']);
  const tTo = await historyText(A);
  check(tTo.includes('Ville') && !tTo.includes('Antti'), 'Torstain historiassa vain Villen turnaus');

  console.log('6. B liittyy myös Torstaihin');
  B.log.length = 0;
  await openLink(B, inviteTo, inviteTo.split('liity=')[1]);
  check(B.log.some(l => l.includes('omaksi näkymäkseen')), 'vahvistus kertoo, että porukat pysyvät erillään');
  const bTo = await historyText(B);
  check(bTo.includes('Ville') && !bTo.includes('Antti'), 'B:n Torstai-näkymässä vain Torstain peli');

  console.log('7. B vaihtaa takaisin Tiistaihin');
  await B.click('#groupBtn');
  const gid = await cloud(B, () => PadelCloud.groups.find(g => g.name === 'Tiistai').id);
  await reloadWait(B, () => B.click(`[data-gsw="${gid}"]`));
  const bTi = await historyText(B);
  check(bTi.includes('Antti') && !bTi.includes('Ville'), 'B:n Tiistai-näkymässä vain Tiistain peli');

  console.log('8. Reaaliaikainen synkronointi: A (Torstai) syöttää tuloksen, B (Tiistai → Torstai) näkee');
  await B.click('#groupBtn');
  const gidTo = await cloud(B, () => PadelCloud.groups.find(g => g.name === 'Torstai').id);
  await reloadWait(B, () => B.click(`[data-gsw="${gidTo}"]`));
  await A.click('[data-page="tournament"]'); await sleep(300);
  await A.fill('input[data-m="0"][data-side="a"]', '13');
  await A.fill('input[data-m="0"][data-side="b"]', '11');
  await A.press('input[data-m="0"][data-side="b"]', 'Tab');
  await sleep(2500);
  const tid = await cloud(A, () => PadelApp.getDb().history.find(h => !h.finished).id);
  const sB = await cloud(B, id => { const h = PadelApp.getDb().history.find(x => x.id === id); return h && [h.rounds[0].matches[0].sa, h.rounds[0].matches[0].sb]; }, tid);
  check(sB && sB[0] === 13 && sB[1] === 11, `B sai A:n tuloksen livenä (${sB})`);

  console.log('9. Pilvessä porukat erillään');
  for (const [name, g] of [['Tiistai', gid], ['Torstai', gidTo]]) {
    const n = (await cloudTournaments(g)).map(d => JSON.stringify(d.fields.players));
    check(n.length === 1 && n[0].includes(name === 'Tiistai' ? 'Antti' : 'Ville'), `${name}: pilvessä 1 turnaus, oikeat pelaajat`);
  }

  console.log('10. B poistuu Torstaista');
  await B.click('[data-page="history"]');
  await reloadWait(B, () => B.click('#cloudLeave'));
  await A.click('[data-page="history"]');
  check((await groupName(B)).includes('Tiistai'), 'B siirtyi Tiistaihin');
  check(await cloud(B, () => PadelCloud.groups.length) === 1, 'B:llä enää yksi porukka');
  check(await cloud(B, g => !Object.keys(localStorage).some(k => k.endsWith('@' + g)), gidTo), 'Torstain paikalliset tiedot poistettu B:ltä');
  check((await historyText(A)).includes('Ville'), 'Torstain tiedot säilyivät A:lla');

  console.log('11. Vanhan version puhelin (yksi porukka, vanha tallennusmuoto) päivittyy');
  const Cp = await phone(b, 'C');
  const tiDb = await cloud(B, () => localStorage.getItem('padel-db-v1@' + PadelCloud.group.id));
  await Cp.evaluate(({ g, d }) => {
    localStorage.clear();
    localStorage.setItem('padel-cloud', JSON.stringify({ id: g, name: 'Tiistai' }));
    localStorage.setItem('padel-db-v1', d);
    localStorage.setItem('padel-turnaus-v1', JSON.stringify({ page: 'history' }));
  }, { g: gid, d: tiDb });
  await Cp.reload(); await waitOnline(Cp); await sleep(1000);
  check((await groupName(Cp)).includes('Tiistai'), 'C:n yläpalkissa Tiistai siirron jälkeen');
  const cTi = await historyText(Cp);
  check(cTi.includes('Antti') && !cTi.includes('Ville'), 'C näkee Tiistain historian');
  check(await cloud(Cp, () => !localStorage.getItem('padel-cloud') && !localStorage.getItem('padel-db-v1')), 'vanhat avaimet siirretty');
  const nTi = (await cloudTournaments(gid)).length;
  check(nTi === 1, 'pilvessä edelleen 1 Tiistain turnaus (ei kaksoiskappaleita)');

  console.log('12. Poisto heti sivun latauksen jälkeen, ennen kuin pilviyhteys on valmis');
  check((await cloudTournaments(gid)).length === 1, 'Tiistaissa 1 turnaus ennen poistoa');
  B.ctx.sdkDelay = 2500;
  await B.reload();
  B.ctx.sdkDelay = 0;
  check(await cloud(B, () => PadelCloud.status) !== 'online', 'pilviyhteys ei vielä valmis poistettaessa');
  await B.click('[data-page="history"]');
  await B.click('[data-open]');
  await B.click('#delHistBtn');
  check(!(await historyText(B)).includes('Antti'), 'turnaus poistui heti B:n näkymästä');
  await waitOnline(B); await sleep(2500);
  check(!(await historyText(B)).includes('Antti'), 'turnaus ei palannut, kun yhteys muodostui');
  check((await cloudTournaments(gid)).length === 0, 'turnaus poistui myös pilvestä');
  await A.click('#groupBtn');
  await reloadWait(A, () => A.click(`[data-gsw="${gid}"]`));
  check(!(await historyText(A)).includes('Antti'), 'A ei enää näe poistettua turnausta');

  console.log('13. Vanhentuneet tiedot + muutos ennen yhteyttä ei poista muiden uusia turnauksia');
  B.ctx.sdkDelay = 6000;
  await B.reload();                                   // B:n vertailukohta otetaan nyt
  B.ctx.sdkDelay = 0;
  await startTournament(A, ['Olli', 'Sami', 'Jari', 'Heikki']);   // A lisää turnauksen, jota B ei vielä tiedä
  check(await cloud(B, () => PadelCloud.status) !== 'online', 'B:n yhteys ei vielä valmis');
  await startTournament(B, ['Eero', 'Tero', 'Arto', 'Pasi']);    // B tekee oman muutoksen ennen yhteyttä
  await waitOnline(B); await sleep(3000);
  const names = (await cloudTournaments(gid)).map(d => JSON.stringify(d.fields.players));
  check(names.length === 2 && names.some(n => n.includes('Olli')) && names.some(n => n.includes('Eero')), `pilvessä sekä A:n että B:n turnaus (${names.length})`);
  const bt = await historyText(B), at = await historyText(A);
  check(bt.includes('Olli') && bt.includes('Eero'), 'B näkee molemmat');
  check(at.includes('Olli') && at.includes('Eero'), 'A näkee molemmat');

  console.log(fails ? `\n${fails} TARKISTUSTA EPÄONNISTUI` : '\nKaikki tarkistukset OK');
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('VIRHE', e); process.exit(2); });
