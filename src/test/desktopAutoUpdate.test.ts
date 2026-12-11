import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { DESKTOP_UPDATE_INTERVAL_MS, startDesktopAutoUpdates } = require('../../electron/autoUpdate.cjs');

afterEach(() => vi.useRealTimers());

describe('Windows desktop automatic updates', () => {
  it('downloads Windows updates automatically and installs them on restart', async () => {
    vi.useFakeTimers();
    const updater = {
      checkForUpdatesAndNotify: vi.fn().mockResolvedValue(undefined),
    };
    const stop = startDesktopAutoUpdates(updater);

    expect(updater).toMatchObject({
      channel: 'windows',
      allowPrerelease: true,
      autoDownload: true,
      autoInstallOnAppQuit: true,
    });
    expect(updater.checkForUpdatesAndNotify).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(DESKTOP_UPDATE_INTERVAL_MS);
    expect(updater.checkForUpdatesAndNotify).toHaveBeenCalledTimes(2);
    stop();
  });

  it('ships the installer and update metadata together with a new version', () => {
    const builder = JSON.parse(readFileSync('electron-builder.json', 'utf8'));
    const workflow = readFileSync('.github/workflows/build-electron.yml', 'utf8');

    expect(builder.nsis.artifactName).toBe('AuraDesk-Setup.${ext}');
    expect(builder.publish).toMatchObject({ provider: 'github', owner: 'cyb3rh3ad', repo: 'auradesk-4cb3f0f7' });
    expect(workflow).toContain('npm version 1.0.${{ github.run_number }} --no-git-tag-version');
    expect(workflow).toContain('release/AuraDesk-Setup.exe.blockmap');
    expect(workflow).toContain('release/latest.yml');
  });
});
