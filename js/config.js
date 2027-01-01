/*
 * Wo die gemeinsamen Bock-Haken liegen: im Supabase-Projekt der Workout-App.
 *
 * URL und Schlüssel dürfen öffentlich sein. Mit dem SQL aus
 * supabase/gemeinsam.sql kommt man damit an genau neun Funktionen, und jede
 * will den Code eines Raums – an die Tabellen selbst führt kein Weg.
 */
export const SERVER = {
  url: 'https://vjyohppohmvhhxgwouti.supabase.co',
  key: 'sb_publishable_wTUNShIKMFjCOmZzQuuN-A_vFHPkKUI',
};

/*
 * Google Kalender teilen (kalender-teilen.js): die Client-ID aus der Google
 * Cloud – öffentlich, sie steht in jeder Anfrage an Google. Dieselbe
 * steht bei Supabase als GOOGLE_CLIENT_ID für die Edge Function. Das Geheimnis
 * dazu liegt nur bei Supabase (README „Kalender teilen einrichten“). Leer:
 * In der App steht nichts davon.
 */
export const GOOGLE = { kunde: '' };
