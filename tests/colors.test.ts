import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseBoard } from '../src/parser/kanban-parser';
import type { TaskColorConfig } from '../src/types';
import { readableTextColor, resolveTaskColor, tagColor } from '../src/ui/colors';

function task(line: string) {
  return parseBoard(line.endsWith('\n') ? line : `${line}\n`, 'B.md')[0];
}

const CONFIGS: TaskColorConfig[] = [
  { tag: '#Unterricht', status: 'in-progress', color: '#e91e63' },
  { tag: '#Unterricht', status: 'completed', color: '#880e4f' },
  { status: 'in-progress', color: '#2196f3' },
  { status: 'completed', color: '#4caf50' },
];

describe('resolveTaskColor', () => {
  it('prefers a tag rule over the general status rule', () => {
    assert.equal(resolveTaskColor(task('- [ ] A #Unterricht'), CONFIGS), '#e91e63');
  });

  it('distinguishes status within the same tag', () => {
    assert.equal(resolveTaskColor(task('- [x] A #Unterricht'), CONFIGS), '#880e4f');
  });

  it('falls back to the status rule for other tags', () => {
    assert.equal(resolveTaskColor(task('- [ ] A #privat'), CONFIGS), '#2196f3');
    assert.equal(resolveTaskColor(task('- [x] A #privat'), CONFIGS), '#4caf50');
  });

  it('matches tags regardless of the hash and of case', () => {
    const configs: TaskColorConfig[] = [{ tag: 'unterricht', status: 'in-progress', color: '#111' }];
    assert.equal(resolveTaskColor(task('- [ ] A #Unterricht'), configs), '#111');
  });

  it('matches an umlaut tag', () => {
    const configs: TaskColorConfig[] = [{ tag: '#Prüfung', status: 'in-progress', color: '#222' }];
    assert.equal(resolveTaskColor(task('- [ ] A #Prüfung'), configs), '#222');
  });

  it('returns undefined when no rule applies', () => {
    assert.equal(resolveTaskColor(task('- [ ] A'), []), undefined);
  });
});

describe('tagColor', () => {
  it('is stable for the same tag', () => {
    assert.equal(tagColor('#Unterricht'), tagColor('#Unterricht'));
    assert.equal(tagColor('#Unterricht'), tagColor('Unterricht'));
  });

  it('produces a valid hue', () => {
    for (const tag of ['#a', '#privat', '#Prüfung', '#Schule/BGG24', '#zzz']) {
      const match = tagColor(tag).match(/^hsl\((\d+), \d+%, \d+%\)$/);
      assert.ok(match, `not an hsl colour: ${tagColor(tag)}`);
      assert.ok(Number(match[1]) >= 0 && Number(match[1]) < 360);
    }
  });
});

describe('readableTextColor', () => {
  it('uses dark text on light backgrounds', () => {
    assert.equal(readableTextColor('#ffeb3b'), '#1a1a1a');
    assert.equal(readableTextColor('#ffffff'), '#1a1a1a');
  });

  it('uses light text on dark backgrounds', () => {
    assert.equal(readableTextColor('#1a237e'), '#ffffff');
    assert.equal(readableTextColor('#000000'), '#ffffff');
  });

  it('understands three-digit hex and unparseable input', () => {
    assert.equal(readableTextColor('#fff'), '#1a1a1a');
    assert.equal(readableTextColor('rebeccapurple'), '#ffffff');
  });
});
