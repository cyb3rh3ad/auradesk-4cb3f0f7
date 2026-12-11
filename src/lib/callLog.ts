// A finished call leaves one entry in the conversation, stored as a message with this content,
// so missed and past calls stay visible in the chat. Shared by the call provider, the chat and tests.

export type CallOutcome = 'completed' | 'missed' | 'declined';

export interface CallLog {
  isVideo: boolean;
  outcome: CallOutcome;
  /** Length of an answered call in seconds; 0 otherwise. */
  seconds: number;
}

const CALL_LOG_REGEX = /^\[call:(voice|video):(completed|missed|declined):(\d+)\]$/;

export const encodeCallLog = (log: CallLog) =>
  `[call:${log.isVideo ? 'video' : 'voice'}:${log.outcome}:${Math.max(0, Math.round(log.seconds))}]`;

export const parseCallLog = (content: string | null | undefined): CallLog | null => {
  const match = (content ?? '').match(CALL_LOG_REGEX);
  if (!match) return null;
  return { isVideo: match[1] === 'video', outcome: match[2] as CallOutcome, seconds: parseInt(match[3], 10) };
};

/** How a call ended, from the caller's side: answered wins over declined, anything else is missed. */
export const callOutcome = (state: { answered: boolean; declined?: boolean }): CallOutcome =>
  state.answered ? 'completed' : state.declined ? 'declined' : 'missed';

/** Seconds between answer and hang-up; 0 when the call was never answered. */
export const callSeconds = (answeredAt: number | null, endedAt: number) =>
  answeredAt ? Math.max(0, Math.round((endedAt - answeredAt) / 1000)) : 0;

export const formatCallDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

/** A call the viewer did not pick up: only the person who was called sees it as missed. */
export const isMissedCall = (log: CallLog, fromViewer: boolean) => log.outcome === 'missed' && !fromViewer;

/** The line shown in the chat and the chat list. `fromViewer` is true for the person who placed the call. */
export const callLogText = (log: CallLog, fromViewer: boolean) => {
  const kind = log.isVideo ? 'video call' : 'voice call';
  const Kind = kind[0].toUpperCase() + kind.slice(1);
  if (log.outcome === 'completed') return `${Kind} · ${formatCallDuration(log.seconds)}`;
  if (log.outcome === 'declined') return fromViewer ? `${Kind} · Declined` : `Declined ${kind}`;
  return fromViewer ? `${Kind} · No answer` : `Missed ${kind}`;
};
