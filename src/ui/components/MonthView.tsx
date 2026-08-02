import React from 'react';

import { monthGrid, type GridDay } from '../../calendar/date-utils';
import { tasksOn, type TaskIndex } from '../../calendar/task-index';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { useDropTarget } from '../use-drop-target';
import { TaskChip } from './TaskChip';

/** Chips that fit a month cell before it needs a "more" affordance. */
const VISIBLE_PER_CELL = 3;

const WEEKDAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export interface MonthViewProps {
  date: Date;
  index: TaskIndex;
  colors: readonly TaskColorConfig[];
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onMoveTask(taskId: string, iso: string): void;
  onShowDay(iso: string): void;
}

export function MonthView({
  date,
  index,
  colors,
  onSelectTask,
  onCreateTask,
  onMoveTask,
  onShowDay,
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
            colors={colors}
            onSelectTask={onSelectTask}
            onCreateTask={onCreateTask}
            onMoveTask={onMoveTask}
            onShowDay={onShowDay}
          />
        ))}
      </div>
    </div>
  );
}

function MonthCell({
  day,
  tasks,
  colors,
  onSelectTask,
  onCreateTask,
  onMoveTask,
  onShowDay,
}: {
  day: GridDay;
  tasks: readonly KanbanTask[];
  colors: readonly TaskColorConfig[];
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onMoveTask(taskId: string, iso: string): void;
  onShowDay(iso: string): void;
}): React.ReactElement {
  const drop = useDropTarget((taskId) => onMoveTask(taskId, day.iso));
  const hidden = tasks.length - VISIBLE_PER_CELL;

  const classes = [
    'kanban-calendar-day',
    day.inMonth ? '' : 'is-outside',
    day.isToday ? 'is-today' : '',
    day.isWeekend ? 'is-weekend' : '',
    drop.isOver ? 'is-drop-target' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} {...drop.handlers}>
      <div className="kanban-calendar-day-head">
        <span className="kanban-calendar-day-number">{day.date.getDate()}</span>
        <button
          type="button"
          className="kanban-calendar-add"
          title="Neue Aufgabe an diesem Tag"
          onClick={() => onCreateTask(day.iso)}
        >
          +
        </button>
      </div>

      <div className="kanban-calendar-day-tasks">
        {tasks.slice(0, VISIBLE_PER_CELL).map((task) => (
          <TaskChip key={task.id} task={task} colors={colors} compact onSelect={onSelectTask} />
        ))}
        {hidden > 0 && (
          // Used to be a dead label; the tasks it hid were unreachable.
          <button type="button" className="kanban-calendar-more" onClick={() => onShowDay(day.iso)}>
            +{hidden} weitere
          </button>
        )}
      </div>
    </div>
  );
}
