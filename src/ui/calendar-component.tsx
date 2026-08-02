import React, { useCallback, useMemo, useState } from 'react';

import { shiftMonth, shiftYear, addDays } from '../calendar/date-utils';
import { buildEventIndex, eventsOn, type OverlayEvent } from '../calendar/event-index';
import { backlogTasks, buildTaskIndex, tasksOn } from '../calendar/task-index';
import type { NewTaskOptions, TaskUpdate } from '../parser/task-writer';
import { minutesToTime, timeToMinutes } from '../syntax';
import type { CalendarViewMode, KanbanTask, TaskColorConfig } from '../types';
import { BacklogPanel } from './components/BacklogPanel';
import { CalendarHeader } from './components/CalendarHeader';
import { DayTasksModal } from './components/DayTasksModal';
import { MonthView } from './components/MonthView';
import { NewTaskModal } from './components/NewTaskModal';
import { TaskDetailModal } from './components/TaskDetailModal';
import { WeekView } from './components/WeekView';
import { YearView } from './components/YearView';

export interface CalendarComponentProps {
  tasks: readonly KanbanTask[];
  /** Occurrences from the subscribed read-only calendars. */
  events?: readonly OverlayEvent[];
  taskColors: readonly TaskColorConfig[];
  initialView: CalendarViewMode;
  /** Lane names offered in the create dialog. */
  lanes?: readonly string[];
  /** Whether the backlog panel starts open, remembered across sessions. */
  backlogOpen?: boolean;
  onOpenFile(task: KanbanTask): void;
  onOpenLinkedNote(noteName: string): void;
  onTaskUpdate(task: KanbanTask, update: TaskUpdate): void;
  onTaskCreate(options: NewTaskOptions): void;
  onBacklogToggle?(open: boolean): void;
}

interface NewTaskDraft {
  date: string;
  time?: string;
}

/**
 * Owns the calendar's view state and routes actions back to the plugin.
 *
 * Every child lives in its own module. When they were nested functions inside
 * this component, each render produced fresh component types and React
 * remounted the whole tree — which is why the create dialog forgot what you had
 * typed as soon as you touched the date field.
 */
export function CalendarComponent({
  tasks,
  events = [],
  taskColors,
  initialView,
  lanes = [],
  backlogOpen: initialBacklogOpen = false,
  onOpenFile,
  onOpenLinkedNote,
  onTaskUpdate,
  onTaskCreate,
  onBacklogToggle,
}: CalendarComponentProps): React.ReactElement {
  const [view, setView] = useState<CalendarViewMode>(initialView);
  const [date, setDate] = useState<Date>(() => new Date());
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [draft, setDraft] = useState<NewTaskDraft | null>(null);
  const [dayDetail, setDayDetail] = useState<string | null>(null);
  const [backlogOpen, setBacklogOpen] = useState(initialBacklogOpen);

  const index = useMemo(() => buildTaskIndex(tasks), [tasks]);
  const eventIndex = useMemo(() => buildEventIndex(events), [events]);
  const backlog = useMemo(() => backlogTasks(tasks), [tasks]);
  const byId = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  // Resolved from the live list, so an edit is reflected without the modal
  // holding on to a stale copy of the task.
  const selectedTask = selectedTaskId ? byId.get(selectedTaskId) ?? null : null;

  const navigate = useCallback(
    (direction: -1 | 0 | 1) => {
      if (direction === 0) {
        setDate(new Date());
        return;
      }
      setDate((current) => {
        switch (view) {
          case 'week':
            return addDays(current, direction * 7);
          case 'month':
            return shiftMonth(current, direction);
          case 'year':
            return shiftYear(current, direction);
        }
      });
    },
    [view]
  );

  /**
   * Moves a card to another day, and optionally to another time.
   *
   * A card dragged onto an hour slot keeps its duration; one dropped on the
   * all-day strip loses its time marker.
   */
  const moveTask = useCallback(
    (taskId: string, iso: string, startMinutes?: number) => {
      const task = byId.get(taskId);
      if (!task) return;

      const update: TaskUpdate = {};
      if (task.date !== iso) update.date = iso;

      if (startMinutes === undefined) {
        if (task.time) update.time = null;
      } else {
        const start = minutesToTime(startMinutes);
        const duration =
          task.time?.end !== undefined
            ? timeToMinutes(task.time.end) - timeToMinutes(task.time.start)
            : 0;
        const next = duration > 0 ? { start, end: minutesToTime(startMinutes + duration) } : { start };
        if (next.start !== task.time?.start || next.end !== task.time?.end) update.time = next;
      }

      if (Object.keys(update).length > 0) onTaskUpdate(task, update);
    },
    [byId, onTaskUpdate]
  );

  const toggleComplete = useCallback(
    (task: KanbanTask) => onTaskUpdate(task, { completed: !task.completed }),
    [onTaskUpdate]
  );

  /** Removes a card's schedule when it is dragged back into the backlog. */
  const unschedule = useCallback(
    (taskId: string) => {
      const task = byId.get(taskId);
      if (!task?.date) return;
      onTaskUpdate(task, { date: null, endDate: null, time: null });
    },
    [byId, onTaskUpdate]
  );

  const toggleBacklog = useCallback(() => {
    setBacklogOpen((open) => {
      onBacklogToggle?.(!open);
      return !open;
    });
  }, [onBacklogToggle]);

  const openCreate = useCallback((iso: string, time?: string) => setDraft({ date: iso, time }), []);

  return (
    <div className="kanban-calendar">
      <CalendarHeader
        view={view}
        date={date}
        backlogOpen={backlogOpen}
        backlogCount={backlog.length}
        onViewChange={setView}
        onNavigate={navigate}
        onToggleBacklog={toggleBacklog}
      />

      <div className={`kanban-calendar-body${backlogOpen ? ' has-backlog' : ''}`}>
        {backlogOpen && (
          <BacklogPanel
            tasks={backlog}
            colors={taskColors}
            lanes={lanes}
            onSelectTask={(task) => setSelectedTaskId(task.id)}
            onUnschedule={unschedule}
            onClose={toggleBacklog}
          />
        )}

        <div className="kanban-calendar-main">
        {view === 'week' && (
          <WeekView
            date={date}
            index={index}
            events={eventIndex}
            colors={taskColors}
            onSelectTask={(task) => setSelectedTaskId(task.id)}
            onCreateTask={openCreate}
            onMoveTask={moveTask}
          />
        )}
        {view === 'month' && (
          <MonthView
            date={date}
            index={index}
            events={eventIndex}
            colors={taskColors}
            onSelectTask={(task) => setSelectedTaskId(task.id)}
            onCreateTask={openCreate}
            onMoveTask={moveTask}
            onShowDay={setDayDetail}
          />
        )}
        {view === 'year' && (
          <YearView
            date={date}
            tasks={tasks}
            onOpenMonth={(month) => {
              setDate(month);
              setView('month');
            }}
          />
        )}
        </div>
      </div>

      {selectedTask && (
        <TaskDetailModal
          task={selectedTask}
          onClose={() => setSelectedTaskId(null)}
          onUpdate={onTaskUpdate}
          onOpenFile={onOpenFile}
          onOpenLinkedNote={onOpenLinkedNote}
        />
      )}

      {draft && (
        <NewTaskModal
          date={draft.date}
          time={draft.time}
          lanes={lanes}
          onClose={() => setDraft(null)}
          onCreate={onTaskCreate}
        />
      )}

      {dayDetail && (
        <DayTasksModal
          iso={dayDetail}
          tasks={tasksOn(index, dayDetail)}
          events={eventsOn(eventIndex, dayDetail)}
          colors={taskColors}
          onClose={() => setDayDetail(null)}
          onSelectTask={(task) => {
            setDayDetail(null);
            setSelectedTaskId(task.id);
          }}
          onCreateTask={openCreate}
          onToggleComplete={toggleComplete}
        />
      )}
    </div>
  );
}
