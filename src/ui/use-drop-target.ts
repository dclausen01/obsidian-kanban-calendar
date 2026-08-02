import { useState, type DragEvent } from 'react';

export interface DropTarget {
  /** `true` while a card hovers over the target, for the highlight class. */
  isOver: boolean;
  handlers: {
    onDragOver(event: DragEvent): void;
    onDragLeave(event: DragEvent): void;
    onDrop(event: DragEvent): void;
  };
}

/**
 * Drop handling for a day cell or an hour slot.
 *
 * Only the dragged card's id travels in the DataTransfer. The old code
 * serialised the whole task object and reconstructed it on drop, which meant a
 * dropped card carried a stale copy of itself.
 */
export function useDropTarget(onDropTask: (taskId: string) => void): DropTarget {
  const [isOver, setIsOver] = useState(false);

  return {
    isOver,
    handlers: {
      onDragOver(event) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (!isOver) setIsOver(true);
      },
      onDragLeave() {
        if (isOver) setIsOver(false);
      },
      onDrop(event) {
        event.preventDefault();
        setIsOver(false);
        const taskId = event.dataTransfer.getData('text/plain');
        if (taskId) onDropTask(taskId);
      },
    },
  };
}
