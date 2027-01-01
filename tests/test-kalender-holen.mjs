/*
 * Die Edge Function freizeit-kalender (supabase/functions/freizeit-kalender),
 * in Node statt Deno: dieselben Dateien, nur fetch ist nachgebaut – auf der
 * einen Seite Google (Zugang, belegt/frei, Zurückgeben), auf der anderen die
 * Funktionen bei Supabase.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  verbinden, wer, kalenderLauf, Absage, RECHT, RUECKWEG, WOCHEN,
} from '../supabase/functions/freizeit-kalender/kalender.js';

let oks = 0;
let fails = 0;
const check = (c, m) => {
  console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`);
  if (c) oks++; else fails++;
};
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ANTRAG = 'ab'.repeat(32);
const JETZT = new Date('2026-11-04T09:00:00Z'); // Mittwoch, Montag ist der 2.11.
const BUSY = [
  { start: '2026-11-01T22:00:00Z', end: '2026-11-02T01:00:00Z' }, // So 23:00 bis Mo 2:00
  { start: '2026-11-04T17:00:00Z', end: '2026-11-04T19:30:00Z' }, // Mi 18:00–20:30
  { start: '2026-11-11T23:00:00Z', end: '2026-11-12T23:00:00Z' }, // Do 12.11. ganztägig
];

/** Google und Supabase. `o` ändert einzelne Antworten. */
function welt(o = {}) {
  const w = { anfragen: [], db: [] };
  const json = (status, body) => new Response(JSON.stringify(body), { status });
  w.holen = async (url, init) => {
    const body = String(init.headers['Content-Type']).includes('json') ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(init.body));
    w.anfragen.push({ url, kopf: init.headers, body });
    if (url.startsWith('https://db.example.org/rest/v1/rpc/')) {
      const name = url.split('/rpc/')[1];
      w.db.push([name, body]);
      if (name === 'freizeit_kalender_wer') return json(200, o.wer === undefined ? { name: 'Kim', gastgeber: 'Tobi' } : o.wer);
      if (name === 'freizeit_kalender_neu') return json(200, o.neu === undefined ? { raum: 'r1', person: 'kim' } : o.neu);
      if (name === 'freizeit_kalender_liste') return json(200, { kalender: o.kalender || [], ende: o.ende || [] });
      return new Response(null, { status: 204 });
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      if (o.token) { const t = o.token(body); if (t) return json(...t); }
      return json(200, { access_token: `zugang-${body.refresh_token || 'neu'}`, scope: RECHT, ...(body.code ? { refresh_token: 'dauer-1' } : {}) });
    }
    if (url === 'https://www.googleapis.com/calendar/v3/freeBusy') return o.frei ? json(...o.frei(init.headers.Authorization)) : json(200, { calendars: { primary: { busy: BUSY } } });
    if (url === 'https://oauth2.googleapis.com/revoke') return json(o.revoke ? o.revoke(body.token) : 200, {});
    throw new Error(`unerwartet: ${url}`);
  };
  w.o = { url: 'https://db.example.org', schluessel: 'betreiber-key', kunde: 'kunde-id', geheimnis: 'geheim', holen: w.holen, jetzt: JETZT };
  return w;
}
const absage = async (w, was = { antrag: ANTRAG, code: 'c1' }) => {
  try { await verbinden(w.o, was); return null; } catch (e) { return e instanceof Absage ? e.message : `kein Satz: ${e.message}`; }
};

// ---------------------------------------------------------------- verbinden
let w = welt();
check(gleich(await verbinden(w.o, { antrag: ANTRAG, code: 'c1' }), { ok: true, name: 'Kim', gastgeber: 'Tobi' }), 'verbinden: sagt, wer mit wem teilt');
const tausch = w.anfragen.find((x) => x.url.endsWith('/token'));
check(gleich(tausch.body, { client_id: 'kunde-id', client_secret: 'geheim', grant_type: 'authorization_code', code: 'c1', redirect_uri: RUECKWEG }) && RUECKWEG === 'https://finanzdienste.github.io/Freizeit/kalender.html',
  'Google bekommt den Code mit Client-ID, Geheimnis und derselben Rückadresse');
const frage = w.anfragen.find((x) => x.url.endsWith('/freeBusy'));
check(frage.kopf.Authorization === 'Bearer zugang-neu' && gleich(frage.body, { timeMin: '2026-11-01T00:00:00.000Z', timeMax: '2027-01-05T00:00:00.000Z', items: [{ id: 'primary' }] }),
  `gefragt wird nur nach belegt/frei im Hauptkalender, ${WOCHEN} Wochen ab Montag mit einem Tag Luft`);
check(gleich(w.db.map(([n]) => n), ['freizeit_kalender_wer', 'freizeit_kalender_neu', 'freizeit_kalender_zeiten']) && gleich(w.db[1][1], { p_antrag: ANTRAG, p_token: 'dauer-1' }), 'die dauerhafte Freigabe wird abgelegt, dann die Zeiten');
const z = w.db[2][1].p_zeiten;
check(Object.keys(z).length === WOCHEN && gleich(z['2026-11-02'], [[0, 120], [3960, 4110]]) && gleich(z['2026-11-09'], [[4320, 5760]]) && gleich(z['2026-11-16'], []),
  'in Berliner Zeit ab Montag 0:00: Mo bis 2:00, Mi 18:00–20:30, Do ganztägig; leere Wochen sind leer');
check(w.anfragen.filter((x) => x.url.includes('db.example.org')).every((x) => x.kopf.apikey === 'betreiber-key') && w.anfragen.filter((x) => x.url.includes('google')).every((x) => !JSON.stringify(x).includes('betreiber-key')),
  'der Schlüssel des Betreibers geht nur an Supabase');

w = welt({ wer: null });
check((await absage(w)).includes('zu lange gedauert') && w.anfragen.length === 1, 'ein unbekannter oder abgelaufener Antrag: Google wird gar nicht erst gefragt');
w = welt();
check((await absage(w, { antrag: "x' or 1=1", code: 'c1' })).includes('zu lange gedauert') && !w.anfragen.length && await wer(w.o, '') === null, 'ein Antrag, der keiner sein kann: nicht einmal die Datenbank');
w = welt({ token: () => [400, { error: 'invalid_grant' }] });
check((await absage(w)).includes('nicht bestätigt') && w.db.length === 1, 'ein falscher Code: nichts abgelegt');
w = welt({ token: () => [200, { access_token: 'a', refresh_token: 'dauer-1', scope: 'openid' }] });
check((await absage(w)).includes('Häkchen') && w.db.length === 1, 'das Recht bei Google nicht angehakt: ein Satz dazu, nichts abgelegt');
w = welt({ token: () => [200, { access_token: 'a', scope: RECHT }] });
check((await absage(w)).includes('keine dauerhafte') && w.db.length === 1, 'keine dauerhafte Freigabe: nichts abgelegt');
w = welt({ neu: null });
check((await absage(w)).includes('zu lange gedauert') && w.db.length === 2, 'Antrag in der Zwischenzeit verbraucht: keine Zeiten');
const echtWarn = console.warn;
console.warn = () => {};
w = welt({ frei: () => [503, {}] });
check((await verbinden(w.o, { antrag: ANTRAG, code: 'c1' })).ok && w.db.length === 2, 'klemmt nur die erste Abfrage, ist trotzdem verbunden – der nächste Lauf holt die Zeiten');
console.warn = echtWarn;

// --------------------------------------------------------------- der Lauf
const k = (p) => ({ raum: 'r1', person: p, token: `dauer-${p}` });
w = welt();
check(gleich(await kalenderLauf(w.o), { frisch: 0, getrennt: 0, zurueck: 0, fehler: [] }) && w.anfragen.length === 1, 'nichts zu tun: Google wird nicht gefragt');
w = welt({
  kalender: ['kim', 'weg', 'klemmt', 'gesperrt', 'leer'].map(k), ende: ['alt-1', 'alt-2', 'alt-3'],
  token: (b) => ({ 'dauer-weg': [400, { error: 'invalid_grant' }], 'dauer-klemmt': [500, { error: 'server_error' }], 'dauer-gesperrt': [401, { error: 'invalid_client' }] })[b.refresh_token],
  frei: (a) => (a.endsWith('leer') ? [200, { calendars: { primary: { errors: [{ reason: 'notFound' }], busy: [] } } }] : [200, { calendars: { primary: { busy: BUSY } } }]),
  revoke: (t) => ({ 'alt-2': 400, 'alt-3': 503 })[t] || 200,
});
const e = await kalenderLauf(w.o);
const gesetzt = w.db.filter(([n]) => n === 'freizeit_kalender_zeiten').map(([, p]) => p);
check(e.frisch === 1 && e.getrennt === 1 && gleich(gesetzt.find((p) => p.p_person === 'kim').p_zeiten, z), 'Kim wird aufgefrischt, auch wenn es bei anderen klemmt');
const wegP = gesetzt.find((p) => p.p_person === 'weg');
check(wegP.p_fehler === 'getrennt' && wegP.p_zeiten === null && wegP.p_token === 'dauer-weg', 'invalid_grant: getrennt');
check(gesetzt.length === 2 && e.fehler.length === 4, 'eine Störung, ein falsches Geheimnis, ein Fehler im Kalender: Die letzten Zeiten bleiben, nichts gilt als frei');
check(!/dauer-|zugang-|alt-|geheim/.test(JSON.stringify(e)), 'im Protokoll steht keine Freigabe');
check(e.zurueck === 2 && gleich(w.db.find(([n]) => n === 'freizeit_kalender_zurueck')[1], { p_tokens: ['alt-1', 'alt-2'] }), 'zurückgegeben: was Google annahm oder nicht mehr kennt – der Rest beim nächsten Mal');

// -------------------------------------------------------------- das Bündel
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const [name, da] of [['freizeit-kalender', ['belegteWochen', 'verbinden', 'kalenderLauf', 'Deno.serve']], ['freizeit-push', ['verschluesseln', 'highlightLauf', 'Deno.serve']]]) {
  const text = execFileSync(process.execPath, [path.join(ROOT, 'werkzeug', 'push-buendeln.mjs'), name], { encoding: 'utf8' });
  check(!/^(import|export) /m.test(text) && da.every((x) => text.includes(x)), `${name} als eine Datei: ohne import und export, alles drin`);
}

console.log(fails ? `FEHLER: ${oks} von ${oks + fails} Prüfungen bestanden.` : `Alles gut: ${oks} von ${oks} Prüfungen bestanden.`);
process.exit(fails || !oks ? 1 : 0);
