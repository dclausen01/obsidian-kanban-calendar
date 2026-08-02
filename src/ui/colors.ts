import type { KanbanTask, TaskColorConfig } from '../types';

/** Normalises `#Unterricht`, `unterricht` and ` #Unterricht ` to one key. */
function tagKey(tag: string): string {
  return tag.trim().replace(/^#/, '').toLowerCase();
}

/**
 * Picks the colour for a card.
 *
 * Rules that name a tag are checked before rules that only name a status, so a
 * general "open tasks are blue" rule never shadows "`#Prüfung` is red".
 */
export function resolveTaskColor(
  task: KanbanTask,
  configs: readonly TaskColorConfig[]
): string | undefined {
  const status = task.completed ? 'completed' : 'in-progress';
  const taskTags = new Set(task.tags.map(tagKey));

  for (const config of configs) {
    if (!config.tag || config.status !== status) continue;
    if (taskTags.has(tagKey(config.tag))) return config.color;
  }

  for (const config of configs) {
    if (!config.tag && config.status === status) return config.color;
  }

  return undefined;
}

/**
 * A stable colour per tag name, so the same tag always looks the same without
 * the user having to configure anything.
 */
export function tagColor(tag: string): string {
  let hash = 0;
  for (const char of tagKey(tag)) {
    hash = (char.codePointAt(0) ?? 0) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 62%, 45%)`;
}

/**
 * Black or white, whichever stays readable on `background`.
 *
 * The old code always used white, which is unreadable on the light colours the
 * colour picker happily produces.
 */
export function readableTextColor(background: string): string {
  const hex = background.replace('#', '');
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((char) => char + char)
          .join('')
      : hex;
  if (full.length !== 6) return '#ffffff';

  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16) / 255);
  const channel = (value: number): number =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

  return luminance > 0.45 ? '#1a1a1a' : '#ffffff';
}
