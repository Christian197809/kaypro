// Kleine Roboter-Töne mit WebAudio (keine Audiodateien nötig).

import { einstellungen } from './store.js';

let ctx = null;

function audio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const MELODIEN = {
  gut: [[880, 0.09], [1320, 0.12]],
  super: [[660, 0.08], [990, 0.08], [1320, 0.16]],
  hm: [[330, 0.14], [262, 0.18]],
  tipp: [[1046, 0.06]],
};

/** Applaus aus Rauschen: viele kurze, gefilterte Klatscher. */
export function applaus(dauer = 2.4) {
  if (!einstellungen().toene) return;
  try {
    const c = audio();
    const len = Math.floor(c.sampleRate * 0.05);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len / 6));
    const start = c.currentTime + 0.05;
    const anzahl = Math.floor(dauer * 45);
    for (let i = 0; i < anzahl; i++) {
      const t = start + Math.random() * dauer;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.7 + Math.random() * 0.6;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900 + Math.random() * 1800;
      const g = c.createGain();
      // leiser werdend zum Ende hin
      g.gain.value = 0.25 * (1 - ((t - start) / dauer) * 0.7);
      src.connect(f).connect(g).connect(c.destination);
      src.start(t);
    }
  } catch { /* kein Ton – egal */ }
}

/** Roboter-Piepen: 'gut' | 'super' | 'hm' | 'tipp' */
export function piep(art = 'gut') {
  if (!einstellungen().toene) return;
  try {
    const c = audio();
    let t = c.currentTime + 0.02;
    for (const [freq, dauer] of MELODIEN[art] || MELODIEN.gut) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + dauer + 0.02);
      t += dauer + 0.03;
    }
  } catch { /* kein Ton – egal */ }
}
