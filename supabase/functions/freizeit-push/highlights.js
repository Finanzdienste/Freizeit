/*
 * Highlights: Was im Programm besonders gut ist, meldet die Function dem
 * Gastgeber – Tobi, 27.12.2026: „Ich will auch push benachrichtigungen
 * bekommen wenns iwelche besonders coolen Events oder so gibt“.
 *
 * Besonders gut heißt: Score ab SCHWELLE (der Score vom Monatslauf, README
 * „Das Beste zuerst“ – ab 85 ist es etwa jeder hundertste Termin). Gemeldet
 * wird jeder Termin einmal, egal an wie vielen Tagen er läuft, und zwar
 * sobald sein nächster Tag höchstens VORLAUF Tage entfernt ist: früh genug
 * zum Verabreden, nah genug, dass man es nicht wieder vergisst. Was später
 * ins Programm kommt (Kino der Woche), meldet der nächste Lauf. Nicht
 * gemeldet wird, was der Gastgeber schon angehakt hat, was ausverkauft ist,
 * was in einer ausgeblendeten Region liegt und was heute in weniger als
 * einer Stunde anfängt.
 *
 * Anstoß: einmal am Tag pg_cron (supabase/gemeinsam.sql, HIGHLIGHTS) mit
 * { "art": "highlights" }; was gemeldet ist, merkt sich die Datenbank
 * (freizeit_highlight).
 */
import { wann } from './nachricht.js';

export const SCHWELLE = 85;
export const VORLAUF = 14;
/** Wie AUSGEBLENDET in js/text.js – tests/test-push-senden.mjs hält beide gleich. */
export const AUSGEBLENDET_REGIONEN = ['HAN', 'WIS'];
export const PROGRAMM = 'https://finanzdienste.github.io/Freizeit/daten/programm.json';

const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;

/** Heute in Hamburg (ISO) und die Minute des Tages – die Function läuft in UTC. */
export function berlin(jetzt = new Date()) {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(jetzt).map((p) => [p.type, p.value]));
  return { heute: `${t.year}-${t.month}-${t.day}`, minute: Number(t.hour) * 60 + Number(t.minute) };
}

function plusTage(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Die Zeit an einem Tag – wie zeitAm in js/zeit.js. */
const zeitAm = (e, iso) => String((e.zeiten && e.zeiten[iso]) || e.zeit || '');

/** Beginn in Minuten, wenn die Zeit mit HH:MM anfängt – sonst null (ganztags, „abends“). */
function beginn(zeit) {
  const m = /^(\d{1,2}):(\d{2})/.exec(zeit);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Die Highlights, die jetzt zu melden sind – nach Tag, am selben Tag das
 * Bessere zuerst.
 * @param {object} programm   daten/programm.json
 * @param {object} o
 * @param {Date}   o.jetzt
 * @param {string[]} o.bock     die Haken des Gastgebers (t:<id>:<Tag>, z:…, …)
 * @param {string[]} o.gemeldet ids, die in diesem Plan schon gemeldet sind
 * @returns {{ id, titel, datum, zeit, ort, score }[]}
 */
export function highlights(programm, { jetzt = new Date(), bock = [], gemeldet = [] } = {}) {
  const { heute, minute } = berlin(jetzt);
  const bis = plusTage(heute, VORLAUF);
  const angehakt = new Set();
  for (const k of Array.isArray(bock) ? bock : []) {
    const m = /^t:(.+):\d{4}-\d{2}-\d{2}$/.exec(String(k));
    if (m) angehakt.add(m[1]);
  }
  const schon = new Set((Array.isArray(gemeldet) ? gemeldet : []).map(String));
  const termine = programm && Array.isArray(programm.termine) ? programm.termine : [];
  const r = [];
  for (const e of termine) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id) continue;
    if (!Number.isInteger(e.score) || e.score < SCHWELLE) continue;
    if (e.ausverkauft || AUSGEBLENDET_REGIONEN.includes(e.region)) continue;
    if (schon.has(e.id) || angehakt.has(e.id)) continue;
    const tage = (Array.isArray(e.daten) ? e.daten : []).filter((d) => ISO_TAG.test(d)).sort();
    const tag = tage.find((d) => {
      if (d > heute) return true;
      if (d < heute) return false;
      const b = beginn(zeitAm(e, d));
      return b === null || b >= minute + 60;
    });
    if (!tag || tag > bis) continue;
    r.push({ id: e.id, titel: String(e.titel || ''), datum: tag, zeit: zeitAm(e, tag), ort: String(e.ort || ''), score: e.score });
  }
  return r.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : b.score - a.score));
}

/**
 * Die Mitteilung zu den Highlights eines Plans. Eins: Titel, Tag und Ort, ein
 * Tipp öffnet die Karte (#eintrag=…, wie ein geteilter Link). Mehrere: eine
 * Zeile je Highlight, ein Tipp öffnet das Programm.
 */
export function highlightMitteilung(liste, raum, jetzt = new Date()) {
  const tag = `freizeit:hl:${String(raum).slice(0, 12)}:${berlin(jetzt).heute}`;
  if (liste.length === 1) {
    const h = liste[0];
    return {
      titel: `Highlight: ${h.titel}`,
      text: [wann(h), h.ort, `Score ${h.score}`].filter(Boolean).join(' · '),
      tag,
      // Wie appLink in js/teilen.js: Doppelpunkte bleiben lesbar.
      url: `./#${new URLSearchParams({ eintrag: `t:${h.id}:${h.datum}` }).toString().replaceAll('%3A', ':')}`,
    };
  }
  const zeilen = liste.map((h) => `${wann({ datum: h.datum })} · ${h.titel}`);
  return {
    titel: `${liste.length} Highlights in den nächsten zwei Wochen`,
    text: zeilen.length > 5 ? [...zeilen.slice(0, 4), `… und ${zeilen.length - 4} weitere`].join('\n') : zeilen.join('\n'),
    tag,
    url: './#programm',
  };
}
