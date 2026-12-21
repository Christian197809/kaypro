// Belohnungen – sparsam eingesetzt: nur wenn eine Szene fertig ist oder alles sitzt.

import { applaus, piep } from './sound.js';

const FARBEN = ['#ff4f6d', '#ffb23f', '#ffe94f', '#4fff8a', '#3df2ff', '#8a6bff', '#ff4fd8', '#f6c453'];

export function konfetti(anzahl = 90) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'konfetti';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < anzahl; i++) {
    const s = document.createElement('span');
    const gross = 6 + Math.random() * 8;
    s.style.cssText = [
      `left:${Math.random() * 100}vw`,
      `width:${gross}px`,
      `height:${gross * (0.4 + Math.random())}px`,
      `background:${FARBEN[i % FARBEN.length]}`,
      `--dx:${(Math.random() - 0.5) * 30}vw`,
      `--dreh:${(Math.random() - 0.5) * 1440}deg`,
      `animation-duration:${2.2 + Math.random() * 1.8}s`,
      `animation-delay:${Math.random() * 0.5}s`,
    ].join(';');
    box.append(s);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 5000);
}

/** Großer Moment: Szene geschafft. */
export function feiern({ gross = true } = {}) {
  applaus(gross ? 2.6 : 1.6);
  if (gross) konfetti();
  else piep('super');
}
