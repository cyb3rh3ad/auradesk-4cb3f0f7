// When a chat clears itself. The same rule runs in the database (`chat_message_expired`):
// an unsaved message goes once the chat's timer has passed since it was sent; saved ones stay.

export type ClearAfter = 24 | 72 | 168;

export interface ClearChoice {
  hours: ClearAfter | null;
  label: string;
  /** Shown beside the timer button; empty for Never. */
  short: string;
}

export const CLEAR_CHOICES: ClearChoice[] = [
  { hours: null, label: 'Never', short: '' },
  { hours: 24, label: 'After 24 hours', short: '24h' },
  { hours: 72, label: 'After 3 days', short: '3d' },
  { hours: 168, label: 'After 1 week', short: '1w' },
];

const SPANS: Record<ClearAfter, string> = { 24: '24 hours', 72: '3 days', 168: '1 week' };

export const clearChoice = (hours: number | null | undefined): ClearChoice =>
  CLEAR_CHOICES.find((c) => c.hours === hours) ?? CLEAR_CHOICES[0];

/** The line shown in a chat that clears itself; null when it never does. */
export const clearNotice = (hours: number | null | undefined): string | null => {
  const span = SPANS[clearChoice(hours).hours as ClearAfter];
  return span ? `Unsaved messages disappear ${span} after they are sent. Hold or right-click a message to save it in chat.` : null;
};

/** What a person agrees to before switching a timer on. */
export const clearWarning = (hours: ClearAfter): string =>
  `Messages and files that nobody saved disappear for everyone ${SPANS[hours]} after they were sent, including older ones already in this chat. They cannot be brought back. Anything saved in chat stays.`;

interface Clearable {
  created_at: string;
  saved_at?: string | null;
}

const expiresAt = (message: Clearable, hours: number) => new Date(message.created_at).getTime() + hours * 3_600_000;

export function isExpired(message: Clearable, hours: number | null | undefined, now: number): boolean {
  if (!hours || message.saved_at) return false;
  return expiresAt(message, hours) <= now;
}

/** Milliseconds until the next unsaved message runs out; null when none will. */
export function nextExpiryIn(messages: Clearable[], hours: number | null | undefined, now: number): number | null {
  if (!hours) return null;
  let soonest: number | null = null;
  for (const m of messages) {
    if (m.saved_at) continue;
    const at = expiresAt(m, hours);
    if (at > now && (soonest === null || at < soonest)) soonest = at;
  }
  return soonest === null ? null : soonest - now;
}
