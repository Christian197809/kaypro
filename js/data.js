// Drehbuch laden und abfragen (data/stueck.json wird nie verändert).

import { adresse, liesJson } from './schloss.js';

let S = null;

export async function ladeStueck() {
  const res = await fetch(adresse('data/stueck.json'), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`data/stueck.json nicht gefunden (${res.status})`);
  S = await liesJson(res, 'data/stueck.json');
  return S;
}

export const stueck = () => S;
export const hauptrolle = () => S?.hauptrolle || 'Kaypro';
export const szenen = () => S.szenen;
export const szene = (id) => S.szenen.find((s) => s.id === id);

export const istText = (e) => e.typ === 'text';
export const istKaypro = (e) => e.typ === 'text' && e.rolle === hauptrolle();

/** Alle Rollen außer Kaypro (aus der Rollenliste plus alles, was im Text vorkommt). */
export function fremdeRollen() {
  const liste = [...(S.rollen || [])];
  for (const s of S.szenen) {
    for (const e of s.eintraege) {
      if (e.typ === 'text' && !liste.includes(e.rolle)) liste.push(e.rolle);
    }
  }
  return liste.filter((r) => r !== hauptrolle());
}

/**
 * Einträge zum Abspielen. Bei „alle“ wird vor jede Szene ein Titel-Eintrag gesetzt.
 * Jeder Eintrag bekommt `szene` (ID) dazu.
 */
export function eintraegeFuer(id) {
  if (id === 'alle') {
    return S.szenen.flatMap((s) => [
      { typ: 'szenenstart', id: `${s.id}-start`, titel: s.titel, szene: s.id },
      ...s.eintraege.map((e) => ({ ...e, szene: s.id })),
    ]);
  }
  const s = szene(id);
  if (!s) return [];
  return s.eintraege.map((e) => ({ ...e, szene: s.id }));
}

export function titelFuer(id) {
  return id === 'alle' ? 'Ganzes Stück' : szene(id)?.titel || id;
}

/** Alle Reden einer Rolle (mit Szenen-ID), in Stück-Reihenfolge. */
export function redenVon(rolle) {
  return S.szenen.flatMap((s) => s.eintraege.filter((e) => e.typ === 'text' && e.rolle === rolle).map((e) => ({ ...e, szene: s.id })));
}

export function kayproReden(id) {
  return eintraegeFuer(id).filter(istKaypro);
}

/**
 * Stichwort für den Eintrag an Position i: die letzte gesprochene Rede davor.
 * Bei `fortsetzung` ist das automatisch Kaypros eigene vorige Rede.
 */
export function stichwort(eintraege, i) {
  for (let j = i - 1; j >= 0; j--) {
    const e = eintraege[j];
    if (e.typ === 'text') return e;
    if (e.typ === 'szenenstart') break;
  }
  return null;
}

/** Aussprache-Ersetzungen für die Sprachausgabe (gilt für Rollennamen und Text). */
export function fuerSprache(text) {
  let t = String(text ?? '');
  const ersetzungen = S?.hinweise?.aussprache || {};
  for (const [von, nach] of Object.entries(ersetzungen)) t = t.split(von).join(nach);
  return t;
}

// Eigennamen und Kunstwörter, bei denen die Erkennung besonders tolerant sein soll.
// (Wörter mit Bindestrich oder Silben-Pünktchen erkennt die Auswertung zusätzlich von selbst.)
// Die Liste steht im Drehbuch unter hinweise.kunstwoerter.
const KEINE_NAMEN = new Set(['Herr', 'Frau', 'von', 'Oma', 'Chef', 'Stimme', 'Tablet', '&']);

export function eigennamen() {
  const namen = new Set(S.hinweise?.kunstwoerter || []);
  for (const r of S.rollen || []) {
    for (const teil of r.split(/[\s&]+/)) if (teil && !KEINE_NAMEN.has(teil) && /^\p{Lu}/u.test(teil)) namen.add(teil);
  }
  for (const v of Object.values(S.hinweise?.aussprache || {})) namen.add(v);
  return [...namen];
}

/** Ein echter, gut hörbarer Satz der Rolle für „Probe hören“. */
export function beispielSatz(rolle) {
  const reden = [];
  for (const s of S.szenen) for (const e of s.eintraege) if (e.typ === 'text' && e.rolle === rolle) reden.push(e.text);
  if (!reden.length) return `Hallo, ich bin ${rolle}.`;
  const passend = reden.find((t) => t.length >= 40 && t.length <= 160);
  return passend || reden[0];
}
