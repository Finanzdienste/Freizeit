/*
 * Seite und Code kommen immer aus derselben Fassung (v51). Was geprüft wird
 * und warum, steht in update-probe.mjs; hier nur, was an dieser App besonders
 * ist – und dass das Programm vom letzten Öffnen mit in die neue Fassung
 * umzieht. README „Seite und Code aus einer Fassung“.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT, starteBrowser } from './hilfe.mjs';
import { starte } from './server.mjs';
import { OHNE_DRAUSSEN, updateProbe } from './update-probe.mjs';

let fails = 0;
let oks = 0;
const check = (c, m) => { console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); if (c) oks += 1; else fails += 1; };
const TEILE = ['index.html', 'kalender.html', 'datenschutz.html', 'sw.js', 'manifest.webmanifest', 'js', 'css', 'schrift', 'vendor', 'daten',
  'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

// In der Cloud steht ein Proxy in der Umgebung, der Namen selbst auflöst – an der
// Sperre von OHNE_DRAUSSEN vorbei. Darum hier einer, hinter dem nichts ist.
const browser = await starteBrowser({ args: [...OHNE_DRAUSSEN.args, '--proxy-server=127.0.0.1:9'] });
await updateProbe({
  browser, check, starte, port: 8176, projekt: ROOT, teile: TEILE,
  vorrat: 'freizeit-v',
  // Hier hinein zeichnet der Code jeden Reiter – die Seite bringt es leer mit.
  element: { id: 'ansicht', in: ['index.html', 'js/app.js', 'js/blatt.js', 'css/styles.css'] },
  // Der Worker bis v50 legte neue Dateien nebenbei einzeln in seinen Vorrat.
  erneuern: true,
  eintragen: (s) => s.evaluate(() => localStorage.setItem('probe.bleibt', 'ja')),
  nochDa: (s) => s.evaluate(() => localStorage.getItem('probe.bleibt') === 'ja'),
});

// --- Das Update kommt, das Programm nicht mehr: Gezeigt wird das zuletzt geladene, aus der Fassung davor.
const wurzel = mkdtempSync(path.join(tmpdir(), 'freizeit-daten-'));
TEILE.forEach((t) => cpSync(path.join(ROOT, t), path.join(wurzel, t), { recursive: true }));
const version = readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/const VERSION = '([^']+)'/)[1];
const naechste = `v${Number(version.slice(1)) + 1}`;
const server = await starte(8177, 0, wurzel);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
const page = await ctx.newPage();
const imVorrat = (v) => page.evaluate(async (name) => (await caches.has(name)) && !!(await (await caches.open(name)).match('./daten/programm.json')), `freizeit-${v}`).catch(() => false);
const warte = async (was) => { for (let i = 0; i < 150; i += 1) { if (await was()) return true; await new Promise((f) => { setTimeout(f, 100); }); } return false; };
await page.goto('http://127.0.0.1:8177/');
await warte(() => page.evaluate(() => !!navigator.serviceWorker.controller).catch(() => false));
await page.reload();
const vorher = await warte(() => imVorrat(version));
rmSync(path.join(wurzel, 'daten'), { recursive: true });
['sw.js', 'index.html', 'js/app.js'].forEach((d) => { const f = path.join(wurzel, d); writeFileSync(f, readFileSync(f, 'utf8').replaceAll(`'${version}'`, `'${naechste}'`)); });
await page.reload();
const neu = await warte(() => page.evaluate((v) => window.SEITE?.laeuft && window.SEITE.fassung === v, naechste).catch(() => false));
check(vorher && neu && await imVorrat(naechste) && await warte(() => page.evaluate(() => document.querySelector('.datenfehler') === null && document.querySelectorAll('#ansicht .kalender, #ansicht .tag, #ansicht .karte').length > 0).catch(() => false)),
  `nach dem Update auf ${naechste} ist das Programm nicht zu holen: Es steht das zuletzt geladene da`);
await browser.close();
server.closeAllConnections();
server.close();
rmSync(wurzel, { recursive: true, force: true });
process.exit(fails || !oks ? 1 : 0);
