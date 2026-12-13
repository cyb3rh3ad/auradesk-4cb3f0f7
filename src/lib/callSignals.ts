// Ringing rules for one-to-one and group calls, shared by the call provider and its tests.

export type CallSignalType = 'invitation' | 'cancelled' | 'accepted' | 'declined' | 'ended';

export interface CallSignal {
  type: CallSignalType;
  /** The call's key: a conversation id, or `team:<team id>` for a team call. */
  conversationId: string;
  /** Media room to join; defaults to the conversation's room. */
  roomName?: string;
  fromUserId: string;
  /** Identifies the tab or device that sent it, so a person's other devices can react. */
  deviceId: string;
  callerName?: string;
  callerAvatar?: string | null;
  conversationName?: string;
  isVideo?: boolean;
  isGroup?: boolean;
  memberIds?: string[];
}

export const DEVICE_ID: string =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** The caller re-sends the invitation this often while ringing. */
export const RING_INTERVAL_MS = 3000;
/** Ringing stops after this many rings (about 36 seconds). */
export const MAX_RINGS = 12;
/** An incoming call disappears when no ring has arrived for this long. */
export const INVITE_STALE_MS = RING_INTERVAL_MS * 3;
/** After "Answer" on a notification, the app waits this long for the call to ring before saying it has ended. */
export const ANSWER_WAIT_MS = RING_INTERVAL_MS * 3;

export const callUserTopic = (userId: string) => `call-user:${userId}`;

/** Hanging up ends a one-to-one call for both people; in a group the others keep talking. */
export const shouldEndForEveryone = (isGroup: boolean) => !isGroup;

/** Team calls ring through the same signals, keyed by team instead of conversation. */
export const teamCallKey = (teamId: string) => `team:${teamId}`;

/** A help session rings through the same signals, keyed by the help request. */
const HELP_PREFIX = 'help:';
export const helpCallKey = (requestId: string) => `${HELP_PREFIX}${requestId}`;
/** The help request a call belongs to, or null for an ordinary call. */
export const helpRequestId = (callKey: string | null | undefined) =>
  callKey?.startsWith(HELP_PREFIX) ? callKey.slice(HELP_PREFIX.length) : null;
export const helpRoomName = (requestId: string) => `help-${requestId}`;
/** In a help session the person who asked shows their screen and the helper watches it. */
export const helpScreenRole = (call: { conversationId: string; isCaller: boolean }): 'share' | 'view' | undefined =>
  helpRequestId(call.conversationId) ? (call.isCaller ? 'view' : 'share') : undefined;

/** The media room a call uses: its own room when given, otherwise the conversation's. */
export const callRoomName = (call: { conversationId: string; roomName?: string }) =>
  call.roomName ?? `call-${call.conversationId}`;
