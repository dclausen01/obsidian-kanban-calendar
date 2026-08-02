import React, { useMemo, useState } from 'react';

import type { KanbanTask, TaskColorConfig } from '../../types';
import { useDropTarget } from '../use-drop-target';
import { TaskChip } from './TaskChip';

export interface BacklogPanelProps {
  /** Cards without a scheduled day. */
  tasks: readonly KanbanTask[];
  colors: readonly TaskColorConfig[];
  lanes: readonly string[];
  onSelectTask(task: KanbanTask): void;
  /** Called when a scheduled card is dropped here: takes its date away. */
  onUnschedule(taskId: string): void;
  onClose(): void;
}

/**
 * The undated half of the board, next to the calendar.
 *
 * This is what turns the calendar from a second view of the board into a
 * planning surface: drag a card out of here onto a day — or onto an hour in
 * the week grid — and the plugin writes the date into the card. Dragging a
 * card back removes it again.
 */
export function BacklogPanel({
  tasks,
  colors,
  lanes,
  onSelectTask,
  onUnschedule,
  onClose,
}: BacklogPanelProps): React.ReactElement {
  const [lane, setLane] = useState('');
  const [query, setQuery] = useState('');
  const drop = useDropTarget(onUnschedule);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (lane && task.listName !== lane) return false;
      if (!needle) return true;
      return (
        task.description.toLowerCase().includes(needle) ||
        task.tags.some((tag) => tag.toLowerCase().includes(needle))
      );
    });
  }, [tasks, lane, query]);

  return (
    <aside
      className={`kanban-calendar-backlog${drop.isOver ? ' is-drop-target' : ''}`}
      {...drop.handlers}
    >
      <div className="kanban-calendar-backlog-head">
        <strong>Ungeplant</strong>
        <span className="kanban-calendar-backlog-count">{visible.length}</span>
        <button
          type="button"
          className="kanban-calendar-modal-close"
          onClick={onClose}
          aria-label="Backlog schließen"
        >
          ×
        </button>
      </div>

      <div className="kanban-calendar-backlog-filters">
        <input
          type="search"
          value={query}
          placeholder="Suchen…"
          onChange={(event) => setQuery(event.target.value)}
        />
        {lanes.length > 0 && (
          <select value={lane} onChange={(event) => setLane(event.target.value)}>
            <option value="">Alle Listen</option>
            {lanes.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="kanban-calendar-backlog-list">
        {visible.length === 0 ? (
          <p className="kanban-calendar-empty">
            {tasks.length === 0
              ? 'Alle Aufgaben haben einen Termin.'
              : 'Keine Treffer für diesen Filter.'}
          </p>
        ) : (
          visible.map((task) => (
            <TaskChip key={task.id} task={task} colors={colors} onSelect={onSelectTask} />
          ))
        )}
      </div>

      <p className="kanban-calendar-backlog-hint">
        Karte in den Kalender ziehen, um sie zu terminieren. Umgekehrt zieht man sie hierher, um den
        Termin wieder zu entfernen.
      </p>
    </aside>
  );
}
