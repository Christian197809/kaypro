// Szenen-Seite: Lernmodus wählen.

import { h, kopfzeile, toast } from '../ui.js';
import { titelFuer, szene, eintraegeFuer, kayproReden } from '../data.js';
import { MODI } from '../modes/index.js';

export function render(main, szId) {
  if (szId !== 'alle' && !szene(szId)) { location.hash = '#/'; return; }
  const alle = eintraegeFuer(szId);
  const reden = kayproReden(szId).length;
  const aktionen = alle.filter((e) => e.markiert).length;
  const lieder = alle.filter((e) => e.typ === 'musik').length;

  const info = [
    reden ? `🤖 ${reden} Reden` : '👂 Hier sprichst du nicht',
    aktionen ? `🎬 ${aktionen} Aktionen` : null,
    lieder ? `🎵 ${lieder} ${lieder === 1 ? 'Lied' : 'Lieder'}` : null,
  ].filter(Boolean).join('   ·   ');

  main.append(
    kopfzeile(titelFuer(szId), '#/'),
    h('p', { class: 'szene-info' }, info),
    h('div', { class: 'modi' },
      Object.entries(MODI).map(([key, m]) => {
        const fertig = !!m.start;
        return h(fertig ? 'a' : 'button', {
          class: `modus${fertig ? '' : ' bald'}`,
          href: fertig ? `#/lernen/${key}/${szId}` : null,
          type: fertig ? null : 'button',
          onclick: fertig ? null : () => toast('Kommt bald! 🛠️'),
        },
        h('span', { class: 'icon', 'aria-hidden': 'true' }, m.icon),
        h('strong', null, m.titel),
        h('span', null, fertig ? m.info : 'kommt bald'));
      })),
  );
}
