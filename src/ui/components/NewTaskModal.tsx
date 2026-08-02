import React, { useState } from 'react';

import type { NewTaskOptions } from '../../parser/task-writer';
import { parseTimeSpan } from '../../syntax';
import { Modal } from './Modal';

export interface NewTaskModalProps {
  /** Day the user clicked "+" on. */
  date: string;
  /** Prefilled time when the user dropped onto an hour slot. */
  time?: string;
  lanes: readonly string[];
  onClose(): void;
  onCreate(options: NewTaskOptions): void;
}

/**
 * Create dialog.
 *
 * All of its state is local and it lives at module level, so changing the date
 * no longer remounts it and wipes the title the user has already typed.
 */
export function NewTaskModal({
  date,
  time: initialTime,
  lanes,
  onClose,
  onCreate,
}: NewTaskModalProps): React.ReactElement {
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(date);
  const [time, setTime] = useState(initialTime ?? '');
  const [tags, setTags] = useState('');
  const [listName, setListName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: React.FormEvent): void => {
    event.preventDefault();

    if (!title.trim()) {
      setError('Bitte einen Titel angeben.');
      return;
    }
    const parsedTime = parseTimeSpan(time);
    if (parsedTime === 'invalid') {
      setError('Zeit bitte als 09:30 oder 09:00-11:30 angeben.');
      return;
    }

    onCreate({
      title: title.trim(),
      date: day || undefined,
      time: parsedTime ?? undefined,
      tags: tags
        .split(/[,\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      listName: listName || undefined,
    });
    onClose();
  };

  return (
    <Modal
      title="Neue Aufgabe"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" form="kanban-calendar-new-form" className="mod-cta">
            Anlegen
          </button>
        </>
      }
    >
      <form id="kanban-calendar-new-form" onSubmit={submit}>
        <label className="kanban-calendar-field">
          <span>Titel</span>
          <input
            type="text"
            value={title}
            autoFocus
            placeholder="Was ist zu tun?"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>

        <label className="kanban-calendar-field">
          <span>Termin</span>
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </label>

        <label className="kanban-calendar-field">
          <span>Zeit (optional)</span>
          <input
            type="text"
            value={time}
            placeholder="09:30 oder 09:00-11:30"
            onChange={(event) => setTime(event.target.value)}
          />
        </label>

        <label className="kanban-calendar-field">
          <span>Tags (optional)</span>
          <input
            type="text"
            value={tags}
            placeholder="Unterricht, privat"
            onChange={(event) => setTags(event.target.value)}
          />
        </label>

        {lanes.length > 0 && (
          <label className="kanban-calendar-field">
            <span>Liste</span>
            <select value={listName} onChange={(event) => setListName(event.target.value)}>
              <option value="">Erste offene Spalte</option>
              {lanes.map((lane) => (
                <option key={lane} value={lane}>
                  {lane}
                </option>
              ))}
            </select>
          </label>
        )}

        {error && <p className="kanban-calendar-error">{error}</p>}
      </form>
    </Modal>
  );
}
