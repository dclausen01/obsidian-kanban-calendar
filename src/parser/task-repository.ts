/**
 * The bridge between the pure parser/writer and the Obsidian vault.
 *
 * Everything that touches files lives here, which is what keeps
 * `kanban-parser.ts` and `task-writer.ts` testable without a vault.
 */
import { TFile, Vault } from 'obsidian';

import type { KanbanTask } from '../types';
import { extractListNames, parseBoard, type ParseOptions } from './kanban-parser';
import {
  applyTaskUpdate,
  insertTask,
  type NewTaskOptions,
  type TaskUpdate,
  type WriteFailure,
  type WriteResult,
} from './task-writer';

export type { WriteFailure, WriteResult, TaskUpdate, NewTaskOptions };

export class TaskRepository {
  private readonly vault: Vault;
  private readonly parseOptions: () => ParseOptions;

  /** Parsed tasks per file path, so a single edit does not re-read the vault. */
  private cache = new Map<string, KanbanTask[]>();

  constructor(vault: Vault, parseOptions: () => ParseOptions = () => ({})) {
    this.vault = vault;
    this.parseOptions = parseOptions;
  }

  /**
   * Files that may hold cards: the configured board, or every markdown file
   * when none is configured.
   */
  private targetFiles(boardPath?: string): TFile[] {
    if (boardPath) {
      const file = this.vault.getAbstractFileByPath(boardPath);
      return file instanceof TFile ? [file] : [];
    }
    return this.vault.getMarkdownFiles();
  }

  /** `true` if a change to `file` can affect the calendar. */
  isRelevant(file: TFile, boardPath?: string): boolean {
    if (file.extension !== 'md') return false;
    return boardPath ? file.path === boardPath : true;
  }

  /**
   * Reads one file into the cache.
   *
   * `cachedRead` rather than `read`: Obsidian's plugin guidelines ask for it
   * whenever the content is only displayed, and it avoids hitting the disk for
   * files Obsidian already has in memory.
   */
  async loadFile(file: TFile): Promise<KanbanTask[]> {
    const content = await this.vault.cachedRead(file);
    const tasks = parseBoard(content, file.path, this.parseOptions());
    this.cache.set(file.path, tasks);
    return tasks;
  }

  /** Drops a file from the cache, e.g. after it was deleted or renamed. */
  forget(path: string): void {
    this.cache.delete(path);
  }

  /** Clears everything, e.g. after the board setting changed. */
  invalidate(): void {
    this.cache.clear();
  }

  /** Every known task, reading only the files that are not cached yet. */
  async loadAll(boardPath?: string): Promise<KanbanTask[]> {
    const files = this.targetFiles(boardPath);
    const wanted = new Set(files.map((file) => file.path));

    for (const path of this.cache.keys()) {
      if (!wanted.has(path)) this.cache.delete(path);
    }

    await Promise.all(
      files.filter((file) => !this.cache.has(file.path)).map((file) => this.loadFile(file))
    );

    const tasks: KanbanTask[] = [];
    for (const file of files) {
      const cached = this.cache.get(file.path);
      if (cached) tasks.push(...cached);
    }
    return tasks;
  }

  /** Lane names across the target files, sorted for a stable settings list. */
  async listLanes(boardPath?: string): Promise<string[]> {
    const names = new Set<string>();
    for (const file of this.targetFiles(boardPath)) {
      const content = await this.vault.cachedRead(file);
      for (const name of extractListNames(content)) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }

  /**
   * Applies a change to a card.
   *
   * Uses `Vault.process`, which reads and writes under one lock, so a
   * concurrent edit in the editor cannot be overwritten by a stale copy.
   */
  async update(task: KanbanTask, update: TaskUpdate): Promise<WriteResult> {
    const file = this.vault.getAbstractFileByPath(task.source);
    if (!(file instanceof TFile)) return { ok: false, reason: 'not-found' };

    let result: WriteResult = { ok: false, reason: 'not-found' };
    await this.vault.process(file, (content) => {
      result = applyTaskUpdate(content, task, update);
      return result.ok ? result.content : content;
    });

    if (result.ok) this.forget(file.path);
    return result;
  }

  /** Appends a new card to a board file. */
  async create(path: string, options: NewTaskOptions): Promise<WriteResult> {
    const file = this.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return { ok: false, reason: 'not-found' };

    let result: WriteResult = { ok: false, reason: 'not-found' };
    await this.vault.process(file, (content) => {
      result = insertTask(content, options);
      return result.ok ? result.content : content;
    });

    if (result.ok) this.forget(file.path);
    return result;
  }
}
