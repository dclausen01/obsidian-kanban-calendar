import React, { useCallback, useMemo, useState } from 'react';

import { addDays, shiftMonth, shiftYear } from '../calendar/date-utils';
import { holidayIndex } from '../calendar/holidays';
import { expandRecurringTasks } from '../calendar/recurrence';
import { buildEventIndex, eventsOn, type OverlayEvent } from '../calendar/event-index';
import { backlogTasks, buildDueIndex, buildTaskIndex, tasksOn } from '../calendar/task-index';
import type { NewTaskOptions, TaskUpdate } from '../parser/task-writer';
import { formatIsoDate, minutesToTime, timeToMinutes } from '../syntax';
import type { GermanState } from '../calendar/holidays';
import type { CalendarViewMode, KanbanTask, TaskColorConfig } from '../types';
import { AgendaView } from './components/AgendaView';
import { BacklogPanel } from './components/BacklogPanel';
import { CalendarHeader } from './components/CalendarHeader';
import { DayTasksModal } from './components/DayTasksModal';
import { EMPTY_FILTER, FilterBar, matchesFilter, type CalendarFilter } from './components/FilterBar';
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
  /** Federal state for public holidays; empty means nationwide only. */
  holidayRegion?: GermanState | '';
  /** Initial state of the "show completed" filter. */
  showCompleted?: boolean;
  /** Minutes of work a day can hold before it is drawn as overloaded; 0 hides the bar. */
  workloadBudgetMinutes?: number;
  /** Minutes charged to a task without a time range. */
  defaultTaskMinutes?: number;
  onOpenFile(task: KanbanTask): void;
  onOpenLinkedNote(noteName: string): void;
  onTaskUpdate(task: KanbanTask, update: TaskUpdate): void;
  onTaskCreate(options: NewTaskOptions): void;
  onBacklogToggle?(open: boolean): void;
  /** Opens (or creates) the daily note for a day. */
  onOpenDailyNote?(iso: string): void;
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
  holidayRegion = '',
  showCompleted = true,
  workloadBudgetMinutes = 0,
  defaultTaskMinutes = 30,
  onOpenFile,
  onOpenLinkedNote,
  onTaskUpdate,
  onTaskCreate,
  onBacklogToggle,
  onOpenDailyNote,
}: CalendarComponentProps): React.ReactElement {
  const [view, setView] = useState<CalendarViewMode>(initialView);
  const [date, setDate] = useState<Date>(() => new Date());
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [draft, setDraft] = useState<NewTaskDraft | null>(null);
  const [dayDetail, setDayDetail] = useState<string | null>(null);
  const [backlogOpen, setBacklogOpen] = useState(initialBacklogOpen);
  const [filter, setFilter] = useState<CalendarFilter>({ ...EMPTY_FILTER, showCompleted });

  // Repetitions are generated for display only; nothing is written back.
  const expanded = useMemo(() => {
    const today = new Date();
    return expandRecurringTasks(
      tasks,
      formatIsoDate(addDays(today, -90)),
      formatIsoDate(addDays(today, 400))
    );
  }, [tasks]);

  // Filtering happens here rather than at load time, so toggling a tag is
  // instant instead of a round trip through the vault.
  const visible = useMemo(
    () => expanded.filter((task) => matchesFilter(task, filter)),
    [expanded, filter]
  );

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const task of tasks) for (const tag of task.tags) tags.add(tag);
    return [...tags].sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const index = useMemo(() => buildTaskIndex(visible), [visible]);
  const dueIndex = useMemo(() => buildDueIndex(visible), [visible]);
  const eventIndex = useMemo(() => buildEventIndex(events), [events]);
  const backlog = useMemo(() => backlogTasks(visible), [visible]);
  const byId = useMemo(() => new Map(expanded.map((task) => [task.id, task])), [expanded]);

  const holidays = useMemo(() => {
    const year = date.getFullYear();
    return holidayIndex([year - 1, year, year + 1], holidayRegion || undefined);
  }, [date.getFullYear(), holidayRegion]);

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
          case 'agenda':
            return addDays(current, direction * 7);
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
      // A generated repetition has no line in any file to write to.
      if (!task || task.virtualOf) return;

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
    (task: KanbanTask) => {
      if (task.virtualOf) return;
      onTaskUpdate(task, { completed: !task.completed });
    },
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

      <FilterBar filter={filter} availableTags={availableTags} onChange={setFilter} />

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
        {view === 'agenda' && (
          <AgendaView
            date={date}
            index={index}
            events={eventIndex}
            holidays={holidays}
            colors={taskColors}
            onSelectTask={(task) => setSelectedTaskId(task.id)}
            onCreateTask={openCreate}
            onMoveTask={moveTask}
            onToggleComplete={toggleComplete}
          />
        )}
        {view === 'week' && (
          <WeekView
            date={date}
            index={index}
            events={eventIndex}
            holidays={holidays}
            colors={taskColors}
            workloadBudgetMinutes={workloadBudgetMinutes}
            defaultTaskMinutes={defaultTaskMinutes}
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
            holidays={holidays}
            due={dueIndex}
            colors={taskColors}
            workloadBudgetMinutes={workloadBudgetMinutes}
            defaultTaskMinutes={defaultTaskMinutes}
            onSelectTask={(task) => setSelectedTaskId(task.id)}
            onCreateTask={openCreate}
            onMoveTask={moveTask}
            onShowDay={setDayDetail}
            onOpenDailyNote={onOpenDailyNote}
          />
        )}
        {view === 'year' && (
          <YearView
            date={date}
            tasks={visible}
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
