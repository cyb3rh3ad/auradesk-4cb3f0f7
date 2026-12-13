// Where a tapped notification takes the user. The browser's service worker and the phone
// app both hand the notification's data here, so the same alert opens the same screen.

export type NotificationData = Record<string, unknown> | null | undefined;

/** Added to the address when "Answer" was tapped; holds the key of the call to join. */
export const ANSWER_PARAM = 'answer_call';
/** The address the service worker opens a closed app at; the app turns it into the real screen. */
export const OPEN_PATH = '/open';
/** Message the service worker posts to an app that is already open. */
export const OPEN_MESSAGE = 'notification-open';

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const TEAM_PREFIX = 'team:';
const HELP_PREFIX = 'help:';

/** The in-app path (hash route) for a notification; `action` is the button tapped, if any. */
export function notificationPath(data: NotificationData, action?: string | null): string {
  const type = text(data?.type);
  const conversation = text(data?.conversationId);

  if ((type === 'call' || type === 'message') && conversation) {
    // Team calls ring under `team:<id>` and belong on the team's page.
    // A help session has no chat of its own; it opens over Home.
    if (conversation.startsWith(HELP_PREFIX)) {
      return action === 'accept' ? `/dashboard?${ANSWER_PARAM}=${encodeURIComponent(conversation)}` : '/dashboard';
    }
    const base = conversation.startsWith(TEAM_PREFIX)
      ? `/teams?team=${encodeURIComponent(conversation.slice(TEAM_PREFIX.length))}`
      : `/chat?conversation=${encodeURIComponent(conversation)}`;
    return type === 'call' && action === 'accept'
      ? `${base}&${ANSWER_PARAM}=${encodeURIComponent(conversation)}`
      : base;
  }
  if (type === 'meeting' && text(data?.meetingId)) return `/meetings?room=${encodeURIComponent(text(data?.meetingId)!)}`;
  if (type === 'team') {
    const team = text(data?.teamId);
    return team ? `/teams?team=${encodeURIComponent(team)}` : '/teams';
  }
  return '/dashboard';
}

/** Reads the address the service worker opened the app at; null when it is any other address. */
export function pathFromOpenHash(hash: string): string | null {
  const route = hash.replace(/^#/, '');
  if (!route.startsWith(`${OPEN_PATH}?`)) return null;
  try {
    const raw = new URLSearchParams(route.slice(OPEN_PATH.length + 1)).get('n');
    const parsed = raw ? JSON.parse(raw) : null;
    return notificationPath(parsed?.data, parsed?.action);
  } catch {
    return '/dashboard';
  }
}
