/*
 * Standort teilen: Wer eingeladen ist, kann dem Gastgeber zeigen, wo er ist –
 * freiwillig, und bis er es wieder ausschaltet.
 *
 * Eingeschaltet wird es nur mit einem Tipp (Einstellungen → „Standort
 * teilen“); der Browser fragt dabei selbst noch einmal. Danach misst die App
 * nach, solange sie offen und zu sehen ist: beim Öffnen, beim Zurückkommen
 * und alle paar Minuten. Bei geschlossener App geht das nicht – das darf eine
 * Web-App weder auf Android noch auf dem iPhone. Der Gastgeber sieht deshalb
 * immer dazu, von wann der Standort ist.
 *
 * Gesendet wird beim Abgleich (gemeinsam.js) an freizeit_standort, und nur,
 * wenn es sich lohnt (lohnt()). Ohne Netz bleibt der letzte Punkt hier liegen
 * und geht beim nächsten Abgleich raus – mit seinem Alter, damit „vor zwei
 * Stunden“ stimmt. Auch das Ausschalten wartet so lange. Der Server zeigt den
 * Standort nur dem Gastgeber und einem selbst, hebt nur den letzten auf und
 * löscht ihn beim Ausschalten (supabase/gemeinsam.sql, STANDORT).
 *
 * Gemerkt ist es im Plan (speicher.js, gemeinsam.teilt), je Gerät:
 *   an        dieses Gerät teilt
 *   offen     das Ein- oder Ausschalten hat der Server noch nicht
 *   punkt     zuletzt gemessen:  { geo, genau (Meter), zeit (ms) } oder null
 *   gesendet  zuletzt angekommen: dasselbe oder null
 * Schaltet man auf einem anderen Gerät aus, fehlt der eigene Standort im
 * Stand vom Server – dann hört auch dieses hier auf (standortAbgeglichen).
 *
 * Mit dem Bezugspunkt für Entfernungen (standort.js) hat das nichts zu tun:
 * Der bleibt auf dem Gerät.
 */
import { punktOk, kmZwischen, orten } from './standort.js';

const MINUTE = 60 * 1000;
/** Älter nimmt und zeigt der Server keinen. */
export const HOECHSTALTER = 7 * 24 * 60 * MINUTE;
/** So oft wird höchstens nachgemessen … */
const MESSPAUSE = 2 * MINUTE;
/** … und ohne Bewegung so oft gesendet. */
const SENDEPAUSE = 5 * MINUTE;
/** Ab wann ein alter Standort die Zeile im Programm wert ist, wenn der Browser erst wieder fragen muss. */
const AUFFRISCHEN_AB = 30 * MINUTE;

/** Nur für die Sitzung: wird gerade gemessen, was ging schief, was sagt der Browser ('' unbekannt, granted, prompt, denied). */
export const teilenUi = { laeuft: false, fehler: '', darf: '' };

const frisch = (p) => punktOk(p.geo) && Number.isFinite(p.zeit) && Date.now() - p.zeit < HOECHSTALTER;

const teilt = (g) => (g && !g.raus && g.teilt && typeof g.teilt === 'object' ? g.teilt : null);

/** Was der Server von einem selbst zeigt: { geo, genau, zeit }, {} (geteilt, aber nichts Neues) oder null. */
function eigener(g) {
  const ich = g.stand.personen.find((p) => p.id === g.ich.id);
  return ich && ich.standort ? ich.standort : null;
}

/**
 * Wie es ums Teilen steht – für die Ansichten:
 *   an      der Schalter
 *   hier    dieses Gerät schickt den Standort (sonst ein anderes)
 *   zeit    von wann der ist, den der Gastgeber sieht (ISO) – oder ''
 *   wartet  was der Server noch nicht hat: 'an', 'aus' – oder 'punkt', wenn
 *           das Gerät noch keinen gefunden hat; sonst ''
 */
export function teilenStand(g) {
  const t = teilt(g);
  const dort = eigener(g);
  let wartet = '';
  if (t && t.an && !(t.punkt && frisch(t.punkt))) wartet = 'punkt';
  else if (t && t.offen) wartet = t.an ? 'an' : (dort ? 'aus' : '');
  return {
    an: t ? Boolean(t.an) : Boolean(dort),
    hier: Boolean(t && t.an),
    zeit: dort && dort.zeit ? dort.zeit : '',
    wartet,
  };
}

// --- Messen

let messung = null;
let zuletztGemessen = 0;
// In dieser Sitzung hat der Browser schon einen Standort herausgegeben. Dann
// fragt er nicht noch einmal – auch das iPhone nicht, das weiter „prompt“ sagt.
let geklappt = false;

function punktAus(pos) {
  const { latitude, longitude, accuracy } = pos.coords;
  const jetzt = Date.now();
  const alter = jetzt - pos.timestamp;
  return {
    geo: [Number(latitude.toFixed(5)), Number(longitude.toFixed(5))],
    genau: Math.round(Math.min(1e6, Math.max(0, accuracy || 0))),
    // Manche Browser zählen die Zeit anders. Passt sie nicht zur Uhr, gilt jetzt.
    zeit: alter >= 0 && alter < 15 * MINUTE ? Math.round(pos.timestamp) : jetzt,
  };
}

/** Einmal messen – erst genau; findet das Gerät so nichts (drinnen), dann ungefähr. Läuft schon eine Messung, gilt die. */
function messen() {
  messung ||= (async () => {
    let pos;
    try {
      pos = await orten({ enableHighAccuracy: true, timeout: 15000, maximumAge: MINUTE });
    } catch (e) {
      if (e.code !== 2 && e.code !== 3) throw e;
      pos = await orten({ enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * MINUTE });
    }
    geklappt = true;
    teilenUi.darf = 'granted';
    return punktAus(pos);
  })().finally(() => {
    messung = null;
    zuletztGemessen = Date.now();
  });
  return messung;
}

/** Was der Browser zum Standort sagt – ohne zu fragen: granted, prompt oder denied. */
async function erlaubnisPruefen() {
  let s = '';
  try { s = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { /* ältere iPhones können das nicht sagen */ }
  if (s === 'denied') geklappt = false;
  teilenUi.darf = s !== 'denied' && geklappt ? 'granted' : (s || 'prompt');
  return teilenUi.darf;
}

/**
 * Den Standort auf einen Tipp hin bestimmen – nur dann darf der Browser
 * fragen. Zurück: ein Punkt, oder null, wenn das Gerät gerade keinen findet.
 * Wirft mit einem Satz, wenn es nicht darf.
 */
async function messenAufTipp() {
  try {
    return await messen();
  } catch (e) {
    if (e.code === 2 || e.code === 3) return null;
    if (e.code !== 1) throw new Error('Dieser Browser gibt keinen Standort heraus.');
    await erlaubnisPruefen();
    throw new Error('Den Standort hast du nicht freigegeben. Erlauben kannst du ihn in den Einstellungen des Browsers für diese Seite – dann hier noch einmal tippen.');
  }
}

/**
 * Einschalten. Findet das Gerät gerade keinen Standort, gilt es trotzdem: Der
 * erste, den es findet, geht raus. Zurück: false, wenn sich der Plan währenddessen
 * erledigt hat (`gilt` – die Frage des Browsers kann lange offen stehen).
 */
export async function teilenEinschalten(g, gilt = () => true) {
  const punkt = await messenAufTipp();
  if (!gilt()) return false;
  g.teilt = { an: true, offen: true, punkt, gesendet: null };
  return true;
}

/** Ausschalten: gilt hier sofort, der Server erfährt es beim nächsten Abgleich. */
export function teilenAusschalten(g) {
  g.teilt = { an: false, offen: true, punkt: null, gesendet: null };
}

/** „Auffrischen“: noch einmal messen, auf einen Tipp hin. */
export async function teilenAuffrischen(g) {
  const punkt = await messenAufTipp();
  const t = teilt(g);
  if (!punkt) throw new Error('Dein Gerät findet gerade keinen Standort. Später noch einmal versuchen.');
  if (t && t.an) t.punkt = punkt;
}

/**
 * Nachmessen, solange die App offen ist – nur, wenn dieses Gerät teilt und der
 * Browser den Standort ohne Nachfrage herausgibt. Zurück: ob es etwas zu
 * senden gibt.
 */
export async function teilenNachmessen(g) {
  if (!teilt(g) || !teilt(g).an) return false;
  if (await erlaubnisPruefen() !== 'granted') return false;
  let t = teilt(g);
  if (t && t.an && !(t.punkt && Math.abs(Date.now() - zuletztGemessen) < MESSPAUSE)) {
    let punkt = null;
    try { punkt = await messen(); } catch { /* beim nächsten Mal */ }
    t = teilt(g); // inzwischen womöglich ausgeschaltet
    if (t && t.an && punkt) t.punkt = punkt;
  }
  return Boolean(standortAuftrag(g));
}

/** Muss der Browser erst wieder fragen (auf dem iPhone nach jedem Öffnen), und der letzte Standort ist schon älter? Dann braucht es einen Tipp. */
export function auffrischenNoetig(g) {
  const t = teilt(g);
  return Boolean(t && t.an && teilenUi.darf === 'prompt' && Date.now() - ((t.punkt && t.punkt.zeit) || 0) > AUFFRISCHEN_AB);
}

// --- Senden (gemeinsam.js, einmalAbgleichen)

/** Lohnt sich der neue Punkt? Nach fünf Minuten immer, davor bei Bewegung über die Messgenauigkeit hinaus – oder wenn er viel genauer ist. */
function lohnt(neu, alt) {
  // Lag der letzte in der Zukunft, ging die Uhr damals falsch – er zählt nicht.
  if (!alt || alt.zeit > Date.now()) return true;
  if (neu.zeit <= alt.zeit) return false;
  return neu.zeit - alt.zeit >= SENDEPAUSE
    || kmZwischen(neu.geo, alt.geo) * 1000 >= Math.max(50, neu.genau)
    || neu.genau * 2 <= alt.genau;
}

/** Was der Server erfahren soll: { an, punkt, params } für freizeit_standort – oder null. */
export function standortAuftrag(g) {
  const t = teilt(g);
  if (!t) return null;
  if (!t.an) return t.offen ? { an: false, punkt: null, params: { p_standort: null } } : null;
  const { punkt } = t;
  if (!punkt || !frisch(punkt) || (!t.offen && !lohnt(punkt, t.gesendet))) return null;
  return {
    an: true,
    punkt,
    params: {
      // Sein Alter statt einer Uhrzeit: So zählt nur die Uhr des Servers.
      p_standort: { geo: punkt.geo, genau: punkt.genau, alter: Math.max(0, Math.round((Date.now() - punkt.zeit) / 1000)) },
      // Nur beim Einschalten: Sonst erneuert der Server bloß, was geteilt ist.
      ...(t.offen ? { p_neu: true } : {}),
    },
  };
}

/** Der Server hat den Auftrag. Wurde währenddessen umgeschaltet, bleibt das Neue offen. */
export function standortErledigt(g, auftrag) {
  const t = teilt(g);
  if (!t || Boolean(t.an) !== auftrag.an) return;
  if (!t.an) g.teilt = null;
  else Object.assign(t, { offen: false, gesendet: auftrag.punkt });
}

/** Der Server lehnt ihn ab – das geht auch später nicht durch. */
export function standortVerworfen(g, auftrag) {
  const t = teilt(g);
  if (t && Boolean(t.an) === auftrag.an) g.teilt = null;
}

/** Nach dem Abgleich: Zeigt der Server den eigenen Standort nicht mehr, wurde auf einem anderen Gerät ausgeschaltet. */
export function standortAbgeglichen(g) {
  const t = teilt(g);
  if (t && t.an && !t.offen && !eigener(g)) g.teilt = null;
}
