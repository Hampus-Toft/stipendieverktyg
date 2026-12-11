/**
 * # Path helpers - Utility
 *
 * **What it is:** small functions for building and splitting file paths.
 *
 * **Why it exists:** the core of the program must work with Windows paths
 * (`C:\Users\...`) and Mac/Linux paths (`/Users/...`) without calling any
 * platform API. These helpers only look at the text of the path and keep
 * whatever style they were given.
 *
 * **What you will find here:** {@link joinPath}, {@link baseName},
 * {@link parentPath}, {@link extension} and {@link cleanPathInput}.
 *
 * @packageDocumentation
 */

/** The separator style of a path: backslash for Windows-style paths, else slash. */
function sep(base: string): string {
  return base.includes("\\") && !base.includes("/") ? "\\" : "/";
}

/**
 * Joins a folder path and names, in the folder path's own style.
 * @example
 * ```ts
 * joinPath("C:\\Stipendier\\HT26", "inkommet"); // "C:\\Stipendier\\HT26\\inkommet"
 * joinPath("/Users/anna/", "HT26", "a.pdf");     // "/Users/anna/HT26/a.pdf"
 * ```
 */
export function joinPath(base: string, ...parts: string[]): string {
  const s = sep(base);
  let out = base.replace(/[\\/]+$/, "");
  for (const p of parts) {
    if (!p) continue;
    out += s + p.replace(/^[\\/]+|[\\/]+$/g, "");
  }
  return out;
}

/**
 * The last part of a path (file or folder name).
 * @example
 * ```ts
 * baseName("C:\\HT26\\inkommet\\"); // "inkommet"
 * ```
 */
export function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const i = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return i >= 0 ? trimmed.slice(i + 1) : trimmed;
}

/**
 * The folder that contains a path.
 * @example
 * ```ts
 * parentPath("/a/b/c"); // "/a/b"
 * ```
 */
export function parentPath(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const i = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return i > 0 ? trimmed.slice(0, i) : trimmed;
}

/**
 * A file name's ending, in lower case with the dot; `""` if there is none.
 * @example
 * ```ts
 * extension("Foto.JPG"); // ".jpg"
 * ```
 */
export function extension(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i).toLowerCase() : "";
}

/**
 * Tidies a path typed or pasted by a user: removes spaces around it and the
 * quotation marks that Windows Explorer adds when copying a path.
 */
export function cleanPathInput(input: string): string {
  return input.trim().replace(/^"+|"+$/g, "").trim();
}
