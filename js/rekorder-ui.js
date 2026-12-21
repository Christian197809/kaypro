// Aufnahme-Leiste: 🎙️ Aufnehmen/⏹ Stopp · ▶ Anhören · 🗑️ Löschen – für eine Rede.

import { h, toast } from './ui.js';
import {
  hatAufnahme, starteAufnahme, speichereAufnahme, loescheAufnahme, spieleAufnahme, spieleBlob, stoppeWiedergabe,
  aufnahmeMoeglich,
} from './aufnahmen.js';
import { stopSprache } from './speech.js';

let aktiv = null; // es nimmt immer nur eine Leiste gleichzeitig auf

/** Laufende Aufnahme verwerfen (z. B. beim Seitenwechsel). */
export function brichAufnahmeAb() {
  aktiv?.abbrechen();
  aktiv = null;
}

export function aufnahmeLeiste({ typ, id, extra = {}, nachAufnahme, gross = false }) {
  const recBtn = h('button', { class: `btn rec${gross ? ' gross' : ''}`, type: 'button' });
  const playBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Aufnahme anhören' }, '▶');
  const delBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Aufnahme löschen' }, '🗑️');
  const el = h('div', { class: 'rec-leiste' }, recBtn, playBtn, delBtn);
  let laufend = null;
  let uhr = null;

  function aktualisiere() {
    const hat = hatAufnahme(typ, id);
    playBtn.disabled = !hat || !!laufend;
    delBtn.disabled = !hat || !!laufend;
    recBtn.classList.toggle('nimmt-auf', !!laufend);
    if (!laufend) recBtn.textContent = hat ? '🎙️ Neu' : '🎙️ Aufnehmen';
    el.classList.toggle('hat', hat);
  }

  async function stoppen(speichern = true) {
    if (!laufend) return;
    const l = laufend;
    laufend = null;
    clearInterval(uhr);
    if (aktiv?.leiste === el) aktiv = null;
    if (!speichern) { l.abbrechen(); aktualisiere(); return; }
    const { blob, dauer } = await l.stop();
    if (dauer < 500 || !blob.size) { toast('Das war zu kurz 🙂'); aktualisiere(); return; }
    await speichereAufnahme(typ, id, blob, { ...extra, dauer });
    aktualisiere();
    nachAufnahme?.();
    spieleBlob(blob); // gleich zum Anhören
  }

  recBtn.addEventListener('click', async () => {
    if (laufend) { stoppen(true); return; }
    if (!aufnahmeMoeglich()) { toast('Aufnehmen geht in diesem Browser nicht.'); return; }
    aktiv?.abbrechen();
    stopSprache();
    stoppeWiedergabe();
    try {
      laufend = await starteAufnahme();
    } catch {
      toast('🎤 Mikrofon ist nicht erlaubt. Bitte im Browser erlauben.', 4500);
      return;
    }
    aktiv = { leiste: el, abbrechen: () => stoppen(false) };
    const beginn = Date.now();
    const zeige = () => { recBtn.textContent = `⏹ Stopp  ${Math.floor((Date.now() - beginn) / 1000)} s`; };
    zeige();
    uhr = setInterval(zeige, 250);
    aktualisiere();
  });
  playBtn.addEventListener('click', () => { stopSprache(); spieleAufnahme(typ, id); });
  delBtn.addEventListener('click', async () => {
    if (!confirm('Diese Aufnahme löschen?')) return;
    await loescheAufnahme(typ, id);
    aktualisiere();
    nachAufnahme?.();
  });

  aktualisiere();
  return { el, aktualisiere };
}
