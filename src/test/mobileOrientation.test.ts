import { describe, expect, it } from 'vitest';
import { enableAndroidRotation, enableIosRotation } from '../../scripts/configure-mobile-orientation.mjs';

describe('mobile rotation configuration', () => {
  it('allows Android phones and tablets to rotate in both directions', () => {
    const manifest = '<manifest><application><activity android:name=".MainActivity" android:screenOrientation="portrait" android:exported="true"></activity></application></manifest>';
    const updated = enableAndroidRotation(manifest);

    expect(updated).toContain('android:name=".MainActivity"');
    expect(updated).toContain('android:screenOrientation="fullUser"');
    expect(updated).not.toContain('android:screenOrientation="portrait"');
    expect(enableAndroidRotation(updated)).toBe(updated);
  });

  it('enables portrait and landscape for iPhone and iPad without disabling multitasking', () => {
    const plist = '<?xml version="1.0"?><plist><dict><key>UISupportedInterfaceOrientations</key><array><string>UIInterfaceOrientationPortrait</string></array></dict></plist>';
    const updated = enableIosRotation(plist);

    for (const key of ['UISupportedInterfaceOrientations', 'UISupportedInterfaceOrientations~ipad']) {
      const match = updated.match(new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`));
      expect(match?.[1]).toContain('UIInterfaceOrientationPortrait');
      expect(match?.[1]).toContain('UIInterfaceOrientationLandscapeLeft');
      expect(match?.[1]).toContain('UIInterfaceOrientationLandscapeRight');
    }
    expect(updated).not.toContain('UIRequiresFullScreen');
    expect(enableIosRotation(updated)).toBe(updated);
  });
});
