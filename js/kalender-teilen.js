/*
 * Google Kalender teilen: Wer eingeladen ist, kann dem Gastgeber zeigen, wann
 * er belegt ist – freiwillig, und bis er es wieder ausschaltet. Nur Zeiten,
 * keine Titel: Mehr Recht holt sich die App bei Google gar nicht.
 *
 * Anders als der Standort hängt das nicht daran, dass die App offen ist: Nach
 * der Zustimmung bei Google fragt der Server alle fünf Minuten selbst nach
 * (supabase/functions/freizeit-kalender). Die App schickt nur hin und zeigt an.
 *
 *   1. Ein Tipp: freizeit_kalender_antrag gibt einen Antrag, damit zu Google.
 *   2. Google schickt zurück auf kalender.html (js/kalender-seite.js); die
 *      gibt den Code der Edge Function und führt in die App zurück.
 *   3. Der nächste Abgleich zeigt, dass es an ist (personen[].kalender).
 *
 * Ob es an ist, weiß allein der Server – auf jedem Gerät steht dasselbe.
 * Gemerkt wird nur das Ausschalten ohne Netz (gemeinsam.kalenderAus), bis es
 * beim Abgleich durch ist. Einschalten braucht Netz: Google fragt ja nach.
 */
import { GOOGLE } from './config.js';

const RECHT = 'https://www.googleapis.com/auth/calendar.freebusy';
/** Der Antrag, mit dem dieses Gerät zu Google ging – kalender.html erkennt daran, dass hier getippt wurde. */
export const ANTRAG = 'freizeit.kalender.antrag';

/** Nur für die Sitzung: ist man gerade auf dem Weg zu Google, was ging schief. */
export const kalenderUi = { laeuft: false, fehler: '' };

/** Ist es eingerichtet? Ohne Client-ID (config.js) steht in der App nichts davon. */
export const kalenderGeht = () => Boolean(GOOGLE.kunde);

/**
 * Wie es ums Teilen steht:
 *   an        der Schalter
 *   stand     von wann die Zeiten sind (ISO) – oder '', solange noch keine da sind
 *   getrennt  Google kennt die Freigabe nicht mehr
 *   wartet    ausgeschaltet, aber der Server weiß es noch nicht
 */
export function kalenderStand(g) {
  const ich = g.stand.personen.find((p) => p.id === g.ich.id);
  const dort = ich && ich.kalender && typeof ich.kalender === 'object' ? ich.kalender : null;
  return {
    an: Boolean(dort) && !g.kalenderAus,
    stand: (dort && dort.stand) || '',
    getrennt: Boolean(dort && dort.fehler),
    wartet: Boolean(dort && g.kalenderAus),
  };
}

/** Googles Seite zum Zustimmen. */
export function googleLink(antrag) {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: GOOGLE.kunde,
    redirect_uri: new URL('kalender.html', location.origin + location.pathname).href,
    response_type: 'code',
    scope: RECHT,
    // Dauerhaft, damit der Server auch nachfragen kann, wenn die App zu ist.
    access_type: 'offline',
    prompt: 'consent',
    state: antrag,
  })}`;
}
