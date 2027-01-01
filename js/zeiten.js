/*
 * Wann hat der Gastgeber Zeit? – seine belegten Zeiten aus dem Kalender, ohne
 * Titel, wie im Terminplanungs-Assistenten.
 *
 * Die Zeiten reisen als Haken des Gastgebers mit dem Schlüssel
 * z:<Montag der Woche>; ihre daten sind
 *
 *   { "z": [[von, bis], …], "stand": "2026-11-02T07:10" }
 *
 * mit Minuten ab Montag 0:00 (Berliner Zeit, 0–10080). Wer sie schreibt (eine
 * geplante Aufgabe oder die App des Gastgebers), steht in README.md. Für den
 * Server sind es Haken wie alle anderen: Eingeladene sehen sie, weil sie die
 * Haken des Gastgebers sehen; mit Terminen haben sie nichts zu tun und tauchen
 * deshalb nirgends als Eintrag auf (gemeinsam.js lässt sie dort weg). Gezeigt
 * werden sie an den Karten (zeitZeile) und in den Ansichten Woche und Tag
 * (ansicht-kalender.js).
 *
 * Ist eine Woche da, gilt jeder Tag darin ohne Block als frei. Für Wochen ohne
 * Zeiten weiß die App nichts und sagt nichts.
 *
 * Umgekehrt sieht der Gastgeber, wann die Zeit haben, die ihm ihren Google
 * Kalender teilen (kalender-teilen.js): dieselben Blöcke, nur an der Person
 * statt als Haken. An den Karten steht dann, wer Zeit hat (zeitZeile), unter
 * „Wir“ die nächsten Tage je Person (ansicht-teilen.js).
 */
import { esc } from './text.js';
import {
  zeitenMarken, kalenderLeute, rolle, gastgeberName,
} from './gemeinsam.js';
import { plusTage, montag, beginn, endeMinuten, zeitAm } from './zeit.js';

export const PRAEFIX = 'z:';
const TAG = 24 * 60;
const WOCHE = 7 * TAG;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Überlappende oder aneinanderstoßende Blöcke zu einem. */
function verschmelzen(liste) {
  const r = [];
  for (const [a, b] of [...liste].sort((x, y) => x[0] - y[0])) {
    const letzter = r[r.length - 1];
    if (letzter && a <= letzter[1]) letzter[1] = Math.max(letzter[1], b);
    else r.push([a, b]);
  }
  return r;
}

/** Aus [[Montag, Blöcke], …] die Blöcke je Tag: { tage: Map Tag → [[von, bis] Minuten des Tages], wochen: Set der Montage } */
function jeTag(liste) {
  const tage = new Map();
  const wochen = new Set();
  for (const [mo, bloecke] of liste) {
    if (!ISO.test(mo) || montag(mo) !== mo) continue;
    wochen.add(mo);
    for (const block of Array.isArray(bloecke) ? bloecke : []) {
      if (!Array.isArray(block)) continue;
      const [a, b] = block.map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b > WOCHE || a >= b) continue;
      for (let t = Math.floor(a / TAG); t < 7 && t * TAG < b; t++) {
        const datum = plusTage(mo, t);
        if (!tage.has(datum)) tage.set(datum, []);
        tage.get(datum).push([Math.max(a, t * TAG) - t * TAG, Math.min(b, (t + 1) * TAG) - t * TAG]);
      }
    }
  }
  for (const [k, bloecke] of tage) tage.set(k, verschmelzen(bloecke));
  return { tage, wochen };
}

let zwischen = { ref: null, wert: null };

/** Die Zeiten des Gastgebers: { tage, wochen (jeTag), stand } */
export function belegung() {
  const marken = zeitenMarken();
  if (zwischen.ref === marken.quelle && zwischen.wert) return zwischen.wert;
  const daten = marken.liste.map((m) => [m.eintrag.slice(PRAEFIX.length), m.daten && typeof m.daten === 'object' ? m.daten : {}]);
  const stand = daten.map(([, d]) => (typeof d.stand === 'string' ? d.stand : '')).sort().pop() || '';
  zwischen = { ref: marken.quelle, wert: { ...jeTag(daten.map(([mo, d]) => [mo, d.z])), stand } };
  return zwischen.wert;
}

let zwischenLeute = { ref: null, wert: [] };

/**
 * Beim Gastgeber: wer seinen Kalender teilt – [{ id, name, nr, stand, getrennt,
 * tage, wochen }]. Ohne brauchbare Zeiten (noch keine, getrennt, zu alt) sind
 * tage und wochen leer: Dann weiß die App nichts.
 */
export function leuteBelegung() {
  const { quelle, liste } = kalenderLeute();
  if (zwischenLeute.ref !== quelle || !quelle) {
    zwischenLeute = { ref: quelle, wert: liste.map(({ z, ...p }) => ({ ...p, ...jeTag(Object.entries(z || {})) })) };
  }
  return zwischenLeute.wert;
}

/** Weiß die App für diesen Tag Bescheid? */
export const bekannt = (datum, b = belegung()) => b.wochen.has(montag(datum));

/** Belegte Blöcke eines Tages (Minuten des Tages). */
export const belegtAm = (datum, b = belegung()) => b.tage.get(datum) || [];

/**
 * Passt ein Termin in den Kalender – den des Gastgebers oder mit `wer` den
 * von jemandem aus leuteBelegung()? null, wenn man es nicht
 * weiß (keine Zeiten für die Woche, kein Tag, keine Uhrzeit, ganztägig);
 * sonst { frei, block } mit dem ersten belegten Block, der stört.
 */
export function passt(e, wer = belegung()) {
  if (!e || !e.datum || e.ganztags || !bekannt(e.datum, wer)) return null;
  const b = beginn(zeitAm(e, e.datum));
  if (b === null) return null;
  const i = endeMinuten(e, e.datum);
  const bis = i !== null && i > b ? i : b + 120;
  const stoert = (liste, versatz) => liste.find(([x, y]) => x + versatz < bis && y + versatz > b);
  const heute = stoert(belegtAm(e.datum, wer), 0);
  const morgen = bis > TAG && bekannt(plusTage(e.datum, 1), wer) ? stoert(belegtAm(plusTage(e.datum, 1), wer), TAG) : null;
  const block = heute || morgen;
  return { frei: !block, block: block || null };
}

/** „Kim“, „Kim und Jo“, „Kim, Jo und 3 andere“ */
function namen(leute) {
  const n = leute.map((p) => p.name);
  const vorn = n.length > 3 ? [...n.slice(0, 2), `${n.length - 2} andere`] : n;
  return vorn.length > 1 ? `${vorn.slice(0, -1).join(', ')} und ${vorn[vorn.length - 1]}` : vorn[0];
}

/** Beim Gastgeber: wer von denen, die ihren Kalender teilen, zu diesem Termin Zeit hat. */
function leuteZeile(e) {
  const wer = leuteBelegung().map((p) => ({ p, passt: passt(e, p) })).filter((x) => x.passt);
  const frei = wer.filter((x) => x.passt.frei).map((x) => x.p);
  const verplant = wer.filter((x) => !x.passt.frei).map((x) => x.p);
  return `${frei.length ? `<div class="zeit-hinweis frei">✓ ${esc(namen(frei))} ${frei.length > 1 ? 'haben' : 'hat'} da Zeit</div>` : ''}${
    verplant.length ? `<div class="zeit-hinweis belegt">${esc(namen(verplant))} ${verplant.length > 1 ? 'sind' : 'ist'} da schon verplant</div>` : ''}`;
}

/** Die Zeile an einer Karte: bei Eingeladenen frei/verplant, beim Gastgeber, wenn es sich beißt – und wer von den anderen Zeit hat. */
export function zeitZeile(e) {
  const r = rolle();
  if (!r) return '';
  const p = passt(e);
  if (r === 'gastgeber') {
    return `${p && !p.frei ? '<div class="zeit-hinweis belegt">Bei dir steht da schon was im Kalender</div>' : ''}${leuteZeile(e)}`;
  }
  if (!p) return '';
  const n = esc(gastgeberName() || 'Der Gastgeber');
  return p.frei
    ? `<div class="zeit-hinweis frei">✓ ${n} hat da Zeit</div>`
    : `<div class="zeit-hinweis belegt">${n} ist da schon verplant</div>`;
}

/** Welche Wochen gibt es? Für die Pfeile. */
export function zeitenWochen() {
  return [...belegung().wochen].sort();
}
