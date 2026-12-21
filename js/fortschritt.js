// Lernfortschritt: Sterne pro Rede, Serien, Aktionen, Lernzeit pro Tag.

import { lade, speichere } from './store.js';
import { szenen, kayproReden } from './data.js';

const KEY = 'fortschritt';
const STANDARD = { szenen: {}, reden: {}, aktionen: {}, lernzeit: {} };

export function fortschritt() {
  return lade(KEY, STANDARD);
}

export function markiereKennengelernt(szId) {
  const f = fortschritt();
  const ids = szId === 'alle' ? szenen().map((s) => s.id) : [szId];
  for (const id of ids) f.szenen[id] = { ...(f.szenen[id] || {}), kennengelernt: Date.now() };
  speichere(KEY, f);
}

export function rede(id) {
  return fortschritt().reden[id] || null;
}

/**
 * Einen Versuch speichern.
 * sterne = Sterne dieses Versuchs (0–3). „Sitzt“ heißt ≥ 2 Sterne.
 * serie zählt, wie oft die Rede hintereinander gesessen hat (für den Lückentext).
 */
export function speichereVersuch(id, { sterne, quote = null, tipps = 0, manuell = false, modus = '' }) {
  const f = fortschritt();
  const alt = f.reden[id] || { versuche: 0, serie: 0, best: 0, verlauf: [] };
  const sitzt = sterne >= 2;
  const neu = {
    ...alt,
    sterne,
    best: Math.max(alt.best || 0, sterne),
    versuche: (alt.versuche || 0) + 1,
    serie: sitzt ? (alt.serie || 0) + 1 : 0,
    serieVorher: alt.serie || 0,
    zuletzt: Date.now(),
    verlauf: [...(alt.verlauf || []), { t: Date.now(), s: sterne, q: quote == null ? null : Math.round(quote * 100), tipps, manuell, modus }].slice(-12),
  };
  f.reden[id] = neu;
  speichere(KEY, f);
  return neu;
}

/** Ein Versuch, der durch „Das war richtig!“ korrigiert wird, ersetzt den letzten. */
export function korrigiereLetzten(id, sterne) {
  const f = fortschritt();
  const r = f.reden[id];
  if (!r) return null;
  const letzter = r.verlauf?.[r.verlauf.length - 1];
  if (letzter) { letzter.s = sterne; letzter.manuell = true; }
  r.sterne = sterne;
  r.best = Math.max(r.best || 0, sterne);
  r.serie = sterne >= 2 ? (r.serieVorher || 0) + 1 : 0;
  speichere(KEY, f);
  return r;
}

// ---------- Lückentext-Stufe ----------

/** Aktuelle Lückentext-Stufe einer Rede (0 = 25 % versteckt … 4 = ganz ohne Text). */
export function lueckeStufe(id) {
  return fortschritt().reden[id]?.lueckeStufe ?? 0;
}

export function setzeLueckeStufe(id, stufe) {
  const f = fortschritt();
  f.reden[id] = { ...(f.reden[id] || {}), lueckeStufe: stufe, lueckeTreffer: 0 };
  speichere(KEY, f);
}

/**
 * Ergebnis im Lückentext verbuchen: Sitzt die Rede zweimal auf einer Stufe,
 * geht es eine Stufe höher. Gibt { stufe, aufgestiegen } zurück.
 */
export function lueckeErgebnis(id, sitzt, maxStufe = 4) {
  const f = fortschritt();
  const r = f.reden[id] || {};
  let stufe = r.lueckeStufe ?? 0;
  let treffer = sitzt ? (r.lueckeTreffer || 0) + 1 : 0;
  let aufgestiegen = false;
  if (treffer >= 2 && stufe < maxStufe) { stufe++; treffer = 0; aufgestiegen = true; }
  f.reden[id] = { ...r, lueckeStufe: stufe, lueckeTreffer: treffer };
  speichere(KEY, f);
  return { stufe, treffer, aufgestiegen };
}

export function speichereAktion(id, gewusst) {
  const f = fortschritt();
  const alt = f.aktionen[id] || { versuche: 0, serie: 0 };
  f.aktionen[id] = { versuche: alt.versuche + 1, serie: gewusst ? alt.serie + 1 : 0, gewusst, zuletzt: Date.now() };
  speichere(KEY, f);
}

export function aktion(id) {
  return fortschritt().aktionen[id] || null;
}

/** Wackelt die Rede/Aktion noch? (noch nie geübt oder zuletzt < 2 Sterne) */
export function wackelt(e) {
  if (e.typ === 'regie') {
    const a = aktion(e.id);
    return !a || !a.gewusst;
  }
  const r = rede(e.id);
  return !r || (r.sterne ?? 0) < 2;
}

// ---------- Wiederholungslogik ----------
// Wackelnde und neue Reden sind immer dran. Sitzt eine Rede, kommt sie erst nach
// einer Pause wieder – je öfter sie hintereinander saß, desto länger (1, 2, 4, 7, 14 Tage).
const PAUSE_TAGE = [0, 1, 2, 4, 7, 14];
const TAG = 24 * 60 * 60 * 1000;

export function faellig(e, jetzt = Date.now()) {
  if (e.typ === 'regie') {
    const a = aktion(e.id);
    if (!a || !a.gewusst) return true;
    return jetzt - (a.zuletzt || 0) >= PAUSE_TAGE[Math.min(a.serie || 0, PAUSE_TAGE.length - 1)] * TAG;
  }
  const r = rede(e.id);
  if (!r || !r.versuche || (r.sterne ?? 0) < 2) return true;
  return jetzt - (r.zuletzt || 0) >= PAUSE_TAGE[Math.min(r.serie || 0, PAUSE_TAGE.length - 1)] * TAG;
}

function stand(reden) {
  const f = fortschritt();
  const sicher = reden.filter((r) => (f.reden[r.id]?.sterne || 0) >= 2).length;
  const sterne = reden.reduce((s, r) => s + (f.reden[r.id]?.sterne || 0), 0);
  return {
    reden: reden.length,
    sicher,
    sterne,
    maxSterne: reden.length * 3,
    prozent: reden.length ? Math.round((sicher / reden.length) * 100) : 0,
  };
}

/** { kennengelernt, prozent, reden, sicher, sterne, maxSterne } */
export function szeneStand(szId) {
  const f = fortschritt();
  return { ...stand(kayproReden(szId)), kennengelernt: !!f.szenen[szId]?.kennengelernt };
}

export function gesamtStand() {
  return stand(kayproReden('alle'));
}

// ---------- Lernzeit ----------

const heute = () => new Date().toLocaleDateString('sv'); // JJJJ-MM-TT

/**
 * Zählt die Lernzeit, solange die Seite sichtbar ist. Gibt eine Stopp-Funktion zurück.
 * Gespeichert wird in Sekunden pro Tag.
 */
export function starteLernuhr() {
  const TAKT = 15;
  const t = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const f = fortschritt();
    const tag = heute();
    f.lernzeit[tag] = (f.lernzeit[tag] || 0) + TAKT;
    speichere(KEY, f);
  }, TAKT * 1000);
  return () => clearInterval(t);
}
