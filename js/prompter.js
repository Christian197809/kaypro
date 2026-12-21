// Darstellung der Drehbuch-Einträge als Teleprompter-Zeilen (von mehreren Modi genutzt).

import { h, textMitBetonung, rollenFarbe } from './ui.js';
import { istKaypro } from './data.js';

export function zeileFuer(e) {
  switch (e.typ) {
    case 'szenenstart':
      return h('div', { class: 'zeile szenenstart' }, h('h2', null, e.titel));
    case 'musik':
      return h('div', { class: 'zeile musik' },
        h('div', { class: 'titel' }, `🎵 Lied: ${e.titel}`),
        e.hinweis ? h('span', { class: 'hinweis' }, e.hinweis) : null);
    case 'regie':
      return e.markiert
        ? h('div', { class: 'zeile regie markiert' },
          h('div', { class: 'label' }, '🤖 Deine Aktion'),
          h('div', { class: 'text' }, e.text))
        : h('div', { class: 'zeile regie' }, h('div', { class: 'text' }, `🎬 ${e.text}`));
    case 'text':
    default:
      return h('div', {
        class: `zeile rede${istKaypro(e) ? ' kaypro' : ''}`,
        style: { '--farbe': rollenFarbe(e.rolle) },
      },
      h('span', { class: 'rolle' }, istKaypro(e) ? `🤖 ${e.rolle}` : e.rolle),
      e.hinweis ? h('span', { class: 'hinweis' }, `(${e.hinweis})`) : null,
      h('p', { class: 'text', html: textMitBetonung(e) }));
  }
}

/** Zeile in die Mitte der Bühne scrollen. */
export function zentriere(buehne, zeile) {
  if (!zeile) return;
  const ziel = zeile.offsetTop - buehne.clientHeight / 2 + zeile.offsetHeight / 2;
  buehne.scrollTo({ top: Math.max(0, ziel), behavior: 'smooth' });
}
