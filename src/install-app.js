export function bindAppInstallation(options, dismissMenu) {
  const button = document.querySelector('#install-app');
  const hint = document.querySelector('#install-hint');
  const standalone = matchMedia('(display-mode: standalone)');
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let installEvent;
  let installed = false;

  const isInstalled = () => installed || standalone.matches || navigator.standalone === true;
  function updateMenu() {
    const canPrompt = !isInstalled() && Boolean(installEvent);
    if (!canPrompt && document.activeElement === button) dismissMenu();
    button.hidden = !canPrompt;
    hint.hidden = isInstalled() || canPrompt || !appleMobile || !window.isSecureContext;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    if (isInstalled()) return;
    event.preventDefault();
    installEvent = event;
    updateMenu();
  }, options);
  window.addEventListener('appinstalled', () => {
    installed = true;
    installEvent = undefined;
    updateMenu();
  }, options);
  standalone.addEventListener('change', updateMenu, options);
  button.addEventListener('click', () => {
    if (!installEvent || isInstalled()) return;
    const event = installEvent;
    installEvent = undefined;
    dismissMenu();
    updateMenu();
    event.prompt().catch((error) => console.warn('Could not show the app install prompt.', error));
  }, options);
  updateMenu();

  if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
    const worker = new URL(`${import.meta.env.BASE_URL}sw.js`, document.baseURI);
    navigator.serviceWorker.register(worker, { updateViaCache: 'none' })
      .catch((error) => console.warn('Could not register the game service worker.', error));
  }
}
