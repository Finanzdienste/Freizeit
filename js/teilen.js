/*
 * Weitergeben: als fertige WhatsApp-Nachricht (vorweg die Frage, ob der andere
 * Lust hat) oder als Termin im Google-Kalender.
 *
 * Beides sind gewöhnliche Links. wa.me öffnet WhatsApp mit dem Text, man
 * wählt nur noch den Kontakt; der Kalender-Link öffnet einen ausgefüllten
 * Termin in Google Kalender. Kein Download, keine Berechtigung.
 *
 * Grundlage ist ein „Eintrag“, wie ihn karte.js aus Termin, Konzert oder
 * Ausflugsziel baut (siehe dort).
 *
 * Der Link in der WhatsApp-Nachricht führt in die App, nicht zur Quelle – und
 * zwar direkt auf ihre eigene Adresse: Nur einen Link in ihrem Bereich gibt
 * Android an die installierte App (dazu dort „Unterstützte Links öffnen“);
 * die kurze Adresse freizeit-hh.github.io ginge immer erst an den
 * Standardbrowser, und der kennt die eigenen Daten nicht. Einladungen laufen
 * weiter über die kurze Adresse – wer eingeladen wird, hat die App ja noch
 * nicht. #eintrag=t:<id>:<tag> öffnet den Termin an seinem Tag, #eintrag=l:<id>
 * (bei Eingeplantem &tag=<tag>) das Laufende, #eintrag=i:<id> die Idee unter
 * „Was immer geht“, #eintrag=f:<imdb> den Film in der Top 250 – jeweils
 * aufgeklappt (app.js, linkFolgen). Die Quelle steht dort an der Karte.
 */
import { datumMitTag, tagMonat, datumLang, beginn, plusTage } from './zeit.js';
import { preisSagtWas, sichererLink, istOnline } from './text.js';

/** Datum und Uhrzeit für Menschen: „Mittwoch, 28.10.2026, 19:30 Uhr“. */
export function wannText(eintrag) {
  if (eintrag.datum) {
    const z = String(eintrag.zeit || '');
    if (!z) return datumMitTag(eintrag.datum);
    return `${datumMitTag(eintrag.datum)}, ${z}${/\d$/.test(z) ? ' Uhr' : ''}`;
  }
  if (eintrag.von && eintrag.bis) return `${tagMonat(eintrag.von)}–${datumLang(eintrag.bis)}: ${eintrag.zeit}`;
  return eintrag.zeit || '';
}

/** Die Adresse der App – ohne #… und ?…, auch aus der installierten App; ohne Browser leer. */
export const appAdresse = () => (typeof location === 'undefined' ? '' : new URL('./', location.href).href);

/** Wo die App liegt und unter welcher kurzen Adresse Einladungen laufen (Repo freizeit-hh/freizeit-hh.github.io). */
export const APP_ADRESSE = 'https://finanzdienste.github.io/Freizeit/';
export const TEILEN_ADRESSE = 'https://freizeit-hh.github.io/';

/**
 * Die Adresse für Einladungen: läuft die App unter ihrer echten Adresse, die kurze Weiterleitung
 * freizeit-hh.github.io – sie reicht alles hinter dem # weiter (#einladung=…, auch ältere #eintrag=…).
 * Sonst (zum Testen, lokal) die Adresse, unter der die App gerade läuft. `basis` ist appAdresse() oder ein Testwert.
 */
export const teilenAdresse = (basis = appAdresse()) => (basis === APP_ADRESSE ? TEILEN_ADRESSE : basis);

/**
 * Der Link in die App zu einem Eintrag. Bei Eingeplantem der Eintrag dahinter (bei Laufendem mit dem
 * geplanten Tag); eigene Ideen kennt nur, wer sie hat – dann die App selbst. Ohne Adresse leer.
 */
export function appLink(eintrag, basis) {
  if (!basis) return '';
  let k = String(eintrag.schluessel || '');
  const plan = k.match(/^p:(\d{4}-\d{2}-\d{2}):(.+)$/);
  if (plan) [, , k] = plan;
  if (!/^[tlif]:./.test(k)) return basis;
  const p = new URLSearchParams({ eintrag: k });
  if (plan && k.startsWith('l:')) p.set('tag', plan[1]);
  // Doppelpunkte dürfen im #… stehen – lesbarer als %3A.
  return `${basis}#${p.toString().replaceAll('%3A', ':')}`;
}

/**
 * Die Frage, mit der die Nachricht anfängt (Tobi, 29.12.2026: „hey, hättest du lust, das mit mir zu
 * machen?“; 2.1.2027: ohne „du“, damit sie auch in eine Gruppe passt) – eine Übertragung oder einen Film schaut man, alles andere macht man.
 */
export const frageText = (eintrag) => `Hey, Lust, das zusammen zu ${istOnline(eintrag) || eintrag.imdb ? 'schauen' : 'machen'}?`;

/** Die Nachricht: erst die Frage, dann der Eintrag; `app` ist der Link in die App (appLink) – ohne ihn der Link zur Quelle. */
export function whatsappText(eintrag, { app = '' } = {}) {
  const zeilen = [frageText(eintrag), '', `*${eintrag.titel}*`];
  const wann = wannText(eintrag);
  if (wann) zeilen.push(`${eintrag.datum || eintrag.von ? '📅' : '🕒'} ${wann}`);
  if (eintrag.ort && eintrag.ort !== eintrag.titel) zeilen.push(`${istOnline(eintrag) ? '📺' : '📍'} ${eintrag.ort}`);
  if (eintrag.beschreibung) zeilen.push(eintrag.beschreibung);
  if (eintrag.imdb) zeilen.push(`⭐ IMDb Top 250, Platz ${eintrag.imdb}`);
  if (preisSagtWas(eintrag.preis)) zeilen.push(`💶 ${eintrag.preis}`);
  // Bei Naturzielen gilt der Weg „ab Wandsbek“ – der andere wohnt woanders.
  if (eintrag.anreise && !eintrag.naturziel) zeilen.push(`🚆 ${eintrag.anreise}`);
  if (eintrag.unsicher) zeilen.push(`⚠️ Noch nicht sicher: ${eintrag.unsicher}`);
  const link = app || sichererLink(eintrag.link);
  if (link) zeilen.push(`🔗 ${link}`);
  return zeilen.join('\n');
}

/** wa.me mit der fertigen Nachricht – der Link darin führt direkt in die App (ihre eigene Adresse, siehe oben). */
export const whatsappLink = (eintrag) => `https://wa.me/?text=${encodeURIComponent(whatsappText(eintrag, { app: appLink(eintrag, appAdresse()) }))}`;

/**
 * Die App weiterempfehlen (Einstellungen → App; Tobi, 2.1.2027: „hey hier können wir schauen was wir so
 * machen wollen“). `link` ist beim Gastgeber die Einladung in seinen Plan, sonst nur die App.
 */
export const empfehlungsText = (link) => `Hey, in der App hier können wir schauen, was wir so machen wollen: Konzerte, Kino, Ausflüge und Ideen für Hamburg und Umgebung 🙂\n\n${link}`;
export const empfehlungsLink = (link) => `https://wa.me/?text=${encodeURIComponent(empfehlungsText(link))}`;

const kompakt = (iso) => iso.replaceAll('-', '');
const hhmm = (t) => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}${String(t % 60).padStart(2, '0')}00`;

/**
 * Google-Kalender-Link für einen Eintrag mit Datum, sonst null.
 * Ohne Uhrzeit ein ganztägiger Termin; ohne Ende zwei Stunden.
 */
export function kalenderLink(eintrag) {
  if (!eintrag.datum) return null;
  const start = eintrag.ganztags ? null : beginn(eintrag.zeit || '');
  let dates;
  if (start === null) {
    dates = `${kompakt(eintrag.datum)}/${kompakt(plusTage(eintrag.datum, 1))}`;
  } else {
    const endeMin = eintrag.endeMin && eintrag.endeMin > start ? eintrag.endeMin : start + 120;
    const endTag = endeMin >= 24 * 60 ? plusTage(eintrag.datum, 1) : eintrag.datum;
    dates = `${kompakt(eintrag.datum)}T${hhmm(start)}/${kompakt(endTag)}T${hhmm(endeMin)}`;
  }
  const details = [eintrag.beschreibung, preisSagtWas(eintrag.preis) ? `Preis: ${eintrag.preis}` : '', eintrag.anreise ? `Anreise: ${eintrag.anreise}` : '', sichererLink(eintrag.link)]
    .filter(Boolean).join('\n\n');
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: eintrag.titel,
    dates,
    ctz: 'Europe/Berlin',
    details,
    location: eintrag.ort || '',
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** iPhone, iPad (auch das iPad, das sich als Mac ausgibt). */
export const istApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Läuft die App vom Home-Bildschirm (und nicht im Browser)? */
export const alsApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** Text für eine iCalendar-Zeile: \, ; , und Zeilenumbrüche maskieren. */
const icsWert = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lange Zeilen falten, wie RFC 5545 es will (hier großzügig nach 60 Zeichen). */
const falten = (zeile) => (zeile.length <= 70 ? zeile : zeile.match(/.{1,60}/gu).join('\r\n '));

/**
 * Der Termin als .ics – für den Kalender des iPhones. Uhrzeiten als
 * Ortszeit Europe/Berlin; ohne Uhrzeit ein ganztägiger Termin.
 */
export function icsText(eintrag) {
  const start = eintrag.ganztags ? null : beginn(eintrag.zeit || '');
  const tag = eintrag.datum.replaceAll('-', '');
  const hhmm = (t) => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}${String(t % 60).padStart(2, '0')}00`;
  let zeit;
  if (start === null) {
    zeit = [`DTSTART;VALUE=DATE:${tag}`, `DTEND;VALUE=DATE:${plusTage(eintrag.datum, 1).replaceAll('-', '')}`];
  } else {
    const endeMin = eintrag.endeMin && eintrag.endeMin > start ? eintrag.endeMin : start + 120;
    const endTag = (endeMin >= 24 * 60 ? plusTage(eintrag.datum, 1) : eintrag.datum).replaceAll('-', '');
    zeit = [`DTSTART;TZID=Europe/Berlin:${tag}T${hhmm(start)}`, `DTEND;TZID=Europe/Berlin:${endTag}T${hhmm(endeMin)}`];
  }
  const jetzt = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const details = [eintrag.beschreibung, preisSagtWas(eintrag.preis) ? `Preis: ${eintrag.preis}` : '', eintrag.anreise ? `Anreise: ${eintrag.anreise}` : '']
    .filter(Boolean).join('\n');
  const link = sichererLink(eintrag.link);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Freizeit-App//DE', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${icsWert(eintrag.schluessel || `${tag}-${eintrag.titel}`)}@freizeit`,
    `DTSTAMP:${jetzt}`,
    ...zeit,
    `SUMMARY:${icsWert(eintrag.titel)}`,
    eintrag.ort ? `LOCATION:${icsWert(eintrag.ort)}` : '',
    details ? `DESCRIPTION:${icsWert(details)}` : '',
    link ? `URL:${link}` : '',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).map(falten).join('\r\n');
}

/**
 * Wohin der Knopf „Kalender“ führt: auf dem iPhone eine .ics-Datei für den
 * Kalender des Geräts, sonst der ausgefüllte Termin in Google Kalender.
 */
export function kalenderZiel(eintrag) {
  if (!eintrag.datum) return null;
  if (istApple()) {
    return { href: `data:text/calendar;charset=utf-8,${encodeURIComponent(icsText(eintrag))}`, datei: 'termin.ics' };
  }
  return { href: kalenderLink(eintrag), datei: '' };
}
