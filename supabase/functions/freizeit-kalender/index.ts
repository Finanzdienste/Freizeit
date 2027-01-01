/*
 * Edge Function freizeit-kalender: Wer eingeladen ist, teilt dem Gastgeber,
 * wann er laut Google Kalender belegt ist (supabase/gemeinsam.sql, KALENDER).
 *
 *   GET   ?antrag=…  zu wem der Antrag gehört – { name, gastgeber } –, damit
 *         kalender.html fragen kann, ob es der Richtige ist.
 *   POST  { "antrag": "…", "code": "…" }  von Google zurück: verbinden.
 *   POST  {}  alle fünf Minuten von pg_cron: die Zeiten auffrischen.
 *
 * Der Aufruf braucht keinen Ausweis (verify_jwt aus): Antrag und Code sind
 * zufällig und gelten einmal, und wer den Lauf anstößt, löst nur aus, was
 * ohnehin anstünde – höchstens alle zwei Minuten.
 *
 * Aus der Google Cloud braucht sie GOOGLE_CLIENT_ID (öffentlich, dieselbe wie
 * in js/config.js) und GOOGLE_CLIENT_SECRET – beides unter Supabase → Edge
 * Functions → Secrets, das Geheimnis trägt der Betreiber selbst ein (README
 * „Kalender teilen einrichten“). Solange eins fehlt, tut sie nichts.
 */
import { verbinden, wer, kalenderLauf, Absage } from './kalender.js';

const KOPF = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' };
const antwort = (body: unknown, status = 200) => Response.json(body, { status, headers: KOPF });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: KOPF });
  const o = {
    url: Deno.env.get('SUPABASE_URL') || '',
    schluessel: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
    kunde: (Deno.env.get('GOOGLE_CLIENT_ID') || '').trim(),
    geheimnis: (Deno.env.get('GOOGLE_CLIENT_SECRET') || '').trim(),
  };
  if (!o.url || !o.schluessel || !o.kunde || !o.geheimnis) return antwort({ fehler: 'Kalender teilen ist noch nicht eingerichtet.' }, 503);
  try {
    if (req.method === 'GET') {
      const person = await wer(o, new URL(req.url).searchParams.get('antrag') || '');
      return person ? antwort(person) : antwort({ fehler: 'Diesen Antrag gibt es nicht mehr.' }, 404);
    }
    const auftrag = await req.json().catch(() => null);
    if (auftrag && auftrag.antrag) return antwort(await verbinden(o, auftrag));
    const ergebnis = await kalenderLauf(o);
    if (ergebnis.getrennt || ergebnis.zurueck || ergebnis.fehler.length) console.log('freizeit-kalender:', JSON.stringify(ergebnis));
    return antwort(ergebnis);
  } catch (e) {
    if (e instanceof Absage) return antwort({ fehler: e.message }, 400);
    console.error('freizeit-kalender:', e);
    return antwort({ fehler: 'Das hat nicht geklappt. Versuch es gleich noch einmal.' }, 500);
  }
});
