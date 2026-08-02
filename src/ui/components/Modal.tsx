import React, { useEffect, useRef } from 'react';

import { t } from '../../i18n';

export interface ModalProps {
  title: string;
  onClose(): void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * The shell every dialog uses: overlay, header, escape key, and focus moved
 * into the dialog so keyboard users are not stranded behind it.
 */
export function Modal({ title, onClose, children, footer }: ModalProps): React.ReactElement {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const focusable = contentRef.current?.querySelector<HTMLElement>(
      'input, textarea, select, button'
    );
    focusable?.focus();
  }, []);

  return (
    <div className="kanban-calendar-modal-overlay" onClick={onClose}>
      <div
        className="kanban-calendar-modal"
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="kanban-calendar-modal-header">
          <h3>{title}</h3>
          <button
            type="button"
            className="kanban-calendar-modal-close"
            onClick={onClose}
            aria-label={t('form.close')}
          >
            ×
          </button>
        </div>
        <div className="kanban-calendar-modal-body">{children}</div>
        {footer && <div className="kanban-calendar-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
