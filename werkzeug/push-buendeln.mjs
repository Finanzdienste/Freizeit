/*
 * Eine Edge Function als eine Datei – zum Einspielen bei Supabase, wo man (im
 * Dashboard: Edge Functions → Deploy a new function → Via Editor) nur eine
 * Datei einfügen kann.
 *
 *     node werkzeug/push-buendeln.mjs > /irgendwo/index.ts                     # freizeit-push
 *     node werkzeug/push-buendeln.mjs freizeit-kalender > /irgendwo/index.ts
 *
 * Die Dateien kommen in der Reihenfolge ihrer Abhängigkeiten hintereinander;
 * die import- und export-Zeilen zwischen ihnen fallen weg. Sonst ändert sich
 * nichts – was tests/test-push-senden.mjs und tests/test-kalender-holen.mjs
 * an den Dateien prüfen, gilt auch für das Bündel.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FUNKTIONEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'functions');
const REIHE = {
  'freizeit-push': ['webpush.js', 'nachricht.js', 'highlights.js', 'lauf.js', 'index.ts'],
  'freizeit-kalender': ['../../../js/config.js', '../../../js/zeiten-rechnen.js', 'kalender.js', 'index.ts'],
};
const name = process.argv[2] || 'freizeit-push';
if (!REIHE[name]) {
  console.error(`Unbekannt: ${name}. Es gibt ${Object.keys(REIHE).join(' und ')}.`);
  process.exit(2);
}

const teile = REIHE[name].map((datei) => {
  const quelle = readFileSync(path.join(FUNKTIONEN, name, datei), 'utf8')
    // Importe untereinander: weg – alles steht in derselben Datei.
    .replace(/^import \{[^}]*\} from '\.[./a-z-]*\.js';\n/gm, '')
    // Exporte: die Namen bleiben, nur das Wort fällt.
    .replace(/^export (const|async function|function|class) /gm, '$1 ');
  return `// ---- ${path.basename(datei)} ----\n${quelle.trim()}\n`;
});

process.stdout.write(`/*\n * ${name}, gebündelt aus supabase/functions/${name} (werkzeug/push-buendeln.mjs).\n * Nicht von Hand ändern – die Quelle sind die Dateien im Repository.\n */\n${teile.join('\n')}`);
