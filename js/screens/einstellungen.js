// Allgemeine Einstellungen (wandert in Etappe 4 in den Elternbereich).

import { h, kopfzeile, schalter } from '../ui.js';
import { einstellungen, setzeEinstellungen } from '../store.js';
import { hoere, sttVerfuegbar, FEHLERTEXT } from '../recognition.js';

export function render(main) {
  const e = einstellungen();
  let laufend = null;

  const sprache = h('select', { 'aria-label': 'Sprache der Spracherkennung' },
    h('option', { value: 'de-DE' }, '🇩🇪 Deutsch (Deutschland)'),
    h('option', { value: 'de-AT' }, '🇦🇹 Deutsch (Österreich)'));
  sprache.value = e.sprache;
  sprache.addEventListener('change', () => setzeEinstellungen({ sprache: sprache.value }));

  const testAusgabe = h('div', { class: 'mikrotest' });
  const testKnopf = h('button', { class: 'btn neon', type: 'button' }, '🎤 Mikrofon testen');
  testKnopf.addEventListener('click', async () => {
    if (laufend) { laufend.fertig(); return; }
    testAusgabe.textContent = 'Sprich etwas … 👂';
    testKnopf.textContent = '⏹ Fertig';
    laufend = hoere({
      lang: einstellungen().sprache,
      pauseMs: einstellungen().pauseMs,
      onText: (t) => { testAusgabe.textContent = `„${t}“`; },
    });
    try {
      const text = await laufend.ergebnis;
      testAusgabe.textContent = text ? `✅ Erkannt: „${text}“` : '🤔 Nichts gehört.';
    } catch (err) {
      testAusgabe.textContent = `⚠️ ${FEHLERTEXT[err.code] || err.message}`;
    } finally {
      laufend = null;
      testKnopf.textContent = '🎤 Mikrofon testen';
    }
  });

  const schwelleWert = h('output', null, `${e.schwelle} %`);
  const schwelle = h('input', { type: 'range', min: 60, max: 95, step: 5, 'aria-label': 'Ab wann sitzt eine Rede' });
  schwelle.value = e.schwelle;
  schwelle.addEventListener('input', () => {
    schwelleWert.textContent = `${schwelle.value} %`;
    setzeEinstellungen({ schwelle: +schwelle.value });
  });

  main.append(
    kopfzeile('⚙️ Einstellungen', '#/eltern'),
    h('section', { class: 'bereich' },
      h('h2', null, '🎯 Training'),
      h('div', { class: 'feld' },
        h('label', null, 'Eine Rede „sitzt“ ab', h('small', null, 'So viel Prozent der Wörter müssen stimmen')),
        h('div', { class: 'regler', style: { gridTemplateColumns: '1fr 60px', minWidth: '240px' } }, schwelle, schwelleWert)),
      h('div', { class: 'feld' },
        h('label', null, 'Stichwort als Text zeigen', h('small', null, 'Aus = nur hören, wie auf der Bühne')),
        schalter(e.stichwortZeigen, (v) => setzeEinstellungen({ stichwortZeigen: v }), 'Stichwort als Text zeigen')),
      h('div', { class: 'feld' },
        h('label', null, 'Roboter-Töne', h('small', null, 'Piepen bei Erfolg')),
        schalter(e.toene, (v) => setzeEinstellungen({ toene: v }), 'Roboter-Töne'))),
    h('section', { class: 'bereich' },
      h('h2', null, '🔊 Vorlesen'),
      h('div', { class: 'feld' },
        h('label', null, 'Stimmen der Rollen', h('small', null, 'Stimme, Tonhöhe und Tempo pro Rolle')),
        h('a', { class: 'btn gold', href: '#/stimmen' }, 'Öffnen')),
      h('div', { class: 'feld' },
        h('label', null, 'Regieanweisungen vorlesen', h('small', null, 'Im Kennenlernen-Modus')),
        schalter(e.regieVorlesen, (v) => setzeEinstellungen({ regieVorlesen: v }), 'Regieanweisungen vorlesen'))),
    h('section', { class: 'bereich' },
      h('h2', null, '🎤 Zuhören'),
      !sttVerfuegbar()
        ? h('div', { class: 'hinweisbox warnung' }, '⚠️ Dieser Browser hat keine Spracherkennung. Die App funktioniert trotzdem – dann tippst du auf „Weiter“.')
        : null,
      h('div', { class: 'feld' },
        h('label', null, 'Sprache der Erkennung'),
        sprache),
      h('div', { class: 'feld' },
        h('label', null, 'Beim Kennenlernen zuhören', h('small', null, 'Geht automatisch weiter, wenn Kaypro fertig gesprochen hat')),
        schalter(e.mikroImKennenlernen, (v) => setzeEinstellungen({ mikroImKennenlernen: v }), 'Beim Kennenlernen zuhören')),
      sttVerfuegbar() ? h('div', { class: 'feld' }, testKnopf, h('a', { class: 'btn', href: '#/setup' }, '🛠️ Ausführliche Einrichtung')) : null,
      testAusgabe),
  );
  return () => laufend?.fertig();
}
