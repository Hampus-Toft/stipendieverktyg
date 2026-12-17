/**
 * # Create project - Use case
 *
 * **What it does:** starts a new project folder by copying in a ready-made
 * `blankettdefinitioner.xlsx`. The nation then edits the texts in Excel and
 * builds its forms. With the form designer on (ADR 0015) it also writes the
 * same definitions as `blanketter.json`, which the designer edits instead.
 *
 * **Why it is a separate use case:** a person who has just downloaded the app has
 * no definitions workbook yet. The app ships one (`resources/`), and this use
 * case puts it in place without overwriting an existing one.
 *
 * **What you will find here:** {@link createProject}.
 *
 * @packageDocumentation
 */
import type { FileSystem } from "../ports";
import { UserError } from "../model/errors";
import { msg } from "../i18n/messages";
import {
  DEFINITIONS_FILE,
  DEFINITIONS_JSON_FILE,
  projectPaths,
} from "./projectFiles";

/**
 * Creates a project folder with starting definitions.
 * @param fs - File access.
 * @param dir - The folder to use (created if missing).
 * @param templateBytes - The starting `blankettdefinitioner.xlsx`.
 * @param definitionsText - The starting `blanketter.json`, written too when given (the form designer is on).
 * @returns Full path of the file to edit: `blanketter.json` when it was written, otherwise the workbook.
 * @throws `UserError` if the folder already has definitions. They are never overwritten.
 */
export async function createProject(fs: FileSystem, dir: string, templateBytes: Uint8Array, definitionsText?: string): Promise<string> {
  const paths = projectPaths(dir);
  for (const [path, file] of [[paths.definitions, DEFINITIONS_FILE], [paths.definitionsFile, DEFINITIONS_JSON_FILE]]) {
    if (await fs.exists(path)) throw new UserError(msg("project-dialog-error-definitionsExist", { file, folder: dir }));
  }
  await fs.mkdir(dir);
  await fs.writeFile(paths.definitions, templateBytes);
  if (definitionsText === undefined) return paths.definitions;
  await fs.writeTextFile(paths.definitionsFile, definitionsText);
  return paths.definitionsFile;
}
