// Kinderfreundliche Auswertung der Spracherkennung.
// Reines JavaScript ohne DOM – läuft im Browser und in Node (für die Tests).
//
// Ablauf:  Text → Wörter → normalisierte Tokens (klein, ohne Satzzeichen,
//          Umlaute vereinheitlicht, Zahlen als Zahlwörter, Silbentrennung zusammengezogen)
//          → Abgleich Soll/Ist per Alignment (wie LCS, aber mit Levenshtein-Toleranz pro Wort
//          und dem Zusammenziehen von zwei Wörtern: „Wurst Semmerl“ = „Wurstsemmerl“).

// ---------- Zahlen → Zahlwörter ----------

const EINER = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf',
  'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const ZEHNER = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

function unter100(n) {
  if (n < 20) return EINER[n];
  const e = n % 10;
  return (e ? (e === 1 ? 'ein' : EINER[e]) + 'und' : '') + ZEHNER[Math.floor(n / 10)];
}

function unter1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return (h ? (h === 1 ? '' : EINER[h]) + 'hundert' : '') + (r ? unter100(r) : '');
}

/** 140 → „hundertvierzig“, 404 → „vierhundertvier“, 2090 → „zweitausendneunzig“ */
export function zahlwort(n) {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n === 0) return 'null';
  if (n >= 1e6) return String(n);
  const t = Math.floor(n / 1000);
  const r = n % 1000;
  return (t ? (t === 1 ? '' : unter1000(t)) + 'tausend' : '') + (r ? unter1000(r) : '');
}

/** 20. → „zwanzigste“, 3. → „dritte“ */
export function ordinalwort(n) {
  const sonder = { 1: 'erste', 3: 'dritte', 7: 'siebte', 8: 'achte' };
  if (sonder[n]) return sonder[n];
  return n < 20 ? zahlwort(n) + 'te' : zahlwort(n) + 'ste';
}

/** „73,4“ → „dreiundsiebzig komma vier“, „0,0“ → „null komma null“ */
function zahlText(s) {
  const [ganz, dez] = s.split(',');
  let w = zahlwort(parseInt(ganz, 10));
  if (dez != null) w += ' komma ' + [...dez].map((d) => EINER[+d]).join(' ');
  return w;
}

// ---------- Normalisieren ----------

const UMLAUTE = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const FUELLWOERTER = new Set(['aeh', 'aehm', 'oeh', 'oehm', 'hm', 'hmm', 'ehm', 'em', 'mh', 'mhm']);

/** Roboter-Geräusche („Brzz“, „Kzzzt“, „wöeu“): versteht keine Spracherkennung, zählen darum nie mit. */
const istGeraeusch = (n) => /^[^aeiou]*z{2,}[^aeiou]*$/.test(n) || n === 'woeeu';

/**
 * Ein Wort (wie es im Text steht) → Liste normalisierter Tokens.
 * „73,4“ → [dreiundsiebzig, komma, vier];  „Rhyth-mus...“ → [rhythmus];  „20%“ → [zwanzig, prozent]
 */
export function normalisiereWort(wort, hatNachfolger = true) {
  let t = String(wort).toLowerCase();
  t = t.replace(/km\/h/g, ' kilometer pro stunde ')
    .replace(/%/g, ' prozent ')
    .replace(/&/g, ' und ')
    .replace(/°/g, ' grad ')
    .replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2')     // 1.000 → 1000
    .replace(/(\d)\.(\d{1,2})(?!\d)/g, '$1,$2'); // 73.4 → 73,4 (falls die Erkennung Punkt schreibt)

  const ord = t.match(/^(\d+)\.$/);
  if (ord && hatNachfolger) t = ordinalwort(parseInt(ord[1], 10));
  else t = t.replace(/\d+(?:,\d+)?/g, (m) => ` ${zahlText(m)} `);

  t = t
    .replace(/(\p{L})-(?=\p{L})/gu, '$1')              // Rhyth-mus → Rhythmus, Morgen-Menü → Morgenmenü
    .replace(/(\p{L})(?:\.{2,}|…)(?=\p{L})/gu, '$1')  // wun...der...schön → wunderschön
    .replace(/[äöüß]/g, (c) => UMLAUTE[c])
    .normalize('NFD').replace(/\p{M}/gu, '')            // é → e
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return t ? t.split(' ') : [];
}

/** Lautnahe Form für den Vergleich: Kinder und Erkennung verwechseln ei/ai/ey, ph/f, ck/k usw. */
export function lautform(n) {
  return n
    .replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck/g, 'k').replace(/dt/g, 't').replace(/tz/g, 'z')
    .replace(/(ai|ay|ei|ey)/g, 'ai').replace(/ie/g, 'i').replace(/y/g, 'i')
    .replace(/v/g, 'f').replace(/c/g, 'k')
    .replace(/h(?=[^aeiou]|$)/g, '')
    .replace(/(.)\1+/g, '$1');
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let vorher = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const jetzt = [i];
    for (let j = 1; j <= b.length; j++) {
      jetzt[j] = Math.min(vorher[j] + 1, jetzt[j - 1] + 1, vorher[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    vorher = jetzt;
  }
  return vorher[b.length];
}

export function aehnlichkeit(a, b) {
  if (a === b) return 1;
  const max = Math.max(a.length, b.length);
  return max ? 1 - levenshtein(a, b) / max : 1;
}

/** Eigennamen/Kunstwörter → Set normalisierter Tokens. */
export function eigennamenSet(liste = []) {
  const s = new Set();
  for (const name of liste) for (const t of normalisiereWort(name)) if (t.length >= 3) s.add(t);
  return s;
}

/**
 * Text → { woerter: [{ orig, tokens: [Index…] }], tokens: [{ n, lf, tolerant, wort }] }
 * Optionen: aussprache (Ersetzungen, z. B. Z.E.N.T.R.A.L.E. → Zentrale), eigennamen (Set)
 */
export function tokenisiere(text, { aussprache = {}, eigennamen = null } = {}) {
  const roh = String(text ?? '').split(/\s+/).filter(Boolean);
  const woerter = [];
  const tokens = [];
  roh.forEach((orig, wi) => {
    let w = orig;
    for (const [von, nach] of Object.entries(aussprache)) w = w.split(von).join(nach);
    // Kunstwörter erkennt man an Bindestrichen oder Silben-Pünktchen mitten im Wort
    const kunst = /\p{L}-\p{L}/u.test(w) || /\p{L}(?:\.{2,}|…)\p{L}/u.test(w);
    const eintrag = { orig, tokens: [] };
    for (const n of normalisiereWort(w, wi < roh.length - 1)) {
      if (istGeraeusch(n)) continue;
      const name = eigennamen && (eigennamen.has(n) || [...eigennamen].some((e) => e.length >= 5 && n.startsWith(e)));
      tokens.push({ n, lf: lautform(n), tolerant: !!(kunst || name), wort: wi });
      eintrag.tokens.push(tokens.length - 1);
    }
    woerter.push(eintrag);
  });
  return { woerter, tokens };
}

/** Ab welcher Ähnlichkeit ein Wort als richtig zählt. */
function schwelleFuer(tok) {
  if (tok.tolerant) return 0.55;
  if (tok.lf.length <= 2) return 1;
  return 0.74;
}

// ---------- Abgleich ----------

const FEHLT = 1, ZUVIEL = 2, PASST = 3, PASST_2IST = 4, PASST_2SOLL = 5;

/**
 * Soll-Text mit erkanntem Text vergleichen.
 * Ergebnis: { quote (0–1), richtig, gesamt, zuviel, segmente: [{ text, art: ok|fehlt|zuviel|neutral }] }
 */
export function vergleiche(soll, ist, opt = {}) {
  const S = tokenisiere(soll, opt);
  const I = tokenisiere(ist, { aussprache: opt.aussprache });
  const r = S.tokens;
  const h = I.tokens.filter((t) => !FUELLWOERTER.has(t.n));
  const n = r.length;
  const m = h.length;

  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const wahl = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));

  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n && j === m) continue;
      let b = -Infinity;
      let w = 0;
      const nimm = (v, art) => { if (v > b) { b = v; w = art; } };
      if (i < n) nimm(best[i + 1][j], FEHLT);
      if (j < m) nimm(best[i][j + 1] - 0.001, ZUVIEL);
      if (i < n && j < m) {
        const s = aehnlichkeit(r[i].lf, h[j].lf);
        if (s >= schwelleFuer(r[i])) nimm(best[i + 1][j + 1] + 1 + s * 0.01, PASST);
      }
      // Zusammenziehen zweier Wörter verlangt mehr Ähnlichkeit, sonst schluckt
      // ein langes Wort ein kurzes Nachbarwort („verweigert“ ≠ „verweigert ich“).
      if (i < n && j + 1 < m) {
        const s = aehnlichkeit(r[i].lf, h[j].lf + h[j + 1].lf);
        if (s >= (r[i].tolerant ? 0.65 : 0.86)) nimm(best[i + 1][j + 2] + 1 + s * 0.01 - 0.002, PASST_2IST);
      }
      if (i + 1 < n && j < m) {
        const s = aehnlichkeit(r[i].lf + r[i + 1].lf, h[j].lf);
        const tol = r[i].tolerant || r[i + 1].tolerant ? 0.65 : 0.86;
        if (s >= tol) nimm(best[i + 2][j + 1] + 2 + s * 0.01 - 0.002, PASST_2SOLL);
      }
      best[i][j] = b;
      wahl[i][j] = w;
    }
  }

  // Rückverfolgung
  const status = new Array(n).fill('fehlt');
  const extras = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    const w = wahl[i][j];
    if (w === FEHLT) i++;
    else if (w === ZUVIEL) { extras.push({ vor: i, tok: h[j] }); j++; }
    else if (w === PASST) { status[i] = 'ok'; i++; j++; }
    else if (w === PASST_2IST) { status[i] = 'ok'; i++; j += 2; }
    else if (w === PASST_2SOLL) { status[i] = status[i + 1] = 'ok'; i += 2; j++; }
    else break;
  }

  const richtig = status.filter((s) => s === 'ok').length;
  const quote = n ? Math.min(1, richtig / (n + 0.15 * extras.length)) : 1;

  // Anzeige: Wörter des Original-Textes, dazwischen die überzähligen erkannten Wörter
  const segmente = [];
  const gezeigt = new Set();
  const extrasVor = (von, bis) => {
    for (const x of extras) {
      if (x.vor >= von && x.vor <= bis && !gezeigt.has(x.tok.wort)) {
        gezeigt.add(x.tok.wort);
        segmente.push({ text: I.woerter[x.tok.wort].orig, art: 'zuviel' });
      }
    }
  };
  for (const wort of S.woerter) {
    if (!wort.tokens.length) { segmente.push({ text: wort.orig, art: 'neutral' }); continue; }
    const a = wort.tokens[0];
    const z = wort.tokens[wort.tokens.length - 1];
    extrasVor(a, z);
    const ok = wort.tokens.filter((t) => status[t] === 'ok').length;
    segmente.push({ text: wort.orig, art: ok * 2 >= wort.tokens.length ? 'ok' : 'fehlt' });
  }
  extrasVor(n, n);

  return { quote, richtig, gesamt: n, zuviel: extras.length, segmente };
}

/**
 * Sterne (0–3) aus Übereinstimmung und benutzten Tipps.
 * ≥ 95 % → 3, ≥ Schwelle → 2, ≥ 50 % → 1. Jeder Tipp kostet einen Stern, der ganze Satz als Tipp: höchstens 1.
 */
export function sterneFuer(quote, tipps = 0, schwelleProzent = 80) {
  let s = quote >= 0.95 ? 3 : quote >= schwelleProzent / 100 ? 2 : quote >= 0.5 ? 1 : 0;
  if (tipps >= 3) s = Math.min(s, 1);
  else s = Math.max(s > 0 ? 1 : 0, s - tipps);
  return s;
}
