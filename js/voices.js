// Stimmen pro Rolle: Zuteilung, Speichern, Export/Import und Vorlesen.

import { fremdeRollen, fuerSprache, stueck } from './data.js';
import { lade, speichere, einstellungen } from './store.js';
import { deutscheStimmen, findeStimme, standardStimme, sprich } from './speech.js';
import { hatAufnahme, spieleAufnahme } from './aufnahmen.js';
import { hatProfi, spieleProfi, profiRollen } from './profi.js';

const KEY = 'stimmen';

// Startwerte pro Rolle: g = gewünschtes Geschlecht der Stimme (m/w), Roboter tief & langsam.
const PROFILE = {
  'Z.E.N.T.R.A.L.E.':   { pitch: 0.6,  rate: 0.8 },
  'Chef-Robo-Cop':      { g: 'm', pitch: 0.5,  rate: 0.8 },
  'Robo-Cop 2':         { g: 'm', pitch: 0.75, rate: 0.85 },
  'Tablet-Stimme':      { g: 'w', pitch: 0.8,  rate: 0.85 },
  'Frau von Reichenau': { g: 'w', pitch: 1.05, rate: 1.05 },
  'Herr von Reichenau': { g: 'm', pitch: 0.85, rate: 1.0 },
  'Aria':               { g: 'w', pitch: 1.5,  rate: 1.05 },
  'Kaspira':            { g: 'w', pitch: 1.35, rate: 1.05 },
  'Maria':              { g: 'w', pitch: 1.7,  rate: 1.0 },
  'Josef':              { g: 'm', pitch: 1.6,  rate: 1.0 },
  'Oma Grete':          { g: 'w', pitch: 0.95, rate: 0.82, wunsch: /grandma|oma/i },
};
const GENERISCH = [
  { pitch: 1.0, rate: 1.0 }, { pitch: 1.3, rate: 1.0 }, { pitch: 0.8, rate: 0.95 }, { pitch: 1.15, rate: 1.1 },
];

// Grobe Erkennung, ob eine Stimme männlich oder weiblich klingt (nur Namens-Heuristik).
const MAENNLICH = ['conrad', 'stefan', 'killian', 'florian', 'jonas', 'kasper', 'ralf', 'bernd', 'christoph',
  'klaus', 'markus', 'yannick', 'viktor', 'hans', 'georg', 'tobias', 'felix', 'male', 'männlich',
  'eddy', 'reed', 'rocko', 'grandpa', 'yannick', 'martin', '-deg-', '-ded-', '-def-'];
const WEIBLICH = ['katja', 'hedda', 'amala', 'louisa', 'seraphina', 'elke', 'gisela', 'ingrid', 'klarissa', 'maja',
  'tanja', 'anna', 'petra', 'helena', 'marlene', 'vicki', 'sabine', 'leni', 'female', 'weiblich',
  'flo ', 'grandma', 'sandy', 'shelley', 'google deutsch', '-dea-', '-deb-', '-nfh-'];

function geschlecht(v) {
  const n = ` ${v.name} ${v.voiceURI} `.toLowerCase().replace(/[()]/g, ' ');
  if (MAENNLICH.some((t) => n.includes(t))) return 'm';
  if (WEIBLICH.some((t) => n.includes(t))) return 'w';
  return '?';
}

/** „Kaspira & Aria“ → „Kaspira“, „Herr & Frau von Reichenau“ → „Herr von Reichenau“. */
export function ersteAusGruppe(rolle) {
  if (!rolle.includes(' & ')) return null;
  const rollen = stueck().rollen || [];
  const [a, b] = rolle.split(' & ');
  if (rollen.includes(a)) return a;
  const rest = b.includes(' ') ? b.slice(b.indexOf(' ')) : '';
  if (rollen.includes(a + rest)) return a + rest;
  return null;
}

export function rollenConfig() {
  return lade(KEY, {});
}

export function setzeRolle(rolle, patch) {
  const cfg = rollenConfig();
  cfg[rolle] = { ...(cfg[rolle] || {}), ...patch };
  speichere(KEY, cfg);
}

/** Wirksame Einstellungen einer Rolle (Gruppen folgen ggf. der ersten Person). */
export function effektiv(rolle) {
  const cfg = rollenConfig();
  const eigen = cfg[rolle] || { pitch: 1, rate: 1, volume: 1 };
  if (eigen.wie && cfg[eigen.wie]) return { ...cfg[eigen.wie], wie: eigen.wie, quelle: eigen.quelle, quelleFest: eigen.quelleFest };
  return eigen;
}

/** Jede Rolle bekommt eine möglichst unterschiedliche Kombination aus Stimme und Tonhöhe. */
export function verteileStimmen() {
  const alt = rollenConfig();
  const vs = deutscheStimmen();
  const sprache = einstellungen().sprache.toLowerCase();
  const benutzt = new Map();
  const cfg = {};
  let gen = 0;

  // Rollen mit Wunschstimme zuerst, damit niemand sie vorher wegschnappt
  const reihenfolge = fremdeRollen().sort((a, b) => !!PROFILE[b]?.wunsch - !!PROFILE[a]?.wunsch);
  for (const rolle of reihenfolge) {
    const quelle = alt[rolle]?.quelle || 'computer';
    const quelleFest = !!alt[rolle]?.quelleFest;
    const erste = ersteAusGruppe(rolle);
    const p = PROFILE[rolle] || (erste ? PROFILE[erste] : null) || GENERISCH[gen++ % GENERISCH.length];
    let wahl = null;
    if (vs.length) {
      // Punkte: wenig benutzt ist am wichtigsten, falsches Geschlecht kostet etwas,
      // eine Wunschstimme (z. B. „Grandma“ für Oma Grete) gewinnt.
      const punkte = (v) => {
        const g = geschlecht(v);
        let x = (benutzt.get(v.voiceURI) || 0) * 3;
        if (p.g && g !== '?' && g !== p.g) x += 4;
        else if (p.g && g === '?') x += 1;
        if (p.wunsch && p.wunsch.test(v.name)) x -= 10;
        if (v.lang.toLowerCase() !== sprache) x += 0.5;
        if (v.localService === false) x += 0.2;
        return x;
      };
      wahl = vs.slice().sort((x, y) => punkte(x) - punkte(y))[0];
      if (!erste) benutzt.set(wahl.voiceURI, (benutzt.get(wahl.voiceURI) || 0) + 1);
    }
    cfg[rolle] = {
      voiceURI: wahl?.voiceURI || '',
      voiceName: wahl?.name || '',
      pitch: p.pitch,
      rate: p.rate,
      volume: 1,
      wie: erste,
      quelle,
      quelleFest,
    };
  }
  speichere(KEY, cfg);
  return cfg;
}

// Im Drehbuch umbenannte Rollen: die gewählte Quelle (z. B. Familien-Aufnahmen) bleibt erhalten.
const UMBENANNT = { 'Kaspira': 'Kaspian', 'Kaspira & Aria': 'Kaspian & Aria' };

/** Beim ersten Start Stimmen verteilen; neue Rollen ergänzen, ohne eigene Einstellungen zu ändern. */
export function sicherstellenStimmen() {
  const cfg = rollenConfig();
  const fehlt = fremdeRollen().some((r) => !cfg[r]);
  if (fehlt && Object.keys(cfg).length) {
    const neu = verteileStimmen();
    for (const r of Object.keys(neu)) {
      const alt = cfg[UMBENANNT[r]];
      if (cfg[r]) neu[r] = cfg[r];
      else if (alt) neu[r] = { ...neu[r], quelle: alt.quelle, quelleFest: alt.quelleFest };
    }
    speichere(KEY, neu);
    return;
  }
  const ohneStimme = Object.keys(cfg).length && Object.values(cfg).every((c) => !c.voiceURI && !c.wie);
  if (!Object.keys(cfg).length || fehlt || (ohneStimme && deutscheStimmen().length)) verteileStimmen();
}

export function stimmeFuer(rolle) {
  const c = effektiv(rolle);
  const v = findeStimme(c.voiceURI, c.voiceName) || standardStimme(einstellungen().sprache);
  return { stimme: v, c };
}

/** Beliebigen Text mit der Stimme einer Rolle sprechen. */
export function sprecheAls(rolle, text, signal) {
  const { stimme, c } = stimmeFuer(rolle);
  return sprich(fuerSprache(text), {
    stimme, pitch: c.pitch ?? 1, rate: c.rate ?? 1, volume: c.volume ?? 1,
    lang: stimme?.lang || einstellungen().sprache, signal,
  });
}

/**
 * Woher kommt die Stimme einer Rolle?
 *   'aufnahme' – Familien-Aufnahmen (wo es keine gibt: Profi- bzw. Gerätestimme)
 *   'profi'    – vorab erzeugte Azure-Stimme
 *   'computer' – Stimme des Geräts
 * Solange die Eltern nichts gewählt haben, gewinnt die Profi-Stimme, wenn es sie gibt.
 */
export function quelleVon(rolle) {
  const c = effektiv(rolle);
  if (c.quelle === 'aufnahme' || c.quelle === 'profi') return c.quelle;
  if (c.quelle === 'computer' && c.quelleFest) return 'computer';
  return profiRollen().has(rolle) ? 'profi' : 'computer';
}

/**
 * Eine Rede aus dem Stück abspielen – je nach Quelle der Rolle als Familien-Aufnahme,
 * Profi-Stimme oder Gerätestimme. Fehlt etwas, geht es eine Stufe weiter nach unten.
 */
export async function sprecheRede(eintrag, signal) {
  const c = effektiv(eintrag.rolle);
  const quelle = quelleVon(eintrag.rolle);
  if (quelle === 'aufnahme' && hatAufnahme('familie', eintrag.id)) {
    if (await spieleAufnahme('familie', eintrag.id, { signal, volume: c.volume ?? 1 })) return;
  }
  if (quelle !== 'computer' && hatProfi(eintrag.id)) {
    if (await spieleProfi(eintrag.id, { signal, volume: c.volume ?? 1 })) return;
  }
  if (signal?.aborted) return;
  return sprecheAls(eintrag.rolle, eintrag.text, signal);
}

export function setzeQuelle(rolle, quelle) {
  setzeRolle(rolle, { quelle, quelleFest: true });
}

/** Regieanweisung vorlesen (Eintrag oder Text). Mit Profi-Stimme, wenn vorhanden und gewünscht. */
export async function sprecheRegie(eintragOderText, signal) {
  const e = typeof eintragOderText === 'string' ? { text: eintragOderText } : eintragOderText;
  if (e.id && einstellungen().regieProfi !== false && hatProfi(e.id)) {
    if (await spieleProfi(e.id, { signal, volume: 0.85 })) return;
  }
  if (signal?.aborted) return;
  const stimme = standardStimme(einstellungen().sprache);
  return sprich(fuerSprache(e.text), { stimme, rate: 1.05, volume: 0.8, signal });
}

// ---------- Export / Import ----------

export function exportDaten() {
  return {
    app: 'buehne-frei-kaypro',
    typ: 'stimmen',
    version: 1,
    erstellt: new Date().toISOString(),
    stimmen: rollenConfig(),
    einstellungen: einstellungen(),
  };
}

/** Gibt { ok, fehlend: [Rollen, deren Stimme es hier nicht gibt] } zurück. */
export function importDaten(daten) {
  if (!daten || daten.app !== 'buehne-frei-kaypro' || daten.typ !== 'stimmen' || typeof daten.stimmen !== 'object') {
    throw new Error('Das ist keine Stimmen-Datei von „Bühne frei“.');
  }
  speichere(KEY, daten.stimmen);
  if (daten.einstellungen) speichere('einstellungen', { ...einstellungen(), ...daten.einstellungen });
  const fehlend = Object.entries(daten.stimmen)
    .filter(([, c]) => !c.wie && c.voiceURI && !findeStimme(c.voiceURI, c.voiceName))
    .map(([r]) => r);
  return { ok: true, fehlend };
}
