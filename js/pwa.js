// PWA: Service Worker registrieren und den Installations-Dialog merken.

let installEvent = null;
const beobachter = new Set();

export function initPwa() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e));
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    beobachter.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => { installEvent = null; beobachter.forEach((f) => f()); });
}

export const kannInstallieren = () => !!installEvent;
export const istInstalliert = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export function beiInstallAenderung(f) {
  beobachter.add(f);
  return () => beobachter.delete(f);
}

export async function installieren() {
  if (!installEvent) return false;
  installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  beobachter.forEach((f) => f());
  return outcome === 'accepted';
}
