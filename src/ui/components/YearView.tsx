import React from 'react';

import { monthsOfYear } from '../../calendar/date-utils';
import { t } from '../../i18n';
import type { KanbanTask } from '../../types';

export interface YearViewProps {
  date: Date;
  tasks: readonly KanbanTask[];
  onOpenMonth(date: Date): void;
}

function monthPrefix(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Twelve months at a glance.
 *
 * Counts are derived from the ISO string rather than from `new Date(task.date)`:
 * that constructor parses a bare date as UTC midnight, so in any western time
 * zone the first of a month was counted under the previous one.
 */
export function YearView({ date, tasks, onOpenMonth }: YearViewProps): React.ReactElement {
  const months = monthsOfYear(date);

  const counts = months.map((month) => {
    const prefix = monthPrefix(month);
    const all = tasks.filter((task) => task.date?.startsWith(prefix));
    return { open: all.filter((task) => !task.completed).length, total: all.length };
  });

  const busiest = Math.max(1, ...counts.map((count) => count.total));

  return (
    <div className="kanban-calendar-year">
      {months.map((month, index) => {
        const { open, total } = counts[index];
        return (
          <button
            type="button"
            key={month.getMonth()}
            className="kanban-calendar-month-cell"
            onClick={() => onOpenMonth(month)}
          >
            <span className="kanban-calendar-month-name">
              {month.toLocaleDateString(undefined, { month: 'long' })}
            </span>
            <span className="kanban-calendar-month-bar" aria-hidden="true">
              <span style={{ width: `${(total / busiest) * 100}%` }} />
            </span>
            <span className="kanban-calendar-month-count">
              {total === 0
                ? t('calendar.nothingPlanned')
                : t('calendar.monthCount', { open, total })}
            </span>
          </button>
        );
      })}
    </div>
  );
}
