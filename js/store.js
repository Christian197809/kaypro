// Lokaler Speicher (nur auf diesem Gerät).

const PREFIX = 'buehnefrei.';

const istObjekt = (v) => v && typeof v === 'object' && !Array.isArray(v);

export function lade(key, standard) {
  try {
    const roh = localStorage.getItem(PREFIX + key);
    if (roh == null) return structuredClone(standard);
    const wert = JSON.parse(roh);
    return istObjekt(wert) && istObjekt(standard) ? { ...structuredClone(standard), ...wert } : wert;
  } catch {
    return structuredClone(standard);
  }
}

export function speichere(key, wert) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(wert));
  } catch (e) {
    console.warn('Speichern fehlgeschlagen', e);
  }
}

export function loesche(key) {
  localStorage.removeItem(PREFIX + key);
}

// ---------- Allgemeine Einstellungen ----------

export const STANDARD_EINSTELLUNGEN = {
  sprache: 'de-DE',          // Spracherkennung: de-DE oder de-AT
  pauseMs: 1500,             // so lange Stille = „fertig gesprochen“
  schwelle: 80,              // ab so viel % „sitzt“ eine Rede
  regieVorlesen: false,      // Regieanweisungen im Kennenlernen vorlesen
  mikroImKennenlernen: true, // im Kennenlernen zuhören und automatisch weiter
  stichwortZeigen: true,     // im Stichwort-Training den Text des Stichworts anzeigen
  toene: true,               // Roboter-Piepen bei Erfolg
  lautstaerke: 1,            // Gesamtlautstärke aller Stimmen (Einrichtung)
  tempo: 1,                  // Gesamttempo aller Stimmen (Einrichtung)
  roboterEffekt: true,       // Profi-Stimmen der Roboter metallisch klingen lassen
  mikroId: '',               // gewähltes Mikrofon für Aufnahmen ('' = Standard)
  setupFertig: false,        // Einrichtung einmal durchlaufen
};

export function einstellungen() {
  return lade('einstellungen', STANDARD_EINSTELLUNGEN);
}

export function setzeEinstellungen(patch) {
  const neu = { ...einstellungen(), ...patch };
  speichere('einstellungen', neu);
  return neu;
}
