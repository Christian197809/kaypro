// Elternbereich: Sperre mit Rechenaufgabe, Übersicht, wackelnde Reden, Lernzeit,
// Einstellungen, Stimmen, Aufnahmen, Daten zurücksetzen.

import { h, kopfzeile, toast } from '../ui.js';
import { szenen, kayproReden, szene } from '../data.js';
import { fortschritt, szeneStand, gesamtStand } from '../fortschritt.js';
import { loesche } from '../store.js';
import { gesamtAnzahl, loescheAlleAufnahmen } from '../aufnahmen.js';
import { exportieren, importieren } from './aufnahmen.js';
import { kannInstallieren, installieren, istInstalliert, beiInstallAenderung } from '../pwa.js';
import { verteileStimmen } from '../voices.js';

const SCHLUESSEL = 'buehnefrei.eltern-bis';
const OFFEN_MINUTEN = 15;

export const entsperrt = () => Number(sessionStorage.getItem(SCHLUESSEL) || 0) > Date.now();
const entsperre = () => sessionStorage.setItem(SCHLUESSEL, String(Date.now() + OFFEN_MINUTEN * 60000));
const sperre = () => sessionStorage.removeItem(SCHLUESSEL);

// ---------- Sperre ----------

function neueAufgabe() {
  const a = 12 + Math.floor(Math.random() * 8);  // 12–19
  const b = 3 + Math.floor(Math.random() * 7);   // 3–9
  return { text: `${a} × ${b}`, loesung: a * b };
}

/** Rechenaufgabe zeigen; bei richtiger Lösung weiter zu `ziel`. */
export function renderSperre(main, ziel = '#/eltern') {
  let aufgabe = neueAufgabe();
  const frage = h('div', { class: 'sperre-aufgabe' }, `${aufgabe.text} = ?`);
  const eingabe = h('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', autocomplete: 'off', 'aria-label': 'Ergebnis', class: 'sperre-eingabe' });
  const karte = h('form', { class: 'bereich sperre' },
    h('div', { class: 'gross-icon' }, '🔒'),
    h('h2', null, 'Nur für Eltern'),
    h('p', { class: 'klein-info' }, 'Bitte rechnen:'),
    frage,
    eingabe,
    h('button', { class: 'btn gold gross breit', type: 'submit' }, 'Öffnen'));
  karte.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (Number(eingabe.value.trim()) === aufgabe.loesung) {
      entsperre();
      if (location.hash === ziel) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = ziel;
    } else {
      karte.classList.remove('wackeln');
      void karte.offsetWidth;
      karte.classList.add('wackeln');
      aufgabe = neueAufgabe();
      frage.textContent = `${aufgabe.text} = ?`;
      eingabe.value = '';
    }
  });
  main.append(kopfzeile('👪 Elternbereich', '#/'), karte);
  setTimeout(() => eingabe.focus(), 50);
}

// ---------- Übersicht ----------

const tagKurz = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric' });
const minuten = (s) => Math.round((s || 0) / 60);

function lernzeitBereich() {
  const lz = fortschritt().lernzeit || {};
  const tage = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = d.toLocaleDateString('sv');
    tage.push({ iso, min: minuten(lz[iso]) });
  }
  const max = Math.max(10, ...tage.map((t) => t.min));
  const woche = tage.slice(-7).reduce((s, t) => s + t.min, 0);
  const gesamt = minuten(Object.values(lz).reduce((s, x) => s + x, 0));
  return h('section', { class: 'bereich' },
    h('h2', null, '⏱️ Lernzeit'),
    h('p', { class: 'klein-info' }, `Letzte 7 Tage: ${woche} Min. · Insgesamt: ${gesamt} Min.`),
    h('div', { class: 'lernzeit', role: 'img', 'aria-label': 'Lernzeit der letzten 14 Tage in Minuten' },
      tage.map((t) => h('div', { class: 'lz-tag', title: `${tagKurz(t.iso)}: ${t.min} Min.` },
        h('span', { class: 'lz-wert' }, t.min ? String(t.min) : ''),
        h('div', { class: 'lz-saeule', style: { height: `${(t.min / max) * 100}%` } }),
        h('span', { class: 'lz-label' }, tagKurz(t.iso))))));
}

function fortschrittBereich() {
  const g = gesamtStand();
  return h('section', { class: 'bereich' },
    h('h2', null, '📈 Fortschritt'),
    h('div', { class: 'feld' },
      h('label', null, 'Ganzes Stück', h('small', null, `${g.sicher} von ${g.reden} Reden sitzen · ⭐ ${g.sterne}/${g.maxSterne}`)),
      h('div', { class: 'balken eltern-balken' }, h('span', { style: { width: `${g.prozent}%` } }))),
    szenen().filter((s) => kayproReden(s.id).length).map((s) => {
      const st = szeneStand(s.id);
      return h('div', { class: 'feld' },
        h('label', null, `${st.kennengelernt ? '✅ ' : ''}${s.titel}`, h('small', null, `${st.sicher}/${st.reden} sitzen · ⭐ ${st.sterne}/${st.maxSterne}`)),
        h('div', { class: 'balken eltern-balken' }, h('span', { style: { width: `${st.prozent}%` } })));
    }));
}

function wackelBereich() {
  const f = fortschritt();
  const alle = kayproReden('alle');
  const geuebt = alle.filter((r) => f.reden[r.id]?.versuche);
  const wackler = geuebt
    .filter((r) => (f.reden[r.id].sterne ?? 0) < 2)
    .sort((a, b) => (f.reden[a.id].sterne - f.reden[b.id].sterne) || (f.reden[b.id].versuche - f.reden[a.id].versuche));
  const nie = alle.length - geuebt.length;
  const manuell = geuebt.filter((r) => (f.reden[r.id].verlauf || []).some((v) => v.manuell)).length;

  const zeile = (r) => {
    const p = f.reden[r.id];
    const letzter = p.verlauf?.[p.verlauf.length - 1];
    return h('div', { class: 'wackel-zeile' },
      h('div', { class: 'wackel-kopf' },
        h('span', null, `${'⭐'.repeat(p.sterne ?? 0)}${'☆'.repeat(3 - (p.sterne ?? 0))}`),
        h('span', { class: 'klein-info' }, `${szene(r.szene)?.titel || ''} · ${p.versuche} Versuche${letzter?.q != null ? ` · zuletzt ${letzter.q} %` : ''}`)),
      h('div', null, r.text.length > 140 ? r.text.slice(0, 140) + ' …' : r.text));
  };

  return h('section', { class: 'bereich' },
    h('h2', null, '🤔 Wackelt noch'),
    h('p', { class: 'klein-info' },
      `${wackler.length} Reden wackeln · ${nie} noch nie geübt`,
      manuell ? ` · bei ${manuell} Reden hat er schon mal „Das war richtig!“ oder die Selbstbewertung benutzt` : ''),
    wackler.length
      ? h('div', { class: 'wackel-liste' }, wackler.slice(0, 20).map(zeile))
      : h('p', null, geuebt.length ? '🎉 Nichts wackelt gerade!' : 'Noch keine Übungsdaten.'));
}

function knopfBereich() {
  const installKnopf = h('button', { class: 'btn gold', type: 'button', onclick: async () => { if (await installieren()) toast('📲 Installiert!'); } }, '📲 Als App installieren');
  const installInfo = h('small', { class: 'klein-info' });
  const zeigeInstall = () => {
    installKnopf.hidden = !kannInstallieren();
    installInfo.textContent = istInstalliert() ? '✅ Läuft als installierte App.'
      : kannInstallieren() ? '' : 'Installieren: im Chrome-Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.';
  };
  zeigeInstall();
  const abmelden = beiInstallAenderung(zeigeInstall);

  const bereich = h('section', { class: 'bereich' },
    h('h2', null, '🛠️ Einstellungen'),
    h('div', { class: 'werkzeuge' },
      h('a', { class: 'btn gold', href: '#/setup' }, '🛠️ Einrichtung: Ton & Mikro'),
      h('a', { class: 'btn', href: '#/einstellungen' }, '⚙️ Einstellungen'),
      h('a', { class: 'btn', href: '#/stimmen' }, '🔊 Stimmen'),
      h('a', { class: 'btn', href: '#/aufnahmen' }, `🎙️ Familienstimmen (${gesamtAnzahl('familie')})`)),
    h('div', { class: 'werkzeuge' }, installKnopf, installInfo));
  return { bereich, abmelden };
}

function datenBereich(neuZeichnen) {
  const frage = async (text, fn) => { if (confirm(text)) { await fn(); toast('Erledigt ✅'); neuZeichnen(); } };
  return h('section', { class: 'bereich' },
    h('h2', null, '💾 Daten'),
    h('p', { class: 'klein-info' }, 'Alles bleibt nur auf diesem Gerät. Zum Übertragen aufs Tablet: exportieren, Datei rüberschicken, dort importieren.'),
    h('div', { class: 'werkzeuge' },
      h('button', { class: 'btn', type: 'button', onclick: () => exportieren(null) }, `⬇️ Alle Aufnahmen exportieren (${gesamtAnzahl('familie') + gesamtAnzahl('kind')})`),
      h('button', { class: 'btn', type: 'button', onclick: () => importieren(neuZeichnen) }, '⬆️ Aufnahmen importieren')),
    h('div', { class: 'werkzeuge gefahr' },
      h('button', { class: 'btn', type: 'button', onclick: () => frage('Den ganzen Lernfortschritt löschen (Sterne, Stufen, Lernzeit)? Das lässt sich nicht rückgängig machen.', () => loesche('fortschritt')) }, '🗑️ Fortschritt löschen'),
      h('button', { class: 'btn', type: 'button', onclick: () => frage('Alle Aufnahmen löschen (Familienstimmen und Kaypros eigene)? Das lässt sich nicht rückgängig machen.', () => loescheAlleAufnahmen()) }, '🗑️ Aufnahmen löschen'),
      h('button', { class: 'btn', type: 'button', onclick: () => frage('ALLES zurücksetzen: Fortschritt, Aufnahmen, Stimmen und Einstellungen? Das lässt sich nicht rückgängig machen.', async () => {
        loesche('fortschritt'); loesche('einstellungen'); loesche('stimmen');
        await loescheAlleAufnahmen();
        verteileStimmen();
      }) }, '⚠️ Alles zurücksetzen')));
}

export function render(main) {
  if (!entsperrt()) { renderSperre(main, '#/eltern'); return; }
  let abmelden = null;
  const zeichne = () => {
    abmelden?.();
    const knoepfe = knopfBereich();
    abmelden = knoepfe.abmelden;
    main.replaceChildren(
      kopfzeile('👪 Elternbereich', '#/',
        h('button', { class: 'btn', type: 'button', onclick: () => { sperre(); location.hash = '#/'; } }, '🔒 Sperren')),
      knoepfe.bereich,
      fortschrittBereich(),
      wackelBereich(),
      lernzeitBereich(),
      datenBereich(zeichne));
  };
  zeichne();
  return () => abmelden?.();
}
