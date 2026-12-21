// Kleine DOM-Helfer ohne Framework.

export function h(tag, attrs, ...kinder) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const k of kinder.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer = null;
export function toast(text, ms = 2800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('zeigen');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('zeigen'), ms);
}

/** Wartet ms Millisekunden, bricht bei signal.abort sofort ab. */
export function warte(ms, signal) {
  return new Promise((res) => {
    if (signal?.aborted) return res();
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true });
  });
}

/** Kopfzeile mit Zurück-Knopf. */
export function kopfzeile(titel, zurueck = '#/', ...rechts) {
  return h('header', { class: 'kopf' },
    h('a', { class: 'icon-btn', href: zurueck, 'aria-label': 'Zurück' }, '⬅'),
    h('h1', null, titel),
    rechts.length ? h('div', { class: 'rechts' }, rechts) : null,
  );
}

/** Stabile Farbe (Farbton) pro Rolle. */
const FARBEN = {
  'Z.E.N.T.R.A.L.E.': 190, 'Frau von Reichenau': 320, 'Herr von Reichenau': 220,
  'Herr & Frau von Reichenau': 270, 'Aria': 340, 'Kaspira': 140, 'Kaspira & Aria': 30,
  'Josef': 100, 'Maria': 50, 'Oma Grete': 15, 'Tablet-Stimme': 175, 'Chef-Robo-Cop': 0, 'Robo-Cop 2': 250,
};
export function rollenFarbe(rolle) {
  if (rolle in FARBEN) return FARBEN[rolle];
  let x = 0;
  for (const c of rolle) x = (x * 31 + c.charCodeAt(0)) % 360;
  return x;
}

/** Figur-Emoji pro Rolle (für die Generalprobe). */
const EMOJI = {
  'Kaypro': '🤖', 'Z.E.N.T.R.A.L.E.': '🛰️', 'Frau von Reichenau': '👩‍💼', 'Herr von Reichenau': '👨‍💼',
  'Herr & Frau von Reichenau': '👩‍💼👨‍💼', 'Aria': '👧', 'Kaspira': '👱‍♀️', 'Kaspira & Aria': '👱‍♀️👧',
  'Josef': '🧒', 'Maria': '👧', 'Oma Grete': '👵', 'Tablet-Stimme': '📱', 'Chef-Robo-Cop': '🚨', 'Robo-Cop 2': '👮',
};
export const rollenEmoji = (rolle) => EMOJI[rolle] || '🎭';

/** Text als HTML, Betonungen (im Drehbuch unterstrichen) als <mark>. */
export function textMitBetonung(e) {
  const text = e.text || '';
  const bereiche = [];
  for (const b of e.betonung || []) {
    const pos = text.indexOf(b);
    if (pos >= 0) bereiche.push([pos, pos + b.length]);
  }
  bereiche.sort((a, b) => a[0] - b[0]);
  let html = '';
  let i = 0;
  for (const [von, bis] of bereiche) {
    if (von < i) continue; // überlappend
    html += esc(text.slice(i, von)) + '<mark>' + esc(text.slice(von, bis)) + '</mark>';
    i = bis;
  }
  return html + esc(text.slice(i));
}

/** Bildschirm wach halten (Tablet), gibt eine Freigabe-Funktion zurück. */
export function wachHalten() {
  let lock = null;
  let aktiv = true;
  const holen = async () => {
    try {
      if (aktiv && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        lock = await navigator.wakeLock.request('screen');
      }
    } catch { /* egal */ }
  };
  const sicht = () => { if (document.visibilityState === 'visible') holen(); };
  document.addEventListener('visibilitychange', sicht);
  holen();
  return () => {
    aktiv = false;
    document.removeEventListener('visibilitychange', sicht);
    lock?.release().catch(() => {});
  };
}

/** Datei herunterladen. */
export function speichereDatei(name, inhalt, mime = 'application/json') {
  const blob = inhalt instanceof Blob ? inhalt : new Blob([inhalt], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Datei auswählen lassen. */
export function waehleDatei(accept = '.json,application/json') {
  return new Promise((res) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', () => { res(input.files?.[0] || null); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

/** Schalter (Checkbox im iOS-Stil). */
export function schalter(an, onChange, label) {
  const input = h('input', { type: 'checkbox', 'aria-label': label });
  input.checked = !!an;
  input.addEventListener('change', () => onChange(input.checked));
  return h('span', { class: 'schalter' }, input, h('span'));
}
