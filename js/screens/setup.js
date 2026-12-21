// Einrichtung in 4 Schritten: Lautsprecher → Mikrofon → Spracherkennung → Fertig.
// Alles hier ist zum Ausprobieren und Nachjustieren; die Werte landen in den Einstellungen.

import { h, kopfzeile, schalter, toast } from '../ui.js';
import { einstellungen, setzeEinstellungen } from '../store.js';
import { piep } from '../sound.js';
import { stopSprache, deutscheStimmen, ttsVerfuegbar } from '../speech.js';
import { sprecheRede, quelleVon } from '../voices.js';
import { redenVon, kayproReden, stueck, eigennamen, hauptrolle } from '../data.js';
import { hoere, sttVerfuegbar, FEHLERTEXT } from '../recognition.js';
import { vergleiche, eigennamenSet } from '../auswertung.js';
import { aufnahmeMoeglich, starteAufnahme, spieleBlob, stoppeWiedergabe, mikroVorgaben } from '../aufnahmen.js';
import { profiVerfuegbar, profiAnzahl, offlineStand, ladeOffline } from '../profi.js';

const SCHRITTE = [
  { icon: '🔊', titel: 'Lautsprecher' },
  { icon: '🎤', titel: 'Mikrofon' },
  { icon: '🗣️', titel: 'Erkennung' },
  { icon: '✅', titel: 'Fertig' },
];

// Rollen für „Stimme hören“: einmal quer durchs Stück
const PROBE_ROLLEN = ['Z.E.N.T.R.A.L.E.', 'Oma Grete', 'Aria', 'Herr von Reichenau', 'Chef-Robo-Cop'];

const QUELLE_TEXT = { profi: '✨ Profi-Stimme', aufnahme: '🎙️ Familien-Aufnahme', computer: '🔊 Gerätestimme' };

function regler(titel, hinweis, min, max, step, wert, format, onInput) {
  const out = h('output', null, format(wert));
  const input = h('input', { type: 'range', min, max, step, 'aria-label': titel });
  input.value = wert;
  input.addEventListener('input', () => { out.textContent = format(+input.value); onInput(+input.value); });
  return h('div', { class: 'feld' },
    h('label', null, titel, hinweis ? h('small', null, hinweis) : null),
    h('div', { class: 'regler', style: { gridTemplateColumns: '1fr 64px', minWidth: '260px' } }, input, out));
}

const prozent = (v) => `${Math.round(v * 100)} %`;

export function render(main) {
  let schritt = 0;
  let aufraeumenSchritt = null;
  // Ergebnisse für die Zusammenfassung
  const stand = { ton: false, mikro: null, pegel: 0, erkennung: [] };

  const leiste = h('nav', { class: 'setup-schritte', 'aria-label': 'Schritte' });
  const inhalt = h('div', { class: 'setup-inhalt' });
  const zurueck = h('button', { class: 'btn', type: 'button', onclick: () => gehe(schritt - 1) }, '◀ Zurück');
  const weiter = h('button', { class: 'btn gold gross', type: 'button', onclick: () => gehe(schritt + 1) }, 'Weiter ▶');
  const nav = h('div', { class: 'setup-nav' }, zurueck, weiter);

  function gehe(n) {
    if (n < 0 || n >= SCHRITTE.length) return;
    try { aufraeumenSchritt?.(); } catch (e) { console.warn(e); }
    aufraeumenSchritt = null;
    stopSprache();
    stoppeWiedergabe();
    schritt = n;
    leiste.replaceChildren(...SCHRITTE.map((s, i) => h('button', {
      class: `setup-pille${i === schritt ? ' aktiv' : ''}${i < schritt ? ' erledigt' : ''}`,
      type: 'button',
      'aria-current': i === schritt ? 'step' : null,
      onclick: () => gehe(i),
    }, h('span', null, s.icon), h('span', { class: 'pillen-text' }, s.titel))));
    inhalt.replaceChildren();
    aufraeumenSchritt = [schrittTon, schrittMikro, schrittErkennung, schrittFertig][n](inhalt) || null;
    zurueck.hidden = n === 0;
    weiter.hidden = n === SCHRITTE.length - 1;
    window.scrollTo(0, 0);
  }

  // ---------- 1. Lautsprecher ----------
  function schrittTon(el) {
    const e = einstellungen();
    let probeNr = 0;
    const info = h('p', { class: 'klein-info' });
    const offline = h('small', { class: 'klein-info' });

    const zeigeOffline = async () => {
      if (!profiVerfuegbar()) return;
      const { da, gesamt } = await offlineStand();
      offline.textContent = da >= gesamt ? `💾 Alle ${gesamt} offline gespeichert.` : `💾 Offline gespeichert: ${da} von ${gesamt}.`;
    };

    const stimmeHoeren = async () => {
      stopSprache();
      stoppeWiedergabe();
      const rollen = PROBE_ROLLEN.filter((r) => redenVon(r).length);
      const rolle = rollen[probeNr++ % rollen.length];
      const reden = redenVon(rolle);
      const rede = reden.find((r) => r.text.length >= 30 && r.text.length <= 120) || reden[0];
      info.textContent = `${rolle} · ${QUELLE_TEXT[quelleVon(rolle)]}: „${rede.text}“`;
      stand.ton = true;
      await sprecheRede(rede);
    };

    el.append(
      h('section', { class: 'bereich' },
        h('h2', null, '🔊 Hörst du alles gut?'),
        h('p', null, 'Dreh die Lautstärke am Gerät auf etwa drei Viertel. Dann probier die Töne und Stimmen aus.'),
        h('div', { class: 'werkzeuge' },
          h('button', { class: 'btn', type: 'button', onclick: () => { stand.ton = true; piep('super'); } }, '🔔 Test-Ton'),
          h('button', { class: 'btn neon', type: 'button', onclick: stimmeHoeren }, '▶ Stimme hören'),
          h('button', { class: 'btn', type: 'button', onclick: () => { stopSprache(); stoppeWiedergabe(); } }, '⏹ Stopp')),
        info,
        regler('Lautstärke der Stimmen', 'Zusätzlich zur Lautstärke am Gerät', 0.3, 1, 0.05, e.lautstaerke ?? 1, prozent,
          (v) => setzeEinstellungen({ lautstaerke: v })),
        regler('Sprechtempo', 'Langsamer ist leichter zum Mitlernen', 0.7, 1.25, 0.05, e.tempo ?? 1, prozent,
          (v) => setzeEinstellungen({ tempo: v })),
        h('div', { class: 'feld' },
          h('label', null, 'Roboter-Töne', h('small', null, 'Piepen bei Erfolg und Applaus')),
          schalter(e.toene, (v) => setzeEinstellungen({ toene: v }), 'Roboter-Töne'))),
      h('section', { class: 'bereich' },
        h('h2', null, '🎭 Welche Stimmen?'),
        profiVerfuegbar()
          ? h('div', null,
            h('p', null, `✨ Profi-Stimmen sind da (${profiAnzahl()} Sätze). Die Rollen sprechen damit automatisch.`),
            h('div', { class: 'feld' },
              h('label', null, 'Roboter-Effekt', h('small', null, 'Z.E.N.T.R.A.L.E., Robo-Cops und Tablet klingen metallisch')),
              schalter(e.roboterEffekt !== false, (v) => setzeEinstellungen({ roboterEffekt: v }), 'Roboter-Effekt')),
            h('div', { class: 'feld' },
              h('label', null, 'Für offline speichern', offline),
              h('button', {
                class: 'btn', type: 'button',
                onclick: async () => {
                  offline.textContent = '⏳ Lade …';
                  const r = await ladeOffline((da, gesamt) => { offline.textContent = `⏳ ${da} von ${gesamt} …`; });
                  await zeigeOffline();
                  if (r.fehler) toast(`${r.fehler} Dateien fehlen noch – später nochmal versuchen.`, 4000);
                },
              }, '💾 Jetzt laden')))
          : h('p', null, ttsVerfuegbar()
            ? `🔊 Die Rollen sprechen mit den Stimmen dieses Geräts (${deutscheStimmen().length} deutsche). Klingt es zu blechern? Im README steht, wie du Profi-Stimmen erzeugst.`
            : '⚠️ Dieser Browser kann nicht vorlesen. Bitte Chrome oder Edge verwenden.'),
        h('a', { class: 'btn', href: '#/stimmen' }, '🔊 Stimmen pro Rolle einstellen')),
    );
    zeigeOffline();
  }

  // ---------- 2. Mikrofon ----------
  function schrittMikro(el) {
    let stream = null;
    let ctx = null;
    let raf = 0;
    let aufnahme = null;
    let spitzen = [];

    const balken = h('span');
    const spitze = h('i');
    const pegel = h('div', { class: 'pegel', role: 'meter', 'aria-label': 'Mikrofon-Pegel', 'aria-valuemin': 0, 'aria-valuemax': 100 },
      h('div', { class: 'pegel-zonen' }, h('b', { class: 'leise' }), h('b', { class: 'gut' }), h('b', { class: 'laut' })),
      balken, spitze);
    const urteil = h('p', { class: 'pegel-urteil' }, 'Tippe auf „Mikrofon einschalten“.');
    const geraete = h('div');
    const meldung = h('div');
    const startKnopf = h('button', { class: 'btn neon gross', type: 'button', onclick: starte }, '🎤 Mikrofon einschalten');
    const aufnahmeKnopf = h('button', { class: 'btn rec', type: 'button', onclick: probeAufnahme, disabled: !aufnahmeMoeglich() }, '⏺ 4 Sekunden aufnehmen');
    const aufnahmeInfo = h('small', { class: 'klein-info' });

    function stoppe() {
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      ctx?.close().catch(() => {});
      ctx = null;
    }

    async function zeigeGeraete() {
      const alle = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      if (alle.length < 2) { geraete.replaceChildren(); return; }
      const sel = h('select', { 'aria-label': 'Mikrofon' },
        alle.map((d, i) => h('option', { value: d.deviceId }, d.label || `Mikrofon ${i + 1}`)));
      const aktiv = stream?.getAudioTracks()[0]?.getSettings().deviceId;
      sel.value = einstellungen().mikroId || aktiv || alle[0].deviceId;
      sel.addEventListener('change', () => { setzeEinstellungen({ mikroId: sel.value }); stoppe(); starte(); });
      geraete.replaceChildren(h('div', { class: 'feld' },
        h('label', null, 'Welches Mikrofon?', h('small', null, 'Gilt für Aufnahmen. Die Spracherkennung nimmt immer das Standard-Mikrofon des Geräts.')),
        sel));
    }

    async function starte() {
      meldung.replaceChildren();
      if (!window.isSecureContext) {
        meldung.replaceChildren(h('div', { class: 'hinweisbox warnung' },
          h('strong', null, '⚠️ Das Mikrofon ist hier gesperrt. '),
          'Browser erlauben das Mikrofon nur über https:// oder http://localhost. ',
          'Am Tablet also die App über eine https-Adresse öffnen (siehe README, Abschnitt „Tablet“).'));
        stand.mikro = false;
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        meldung.replaceChildren(h('div', { class: 'hinweisbox warnung' }, '⚠️ Dieser Browser kann nicht aufs Mikrofon zugreifen.'));
        stand.mikro = false;
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: mikroVorgaben() });
      } catch (err) {
        const text = err.name === 'NotAllowedError' ? FEHLERTEXT['mikro-verweigert']
          : err.name === 'NotFoundError' ? FEHLERTEXT['kein-mikro'] : `Mikrofon-Fehler: ${err.message}`;
        meldung.replaceChildren(h('div', { class: 'hinweisbox warnung' }, `⚠️ ${text}`));
        stand.mikro = false;
        return;
      }
      stand.mikro = true;
      startKnopf.hidden = true;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const daten = new Float32Array(analyser.fftSize);
      const zeichne = () => {
        analyser.getFloatTimeDomainData(daten);
        let summe = 0;
        for (const x of daten) summe += x * x;
        const rms = Math.sqrt(summe / daten.length);
        // grob logarithmisch auf 0…1 (≈ −60 dB … 0 dB)
        const wert = Math.max(0, Math.min(1, 1 + Math.log10(rms + 1e-6) / 3));
        balken.style.width = `${wert * 100}%`;
        pegel.setAttribute('aria-valuenow', Math.round(wert * 100));
        const jetzt = performance.now();
        spitzen.push([jetzt, wert]);
        spitzen = spitzen.filter(([t]) => jetzt - t < 2500);
        const max = Math.max(...spitzen.map(([, w]) => w));
        spitze.style.left = `${max * 100}%`;
        stand.pegel = Math.max(stand.pegel, max);
        urteil.textContent = max < 0.45 ? '🤫 Sag laut „Hallo Kaypro!“ – noch hör ich wenig.'
          : max < 0.62 ? '🔈 Etwas leise. Näher ans Gerät oder lauter sprechen.'
            : max < 0.93 ? '👍 Super, so passt es!'
              : '📢 Sehr laut – etwas mehr Abstand halten.';
        raf = requestAnimationFrame(zeichne);
      };
      zeichne();
      zeigeGeraete();
    }

    async function probeAufnahme() {
      if (aufnahme) return;
      try {
        aufnahme = await starteAufnahme({ maxMs: 4000 });
      } catch (err) {
        aufnahmeInfo.textContent = `⚠️ ${err.name === 'NotAllowedError' ? FEHLERTEXT['mikro-verweigert'] : err.message}`;
        return;
      }
      aufnahmeKnopf.classList.add('nimmt-auf');
      let rest = 4;
      aufnahmeKnopf.textContent = `⏺ Sprich jetzt … ${rest}`;
      const takt = setInterval(() => { rest = Math.max(0, rest - 1); aufnahmeKnopf.textContent = `⏺ Sprich jetzt … ${rest}`; }, 1000);
      const { blob } = await new Promise((r) => setTimeout(() => r(aufnahme.stop()), 4000));
      clearInterval(takt);
      aufnahme = null;
      aufnahmeKnopf.classList.remove('nimmt-auf');
      aufnahmeKnopf.textContent = '⏺ Nochmal aufnehmen';
      aufnahmeInfo.textContent = '▶ So klingst du …';
      await spieleBlob(blob);
      aufnahmeInfo.textContent = 'Klingt es klar? Wenn es rauscht oder hallt: näher ran, leiserer Raum.';
    }

    el.append(
      h('section', { class: 'bereich' },
        h('h2', null, '🎤 Hört das Gerät dich?'),
        h('p', null, 'Schalte das Mikrofon ein und sag etwas. Der Balken soll beim Sprechen in den grünen Bereich gehen.'),
        meldung,
        startKnopf,
        pegel,
        urteil,
        geraete),
      h('section', { class: 'bereich' },
        h('h2', null, '⏺ Probe-Aufnahme'),
        h('p', null, 'Nimm 4 Sekunden auf und hör dir an, wie du klingst – so klingen auch die Familien-Aufnahmen.'),
        h('div', { class: 'werkzeuge' }, aufnahmeKnopf),
        aufnahmeInfo),
    );
    return () => { stoppe(); aufnahme?.abbrechen(); };
  }

  // ---------- 3. Spracherkennung ----------
  function schrittErkennung(el) {
    const e = einstellungen();
    const vglOpt = { aussprache: stueck().hinweise?.aussprache || {}, eigennamen: eigennamenSet(eigennamen()) };
    const kandidaten = kayproReden('alle').filter((r) => r.text.length >= 25 && r.text.length <= 110);
    let satz = kandidaten[Math.floor(Math.random() * kandidaten.length)] || kayproReden('alle')[0];
    let laufend = null;

    const satzEl = h('p', { class: 'setup-satz' });
    const live = h('p', { class: 'klein-info setup-live' });
    const ergebnis = h('div');
    const tipp = h('div');
    const zeigeSatz = () => { satzEl.textContent = `„${satz.text}“`; ergebnis.replaceChildren(); live.textContent = ''; };
    zeigeSatz();

    const sprache = h('select', { 'aria-label': 'Sprache der Spracherkennung' },
      h('option', { value: 'de-DE' }, '🇩🇪 Deutsch (Deutschland)'),
      h('option', { value: 'de-AT' }, '🇦🇹 Deutsch (Österreich)'));
    sprache.value = e.sprache;
    sprache.addEventListener('change', () => setzeEinstellungen({ sprache: sprache.value }));

    const los = h('button', { class: 'btn neon gross', type: 'button', onclick: hoereZu }, '🎤 Los – sprich den Satz');

    function empfehlung() {
      const r = stand.erkennung;
      if (r.length < 2) { tipp.replaceChildren(); return; }
      const schnitt = Math.round(r.reduce((s, x) => s + x.quote, 0) / r.length);
      const abgeschnitten = r.filter((x) => x.abgeschnitten).length;
      const akt = einstellungen();
      const teile = [h('strong', null, `Durchschnitt: ${schnitt} % aus ${r.length} Versuchen. `)];
      if (abgeschnitten >= 2 && akt.pauseMs < 2500) {
        teile.push('Die Erkennung hat öfter zu früh aufgehört. ',
          h('button', { class: 'btn', type: 'button', onclick: () => { setzeEinstellungen({ pauseMs: Math.min(3000, akt.pauseMs + 500) }); toast('Wartezeit verlängert ✅'); gehe(2); } },
            `Wartezeit auf ${((akt.pauseMs + 500) / 1000).toLocaleString('de-DE')} s`));
      } else if (schnitt < akt.schwelle && schnitt >= 50) {
        const neu = Math.max(60, Math.floor((schnitt - 5) / 5) * 5);
        teile.push(`Er schafft die eingestellten ${akt.schwelle} % gerade nicht, obwohl er den Satz kann? `,
          h('button', { class: 'btn', type: 'button', onclick: () => { setzeEinstellungen({ schwelle: neu }); toast(`Schwelle auf ${neu} % ✅`); gehe(2); } },
            `Schwelle auf ${neu} %`),
          ' Oder die andere Sprache (🇦🇹/🇩🇪) probieren.');
      } else if (schnitt < 50) {
        teile.push('Das ist wenig. Ist es zu laut im Raum? Spricht er nah genug am Gerät? Probier auch die andere Sprache (🇦🇹/🇩🇪).');
      } else {
        teile.push('👍 Passt gut zur eingestellten Schwelle.');
      }
      tipp.replaceChildren(h('div', { class: 'hinweisbox' }, teile));
    }

    async function hoereZu() {
      if (laufend) { laufend.fertig(); return; }
      ergebnis.replaceChildren();
      live.textContent = '👂 Ich höre zu …';
      los.textContent = '⏹ Fertig';
      const beginn = Date.now();
      let letzteAenderung = beginn;
      laufend = hoere({
        lang: einstellungen().sprache,
        pauseMs: einstellungen().pauseMs,
        startTimeoutMs: 15000,
        onText: (t) => { live.textContent = `„${t}“`; letzteAenderung = Date.now(); },
      });
      try {
        const text = await laufend.ergebnis;
        if (!text) { live.textContent = '🤔 Nichts gehört. Nochmal – etwas lauter?'; return; }
        live.textContent = '';
        const erg = vergleiche(satz.text, text, vglOpt);
        const quote = Math.round(erg.quote * 100);
        const sollWoerter = satz.text.split(/\s+/).length;
        const abgeschnitten = text.split(/\s+/).length < sollWoerter * 0.7 && quote < einstellungen().schwelle
          && Date.now() - letzteAenderung < einstellungen().pauseMs + 800;
        stand.erkennung.push({ quote, abgeschnitten });
        piep(quote >= einstellungen().schwelle ? 'gut' : 'hm');
        ergebnis.replaceChildren(h('div', { class: 'karte-du setup-ergebnis' },
          h('div', { class: 'setup-quote' }, `${quote} %`, h('small', null, quote >= einstellungen().schwelle ? ' – sitzt ✅' : ' – zählt noch nicht')),
          h('p', { class: 'text diff' }, erg.segmente.flatMap((s, i) => [i ? ' ' : '', h('span', { class: `wort ${s.art}` }, s.text)])),
          h('p', { class: 'klein-info' }, `Gehört: „${text}“`)));
        empfehlung();
      } catch (err) {
        live.textContent = `⚠️ ${FEHLERTEXT[err.code] || err.message}`;
      } finally {
        laufend = null;
        los.textContent = '🎤 Nochmal sprechen';
      }
    }

    el.append(
      !sttVerfuegbar()
        ? h('div', { class: 'hinweisbox warnung' }, '⚠️ Dieser Browser hat keine Spracherkennung (am besten Chrome verwenden). Die App geht trotzdem – dann tippt man auf „Weiter“ bzw. bewertet selbst.')
        : '',
      h('section', { class: 'bereich' },
        h('h2', null, `🗣️ Versteht die App ${hauptrolle()}?`),
        h('p', null, 'Lass ihn den Satz sprechen – ganz normal, wie im Stück. Grün = erkannt, rot = gefehlt.'),
        satzEl,
        h('div', { class: 'werkzeuge' },
          los,
          h('button', {
            class: 'btn', type: 'button',
            onclick: () => { laufend?.fertig(); satz = kandidaten[Math.floor(Math.random() * kandidaten.length)]; zeigeSatz(); },
          }, '🔀 Anderer Satz')),
        live,
        ergebnis,
        tipp),
      h('section', { class: 'bereich' },
        h('h2', null, '🎚️ Feineinstellung'),
        h('div', { class: 'feld' }, h('label', null, 'Sprache der Erkennung', h('small', null, 'Mit österreichischer Färbung klappt 🇦🇹 oft besser')), sprache),
        regler('Wartezeit nach dem Sprechen', 'So lange Stille = fertig. Länger, wenn er beim Sprechen Pausen macht.',
          0.8, 3, 0.1, e.pauseMs / 1000, (v) => `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`,
          (v) => setzeEinstellungen({ pauseMs: Math.round(v * 1000) })),
        regler('Eine Rede „sitzt“ ab', 'So viel Prozent der Wörter müssen stimmen', 0.6, 0.95, 0.05, e.schwelle / 100, prozent,
          (v) => setzeEinstellungen({ schwelle: Math.round(v * 100) }))),
    );
    empfehlung();
    return () => laufend?.fertig();
  }

  // ---------- 4. Fertig ----------
  function schrittFertig(el) {
    const e = einstellungen();
    const r = stand.erkennung;
    const schnitt = r.length ? Math.round(r.reduce((s, x) => s + x.quote, 0) / r.length) : null;
    const zeile = (ok, titel, text) => h('div', { class: 'feld' },
      h('label', null, `${ok === true ? '✅' : ok === false ? '⚠️' : '➖'} ${titel}`, h('small', null, text)));
    el.append(h('section', { class: 'bereich' },
      h('h2', null, '✅ Zusammenfassung'),
      zeile(stand.ton || null, 'Lautsprecher', `Stimmen ${prozent(e.lautstaerke ?? 1)}, Tempo ${prozent(e.tempo ?? 1)}${profiVerfuegbar() ? ', Profi-Stimmen an' : ''}`),
      zeile(stand.mikro === null ? null : stand.mikro && stand.pegel >= 0.62,
        'Mikrofon', stand.mikro === null ? 'Nicht getestet' : stand.mikro ? (stand.pegel >= 0.62 ? 'Pegel gut' : 'Eher leise – näher ans Gerät') : 'Kein Zugriff'),
      zeile(schnitt === null ? null : schnitt >= e.schwelle,
        'Spracherkennung', schnitt === null ? 'Nicht getestet' : `Ø ${schnitt} % (sitzt ab ${e.schwelle} %), ${e.sprache === 'de-AT' ? '🇦🇹' : '🇩🇪'}, Wartezeit ${(e.pauseMs / 1000).toLocaleString('de-DE')} s`),
      h('button', {
        class: 'btn gold gross breit', type: 'button',
        onclick: () => { setzeEinstellungen({ setupFertig: true }); toast('Eingerichtet – Bühne frei! 🎭'); location.hash = '#/eltern'; },
      }, '🎭 Fertig')));
  }

  main.append(kopfzeile('🛠️ Einrichtung', '#/eltern'), leiste, inhalt, nav);
  gehe(0);
  return () => { try { aufraeumenSchritt?.(); } catch { /* egal */ } stopSprache(); stoppeWiedergabe(); };
}
