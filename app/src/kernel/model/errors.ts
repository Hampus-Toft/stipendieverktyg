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
import type { Message, Translate } from "../i18n/messages";

/**
 * A problem the user can fix. Its text is shown exactly as written, so it must
 * be understandable without technical knowledge. It is given as a
 * {@link Message} (a catalog key and values), which the window or command line
 * translates into the chosen language.
 */
export class UserError extends Error {
  /** What went wrong and what to do about it, still to be translated. */
  readonly text: Message | string;
  /** Further lines shown under the text, e.g. one per mistake in the definitions. */
  readonly details: readonly (Message | string)[];

  /**
   * @param text - What went wrong and what to do about it.
   * @param details - Further lines, e.g. one per mistake found.
   */
  constructor(text: Message | string, details: readonly (Message | string)[] = []) {
    super(typeof text === "string" ? text : `${text.key} ${JSON.stringify(text.params ?? {})}`);
    this.name = "UserError";
    this.text = text;
    this.details = details;
  }

  /**
   * The whole message in one language: the text, then each detail on its own line.
   * @param t - Translates into the chosen language.
   */
  toText(t: Translate): string {
    return [t(this.text), ...this.details.map((d) => "  - " + t(d))].join("\n");
  }
}

/** A mistake in `blankettdefinitioner.xlsx`, for example an unknown row type. */
export class DefinitionError extends UserError {
  /**
   * @param text - Which sheet and row is wrong, and why.
   * @param details - One line per mistake, when there are several.
   */
  constructor(text: Message | string, details: readonly (Message | string)[] = []) {
    super(text, details);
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
