import React from 'react';

import { t } from '../../i18n';
import { displayTime } from '../../syntax';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { readableTextColor, resolveTaskColor } from '../colors';

export interface TaskChipProps {
  task: KanbanTask;
  colors: readonly TaskColorConfig[];
  /** Dense single-line rendering for month cells. */
  compact?: boolean;
  onSelect(task: KanbanTask): void;
  onToggleComplete?(task: KanbanTask): void;
}

/**
 * One card in the calendar.
 *
 * Defined at module level, like every component here. When these lived inside
 * the calendar body, React saw a new component type on every render and threw
 * the whole subtree away — which is why typing a description and then changing
 * the date wiped the description.
 */
export function TaskChip({
  task,
  colors,
  compact = false,
  onSelect,
  onToggleComplete,
}: TaskChipProps): React.ReactElement {
  const background = resolveTaskColor(task, colors);
  const style: React.CSSProperties = background
    ? { backgroundColor: background, color: readableTextColor(background) }
    : {};

  const handleDragStart = (event: React.DragEvent): void => {
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleToggle = (event: React.MouseEvent): void => {
    event.stopPropagation();
    onToggleComplete?.(task);
  };

  const time = task.time ? displayTime(task.time) : null;
  const isSpan = task.endDate !== undefined;
  const progress = task.progress.total > 0 ? `${task.progress.done}/${task.progress.total}` : null;
  const title = [
    time,
    task.description,
    progress && `(${progress})`,
    isSpan && `bis ${task.endDate}`,
    task.dueDate && `fällig ${task.dueDate}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={`kanban-calendar-task${compact ? ' is-compact' : ''}${
        task.completed ? ' is-completed' : ''
      }${isSpan ? ' is-span' : ''}${task.virtualOf ? ' is-virtual' : ''}`}
      style={style}
      title={task.virtualOf ? `${title} · ${t('calendar.repetition')}` : title}
      draggable={!task.virtualOf}
      onDragStart={handleDragStart}
      onClick={() => onSelect(task)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(task);
        }
      }}
    >
      {onToggleComplete && !task.virtualOf && (
        <input
          type="checkbox"
          className="kanban-calendar-task-checkbox"
          checked={task.completed}
          onClick={handleToggle}
          onChange={() => undefined}
          aria-label={task.completed ? t('task.markOpen') : t('task.markDone')}
        />
      )}
      {time && <span className="kanban-calendar-task-time">{time}</span>}
      <span className="kanban-calendar-task-description">{task.description}</span>
      {progress && <span className="kanban-calendar-task-progress">{progress}</span>}
      {!compact && task.tags.length > 0 && (
        <span className="kanban-calendar-task-tags">
          {task.tags.map((tag) => (
            <span key={tag} className="kanban-calendar-tag">
              {tag}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
