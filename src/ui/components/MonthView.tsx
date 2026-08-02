import React from 'react';

import { monthGrid, type GridDay } from '../../calendar/date-utils';
import { eventsOn, type EventIndex, type OverlayEvent } from '../../calendar/event-index';
import { tasksOn, type TaskIndex } from '../../calendar/task-index';
import { dayWorkload, formatMinutes } from '../../calendar/workload';
import { t } from '../../i18n';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { useDropTarget } from '../use-drop-target';
import { TaskChip } from './TaskChip';

/** Chips that fit a month cell before it needs a "more" affordance. */
const VISIBLE_PER_CELL = 3;
/** Fixed appointments never crowd out the tasks; a couple are enough for context. */
const VISIBLE_EVENTS_PER_CELL = 2;

const WEEKDAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export interface MonthViewProps {
  date: Date;
  index: TaskIndex;
  events: EventIndex;
  /** Public holiday names by ISO day. */
  holidays: ReadonlyMap<string, string>;
  /** Deadlines that fall on a day other than the one they are scheduled on. */
  due: TaskIndex;
  colors: readonly TaskColorConfig[];
  workloadBudgetMinutes: number;
  defaultTaskMinutes: number;
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onMoveTask(taskId: string, iso: string): void;
  onShowDay(iso: string): void;
  onOpenDailyNote?(iso: string): void;
}

export function MonthView({
  date,
  index,
  events,
  holidays,
  due,
  colors,
  workloadBudgetMinutes,
  defaultTaskMinutes,
  onSelectTask,
  onCreateTask,
  onMoveTask,
  onShowDay,
  onOpenDailyNote,
}: MonthViewProps): React.ReactElement {
  const days = monthGrid(date);

  return (
    <div className="kanban-calendar-month">
      <div className="kanban-calendar-weekdays">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="kanban-calendar-weekday">
            {label}
          </div>
        ))}
      </div>
      <div className="kanban-calendar-month-grid">
        {days.map((day) => (
          <MonthCell
            key={day.iso}
            day={day}
            tasks={tasksOn(index, day.iso)}
            events={eventsOn(events, day.iso)}
            holiday={holidays.get(day.iso)}
            due={tasksOn(due, day.iso)}
            colors={colors}
            workloadBudgetMinutes={workloadBudgetMinutes}
            defaultTaskMinutes={defaultTaskMinutes}
            onSelectTask={onSelectTask}
            onCreateTask={onCreateTask}
            onMoveTask={onMoveTask}
            onShowDay={onShowDay}
            onOpenDailyNote={onOpenDailyNote}
          />
        ))}
      </div>
    </div>
  );
}

function MonthCell({
  day,
  tasks,
  events,
  holiday,
  due,
  colors,
  workloadBudgetMinutes,
  defaultTaskMinutes,
  onSelectTask,
  onCreateTask,
  onMoveTask,
  onShowDay,
  onOpenDailyNote,
}: {
  day: GridDay;
  tasks: readonly KanbanTask[];
  events: readonly OverlayEvent[];
  holiday?: string;
  due: readonly KanbanTask[];
  colors: readonly TaskColorConfig[];
  workloadBudgetMinutes: number;
  defaultTaskMinutes: number;
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onMoveTask(taskId: string, iso: string): void;
  onShowDay(iso: string): void;
  onOpenDailyNote?(iso: string): void;
}): React.ReactElement {
  const drop = useDropTarget((taskId) => onMoveTask(taskId, day.iso));
  const workload = dayWorkload(tasks, workloadBudgetMinutes, defaultTaskMinutes);
  const hidden =
    Math.max(0, tasks.length - VISIBLE_PER_CELL) +
    Math.max(0, events.length - VISIBLE_EVENTS_PER_CELL);

  const classes = [
    'kanban-calendar-day',
    day.inMonth ? '' : 'is-outside',
    day.isToday ? 'is-today' : '',
    day.isWeekend ? 'is-weekend' : '',
    holiday ? 'is-holiday' : '',
    drop.isOver ? 'is-drop-target' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} {...drop.handlers}>
      <div className="kanban-calendar-day-head" title={holiday}>
        {onOpenDailyNote ? (
          <button
            type="button"
            className="kanban-calendar-day-number is-link"
            title={t('calendar.openDailyNote')}
            onClick={() => onOpenDailyNote(day.iso)}
          >
            {day.date.getDate()}
          </button>
        ) : (
          <span className="kanban-calendar-day-number">{day.date.getDate()}</span>
        )}
        {holiday && <span className="kanban-calendar-holiday-label">{holiday}</span>}
        <button
          type="button"
          className="kanban-calendar-add"
          title={t('calendar.addTask')}
          onClick={() => onCreateTask(day.iso)}
        >
          +
        </button>
      </div>

      <div className="kanban-calendar-day-tasks">
        {events.slice(0, VISIBLE_EVENTS_PER_CELL).map((event) => (
          <div
            key={event.uid}
            className="kanban-calendar-event is-compact"
            style={{ borderColor: event.color }}
            title={`${event.time ? `${event.time.start} ` : ''}${event.title} · ${event.sourceName}`}
          >
            {event.time && <span className="kanban-calendar-task-time">{event.time.start}</span>}
            <span className="kanban-calendar-event-title">{event.title}</span>
          </div>
        ))}
        {tasks.slice(0, VISIBLE_PER_CELL).map((task) => (
          <TaskChip key={task.id} task={task} colors={colors} compact onSelect={onSelectTask} />
        ))}
        {due.map((task) => (
          <button
            key={`due-${task.id}`}
            type="button"
            className="kanban-calendar-due"
            title={t('calendar.dueTooltip', { title: task.description, date: task.date ?? '—' })}
            onClick={() => onSelectTask(task)}
          >
            {t('calendar.due', { title: task.description })}
          </button>
        ))}
        {hidden > 0 && (
          // Used to be a dead label; the tasks it hid were unreachable.
          <button type="button" className="kanban-calendar-more" onClick={() => onShowDay(day.iso)}>
            {t('calendar.more', { count: hidden })}
          </button>
        )}
      </div>

      {workloadBudgetMinutes > 0 && workload.minutes > 0 && (
        <div
          className={`kanban-calendar-workload${workload.overloaded ? ' is-overloaded' : ''}`}
          title={t('calendar.workload', {
            duration: formatMinutes(workload.minutes),
            count: workload.count,
          })}
        >
          <span style={{ width: `${Math.min(100, workload.ratio * 100)}%` }} />
        </div>
      )}
    </div>
  );
}
