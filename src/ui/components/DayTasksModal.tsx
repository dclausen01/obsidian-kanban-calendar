import React from 'react';

import { parseIsoDate } from '../../syntax';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { Modal } from './Modal';
import { TaskChip } from './TaskChip';

export interface DayTasksModalProps {
  iso: string;
  tasks: readonly KanbanTask[];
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
  colors,
  onClose,
  onSelectTask,
  onCreateTask,
  onToggleComplete,
}: DayTasksModalProps): React.ReactElement {
  const date = parseIsoDate(iso);
  const heading = date
    ? date.toLocaleDateString('de-DE', {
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
          Neue Aufgabe
        </button>
      }
    >
      {tasks.length === 0 ? (
        <p className="kanban-calendar-empty">Keine Aufgaben an diesem Tag.</p>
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
