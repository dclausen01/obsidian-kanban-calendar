/**
 * Side-by-side placement for overlapping time blocks in the week grid.
 *
 * Blocks that share a slot are packed into columns so none of them hides
 * another — the reason the week view can finally show "Konferenz 14–16" and
 * "Korrektur 15–17" as two visible things rather than one on top of the other.
 */

export interface TimeBlock {
  /** Minutes since midnight. */
  startMin: number;
  /** Minutes since midnight, exclusive. Always greater than `startMin`. */
  endMin: number;
}

export interface Placement {
  /** Zero-based column inside the overlapping cluster. */
  column: number;
  /** How many columns the cluster needs, i.e. the block's width divisor. */
  columnCount: number;
}

/**
 * Places every block, returning results in the same order as the input.
 *
 * A "cluster" is a run of blocks connected by overlap. Column counts are
 * computed per cluster, so one busy morning does not squeeze the whole day.
 */
export function layoutBlocks(blocks: readonly TimeBlock[]): Placement[] {
  const placements: Placement[] = blocks.map(() => ({ column: 0, columnCount: 1 }));

  const order = blocks
    .map((block, index) => ({ block, index }))
    .sort((a, b) => a.block.startMin - b.block.startMin || a.block.endMin - b.block.endMin);

  /** End time per column for the cluster being built. */
  let columnEnds: number[] = [];
  let cluster: number[] = [];

  const flush = (): void => {
    for (const index of cluster) placements[index].columnCount = columnEnds.length || 1;
    cluster = [];
    columnEnds = [];
  };

  for (const { block, index } of order) {
    const clusterEnd = columnEnds.length ? Math.max(...columnEnds) : -1;
    if (cluster.length && block.startMin >= clusterEnd) flush();

    let column = columnEnds.findIndex((end) => end <= block.startMin);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(block.endMin);
    } else {
      columnEnds[column] = block.endMin;
    }

    placements[index].column = column;
    cluster.push(index);
  }
  flush();

  return placements;
}

/** Smallest window that contains every block, snapped to whole hours. */
export function spanningHours(
  blocks: readonly TimeBlock[],
  defaultFrom: number,
  defaultTo: number
): { fromHour: number; toHour: number } {
  let fromHour = defaultFrom;
  let toHour = defaultTo;

  for (const block of blocks) {
    fromHour = Math.min(fromHour, Math.floor(block.startMin / 60));
    toHour = Math.max(toHour, Math.ceil(block.endMin / 60));
  }

  return { fromHour: Math.max(0, fromHour), toHour: Math.min(24, Math.max(toHour, fromHour + 1)) };
}
