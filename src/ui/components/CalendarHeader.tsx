import React from 'react';

import { addDays, startOfWeek } from '../../calendar/date-utils';
import { t } from '../../i18n';
import type { CalendarViewMode } from '../../types';

export interface CalendarHeaderProps {
  view: CalendarViewMode;
  date: Date;
  backlogOpen: boolean;
  backlogCount: number;
  onViewChange(view: CalendarViewMode): void;
  onNavigate(direction: -1 | 0 | 1): void;
  onToggleBacklog(): void;
}

const VIEW_KEYS: Array<[CalendarViewMode, 'view.agenda' | 'view.week' | 'view.month' | 'view.year']> = [
  ['agenda', 'view.agenda'],
  ['week', 'view.week'],
  ['month', 'view.month'],
  ['year', 'view.year'],
];

function headerTitle(view: CalendarViewMode, date: Date): string {
  switch (view) {
    case 'agenda':
      return t('nav.from', {
        date: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }),
      });
    case 'week': {
      const monday = startOfWeek(date);
      const sunday = addDays(monday, 6);
      const sameMonth = monday.getMonth() === sunday.getMonth();
      const from = monday.toLocaleDateString('de-DE', {
        day: 'numeric',
        month: sameMonth ? undefined : 'short',
      });
      const to = sunday.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
      return `${from}. – ${to} ${sunday.getFullYear()}`;
    }
    case 'month':
      return date.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    case 'year':
      return String(date.getFullYear());
  }
}

export function CalendarHeader({
  view,
  date,
  backlogOpen,
  backlogCount,
  onViewChange,
  onNavigate,
  onToggleBacklog,
}: CalendarHeaderProps): React.ReactElement {
  return (
    <div className="kanban-calendar-header">
      <div className="kanban-calendar-nav">
        <button
          type="button"
          className={backlogOpen ? 'is-active' : ''}
          onClick={onToggleBacklog}
          aria-pressed={backlogOpen}
          title={t('backlog.toggle')}
        >
          {t('backlog.title')}
          {backlogCount > 0 ? ` (${backlogCount})` : ''}
        </button>
        <button type="button" onClick={() => onNavigate(-1)} aria-label={t('nav.previous')}>
          ‹
        </button>
        <button type="button" onClick={() => onNavigate(0)}>
          {t('nav.today')}
        </button>
        <button type="button" onClick={() => onNavigate(1)} aria-label={t('nav.next')}>
          ›
        </button>
      </div>

      <div className="kanban-calendar-title">{headerTitle(view, date)}</div>

      <div className="kanban-calendar-view-switch" role="tablist">
        {VIEW_KEYS.map(([mode, key]) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={view === mode}
            className={view === mode ? 'is-active' : ''}
            onClick={() => onViewChange(mode)}
          >
            {t(key)}
          </button>
        ))}
      </div>
    </div>
  );
}
