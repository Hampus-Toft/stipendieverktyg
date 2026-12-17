/**
 * # Create project - Use case
 *
 * **What it does:** starts a new project folder by copying in a ready-made
 * `blanketter.json`, the definitions of every form. The nation then adapts the
 * forms in the form designer (ADR 0015) and builds them.
 *
 * **Why it is a separate use case:** a person who has just downloaded the app has
 * no definitions yet. The app ships a starting file (`resources/`), and this use
 * case puts it in place without overwriting an existing one.
 *
 * **What you will find here:** {@link createProject}.
 *
 * @packageDocumentation
 */
import type { FileSystem } from "../ports";
import { UserError } from "../model/errors";
import { msg } from "../i18n/messages";
import { DEFINITIONS_FILE, projectPaths } from "./projectFiles";

/**
 * Creates a project folder with starting definitions.
 * @param fs - File access.
 * @param dir - The folder to use (created if missing).
 * @param definitionsText - The starting `blanketter.json`.
 * @returns Full path of the new `blanketter.json`.
 * @throws `UserError` if the folder already has definitions. They are never overwritten.
 */
export async function createProject(fs: FileSystem, dir: string, definitionsText: string): Promise<string> {
  const path = projectPaths(dir).definitions;
  if (await fs.exists(path)) throw new UserError(msg("project-dialog-error-definitionsExist", { file: DEFINITIONS_FILE, folder: dir }));
  await fs.mkdir(dir);
  await fs.writeTextFile(path, definitionsText);
  return path;
}
