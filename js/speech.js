// Sprachausgabe (speechSynthesis) mit den Eigenheiten von Chrome/Android abgefangen.

import { einstellungen } from './store.js';

const TTS = 'speechSynthesis' in window ? window.speechSynthesis : null;
let stimmen = [];
const beobachter = new Set();

export const ttsVerfuegbar = () => !!TTS;

/**
 * Stimmen laden. getVoices() ist auf Android/Chrome anfangs oft leer und
 * füllt sich später (voiceschanged) – darum warten wir bis zu 3 Sekunden.
 */
export function ladeStimmen() {
  return new Promise((resolve) => {
    if (!TTS) return resolve([]);
    let fertig = false;
    const uebernehmen = () => {
      const neu = TTS.getVoices();
      const geaendert = neu.length !== stimmen.length;
      stimmen = neu;
      if (geaendert) beobachter.forEach((f) => f(stimmen));
      if (!fertig && stimmen.length) { fertig = true; resolve(stimmen); }
    };
    TTS.addEventListener?.('voiceschanged', uebernehmen);
    if ('onvoiceschanged' in TTS && !TTS.addEventListener) TTS.onvoiceschanged = uebernehmen;
    uebernehmen();
    setTimeout(() => { if (!fertig) { fertig = true; resolve(stimmen); } }, 3000);
  });
}

/** Rückruf bei geänderter Stimmenliste; gibt eine Abmelde-Funktion zurück. */
export function beiStimmenAenderung(f) {
  beobachter.add(f);
  return () => beobachter.delete(f);
}

const sprachcode = (v) => (v.lang || '').replace('_', '-').toLowerCase();
export const alleStimmen = () => stimmen;
export const deutscheStimmen = () => stimmen.filter((v) => /^de(-|$)/.test(sprachcode(v)));

export function findeStimme(uri, name) {
  if (uri) {
    const v = stimmen.find((s) => s.voiceURI === uri);
    if (v) return v;
  }
  if (name) {
    const v = stimmen.find((s) => s.name === name);
    if (v) return v;
  }
  return null;
}

/** Beste deutsche Standardstimme (bevorzugt die eingestellte Sprache, z. B. de-AT). */
export function standardStimme(sprache = 'de-DE') {
  const de = deutscheStimmen();
  const genau = de.filter((v) => sprachcode(v) === sprache.toLowerCase());
  return genau.find((v) => v.default) || genau[0] || de.find((v) => sprachcode(v) === 'de-de') || de[0] || null;
}

/**
 * Text in Sätze teilen. Chrome bricht lange Utterances ab (Desktop nach ~15 s,
 * Android teils früher) – einzelne Sätze sind sicher.
 * Getrennt wird nach . ! ? … wenn danach ein Großbuchstabe, eine Ziffer oder ein
 * Anführungszeichen kommt („Aber... es ist“ bleibt zusammen).
 */
export function teileInSaetze(text, max = 180) {
  const roh = String(text).replace(/\s+/g, ' ').trim();
  if (!roh) return [];
  const saetze = roh.split(/(?<=[.!?…])\s+(?=[A-ZÄÖÜ0-9„"»(])/);
  const teile = [];
  for (const s of saetze) {
    if (s.length <= max) { teile.push(s); continue; }
    // sehr lange Sätze an Kommas/Doppelpunkten weiter teilen
    let akt = '';
    for (const stueck of s.split(/(?<=[,;:–—])\s+/)) {
      if (akt && (akt + ' ' + stueck).length > max) { teile.push(akt); akt = stueck; }
      else akt = akt ? akt + ' ' + stueck : stueck;
    }
    if (akt) teile.push(akt);
  }
  // Winzige Bruchstücke („Ja.“) an den Nachbarn hängen
  const ergebnis = [];
  for (const t of teile) {
    const letzter = ergebnis[ergebnis.length - 1];
    if (letzter && (t.length < 12 || letzter.length < 12) && (letzter + ' ' + t).length <= max) {
      ergebnis[ergebnis.length - 1] = letzter + ' ' + t;
    } else ergebnis.push(t);
  }
  return ergebnis;
}

// Chrome verliert Utterances, die vom Garbage Collector abgeräumt werden,
// samt ihrem onend – darum Referenzen festhalten.
const lebend = new Set();

function sprichTeil(text, o) {
  return new Promise((res) => {
    const u = new SpeechSynthesisUtterance(text);
    if (o.stimme) { u.voice = o.stimme; u.lang = o.stimme.lang; } else u.lang = o.lang || 'de-DE';
    u.pitch = o.pitch ?? 1;
    u.rate = o.rate ?? 1;
    u.volume = o.volume ?? 1;
    lebend.add(u);
    let erledigt = false;
    // Notbremse, falls onend nie kommt (passiert auf manchen Android-Geräten)
    const notfall = setTimeout(() => fertig(), (text.length * 95) / (u.rate || 1) + 4000);
    function fertig() {
      if (erledigt) return;
      erledigt = true;
      clearTimeout(notfall);
      lebend.delete(u);
      res();
    }
    u.onend = fertig;
    u.onerror = fertig;
    TTS.resume(); // Chrome hängt manchmal im Pause-Zustand
    TTS.speak(u);
  });
}

/**
 * Text vorlesen. Gibt ein Promise zurück, das nach dem letzten Satz erfüllt wird
 * (oder sofort bei signal.abort – dann wird die Ausgabe gestoppt).
 */
export async function sprich(text, { stimme = null, pitch = 1, rate = 1, volume = 1, lang = 'de-DE', signal } = {}) {
  if (!TTS || signal?.aborted) return;
  const teile = teileInSaetze(text);
  if (!teile.length) return;
  const e = einstellungen();
  volume = Math.max(0, Math.min(1, volume * (e.lautstaerke ?? 1)));
  rate = Math.max(0.1, Math.min(10, rate * (e.tempo ?? 1)));
  const abbruch = () => TTS.cancel();
  signal?.addEventListener('abort', abbruch, { once: true });
  try {
    if (TTS.speaking || TTS.pending) {
      TTS.cancel();
      await new Promise((r) => setTimeout(r, 60)); // Chrome braucht kurz nach cancel()
    }
    for (const t of teile) {
      if (signal?.aborted) return;
      await sprichTeil(t, { stimme, pitch, rate, volume, lang });
    }
  } finally {
    signal?.removeEventListener('abort', abbruch);
  }
}

export function stopSprache() {
  TTS?.cancel();
}
