/**
 * # NodeFileSystem - Adapter for the `FileSystem` port
 *
 * **Library:** none (Node's built-in `fs`).
 *
 * **What it does:** file access for the command line and the tests.
 *
 * **What you will find here:** {@link NodeFileSystem}.
 *
 * @packageDocumentation
 */
import { promises as fs } from "node:fs";
import type { DirEntry, FileSystem } from "../../kernel/ports";
import { FileBusyError } from "../../kernel/model/errors";

/**
 * Error codes that mean "another program holds the file". No permission is
 * treated the same way: either way the user has to close the file or free it.
 */
const BUSY = new Set(["EBUSY", "EPERM", "EACCES"]);

/** Runs a file operation, turning "file in use" errors into `FileBusyError`. */
async function guard<T>(path: string, op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (e) {
    if (BUSY.has((e as NodeJS.ErrnoException).code ?? "")) throw new FileBusyError(path, e);
    throw e;
  }
}

/** Files through Node's `fs` module. Each method follows the `FileSystem` port. */
export class NodeFileSystem implements FileSystem {
  async readFile(path: string): Promise<Uint8Array> {
    return new Uint8Array(await guard(path, () => fs.readFile(path)));
  }
  async writeFile(path: string, data: Uint8Array): Promise<void> {
    await guard(path, () => fs.writeFile(path, data));
  }
  async readTextFile(path: string): Promise<string> {
    return guard(path, () => fs.readFile(path, "utf8"));
  }
  async writeTextFile(path: string, text: string): Promise<void> {
    await guard(path, () => fs.writeFile(path, text, "utf8"));
  }
  async readDir(path: string): Promise<DirEntry[]> {
    const entries = await fs.readdir(path, { withFileTypes: true });
    return entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory(), isFile: e.isFile() }));
  }
  async exists(path: string): Promise<boolean> {
    try {
      await fs.stat(path);
      return true;
    } catch {
      return false;
    }
  }
  async mkdir(path: string): Promise<void> {
    await fs.mkdir(path, { recursive: true });
  }
}
