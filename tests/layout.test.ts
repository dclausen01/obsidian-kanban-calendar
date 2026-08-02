import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { layoutBlocks, spanningHours, type TimeBlock } from '../src/calendar/layout';

const block = (startMin: number, endMin: number): TimeBlock => ({ startMin, endMin });

describe('layoutBlocks', () => {
  it('gives a lone block the full width', () => {
    assert.deepEqual(layoutBlocks([block(540, 660)]), [{ column: 0, columnCount: 1 }]);
  });

  it('keeps sequential blocks full width', () => {
    const placements = layoutBlocks([block(540, 600), block(600, 660), block(660, 720)]);
    assert.deepEqual(
      placements.map((placement) => placement.columnCount),
      [1, 1, 1]
    );
    assert.deepEqual(
      placements.map((placement) => placement.column),
      [0, 0, 0]
    );
  });

  it('splits two overlapping blocks into two columns', () => {
    const placements = layoutBlocks([block(540, 660), block(600, 720)]);
    assert.deepEqual(placements, [
      { column: 0, columnCount: 2 },
      { column: 1, columnCount: 2 },
    ]);
  });

  it('returns placements in input order, not sorted order', () => {
    const placements = layoutBlocks([block(600, 720), block(540, 660)]);
    assert.equal(placements[0].column, 1, 'the later-starting block is in the second column');
    assert.equal(placements[1].column, 0);
  });

  it('reuses a column once the previous block has ended', () => {
    // 09–10 and 10–11 can share a column while 09–11 occupies the other.
    const placements = layoutBlocks([block(540, 600), block(600, 660), block(540, 660)]);
    assert.equal(placements[0].column, 0);
    assert.equal(placements[2].column, 1);
    assert.equal(placements[1].column, 0);
    assert.deepEqual(
      placements.map((placement) => placement.columnCount),
      [2, 2, 2]
    );
  });

  it('scopes the column count to the overlapping cluster', () => {
    // Two overlapping in the morning, one alone in the afternoon.
    const placements = layoutBlocks([block(540, 660), block(600, 720), block(900, 960)]);
    assert.deepEqual(
      placements.map((placement) => placement.columnCount),
      [2, 2, 1]
    );
  });

  it('handles a triple overlap', () => {
    const placements = layoutBlocks([block(540, 720), block(560, 700), block(580, 680)]);
    assert.deepEqual(
      placements.map((placement) => placement.column),
      [0, 1, 2]
    );
    assert.deepEqual(
      placements.map((placement) => placement.columnCount),
      [3, 3, 3]
    );
  });

  it('treats touching blocks as non-overlapping', () => {
    const placements = layoutBlocks([block(540, 600), block(600, 660)]);
    assert.deepEqual(
      placements.map((placement) => placement.columnCount),
      [1, 1]
    );
  });

  it('never assigns two overlapping blocks the same column', () => {
    const blocks = [
      block(480, 540),
      block(500, 620),
      block(510, 530),
      block(600, 700),
      block(650, 660),
      block(655, 665),
    ];
    const placements = layoutBlocks(blocks);

    for (let a = 0; a < blocks.length; a++) {
      for (let b = a + 1; b < blocks.length; b++) {
        const overlap = blocks[a].startMin < blocks[b].endMin && blocks[b].startMin < blocks[a].endMin;
        if (!overlap) continue;
        assert.notEqual(
          placements[a].column,
          placements[b].column,
          `blocks ${a} and ${b} overlap but share column ${placements[a].column}`
        );
      }
    }
  });

  it('handles an empty day', () => {
    assert.deepEqual(layoutBlocks([]), []);
  });
});

describe('spanningHours', () => {
  it('keeps the default window when everything fits', () => {
    assert.deepEqual(spanningHours([block(540, 660)], 8, 18), { fromHour: 8, toHour: 18 });
  });

  it('widens for an early start', () => {
    assert.deepEqual(spanningHours([block(390, 420)], 8, 18), { fromHour: 6, toHour: 18 });
  });

  it('widens for a late end', () => {
    assert.deepEqual(spanningHours([block(1200, 1275)], 8, 18), { fromHour: 8, toHour: 22 });
  });

  it('stays inside the day', () => {
    const span = spanningHours([block(0, 1439)], 8, 18);
    assert.equal(span.fromHour, 0);
    assert.equal(span.toHour, 24);
  });

  it('always spans at least one hour', () => {
    const span = spanningHours([], 10, 10);
    assert.ok(span.toHour > span.fromHour);
  });
});
