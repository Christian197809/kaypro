// Familien-Passwort für die veröffentlichte Fassung.
// tools/veroeffentlichen.py verschlüsselt Drehbuch und Stimmen und trägt <meta name="schloss"> in
// index.html ein. Fehlt das Meta-Tag (am eigenen Rechner), wird alles ganz normal unverschlüsselt geladen.
//
// Format einer .enc-Datei: IV (16) | AES-256-CBC | HMAC-SHA256 (32) über „Name \0 IV Geheimtext“.
// Vor data/stueck.json.enc steht zusätzlich das Salz (16 Bytes). So gehören Salz und Drehbuch immer
// zusammen, auch wenn der Browser nach einem Passwortwechsel noch eine alte Seite im Speicher hat.
// Schlüssel: PBKDF2-SHA256 → 64 Bytes (32 AES + 32 HMAC). Gespeichert wird nur der nicht
// auslesbare Schlüssel in IndexedDB, nie das Passwort.

import { h } from './ui.js';

const meta = document.querySelector('meta[name="schloss"]')?.content || '';
const runden = Number(meta);
export const verschluesselt = !!meta;

let schluessel = null;
const DREHBUCH = 'data/stueck.json';
const SALZ_LAENGE = 16;
const alsHex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

// ---------- Schlüssel merken ----------

function db(modus, fn) {
  return new Promise((res, rej) => {
    const auf = indexedDB.open('buehne-frei-schloss', 1);
    auf.onupgradeneeded = () => auf.result.createObjectStore('schluessel');
    auf.onerror = () => rej(auf.error);
    auf.onsuccess = () => {
      const tx = auf.result.transaction('schluessel', modus);
      const anfrage = fn(tx.objectStore('schluessel'));
      tx.oncomplete = () => { auf.result.close(); res(anfrage.result); };
      tx.onerror = () => { auf.result.close(); rej(tx.error); };
    };
  });
}

async function leiteAb(passwort, salz) {
  const roh = new TextEncoder().encode(passwort.trim().normalize('NFC'));
  const basis = await crypto.subtle.importKey('raw', roh, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: runden }, basis, 512);
  return {
    aes: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-CBC', false, ['decrypt']),
    mac: await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']),
  };
}

// ---------- Entschlüsseln ----------

/** Wirft FalscherSchluessel, wenn Passwort oder Datei nicht passen. */
export class FalscherSchluessel extends Error {}

async function entschluessle(puffer, name, k = schluessel) {
  const b = new Uint8Array(puffer);
  const inhalt = b.subarray(0, b.length - 32);
  const kopf = new TextEncoder().encode(`${name}\0`);
  const signiert = new Uint8Array(kopf.length + inhalt.length);
  signiert.set(kopf);
  signiert.set(inhalt, kopf.length);
  if (!k || b.length < 64 || !(await crypto.subtle.verify('HMAC', k.mac, b.subarray(b.length - 32), signiert))) {
    throw new FalscherSchluessel('Passwort passt nicht');
  }
  return crypto.subtle.decrypt({ name: 'AES-CBC', iv: inhalt.subarray(0, 16) }, k.aes, inhalt.subarray(16));
}

/** Adresse, unter der eine Datei wirklich liegt. */
export const adresse = (pfad) => (verschluesselt ? `${pfad}.enc` : pfad);

/** JSON aus einer Antwort lesen, bei Bedarf entschlüsselt. */
export async function liesJson(antwort, pfad) {
  if (!verschluesselt) return antwort.json();
  let puffer = await antwort.arrayBuffer();
  if (pfad === DREHBUCH) puffer = puffer.slice(SALZ_LAENGE);
  return JSON.parse(new TextDecoder().decode(await entschluessle(puffer, pfad)));
}

/** Aktuelles Drehbuch samt Salz holen (immer beim Server nachfragen, offline aus dem Speicher). */
async function holeDrehbuch() {
  const antwort = await fetch(adresse(DREHBUCH), { cache: 'no-cache' });
  if (!antwort.ok) throw new Error('offline');
  const puffer = await antwort.arrayBuffer();
  return { salz: new Uint8Array(puffer.slice(0, SALZ_LAENGE)), inhalt: puffer.slice(SALZ_LAENGE) };
}

/** Verschlüsselte MP3 laden → Blob. */
export async function ladeAudio(url, name) {
  const antwort = await fetch(url);
  if (!antwort.ok) throw new Error(`Audio fehlt (${antwort.status})`);
  return new Blob([await entschluessle(await antwort.arrayBuffer(), name)], { type: 'audio/mpeg' });
}

// ---------- Abfrage ----------

/** Beim Start: gemerkten Schlüssel nehmen oder nach dem Passwort fragen. Erst danach geht es weiter. */
export async function oeffneSchloss(main) {
  if (!verschluesselt) return;
  try {
    const d = await holeDrehbuch();
    const k = await db('readonly', (s) => s.get(alsHex(d.salz)));
    if (k) {
      await entschluessle(d.inhalt, DREHBUCH, k);
      schluessel = k;
      return;
    }
  } catch { schluessel = null; }

  await new Promise((fertig) => {
    const eingabe = h('input', { type: 'password', class: 'sperre-eingabe schloss-eingabe', 'aria-label': 'Familien-Passwort',
      autocomplete: 'current-password', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
    const zeigen = h('input', { type: 'checkbox', onchange: () => { eingabe.type = zeigen.checked ? 'text' : 'password'; } });
    const meldung = h('p', { class: 'klein-info', role: 'alert' });
    const knopf = h('button', { class: 'btn gold gross breit', type: 'submit' }, 'Vorhang auf!');
    const karte = h('form', { class: 'bereich sperre' },
      h('div', { class: 'gross-icon' }, '🔒'),
      h('h1', null, 'Bühne frei, Kaypro!'),
      h('p', null, 'Bitte das Familien-Passwort eingeben. Dieses Gerät merkt es sich.'),
      eingabe,
      h('label', { class: 'checkzeile' }, zeigen, 'Passwort anzeigen'),
      meldung,
      knopf);
    karte.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!eingabe.value.trim() || knopf.disabled) return;
      knopf.disabled = true;
      meldung.textContent = 'Moment …';
      try {
        const d = await holeDrehbuch();
        const k = await leiteAb(eingabe.value, d.salz);
        await entschluessle(d.inhalt, DREHBUCH, k);
        schluessel = k;
        try { await db('readwrite', (s) => { s.clear(); return s.put(k, alsHex(d.salz)); }); } catch (e) { console.warn('Schlüssel nicht gemerkt', e); }
        fertig();
      } catch (e) {
        meldung.textContent = e instanceof FalscherSchluessel
          ? '🤔 Das Passwort stimmt nicht. Probier es nochmal!'
          : '📡 Das Drehbuch lässt sich nicht laden. Bitte Internet prüfen.';
        knopf.disabled = false;
        eingabe.select();
      }
    });
    main.replaceChildren(karte);
    eingabe.focus();
  });
}
