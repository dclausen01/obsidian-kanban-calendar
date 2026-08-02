import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseBoard } from '../src/parser/kanban-parser';
import { EMPTY_FILTER, matchesFilter } from '../src/ui/components/FilterBar';

const BOARD = `## Unterricht

- [ ] Klassenarbeit BGG24 korrigieren #Unterricht @{2025-06-18}
- [x] Elternabend vorbereiten #Unterricht @{2025-06-10}

## Privat

- [ ] Wintergarten reinigen lassen #privat @{2025-06-20}
`;

const tasks = parseBoard(BOARD, 'B.md');
const named = (description: string) => tasks.find((task) => task.description === description)!;

describe('matchesFilter', () => {
  it('passes everything with the empty filter', () => {
    assert.equal(tasks.every((task) => matchesFilter(task, EMPTY_FILTER)), true);
  });

  it('hides completed tasks when asked', () => {
    const filter = { ...EMPTY_FILTER, showCompleted: false };
    assert.equal(matchesFilter(named('Elternabend vorbereiten'), filter), false);
    assert.equal(matchesFilter(named('Wintergarten reinigen lassen'), filter), true);
  });

  it('matches the description case-insensitively', () => {
    assert.equal(matchesFilter(named('Klassenarbeit BGG24 korrigieren'), { ...EMPTY_FILTER, query: 'bgg24' }), true);
    assert.equal(matchesFilter(named('Wintergarten reinigen lassen'), { ...EMPTY_FILTER, query: 'bgg24' }), false);
  });

  it('matches the lane name', () => {
    assert.equal(matchesFilter(named('Wintergarten reinigen lassen'), { ...EMPTY_FILTER, query: 'privat' }), true);
  });

  it('restricts to the selected tags', () => {
    const filter = { ...EMPTY_FILTER, tags: ['#privat'] };
    assert.equal(matchesFilter(named('Wintergarten reinigen lassen'), filter), true);
    assert.equal(matchesFilter(named('Klassenarbeit BGG24 korrigieren'), filter), false);
  });

  it('combines several tags with OR', () => {
    const filter = { ...EMPTY_FILTER, tags: ['#privat', '#Unterricht'] };
    assert.equal(tasks.every((task) => matchesFilter(task, filter)), true);
  });

  it('combines tag and query with AND', () => {
    const filter = { ...EMPTY_FILTER, tags: ['#Unterricht'], query: 'wintergarten' };
    assert.equal(tasks.some((task) => matchesFilter(task, filter)), false);
  });

  it('ignores surrounding whitespace in the query', () => {
    assert.equal(matchesFilter(named('Wintergarten reinigen lassen'), { ...EMPTY_FILTER, query: '   ' }), true);
  });
});
