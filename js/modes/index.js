// Liste der Lernmodi. Noch nicht gebaute Modi haben kein `start`.

import * as kennenlernen from './kennenlernen.js';
import * as training from './training.js';
import * as generalprobe from './generalprobe.js';
import * as hoeren from './hoeren.js';

export const MODI = {
  kennenlernen: { titel: 'Kennenlernen', icon: '👀', info: 'Zuhören und mitlesen', start: kennenlernen.start },
  stichwort:    { titel: 'Stichwort', icon: '🎯', info: 'Auf dein Stichwort antworten', start: (m, id) => training.start(m, id, 'stichwort') },
  lueckentext:  { titel: 'Lückentext', icon: '🧩', info: 'Der Text verschwindet langsam', start: (m, id) => training.start(m, id, 'luecke') },
  generalprobe: { titel: 'Generalprobe', icon: '🎭', info: 'Ohne Text, wie auf der Bühne', start: generalprobe.start },
  hoeren:       { titel: 'Ich höre mich', icon: '🎙️', info: 'Aufnehmen und anhören', start: hoeren.start },
};
