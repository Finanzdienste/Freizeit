/*
 * Ein Durchlauf: offene Nachrichten holen, Mitteilungen daraus machen, an
 * alle Geräte des Raums schicken, erledigt melden. Ohne Deno-Besonderheiten,
 * damit tests/test-push-senden.mjs denselben Code in Node laufen lässt – mit
 * eigenem `holen` statt fetch.
 *
 * Den Ausweis (VAPID) holt sie sich aus der Datenbank, siehe vapidHolen.
 *
 * Zugestellt ist, was einmal versucht wurde: Lieber eine Mitteilung
 * verlieren, wenn ein Push-Dienst gerade hakt, als dieselbe nach jedem
 * Anstoß noch einmal brummen zu lassen. Ein Abo, das der Dienst nicht mehr
 * kennt (404, 410), fliegt raus.
 *
 * highlightLauf ist der zweite Durchlauf, einmal am Tag: die Highlights aus
 * dem Programm (highlights.js) an dieselben Geräte.
 */
import { mitteilungen } from './nachricht.js';
import { senden, b64url, schluesselpaar } from './webpush.js';
import { highlights, highlightMitteilung, PROGRAMM } from './highlights.js';

/** Wen ein Push-Dienst anschreiben kann, wenn etwas klemmt (RFC 8292, sub). */
export const SUBJECT = 'https://finanzdienste.github.io/Freizeit/';

/**
 * Die Funktionen bei Supabase, die nur der Betreiber-Schlüssel aufrufen darf.
 * Eine Funktion ohne Rückgabe (freizeit_push_fertig) beantwortet PostgREST
 * mit leerem Körper (204) – das ist null, kein Fehler.
 */
async function rpc(url, schluessel, name, body, holen) {
  const r = await holen(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: schluessel, Authorization: `Bearer ${schluessel}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${name}: ${r.status} ${text.slice(0, 200)}`);
  return text.trim() ? JSON.parse(text) : null;
}

/**
 * Das VAPID-Schlüsselpaar aus der Datenbank – beim allerersten Lauf erzeugt
 * die Function eins und legt es ab; laufen zwei zugleich, gilt das erste.
 * @returns {{ oeffentlich, privat, subject }}
 */
export async function vapidHolen({ url, schluessel, holen = fetch }) {
  let paar = await rpc(url, schluessel, 'freizeit_push_schluessel', {}, holen);
  if (!paar) {
    const neu = await schluesselpaar();
    paar = await rpc(url, schluessel, 'freizeit_push_schluessel_setzen', { p_oeffentlich: neu.oeffentlich, p_privat: neu.privat }, holen);
  }
  if (!paar || typeof paar.oeffentlich !== 'string' || typeof paar.privat !== 'string') throw new Error('kein VAPID-Schlüsselpaar');
  return { oeffentlich: paar.oeffentlich, privat: paar.privat, subject: SUBJECT };
}

/** Ein Thema je Mitteilung (höchstens 32 Zeichen base64url): Der Push-Dienst ersetzt damit, was das Gerät noch nicht abgeholt hat. */
async function thema(tag) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tag));
  return b64url.zu(h).slice(0, 32);
}

/**
 * Eine Mitteilung an die Abos ihres Raums. Zählt mit, was durchging, was
 * schiefging und welche Abos tot sind (404, 410 – je Endpunkt nur einmal
 * versucht).
 */
async function zustellen(m, abos, vapid, holen, z) {
  const text = JSON.stringify({ titel: m.titel, text: m.text, tag: m.tag, url: m.url });
  const topic = await thema(m.tag);
  for (const abo of Array.isArray(abos) ? abos : []) {
    if (!abo || typeof abo.endpoint !== 'string' || z.tot.has(abo.endpoint)) continue;
    const dienst = new URL(abo.endpoint).host;
    try {
      const status = await senden(abo, text, vapid, { topic, holen });
      z.versuche.push(`${dienst} ${status}`);
      if (status === 201 || status === 200) z.gesendet++;
      else if (status === 404 || status === 410) z.tot.add(abo.endpoint);
      else z.fehler.push(`${status} ${dienst}`);
    } catch (e) {
      z.versuche.push(`${dienst} ${String(e && e.message ? e.message : e).slice(0, 60)}`);
      z.fehler.push(String(e && e.message ? e.message : e).slice(0, 120));
    }
  }
}

/**
 * @param {object} o
 * @param {string} o.url         Supabase-URL des Projekts
 * @param {string} o.schluessel  service_role
 * @param {object} [o.vapid]     { oeffentlich, privat, subject } – sonst aus der Datenbank
 * @param {Function} [o.holen]   fetch
 * @returns {{ nachrichten, mitteilungen, gesendet, fehler, tot, versuche }}
 */
export async function lauf({ url, schluessel, vapid = null, holen = fetch }) {
  const liste = await rpc(url, schluessel, 'freizeit_push_offen', {}, holen);
  if (!liste.length) return { nachrichten: 0, mitteilungen: 0, gesendet: 0, fehler: [], tot: 0, versuche: [] };
  if (!vapid) vapid = await vapidHolen({ url, schluessel, holen });
  const alle = mitteilungen(liste);
  // Je Versuch eine Zeile fürs Protokoll: Push-Dienst und sein Status.
  const z = { gesendet: 0, fehler: [], tot: new Set(), versuche: [] };
  for (const m of alle) await zustellen(m, m.abos, vapid, holen, z);
  const ids = liste.map((n) => n.id).filter((id) => Number.isInteger(id));
  if (ids.length || z.tot.size) {
    await rpc(url, schluessel, 'freizeit_push_fertig', { p_ids: ids, p_tot: [...z.tot] }, holen);
  }
  return { nachrichten: liste.length, mitteilungen: alle.length, gesendet: z.gesendet, fehler: z.fehler, tot: z.tot.size, versuche: z.versuche };
}

/**
 * Der Lauf für die Highlights (highlights.js): je Plan mit Abo, was jetzt
 * dran ist, als eine Mitteilung. Erst eintragen, dann senden – die
 * Datenbank gibt nur zurück, was vorher noch nicht gemeldet war, so kommt
 * auch bei zwei Läufen zugleich nichts doppelt.
 * @param {object} o  wie bei lauf, dazu
 * @param {Date}   [o.jetzt]
 * @param {string} [o.programm]  Adresse von programm.json
 * @returns {{ raeume, highlights, gesendet, fehler, tot, versuche }}
 */
export async function highlightLauf({ url, schluessel, vapid = null, holen = fetch, jetzt = new Date(), programm = PROGRAMM }) {
  const raeume = await rpc(url, schluessel, 'freizeit_highlight_raeume', {}, holen);
  const z = { gesendet: 0, fehler: [], tot: new Set(), versuche: [] };
  let gemeldet = 0;
  if (Array.isArray(raeume) && raeume.length) {
    const r = await holen(programm, { headers: { 'Cache-Control': 'no-cache' } });
    if (!r.ok) throw new Error(`Programm: ${r.status}`);
    const daten = await r.json();
    for (const raum of raeume) {
      const dran = highlights(daten, { jetzt, bock: raum.bock, gemeldet: raum.gemeldet });
      if (!dran.length) continue;
      const neu = await rpc(url, schluessel, 'freizeit_highlight_melden', { p_raum: raum.raum, p_termine: dran.map((h) => h.id) }, holen);
      const liste = dran.filter((h) => Array.isArray(neu) && neu.includes(h.id));
      if (!liste.length) continue;
      gemeldet += liste.length;
      if (!vapid) vapid = await vapidHolen({ url, schluessel, holen });
      await zustellen(highlightMitteilung(liste, raum.raum, jetzt), raum.abos, vapid, holen, z);
    }
  }
  if (z.tot.size) await rpc(url, schluessel, 'freizeit_push_fertig', { p_ids: [], p_tot: [...z.tot] }, holen);
  return { raeume: Array.isArray(raeume) ? raeume.length : 0, highlights: gemeldet, gesendet: z.gesendet, fehler: z.fehler, tot: z.tot.size, versuche: z.versuche };
}
