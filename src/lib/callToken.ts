// Fetching the pass that lets someone into a call's media room is the slowest step of joining.
// It is fetched ahead of time (while the phone rings, or when the call button is pointed at),
// so that answering or calling connects straight away.

export interface CallTokenResult {
  token?: string;
  url?: string;
  /** HTTP status when the request was refused or failed. */
  status?: number;
  error?: string;
}

/** A pass fetched ahead of time is used only this long; after that a new one is fetched. */
export const PREFETCH_FRESH_MS = 60_000;

type Fetcher = (roomName: string, participantName: string) => Promise<CallTokenResult>;

export const createCallTokenCache = (fetcher: Fetcher, now: () => number = Date.now) => {
  const ready = new Map<string, { at: number; result: Promise<CallTokenResult> }>();
  const isFresh = (roomName: string) => {
    const entry = ready.get(roomName);
    return !!entry && now() - entry.at < PREFETCH_FRESH_MS;
  };

  return {
    /** Starts fetching ahead of time; does nothing while a fresh one is already waiting. */
    prefetch(roomName: string, participantName: string) {
      if (isFresh(roomName)) return;
      const result = fetcher(roomName, participantName).catch((e): CallTokenResult => ({ error: String(e?.message ?? e) }));
      ready.set(roomName, { at: now(), result });
    },
    /** Uses the one fetched ahead when it is fresh and good; each is used once, so a rejoin gets a new one. */
    async take(roomName: string, participantName: string): Promise<CallTokenResult> {
      const entry = ready.get(roomName);
      const fresh = isFresh(roomName);
      ready.delete(roomName);
      if (entry && fresh) {
        const result = await entry.result;
        if (result.token && result.url) return result;
      }
      return fetcher(roomName, participantName);
    },
  };
};
