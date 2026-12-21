// Familienstimmen: Ein Elternteil nimmt die Reden fremder Rollen selbst auf.
// #/aufnahmen          → Übersicht aller Rollen
// #/aufnahmen/<Rolle>  → alle Reden dieser Rolle mit Aufnahme-Knopf

import { h, kopfzeile, toast, rollenFarbe, rollenEmoji, speichereDatei, waehleDatei, schalter } from '../ui.js';
import { fremdeRollen, redenVon, szene } from '../data.js';
import { anzahlAufnahmen, exportiereAufnahmen, importiereAufnahmen, gesamtAnzahl, aufnahmeMoeglich } from '../aufnahmen.js';
import { aufnahmeLeiste, brichAufnahmeAb } from '../rekorder-ui.js';
import { rollenConfig, setzeQuelle, sprecheAls } from '../voices.js';
import { stopSprache } from '../speech.js';

async function exportieren(typ) {
  toast('Aufnahmen werden gepackt …');
  const daten = await exportiereAufnahmen(typ);
  if (!daten.aufnahmen.length) { toast('Noch keine Aufnahmen vorhanden.'); return; }
  const name = typ === 'kind' ? 'buehne-frei-kaypro-aufnahmen.json' : typ ? `buehne-frei-${typ}-aufnahmen.json` : 'buehne-frei-alle-aufnahmen.json';
  speichereDatei(name, JSON.stringify(daten));
  toast(`💾 ${daten.aufnahmen.length} Aufnahmen gespeichert`);
}

export async function importieren(nachher) {
  const datei = await waehleDatei();
  if (!datei) return;
  try {
    const n = await importiereAufnahmen(JSON.parse(await datei.text()));
    toast(`✅ ${n} Aufnahmen übernommen`);
    nachher?.();
  } catch (e) {
    toast(e.message || 'Datei konnte nicht gelesen werden.', 4000);
  }
}

export { exportieren };

function quellSchalter(rolle, nachher) {
  const cfg = rollenConfig()[rolle] || {};
  return h('label', { class: 'checkzeile quelle' },
    schalter(cfg.quelle === 'aufnahme', (an) => { setzeQuelle(rolle, an ? 'aufnahme' : 'computer'); nachher?.(an); }, 'Eigene Aufnahmen verwenden'),
    'Eigene Aufnahmen verwenden');
}

function uebersicht(main) {
  const liste = h('div', { class: 'karten' });
  const zeichne = () => liste.replaceChildren(...fremdeRollen().map((rolle) => {
    const reden = redenVon(rolle);
    const n = anzahlAufnahmen('familie', reden.map((r) => r.id));
    const an = rollenConfig()[rolle]?.quelle === 'aufnahme';
    return h('a', { class: 'karte', href: `#/aufnahmen/${encodeURIComponent(rolle)}`, style: { '--farbe': rollenFarbe(rolle) } },
      h('span', { class: 'nr' }, an ? '🎙️ Eigene Aufnahmen' : '🤖 Computerstimme'),
      h('h2', null, `${rollenEmoji(rolle)} ${rolle}`),
      h('div', { class: 'meta' }, h('span', null, `${n} von ${reden.length} aufgenommen`)),
      h('div', { class: 'balken' }, h('span', { style: { width: `${reden.length ? (n / reden.length) * 100 : 0}%` } })));
  }));

  main.append(
    kopfzeile('🎙️ Familienstimmen', '#/eltern'),
    !aufnahmeMoeglich() ? h('div', { class: 'hinweisbox warnung' }, '⚠️ Dieser Browser kann nicht aufnehmen.') : null,
    h('div', { class: 'hinweisbox' },
      'Sprecht die Rollen selbst ein – besonders schön für Oma Grete im Dialekt. ',
      'Bei jeder Rolle lässt sich wählen, ob die App die Aufnahmen oder die Computerstimme nimmt. ',
      'Reden ohne Aufnahme spricht weiter die Computerstimme.'),
    h('div', { class: 'werkzeuge' },
      h('button', { class: 'btn', type: 'button', onclick: () => exportieren('familie') }, '⬇️ Familienstimmen exportieren'),
      h('button', { class: 'btn', type: 'button', onclick: () => importieren(zeichne) }, '⬆️ Importieren'),
      h('span', { class: 'klein-info' }, `${gesamtAnzahl('familie')} Aufnahmen gesamt`)),
    liste,
  );
  zeichne();
}

function rollenSeite(main, rolle) {
  const reden = redenVon(rolle);
  const zaehler = h('span', { class: 'runde-info' });
  const zaehle = () => { zaehler.textContent = `${anzahlAufnahmen('familie', reden.map((r) => r.id))} / ${reden.length}`; };

  let letzteSzene = null;
  const liste = h('div', { class: 'rec-liste' });
  for (const r of reden) {
    if (r.szene !== letzteSzene) {
      letzteSzene = r.szene;
      liste.append(h('h3', { class: 'szenen-trenner' }, szene(r.szene)?.titel || r.szene));
    }
    const leiste = aufnahmeLeiste({ typ: 'familie', id: r.id, extra: { rolle }, nachAufnahme: zaehle });
    liste.append(h('div', { class: 'rec-karte', style: { '--farbe': rollenFarbe(rolle) } },
      r.hinweis ? h('div', { class: 'hinweis' }, `(${r.hinweis})`) : null,
      h('p', { class: 'text' }, r.text),
      h('div', { class: 'rec-zeile' },
        leiste.el,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Computerstimme anhören', title: 'Computerstimme',
          onclick: () => { stopSprache(); sprecheAls(r.rolle, r.text); } }, '🤖'))));
  }
  zaehle();

  main.append(
    kopfzeile(`${rollenEmoji(rolle)} ${rolle}`, '#/aufnahmen', zaehler),
    h('section', { class: 'bereich' },
      quellSchalter(rolle, (an) => toast(an ? '🎙️ Die App nimmt jetzt eure Aufnahmen' : '🤖 Die App nimmt die Computerstimme')),
      h('small', { class: 'klein-info' }, 'Tipp: ruhiger Raum, Tablet/PC etwa eine Armlänge entfernt. Nach dem Stopp hörst du die Aufnahme gleich.')),
    liste,
  );
}

export function render(main, rolle) {
  if (rolle) rollenSeite(main, decodeURIComponent(rolle));
  else uebersicht(main);
  return () => { brichAufnahmeAb(); stopSprache(); };
}
