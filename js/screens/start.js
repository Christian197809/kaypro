// Startbildschirm: „Bühne frei, Kaypro!“ mit den Szenen als Karten.

import { h } from '../ui.js';
import { szenen, stueck, hauptrolle, kayproReden } from '../data.js';
import { szeneStand, gesamtStand, faellig } from '../fortschritt.js';
import { einstellungen } from '../store.js';

function szenenKarte(s, i) {
  const st = szeneStand(s.id);
  const [nr, ...rest] = s.titel.split(':');
  const hatNr = rest.length > 0;
  return h('a', { class: 'karte', href: `#/szene/${s.id}` },
    st.kennengelernt ? h('span', { class: 'haken', title: 'Kennengelernt' }, '✅') : null,
    h('span', { class: 'nr' }, hatNr ? nr.trim() : i === 0 ? 'Vorspann' : 'Ausklang'),
    h('h2', null, hatNr ? rest.join(':').trim() : s.titel),
    h('div', { class: 'meta' },
      h('span', null, st.reden ? `🤖 ${st.reden} ${st.reden === 1 ? 'Rede' : 'Reden'}` : '👂 Nur zuhören'),
      st.reden ? h('span', { title: 'Sterne' }, `⭐ ${st.sterne}/${st.maxSterne}`) : null),
    st.reden ? h('div', { class: 'balken' }, h('span', { style: { width: `${st.prozent}%` } })) : null,
  );
}

export function render(main) {
  const g = gesamtStand();
  const heute = kayproReden('alle').filter((e) => faellig(e)).length;
  main.append(
    h('section', { class: 'start-titel' },
      h('div', { class: 'start-werkzeuge' },
        h('a', { class: 'icon-btn', href: '#/eltern', 'aria-label': 'Elternbereich', title: 'Elternbereich' }, '👪')),
      h('span', { class: 'robo', 'aria-hidden': 'true' }, '🤖'),
      h('h1', null, 'Bühne frei, ', h('span', { class: 'name regenbogen-text' }, `${hauptrolle()}!`)),
      h('p', null, stueck().titel)),
    h('div', { class: 'gesamt' },
      h('div', { class: 'zeile-info' }, h('span', null, '🎭 Ganzes Stück'), h('span', null, `${g.sicher} von ${g.reden} Reden sitzen`)),
      h('div', { class: 'balken' }, h('span', { style: { width: `${g.prozent}%` } }))),
    !einstellungen().setupFertig
      ? h('a', { class: 'heute-banner einrichten', href: '#/setup' },
        h('span', { class: 'gross-icon' }, '🛠️'),
        h('span', null, h('strong', null, 'Erst einrichten'), h('small', null, 'Für Eltern: Ton, Mikrofon und Spracherkennung testen')),
        h('span', { class: 'pfeil' }, '▶'))
      : '',
    heute > 0 && g.sicher > 0
      ? h('a', { class: 'heute-banner', href: '#/lernen/stichwort/alle' },
        h('span', { class: 'gross-icon' }, '🎯'),
        h('span', null, h('strong', null, `Heute dran: ${heute} ${heute === 1 ? 'Rede' : 'Reden'}`), h('small', null, 'Neue und wackelnde Reden aus dem ganzen Stück')),
        h('span', { class: 'pfeil' }, '▶'))
      : '',
    h('div', { class: 'karten' },
      h('a', { class: 'karte ganzes-stueck', href: '#/szene/alle' },
        h('span', { class: 'nr' }, 'Alles'),
        h('h2', null, '🎭 Das ganze Stück'),
        h('div', { class: 'meta' }, h('span', null, `🤖 ${g.reden} Reden`), h('span', null, `⭐ ${g.sterne}/${g.maxSterne}`)),
        h('div', { class: 'balken' }, h('span', { style: { width: `${g.prozent}%` } }))),
      szenen().map(szenenKarte)),
  );
}
