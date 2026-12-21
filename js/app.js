// Einstieg: Drehbuch laden, Stimmen und Aufnahmen vorbereiten, einfacher Hash-Router.

import { oeffneSchloss } from './schloss.js';
import { ladeStueck } from './data.js';
import { ladeStimmen, stopSprache } from './speech.js';
import { sicherstellenStimmen } from './voices.js';
import { initAufnahmen, stoppeWiedergabe } from './aufnahmen.js';
import { brichAufnahmeAb } from './rekorder-ui.js';
import { initPwa } from './pwa.js';
import { ladeProfi, ladeOffline, profiVerfuegbar } from './profi.js';
import { h } from './ui.js';
import * as startScreen from './screens/start.js';
import * as szeneScreen from './screens/szene.js';
import * as stimmenScreen from './screens/stimmen.js';
import * as einstellungenScreen from './screens/einstellungen.js';
import * as aufnahmenScreen from './screens/aufnahmen.js';
import * as elternScreen from './screens/eltern.js';
import * as setupScreen from './screens/setup.js';
import { MODI } from './modes/index.js';

const main = document.getElementById('app');
let aufraeumen = null;

// Seiten, die nur nach der Eltern-Rechenaufgabe aufgehen
const GESCHUETZT = [/^#\/setup$/, /^#\/einstellungen$/, /^#\/stimmen$/, /^#\/aufnahmen(\/.*)?$/];

function route() {
  try { aufraeumen?.(); } catch (e) { console.warn(e); }
  aufraeumen = null;
  stopSprache();
  stoppeWiedergabe();
  brichAufnahmeAb();
  main.replaceChildren();
  window.scrollTo(0, 0);

  const hash = location.hash || '#/';
  let m;
  let screen = 'start';

  if (GESCHUETZT.some((r) => r.test(hash)) && !elternScreen.entsperrt()) {
    screen = 'eltern';
    elternScreen.renderSperre(main, hash);
  } else if ((m = hash.match(/^#\/szene\/([\w-]+)$/))) {
    screen = 'szene';
    aufraeumen = szeneScreen.render(main, m[1]);
  } else if ((m = hash.match(/^#\/lernen\/(\w+)\/([\w-]+)$/))) {
    const modus = MODI[m[1]];
    if (!modus?.start) { location.replace('#/'); return; }
    screen = 'lernen';
    aufraeumen = modus.start(main, m[2]);
  } else if (hash === '#/stimmen') {
    screen = 'stimmen';
    aufraeumen = stimmenScreen.render(main);
  } else if (hash === '#/einstellungen') {
    screen = 'einstellungen';
    aufraeumen = einstellungenScreen.render(main);
  } else if ((m = hash.match(/^#\/aufnahmen(?:\/(.+))?$/))) {
    screen = 'aufnahmen';
    aufraeumen = aufnahmenScreen.render(main, m[1]);
  } else if (hash === '#/setup') {
    screen = 'setup';
    aufraeumen = setupScreen.render(main);
  } else if (hash === '#/eltern') {
    screen = 'eltern';
    aufraeumen = elternScreen.render(main);
  } else {
    aufraeumen = startScreen.render(main);
  }
  document.body.dataset.screen = screen;
}

async function init() {
  initPwa();
  await oeffneSchloss(main);
  try {
    await ladeStueck();
  } catch (e) {
    main.replaceChildren(h('div', { class: 'hinweisbox warnung', style: { marginTop: '20vh' } },
      h('strong', null, '⚠️ Das Drehbuch konnte nicht geladen werden. '),
      location.protocol === 'file:'
        ? 'Bitte die App über den Server starten (start-windows.bat bzw. „python3 serve.py“) und dann http://localhost:8080 öffnen.'
        : e.message));
    return;
  }
  await Promise.all([ladeStimmen(), initAufnahmen(), ladeProfi()]);
  sicherstellenStimmen();
  window.addEventListener('hashchange', route);
  route();
  // Profi-Stimmen still im Hintergrund für offline speichern
  if (profiVerfuegbar() && navigator.onLine) setTimeout(() => ladeOffline().catch(() => {}), 1500);
}

init();
