import React from 'react';

import { addDays, startOfDay } from '../../calendar/date-utils';
import { eventsOn, type EventIndex } from '../../calendar/event-index';
import { tasksOn, type TaskIndex } from '../../calendar/task-index';
import { t } from '../../i18n';
import { displayTime, formatIsoDate } from '../../syntax';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { useDropTarget } from '../use-drop-target';
import { TaskChip } from './TaskChip';

/** How far ahead the agenda looks. */
const HORIZON_DAYS = 45;

export interface AgendaViewProps {
  date: Date;
  index: TaskIndex;
  events: EventIndex;
  holidays: ReadonlyMap<string, string>;
  colors: readonly TaskColorConfig[];
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onMoveTask(taskId: string, iso: string): void;
  onToggleComplete(task: KanbanTask): void;
}

/**
 * A chronological list of the days that actually have something on them.
 *
 * A seven-column grid is unreadable in a narrow right sidebar — which is the
 * default place this plugin opens — and on a phone. This is the view for those
 * cases, and the fastest way to answer "what is coming up".
 */
export function AgendaView({
  date,
  index,
  events,
  holidays,
  colors,
  onSelectTask,
  onCreateTask,
  onMoveTask,
  onToggleComplete,
}: AgendaViewProps): React.ReactElement {
  const start = startOfDay(date);
  const days: Array<{ iso: string; date: Date }> = [];

  for (let offset = 0; offset < HORIZON_DAYS; offset++) {
    const day = addDays(start, offset);
    const iso = formatIsoDate(day);
    if (tasksOn(index, iso).length > 0 || eventsOn(events, iso).length > 0) {
      days.push({ iso, date: day });
    }
  }

  if (days.length === 0) {
    return (
      <div className="kanban-calendar-agenda">
        <p className="kanban-calendar-empty">
          {t('calendar.agendaEmpty', { days: HORIZON_DAYS })}
        </p>
      </div>
    );
  }

  return (
    <div className="kanban-calendar-agenda">
      {days.map((day) => (
        <AgendaDay
          key={day.iso}
          iso={day.iso}
          date={day.date}
          tasks={tasksOn(index, day.iso)}
          eventTitles={eventsOn(events, day.iso)}
          holiday={holidays.get(day.iso)}
          colors={colors}
          onSelectTask={onSelectTask}
          onCreateTask={onCreateTask}
          onMoveTask={onMoveTask}
          onToggleComplete={onToggleComplete}
        />
      ))}
    </div>
  );
}

function AgendaDay({
  iso,
  date,
  tasks,
  eventTitles,
  holiday,
  colors,
  onSelectTask,
  onCreateTask,
  onMoveTask,
  onToggleComplete,
}: {
  iso: string;
  date: Date;
  tasks: readonly KanbanTask[];
  eventTitles: readonly { uid: string; title: string; time?: { start: string; end?: string }; color: string }[];
  holiday?: string;
  colors: readonly TaskColorConfig[];
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onMoveTask(taskId: string, iso: string): void;
  onToggleComplete(task: KanbanTask): void;
}): React.ReactElement {
  const drop = useDropTarget((taskId) => onMoveTask(taskId, iso));
  const isToday = formatIsoDate(new Date()) === iso;

  return (
    <section
      className={`kanban-calendar-agenda-day${isToday ? ' is-today' : ''}${
        drop.isOver ? ' is-drop-target' : ''
      }`}
      {...drop.handlers}
    >
      <header className="kanban-calendar-agenda-head">
        <span className="kanban-calendar-agenda-date">
          {date.toLocaleDateString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          })}
        </span>
        {holiday && <span className="kanban-calendar-holiday-label">{holiday}</span>}
        <button
          type="button"
          className="kanban-calendar-add"
          title={t('calendar.addTask')}
          onClick={() => onCreateTask(iso)}
        >
          +
        </button>
      </header>

      {eventTitles.map((event) => (
        <div key={event.uid} className="kanban-calendar-event is-compact" style={{ borderColor: event.color }}>
          {event.time && <span className="kanban-calendar-task-time">{displayTime(event.time)}</span>}
          <span className="kanban-calendar-event-title">{event.title}</span>
        </div>
      ))}

      {tasks.map((task) => (
        <TaskChip
          key={task.id}
          task={task}
          colors={colors}
          onSelect={onSelectTask}
          onToggleComplete={onToggleComplete}
        />
      ))}
    </section>
  );
}
