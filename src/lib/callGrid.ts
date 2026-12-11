// Lays call tiles out as equal squares that always fit the call window without scrolling.

export interface CallGrid {
  cols: number;
  rows: number;
  /** Side of each square tile in pixels. */
  size: number;
}

export const CALL_TILE_GAP = 12;
/** A lone tile in a huge window stops growing here. */
export const CALL_TILE_MAX = 520;

/** Picks the column count that gives the largest square tiles for the space available. */
export const callGrid = (count: number, width: number, height: number, gap = CALL_TILE_GAP, maxTile = CALL_TILE_MAX): CallGrid => {
  const n = Math.max(1, count);
  let best: CallGrid = { cols: 1, rows: n, size: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const size = Math.floor(Math.min((width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows));
    if (size > best.size) best = { cols, rows, size };
  }
  return { ...best, size: Math.max(0, Math.min(maxTile, best.size)) };
};
