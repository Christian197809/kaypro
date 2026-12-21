// Gemeinsamer Ablauf für zwei Modi:
//  • 'stichwort' – Stichwort hören, Text auswendig sprechen. Markierte Aktionen als Quiz.
//  • 'luecke'    – Wie oben, aber Kaypros Text ist als Lückentext zu sehen (5 Stufen).
// Ablauf pro Rede: Stichwort → Zuhören → Auswertung Wort für Wort → Sterne.

import { h, kopfzeile, warte, toast, wachHalten, rollenFarbe } from '../ui.js';
import { eintraegeFuer, istKaypro, titelFuer, stichwort, eigennamen, stueck, hauptrolle } from '../data.js';
import { einstellungen } from '../store.js';
import { sprecheRede } from '../voices.js';
import { stopSprache } from '../speech.js';
import { hoere, sttVerfuegbar, FEHLERTEXT } from '../recognition.js';
import { vergleiche, sterneFuer, eigennamenSet } from '../auswertung.js';
import {
  speichereVersuch, korrigiereLetzten, speichereAktion, faellig, rede, starteLernuhr,
  lueckeStufe, setzeLueckeStufe, lueckeErgebnis,
} from '../fortschritt.js';
import { lueckenModell, anzahlVersteckt, STUFEN, MAX_STUFE } from '../luecken.js';
import { piep } from '../sound.js';
import { feiern } from '../belohnung.js';

const sterneText = (s) => '⭐'.repeat(s) + '☆'.repeat(3 - s);

const ART = {
  stichwort: {
    icon: '🎯',
    titel: 'Stichwort-Training',
    intro: 'Du hörst dein Stichwort – dann sprichst du deinen Text. Ich höre zu und sage dir, was schon sitzt.',
    mitAktionen: true,
  },
  luecke: {
    icon: '🧩',
    titel: 'Lückentext',
    intro: 'Dein Text hat Lücken. Sprich ihn ganz! Wenn eine Rede zweimal sitzt, wird sie schwerer – bis gar kein Text mehr da ist.',
    mitAktionen: false,
  },
};

/** Tipp im Stichwort-Training: 1 = erstes Wort, 2 = erste drei Wörter, 3 = ganzer Satz */
function tippText(text, stufe) {
  const w = text.split(/\s+/);
  if (stufe >= 3) return text;
  const n = stufe === 1 ? 1 : 3;
  return w.slice(0, n).join(' ') + (w.length > n ? ' …' : '');
}

const lob = (s) => (s === 3 ? '🌟 Perfekt! Systemstatus: Optimal!' : '👏 Sitzt!');

/** AbortController, der mit abbricht, wenn signal abbricht. */
function verknuepft(signal) {
  const c = new AbortController();
  if (signal.aborted) c.abort();
  else signal.addEventListener('abort', () => c.abort(), { once: true });
  return c;
}

/** Lückentext als DOM. */
function lueckenDom(modell, stufe) {
  if (STUFEN[stufe].art === 'nichts' && !modell.some((w) => w.art === 'tipp')) {
    return h('div', { class: 'versteckt-text klein' }, '🙈 Ganz ohne Text – du schaffst das!');
  }
  const teile = [];
  modell.forEach((w, i) => {
    if (STUFEN[stufe].art === 'nichts' && w.art === 'luecke') return; // „nichts“: nur Aufgedecktes zeigen
    if (i) teile.push(' ');
    teile.push(w.vor);
    if (w.art === 'sichtbar') teile.push(w.kern);
    else if (w.art === 'tipp') teile.push(h('span', { class: 'tipp-wort' }, w.kern));
    else if (w.art === 'anfang') {
      teile.push(w.kern[0], h('span', { class: 'luecke', style: { width: `${Math.max(1, w.kern.length - 1) * 0.6}em` } }));
    } else teile.push(h('span', { class: 'luecke', style: { width: `${Math.max(2, w.kern.length) * 0.6}em` } }));
    teile.push(w.nach);
  });
  if (STUFEN[stufe].art === 'nichts') teile.push(' …');
  return h('p', { class: 'text lueckentext' }, teile);
}

export function start(main, szId, artName = 'stichwort') {
  const art = ART[artName];
  const istLuecke = artName === 'luecke';
  const eintraege = eintraegeFuer(szId);
  const opt = einstellungen();
  const vglOpt = { aussprache: stueck().hinweise?.aussprache || {}, eigennamen: eigennamenSet(eigennamen()) };
  const KAYPRO = hauptrolle();

  const alleAufgaben = eintraege
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => istKaypro(e) || (art.mitAktionen && e.typ === 'regie' && e.markiert));

  let mikroAn = sttVerfuegbar();
  let aufgaben = [];
  let pos = 0;
  let ctl = null;
  let lauscher = null;
  let freigeben = null;
  let lernuhrStopp = null;
  const runde = new Map(); // id → Sterne in dieser Runde

  // ---------- Aufbau ----------
  const rundeInfo = h('span', { class: 'runde-info' });
  const mikroBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Mikrofon an/aus' });
  const inhalt = h('div', { class: 'training-inhalt' });
  const buehne = h('div', { class: 'buehne training' }, inhalt);
  const status = h('div', { class: 'status', 'aria-live': 'polite' });
  const knoepfe = h('div', { class: 'knoepfe' });
  const zurueckBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Vorige Rede' }, '⏮');
  const vorBtn = h('button', { class: 'icon-btn gross', type: 'button', 'aria-label': 'Nächste Rede' }, '⏭');

  main.append(h('section', { class: 'lernen' },
    kopfzeile(`${art.icon} ${titelFuer(szId)}`, `#/szene/${szId}`, rundeInfo, mikroBtn),
    buehne,
    h('div', { class: 'steuerung' }, status, knoepfe, h('div', { class: 'reihe' }, zurueckBtn, vorBtn)),
  ));

  function zeigeMikro() {
    mikroBtn.textContent = mikroAn ? '🎤' : '🔇';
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

  function zeigeRunde() {
    rundeInfo.textContent = aufgaben.length ? `${Math.min(pos + 1, aufgaben.length)} / ${aufgaben.length}` : '';
    zurueckBtn.disabled = pos <= 0;
    vorBtn.disabled = pos >= aufgaben.length - 1;
  }

  /** Knöpfe zeigen und auf eine Wahl warten. Knöpfe mit `aktion` lösen nichts auf. */
  function frage(defs, signal) {
    return new Promise((res) => {
      if (signal.aborted) return res('abbruch');
      let fertig = false;
      const ende = (w) => { if (!fertig) { fertig = true; res(w); } };
      knoepfe.replaceChildren(...defs.filter(Boolean).map((d) => {
        const b = h('button', { class: `btn ${d.klasse || ''}`, type: 'button' }, d.text);
        b.addEventListener('click', () => (d.aktion ? d.aktion(b) : ende(d.wert)));
        return b;
      }));
      signal.addEventListener('abort', () => ende('abbruch'), { once: true });
    });
  }

  // ---------- Karte für eine Rede oder Aktion ----------
  function kontextZwischen(vonIdx, bisIdx) {
    const notizen = [];
    for (const z of eintraege.slice(vonIdx + 1, bisIdx)) {
      if (z.typ === 'musik') notizen.push(`🎵 Nach dem Lied „${z.titel}“`);
      if (z.typ === 'regie' && z.markiert) notizen.push(`🤖 Davor deine Aktion: ${z.text}`);
    }
    return notizen;
  }

  function baueKarte(e, idx) {
    const cue = stichwort(eintraege, idx);
    const cueIdx = cue ? eintraege.indexOf(cue) : -1;
    const notizen = cue ? kontextZwischen(cueIdx, idx) : [];
    if (e.typ === 'text' && e.fortsetzung && e.hinweis) notizen.push(`🎬 Dazwischen: ${e.hinweis}`);

    let cueEl;
    if (cue) {
      const eigene = cue.rolle === KAYPRO;
      cueEl = h('div', { class: `karte-stichwort${eigene ? ' eigene' : ''}`, style: { '--farbe': rollenFarbe(cue.rolle) } },
        h('div', { class: 'label' }, eigene ? '⭐ Das hast du gerade gesagt' : `🎬 Stichwort · ${cue.rolle}`),
        opt.stichwortZeigen || eigene
          ? h('p', { class: 'text' }, cue.text)
          : h('p', { class: 'text versteckt' }, '🔊 Hör gut zu …'));
    } else {
      let regie = null;
      for (let j = idx - 1; j >= 0 && eintraege[j].typ !== 'szenenstart'; j--) {
        if (eintraege[j].typ === 'regie') { regie = eintraege[j]; break; }
      }
      cueEl = h('div', { class: 'karte-stichwort' },
        h('div', { class: 'label' }, '🎬 Du fängst an!'),
        regie ? h('p', { class: 'text klein' }, regie.text) : null);
    }

    const tipp = h('div', { class: 'tipp', hidden: true });
    const inhaltDu = h('div', { class: 'du-inhalt' });
    const sterneEl = h('div', { class: 'sterne' });
    const bisher = e.typ === 'text' ? rede(e.id) : null;

    // Lückentext: Stufe anzeigen und von Hand verstellbar
    let stufe = istLuecke ? lueckeStufe(e.id) : 0;
    let aufgedeckt = 0;
    const stufeText = h('span', { class: 'stufe-name' });
    const stufeMinus = h('button', { class: 'mini-btn', type: 'button', 'aria-label': 'Leichter' }, '−');
    const stufePlus = h('button', { class: 'mini-btn', type: 'button', 'aria-label': 'Schwerer' }, '+');
    const stufeEl = istLuecke ? h('div', { class: 'stufe' }, stufeMinus, stufeText, stufePlus) : null;

    const duEl = h('div', { class: 'karte-du' },
      h('div', { class: 'label' },
        e.typ === 'text' ? '⭐ Du' : '🤖 Was machst du jetzt?',
        bisher?.versuche ? h('span', { class: 'bisher' }, `bisher ${sterneText(bisher.sterne ?? 0)}`) : null),
      stufeEl,
      e.typ === 'text' && e.hinweis && !e.fortsetzung ? h('div', { class: 'hinweis' }, `(${e.hinweis})`) : null,
      tipp, inhaltDu, sterneEl);

    const el = h('div', { class: 'training-karten' },
      cueEl,
      notizen.length ? h('div', { class: 'kontext' }, notizen.map((n) => h('div', null, n))) : null,
      duEl);

    const stufeLabel = () => {
      stufeText.textContent = `Stufe ${stufe + 1}/${MAX_STUFE + 1} · ${STUFEN[stufe].name}`;
      stufeMinus.disabled = stufe <= 0;
      stufePlus.disabled = stufe >= MAX_STUFE;
    };
    const platzhalter = () => {
      if (istLuecke) {
        stufeLabel();
        inhaltDu.replaceChildren(lueckenDom(lueckenModell(e.id, e.text, stufe, aufgedeckt), stufe));
      } else inhaltDu.replaceChildren(h('div', { class: 'versteckt-text' }, '• • •'));
    };
    const stufeAendern = (d) => {
      stufe = Math.max(0, Math.min(MAX_STUFE, stufe + d));
      setzeLueckeStufe(e.id, stufe);
      aufgedeckt = 0;
      platzhalter();
    };
    stufeMinus.addEventListener('click', () => stufeAendern(-1));
    stufePlus.addEventListener('click', () => stufeAendern(+1));
    platzhalter();

    return {
      el, cue, cueEl, tipp,
      get stufe() { return stufe; },
      /** Neue Stufe merken (Anzeige der Lücken erst beim nächsten Versuch). */
      merkeStufe(s) { stufe = s; aufgedeckt = 0; stufeLabel(); },
      /** Lückentext: ein weiteres verstecktes Wort aufdecken. false = nichts mehr versteckt. */
      deckeAuf() {
        if (anzahlVersteckt(lueckenModell(e.id, e.text, stufe, aufgedeckt)) === 0) return false;
        aufgedeckt++;
        platzhalter();
        return true;
      },
      zuruecksetzen() {
        tipp.hidden = true;
        aufgedeckt = 0;
        sterneEl.replaceChildren();
        platzhalter();
        duEl.classList.remove('sitzt', 'wackelt');
      },
      zeigeText() { inhaltDu.replaceChildren(h('p', { class: 'text aufgedeckt' }, e.text)); },
      zeigeErgebnis(erg) {
        inhaltDu.replaceChildren(
          h('p', { class: 'text diff' }, erg.segmente.flatMap((s, i) => [i ? ' ' : '', h('span', { class: `wort ${s.art}` }, s.text)])),
          h('div', { class: 'legende' },
            h('span', { class: 'wort ok' }, 'richtig'), ' · ',
            h('span', { class: 'wort fehlt' }, 'fehlt'), ' · ',
            h('span', { class: 'wort zuviel' }, 'zu viel'),
            `  ·  ${Math.round(erg.quote * 100)} %`));
      },
      zeigeSterne(s) {
        sterneEl.replaceChildren(h('span', { class: 'sterne-gross' }, sterneText(s)));
        duEl.classList.toggle('sitzt', s >= 2);
        duEl.classList.toggle('wackelt', s < 2);
      },
    };
  }

  // ---------- Stichwort abspielen (mit Überspringen) ----------
  async function spieleStichwort(k, signal) {
    if (!k.cue) { await warte(600, signal); return; }
    const sub = verknuepft(signal);
    k.cueEl.classList.add('aktiv');
    setzeStatus(`🔊 ${k.cue.rolle === KAYPRO ? 'Deine vorige Rede' : k.cue.rolle}`);
    const sprechen = sprecheRede(k.cue, sub.signal);
    await Promise.race([
      sprechen,
      frage([{ text: '⏭ Stichwort überspringen', wert: 'skip' }], sub.signal),
    ]);
    sub.abort();
    stopSprache();
    k.cueEl.classList.remove('aktiv');
  }

  // ---------- Zuhören ----------
  async function hoerPhase(e, zeigeTipp, signal) {
    setzeStatus('⭐ Du bist dran!', { du: true, live: '' });
    const lang = e.text.length > 200;
    lauscher = hoere({
      lang: opt.sprache,
      pauseMs: opt.pauseMs + (lang ? 1000 : 0),
      startTimeoutMs: 15000,
      signal,
      onText: (t) => setzeStatus('⭐ Du bist dran!', { du: true, live: t }),
    });
    const sub = verknuepft(signal);
    frage([
      { text: '✋ Fertig', klasse: 'gold gross', wert: 'fertig' },
      { text: '💡 Tipp', aktion: zeigeTipp },
    ], sub.signal).then((w) => { if (w === 'fertig') lauscher?.fertig(); });
    try {
      return await lauscher.ergebnis;
    } catch (err) {
      mikroAn = false;
      zeigeMikro();
      toast(`🎤 ${FEHLERTEXT[err.code] || 'Mikrofon geht nicht.'} Du bewertest dich jetzt selbst.`, 5000);
      return null;
    } finally {
      sub.abort();
      lauscher = null;
    }
  }

  /** Nach der endgültigen Bewertung einer Rede (Lückentext: Stufe anpassen). */
  function verbuche(e, k, sterne) {
    if (!istLuecke) return;
    const { stufe, aufgestiegen } = lueckeErgebnis(e.id, sterne >= 2, MAX_STUFE);
    k.merkeStufe(stufe);
    if (aufgestiegen) {
      piep('super');
      toast(`⬆️ Neue Stufe: ${STUFEN[stufe].name}!`, 3500);
    }
  }

  // ---------- Selbstbewertung (ohne Mikrofon) ----------
  async function selbstBewerten(e, k, tipps, zeigeTipp, signal, schonAufgedeckt = false) {
    if (!schonAufgedeckt) {
      setzeStatus('🗣️ Sag deinen Text laut – dann aufdecken!', { du: true });
      if (await frage([
        { text: '👀 Aufdecken', klasse: 'gold gross', wert: 'auf' },
        { text: '💡 Tipp', aktion: zeigeTipp },
      ], signal) === 'abbruch') return;
      k.zeigeText();
    }
    setzeStatus('Wie war’s?', { du: true });
    const b = await frage([
      { text: '😀 Konnte ich', klasse: 'gold', wert: 3 },
      { text: '🙂 Fast', wert: 1 },
      { text: '😕 Noch nicht', wert: 0 },
    ], signal);
    if (b === 'abbruch') return;
    const s = b === 3 ? sterneFuer(1, tipps.n, opt.schwelle) : b;
    speichereVersuch(e.id, { sterne: s, tipps: tipps.n, manuell: true, modus: `${artName}-selbst` });
    runde.set(e.id, s);
    k.zeigeSterne(s);
    piep(s >= 2 ? 'gut' : 'hm');
    verbuche(e, k, s);
    await warte(800, signal);
  }

  // ---------- Eine Rede ----------
  async function aufgabeRede(e, idx, signal) {
    const k = baueKarte(e, idx);
    inhalt.replaceChildren(k.el);
    buehne.scrollTop = 0;
    const tipps = { n: 0 };
    const zeigeTipp = () => {
      if (istLuecke) {
        // Lückentext: nächstes verstecktes Wort aufdecken
        if (k.deckeAuf()) { tipps.n++; piep('tipp'); } else toast('Alles schon zu sehen 🙂');
        return;
      }
      tipps.n = Math.min(3, tipps.n + 1);
      k.tipp.hidden = false;
      k.tipp.textContent = `💡 ${tippText(e.text, tipps.n)}`;
      piep('tipp');
    };
    let mitStichwort = true;

    while (!signal.aborted) {
      k.zuruecksetzen();
      tipps.n = 0;
      if (mitStichwort) await spieleStichwort(k, signal);
      if (signal.aborted) return;
      mitStichwort = true;

      if (!mikroAn) { await selbstBewerten(e, k, tipps, zeigeTipp, signal); return; }

      const text = await hoerPhase(e, zeigeTipp, signal);
      if (signal.aborted) return;
      if (text === null) { await selbstBewerten(e, k, tipps, zeigeTipp, signal); return; }

      if (!text) {
        setzeStatus('🤔 Ich habe nichts gehört.');
        const w = await frage([
          { text: '🎤 Nochmal', klasse: 'gold gross', wert: 'nochmal' },
          { text: '👀 Aufdecken', wert: 'selbst' },
          { text: 'Weiter ▶', wert: 'weiter' },
        ], signal);
        if (w === 'nochmal') { mitStichwort = false; continue; }
        if (w === 'selbst') { k.zeigeText(); await selbstBewerten(e, k, tipps, zeigeTipp, signal, true); }
        return;
      }

      const erg = vergleiche(e.text, text, vglOpt);
      const sterne = sterneFuer(erg.quote, Math.min(3, tipps.n), opt.schwelle);
      speichereVersuch(e.id, { sterne, quote: erg.quote, tipps: tipps.n, modus: artName });
      runde.set(e.id, sterne);
      k.zeigeErgebnis(erg);
      k.zeigeSterne(sterne);
      const sitzt = sterne >= 2;
      piep(sterne === 3 ? 'super' : sitzt ? 'gut' : 'hm');
      setzeStatus(sitzt ? lob(sterne) : `${Math.round(erg.quote * 100)} % – fast! Das Gelbe fehlt noch.`, { du: true });
      if (sitzt) verbuche(e, k, sterne);

      const w = await frage(sitzt
        ? [
          { text: 'Weiter ▶', klasse: 'gold gross', wert: 'weiter' },
          { text: '🔁 Nochmal', wert: 'nochmal' },
        ]
        : [
          { text: '✅ Das war richtig!', klasse: 'gold gross', wert: 'richtig' },
          { text: '🔁 Nochmal', klasse: 'neon', wert: 'nochmal' },
          { text: 'Weiter ▶', wert: 'weiter' },
        ], signal);
      if (w === 'abbruch') return;

      if (w === 'richtig') {
        const s = sterneFuer(1, Math.min(3, tipps.n), opt.schwelle);
        korrigiereLetzten(e.id, s);
        runde.set(e.id, s);
        k.zeigeSterne(s);
        piep('gut');
        setzeStatus('👍 Okay, zählt!', { du: true });
        verbuche(e, k, s);
        await warte(900, signal);
        return;
      }
      if (!sitzt) verbuche(e, k, sterne);
      if (w === 'nochmal') continue;
      return;
    }
  }

  // ---------- Eine Aktion (Quiz) ----------
  async function aufgabeAktion(e, idx, signal) {
    const k = baueKarte(e, idx);
    inhalt.replaceChildren(k.el);
    buehne.scrollTop = 0;
    await spieleStichwort(k, signal);
    if (signal.aborted) return;
    setzeStatus('🤔 Was machst du jetzt?', { du: true });
    if (await frage([{ text: '👀 Aufdecken', klasse: 'gold gross', wert: 'auf' }], signal) === 'abbruch') return;
    k.zeigeText();
    const gewusst = await frage([
      { text: '😀 Wusste ich', klasse: 'gold', wert: true },
      { text: '😕 Noch nicht', wert: false },
    ], signal);
    if (gewusst === 'abbruch') return;
    speichereAktion(e.id, gewusst);
    runde.set(e.id, gewusst ? 3 : 0);
    k.zeigeSterne(gewusst ? 3 : 0);
    piep(gewusst ? 'gut' : 'hm');
    await warte(600, signal);
  }

  // ---------- Ablauf ----------
  async function lauf() {
    ctl?.abort();
    const meiner = new AbortController();
    ctl = meiner;
    const signal = meiner.signal;
    freigeben ??= wachHalten();
    lernuhrStopp ??= starteLernuhr();
    while (pos < aufgaben.length && !signal.aborted) {
      zeigeRunde();
      const { e, i } = aufgaben[pos];
      if (e.typ === 'regie') await aufgabeAktion(e, i, signal);
      else await aufgabeRede(e, i, signal);
      if (signal.aborted) return;
      pos++;
    }
    if (!signal.aborted) rundeFertig();
  }

  function springe(p) {
    if (!aufgaben.length) return;
    pos = Math.max(0, Math.min(aufgaben.length - 1, p));
    stopSprache();
    lauf();
  }

  function startRunde(liste) {
    aufgaben = liste;
    pos = 0;
    runde.clear();
    lauf();
  }

  function rundeFertig() {
    knoepfe.replaceChildren();
    zeigeRunde();
    const sitzen = aufgaben.filter(({ e }) => (runde.get(e.id) ?? 0) >= 2).length;
    const wackler = aufgaben.filter(({ e }) => (runde.get(e.id) ?? 0) < 2);
    const alleSitzen = wackler.length === 0;
    if (alleSitzen && aufgaben.length >= 3) feiern(); else piep(alleSitzen ? 'super' : 'gut');
    setzeStatus(alleSitzen ? '🎉 Alles sitzt!' : `👏 ${sitzen} von ${aufgaben.length} sitzen`);
    inhalt.replaceChildren(h('div', { class: 'ende-karte training-ende' },
      h('div', { class: 'gross-icon', 'aria-hidden': 'true' }, alleSitzen ? '🏆' : '🤖'),
      h('h2', null, alleSitzen ? 'Alles sitzt – Systemstatus: Optimal!' : 'Runde geschafft!'),
      h('p', null, `${sitzen} von ${aufgaben.length} sitzen schon.`),
      h('div', { class: 'reihe-wrap' },
        wackler.length ? h('button', { class: 'btn gold gross', type: 'button', onclick: () => startRunde(wackler) }, `🎯 Die ${wackler.length} Wackler üben`) : null,
        h('button', { class: 'btn', type: 'button', onclick: () => startRunde(alleAufgaben) }, '🔁 Alles nochmal'),
        h('a', { class: 'btn', href: `#/szene/${szId}` }, '✅ Fertig'))));
    lernuhrStopp?.();
    lernuhrStopp = null;
  }

  zurueckBtn.addEventListener('click', () => springe(pos - 1));
  vorBtn.addEventListener('click', () => springe(pos + 1));
  mikroBtn.addEventListener('click', () => {
    mikroAn = !mikroAn && sttVerfuegbar();
    zeigeMikro();
    if (!mikroAn) lauscher?.fertig();
    toast(mikroAn ? '🎤 Ich höre zu' : '🔇 Ohne Mikrofon – du bewertest dich selbst');
  });

  // ---------- Startauswahl ----------
  if (!alleAufgaben.length) {
    inhalt.replaceChildren(h('div', { class: 'ende-karte training-ende' },
      h('div', { class: 'gross-icon' }, '👂'),
      h('h2', null, 'Hier sprichst du nicht'),
      h('p', null, 'In diesem Teil hat Kaypro keinen Text. Hör ihn dir im Kennenlernen an!'),
      h('a', { class: 'btn gold', href: `#/lernen/kennenlernen/${szId}` }, '👀 Kennenlernen')));
  } else {
    const heute = alleAufgaben.filter(({ e }) => faellig(e));
    const reden = alleAufgaben.filter(({ e }) => e.typ === 'text').length;
    const aktionen = alleAufgaben.length - reden;
    inhalt.replaceChildren(h('div', { class: 'ende-karte training-ende' },
      h('div', { class: 'gross-icon', 'aria-hidden': 'true' }, art.icon),
      h('h2', null, art.titel),
      h('p', null, art.intro),
      h('p', { class: 'klein' }, `🤖 ${reden} Reden${aktionen ? ` · 🎬 ${aktionen} Aktionen` : ''}`),
      !sttVerfuegbar() ? h('p', { class: 'klein' }, '🔇 Ohne Spracherkennung: Du deckst auf und bewertest dich selbst.') : null,
      h('div', { class: 'reihe-wrap' },
        heute.length && heute.length < alleAufgaben.length
          ? h('button', { class: 'btn gold gross', type: 'button', onclick: () => startRunde(heute) }, `🎯 Heute dran (${heute.length})`)
          : null,
        h('button', { class: `btn ${heute.length && heute.length < alleAufgaben.length ? 'neon' : 'gold'} gross`, type: 'button', onclick: () => startRunde(alleAufgaben) }, `▶ Alle (${alleAufgaben.length})`)),
      heute.length === 0 ? h('p', { class: 'klein' }, '✨ Heute ist nichts mehr fällig – alles sitzt! Du kannst trotzdem üben.') : null,
      heute.length && heute.length < alleAufgaben.length
        ? h('p', { class: 'klein' }, '„Heute dran“ = neue und wackelnde Reden. Was sicher sitzt, kommt erst in ein paar Tagen wieder.')
        : null));
  }
  zeigeRunde();

  return () => {
    ctl?.abort();
    lauscher?.fertig();
    stopSprache();
    freigeben?.();
    lernuhrStopp?.();
  };
}
