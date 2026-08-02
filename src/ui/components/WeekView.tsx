import React, { useMemo, useRef } from 'react';

import { weekDays, type GridDay } from '../../calendar/date-utils';
import { eventsOn, type EventIndex, type OverlayEvent } from '../../calendar/event-index';
import { layoutBlocks, spanningHours, type TimeBlock } from '../../calendar/layout';
import { tasksOn, type TaskIndex } from '../../calendar/task-index';
import { dayWorkload, formatMinutes } from '../../calendar/workload';
import { t } from '../../i18n';
import { displayTime, minutesToTime, timeToMinutes, type TimeSpan } from '../../syntax';
import type { KanbanTask, TaskColorConfig } from '../../types';
import { readableTextColor, resolveTaskColor } from '../colors';
import { useDropTarget } from '../use-drop-target';

/** Pixels per hour. Mirrored in styles.css as `--kc-hour-height`. */
const HOUR_HEIGHT = 44;
/** A card with a start but no end still needs to be tall enough to read. */
const DEFAULT_DURATION_MIN = 30;
/** Dropping snaps to this grid, so blocks line up. */
const SNAP_MIN = 15;

const DEFAULT_FROM_HOUR = 8;
const DEFAULT_TO_HOUR = 18;

export interface WeekViewProps {
  date: Date;
  index: TaskIndex;
  events: EventIndex;
  /** Public holiday names by ISO day. */
  holidays: ReadonlyMap<string, string>;
  colors: readonly TaskColorConfig[];
  workloadBudgetMinutes: number;
  defaultTaskMinutes: number;
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string, time?: string): void;
  /** `startMinutes` omitted means "all day": the time marker is removed. */
  onMoveTask(taskId: string, iso: string, startMinutes?: number): void;
}

interface TimedEntry {
  task: KanbanTask;
  block: TimeBlock;
  /** Pre-rendered so the chip does not have to re-narrow `task.time`. */
  label: string;
}

/** An overlay event that has a time, narrowed so no assertion is needed. */
type TimedEvent = OverlayEvent & { time: TimeSpan };

function isTimed(event: OverlayEvent): event is TimedEvent {
  return event.time !== undefined;
}

/** Splits a day's tasks into the time grid and the all-day strip above it. */
function splitByTime(tasks: readonly KanbanTask[]): {
  timed: TimedEntry[];
  allDay: KanbanTask[];
} {
  const timed: TimedEntry[] = [];
  const allDay: KanbanTask[] = [];

  for (const task of tasks) {
    if (!task.time) {
      allDay.push(task);
      continue;
    }
    const startMin = timeToMinutes(task.time.start);
    const endMin = task.time.end ? timeToMinutes(task.time.end) : startMin + DEFAULT_DURATION_MIN;
    timed.push({
      task,
      block: { startMin, endMin: Math.max(endMin, startMin + 15) },
      label: displayTime(task.time),
    });
  }

  return { timed, allDay };
}

/** Time block for a subscribed calendar entry. */
function eventBlock(event: TimedEvent): TimeBlock {
  const startMin = timeToMinutes(event.time.start);
  const endMin = event.time.end ? timeToMinutes(event.time.end) : startMin + 60;
  return { startMin, endMin: Math.max(endMin, startMin + 15) };
}

/**
 * The week as a real time grid.
 *
 * This is what the calendar can show and the Kanban board cannot: not only
 * *that* Thursday has five things on it, but that three of them collide at
 * 14:00. The parser has been reading `@@{09:00-11:30}` all along — until now
 * nothing displayed it.
 */
export function WeekView({
  date,
  index,
  events,
  holidays,
  colors,
  workloadBudgetMinutes,
  defaultTaskMinutes,
  onSelectTask,
  onCreateTask,
  onMoveTask,
}: WeekViewProps): React.ReactElement {
  const days = weekDays(date);
  const weekKey = days.map((day) => day.iso).join();

  const perDay = useMemo(
    () =>
      days.map((day) => ({
        day,
        ...splitByTime(tasksOn(index, day.iso)),
        events: eventsOn(events, day.iso),
      })),
    // `days` is derived from `date`; keying on the ISO span keeps this stable
    // across renders that did not change the week.
    [weekKey, index, events]
  );

  const { fromHour, toHour } = spanningHours(
    [
      ...perDay.flatMap((entry) => entry.timed.map((timed) => timed.block)),
      ...perDay.flatMap((entry) => entry.events.filter(isTimed).map(eventBlock)),
    ],
    DEFAULT_FROM_HOUR,
    DEFAULT_TO_HOUR
  );

  const hours = Array.from({ length: toHour - fromHour }, (_, offset) => fromHour + offset);
  const gridHeight = hours.length * HOUR_HEIGHT;

  return (
    <div className="kanban-calendar-week">
      <div className="kanban-calendar-week-head">
        <div className="kanban-calendar-gutter" />
        {days.map((day) => {
          const workload = dayWorkload(
            tasksOn(index, day.iso),
            workloadBudgetMinutes,
            defaultTaskMinutes
          );
          return (
          <div
            key={day.iso}
            className={`kanban-calendar-week-day${day.isToday ? ' is-today' : ''}${
              day.isWeekend ? ' is-weekend' : ''
            }${holidays.has(day.iso) ? ' is-holiday' : ''}`}
            title={holidays.get(day.iso)}
          >
            <span className="kanban-calendar-weekday">
              {day.date.toLocaleDateString(undefined, { weekday: 'short' })}
            </span>
            <span className="kanban-calendar-day-number">{day.date.getDate()}</span>
            {workloadBudgetMinutes > 0 && workload.minutes > 0 && (
              <span
                className={`kanban-calendar-workload-label${
                  workload.overloaded ? ' is-overloaded' : ''
                }`}
                title={t('calendar.workload', {
                  duration: formatMinutes(workload.minutes),
                  count: workload.count,
                })}
              >
                {formatMinutes(workload.minutes)}
              </span>
            )}
            <button
              type="button"
              className="kanban-calendar-add"
              title={t('calendar.addTask')}
              onClick={() => onCreateTask(day.iso)}
            >
              +
            </button>
          </div>
          );
        })}
      </div>

      <div className="kanban-calendar-allday">
        <div className="kanban-calendar-gutter">{t('calendar.allDay')}</div>
        {perDay.map((entry) => (
          <AllDayCell
            key={entry.day.iso}
            day={entry.day}
            tasks={entry.allDay}
            events={entry.events.filter((event) => !event.time)}
            colors={colors}
            onSelectTask={onSelectTask}
            onMoveTask={onMoveTask}
          />
        ))}
      </div>

      <div className="kanban-calendar-week-body">
        <div className="kanban-calendar-gutter" style={{ height: gridHeight }}>
          {hours.map((hour) => (
            <div key={hour} className="kanban-calendar-hour-label" style={{ height: HOUR_HEIGHT }}>
              {String(hour).padStart(2, '0')}:00
            </div>
          ))}
        </div>

        {perDay.map((entry) => (
          <DayColumn
            key={entry.day.iso}
            day={entry.day}
            entries={entry.timed}
            events={entry.events.filter(isTimed)}
            isHoliday={holidays.has(entry.day.iso)}
            colors={colors}
            fromHour={fromHour}
            hours={hours.length}
            onSelectTask={onSelectTask}
            onCreateTask={onCreateTask}
            onMoveTask={onMoveTask}
          />
        ))}
      </div>
    </div>
  );
}

function AllDayCell({
  day,
  tasks,
  events,
  colors,
  onSelectTask,
  onMoveTask,
}: {
  day: GridDay;
  tasks: readonly KanbanTask[];
  events: readonly OverlayEvent[];
  colors: readonly TaskColorConfig[];
  onSelectTask(task: KanbanTask): void;
  onMoveTask(taskId: string, iso: string, startMinutes?: number): void;
}): React.ReactElement {
  const drop = useDropTarget((taskId) => onMoveTask(taskId, day.iso));

  return (
    <div
      className={`kanban-calendar-allday-cell${drop.isOver ? ' is-drop-target' : ''}${
        day.isWeekend ? ' is-weekend' : ''
      }`}
      {...drop.handlers}
    >
      {events.map((event) => (
        <div
          key={event.uid}
          className="kanban-calendar-event is-allday"
          style={{ borderColor: event.color }}
          title={`${event.title} · ${event.sourceName}`}
        >
          {event.title}
        </div>
      ))}
      {tasks.map((task) => (
        <AllDayChip key={task.id} task={task} colors={colors} onSelect={onSelectTask} />
      ))}
    </div>
  );
}

function AllDayChip({
  task,
  colors,
  onSelect,
}: {
  task: KanbanTask;
  colors: readonly TaskColorConfig[];
  onSelect(task: KanbanTask): void;
}): React.ReactElement {
  const background = resolveTaskColor(task, colors);
  return (
    <div
      className={`kanban-calendar-task is-compact${task.completed ? ' is-completed' : ''}`}
      style={background ? { backgroundColor: background, color: readableTextColor(background) } : {}}
      title={task.description}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', task.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onSelect(task)}
    >
      <span className="kanban-calendar-task-description">{task.description}</span>
    </div>
  );
}

function DayColumn({
  day,
  entries,
  events,
  isHoliday,
  colors,
  fromHour,
  hours,
  onSelectTask,
  onCreateTask,
  onMoveTask,
}: {
  day: GridDay;
  entries: TimedEntry[];
  events: readonly TimedEvent[];
  isHoliday: boolean;
  colors: readonly TaskColorConfig[];
  fromHour: number;
  hours: number;
  onSelectTask(task: KanbanTask): void;
  onCreateTask(iso: string, time?: string): void;
  onMoveTask(taskId: string, iso: string, startMinutes?: number): void;
}): React.ReactElement {
  const columnRef = useRef<HTMLDivElement>(null);
  const placements = layoutBlocks(entries.map((entry) => entry.block));
  const height = hours * HOUR_HEIGHT;

  /** Turns a pointer position inside the column into a snapped clock time. */
  const minutesAt = (clientY: number): number => {
    const bounds = columnRef.current?.getBoundingClientRect();
    if (!bounds) return fromHour * 60;
    const offset = Math.max(0, Math.min(bounds.height, clientY - bounds.top));
    const raw = fromHour * 60 + (offset / HOUR_HEIGHT) * 60;
    return Math.max(0, Math.min(24 * 60 - SNAP_MIN, Math.round(raw / SNAP_MIN) * SNAP_MIN));
  };

  return (
    <div
      ref={columnRef}
      className={`kanban-calendar-day-column${day.isToday ? ' is-today' : ''}${
        day.isWeekend ? ' is-weekend' : ''
      }${isHoliday ? ' is-holiday' : ''}`}
      style={{ height }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(event) => {
        event.preventDefault();
        const taskId = event.dataTransfer.getData('text/plain');
        if (taskId) onMoveTask(taskId, day.iso, minutesAt(event.clientY));
      }}
      onDoubleClick={(event) => onCreateTask(day.iso, minutesToTime(minutesAt(event.clientY)))}
    >
      {Array.from({ length: hours }, (_, offset) => (
        <div key={offset} className="kanban-calendar-hour-line" style={{ height: HOUR_HEIGHT }} />
      ))}

      {/*
        Fixed appointments sit behind the tasks at full width. Seeing the
        occupied part of the day is the whole point of the overlay, so they
        must not compete with the tasks for horizontal space.
      */}
      {events.map((event) => {
        const block = eventBlock(event);
        return (
          <div
            key={event.uid}
            className="kanban-calendar-event"
            style={{
              top: ((block.startMin - fromHour * 60) / 60) * HOUR_HEIGHT,
              height: Math.max(((block.endMin - block.startMin) / 60) * HOUR_HEIGHT, 14),
              borderColor: event.color,
              backgroundColor: `color-mix(in srgb, ${event.color} 18%, transparent)`,
            }}
            title={[
              event.title,
              event.location,
              event.sourceName,
              event.approximateZone ? t('calendar.timezoneApproximate') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          >
            <span className="kanban-calendar-event-title">{event.title}</span>
          </div>
        );
      })}

      {entries.map((entry, position) => (
        <TimeBlockChip
          key={entry.task.id}
          entry={entry}
          placement={placements[position]}
          colors={colors}
          fromHour={fromHour}
          onSelect={onSelectTask}
        />
      ))}
    </div>
  );
}

function TimeBlockChip({
  entry,
  placement,
  colors,
  fromHour,
  onSelect,
}: {
  entry: TimedEntry;
  placement: { column: number; columnCount: number };
  colors: readonly TaskColorConfig[];
  fromHour: number;
  onSelect(task: KanbanTask): void;
}): React.ReactElement {
  const { task, block } = entry;
  const background = resolveTaskColor(task, colors);
  const width = 100 / placement.columnCount;

  const style: React.CSSProperties = {
    top: ((block.startMin - fromHour * 60) / 60) * HOUR_HEIGHT,
    height: Math.max(((block.endMin - block.startMin) / 60) * HOUR_HEIGHT, 18),
    left: `${placement.column * width}%`,
    width: `calc(${width}% - 2px)`,
    ...(background ? { backgroundColor: background, color: readableTextColor(background) } : {}),
  };

  return (
    <div
      className={`kanban-calendar-block${task.completed ? ' is-completed' : ''}`}
      style={style}
      title={`${entry.label} ${task.description}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', task.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onSelect(task)}
    >
      <span className="kanban-calendar-block-time">{entry.label}</span>
      <span className="kanban-calendar-block-title">{task.description}</span>
    </div>
  );
}
