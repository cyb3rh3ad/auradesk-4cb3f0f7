import { describe, expect, it } from 'vitest';
import { isAppServiceWorker, shouldRegisterAppSW } from '@/lib/pwaPolicy';

const published = {
  hostname: 'auradesk.lovable.app',
  href: 'https://auradesk.lovable.app/#/dashboard',
  protocol: 'https:',
  isProduction: true,
  isFramed: false,
};

describe('automatic app update policy', () => {
  it('allows the published web and home-screen app to update itself', () => {
    expect(shouldRegisterAppSW(published)).toBe(true);
    expect(shouldRegisterAppSW({ ...published, hostname: 'workspace.example.com', href: 'https://workspace.example.com/' })).toBe(true);
  });

  it('never registers in development, previews, frames, or native file shells', () => {
    expect(shouldRegisterAppSW({ ...published, isProduction: false })).toBe(false);
    expect(shouldRegisterAppSW({ ...published, isFramed: true })).toBe(false);
    expect(shouldRegisterAppSW({ ...published, protocol: 'file:', href: 'file:///index.html' })).toBe(false);
    expect(shouldRegisterAppSW({ ...published, hostname: 'id-preview--fc4bd383-e19d-4e41-b174-125d10b92719.lovable.app' })).toBe(false);
    expect(shouldRegisterAppSW({ ...published, hostname: 'project--fc4bd383-e19d-4e41-b174-125d10b92719-dev.lovable.app' })).toBe(false);
  });

  it('keeps the manual update kill switch available', () => {
    expect(shouldRegisterAppSW({ ...published, href: 'https://auradesk.lovable.app/?sw=off#/dashboard' })).toBe(false);
  });

  it('only removes this app’s service worker, never messaging workers or other origins', () => {
    expect(isAppServiceWorker('https://auradesk.lovable.app/sw.js', 'https://auradesk.lovable.app')).toBe(true);
    expect(isAppServiceWorker('https://auradesk.lovable.app/firebase-messaging-sw.js', 'https://auradesk.lovable.app')).toBe(false);
    expect(isAppServiceWorker('https://elsewhere.example/sw.js', 'https://auradesk.lovable.app')).toBe(false);
  });
});
