import React, { useState } from 'react';

import { t } from '../../i18n';
import { displayTime, parseTimeSpan } from '../../syntax';
import type { TaskUpdate } from '../../parser/task-writer';
import type { KanbanTask } from '../../types';
import { tagColor } from '../colors';
import { Modal } from './Modal';

export interface TaskDetailModalProps {
  task: KanbanTask;
  onClose(): void;
  onUpdate(task: KanbanTask, update: TaskUpdate): void;
  onOpenFile(task: KanbanTask): void;
  onOpenLinkedNote(noteName: string): void;
}

export function TaskDetailModal({
  task,
  onClose,
  onUpdate,
  onOpenFile,
  onOpenLinkedNote,
}: TaskDetailModalProps): React.ReactElement {
  const [editing, setEditing] = useState(false);

  // Keyed by task id, so switching cards resets the form without an effect.
  return editing ? (
    <TaskEditForm
      key={task.id}
      task={task}
      onCancel={() => setEditing(false)}
      onSubmit={(update) => {
        onUpdate(task, update);
        onClose();
      }}
      onClose={onClose}
    />
  ) : (
    <TaskDetails
      task={task}
      onClose={onClose}
      onEdit={() => setEditing(true)}
      onOpenFile={onOpenFile}
      onOpenLinkedNote={onOpenLinkedNote}
    />
  );
}

function TaskDetails({
  task,
  onClose,
  onEdit,
  onOpenFile,
  onOpenLinkedNote,
}: {
  task: KanbanTask;
  onClose(): void;
  onEdit(): void;
  onOpenFile(task: KanbanTask): void;
  onOpenLinkedNote(noteName: string): void;
}): React.ReactElement {
  return (
    <Modal
      title={t('task.details')}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onEdit}>
            {t('task.edit')}
          </button>
          {task.linkedNote && (
            <button
              type="button"
              onClick={() => {
                onOpenLinkedNote(task.linkedNote as string);
                onClose();
              }}
              title={t('task.openNoteTooltip', { name: task.linkedNote })}
            >
              {t('task.openNote')}
            </button>
          )}
          <button
            type="button"
            className="mod-cta"
            onClick={() => {
              onOpenFile(task);
              onClose();
            }}
          >
            {t('task.openBoard')}
          </button>
        </>
      }
    >
      <div className={`kanban-calendar-status${task.completed ? ' is-completed' : ''}`}>
        {task.completed ? t('task.statusDone') : t('task.statusOpen')}
      </div>

      <p className="kanban-calendar-detail-title">{task.description}</p>

      <dl className="kanban-calendar-detail-list">
        {task.date && (
          <>
            <dt>{t('task.date')}</dt>
            <dd>
              {task.date}
              {task.endDate && ` – ${task.endDate}`}
              {task.time && `, ${displayTime(task.time)}`}
            </dd>
          </>
        )}
        {task.dueDate && (
          <>
            <dt>{t('task.due')}</dt>
            <dd>{task.dueDate}</dd>
          </>
        )}
        {task.repeat && (
          <>
            <dt>{t('task.repeat')}</dt>
            <dd>{task.repeat}</dd>
          </>
        )}
        {task.progress.total > 0 && (
          <>
            <dt>{t('task.subtasks')}</dt>
            <dd>
              {t('task.subtaskProgress', {
                done: task.progress.done,
                total: task.progress.total,
              })}
            </dd>
          </>
        )}
        {task.listName && (
          <>
            <dt>{t('task.list')}</dt>
            <dd>{task.listName}</dd>
          </>
        )}
        <dt>{t('task.file')}</dt>
        <dd>{task.source}</dd>
      </dl>

      {task.tags.length > 0 && (
        <div className="kanban-calendar-tags-container">
          {task.tags.map((tag) => (
            <span key={tag} className="kanban-calendar-tag" style={{ backgroundColor: tagColor(tag) }}>
              {tag}
            </span>
          ))}
        </div>
      )}
    </Modal>
  );
}

function TaskEditForm({
  task,
  onCancel,
  onSubmit,
  onClose,
}: {
  task: KanbanTask;
  onCancel(): void;
  onSubmit(update: TaskUpdate): void;
  onClose(): void;
}): React.ReactElement {
  // The raw title, not the cleaned description: editing must not silently drop
  // a `[[wikilink]]` or the bold markers the card was written with.
  const [title, setTitle] = useState(task.title);
  const [date, setDate] = useState(task.date ?? '');
  const [endDate, setEndDate] = useState(task.endDate ?? '');
  const [dueDate, setDueDate] = useState(task.dueDate ?? '');
  const [time, setTime] = useState(task.time ? displayTime(task.time) : '');
  const [completed, setCompleted] = useState(task.completed);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: React.FormEvent): void => {
    event.preventDefault();

    const parsedTime = parseTimeSpan(time);
    if (parsedTime === 'invalid') {
      setError(t('form.errorTime'));
      return;
    }

    const update: TaskUpdate = {};
    if (title !== task.title) update.title = title;
    if (date !== (task.date ?? '')) update.date = date || null;
    if (endDate !== (task.endDate ?? '')) update.endDate = endDate || null;
    if (dueDate !== (task.dueDate ?? '')) update.dueDate = dueDate || null;
    if (completed !== task.completed) update.completed = completed;

    const currentTime = task.time ? displayTime(task.time) : '';
    if (time.trim() !== currentTime) update.time = parsedTime;

    if (Object.keys(update).length === 0) {
      onCancel();
      return;
    }
    onSubmit(update);
  };

  return (
    <Modal
      title={t('task.edit')}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onCancel}>
            {t('form.cancel')}
          </button>
          <button type="submit" form="kanban-calendar-edit-form" className="mod-cta">
            {t('form.save')}
          </button>
        </>
      }
    >
      <form id="kanban-calendar-edit-form" onSubmit={submit}>
        <label className="kanban-calendar-field">
          <span>{t('form.title')}</span>
          <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>

        <label className="kanban-calendar-field">
          <span>{t('form.date')}</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>

        <label className="kanban-calendar-field">
          <span>{t('form.endDate')}</span>
          <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>

        <label className="kanban-calendar-field">
          <span>{t('form.dueDate')}</span>
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </label>

        <label className="kanban-calendar-field">
          <span>{t('form.time')}</span>
          <input
            type="text"
            value={time}
            placeholder={t('form.timePlaceholder')}
            onChange={(event) => setTime(event.target.value)}
          />
        </label>

        <label className="kanban-calendar-field is-inline">
          <input
            type="checkbox"
            checked={completed}
            onChange={(event) => setCompleted(event.target.checked)}
          />
          <span>{t('form.done')}</span>
        </label>

        {error && <p className="kanban-calendar-error">{error}</p>}
      </form>
    </Modal>
  );
}
