/**
 * # HTML helpers - User interface helper
 *
 * **What it does:** makes text safe to put into the window's HTML.
 *
 * **Why it exists:** file names, folder names and the texts of the forms can
 * contain any character, including `<` and `&`. Every view that writes HTML
 * uses this one function, so none can forget it.
 *
 * **What you will find here:** {@link escapeHtml}.
 *
 * @packageDocumentation
 */

/**
 * Makes text safe to put into HTML.
 * @param s - Any text.
 * @returns The text with `& < > " '` written as HTML entities.
 */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]!);
}
