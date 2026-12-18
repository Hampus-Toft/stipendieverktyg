/**
 * # Undo history - Kernel logic (form designer)
 *
 * **What it does:** remembers earlier states of the form definitions so the
 * form designer can undo and redo changes.
 *
 * **How:** the definitions are plain data, so a state is a copy of all of
 * them. The designer records the state *before* each change. Typing in one box
 * is one change: the designer records once when typing starts, not per letter.
 * A new change after an undo throws away the states that could be redone, as
 * in every editor.
 *
 * **What you will find here:** {@link UndoHistory}.
 *
 * @packageDocumentation
 */

/** A copy of plain data (no functions, dates or cycles). */
function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Undo and redo for plain data.
 * @typeParam T - The kind of data, e.g. `FormDefinitions`.
 */
export class UndoHistory<T> {
  private readonly undone: T[] = [];
  private readonly done: T[] = [];

  /**
   * @param limit - The most states kept for undo; older ones are forgotten.
   */
  constructor(private readonly limit = 100) {}

  /**
   * Remembers the state before a change.
   * @param state - The data as it is now; a copy is kept.
   */
  record(state: T): void {
    this.done.push(copy(state));
    if (this.done.length > this.limit) this.done.shift();
    this.undone.length = 0;
  }

  /**
   * Goes back one change.
   * @param current - The data as it is now, kept for redo.
   * @returns The earlier state, or `undefined` when there is nothing to undo.
   */
  undo(current: T): T | undefined {
    const previous = this.done.pop();
    if (previous === undefined) return undefined;
    this.undone.push(copy(current));
    return previous;
  }

  /**
   * Goes forward one undone change.
   * @param current - The data as it is now, kept for undo.
   * @returns The later state, or `undefined` when there is nothing to redo.
   */
  redo(current: T): T | undefined {
    const next = this.undone.pop();
    if (next === undefined) return undefined;
    this.done.push(copy(current));
    return next;
  }

  /** Whether there is a change to undo. */
  get canUndo(): boolean {
    return this.done.length > 0;
  }

  /** Whether there is an undone change to redo. */
  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** Forgets everything, e.g. when the definitions are read again. */
  clear(): void {
    this.done.length = 0;
    this.undone.length = 0;
  }
}
