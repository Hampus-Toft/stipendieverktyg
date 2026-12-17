/**
 * # HTML helpers - User interface helper
 *
 * **What it does:** makes text safe to put into the window's HTML, and makes
 * elements without writing HTML at all.
 *
 * **Why it exists:** file names, folder names and the texts of the forms can
 * contain any character, including `<` and `&`. Every view that writes HTML
 * uses this one function, so none can forget it.
 *
 * **What you will find here:** {@link escapeHtml} and {@link el}.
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

/**
 * Makes an element.
 * @param tag - The element's tag.
 * @param attrs - Attributes to set; `text` sets the text content.
 * @param children - Elements to put inside it; `null` is skipped.
 * @returns The element.
 * @example el("button", { type: "button", text: "OK" })
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | null)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === "text") e.textContent = value;
    else e.setAttribute(name, value);
  }
  for (const child of children) if (child) e.append(child);
  return e;
}
