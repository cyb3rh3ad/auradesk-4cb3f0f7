import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ANSWER_PARAM, notificationPath, pathFromOpenHash } from '@/lib/notificationRoutes';

const CHAT = '11111111-1111-1111-1111-111111111111';

describe('where a tapped notification goes', () => {
  it('opens the chat a message came from', () => {
    expect(notificationPath({ type: 'message', conversationId: CHAT })).toBe(`/chat?conversation=${CHAT}`);
  });

  it('opens the chat for a call, and asks to join only when Answer was tapped', () => {
    expect(notificationPath({ type: 'call', conversationId: CHAT })).toBe(`/chat?conversation=${CHAT}`);
    expect(notificationPath({ type: 'call', conversationId: CHAT }, 'accept')).toBe(
      `/chat?conversation=${CHAT}&${ANSWER_PARAM}=${CHAT}`,
    );
  });

  it('opens the team page for a team call', () => {
    expect(notificationPath({ type: 'call', conversationId: 'team:abc' })).toBe('/teams?team=abc');
    expect(notificationPath({ type: 'call', conversationId: 'team:abc' }, 'accept')).toBe(
      `/teams?team=abc&${ANSWER_PARAM}=team%3Aabc`,
    );
  });

  it('opens Home for a help session, joining it on Answer', () => {
    expect(notificationPath({ type: 'call', conversationId: 'help:abc' })).toBe('/dashboard');
    expect(notificationPath({ type: 'call', conversationId: 'help:abc' }, 'accept')).toBe(
      `/dashboard?${ANSWER_PARAM}=help%3Aabc`,
    );
  });

  it('opens meetings, teams and Home for the rest', () => {
    expect(notificationPath({ type: 'meeting', meetingId: 'm1' })).toBe('/meetings?room=m1');
    expect(notificationPath({ type: 'team' })).toBe('/teams');
    expect(notificationPath({ type: 'friend_request' })).toBe('/dashboard');
    expect(notificationPath({ type: 'message' })).toBe('/dashboard');
    expect(notificationPath(null)).toBe('/dashboard');
  });
});

describe('browser notifications use the same destinations', () => {
  // Runs the real service worker file with stand-ins for the browser.
  function tap(data: Record<string, unknown>, action: string, appOpen: boolean) {
    const handlers: Record<string, (event: any) => void> = {};
    const posted: any[] = [];
    const opened: string[] = [];
    const self = { addEventListener: (name: string, fn: (event: any) => void) => { handlers[name] = fn; }, registration: {} };
    const client = { focus: () => Promise.resolve(), postMessage: (m: any) => posted.push(m) };
    const clients = {
      matchAll: () => Promise.resolve(appOpen ? [client] : []),
      openWindow: (url: string) => { opened.push(url); return Promise.resolve(); },
    };
    new Function('self', 'clients', 'console', readFileSync('public/push-handler.js', 'utf8'))(self, clients, { log() {} });
    let done: Promise<unknown> = Promise.resolve();
    handlers.notificationclick({ action, notification: { data, close() {} }, waitUntil: (p: Promise<unknown>) => { done = p; } });
    return done.then(() => ({ posted, opened }));
  }

  const call = { type: 'call', conversationId: CHAT };

  it('opens a closed app at the address the app maps to the same screen', async () => {
    const { opened } = await tap(call, 'accept', false);
    expect(opened).toHaveLength(1);
    expect(pathFromOpenHash(opened[0].slice(1))).toBe(notificationPath(call, 'accept'));

    const message = await tap({ type: 'message', conversationId: CHAT }, '', false);
    expect(pathFromOpenHash(message.opened[0].slice(1))).toBe(`/chat?conversation=${CHAT}`);
  });

  it('tells an open app what was tapped instead of opening a second one', async () => {
    const { posted, opened } = await tap(call, 'accept', true);
    expect(opened).toEqual([]);
    expect(posted).toEqual([{ type: 'notification-open', data: call, action: 'accept' }]);
  });

  it('does nothing but close the notice on Ignore', async () => {
    const { posted, opened } = await tap(call, 'decline', false);
    expect(posted).toEqual([]);
    expect(opened).toEqual([]);
  });
});
