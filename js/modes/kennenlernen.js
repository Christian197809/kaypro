// Modus 1 – Kennenlernen: Teleprompter. Fremde Rollen werden vorgelesen,
// bei Kaypros Reden wartet die App auf „Weiter“ oder bis er fertig gesprochen hat.

import { h, kopfzeile, warte, toast, wachHalten } from '../ui.js';
import { eintraegeFuer, istKaypro, titelFuer } from '../data.js';
import { einstellungen } from '../store.js';
import { sprecheRede, sprecheRegie } from '../voices.js';
import { stopSprache } from '../speech.js';
import { hoere, sttVerfuegbar, FEHLERTEXT } from '../recognition.js';
import { markiereKennengelernt, starteLernuhr } from '../fortschritt.js';
import { zeileFuer, zentriere } from '../prompter.js';
import { feiern } from '../belohnung.js';

/** Lesezeit für nicht vorgelesene Regieanweisungen. */
const lesezeit = (text) => Math.min(7000, Math.max(1600, 1000 + text.length * 32));

/** Ist der Eintrag ein Halt, an dem „Zurück“ landen soll? */
const istHalt = (e) => e.typ === 'text' || e.typ === 'musik' || e.markiert;

export function start(main, szId) {
  const eintraege = eintraegeFuer(szId);
  const opt = einstellungen();
  let mikroAn = opt.mikroImKennenlernen && sttVerfuegbar();

  let idx = 0;
  let ctl = null;          // AbortController des laufenden Durchgangs
  let laeuft = false;
  let weiterFn = null;     // löst das aktuelle Warten auf „Weiter“
  let lauscher = null;     // laufende Spracherkennung
  let freigeben = null;    // Wake-Lock
  const lernuhrStopp = starteLernuhr();

  // ---------- Aufbau ----------
  const prompter = h('div', { class: 'prompter' });
  const zeilen = eintraege.map((e, i) => {
    const el = zeileFuer(e);
    el.addEventListener('click', () => springe(i));
    prompter.append(el);
    return el;
  });
  const buehne = h('div', { class: 'buehne' }, prompter);

  const status = h('div', { class: 'status', 'aria-live': 'polite' });
  const weiterBtn = h('button', { class: 'btn gold gross breit weiter', type: 'button', disabled: true }, 'Weiter ▶');
  const zurueckBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Zurück' }, '⏮');
  const playBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Abspielen' }, '▶');
  const vorBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Überspringen' }, '⏭');
  const mikroBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Mikrofon an/aus' });

  const startOverlay = h('div', { class: 'start-overlay' },
    h('div', { class: 'gross-icon', 'aria-hidden': 'true' }, '👀'),
    h('h2', null, 'Kennenlernen'),
    h('p', null, 'Die anderen Rollen werden vorgelesen. Wenn du dran bist, leuchtet dein Text bunt – sprich ihn mit und tippe dann auf „Weiter“.'),
    h('button', { class: 'btn gold gross', type: 'button', onclick: () => { startOverlay.remove(); lauf(); } }, '🎭 Vorhang auf!'));
  buehne.append(startOverlay);

  main.append(h('section', { class: 'lernen' },
    kopfzeile(`👀 ${titelFuer(szId)}`, `#/szene/${szId}`, mikroBtn),
    buehne,
    h('div', { class: 'steuerung' },
      status,
      weiterBtn,
      h('div', { class: 'reihe' }, zurueckBtn, playBtn, vorBtn)),
  ));

  // ---------- Anzeige ----------
  function zeigeMikro() {
    mikroBtn.textContent = mikroAn ? '🎤' : '🔇';
    mikroBtn.title = mikroAn ? 'Zuhören ist an' : 'Zuhören ist aus';
    mikroBtn.disabled = !sttVerfuegbar();
  }
  zeigeMikro();

  function setzeStatus(text, { du = false, live = null } = {}) {
    status.className = `status${du ? ' du' : ''}`;
    status.replaceChildren(...[
      live !== null ? h('span', { class: 'mikro-punkt' }) : null,
      h('span', null, text, live ? h('span', { class: 'live' }, `„${live}“`) : null),
    ].filter(Boolean));
  }

  function markiere(i) {
    zeilen.forEach((z, j) => {
      z.classList.toggle('aktiv', j === i);
      z.classList.toggle('erledigt', j < i);
    });
    zentriere(buehne, zeilen[i]);
  }

  function zeigePlay() {
    playBtn.textContent = laeuft ? '⏸' : '▶';
    playBtn.setAttribute('aria-label', laeuft ? 'Pause' : 'Abspielen');
  }

  // ---------- Warten auf „Weiter“ ----------
  function warteWeiter(signal, label = 'Weiter ▶') {
    return new Promise((res) => {
      if (signal.aborted) return res('abbruch');
      let fertig = false;
      const fn = (grund) => {
        if (fertig) return;
        fertig = true;
        if (weiterFn === fn) weiterFn = null;
        weiterBtn.disabled = true;
        weiterBtn.classList.remove('wartet');
        res(grund);
      };
      weiterFn = fn;
      weiterBtn.textContent = label;
      weiterBtn.disabled = false;
      weiterBtn.classList.add('wartet');
      signal.addEventListener('abort', () => fn('abbruch'), { once: true });
    });
  }
  weiterBtn.addEventListener('click', () => weiterFn?.('tipp'));

  // ---------- Ein Eintrag ----------
  async function spiele(e, signal) {
    switch (e.typ) {
      case 'szenenstart':
        setzeStatus(`🎬 ${e.titel}`);
        await warte(2000, signal);
        return;

      case 'musik':
        setzeStatus('🎵 Jetzt kommt ein Lied. Tippe „Weiter“, wenn es vorbei ist.');
        await warteWeiter(signal);
        return;

      case 'regie':
        if (e.markiert) {
          setzeStatus('🤖 Deine Aktion! Mach sie und tippe dann „Weiter“.', { du: true });
          if (opt.regieVorlesen) await sprecheRegie(e, signal);
          await warteWeiter(signal, 'Erledigt ✓');
        } else {
          setzeStatus('🎬 Regieanweisung');
          if (opt.regieVorlesen) await sprecheRegie(e, signal);
          else await warte(lesezeit(e.text), signal);
        }
        return;

      case 'text':
        if (istKaypro(e)) await kayproIstDran(e, signal);
        else {
          setzeStatus(`🔊 ${e.rolle}`);
          await sprecheRede(e, signal);
          await warte(250, signal);
        }
    }
  }

  async function kayproIstDran(e, signal) {
    setzeStatus('⭐ Du bist dran! Sprich deinen Text.', { du: true });
    const tipp = warteWeiter(signal);
    if (mikroAn) {
      lauscher = hoere({
        lang: opt.sprache,
        pauseMs: opt.pauseMs,
        startTimeoutMs: 25000,
        signal,
        onText: (t) => setzeStatus('⭐ Du bist dran!', { du: true, live: t }),
      });
      setzeStatus('⭐ Du bist dran! Sprich deinen Text.', { du: true, live: '' });
      lauscher.ergebnis
        .then((text) => {
          if (signal.aborted) return;
          if (text) { setzeStatus('👏 Super!', { du: true }); setTimeout(() => weiterFn?.('gesprochen'), 500); }
          else setzeStatus('⭐ Du bist dran! Tippe „Weiter“, wenn du fertig bist.', { du: true });
        })
        .catch((err) => {
          mikroAn = false;
          zeigeMikro();
          toast(`🎤 ${FEHLERTEXT[err.code] || 'Mikrofon geht nicht.'} Tippe einfach auf „Weiter“.`, 5000);
          setzeStatus('⭐ Du bist dran! Tippe „Weiter“, wenn du fertig bist.', { du: true });
        });
    }
    await tipp;
    lauscher?.fertig();
    lauscher = null;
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
      markiere(idx);
      await spiele(eintraege[idx], signal);
      if (signal.aborted) return;
      idx++;
    }
    if (!signal.aborted) geschafft();
  }

  function pause() {
    ctl?.abort();
    ctl = null;
    stopSprache();
    laeuft = false;
    zeigePlay();
    weiterBtn.disabled = true;
    setzeStatus('⏸ Pause');
    freigeben?.();
    freigeben = null;
  }

  function springe(i) {
    if (startOverlay.isConnected) return;
    idx = Math.max(0, Math.min(eintraege.length - 1, i));
    if (laeuft) lauf();
    else markiere(idx);
  }

  function geschafft() {
    laeuft = false;
    zeigePlay();
    freigeben?.();
    freigeben = null;
    markiereKennengelernt(szId);
    feiern({ gross: false });
    setzeStatus('🎉 Geschafft!');
    buehne.append(h('div', { class: 'start-overlay' },
      h('div', { class: 'ende-karte' },
        h('div', { class: 'gross-icon', 'aria-hidden': 'true' }, '🎉'),
        h('h2', null, szId === 'alle' ? 'Das ganze Stück – geschafft!' : 'Szene geschafft!'),
        h('p', null, 'Jetzt kennst du die Szene. Beim nächsten Mal sprichst du schon mehr mit!'),
        h('div', { class: 'reihe', style: { display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' } },
          h('button', { class: 'btn', type: 'button', onclick: (ev) => { ev.target.closest('.start-overlay').remove(); idx = 0; lauf(); } }, '🔁 Nochmal'),
          h('a', { class: 'btn gold', href: `#/szene/${szId}` }, '✅ Fertig')))));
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
    mikroAn = !mikroAn;
    zeigeMikro();
    if (!mikroAn) lauscher?.fertig();
    toast(mikroAn ? '🎤 Ich höre zu' : '🔇 Zuhören aus – tippe auf „Weiter“');
  });

  markiere(0);
  setzeStatus('');

  return () => {
    ctl?.abort();
    lauscher?.fertig();
    stopSprache();
    freigeben?.();
    lernuhrStopp();
  };
}
