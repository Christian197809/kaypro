// Spracherkennung mit automatischem Neustart (Android beendet sie oft zu früh)
// und Pausen-Erkennung (≈ 1,5 s Stille = fertig gesprochen).

// Erst beim Aufruf nachschlagen (so lässt sich die Erkennung in Tests ersetzen)
const holeSR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const ANDROID = /android/i.test(navigator.userAgent);

export const sttVerfuegbar = () => !!holeSR();

const fehler = (code) => Object.assign(new Error(code), { code });

export const FEHLERTEXT = {
  'keine-erkennung': 'Spracherkennung gibt es in diesem Browser nicht.',
  'mikro-verweigert': 'Mikrofon ist nicht erlaubt. Bitte im Browser erlauben (Schloss-Symbol neben der Adresse).',
  'kein-mikro': 'Kein Mikrofon gefunden.',
  'netzwerk': 'Spracherkennung braucht Internet.',
  'sprache': 'Diese Sprache wird nicht erkannt.',
};

/**
 * Zuhören. Gibt { ergebnis: Promise<string>, fertig() } zurück.
 *  - ergebnis: erkannter Text ('' wenn nichts gehört)
 *  - fertig(): sofort beenden (z. B. Knopf „Fertig“)
 * Optionen: lang, pauseMs, startTimeoutMs (so lange auf den ersten Ton warten),
 *           maxMs, signal (AbortSignal), onText(zwischenstand)
 */
export function hoere({ lang = 'de-DE', pauseMs = 1500, startTimeoutMs = 12000, maxMs = 90000, signal, onText } = {}) {
  let ende = () => {};
  const SR = holeSR();
  const ergebnis = new Promise((resolve, reject) => {
    if (!SR) { reject(fehler('keine-erkennung')); return; }
    if (signal?.aborted) { resolve(''); return; }

    let fertigText = '';
    let sitzung = '';
    let zwischen = '';
    let gehoert = false;
    let beendet = false;
    let rec = null;
    let neustarts = 0;
    const timer = {};

    const gesamt = () => [fertigText, sitzung, zwischen].join(' ').replace(/\s+/g, ' ').trim();

    const beiAbbruch = () => ende();
    ende = (err) => {
      if (beendet) return;
      beendet = true;
      Object.values(timer).forEach(clearTimeout);
      signal?.removeEventListener('abort', beiAbbruch);
      if (rec) {
        rec.onresult = rec.onerror = rec.onend = null;
        try { rec.abort(); } catch { /* schon zu */ }
      }
      if (err) reject(err); else resolve(gesamt());
    };
    signal?.addEventListener('abort', beiAbbruch, { once: true });

    const starte = () => {
      if (beendet) return;
      rec = new SR();
      rec.lang = lang;
      rec.interimResults = true;
      // Android liefert bei continuous=true doppelte Ergebnisse → dort Einzelsitzungen + Neustart
      rec.continuous = !ANDROID;
      rec.maxAlternatives = 1;
      sitzung = '';
      zwischen = '';

      rec.onresult = (ev) => {
        let fin = '';
        let inter = '';
        for (let i = 0; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) fin += ' ' + r[0].transcript;
          else inter += ' ' + r[0].transcript;
        }
        sitzung = fin;
        zwischen = inter;
        if (gesamt()) { gehoert = true; clearTimeout(timer.start); }
        onText?.(gesamt());
        clearTimeout(timer.pause);
        if (gehoert) timer.pause = setTimeout(() => ende(), pauseMs);
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') ende(fehler('mikro-verweigert'));
        else if (ev.error === 'audio-capture') ende(fehler('kein-mikro'));
        else if (ev.error === 'language-not-supported') ende(fehler('sprache'));
        else if (ev.error === 'network' && neustarts > 2) ende(fehler('netzwerk'));
        // 'no-speech' und 'aborted': onend startet neu
      };

      rec.onend = () => {
        if (beendet) return;
        fertigText = gesamt();
        sitzung = '';
        zwischen = '';
        if (++neustarts > 60) { ende(); return; }
        timer.neu = setTimeout(starte, 150);
      };

      try { rec.start(); } catch { timer.neu = setTimeout(starte, 400); }
    };

    timer.start = setTimeout(() => { if (!gehoert) ende(); }, startTimeoutMs);
    timer.max = setTimeout(() => ende(), maxMs);
    starte();
  });
  return { ergebnis, fertig: () => ende() };
}
