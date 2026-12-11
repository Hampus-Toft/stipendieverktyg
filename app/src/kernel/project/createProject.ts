/**
 * # Create project — Use case
 *
 * **What it does:** starts a new project folder by copying in a ready-made
 * `blankettdefinitioner.xlsx`. The nation then edits the texts in Excel and
 * builds its forms.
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
import { DEFINITIONS_FILE, projectPaths } from "./projectFiles";

/**
 * Creates a project folder with a starting definitions workbook.
 * @param fs - File access.
 * @param dir - The folder to use (created if missing).
 * @param templateBytes - The starting `blankettdefinitioner.xlsx`.
 * @returns Full path of the new workbook.
 * @throws `UserError` if the folder already has a definitions workbook. It is never overwritten.
 */
export async function createProject(fs: FileSystem, dir: string, templateBytes: Uint8Array): Promise<string> {
  const target = projectPaths(dir).definitions;
  if (await fs.exists(target)) throw new UserError(msg("project-dialog-error-definitionsExist", { file: DEFINITIONS_FILE, folder: dir }));
  await fs.mkdir(dir);
  await fs.writeFile(target, templateBytes);
  return target;
}
