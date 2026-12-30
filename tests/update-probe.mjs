/*
 * Spielt Updates einer App durch – mit echtem Service Worker im Browser.
 *
 * Anlass (Tutto, 30.12.2026): Der Worker holte die Seite frisch vom Netz und
 * den Code aus seinem Vorrat. Beim ersten Öffnen nach einem Update lief die
 * neue Seite mit dem alten Code; dem fehlten Knöpfe, und die Startseite war
 * tot, bis man die App ein zweites Mal öffnete. Ein frischer Browser zeigt
 * das nie – es braucht einen, der schon eine Fassung hat.
 *
 * Die App liegt dafür in einem eigenen Verzeichnis, und dort werden Dateien
 * ausgetauscht wie bei einer Auslieferung. Damit eine Mischung auffällt,
 * heißt in jeder Probefassung ein Element anders – in der Seite und im Code.
 *
 *   A  von einem Worker alter Bauart (Seite vom Netz, Code aus dem Vorrat)
 *      auf die heutige Fassung
 *   B  von der heutigen auf die nächste: von selbst, nie gemischt; eine halbe
 *      Auslieferung ändert nichts; ein weggeräumter Vorrat füllt sich wieder;
 *      ohne Netz geht sie auf
 *   C  eine Fassung, die gar nicht anläuft, wird von der nächsten abgelöst
 *
 * Diese Datei ist in den Repos Apps, Workout, Boxenstopp, Freizeit und
 * Bauchbuch dieselbe; was je App anders ist, steht in test-update*.mjs.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * So startet der Browser für die Probe: ohne Weg nach draußen. Hier läuft die echte App mit echtem Worker, und
 * manche schickt beim Öffnen von selbst etwas nach (eine offene Idee, die Nutzung, eine Sicherung) – aus einem
 * Test käme das bei echten Leuten an. Einmal passiert, am 30.12.2026.
 */
export const OHNE_DRAUSSEN = { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] };

/** Der Abruf eines Workers alter Bauart. `erneuern`: Er legte neue Dateien nebenbei einzeln in seinen Vorrat. */
const alterAbruf = (erneuern) => `self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  const lager = (was) => caches.open(CACHE).then((c) => c.match(was));
  const netz = () => fetch(new Request(request, { cache: 'reload' })).then((res) => {
    if (${erneuern} && res.ok) { const k = res.clone(); caches.open(CACHE).then((c) => c.put(request, k)); }
    return res;
  });
  if (request.mode === 'navigate') { event.respondWith(netz().catch(() => lager(request).then((hit) => hit || lager('./index.html')))); return; }
  event.respondWith(lager(request).then((hit) => { if (!hit) return netz(); if (${erneuern}) netz().catch(() => null); return hit; }));
});
`;

/**
 * @param {object} p
 * @param {import('playwright').Browser} p.browser   mit OHNE_DRAUSSEN gestartet
 * @param {(ok: unknown, was: string) => void} p.check
 * @param {(port: number, maxAge: number, wurzel: string) => Promise<import('node:http').Server>} p.starte
 * @param {number} p.port
 * @param {string} p.projekt   Wurzel des Repos
 * @param {string} [p.unter]   Ordner der App darin, mit Schrägstrich ('' = die Wurzel)
 * @param {string[]} p.teile   was von der App ausgeliefert wird
 * @param {string} p.vorrat    so heißt ihr Vorrat bis zur Nummer: 'workout-v'
 * @param {string} [p.code]    die Code-Datei, in der die Fassung steht
 * @param {boolean} [p.schonImCode]  sie stand dort schon, bevor sie auch in der Seite stand
 * @param {string} [p.fehlt]   eine Datei, ohne die sich der Worker nicht einrichtet
 * @param {{ id: string, in: string[] }} p.element  braucht der Code beim Start
 * @param {boolean} [p.erneuern]  der alte Worker legte Dateien nebenbei ab
 * @param {(seite: string) => string} [p.alteSeite]  was an der Seite früher noch anders war
 * @param {(page: import('playwright').Page) => Promise<void>} [p.eintragen]  etwas, das jedes Update überstehen muss
 * @param {(page: import('playwright').Page) => Promise<boolean>} [p.nochDa]
 * @param {object} [p.kontext] für browser.newContext
 */
export async function updateProbe(p) {
  const { browser, check, port, projekt, unter = '', code = 'js/app.js', erneuern = false, fehlt = 'manifest.webmanifest' } = p;
  const pruefer = await browser.newContext();
  const offen = await (await pruefer.newPage()).goto('https://github.com/').then(() => true, () => false);
  await pruefer.close();
  if (offen) throw new Error('Die Probe darf nicht ins Netz: Browser mit OHNE_DRAUSSEN starten.');
  const ort = mkdtempSync(path.join(tmpdir(), 'update-probe-'));
  const heute = readFileSync(path.join(projekt, unter, 'sw.js'), 'utf8').match(/const VERSION = '([a-z]+)(\d+)'/);
  const [jetzt, davor, naechste, danach] = [0, -1, 1, 2].map((n) => `${heute[1]}${Number(heute[2]) + n}`);
  const adresse = `http://127.0.0.1:${port}/${unter}`;
  const aendere = (datei, wie) => {
    const ziel = path.join(ort, unter, datei);
    const vorher = readFileSync(ziel, 'utf8');
    const neu = wie(vorher);
    if (neu === vorher) throw new Error(`${datei}: nichts zu ändern – passt die Probe noch zur App?`);
    writeFileSync(ziel, neu);
  };
  const element = (fassung) => (fassung === jetzt ? p.element.id : `${p.element.id}-${fassung}`);
  // Nur im Rumpf der Seite: Das Skript im Kopf kennt das Element der Fassungen von früher.
  const imRumpf = (seite, wie) => { const ab = seite.indexOf('<body'); return seite.slice(0, ab) + wie(seite.slice(ab)); };
  const umbenennen = (fassung) => (t) => t.replace(new RegExp(`(id="|ById\\('|#)${p.element.id}(?![\\w-])`, 'g'), `$1${element(fassung)}`);

  /** Liefert eine Fassung aus. `nur`: Nur diese Dateien kommen an. `alterBauart`: Seite, Code und Worker wie früher. */
  function liefere(fassung, { nur = null, alterBauart = false } = {}) {
    for (const t of nur || p.teile) {
      mkdirSync(path.dirname(path.join(ort, unter, t)), { recursive: true });
      cpSync(path.join(projekt, unter, t), path.join(ort, unter, t), { recursive: true });
    }
    if (fassung !== jetzt) {
      for (const d of nur || ['sw.js', 'index.html', code]) aendere(d, (t) => t.replaceAll(`'${jetzt}'`, `'${fassung}'`));
      for (const d of p.element.in) if (!nur || nur.includes(d)) aendere(d, d === 'index.html' ? (t) => imRumpf(t, umbenennen(fassung)) : umbenennen(fassung));
    }
    if (!alterBauart) return;
    aendere('index.html', (t) => t.replace(/<script>\n\/\*\n \* Seite und Code immer aus derselben Fassung[\s\S]*?<\/script>\n/, '')
      .replace(/<script>\n\/\* Erst loslegen, wenn feststeht[\s\S]*?<\/script>/, '<script type="module" src="js/app.js"></script>'));
    if (p.alteSeite) aendere('index.html', p.alteSeite);
    aendere('js/app.js', (t) => `${t.replaceAll('window.SEITE', 'window.__damals')}\nwindow.__probeAlt = '${fassung}';\n`);
    // Wo der alte Worker nebenbei erneuerte, stand die Fassung noch in keiner Datei.
    if (erneuern && !p.schonImCode) aendere(code, (t) => t.replace(/FASSUNG = '([^']+)'/, 'FASSUNG = `$1`'));
    aendere('sw.js', (t) => t.replace(/[^\n]*throw new Error\('zwei Fassungen gemischt'\);\n/, '').replace(/self\.addEventListener\('fetch'[\s\S]*?\n\}\);\n/, () => alterAbruf(erneuern)));
  }

  let server = await p.starte(port, 600, ort); // mit Haltbarkeit, wie GitHub Pages
  const eigene = (s) => s.evaluate(async (v) => (await caches.keys()).filter((k) => k.startsWith(v)).sort().join(), p.vorrat);
  /** Wartet, bis genau der Vorrat dieser Fassung da und voll ist und der Worker die Seite hat. */
  async function steht(s, fassung) {
    for (let i = 0; i < 300; i++) {
      const da = await s.evaluate(async ({ v, f }) => {
        const namen = (await caches.keys()).filter((k) => k.startsWith(v));
        return !!navigator.serviceWorker.controller && namen.length === 1 && namen[0].slice(v.replace(/[a-z]+$/, '').length).split('-')[0] === f
          && (await (await caches.open(namen[0])).keys()).length > 5;
      }, { v: p.vorrat, f: fassung }).catch(() => false);
      if (da) return true;
      await s.waitForTimeout(100);
    }
    return false;
  }
  /** Öffnet die App neu und schreibt mit, welche Fassungen wirklich liefen, bis die erwartete läuft. */
  async function oeffne(ctx, bis, zeit = 25000) {
    const s = await ctx.newPage();
    const fehler = [];
    s.on('pageerror', (e) => fehler.push(e.message));
    await s.addInitScript(() => {
      const uhr = setInterval(() => {
        // Welche Seite steht da, und ist ihr Code bis zum Ende gelaufen? Seiten alter Bauart tragen keine Fassung.
        const m = [...document.scripts].map((x) => /fassung: '([^']+)'/.exec(x.textContent)).find(Boolean);
        const was = m ? window.SEITE && window.SEITE.laeuft && m[1] : window.__probeAlt;
        if (!was) return;
        const l = JSON.parse(sessionStorage.getItem('probe') || '[]');
        if (l.at(-1) !== was) sessionStorage.setItem('probe', JSON.stringify([...l, was]));
      }, 10);
      window.addEventListener('pagehide', () => clearInterval(uhr));
    });
    let starts = 0;
    s.on('framenavigated', (f) => { if (f === s.mainFrame()) starts++; });
    await s.goto(adresse).catch((e) => fehler.push(e.message));
    const laeuft = await s.waitForFunction((f) => !!(window.SEITE && window.SEITE.laeuft && window.SEITE.fassung === f && [...document.scripts].some((x) => x.textContent.includes(`fassung: '${f}'`))), bis, { timeout: zeit }).then(() => true).catch(() => false);
    await s.waitForTimeout(400);
    return { s, fehler, laeuft, starts, gesehen: await s.evaluate(() => JSON.parse(sessionStorage.getItem('probe') || '[]')).catch(() => []) };
  }
  const neuesGeraet = () => browser.newContext({ viewport: { width: 360, height: 740 }, locale: 'de-DE', ...p.kontext });
  const nochDa = async (s) => (p.nochDa ? p.nochDa(s) : true);

  try {
    // ---------- A: von einem Worker alter Bauart auf die heutige Fassung ----------
    {
      liefere(davor, { alterBauart: true });
      const ctx = await neuesGeraet();
      const alt = await ctx.newPage();
      await alt.goto(adresse);
      const bereit = await steht(alt, davor);
      check(bereit, `A: Ausgangslage – ${davor} alter Bauart mit eigenem Vorrat (${await eigene(alt)})`);
      if (p.eintragen) await p.eintragen(alt);
      await alt.close();
      liefere(jetzt);
      const a = await oeffne(ctx, jetzt);
      check(a.laeuft && !a.fehler.length, `A: beim ersten Öffnen nach dem Update kommt ${jetzt} von selbst, ohne einen einzigen Fehler${a.fehler.length ? `: ${a.fehler.join(' | ')}` : ''}`);
      check(a.gesehen.join() === `${davor},${jetzt}` && a.starts === 2, `A: erst läuft die alte Fassung ganz – Seite und Code –, dann nach einmal Neuladen die neue (${a.gesehen.join(' → ')})`);
      check(await steht(a.s, jetzt), `A: der alte Vorrat ist weg (${await eigene(a.s)})`);
      check(await nochDa(a.s), 'A: was eingetragen war, ist noch da');
      await a.s.close();
      const nochmal = await oeffne(ctx, jetzt);
      check(nochmal.laeuft && nochmal.starts === 1 && !nochmal.fehler.length, `A: das nächste Öffnen zeigt gleich ${jetzt}`);
      await ctx.close();
    }

    // ---------- A2: neue Seite über den alten Worker, dann bricht das Netz weg ----------
    {
      liefere(davor, { alterBauart: true });
      const ctx = await neuesGeraet();
      const alt = await ctx.newPage();
      await alt.goto(adresse);
      await steht(alt, davor);
      await alt.close();
      liefere(jetzt);
      // Der neue Worker kommt nicht durch: Von ihm fehlt eine Datei.
      rmSync(path.join(ort, unter, fehlt));
      const s = await ctx.newPage();
      const fehler = [];
      s.on('pageerror', (e) => fehler.push(e.message));
      for (const mal of ['erstes', 'zweites']) {
        await s.goto(adresse);
        await s.waitForTimeout(1500);
        const da = await s.evaluate(() => !!window.__probeAlt || !!(window.SEITE && window.SEITE.laeuft)).catch(() => false);
        check(da && !fehler.length, `A2: der neue Worker kommt nicht durch, ${mal} Öffnen – Seite und Code passen trotzdem zusammen${fehler.length ? `: ${fehler.join(' | ')}` : ''}`);
      }
      await ctx.close();
    }

    // ---------- B: von der heutigen Fassung auf die nächste ----------
    {
      liefere(jetzt);
      const ctx = await neuesGeraet();
      const erst = await oeffne(ctx, jetzt);
      check(erst.laeuft && erst.starts === 1 && !erst.fehler.length, `B: der allererste Besuch läuft und lädt nicht neu${erst.fehler.length ? `: ${erst.fehler.join(' | ')}` : ''}`);
      await steht(erst.s, jetzt);
      if (p.eintragen) await p.eintragen(erst.s);
      await erst.s.close();
      liefere(naechste);
      const b = await oeffne(ctx, naechste);
      check(b.laeuft && !b.fehler.length && b.starts <= 2, `B: ${jetzt} → ${naechste} kommt beim ersten Öffnen von selbst${b.fehler.length ? `: ${b.fehler.join(' | ')}` : ''}`);
      check(b.gesehen.at(-1) === naechste && b.gesehen.every((x) => x === jetzt || x === naechste), `B: zu sehen erst die Fassung aus dem Vorrat, dann die neue (${b.gesehen.join(' → ')})`);
      check(await steht(b.s, naechste) && await nochDa(b.s), `B: Vorrat getauscht, Einträge noch da (${await eigene(b.s)})`);
      await b.s.close();

      // Liegt auf dem Server eine andere Seite, ohne dass die Fassung hochgezählt ist, kommt sie nicht einzeln an.
      aendere('index.html', (x) => x.replace('</body>', '<i id="probe-einzeln"></i></body>'));
      const einzeln = await oeffne(ctx, naechste);
      check(einzeln.laeuft && await einzeln.s.locator('#probe-einzeln').count() === 0, 'B: die Seite kommt aus dem Vorrat, nicht für sich allein vom Netz');
      await einzeln.s.close();

      // Eine halbe Auslieferung: Worker und Seite sind schon neu, der Code noch nicht.
      liefere(danach, { nur: ['sw.js', 'index.html'] });
      const c = await oeffne(ctx, naechste);
      await c.s.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
      await c.s.waitForTimeout(1500);
      check(c.laeuft && !c.fehler.length && await steht(c.s, naechste), `B: halb ausgeliefert – es bleibt bei ${naechste}, ohne Fehler (${await eigene(c.s)})`);
      await c.s.close();
      liefere(danach);
      const d = await oeffne(ctx, danach);
      check(d.laeuft && !d.fehler.length && await steht(d.s, danach), `B: ganz ausgeliefert – ${danach} ist beim nächsten Öffnen da`);

      // Räumt eine andere App im selben Ursprung den Vorrat weg, füllt ihn der nächste Aufruf wieder – auch wenn ihn
      // eine Anfrage, die gerade unterwegs war, leer wieder angelegt hat.
      for (const leer of [false, true]) {
        await d.s.evaluate(async ({ v, wieder }) => {
          const namen = await caches.keys();
          for (const k of namen) await caches.delete(k);
          if (wieder) await caches.open(namen.find((k) => k.startsWith(v)));
        }, { v: p.vorrat, wieder: leer });
        await d.s.reload();
        check(await steht(d.s, danach), leer ? 'B: … auch einer, der leer wieder da ist' : 'B: ein weggeräumter Vorrat füllt sich von selbst wieder');
      }
      await d.s.close();

      await new Promise((fertig) => { server.closeAllConnections(); server.close(fertig); });
      server = null;
      const e = await oeffne(ctx, danach);
      check(e.laeuft && e.starts === 1, `B: ohne Netz geht sie auf (${e.gesehen.join(' → ')})`);
      check(await nochDa(e.s), 'B: … mit allem, was eingetragen war');
      await ctx.close();
      // Ab hier ohne Haltbarkeit: Dann nimmt der Zwischenspeicher des Browsers nichts ab, und ein Worker, der
      // viele Antworten holt, ohne sie gleich zu lesen, blockiert seine sechs Verbindungen und richtet sich nie ein.
      server = await p.starte(port, 0, ort);
    }

    // ---------- C: eine Fassung, die nicht anläuft, bleibt nicht hängen ----------
    {
      liefere(jetzt);
      const ctx = await neuesGeraet();
      const erst = await oeffne(ctx, jetzt);
      await steht(erst.s, jetzt);
      if (p.eintragen) await p.eintragen(erst.s);
      await erst.s.close();
      liefere(naechste);
      aendere('js/app.js', (t) => `throw new Error('probe: läuft nicht an');\n${t}`);
      const k = await oeffne(ctx, naechste, 4000);
      check(!k.laeuft && k.fehler.some((x) => /läuft nicht an/.test(x)), `C: ${naechste} läuft nicht an (Ausgangslage)`);
      await k.s.close();
      liefere(danach);
      const h = await oeffne(ctx, danach);
      check(h.laeuft && h.starts === 2, `C: ${danach} kommt trotzdem beim ersten Öffnen – die Seite lädt von selbst neu`);
      await ctx.close();
    }
  } finally {
    if (server) { server.closeAllConnections(); server.close(); }
    rmSync(ort, { recursive: true, force: true });
  }
}
