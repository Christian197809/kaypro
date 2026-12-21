// Einstellungsseite „Stimmen“: pro Rolle Stimme, Tonhöhe, Tempo, Lautstärke.

import { h, kopfzeile, toast, rollenFarbe, speichereDatei, waehleDatei, schalter } from '../ui.js';
import { fremdeRollen, beispielSatz, redenVon } from '../data.js';
import { anzahlAufnahmen, stoppeWiedergabe } from '../aufnahmen.js';
import { profiVerfuegbar, profiAnzahl, profiRollen, profiStand, offlineStand, ladeOffline, hatProfi, spieleProfi } from '../profi.js';
import { deutscheStimmen, findeStimme, beiStimmenAenderung, stopSprache, ttsVerfuegbar } from '../speech.js';
import {
  rollenConfig, setzeRolle, ersteAusGruppe, verteileStimmen, sprecheAls, exportDaten, importDaten, setzeQuelle, quelleVon, effektiv,
} from '../voices.js';

function regler(titel, min, max, step, wert, format, onInput) {
  const out = h('output', null, format(wert));
  const input = h('input', { type: 'range', min, max, step, 'aria-label': titel });
  input.value = wert;
  input.addEventListener('input', () => { out.textContent = format(+input.value); onInput(+input.value); });
  return h('label', { class: 'regler' }, h('span', null, titel), input, out);
}

const prozent = (v) => `${Math.round(v * 100)}%`;
const faktor = (v) => `${v.toFixed(2)}`;

function stimmKarte(rolle) {
  const cfg = rollenConfig()[rolle] || { pitch: 1, rate: 1, volume: 1 };
  const erste = ersteAusGruppe(rolle);
  const satz = beispielSatz(rolle);
  const vs = deutscheStimmen();
  const vorhanden = findeStimme(cfg.voiceURI, cfg.voiceName);

  const select = h('select', { 'aria-label': `Stimme für ${rolle}` },
    h('option', { value: '' }, '(Standardstimme)'),
    vs.map((v) => h('option', { value: v.voiceURI }, `${v.name} · ${v.lang}${v.localService ? '' : ' ☁️'}`)));
  select.value = vorhanden ? vorhanden.voiceURI : '';
  select.addEventListener('change', () => {
    const v = vs.find((x) => x.voiceURI === select.value);
    setzeRolle(rolle, { voiceURI: v?.voiceURI || '', voiceName: v?.name || '' });
  });

  const gruppe = h('div', { class: 'regler-gruppe' },
    select,
    cfg.voiceURI && !vorhanden ? h('div', { class: 'fehlt' }, `⚠️ „${cfg.voiceName || 'Stimme'}“ gibt es auf diesem Gerät nicht.`) : null,
    regler('Tonhöhe', 0.5, 2, 0.05, cfg.pitch ?? 1, faktor, (v) => setzeRolle(rolle, { pitch: v })),
    regler('Tempo', 0.6, 1.4, 0.05, cfg.rate ?? 1, faktor, (v) => setzeRolle(rolle, { rate: v })),
    Object.assign(regler('Lautstärke', 0, 1, 0.05, cfg.volume ?? 1, prozent, (v) => setzeRolle(rolle, { volume: v })), { className: 'regler laut' }),
  );

  const karte = h('section', { class: `bereich stimm-karte${cfg.wie ? ' verknuepft' : ''}`, style: { '--farbe': rollenFarbe(rolle) } },
    h('h2', null, h('span', { class: 'punkt' }), rolle));

  if (erste) {
    const cb = h('input', { type: 'checkbox' });
    cb.checked = !!cfg.wie;
    cb.addEventListener('change', () => {
      setzeRolle(rolle, { wie: cb.checked ? erste : null });
      karte.classList.toggle('verknuepft', cb.checked);
    });
    karte.append(h('label', { class: 'checkzeile' }, cb, `🔗 Gleiche Stimme wie ${erste}`));
  }

  const reden = redenVon(rolle);
  const nAuf = anzahlAufnahmen('familie', reden.map((r) => r.id));
  const hatProfiRolle = profiRollen().has(rolle);
  const quellWahl = h('select', { 'aria-label': `Woher kommt die Stimme von ${rolle}?` },
    h('option', { value: 'computer' }, '🔊 Gerätestimme'),
    hatProfiRolle ? h('option', { value: 'profi' }, '✨ Profi-Stimme') : null,
    h('option', { value: 'aufnahme' }, `🎙️ Familien-Aufnahmen (${nAuf}/${reden.length})`));
  quellWahl.value = quelleVon(rolle);
  const quelleHinweis = h('small');
  const zeigeHinweis = () => {
    const q = quellWahl.value;
    quelleHinweis.textContent = q === 'aufnahme'
      ? `${nAuf} von ${reden.length} aufgenommen – der Rest kommt von der ${hatProfiRolle ? 'Profi-Stimme' : 'Gerätestimme'}.`
      : q === 'profi' ? 'Vorab erzeugte Azure-Stimme. Von den Reglern gilt nur die Lautstärke.' : 'Stimme, Tonhöhe und Tempo gelten für die Gerätestimme.';
    gruppe.classList.toggle('gedimmt', q !== 'computer' && !(q === 'aufnahme' && !hatProfiRolle));
  };
  quellWahl.addEventListener('change', () => { setzeQuelle(rolle, quellWahl.value); zeigeHinweis(); });
  const quelle = h('div', { class: 'feld quelle-feld' },
    h('label', null, 'Stimme kommt von', quelleHinweis),
    h('div', { class: 'werkzeuge', style: { marginBottom: 0 } },
      quellWahl,
      h('a', { class: 'btn', href: `#/aufnahmen/${encodeURIComponent(rolle)}`, title: 'Familien-Aufnahmen' }, '🎙️')));
  zeigeHinweis();

  // Probe: bei Profi-Stimme ein echter Satz der Rolle, sonst Gerätestimme
  const probe = () => {
    stopSprache();
    stoppeWiedergabe();
    const q = quelleVon(rolle);
    const mitProfi = q !== 'computer' && reden.find((r) => r.text === satz && hatProfi(r.id));
    if (mitProfi) spieleProfi(mitProfi.id, { volume: effektiv(rolle).volume ?? 1 });
    else sprecheAls(rolle, satz);
  };

  karte.append(
    gruppe,
    quelle,
    h('button', {
      class: 'btn neon',
      type: 'button',
      onclick: probe,
    }, '▶ Probe hören'),
    h('div', { class: 'probe-satz' }, `„${satz}“`),
  );
  return karte;
}

export function render(main) {
  const warnung = h('div');
  const profiBox = h('div');

  async function zeichneProfi() {
    if (!profiVerfuegbar()) {
      profiBox.replaceChildren(h('div', { class: 'hinweisbox' },
        '✨ Natürlicher klingt es mit Profi-Stimmen: einmal am Mac mit Azure erzeugen, dann sprechen alle Rollen damit – auch offline. Anleitung im README („Profi-Stimmen“).'));
      return;
    }
    const info = h('span');
    const knopf = h('button', { class: 'btn', type: 'button' }, '💾 Für offline laden');
    const zeige = ({ da, gesamt }) => {
      info.textContent = `✨ Profi-Stimmen: ${gesamt} Sätze${profiStand() ? ` (Stand ${new Date(profiStand()).toLocaleDateString('de-DE')})` : ''} · offline: ${da} von ${gesamt}`;
      knopf.hidden = da >= gesamt;
    };
    knopf.addEventListener('click', async () => {
      knopf.disabled = true;
      const r = await ladeOffline((da, gesamt) => zeige({ da, gesamt }));
      knopf.disabled = false;
      zeige(await offlineStand());
      if (r.fehler) toast(`${r.fehler} Dateien fehlen noch – später nochmal versuchen.`, 4000);
    });
    zeige({ da: 0, gesamt: profiAnzahl() });
    profiBox.replaceChildren(h('div', { class: 'hinweisbox profi-status' }, info, knopf));
    zeige(await offlineStand());
  }
  const liste = h('div', { class: 'stimmen-liste' });

  async function exportieren() {
    speichereDatei('buehne-frei-stimmen.json', JSON.stringify(exportDaten(), null, 2));
    toast('Stimmen gespeichert 💾');
  }

  async function importieren() {
    const datei = await waehleDatei();
    if (!datei) return;
    try {
      const { fehlend } = importDaten(JSON.parse(await datei.text()));
      zeichne();
      toast(fehlend.length
        ? `Übernommen! Bei ${fehlend.length} Rollen gibt es die Stimme hier nicht – dort läuft die Standardstimme.`
        : 'Stimmen übernommen ✅', 5000);
    } catch (e) {
      toast(e.message || 'Datei konnte nicht gelesen werden.', 4000);
    }
  }

  function zeichne() {
    const vs = deutscheStimmen();
    warnung.replaceChildren(
      !ttsVerfuegbar()
        ? h('div', { class: 'hinweisbox warnung' }, '⚠️ Dieser Browser kann nicht vorlesen. Bitte Chrome oder Edge verwenden.')
        : !vs.length
          ? h('div', { class: 'hinweisbox warnung' },
            h('strong', null, '⚠️ Keine deutsche Stimme gefunden. '),
            'Android: Einstellungen → System → Sprachen → Sprachausgabe (Text-in-Sprache) → Google-Sprachdienste → Sprachdaten installieren → Deutsch. ',
            'Windows: Einstellungen → Zeit und Sprache → Sprache → Deutsch → Optionen → Sprachausgabe. Danach die App neu laden.')
          : h('div', { class: 'hinweisbox' }, `🔊 ${vs.length} deutsche ${vs.length === 1 ? 'Stimme' : 'Stimmen'} auf diesem Gerät. ☁️ = braucht Internet.`),
    );
    liste.replaceChildren(...fremdeRollen().map(stimmKarte));
  }

  main.append(
    kopfzeile('🔊 Stimmen', '#/eltern'),
    profiBox,
    warnung,
    h('div', { class: 'werkzeuge' },
      h('button', {
        class: 'btn', type: 'button',
        onclick: () => {
          if (confirm('Alle Stimmen neu verteilen? Deine Änderungen gehen dabei verloren.')) { verteileStimmen(); zeichne(); toast('Neu verteilt 🎲'); }
        },
      }, '🎲 Neu verteilen'),
      h('button', { class: 'btn', type: 'button', onclick: exportieren }, '⬇️ Exportieren'),
      h('button', { class: 'btn', type: 'button', onclick: importieren }, '⬆️ Importieren')),
    liste,
  );
  zeichne();
  zeichneProfi();
  const abmelden = beiStimmenAenderung(zeichne);
  return () => { abmelden(); stopSprache(); stoppeWiedergabe(); };
}
