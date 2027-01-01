/*
 * kalender.html: Hierher schickt Google zurück, wenn jemand seinen Kalender
 * teilen will (kalender-teilen.js) – mit ?state=<Antrag>&code=… oder
 * ?error=…. Den Code bekommt die Edge Function freizeit-kalender.
 *
 * Die Seite kommt ohne den Stand der App aus: Auf dem iPhone landet man nach
 * Google womöglich in einem Fenster mit eigenem Speicher. Kennt dieses Gerät
 * den Antrag, geht es ohne weitere Frage zurück in die App. Sonst fragt sie
 * erst, wem man da etwas zeigt – so schiebt einem niemand mit einem fremden
 * Link unter, den eigenen Kalender zu teilen.
 */
import { SERVER } from './config.js';
import { esc } from './text.js';
import { ANTRAG } from './kalender-teilen.js';
import { darstellungAnwenden } from './darstellung.js';

const FUNKTION = `${SERVER.url}/functions/v1/freizeit-kalender`;
const feld = document.querySelector('#kalender-seite');
const frage = new URLSearchParams(location.search);
const antrag = frage.get('state') || '';
const code = frage.get('code') || '';
// Der Code gehört nicht in den Verlauf des Browsers.
history.replaceState(null, '', location.pathname);
darstellungAnwenden();

const ZURUECK = '<a class="knopf haupt" href="./#wir">Zurück zu Freizeit</a>';
const zeigen = (titel, text, knoepfe = ZURUECK) => {
  feld.innerHTML = `<h3>${esc(titel)}</h3><p>${esc(text)}</p><div class="aktionen">${knoepfe}</div>`;
};

/** Die Edge Function fragen. Wirft mit einem Satz; ohne Verbindung hat der Fehler nochmal = true. */
async function rufe(adresse, body) {
  let res;
  let j = null;
  try {
    res = await fetch(adresse, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    j = await res.json().catch(() => null);
  } catch {
    throw Object.assign(new Error('Keine Verbindung zum Server.'), { nochmal: true });
  }
  if (!res.ok) throw new Error((j && j.fehler) || 'Das hat nicht geklappt.');
  return j;
}

let hier = false;
try { hier = Boolean(antrag) && localStorage.getItem(ANTRAG) === antrag; } catch { /* dann eben fragen */ }

async function schritt(tun) {
  feld.innerHTML = '<p>Einen Moment …</p>';
  try {
    await tun();
  } catch (e) {
    zeigen('Noch nicht verbunden', e.message, e.nochmal ? '<button type="button" class="knopf haupt" id="nochmal">Noch einmal versuchen</button>' : ZURUECK);
    if (e.nochmal) document.querySelector('#nochmal').onclick = () => schritt(tun);
  }
}

async function verbinden() {
  const wer = await rufe(FUNKTION, { antrag, code });
  try { localStorage.removeItem(ANTRAG); } catch { /* egal */ }
  if (hier) location.replace('./#wir');
  else zeigen('Verbunden', `${wer.gastgeber} sieht jetzt, wann du belegt bist – nur die Zeiten. Dieses Fenster kannst du schließen und in die App zurückgehen.`);
}

async function fragen() {
  const wer = await rufe(`${FUNKTION}?antrag=${encodeURIComponent(antrag)}`);
  zeigen(`${wer.name}, deinen Kalender mit ${wer.gastgeber} teilen?`, `${wer.gastgeber} sieht dann, wann du belegt bist – nur die Zeiten, nicht, was du vorhast. Ausschalten kannst du es jederzeit in der App.`,
    '<button type="button" class="knopf haupt" id="ja">Ja, teilen</button><a class="knopf" href="./#wir">Nein</a>');
  document.querySelector('#ja').onclick = () => schritt(verbinden);
}

if (!antrag || !code) zeigen('Nicht verbunden', frage.get('error') === 'access_denied' ? 'Du hast bei Google abgebrochen. Geteilt wird nichts.' : 'Von Google kam keine Freigabe. Geteilt wird nichts.');
else schritt(hier ? verbinden : fragen);
