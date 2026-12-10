/**
 * # Reporter — Port (interface)
 *
 * **What it does:** receives progress messages ("built form X", "applicant Y:
 * 2 warnings") while the program works.
 *
 * **Why it is a port:** the core of the program should not know whether its
 * messages end up in the app window's log or in a terminal. The app and the
 * command line each pass their own reporter.
 *
 * **What you will find here:** the {@link Reporter} interface.
 *
 * **Implemented by:** small objects in `src/ui/main.ts` and `scripts/cli.ts`.
 *
 * @packageDocumentation
 */
import type { Message } from "../i18n/messages";

/** Receives progress messages, still to be translated (see `kernel/i18n/messages.ts`). */
export interface Reporter {
  /** Ordinary progress. */
  info(message: Message | string): void;
  /** Something the user should notice. */
  warn(message: Message | string): void;
}
