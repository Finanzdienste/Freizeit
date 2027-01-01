/*
 * Die geteilten Google Kalender: eine Freigabe annehmen und regelmäßig
 * nachfragen, wann jemand belegt ist. Ohne Deno-Besonderheiten, damit
 * tests/test-kalender-holen.mjs denselben Code in Node laufen lässt – mit
 * eigenem `holen` statt fetch.
 *
 * Gefragt wird Google nur nach „belegt oder frei“ (Recht calendar.freebusy).
 * Titel, Orte und Gäste gibt es damit nicht heraus, auch nicht aus Versehen.
 * Gelesen wird der Hauptkalender des Kontos. Was dort als „verfügbar“ steht,
 * zählt Google nicht als belegt.
 */
import { belegteWochen, berlin, montagVon } from '../../../js/zeiten-rechnen.js';

const TOKEN = 'https://oauth2.googleapis.com/token';
const ZURUECK = 'https://oauth2.googleapis.com/revoke';
const FREI = 'https://www.googleapis.com/calendar/v3/freeBusy';
export const RECHT = 'https://www.googleapis.com/auth/calendar.freebusy';
/** Dorthin schickt Google zurück – genau so muss es auch in der Google Cloud stehen. */
export const RUECKWEG = 'https://finanzdienste.github.io/Freizeit/kalender.html';
/** So weit voraus wie das Programm, und eine Woche Luft. */
export const WOCHEN = 9;

/** Ein Satz für den, der gerade verbindet. */
export class Absage extends Error {}

/** Die Funktionen bei Supabase, die nur der Betreiber-Schlüssel aufrufen darf. */
async function datenbank({ url, schluessel, holen = fetch }, name, body) {
  const r = await holen(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: schluessel, Authorization: `Bearer ${schluessel}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${name}: ${r.status} ${text.slice(0, 200)}`);
  return text.trim() ? JSON.parse(text) : null;
}

/** Bei Google einen Zugang holen. Zurück: { ok, daten } – in Fehlern steht nie ein Token. */
async function zugang({ kunde, geheimnis, holen = fetch }, felder) {
  const r = await holen(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: kunde, client_secret: geheimnis, ...felder }).toString(),
  });
  const daten = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, daten: daten && typeof daten === 'object' ? daten : {} };
}

/** Wann der Hauptkalender belegt ist: { '<Montag>': [[von, bis], …] } ab dieser Woche. */
async function belegt(access, { holen = fetch, jetzt = new Date() }) {
  const mo = montagVon(berlin(jetzt.toISOString()).tag);
  const ab = Date.parse(`${mo}T00:00:00Z`);
  const r = await holen(FREI, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    // Ein Tag Luft vorn und hinten; zurechtgeschnitten wird in belegteWochen.
    body: JSON.stringify({
      timeMin: new Date(ab - 864e5).toISOString(), timeMax: new Date(ab + (WOCHEN * 7 + 1) * 864e5).toISOString(), items: [{ id: 'primary' }],
    }),
  });
  const daten = await r.json().catch(() => null);
  const kalender = daten && daten.calendars && daten.calendars.primary;
  if (!r.ok || !kalender || (kalender.errors && kalender.errors.length) || !Array.isArray(kalender.busy)) {
    const grund = kalender && kalender.errors && kalender.errors[0] ? kalender.errors[0].reason : '';
    throw new Error(`freeBusy: ${r.status} ${grund}`.trim());
  }
  return belegteWochen(kalender.busy.map((b) => ({ start: b.start, ende: b.end })), mo, WOCHEN);
}

/** Zu wem ein Antrag gehört: { name, gastgeber } oder null. */
export const wer = (o, antrag) => (/^[a-f0-9]{64}$/.test(antrag || '') ? datenbank(o, 'freizeit_kalender_wer', { p_antrag: antrag }) : Promise.resolve(null));

/**
 * Von Google zurück: für den Code die Freigabe holen, ablegen und gleich das
 * erste Mal nachfragen. Wirft eine Absage, wenn es nicht geht.
 * @param {object} o  url, schluessel (service_role), kunde, geheimnis (Google), [holen], [jetzt]
 */
export async function verbinden(o, { antrag, code }) {
  const person = await wer(o, antrag);
  if (!person) throw new Absage('Das hat zu lange gedauert. Geh zurück in die App und tipp noch einmal auf „Kalender teilen“.');
  const z = await zugang(o, { grant_type: 'authorization_code', code: String(code || ''), redirect_uri: RUECKWEG });
  if (!z.ok || !z.daten.access_token) throw new Absage('Google hat die Freigabe nicht bestätigt. Geh zurück in die App und versuch es noch einmal.');
  if (!String(z.daten.scope || '').split(' ').includes(RECHT)) {
    throw new Absage('Bei Google war das Häkchen für „belegt/frei“ nicht gesetzt. Geh zurück in die App und versuch es noch einmal.');
  }
  if (!z.daten.refresh_token) throw new Absage('Google hat keine dauerhafte Freigabe gegeben. Geh zurück in die App und versuch es noch einmal.');
  const neu = await datenbank(o, 'freizeit_kalender_neu', { p_antrag: antrag, p_token: z.daten.refresh_token });
  if (!neu) throw new Absage('Das hat zu lange gedauert. Geh zurück in die App und tipp noch einmal auf „Kalender teilen“.');
  try {
    const zeiten = await belegt(z.daten.access_token, o);
    await datenbank(o, 'freizeit_kalender_zeiten', { p_raum: neu.raum, p_person: neu.person, p_token: z.daten.refresh_token, p_zeiten: zeiten });
  } catch (e) {
    // Verbunden ist es; die Zeiten holt der nächste Lauf.
    console.warn('freizeit-kalender:', e.message);
  }
  return { ok: true, ...person };
}

/** Eine Person auffrischen. Zurück: 'frisch' oder 'getrennt'; wirft, wenn es diesmal nicht ging. */
async function auffrischen(o, k) {
  const ab = (zeiten, fehler) => datenbank(o, 'freizeit_kalender_zeiten', {
    p_raum: k.raum, p_person: k.person, p_token: k.token, p_zeiten: zeiten, p_fehler: fehler,
  });
  const z = await zugang(o, { grant_type: 'refresh_token', refresh_token: k.token });
  if (!z.ok) {
    // Nur das heißt: zurückgenommen oder abgelaufen. Alles andere geht vorbei.
    if (z.daten.error !== 'invalid_grant') throw new Error(`token: ${z.status} ${z.daten.error || ''}`.trim());
    await ab(null, 'getrennt');
    return 'getrennt';
  }
  await ab(await belegt(z.daten.access_token, o), null);
  return 'frisch';
}

/**
 * Ein Durchlauf: alle auffrischen, die dran sind, und nicht mehr gebrauchte
 * Freigaben bei Google zurückgeben. Klemmt es bei einem, geht es bei den
 * anderen weiter.
 * @returns {{ frisch, getrennt, zurueck, fehler }}
 */
export async function kalenderLauf(o) {
  const { holen = fetch } = o;
  const liste = await datenbank(o, 'freizeit_kalender_liste', {});
  const ergebnis = { frisch: 0, getrennt: 0, zurueck: 0, fehler: [] };
  for (const r of await Promise.allSettled(liste.kalender.map((k) => auffrischen(o, k)))) {
    if (r.status === 'fulfilled') ergebnis[r.value]++;
    else ergebnis.fehler.push(String(r.reason && r.reason.message).slice(0, 160));
  }
  const weg = [];
  for (const token of liste.ende) {
    try {
      const r = await holen(ZURUECK, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString() });
      // 400: Google kennt sie schon nicht mehr – auch gut.
      if (r.ok || r.status === 400) weg.push(token);
      else ergebnis.fehler.push(`revoke: ${r.status}`);
    } catch (e) {
      ergebnis.fehler.push(`revoke: ${String(e && e.message).slice(0, 120)}`);
    }
  }
  if (weg.length) await datenbank(o, 'freizeit_kalender_zurueck', { p_tokens: weg });
  ergebnis.zurueck = weg.length;
  return ergebnis;
}
