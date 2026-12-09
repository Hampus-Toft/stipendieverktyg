/**
 * # Errors — Model (shared types)
 *
 * **What it is:** the kinds of errors the program raises on purpose.
 *
 * **Why it exists:** the app must tell two situations apart. Problems the user
 * can fix (a typo in the definitions, Excel holding a file open) get a plain,
 * friendly message. Real program errors are shown as "an unexpected error
 * occurred" with technical details.
 *
 * **What you will find here:** {@link UserError}, {@link DefinitionError} and
 * {@link FileBusyError}.
 *
 * @packageDocumentation
 */

/**
 * A problem the user can fix. Its message is shown exactly as written, so it
 * must be understandable without technical knowledge (and is written in Swedish,
 * like the rest of the user interface).
 */
export class UserError extends Error {
  /** @param message - What went wrong and what to do about it, in Swedish. */
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

/** A mistake in `blankettdefinitioner.xlsx`, for example an unknown row type. */
export class DefinitionError extends UserError {
  /** @param message - Which sheet and row is wrong, and why. */
  constructor(message: string) {
    super(message);
    this.name = "DefinitionError";
  }
}

/**
 * Another program holds the file, so it cannot be read or written right now.
 * Usually the workbook is open in Excel.
 *
 * @remarks
 * Thrown by `FileSystem` adapters. The use cases catch it and turn it into a
 * {@link UserError} that names the file and says to close it.
 */
export class FileBusyError extends Error {
  /**
   * @param path - The file that could not be used.
   * @param cause - The original error from the operating system, kept for debugging.
   */
  constructor(public readonly path: string, cause?: unknown) {
    super(`File is in use by another program: ${path}`);
    this.name = "FileBusyError";
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}
