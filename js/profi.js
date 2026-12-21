// Profi-Stimmen: vorab mit Azure erzeugte MP3s in audio/profi/ (siehe tools/azure_stimmen.py).
// Die Dateinamen enthalten einen Hash – ändert sich ein Text, ändert sich der Name.
// Darum kann der Offline-Speicher sie dauerhaft behalten.

import { spieleUrl, spieleBlob } from './aufnahmen.js';
import { adresse, liesJson, ladeAudio, verschluesselt } from './schloss.js';

export const AUDIO_CACHE = 'buehne-frei-audio';
const ORDNER = 'audio/profi/';
const INDEX = `${ORDNER}index.json`;
let index = null;
const beobachter = new Set();

/** Beim Start: Verzeichnis laden (fehlt es, gibt es einfach keine Profi-Stimmen). */
export async function ladeProfi() {
  try {
    const res = await fetch(adresse(INDEX), { cache: 'no-cache' });
    if (!res.ok) { index = null; return null; }
    const d = await liesJson(res, INDEX);
    index = d && d.reden && typeof d.reden === 'object' ? d : null;
  } catch {
    // offline: vielleicht hat der Service Worker eine Kopie
    try {
      const treffer = await caches.match(adresse(INDEX), { ignoreSearch: true });
      index = treffer ? await liesJson(treffer, INDEX) : null;
    } catch { index = null; }
  }
  return index;
}

export const profiVerfuegbar = () => !!index && Object.keys(index.reden).length > 0;
export const hatProfi = (id) => !!index?.reden?.[id];
export const profiAnzahl = () => (index ? Object.keys(index.reden).length : 0);
export const profiRollen = () => new Set(index ? Object.values(index.reden).map((r) => r.rolle) : []);
export const profiStand = () => index?.erstellt || null;
const urlFuer = (id) => ORDNER + index.reden[id].datei;

/** Profi-Aufnahme einer Rede abspielen. true = wurde gespielt. */
export async function spieleProfi(id, opt = {}) {
  if (!hatProfi(id) || opt.signal?.aborted) return false;
  const o = { ...opt, effekt: opt.effekt ?? index.reden[id].effekt };
  if (!verschluesselt) return spieleUrl(urlFuer(id), o);
  try {
    const blob = await ladeAudio(urlFuer(id), index.reden[id].datei);
    return opt.signal?.aborted ? true : spieleBlob(blob, o);
  } catch { return false; }
}

export function beiProfiAenderung(f) {
  beobachter.add(f);
  return () => beobachter.delete(f);
}

// ---------- Offline-Speicher ----------

let laeuft = null;

/** Wie viele Dateien liegen schon im Offline-Speicher? */
export async function offlineStand() {
  if (!profiVerfuegbar() || !('caches' in window)) return { da: 0, gesamt: profiAnzahl() };
  const cache = await caches.open(AUDIO_CACHE);
  const keys = new Set((await cache.keys()).map((r) => new URL(r.url).pathname.split('/').pop()));
  const dateien = Object.values(index.reden).map((r) => r.datei);
  return { da: dateien.filter((d) => keys.has(d)).length, gesamt: dateien.length };
}

/**
 * Alle Profi-Dateien in den Offline-Speicher laden (läuft nur einmal gleichzeitig).
 * Räumt veraltete Dateien auf. onFortschritt(da, gesamt).
 */
export function ladeOffline(onFortschritt) {
  if (laeuft) { if (onFortschritt) laeuft.hoerer.add(onFortschritt); return laeuft.promise; }
  const hoerer = new Set(onFortschritt ? [onFortschritt] : []);
  const melde = (da, gesamt) => { hoerer.forEach((f) => f(da, gesamt)); beobachter.forEach((f) => f()); };
  const promise = (async () => {
    if (!profiVerfuegbar() || !('caches' in window)) return { da: 0, gesamt: 0 };
    const cache = await caches.open(AUDIO_CACHE);
    const dateien = Object.values(index.reden).map((r) => r.datei);
    const soll = new Set(dateien);
    const vorhanden = new Set();
    for (const req of await cache.keys()) {
      const name = new URL(req.url).pathname.split('/').pop();
      if (soll.has(name)) vorhanden.add(name);
      else await cache.delete(req);
    }
    let da = vorhanden.size;
    melde(da, dateien.length);
    const fehlend = dateien.filter((d) => !vorhanden.has(d));
    // 4 gleichzeitig – schnell, aber ohne den kleinen Python-Server zu überfahren
    let i = 0;
    let fehler = 0;
    const arbeiter = async () => {
      while (i < fehlend.length) {
        const d = fehlend[i++];
        try {
          const res = await fetch(ORDNER + d);
          if (!res.ok) throw new Error(res.status);
          await cache.put(ORDNER + d, res);
          da++;
        } catch { fehler++; }
        melde(da, dateien.length);
      }
    };
    await Promise.all([arbeiter(), arbeiter(), arbeiter(), arbeiter()]);
    try {
      const res = await fetch(adresse(INDEX), { cache: 'no-cache' });
      if (res.ok) await cache.put(adresse(INDEX), res);
    } catch { /* offline */ }
    return { da, gesamt: dateien.length, fehler };
  })().finally(() => { laeuft = null; });
  laeuft = { promise, hoerer };
  return promise;
}
