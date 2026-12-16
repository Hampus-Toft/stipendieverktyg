/**
 * # BrowserFileListFileSystem - Adapter for the `FileSystem` port (read-only)
 *
 * **Library:** none. Uses the `File` objects a web browser gives a page when
 * the user drops files on it or picks them in a file dialog.
 *
 * **What it does:** lets the kernel read the files an applicant drops on the
 * self-check page as if they were in a folder. Each file gets the path
 * `/<name>`, or `/<folder>/<name>` when a whole folder was dropped. Nothing can
 * be written: the page never changes or saves the applicant's files.
 *
 * **Why it exists:** the self-check page is a plain web page without Tauri or
 * Node, so neither of the other file system adapters works there (ADR 0011,
 * rule 1).
 *
 * **What you will find here:** {@link BrowserFileListFileSystem}, {@link DroppedFile}
 * and {@link ROOT}.
 *
 * @packageDocumentation
 */
import type { DirEntry, FileSystem } from "../../kernel/ports";

/** The folder every dropped file is in. */
export const ROOT = "/";

/**
 * The part of a browser `File` this adapter uses, so tests can pass Node's
 * `File` objects and the page can pass a `FileList`.
 */
export interface DroppedFile {
  /** The file's name. */
  name: string;
  /** The path inside a dropped folder, e.g. `Ansökan/intyg.pdf`; `""` for a single file. */
  webkitRelativePath?: string;
  /** Reads the file's bytes. */
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The dropped files, read through the `FileSystem` port. Writing throws. */
export class BrowserFileListFileSystem implements FileSystem {
  private readonly files = new Map<string, DroppedFile>();

  /** @param files - The dropped or picked files, e.g. `event.dataTransfer.files`. */
  constructor(files: Iterable<DroppedFile>) {
    for (const f of files) this.files.set(ROOT + (f.webkitRelativePath || f.name), f);
  }

  /**
   * Every file, in the order given, as the kernel's use cases take them.
   * @returns The full path and the name of each file.
   */
  list(): { path: string; name: string }[] {
    return [...this.files.entries()].map(([path, f]) => ({ path, name: f.name }));
  }

  async readFile(path: string): Promise<Uint8Array> {
    const f = this.files.get(path);
    if (!f) throw new Error(`No dropped file at ${path}`);
    return new Uint8Array(await f.arrayBuffer());
  }
  async readTextFile(path: string): Promise<string> {
    return new TextDecoder().decode(await this.readFile(path));
  }
  async readDir(path: string): Promise<DirEntry[]> {
    const prefix = path.endsWith("/") ? path : path + "/";
    const entries = new Map<string, DirEntry>();
    for (const p of this.files.keys()) {
      if (!p.startsWith(prefix)) continue;
      const [name, ...rest] = p.slice(prefix.length).split("/");
      entries.set(name, { name, isDirectory: rest.length > 0, isFile: rest.length === 0 });
    }
    return [...entries.values()];
  }
  async exists(path: string): Promise<boolean> {
    const folder = path.endsWith("/") ? path : path + "/";
    return this.files.has(path) || [...this.files.keys()].some((p) => p.startsWith(folder));
  }
  async writeFile(path: string): Promise<void> {
    throw readOnly(path);
  }
  async writeTextFile(path: string): Promise<void> {
    throw readOnly(path);
  }
  async mkdir(path: string): Promise<void> {
    throw readOnly(path);
  }
}

/** The error for any attempt to change the applicant's files. */
function readOnly(path: string): Error {
  return new Error(`The self-check page never writes files (tried ${path})`);
}
