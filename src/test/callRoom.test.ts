import { describe, it, expect, vi } from 'vitest';
import { callGrid, CALL_TILE_GAP } from '@/lib/callGrid';
import { createCallTokenCache, PREFETCH_FRESH_MS } from '@/lib/callToken';

describe('call tiles', () => {
  it('are squares that never spill out of the call window', () => {
    for (const [w, h] of [[256, 150], [360, 640], [616, 360], [844, 300], [1376, 760]]) {
      for (let n = 1; n <= 12; n++) {
        const { cols, rows, size } = callGrid(n, w, h);
        expect(cols * rows).toBeGreaterThanOrEqual(n);
        expect(cols * size + CALL_TILE_GAP * (cols - 1)).toBeLessThanOrEqual(w);
        expect(rows * size + CALL_TILE_GAP * (rows - 1)).toBeLessThanOrEqual(h);
        expect(size).toBeGreaterThan(0);
      }
    }
  });

  it('puts two people side by side in a wide window and stacked on a phone', () => {
    expect(callGrid(2, 616, 360)).toEqual({ cols: 2, rows: 1, size: 302 });
    expect(callGrid(2, 360, 640)).toEqual({ cols: 1, rows: 2, size: 314 });
    expect(callGrid(4, 600, 600)).toMatchObject({ cols: 2, rows: 2 });
  });
});

describe('joining a call quickly', () => {
  const ok = { token: 't', url: 'wss://x' };

  it('uses the pass fetched while ringing instead of fetching again', async () => {
    const fetcher = vi.fn().mockResolvedValue(ok);
    const cache = createCallTokenCache(fetcher, () => 0);
    cache.prefetch('call-1', 'a');
    cache.prefetch('call-1', 'a'); // every further ring
    expect(await cache.take('call-1', 'a')).toEqual(ok);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('fetches a new one for a rejoin, when the early one is old, or when it failed', async () => {
    let t = 0;
    const fetcher = vi.fn().mockResolvedValue(ok);
    const cache = createCallTokenCache(fetcher, () => t);
    cache.prefetch('call-1', 'a');
    await cache.take('call-1', 'a');
    await cache.take('call-1', 'a');
    expect(fetcher).toHaveBeenCalledTimes(2);

    cache.prefetch('call-1', 'a');
    t = PREFETCH_FRESH_MS + 1;
    await cache.take('call-1', 'a');
    expect(fetcher).toHaveBeenCalledTimes(4);

    fetcher.mockRejectedValueOnce(new Error('offline'));
    cache.prefetch('call-2', 'a');
    expect(await cache.take('call-2', 'a')).toEqual(ok);
  });
});
