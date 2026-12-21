// Modus 4 – Generalprobe: Die ganze Szene läuft ohne Text auf dem Bildschirm.
// Alle anderen Rollen sprechen, Kaypro spricht frei. Markierte Aktionen erscheinen als
// „Jetzt: …“-Karte, Lieder als Pause-Karte. Bei Hängern hilft der Souffleur.

import { h, kopfzeile, warte, toast, wachHalten, rollenFarbe, rollenEmoji } from '../ui.js';
import { eintraegeFuer, istKaypro, titelFuer, eigennamen, stueck } from '../data.js';
import { einstellungen } from '../store.js';
import { sprecheRede } from '../voices.js';
import { stopSprache } from '../speech.js';
import { hoere, sttVerfuegbar, FEHLERTEXT } from '../recognition.js';
import { vergleiche, sterneFuer, eigennamenSet } from '../auswertung.js';
import { speichereVersuch, starteLernuhr } from '../fortschritt.js';
import { piep } from '../sound.js';
import { feiern } from '../belohnung.js';

const sterneText = (s) => '⭐'.repeat(s) + '☆'.repeat(3 - s);
const istHalt = (e) => e.typ === 'text' || e.typ === 'musik' || e.markiert;

/** Souffleur: 1. Mal drei Wörter, 2. Mal sechs, 3. Mal alles. */
function soufflieren(text, stufe) {
  const w = text.split(/\s+/);
  const n = stufe === 1 ? 3 : stufe === 2 ? 6 : w.length;
  return w.slice(0, n).join(' ') + (w.length > n ? ' …' : '');
}

export function start(main, szId) {
  const eintraege = eintraegeFuer(szId);
  const opt = einstellungen();
  const vglOpt = { aussprache: stueck().hinweise?.aussprache || {}, eigennamen: eigennamenSet(eigennamen()) };
  let mikroAn = sttVerfuegbar();

  let idx = 0;
  let ctl = null;
  let laeuft = false;
  let lauscher = null;
  let freigeben = null;
  const lernuhrStopp = starteLernuhr();
  const ergebnisse = new Map(); // Rede-ID → Sterne in dieser Probe

  // ---------- Aufbau ----------
  const karte = h('div', { class: 'probe-karte' });
  const buehne = h('div', { class: 'buehne probe' }, karte);
  const status = h('div', { class: 'status', 'aria-live': 'polite' });
  const knoepfe = h('div', { class: 'knoepfe' });
  const zurueckBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Zurück' }, '⏮');
  const playBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Abspielen' }, '▶');
  const vorBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Überspringen' }, '⏭');
  const mikroBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Mikrofon an/aus' });
  const fortschrittBalken = h('span');

  const startOverlay = h('div', { class: 'start-overlay' },
    h('div', { class: 'gross-icon', 'aria-hidden': 'true' }, '🎭'),
    h('h2', null, 'Generalprobe'),
    h('p', null, 'Jetzt wie auf der Bühne: kein Text auf dem Bildschirm. Die anderen sprechen, du spielst deine Rolle. Wenn du hängst, ruf den 🆘 Souffleur.'),
    h('button', { class: 'btn gold gross', type: 'button', onclick: () => { startOverlay.remove(); lauf(); } }, '🎭 Vorhang auf!'));
  buehne.append(startOverlay);

  main.append(h('section', { class: 'lernen' },
    kopfzeile(`🎭 ${titelFuer(szId)}`, `#/szene/${szId}`, mikroBtn),
    h('div', { class: 'probe-spalte' }, h('div', { class: 'balken duenn' }, fortschrittBalken), buehne),
    h('div', { class: 'steuerung' }, status, knoepfe, h('div', { class: 'reihe' }, zurueckBtn, playBtn, vorBtn)),
  ));

  // ---------- Anzeige ----------
  function zeigeMikro() {
    mikroBtn.textContent = mikroAn ? '🎤' : '🔇';
    mikroBtn.disabled = !sttVerfuegbar();
  }
  zeigeMikro();

  function setzeStatus(text, { du = false } = {}) {
    status.className = `status${du ? ' du' : ''}`;
    status.textContent = text;
  }

  function zeigeKarte(art, ...kinder) {
    karte.className = `probe-karte ${art}`;
    karte.replaceChildren(...kinder.flat().filter(Boolean));
  }

  function zeigePlay() {
    playBtn.textContent = laeuft ? '⏸' : '▶';
    playBtn.setAttribute('aria-label', laeuft ? 'Pause' : 'Abspielen');
  }

  function zeigeFortschritt() {
    fortschrittBalken.style.width = `${Math.round((idx / Math.max(1, eintraege.length)) * 100)}%`;
  }

  /** Knöpfe zeigen und auf eine Wahl warten. Knöpfe mit `aktion` lösen nichts auf. */
  function frage(defs, signal) {
    return new Promise((res) => {
      if (signal.aborted) return res('abbruch');
      let fertig = false;
      const ende = (w) => { if (!fertig) { fertig = true; knoepfe.replaceChildren(); res(w); } };
      knoepfe.replaceChildren(...defs.filter(Boolean).map((d) => {
        const b = h('button', { class: `btn ${d.klasse || ''}`, type: 'button' }, d.text);
        b.addEventListener('click', () => (d.aktion ? d.aktion(b) : ende(d.wert)));
        return b;
      }));
      signal.addEventListener('abort', () => ende('abbruch'), { once: true });
    });
  }

  // ---------- Ein Eintrag ----------
  async function spiele(e, signal) {
    knoepfe.replaceChildren();
    switch (e.typ) {
      case 'szenenstart':
        zeigeKarte('szenenstart', h('div', { class: 'gross-icon' }, '🎬'), h('h2', null, e.titel));
        setzeStatus('');
        await warte(2200, signal);
        return;

      case 'musik':
        zeigeKarte('musik', h('div', { class: 'gross-icon' }, '🎵'), h('div', { class: 'klein-label' }, 'Lied'), h('h2', null, e.titel));
        setzeStatus('Tippe „Weiter“, wenn das Lied vorbei ist.');
        await frage([{ text: 'Weiter ▶', klasse: 'gold gross', wert: 'w' }], signal);
        return;

      case 'regie':
        if (e.markiert) {
          zeigeKarte('aktion', h('div', { class: 'klein-label' }, '🤖 Jetzt:'), h('p', { class: 'aktion-text' }, e.text));
          setzeStatus('Deine Aktion!', { du: true });
          piep('tipp');
          await frage([{ text: 'Erledigt ✓', klasse: 'gold gross', wert: 'w' }], signal);
        } else {
          zeigeKarte('regie', h('div', { class: 'gross-icon gedimmt' }, '🎬'));
          setzeStatus('');
          await warte(700, signal);
        }
        return;

      case 'text':
        if (istKaypro(e)) await kayproIstDran(e, signal);
        else {
          zeigeKarte('fremd',
            h('div', { class: 'figur spricht', style: { '--farbe': rollenFarbe(e.rolle) } }, rollenEmoji(e.rolle)),
            h('div', { class: 'figur-name', style: { '--farbe': rollenFarbe(e.rolle) } }, e.rolle));
          setzeStatus(`🔊 ${e.rolle} spricht …`);
          await sprecheRede(e, signal);
          await warte(250, signal);
        }
    }
  }

  async function kayproIstDran(e, signal) {
    let souffleur = 0;
    const blase = h('div', { class: 'souffleur', hidden: true });
    let blaseTimer = null;
    const hilf = () => {
      souffleur = Math.min(3, souffleur + 1);
      blase.textContent = `🤫 ${soufflieren(e.text, souffleur)}`;
      blase.hidden = false;
      clearTimeout(blaseTimer);
      blaseTimer = setTimeout(() => { blase.hidden = true; }, 5000);
    };
    const stern = h('div', { class: 'sterne' });
    zeigeKarte('du',
      h('div', { class: 'figur gross' }, '🤖'),
      h('h2', { class: 'regenbogen-text' }, 'Du bist dran!'),
      e.hinweis && !e.fortsetzung ? h('div', { class: 'hinweis' }, `(${e.hinweis})`) : null,
      e.fortsetzung ? h('div', { class: 'hinweis' }, `Du sprichst weiter${e.hinweis ? ` – ${e.hinweis}` : ''}`) : null,
      blase, stern);

    const knoepfeDefs = [
      { text: '✋ Fertig', klasse: 'gold gross', wert: 'fertig' },
      { text: '🆘 Souffleur', klasse: 'neon', aktion: hilf },
    ];

    if (!mikroAn) {
      setzeStatus('⭐ Sprich deinen Text – dann „Fertig“.', { du: true });
      await frage(knoepfeDefs, signal);
      clearTimeout(blaseTimer);
      return;
    }

    setzeStatus('🎤 Ich höre zu …', { du: true });
    lauscher = hoere({
      lang: opt.sprache,
      pauseMs: opt.pauseMs + (e.text.length > 200 ? 1000 : 0),
      startTimeoutMs: 20000,
      signal,
    });
    const sub = new AbortController();
    signal.addEventListener('abort', () => sub.abort(), { once: true });
    frage(knoepfeDefs, sub.signal).then((w) => { if (w === 'fertig') lauscher?.fertig(); });

    let text = '';
    try {
      text = await lauscher.ergebnis;
    } catch (err) {
      mikroAn = false;
      zeigeMikro();
      toast(`🎤 ${FEHLERTEXT[err.code] || 'Mikrofon geht nicht.'} Tippe nach deinem Text auf „Fertig“.`, 5000);
      sub.abort();
      lauscher = null;
      await frage(knoepfeDefs, signal);
      return;
    }
    sub.abort();
    lauscher = null;
    clearTimeout(blaseTimer);
    if (signal.aborted) return;

    if (!text) {
      setzeStatus('🤔 Nichts gehört – weiter, wenn du fertig bist.', { du: true });
      await frage([{ text: 'Weiter ▶', klasse: 'gold gross', wert: 'w' }, { text: '🆘 Souffleur', klasse: 'neon', aktion: hilf }], signal);
      return;
    }

    const erg = vergleiche(e.text, text, vglOpt);
    const sterne = sterneFuer(erg.quote, souffleur, opt.schwelle);
    speichereVersuch(e.id, { sterne, quote: erg.quote, tipps: souffleur, modus: 'generalprobe' });
    ergebnisse.set(e.id, sterne);
    stern.replaceChildren(h('span', { class: 'sterne-gross' }, sterneText(sterne)));
    piep(sterne >= 2 ? 'gut' : 'hm');
    setzeStatus(sterne >= 2 ? '👏' : '👍 Weiter geht’s!', { du: true });
    await warte(1100, signal);
  }

  // ---------- Ablauf ----------
  async function lauf() {
    ctl?.abort();
    const meiner = new AbortController();
    ctl = meiner;
    const signal = meiner.signal;
    laeuft = true;
    zeigePlay();
    freigeben ??= wachHalten();
    while (idx < eintraege.length && !signal.aborted) {
      zeigeFortschritt();
      await spiele(eintraege[idx], signal);
      if (signal.aborted) return;
      idx++;
    }
    if (!signal.aborted) vorhang();
  }

  function pause() {
    ctl?.abort();
    ctl = null;
    lauscher?.fertig();
    stopSprache();
    laeuft = false;
    zeigePlay();
    knoepfe.replaceChildren();
    setzeStatus('⏸ Pause');
    freigeben?.();
    freigeben = null;
  }

  function springe(i) {
    if (startOverlay.isConnected) return;
    idx = Math.max(0, Math.min(eintraege.length - 1, i));
    zeigeFortschritt();
    lauscher?.fertig();
    if (laeuft) lauf();
  }

  function vorhang() {
    laeuft = false;
    zeigePlay();
    freigeben?.();
    freigeben = null;
    zeigeFortschritt();
    knoepfe.replaceChildren();
    const reden = eintraege.filter(istKaypro);
    const bewertet = reden.filter((r) => ergebnisse.has(r.id));
    const wackler = bewertet.filter((r) => ergebnisse.get(r.id) < 2);
    feiern({ gross: wackler.length === 0 });
    setzeStatus('👏👏👏');
    zeigeKarte('ende',
      h('div', { class: 'gross-icon' }, '👏'),
      h('h2', null, 'Vorhang! Bravo!'),
      bewertet.length
        ? h('p', null, `${bewertet.length - wackler.length} von ${bewertet.length} Reden saßen.`)
        : h('p', null, 'Die ganze Szene gespielt – super!'),
      wackler.length
        ? h('div', { class: 'wackler-liste' },
          h('div', { class: 'klein-label' }, 'Da hat’s noch gewackelt:'),
          wackler.map((r) => h('div', { class: 'wackler' }, `${sterneText(ergebnisse.get(r.id))}  ${soufflieren(r.text, 2)}`)))
        : null,
      h('div', { class: 'reihe-wrap' },
        wackler.length ? h('a', { class: 'btn gold', href: `#/lernen/stichwort/${szId}` }, '🎯 Wackler üben') : null,
        h('button', { class: 'btn', type: 'button', onclick: () => { idx = 0; ergebnisse.clear(); lauf(); } }, '🔁 Nochmal'),
        h('a', { class: 'btn', href: `#/szene/${szId}` }, '✅ Fertig')));
  }

  playBtn.addEventListener('click', () => {
    if (startOverlay.isConnected) { startOverlay.remove(); lauf(); return; }
    if (laeuft) pause(); else lauf();
  });
  vorBtn.addEventListener('click', () => springe(idx + 1));
  zurueckBtn.addEventListener('click', () => {
    let j = idx - 1;
    while (j > 0 && !istHalt(eintraege[j])) j--;
    springe(j);
  });
  mikroBtn.addEventListener('click', () => {
    mikroAn = !mikroAn && sttVerfuegbar();
    zeigeMikro();
    if (!mikroAn) lauscher?.fertig();
    toast(mikroAn ? '🎤 Ich höre zu' : '🔇 Zuhören aus – tippe nach deinem Text auf „Fertig“');
  });

  zeigeKarte('leer');
  zeigeFortschritt();

  return () => {
    ctl?.abort();
    lauscher?.fertig();
    stopSprache();
    freigeben?.();
    lernuhrStopp();
  };
}
