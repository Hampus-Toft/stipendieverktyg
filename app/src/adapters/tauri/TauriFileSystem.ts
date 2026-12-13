/**
 * # TauriFileSystem - Adapter for the `FileSystem` port
 *
 * **Library:** `@tauri-apps/plugin-fs` (MIT/Apache-2.0). Tauri's official file plugin.
 *
 * **What it does:** file access inside the desktop app. The app's web page
 * cannot touch the disk itself; this plugin does it on its behalf.
 *
 * **Good to know:** the app may only open folders the user has picked in a
 * folder dialog, plus the home folder (see `src-tauri/capabilities/default.json`).
 * Picked folders are remembered between runs by the `persisted-scope` plugin.
 *
 * **What you will find here:** {@link TauriFileSystem}.
 *
 * @packageDocumentation
 */
import {
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  writeFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import type { DirEntry, FileSystem } from "../../kernel/ports";
import { FileBusyError } from "../../kernel/model/errors";

/**
 * Error texts that mean "another program holds the file". Windows reports a
 * file open in Excel as a sharing or lock violation (os error 32 or 33); "access
 * denied" is treated the same way, because the user fixes it the same way: by
 * closing the file.
 */
const BUSY = /os error (32|33|5)\b|being used by another process|sharing violation|lock violation|permission denied|access is denied/i;

/** Runs a file operation, turning "file in use" errors into `FileBusyError`. */
async function guard<T>(path: string, op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (e) {
    if (BUSY.test(String(e))) throw new FileBusyError(path, e);
    throw e instanceof Error ? e : new Error(String(e));
  }
}

/** Files through Tauri's fs plugin. Each method follows the `FileSystem` port. */
export class TauriFileSystem implements FileSystem {
  readFile(path: string): Promise<Uint8Array> {
    return guard(path, () => readFile(path));
  }
  writeFile(path: string, data: Uint8Array): Promise<void> {
    return guard(path, () => writeFile(path, data));
  }
  readTextFile(path: string): Promise<string> {
    return guard(path, () => readTextFile(path));
  }
  writeTextFile(path: string, text: string): Promise<void> {
    return guard(path, () => writeTextFile(path, text));
  }
  async readDir(path: string): Promise<DirEntry[]> {
    const entries = await guard(path, () => readDir(path));
    return entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory, isFile: e.isFile }));
  }
  exists(path: string): Promise<boolean> {
    return exists(path);
  }
  async mkdir(path: string): Promise<void> {
    if (!(await exists(path))) await guard(path, () => mkdir(path, { recursive: true }));
  }
}
