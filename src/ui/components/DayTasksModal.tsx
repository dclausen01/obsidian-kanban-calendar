import React from 'react';

import type { OverlayEvent } from '../../calendar/event-index';
import { t } from '../../i18n';
import { displayTime, parseIsoDate } from '../../syntax';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { Modal } from './Modal';
import { TaskChip } from './TaskChip';

export interface DayTasksModalProps {
  iso: string;
  tasks: readonly KanbanTask[];
  events: readonly OverlayEvent[];
  colors: readonly TaskColorConfig[];
  onClose(): void;
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string): void;
  onToggleComplete(task: KanbanTask): void;
}

/**
 * Every task of one day.
 *
 * Reached from the month cell's "+N weitere", which used to be a plain label —
 * so on a busy day the calendar showed strictly less than the board did, with
 * no way to see the rest.
 */
export function DayTasksModal({
  iso,
  tasks,
  events,
  colors,
  onClose,
  onSelectTask,
  onCreateTask,
  onToggleComplete,
}: DayTasksModalProps): React.ReactElement {
  const date = parseIsoDate(iso);
  const heading = date
    ? date.toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : iso;

  return (
    <Modal
      title={heading}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="mod-cta"
          onClick={() => {
            onCreateTask(iso);
            onClose();
          }}
        >
          {t('form.newTask')}
        </button>
      }
    >
      {events.length > 0 && (
        <div className="kanban-calendar-day-list kanban-calendar-day-events">
          {events.map((event) => (
            <div
              key={event.uid}
              className="kanban-calendar-event"
              style={{ borderColor: event.color }}
            >
              {event.time && (
                <span className="kanban-calendar-task-time">{displayTime(event.time)}</span>
              )}
              <span className="kanban-calendar-event-title">{event.title}</span>
              <span className="kanban-calendar-event-source">{event.sourceName}</span>
            </div>
          ))}
        </div>
      )}

      {tasks.length === 0 ? (
        <p className="kanban-calendar-empty">{t('calendar.noTasks')}</p>
      ) : (
        <div className="kanban-calendar-day-list">
          {tasks.map((task) => (
            <TaskChip
              key={task.id}
              task={task}
              colors={colors}
              onSelect={onSelectTask}
              onToggleComplete={onToggleComplete}
            />
          ))}
        </div>
      )}
    </Modal>
  );
}
