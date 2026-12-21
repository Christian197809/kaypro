// Aufnahmen: MediaRecorder → IndexedDB. Zwei Arten:
//   'familie' – ein Elternteil spricht die Rede einer fremden Rolle (ersetzt die Computerstimme)
//   'kind'    – Kaypro nimmt seine eigenen Reden auf („Ich höre mich“)

import { einstellungen } from './store.js';

const DB_NAME = 'buehnefrei';
const STORE = 'aufnahmen';
let dbPromise = null;
const vorhanden = new Set(); // Schlüssel aller Aufnahmen (für schnelle, synchrone Abfragen)

function db() {
  dbPromise ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbPromise;
}

const anfrage = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function speicher(modus) {
  return (await db()).transaction(STORE, modus).objectStore(STORE);
}

export const schluessel = (typ, id) => `${typ}:${id}`;

/** Beim Start einmal aufrufen: merkt sich, welche Aufnahmen es gibt. */
export async function initAufnahmen() {
  try {
    const keys = await anfrage((await speicher('readonly')).getAllKeys());
    vorhanden.clear();
    keys.forEach((k) => vorhanden.add(k));
  } catch (e) {
    console.warn('Aufnahmen nicht verfügbar', e);
  }
}

export const hatAufnahme = (typ, id) => vorhanden.has(schluessel(typ, id));
export const anzahlAufnahmen = (typ, ids) => ids.filter((id) => hatAufnahme(typ, id)).length;
export const gesamtAnzahl = (typ) => [...vorhanden].filter((k) => k.startsWith(`${typ}:`)).length;

export async function speichereAufnahme(typ, id, blob, extra = {}) {
  const key = schluessel(typ, id);
  await anfrage((await speicher('readwrite')).put({ key, typ, id, blob, mime: blob.type, erstellt: Date.now(), ...extra }));
  vorhanden.add(key);
}

export async function ladeAufnahme(typ, id) {
  if (!hatAufnahme(typ, id)) return null;
  return anfrage((await speicher('readonly')).get(schluessel(typ, id)));
}

export async function loescheAufnahme(typ, id) {
  await anfrage((await speicher('readwrite')).delete(schluessel(typ, id)));
  vorhanden.delete(schluessel(typ, id));
}

export async function alleAufnahmen(typ = null) {
  const alle = await anfrage((await speicher('readonly')).getAll());
  return typ ? alle.filter((a) => a.typ === typ) : alle;
}

export async function loescheAlleAufnahmen(typ = null) {
  for (const a of await alleAufnahmen(typ)) await loescheAufnahme(a.typ, a.id);
}

// ---------- Aufnehmen ----------

export const aufnahmeMoeglich = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

function mimeTyp() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (window.MediaRecorder?.isTypeSupported?.(t)) return t;
  }
  return '';
}

/** Mikrofon-Vorgaben; nimmt das in der Einrichtung gewählte Mikrofon, falls es noch da ist. */
export function mikroVorgaben() {
  const id = einstellungen().mikroId;
  return { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { ideal: id } } : {}) };
}

/**
 * Aufnahme starten. Gibt { stop(): Promise<{blob, dauer}>, abbrechen() } zurück.
 * Hört nach maxMs von selbst auf.
 */
export async function starteAufnahme({ maxMs = 90000 } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: mikroVorgaben(),
  });
  const mime = mimeTyp();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const teile = [];
  const beginn = Date.now();
  rec.ondataavailable = (e) => { if (e.data.size) teile.push(e.data); };
  const fertig = new Promise((res) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      res(new Blob(teile, { type: rec.mimeType || mime || 'audio/webm' }));
    };
  });
  rec.start(250);
  const timer = setTimeout(() => stop(), maxMs);
  function stop() {
    clearTimeout(timer);
    if (rec.state !== 'inactive') rec.stop();
    return fertig.then((blob) => ({ blob, dauer: Date.now() - beginn }));
  }
  return {
    stop,
    abbrechen() { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); },
    beginn,
  };
}

// ---------- Abspielen ----------

let aktuell = null;

let ctx = null;
function audioCtx() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/**
 * Klang-Effekte für Profi-Stimmen (laufen live beim Abspielen):
 *  'roboter' – Ringmodulation (Stimme × Sinus) plus etwas Original: metallisch, aber verständlich
 *  'oma'     – leichtes Stimmzittern (Vibrato + Tremolo), etwas dumpfer: klingt älter
 * Gibt eine Aufräum-Funktion zurück.
 */
function effektKette(a, art, volume) {
  const c = audioCtx();
  const src = c.createMediaElementSource(a);
  const ausgang = c.createGain();
  ausgang.gain.value = volume;
  const oszis = [];
  const lfo = (freq, ziel, tiefe) => {
    const o = c.createOscillator();
    o.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = tiefe;
    o.connect(g).connect(ziel);
    o.start();
    oszis.push(o);
  };

  if (art === 'oma') {
    const verz = c.createDelay(0.05);
    verz.delayTime.value = 0.008;
    lfo(5.2, verz.delayTime, 0.0011);         // Tonhöhe zittert leicht
    const trem = c.createGain();
    trem.gain.value = 0.9;
    lfo(5.2, trem.gain, 0.1);                  // Lautstärke schwankt mit
    const dumpf = c.createBiquadFilter();
    dumpf.type = 'highshelf';
    dumpf.frequency.value = 3500;
    dumpf.gain.value = -5;
    src.connect(verz).connect(trem).connect(dumpf).connect(ausgang);
  } else {
    const ring = c.createGain();
    ring.gain.value = 0;
    lfo(55, ring.gain, 1);
    const trocken = c.createGain();
    trocken.gain.value = 0.45;
    const band = c.createBiquadFilter();
    band.type = 'peaking';
    band.frequency.value = 1800;
    band.gain.value = 6;
    src.connect(ring).connect(band);
    src.connect(trocken).connect(band);
    band.connect(ausgang);
  }
  ausgang.connect(c.destination);
  return () => { try { oszis.forEach((o) => o.stop()); src.disconnect(); ausgang.disconnect(); } catch { /* schon weg */ } };
}

/**
 * Audio-URL abspielen; Promise endet am Ende oder bei signal.abort. Gibt true zurück,
 * wenn es geklappt hat (false bei Ladefehler – dann kann der Aufrufer ausweichen).
 * Lautstärke und Tempo aus der Einrichtung gelten zusätzlich.
 */
export function spieleUrl(url, { signal, volume = 1, effekt = null, aufraeumen = null } = {}) {
  return new Promise((res) => {
    if (signal?.aborted) { aufraeumen?.(); return res(true); }
    stoppeWiedergabe();
    const e = einstellungen();
    const a = new Audio(url);
    const lautstaerke = Math.max(0, Math.min(1, volume * (e.lautstaerke ?? 1)));
    a.playbackRate = e.tempo ?? 1;
    let trenne = null;
    const mitEffekt = effekt === 'oma' || (effekt === 'roboter' && e.roboterEffekt !== false);
    if (mitEffekt && (window.AudioContext || window.webkitAudioContext)) {
      try { trenne = effektKette(a, effekt, lautstaerke); } catch { trenne = null; }
    }
    if (!trenne) a.volume = lautstaerke;
    aktuell = a;
    let erledigt = false;
    let gespielt = false;
    const ende = (ok = true) => {
      if (erledigt) return;
      erledigt = true;
      trenne?.();
      aufraeumen?.();
      if (aktuell === a) aktuell = null;
      signal?.removeEventListener('abort', abbruch);
      res(ok);
    };
    const abbruch = () => { a.pause(); ende(); };
    a._ende = ende;
    a.onplaying = () => { gespielt = true; };
    a.onended = () => ende(true);
    a.onerror = () => ende(gespielt);
    signal?.addEventListener('abort', abbruch, { once: true });
    a.play().catch(() => ende(false));
  });
}

/** Blob abspielen; Promise endet am Ende der Aufnahme oder bei signal.abort. */
export function spieleBlob(blob, opt = {}) {
  const url = URL.createObjectURL(blob);
  return spieleUrl(url, { ...opt, aufraeumen: () => URL.revokeObjectURL(url) });
}

export function stoppeWiedergabe() {
  if (aktuell) { aktuell.pause(); aktuell._ende?.(); }
}

/** Aufnahme abspielen, falls vorhanden. Gibt true zurück, wenn etwas gespielt wurde. */
export async function spieleAufnahme(typ, id, opt = {}) {
  const a = await ladeAufnahme(typ, id);
  if (!a?.blob || opt.signal?.aborted) return false;
  await spieleBlob(a.blob, opt);
  return true;
}

// ---------- Export / Import ----------

function blobZuBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ZuBlob(b64, mime) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'audio/webm' });
}

export async function exportiereAufnahmen(typ = null) {
  const liste = await alleAufnahmen(typ);
  return {
    app: 'buehne-frei-kaypro',
    typ: 'aufnahmen',
    version: 1,
    erstellt: new Date().toISOString(),
    aufnahmen: await Promise.all(liste.map(async (a) => ({
      typ: a.typ, id: a.id, rolle: a.rolle || null, mime: a.mime, erstellt: a.erstellt, daten: await blobZuBase64(a.blob),
    }))),
  };
}

/** Gibt die Anzahl importierter Aufnahmen zurück. Vorhandene mit gleicher Rede werden ersetzt. */
export async function importiereAufnahmen(daten) {
  if (!daten || daten.app !== 'buehne-frei-kaypro' || daten.typ !== 'aufnahmen' || !Array.isArray(daten.aufnahmen)) {
    throw new Error('Das ist keine Aufnahmen-Datei von „Bühne frei“.');
  }
  let n = 0;
  for (const a of daten.aufnahmen) {
    if (!a.typ || !a.id || !a.daten) continue;
    await speichereAufnahme(a.typ, a.id, base64ZuBlob(a.daten, a.mime), { rolle: a.rolle, erstellt: a.erstellt });
    n++;
  }
  return n;
}
