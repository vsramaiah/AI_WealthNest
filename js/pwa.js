let installPrompt = null;
let waitingWorker = null;
let updateInProgress = false;

// Remove notices left behind by older PWA prompt implementations.
document.getElementById('install-notice')?.remove();
document.getElementById('update-notice')?.remove();

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
});
window.addEventListener('appinstalled', () => { installPrompt = null; });
window.addEventListener('wealthnest:install', async () => {
  if (installPrompt) {
    const prompt = installPrompt; installPrompt = null;
    await prompt.prompt();
    return;
  }
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  alert(installed ? 'WealthNest is already installed on this device.' : 'To install WealthNest, open your browser menu and choose Install app or Add to Home Screen.');
});
window.addEventListener('wealthnest:apply-update', () => {
  if (!waitingWorker) return;
  updateInProgress = true;
  waitingWorker.postMessage('SKIP_WAITING');
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateInProgress) window.location.reload();
  });
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./service-worker.mjs',{updateViaCache:'none'});
      await registration.update();
      function offerUpdate() {
        if (!registration.waiting || !navigator.serviceWorker.controller) return;
        waitingWorker = registration.waiting;
        window.dispatchEvent(new Event('wealthnest:update-ready'));
      }
      offerUpdate();
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate();
        });
      });
    } catch (error) { console.warn('Offline support could not be registered.', error); }
  });
}
