/**
 * # FileSystem - Port (interface)
 *
 * **What it does:** reads and writes files and folders on the user's computer.
 *
 * **Why it is a port:** the program runs in two places: inside the desktop app
 * (where files go through Tauri's file plugin) and in Node (the command line and
 * the tests). Each place reaches the disk differently. The rest of the program
 * only uses this interface, so it does not care where it runs.
 *
 * **What you will find here:** the {@link FileSystem} interface and the
 * {@link DirEntry} type for folder listings.
 *
 * **Implemented by:** `adapters/tauri/TauriFileSystem.ts` (desktop app),
 * `adapters/node/NodeFileSystem.ts` (command line and tests) and
 * `adapters/browser/BrowserFileListFileSystem.ts` (self-check page; read-only).
 *
 * @packageDocumentation
 */

/** One item in a folder listing. */
export interface DirEntry {
  /** File or folder name, without the path. */
  name: string;
  /** `true` for a folder. */
  isDirectory: boolean;
  /** `true` for an ordinary file. */
  isFile: boolean;
}

/**
 * Access to files and folders.
 *
 * @remarks
 * Paths are plain strings in the computer's own format (`C:\Users\...` on
 * Windows, `/Users/...` on Mac). The program never builds paths by hand; it uses
 * `joinPath` from `kernel/util/path.ts`, which keeps the style of the path it
 * was given.
 *
 * **Rule for implementers:** when a file cannot be read or written because
 * another program holds it (typically: the workbook is open in Excel), throw
 * `FileBusyError` from `kernel/model/errors.ts`. The program turns that into a
 * friendly "close the file in Excel and try again" message.
 */
export interface FileSystem {
  /**
   * Reads a whole file.
   * @param path - Full path of the file.
   * @returns The file's bytes.
   * @throws `FileBusyError` if another program holds the file.
   */
  readFile(path: string): Promise<Uint8Array>;

  /**
   * Creates or overwrites a file.
   * @param path - Full path of the file. The folder must exist.
   * @param data - The bytes to write.
   * @throws `FileBusyError` if another program holds the file.
   */
  writeFile(path: string, data: Uint8Array): Promise<void>;

  /**
   * Reads a text file (UTF-8).
   * @param path - Full path of the file.
   * @returns The file's text.
   */
  readTextFile(path: string): Promise<string>;

  /**
   * Creates or overwrites a text file (UTF-8).
   * @param path - Full path of the file. The folder must exist.
   * @param text - The text to write.
   */
  writeTextFile(path: string, text: string): Promise<void>;

  /**
   * Lists what is directly inside a folder (not in its subfolders).
   * @param path - Full path of the folder.
   * @returns One entry per file or subfolder, in no particular order.
   */
  readDir(path: string): Promise<DirEntry[]>;

  /**
   * Checks whether a file or folder exists.
   * @param path - Full path.
   * @returns `true` if something exists at that path.
   */
  exists(path: string): Promise<boolean>;

  /**
   * Creates a folder, including any missing parent folders.
   * Does nothing if the folder already exists.
   * @param path - Full path of the folder.
   */
  mkdir(path: string): Promise<void>;
}
