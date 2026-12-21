// Modus 5 – Ich höre mich: Kaypro nimmt seine Reden auf und hört sie sich an,
// auf Wunsch abwechselnd mit den Stimmen der anderen Rollen.

import { h, kopfzeile, warte, toast, wachHalten, textMitBetonung } from '../ui.js';
import { eintraegeFuer, istKaypro, titelFuer, stichwort, szene } from '../data.js';
import { sprecheRede } from '../voices.js';
import { stopSprache } from '../speech.js';
import { hatAufnahme, spieleAufnahme, stoppeWiedergabe, anzahlAufnahmen, aufnahmeMoeglich } from '../aufnahmen.js';
import { aufnahmeLeiste, brichAufnahmeAb } from '../rekorder-ui.js';
import { starteLernuhr } from '../fortschritt.js';
import { piep } from '../sound.js';

export function start(main, szId) {
  const eintraege = eintraegeFuer(szId);
  const reden = eintraege.filter(istKaypro);
  const lernuhrStopp = starteLernuhr();
  let ctl = null;
  let freigeben = null;

  const zaehler = h('span', { class: 'runde-info' });
  const zaehle = () => { zaehler.textContent = `🎙️ ${anzahlAufnahmen('kind', reden.map((r) => r.id))} / ${reden.length}`; };
  const status = h('div', { class: 'status', 'aria-live': 'polite' });
  const liste = h('div', { class: 'rec-liste' });
  const buehne = h('div', { class: 'buehne training' }, liste);
  const karten = new Map(); // Rede-ID → Karte

  // ---------- Karten ----------
  let letzteSzene = null;
  for (const r of reden) {
    if (szId === 'alle' && r.szene !== letzteSzene) {
      letzteSzene = r.szene;
      liste.append(h('h3', { class: 'szenen-trenner' }, szene(r.szene)?.titel || r.szene));
    }
    const i = eintraege.indexOf(r);
    const cue = stichwort(eintraege, i);
    const leiste = aufnahmeLeiste({ typ: 'kind', id: r.id, nachAufnahme: () => { zaehle(); piep('gut'); } });
    const karte = h('div', { class: 'rec-karte kaypro' },
      cue ? h('div', { class: 'stichwort-mini' },
        h('button', {
          class: 'mini-btn', type: 'button', 'aria-label': 'Stichwort anhören',
          onclick: () => { stopp(); stoppeWiedergabe(); stopSprache(); sprecheRede(cue); },
        }, '🔊'),
        h('span', null, `${cue.rolle}: „${cue.text.length > 90 ? cue.text.slice(0, 90) + ' …' : cue.text}“`)) : null,
      r.hinweis ? h('div', { class: 'hinweis' }, `(${r.hinweis})`) : null,
      h('p', { class: 'text', html: textMitBetonung(r) }),
      leiste.el);
    karten.set(r.id, karte);
    liste.append(karte);
  }
  zaehle();

  // ---------- Abspielen ----------
  function stopp() {
    ctl?.abort();
    ctl = null;
    stopSprache();
    stoppeWiedergabe();
    karten.forEach((k) => k.classList.remove('aktiv'));
    status.textContent = '';
    freigeben?.();
    freigeben = null;
  }

  async function abspielen(mitAnderen) {
    stopp();
    brichAufnahmeAb();
    const meiner = new AbortController();
    ctl = meiner;
    const signal = meiner.signal;
    freigeben = wachHalten();
    if (!reden.some((r) => hatAufnahme('kind', r.id))) {
      toast('Nimm zuerst ein paar Reden auf 🎙️');
      return;
    }
    for (const e of eintraege) {
      if (signal.aborted) return;
      if (istKaypro(e)) {
        if (!hatAufnahme('kind', e.id)) continue;
        const k = karten.get(e.id);
        karten.forEach((x) => x.classList.toggle('aktiv', x === k));
        k.scrollIntoView({ block: 'center', behavior: 'smooth' });
        status.textContent = '🤖 Du';
        await spieleAufnahme('kind', e.id, { signal });
        await warte(300, signal);
      } else if (mitAnderen && e.typ === 'text') {
        karten.forEach((x) => x.classList.remove('aktiv'));
        status.textContent = `🔊 ${e.rolle}`;
        await sprecheRede(e, signal);
        await warte(200, signal);
      }
    }
    if (!signal.aborted) { status.textContent = '👏 Fertig!'; karten.forEach((x) => x.classList.remove('aktiv')); freigeben?.(); freigeben = null; }
  }

  main.append(h('section', { class: 'lernen' },
    kopfzeile(`🎙️ ${titelFuer(szId)}`, `#/szene/${szId}`, zaehler),
    reden.length
      ? buehne
      : h('div', { class: 'buehne training' }, h('div', { class: 'ende-karte training-ende' },
        h('div', { class: 'gross-icon' }, '👂'), h('h2', null, 'Hier sprichst du nicht'))),
    h('div', { class: 'steuerung' },
      !aufnahmeMoeglich() ? h('div', { class: 'hinweisbox warnung' }, 'Aufnehmen geht in diesem Browser nicht.') : null,
      status,
      h('div', { class: 'knoepfe' },
        h('button', { class: 'btn gold gross', type: 'button', onclick: () => abspielen(true) }, '▶ Mit den anderen'),
        h('button', { class: 'btn neon', type: 'button', onclick: () => abspielen(false) }, '▶ Nur ich'),
        h('button', { class: 'btn', type: 'button', onclick: stopp }, '⏹ Stopp'))),
  ));

  return () => { stopp(); brichAufnahmeAb(); lernuhrStopp(); };
}
