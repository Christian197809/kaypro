// Lückentext: Kaypros Reden werden in Stufen ausgeblendet.
// Reines JavaScript ohne DOM (testbar). Die Lücken sind pro Rede fest (gleicher Zufall
// bei jedem Start) und wachsen mit: was bei 25 % fehlt, fehlt auch bei 50 %.

export const STUFEN = [
  { name: '25 % versteckt', anteil: 0.25 },
  { name: '50 % versteckt', anteil: 0.5 },
  { name: '75 % versteckt', anteil: 0.75 },
  { name: 'Nur Anfangsbuchstaben', art: 'anfang' },
  { name: 'Ganz ohne Text', art: 'nichts' },
];
export const MAX_STUFE = STUFEN.length - 1;

/** Wort in Satzzeichen davor, Kern und Satzzeichen danach zerlegen. */
export function zerlegeWoerter(text) {
  return String(text).split(/\s+/).filter(Boolean).map((w) => {
    const m = w.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
    return { vor: m[1], kern: m[2], nach: m[3] };
  });
}

function hash(s) {
  let h = 2166136261;
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 2 ** 32;
}

/** Reihenfolge, in der die Wörter versteckt werden (lange Wörter zuerst). */
export function versteckReihenfolge(id, woerter) {
  return woerter
    .map((w, i) => ({ i, ok: /[\p{L}\p{N}]/u.test(w.kern), p: hash(`${id}:${i}`) + (w.kern.length <= 3 ? 1 : 0) }))
    .filter((x) => x.ok)
    .sort((a, b) => a.p - b.p)
    .map((x) => x.i);
}

/**
 * Anzeige-Modell für eine Rede.
 * art je Wort: 'sichtbar' | 'luecke' (ganz weg) | 'anfang' (nur 1. Buchstabe) | 'tipp' (per Tipp aufgedeckt)
 * aufgedeckt = so viele versteckte Wörter (in Lesereihenfolge) per Tipp zeigen.
 */
export function lueckenModell(id, text, stufe, aufgedeckt = 0) {
  const woerter = zerlegeWoerter(text);
  const reihenfolge = versteckReihenfolge(id, woerter);
  const s = STUFEN[Math.max(0, Math.min(MAX_STUFE, stufe))];
  const anzahl = s.anteil != null ? Math.max(1, Math.ceil(reihenfolge.length * s.anteil)) : reihenfolge.length;
  const versteckt = new Set(reihenfolge.slice(0, anzahl));
  let tippRest = aufgedeckt;
  return woerter.map((w, i) => {
    if (!versteckt.has(i)) return { ...w, art: 'sichtbar' };
    if (tippRest > 0) { tippRest--; return { ...w, art: 'tipp' }; }
    return { ...w, art: s.art === 'anfang' ? 'anfang' : 'luecke' };
  });
}

/** Wie viele Wörter sind (noch) versteckt? */
export const anzahlVersteckt = (modell) => modell.filter((w) => w.art === 'luecke' || w.art === 'anfang').length;
