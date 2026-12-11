/**
 * # Remembered settings - User interface helper
 *
 * **What it does:** remembers small choices between runs (currently: the project
 * folder), using the web view's local storage.
 *
 * **Why it never fails:** local storage can be unavailable. Then the user simply
 * picks the folder again, so errors are ignored on purpose.
 *
 * @packageDocumentation
 */
/** Prefix for every stored key, to avoid clashes. */
const PREFIX = "stipendieverktyg.";

/** A remembered value, or `null`. */
export function loadSetting(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

/** Remembers a value (silently does nothing if storage is unavailable). */
export function saveSetting(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    /* storage unavailable: the user simply picks the folder again next time */
  }
}
