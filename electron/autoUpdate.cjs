const DESKTOP_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

function startDesktopAutoUpdates(autoUpdater) {
  // Separate Windows releases from Android releases in the same repository.
  autoUpdater.channel = 'windows';
  autoUpdater.allowPrerelease = true;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  const check = () => {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {
      // The next launch or interval retries automatically.
    });
  };

  check();
  const timer = setInterval(check, DESKTOP_UPDATE_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();

  return () => clearInterval(timer);
}

module.exports = { DESKTOP_UPDATE_INTERVAL_MS, startDesktopAutoUpdates };
