import { registerSW } from 'virtual:pwa-register';
import { isAppServiceWorker, shouldRegisterAppSW } from './pwaPolicy';

const UPDATE_CHECK_INTERVAL_MS = 60_000;

async function unregisterAppServiceWorkers(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => {
      const workers = [registration.active, registration.waiting, registration.installing];
      const isAppWorker = workers.some((worker) => worker && isAppServiceWorker(worker.scriptURL, window.location.origin));
      return isAppWorker ? registration.unregister() : Promise.resolve(false);
    }));
  } catch {
    // A blocked cleanup must never prevent the app from opening.
  }
}

/** The app's only service-worker registrar. */
export function startAppUpdates(): () => void {
  if (!('serviceWorker' in navigator)) return () => {};

  const allowed = shouldRegisterAppSW({
    hostname: window.location.hostname,
    href: window.location.href,
    protocol: window.location.protocol,
    isProduction: import.meta.env.PROD,
    isFramed: window.self !== window.top,
  });

  if (!allowed) {
    void unregisterAppServiceWorkers();
    return () => {};
  }

  let disposed = false;
  let registration: ServiceWorkerRegistration | undefined;

  const checkForUpdate = () => {
    if (disposed || !navigator.onLine || !registration) return;
    void registration.update().catch(() => {
      // Retry on the next launch, reconnect, or visible interval.
    });
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  };

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, currentRegistration) {
      registration = currentRegistration;
      checkForUpdate();
    },
    onRegisterError(error) {
      console.error('App update registration failed:', error);
    },
  });

  const interval = window.setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
  window.addEventListener('online', checkForUpdate);
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    disposed = true;
    window.clearInterval(interval);
    window.removeEventListener('online', checkForUpdate);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
