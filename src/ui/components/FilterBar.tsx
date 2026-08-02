import React from 'react';

import { t } from '../../i18n';
import { tagColor } from '../colors';

export interface CalendarFilter {
  query: string;
  tags: readonly string[];
  showCompleted: boolean;
}

export const EMPTY_FILTER: CalendarFilter = { query: '', tags: [], showCompleted: true };

export interface FilterBarProps {
  filter: CalendarFilter;
  /** Every tag that appears in the loaded tasks, for the chip row. */
  availableTags: readonly string[];
  onChange(filter: CalendarFilter): void;
}

/**
 * Filtering where the user is looking, rather than in the settings tab.
 *
 * The lane filter in the settings still decides what is loaded at all; this
 * narrows the loaded set instantly — the difference between "one view of
 * everything" and switching between lesson planning and private life.
 */
export function FilterBar({ filter, availableTags, onChange }: FilterBarProps): React.ReactElement {
  const toggleTag = (tag: string): void => {
    const tags = filter.tags.includes(tag)
      ? filter.tags.filter((candidate) => candidate !== tag)
      : [...filter.tags, tag];
    onChange({ ...filter, tags });
  };

  const active = filter.query !== '' || filter.tags.length > 0 || !filter.showCompleted;

  return (
    <div className="kanban-calendar-filterbar">
      <input
        type="search"
        className="kanban-calendar-filter-query"
        value={filter.query}
        placeholder={t('filter.search')}
        onChange={(event) => onChange({ ...filter, query: event.target.value })}
      />

      <label className="kanban-calendar-filter-toggle">
        <input
          type="checkbox"
          checked={filter.showCompleted}
          onChange={(event) => onChange({ ...filter, showCompleted: event.target.checked })}
        />
        <span>{t('filter.completed')}</span>
      </label>

      {active && (
        <button type="button" onClick={() => onChange(EMPTY_FILTER)}>
          {t('filter.reset')}
        </button>
      )}

      {availableTags.length > 0 && (
        <div className="kanban-calendar-filter-tags">
          {availableTags.map((tag) => {
            const selected = filter.tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={selected}
                className={`kanban-calendar-filter-tag${selected ? ' is-active' : ''}`}
                style={selected ? { backgroundColor: tagColor(tag), color: '#fff' } : undefined}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** `true` if the task passes the filter. Tags are combined with OR. */
export function matchesFilter(
  task: { description: string; tags: readonly string[]; completed: boolean; listName?: string },
  filter: CalendarFilter
): boolean {
  if (!filter.showCompleted && task.completed) return false;

  if (filter.tags.length > 0 && !filter.tags.some((tag) => task.tags.includes(tag))) {
    return false;
  }

  const needle = filter.query.trim().toLowerCase();
  if (!needle) return true;

  return (
    task.description.toLowerCase().includes(needle) ||
    task.tags.some((tag) => tag.toLowerCase().includes(needle)) ||
    (task.listName?.toLowerCase().includes(needle) ?? false)
  );
}
