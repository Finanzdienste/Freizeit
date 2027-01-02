/*
 * „Was immer geht“ – ganz unten im Programm, nach Tag, Woche oder Monat:
 * alles ohne festen Termin, zum Stöbern, Bock-Haken, Einplanen und Abhaken.
 * (Bis v18 war das der eigene Reiter „Ideen“.)
 *
 * „Gemacht“ hakt eine Idee mit einem Tipp ab. Abgehaktes steht in seiner
 * Kategorie hinten, mit dem Filter „Nur Neues“ gar nicht; aufgeklappt fragt es
 * „Wie war's?“.
 *
 * Oben die eigene Filterleiste (Wirkung, wo, Rahmen, nur Neues, Saison – im
 * Blatt, wie im Programm) und „+ Eigene Idee“. Dann, was gerade zählt: Eingeplantes (mit
 * „Wie war's?“, sobald der Tag vorbei ist), Ideen mit Bock („Wollen wir
 * mal“) und „Tut dir gut“ – was du nach dem Machen am besten bewertet hast
 * und wobei die Zeit verflog. Darunter der Katalog nach Kategorien,
 * eingeklappt, bis man filtert oder eine aufmacht.
 *
 * Eine Idee kann mehrmals auf der Seite stehen (etwa unter „Wollen wir mal“
 * und in ihrer Kategorie). Deshalb trägt jeder Knopf seinen Bereich mit, und
 * die Formulare (Einplanen, Wie war's?) gehen nur an der Stelle auf, an der
 * man getippt hat. Gelesen werden ihre Felder erst beim Speichern, relativ
 * zum Knopf – so muss zwischendurch nichts neu gezeichnet werden.
 */
import { esc, anzahl, DRAUSSEN } from './text.js';
import { plusTage, wochentag, schonVorbei } from './zeit.js';
import {
  KATEGORIEN, WIRKUNG, WO, DAUER, BEWERTUNG, passtIdee, ideenFilterAn, inSaison, saisonText,
  geplante, eigeneIdeen, ideenMitBock, bilanz, tutGut, vorZeit,
} from './ideen.js';
import {
  karte, merkeEintrag, bockKnopf, werZeile, wannKurz, kopfzeile, istAuf,
} from './karte.js';
import {
  bildchen, ortsfoto, motivHtml, motivZu,
} from './bilder.js';
import { meinBock, aktuell, istAbgehakt } from './speicher.js';
import { treffer, rolle, gastgeberName } from './gemeinsam.js';
import { bezugVon, entfernung, entfernungText } from './standort.js';
import { filterLeiste, chipsIdeen } from './ansicht-filter.js';
import { whatsappLink } from './teilen.js';

const MIT_TEXT = { allein: 'allein', 'zu zweit': 'zu zweit', gruppe: 'in der Gruppe' };
const mitText = (mit) => (mit.length === 3 ? 'allein oder gemeinsam' : mit.map((m) => MIT_TEXT[m]).join(' oder '));

/** Anker einer Idee in ihrer Kategorie – für den Sprung aus der Karte oder aus „Wir“. */
export const ideeAnker = (schluessel) => `idee-${schluessel.replace(/[^a-z0-9-]/gi, '-')}`;

/** Vorschlag fürs Einplanen: der nächste Samstag oder Sonntag ab `ab` – gibt es bis `bis` keinen, `ab` selbst. */
function vorschlagTag(ab, bis = '') {
  let d = ab;
  while (!/^(Samstag|Sonntag)$/.test(wochentag(d))) d = plusTage(d, 1);
  return bis && d > bis ? ab : d;
}

/**
 * Wer eingeladen ist, sagt beim Einplanen und bei eigenen Ideen gleich dazu,
 * ob mit dem Gastgeber oder ohne ihn – wie mit den zwei Bock-Knöpfen.
 */
function mitWemWahl(name, klasse) {
  if (rolle() !== 'mitglied') return '';
  const g = esc(gastgeberName() || 'Gastgeber');
  return `<fieldset class="checks mitwem-wahl"><legend>Mit wem?</legend>
    <label class="check"><input type="radio" name="${esc(name)}" class="${klasse}" value="gastgeber" checked> Mit ${g}</label>
    <label class="check"><input type="radio" name="${esc(name)}" class="${klasse}" value="andere"> Allein/mit anderen</label>
  </fieldset>`;
}

/** Was nach dem Einplanen wer sieht – je nach Rolle im Plan. */
function wohinPlan() {
  const r = rolle();
  if (r === 'gastgeber') return 'Steht dann im Programm – deine Leute sehen es und können Bock dazu sagen.';
  if (r === 'mitglied') return `Steht dann in deinem Programm. ${esc(gastgeberName() || 'Der Gastgeber')} sieht es – mit dir oder als Info, je nachdem, was du wählst.`;
  return 'Steht dann im Programm – an dem Tag, in der Woche und im Monat.';
}

/** Ab wann und bis wann sich etwas einplanen lässt: Ideen ab heute, Laufendes nur, solange es läuft. */
export const planSpanne = (x, heute) => ({
  ab: x.von && x.von > heute ? x.von : heute,
  bis: x.bis || plusTage(heute, 400),
});

/**
 * Das Formular „Einplanen“ – für eine Idee oder etwas, das über Wochen läuft
 * (dann geht der Tag nur von–bis). Vorgeschlagen wird `tag` – der Tag, den man
 * gerade ansieht –, sonst das nächste Wochenende.
 */
export function planenForm(x, bereich, heute, { tag = '', fehler = '' } = {}) {
  const { ab, bis } = planSpanne(x, heute);
  const vorschlag = tag && tag >= ab && tag <= bis ? tag : vorschlagTag(ab, bis);
  const orte = Array.isArray(x.orte) ? x.orte : [];
  return `<div class="formular" data-form="planen">
    <div class="zeile-felder">
      <label class="feld-label">Tag<input type="date" class="eingabe plan-datum" value="${vorschlag}" min="${ab}" max="${bis}"></label>
      <label class="feld-label">Uhrzeit (optional)<input type="time" class="eingabe plan-zeit"></label>
    </div>
    ${orte.length > 1 ? `<label class="feld-label">Wo<select class="plan-ort"><option value="">noch offen</option>${orte.map((o, i) => `<option value="${i}">${esc(o.name)}${o.teil ? ` (${esc(o.teil)})` : ''}</option>`).join('')}</select></label>` : ''}
    ${mitWemWahl(`plan-mitwem-${bereich}-${x.schluessel}`, 'plan-mitwem')}
    ${fehler ? `<div class="fehlerbox" role="alert">${esc(fehler)}</div>` : ''}
    <p class="fein">${wohinPlan()}</p>
    <div class="aktionen">
      <button type="button" class="knopf haupt" data-aktion="plan-speichern" data-idee="${esc(x.schluessel)}" data-bereich="${bereich}">Einplanen</button>
      <button type="button" class="knopf" data-aktion="planen" data-idee="${esc(x.schluessel)}" data-bereich="${bereich}">Abbrechen</button>
    </div>
  </div>`;
}

/** „Wie war's?“ – Gesichter als Radioknöpfe, ein Haken für Flow, der Tag. */
function bewertenForm(ideeSchluessel, heute, plan = '') {
  return `<div class="formular bewerten" data-form="bewerten">
    <div class="frage">Wie war's?</div>
    <div class="gesichter" role="radiogroup" aria-label="Wie war's?">
      ${[1, 2, 3].map((w) => `<label class="gesicht"><input type="radio" name="bewertung-${esc(plan || ideeSchluessel)}" value="${w}"><span>${BEWERTUNG[w][0]}<small>${BEWERTUNG[w][1]}</small></span></label>`).join('')}
    </div>
    <label class="check"><input type="checkbox" class="gemacht-flow"> ⚡ Zeit verflogen – war voll drin</label>
    ${plan ? '' : `<label class="feld-label">Wann<input type="date" class="eingabe gemacht-datum" value="${heute}" max="${heute}"></label>`}
    <div class="aktionen">
      <button type="button" class="knopf haupt" data-aktion="gemacht-speichern" data-idee="${esc(ideeSchluessel)}"${plan ? ` data-plan="${esc(plan)}"` : ''}>Speichern</button>
      <button type="button" class="knopf" data-aktion="gemacht-abbrechen">Abbrechen</button>
    </div>
    <p class="fein">Bleibt nur auf diesem Gerät – daraus wird „Tut dir gut“.</p>
  </div>`;
}

const marke = (t, art) => `<span class="marke ${art}">${esc(t)}</span>`;

/** Der Kreis am Knopf „Gemacht“: leer, abgehakt gefüllt – gleich breit, damit beim Abhaken nichts springt. */
const HAKEN = '<svg class="haken" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="m7.9 12.4 2.8 2.8 5.4-5.7"/></svg>';
/** „Gemacht“ – hier und auf der Karte (ansicht-natur.js); getippt wird in app.js, abhaken. */
export const gemachtKnopf = (schluessel, bereich) => `<button type="button" class="knopf gemacht" data-aktion="abhaken" data-idee="${esc(schluessel)}" data-bereich="${bereich}" aria-pressed="${istAbgehakt(schluessel)}">${HAKEN}<span>Gemacht</span></button>`;

/** Eine Idee als Karte. `bereich` sagt, in welchem Abschnitt sie steht; ctx.tag ist der Vorschlag fürs Einplanen. */
export function ideeKarte(x, ctx, bereich) {
  merkeEintrag(x);
  const { heute, ui, bil } = ctx;
  const b = bil.get(x.schluessel);
  const gemacht = istAbgehakt(x.schluessel);
  const wer = werZeile(x);
  const hier = `${bereich}|${x.schluessel}`;
  // Mit Bezugspunkt: wie weit es bis zum nächsten der Orte ist („ab“, wenn es mehrere gibt).
  const von = bezugVon(aktuell());
  const weiten = x.orte.map((o) => entfernung(von, o.geo));
  const bekannt = weiten.filter((k) => k !== null);
  const naechster = bekannt.length ? `${bekannt.length > 1 ? 'ab ' : ''}${entfernungText(Math.min(...bekannt))}` : '';
  const unter = [WO[x.wo], naechster, DAUER[x.dauer], x.mit.length ? mitText(x.mit) : ''].filter(Boolean).join(' · ');
  // Zugeklappt: Wirkung, Preis, eigene Idee, eine Saison, die gerade nicht ist –
  // der Rest nach dem Aufklappen.
  const saison = saisonText(x.saison) ? marke(`Saison ${saisonText(x.saison)}`, 'rand') : '';
  const ausserSaison = saison && !inSaison(x, Number(heute.slice(5, 7)));
  const wichtig = [
    ...x.wirkung.map((w) => marke(WIRKUNG[w], `wirkung ${w}`)),
    x.kostenlos ? marke('kostenlos', 'frei') : '',
    x.preis ? `<span class="preis">${esc(x.preis)}</span>` : '',
    x.eigene ? marke(`Eigene Idee${x.urheber ? ` von ${x.urheber}` : ''}`, 'eigen') : '',
    ausserSaison ? saison : '',
  ].filter(Boolean).join('');
  const mehrMarken = [
    x.draussen ? marke(DRAUSSEN[x.draussen] || x.draussen, 'rand') : '',
    ausserSaison ? '' : saison,
    x.hohwacht ? marke('Hohwacht-Kombi', 'hohwacht') : '',
  ].filter(Boolean).join('');
  const orte = x.orte.length ? `<ul class="orte">${x.orte.map((o, i) => `<li>
      ${o.link ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(o.name)}</a>` : `<span class="ort-name">${esc(o.name)}</span>`}${o.teil ? ` <span class="teil">${esc(o.teil)}</span>` : ''}${weiten[i] !== null ? ` <span class="teil">· ${entfernungText(weiten[i])}</span>` : ''}
      ${o.info ? `<div class="ort-info">${esc(o.info)}</div>` : ''}</li>`).join('')}</ul>` : '';
  const schnitt = b && b.bewertet ? BEWERTUNG[Math.round(b.summe / b.bewertet)][0] : '';
  const verlauf = b ? `<div class="verlauf">${b.n}× gemacht · zuletzt ${esc(vorZeit(b.zuletzt, heute))}${schnitt ? ` · ${schnitt}` : ''}${b.flow ? ` · ⚡ ${b.flow}× Flow` : ''}</div>` : '';
  // Ein offenes Formular klappt die Karte mit auf.
  const auf = istAuf(x.schluessel) || ui.planen === hier || ui.bewerten === hier;
  const foto = ortsfoto(x);
  const klassen = ['karte', 'ohne-zeit', 'idee', auf ? 'auf' : '', wer.treffer ? 'treffer' : '', x.wirkung.includes('flow') ? 'flow' : '', gemacht ? 'abgehakt' : '', foto ? 'mit-foto' : ''].filter(Boolean).join(' ');
  return `<article class="${klassen}"${bereich === 'kat' || bereich === 'eigene' ? ` id="${ideeAnker(x.schluessel)}"` : ''}><div class="inhalt">
    ${bildchen(x)}
    ${kopfzeile(x)}
    ${unter ? `<div class="unter">${esc(unter)}</div>` : ''}
    ${wichtig ? `<div class="marken">${wichtig}</div>` : ''}
    ${verlauf}
    ${wer.html}
    <div class="mehr">
      ${foto}
      ${x.beschreibung ? `<p>${esc(x.beschreibung)}</p>` : ''}
      ${mehrMarken ? `<div class="marken">${mehrMarken}</div>` : ''}
      ${x.ziel ? `<div class="ziel"><b>${x.wirkung.includes('flow') ? '⚡ Flow-Ziel' : 'Ziel'}:</b> ${esc(x.ziel)}</div>` : ''}
      ${x.braucht ? `<div class="braucht"><b>Braucht:</b> ${esc(x.braucht)}</div>` : ''}
      ${orte}
      ${x.zeiten ? `<div class="braucht"><b>Zeiten:</b> ${esc(x.zeiten)}</div>` : ''}
      ${x.anreise ? `<div class="anreise">Anreise: ${esc(x.anreise)}</div>` : ''}
    </div>
    <div class="aktionen">
      ${bockKnopf(x)}
      <button type="button" class="knopf" data-aktion="planen" data-idee="${esc(x.schluessel)}" data-bereich="${bereich}" aria-expanded="${ui.planen === hier}">Einplanen</button>
      ${gemachtKnopf(x.schluessel, bereich)}
      ${gemacht ? `<button type="button" class="knopf mehr" data-aktion="gemacht" data-idee="${esc(x.schluessel)}" data-bereich="${bereich}" aria-expanded="${ui.bewerten === hier}">Wie war's?</button>` : ''}
      <a class="knopf mehr" href="${esc(whatsappLink(x))}" target="_blank" rel="noopener">WhatsApp</a>
      ${x.aufKarte ? `<button type="button" class="textknopf mehr" data-aktion="idee-karte" data-idee="${esc(x.schluessel)}">Auf der Karte</button>` : ''}
      ${x.link ? `<a class="quelle mehr" href="${esc(x.link)}" target="_blank" rel="noopener">Info</a>` : ''}
    </div>
    ${ui.planen === hier ? planenForm(x, bereich, heute, { tag: ctx.tag }) : ''}
    ${ui.bewerten === hier ? bewertenForm(x.schluessel, heute) : ''}
  </div></article>`;
}

/** Ein eingeplanter Tag, der vorbei ist: Wie war's? */
function frageKarte(e, ctx) {
  merkeEintrag(e);
  const hier = `plan|${e.schluessel}`;
  return `<article class="karte frage-karte">
    <div class="zeit">${esc(wannKurz(e))}</div>
    <div class="inhalt">
      <h3>${esc(e.titel)}</h3>
      <div class="aktionen">
        <button type="button" class="knopf haupt" data-aktion="gemacht" data-idee="${esc(e.idee)}" data-plan="${esc(e.schluessel)}" data-bereich="plan" aria-expanded="${ctx.ui.bewerten === hier}">Wie war's?</button>
        <button type="button" class="textknopf" data-aktion="plan-weg" data-plan="${esc(e.schluessel)}">Hat nicht geklappt</button>
      </div>
      ${ctx.ui.bewerten === hier ? bewertenForm(e.idee, ctx.heute, e.schluessel) : ''}
    </div>
  </article>`;
}

function neuForm(st, ui) {
  return `<div class="formular" data-form="idee">
    <label class="feld-label">Was?<input class="eingabe idee-titel" maxlength="80" placeholder="z. B. Kanu fahren auf der Wandse" enterkeyhint="done"></label>
    <label class="feld-label">Notiz (optional)<textarea class="eingabe idee-text" maxlength="300" rows="2"></textarea></label>
    <label class="feld-label">Wo<select class="idee-wo">${Object.entries(WO).map(([k, t]) => `<option value="${k}"${k === 'hamburg' ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <fieldset class="checks"><legend>Was bringt's? (optional)</legend>
      ${Object.entries(WIRKUNG).map(([k, t]) => `<label class="check"><input type="checkbox" class="idee-wirkung" value="${k}"> ${esc(t)}</label>`).join('')}
    </fieldset>
    ${mitWemWahl('idee-mitwem', 'idee-mitwem')}
    ${ui.fehler ? `<div class="fehlerbox" role="alert">${esc(ui.fehler)}</div>` : ''}
    <div class="aktionen">
      <button type="button" class="knopf haupt" data-aktion="idee-speichern">Speichern</button>
      <button type="button" class="knopf" data-aktion="idee-neu">Abbrechen</button>
    </div>
    <p class="fein">${{
    gastgeber: 'Deine Leute im Plan sehen die Idee und können Bock darauf haben.',
    mitglied: `${esc(gastgeberName() || 'Der Gastgeber')} sieht deine Idee.`,
  }[rolle()] || 'Im gemeinsamen Plan sehen auch die anderen deine Ideen.'}</p>
  </div>`;
}

/**
 * Was der Katalog nach den Filtern zeigt: Ideen in Saison (oder alle) und
 * eigene, dazu, wie viele die Saison ausblendet (saisonWeg), wie viele davon
 * man schon gemacht hat und wie viele deshalb fehlen (gemachtWeg).
 *
 * Abgehaktes steht hinten, mit „Nur Neues“ fehlt es. Es zählt der Stand vom
 * letzten Wechsel (ui.vorher, app.js zeichnen): Was man eben abhakt, bleibt an
 * seinem Platz – so springt unter dem Finger nichts weg, und ein Fehltipp ist
 * mit einem zweiten Tipp zurückgenommen.
 */
function katalog(alle, st, heute, ui) {
  const f = st.ideenFilter;
  const vorher = ui.vorher || new Set(Object.keys(st.abgehakt));
  const neu = (x) => !vorher.has(x.schluessel);
  const ordnen = (liste) => [...liste.filter(neu), ...(f.neues ? [] : liste.filter((x) => !neu(x)))];
  const passend = alle.filter((x) => passtIdee(x, f));
  const jetzt = ui.saisonAlle ? passend : passend.filter((x) => inSaison(x, Number(heute.slice(5, 7))));
  const meine = eigeneIdeen(st).filter((x) => passtIdee(x, f));
  const zeigen = ordnen(jetzt);
  const eigene = ordnen(meine);
  return {
    zeigen,
    eigene,
    saisonWeg: passend.length - jetzt.length,
    gemacht: [...jetzt, ...meine].filter((x) => istAbgehakt(x.schluessel)).length,
    gemachtWeg: jetzt.length + meine.length - zeigen.length - eigene.length,
  };
}

/** Wie viele Ideen der Katalog zeigt – für den Knopf unten im Filter-Blatt. */
export function ideenZahl(alle, st, heute, ui) {
  const k = katalog(alle, st, heute, ui);
  return k.zeigen.length + k.eigene.length;
}

/** Eine Meldung mit „Rückgängig“ (wenn es etwas zurückzunehmen gibt) und ✕. */
export const meldungBox = (m) => `<div class="meldung" role="status"><span>${esc(m.text)}</span><span class="meldung-knoepfe">${m.rueckgaengig ? '<button type="button" class="knopf klein" data-aktion="rueckgaengig">Rückgängig</button>' : ''}${m.knopf ? `<button type="button" class="knopf klein" data-aktion="${esc(m.knopf.aktion)}">${esc(m.knopf.text)}</button>` : ''}<button type="button" class="textknopf" data-aktion="meldung-weg" aria-label="Hinweis schließen">✕</button></span></div>`;

/**
 * Der Abschnitt „Was immer geht“.
 * @param {object[]} alle       Ideen aus dem Katalog, Ausflugsziele aus dem Programm und Naturziele (natur.js)
 * @param {boolean} geladen     ob der Katalog geladen werden konnte
 * @param {object} ui           neu, planen, bewerten, offen (Set), saisonAlle, vorher (Set, siehe katalog), meldung, fehler
 * @param {string} tuer         die Tür zur IMDb Top 250 (ansicht-filme.js), steht vor den Kategorien
 */
export function wasImmerGeht(alle, geladen, st, heute, ui, tuer = '') {
  const f = st.ideenFilter;
  const ctx = { heute, ui, bil: bilanz(st.verlauf) };
  const eigene = eigeneIdeen(st);
  const filterAktiv = ideenFilterAn(f);
  const {
    zeigen, eigene: eigeneZeigen, saisonWeg, gemacht, gemachtWeg,
  } = katalog(alle, st, heute, ui);
  const zahl = (n) => `<span class="tt-zahl">${n}</span>`;
  const unter = (id, titel, n, inhalt, notiz = '') => `<section class="immer-teil" id="${id}">
    <h3 class="tagesteil"><span>${titel}</span>${n === '' ? '' : zahl(n)}</h3>
    ${notiz ? `<p class="fein">${notiz}</p>` : ''}
    ${inhalt}
  </section>`;

  // Eine Meldung aus dem Programm (Laufendes eingeplant) steht dort am Tag, nicht hier.
  const meldung = ui.meldung && ui.meldung.ort !== 'programm' ? meldungBox(ui.meldung) : '';
  // Wie viel man schon gemacht hat – und der kurze Weg zu „Nur Neues“ (weg geht es mit dem ✕ am Chip).
  const gemachtText = f.neues
    ? (gemachtWeg ? `${anzahl(gemachtWeg, 'Idee', 'Ideen')} schon gemacht und ausgeblendet` : '')
    : (gemacht ? `${anzahl(gemacht, 'Idee', 'Ideen')} schon gemacht · <button type="button" class="textknopf" data-ifilter="x:neues">Nur Neues zeigen</button>` : '');
  const gemachtZeile = gemachtText ? `<p class="zaehler" id="ideen-gemacht">${gemachtText}</p>` : '';
  const neuKnopf = `<button type="button" class="knopf" data-aktion="idee-neu" aria-expanded="${Boolean(ui.neu)}">+ Eigene Idee</button>`;
  const kopf = `<header class="immer-kopf">
    <h2 class="immer-titel" id="was-immer-geht-titel">Was immer geht<span class="abschnitt-zahl" id="ideen-zahl">${zeigen.length + eigeneZeigen.length}</span></h2>
    <p class="fein">Ohne Termin – stöbern, Bock sagen, einplanen, abhaken.</p>
    ${filterLeiste(chipsIdeen(f, ui.saisonAlle), {
    rechts: neuKnopf, weg: 'ideen-filter-weg', auf: 'ideen-filter-auf', chipAktion: 'ichip-weg',
  })}
    ${saisonWeg ? `<p class="zaehler" id="ideen-zaehler">${anzahl(saisonWeg, 'Idee', 'Ideen')} außerhalb der Saison ausgeblendet</p>` : ''}
    ${gemachtZeile}
    ${ui.neu ? neuForm(st, ui) : ''}
    ${meldung}
    ${geladen ? '' : '<div class="banner">Der Ideen-Katalog ließ sich nicht laden – eigene und eingeplante Ideen stehen trotzdem hier.</div>'}
  </header>`;

  // Eingeplant: was kommt, und was vorbei ist (auch heute schon) und noch auf „Wie war's?“ wartet.
  const plaene = geplante(st);
  const war = (e) => e.datum < heute || schonVorbei(e, e.datum);
  const kommend = plaene.filter((e) => e.datum >= heute && !war(e));
  const offen = plaene.filter((e) => war(e) && e.datum >= plusTage(heute, -14) && meinBock(e.schluessel)
    && !st.verlauf.some((v) => v.plan === e.schluessel));
  const eingeplant = kommend.length || offen.length
    ? unter('abschnitt-geplant', 'Eingeplant', kommend.length + offen.length, `${offen.map((e) => frageKarte(e, ctx)).join('')}
      ${kommend.map((e) => karte(e, { zeitSpalte: true, zeitText: wannKurz(e) })).join('')}`)
    : '';

  // Wollen wir mal: Ideen mit Bock – Treffer zuerst.
  const rang = (x) => (treffer(x.schluessel) ? 0 : (meinBock(x.schluessel) ? 1 : 2));
  const wollen = ideenMitBock(alle, st).sort((a, b) => rang(a) - rang(b) || a.titel.localeCompare(b.titel, 'de'));
  const wollenHtml = wollen.length
    ? unter('abschnitt-wollen', 'Wollen wir mal', wollen.length, wollen.map((x) => ideeKarte(x, ctx, 'wollen')).join(''), st.gemeinsam ? 'Oben, worauf ihr zusammen Bock habt.' : '')
    : '';

  // Tut dir gut: aus „Wie war's?“.
  const nachSchluessel = new Map([...alle, ...eigene].map((x) => [x.schluessel, x]));
  const gut = tutGut(st.verlauf).map((b) => nachSchluessel.get(b.schluessel)).filter(Boolean);
  const flowZahl = st.verlauf.filter((v) => v.flow).length;
  const gutHtml = st.verlauf.length
    ? unter('abschnitt-gut', 'Tut dir gut', '', `<p class="fein bilanz">Bisher ${st.verlauf.length}× festgehalten, wie es war, ${flowZahl}× davon mit Flow.${gut.length ? ' Am besten fandest du:' : ' Sobald du etwas mit 🙂 oder 😄 bewertest, steht es hier.'}</p>
      ${gut.map((x) => ideeKarte(x, ctx, 'gut')).join('')}`)
    : '';

  const eigeneHtml = eigeneZeigen.length
    ? unter('abschnitt-eigene', 'Eigene Ideen', eigeneZeigen.length, eigeneZeigen.map((x) => ideeKarte(x, ctx, 'eigene')).join(''), 'Eine eigene Idee bleibt, solange jemand Bock darauf hat.')
    : '';
  const kategorien = KATEGORIEN.map(([k, titel]) => {
    const liste = zeigen.filter((x) => x.kat === k);
    if (!liste.length) return '';
    const auf = filterAktiv || ui.offen.has(k);
    const vorschau = liste.slice(0, 4).map((x) => x.titel).join(', ') + (liste.length > 4 ? ' …' : '');
    return `<details class="kategorie" data-kat="${k}"${auf ? ' open' : ''}>
      <summary>${motivHtml(motivZu({ kategorie: titel }))}<span class="kat-titel">${esc(titel)}</span><span class="kat-zahl">${liste.length}</span><span class="kat-vorschau">${esc(vorschau)}</span></summary>
      ${liste.map((x) => ideeKarte(x, ctx, 'kat')).join('')}
    </details>`;
  }).join('');
  const oben = eingeplant || wollenHtml || gutHtml || eigeneHtml;

  return `<section class="immer" id="was-immer-geht" aria-labelledby="was-immer-geht-titel">
    ${kopf}
    ${eingeplant}
    ${wollenHtml}
    ${gutHtml}
    ${eigeneHtml}
    <section class="immer-teil" id="abschnitt-katalog">
      ${oben ? `<h3 class="tagesteil"><span>Alle Ideen</span>${zahl(zeigen.length)}</h3>` : ''}
      ${tuer}
      <div class="kategorien">${kategorien || (geladen ? '<div class="leer-klein">Keine Idee passt zu diesen Filtern. <button type="button" class="textknopf" data-aktion="ideen-filter-weg">Alle zeigen</button></div>' : '')}</div>
    </section>
  </section>`;
}
