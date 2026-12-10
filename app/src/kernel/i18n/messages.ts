/**
 * # Messages and translation — Kernel logic (texts)
 *
 * **What it does:** lets the program talk about what happened without choosing a
 * language. The kernel returns a {@link Message}: a key such as
 * `import-log-warning-invalidCheckDigit` plus values for its placeholders. At the
 * very end, the window, the command line or the Excel writer turns the message
 * into a sentence with {@link translate}, using the catalog of the chosen
 * language (`src/locales/en.json` or `sv.json`).
 *
 * **Why it exists:** English is the source language and every text the user sees
 * lives in the translation files, never in the code. Characters such as a-ring,
 * a-umlaut and o-umlaut appear only in `sv.json`, which removes a classic source
 * of encoding errors. It also lets tests check keys instead of wordings.
 * Decided in `docs/explanation/decisions/0004-english-source-language.md`.
 *
 * **Key format:** `<procedure>-<window>-<element>-<name>`, four parts, each ASCII
 * letters and digits in camelCase. The first three say where the text is shown;
 * the last describes the text. See {@link KEY_PATTERN}.
 *
 * **What you will find here:** {@link Message}, {@link msg}, {@link translate},
 * {@link translator}, {@link Language} and the catalog types.
 *
 * @packageDocumentation
 */

/** A language the app can show. English (`en`) is the source language. */
export type Language = "en" | "sv";

/** Every supported language, source language first. */
export const LANGUAGES: readonly Language[] = ["en", "sv"];

/** The language used when nothing else is chosen: Swedish, for the committee. */
export const DEFAULT_LANGUAGE: Language = "sv";

/**
 * A value for a placeholder: plain text, a number, another message (translated
 * first), or a list of these (each translated, then joined with "; ").
 */
export type ParamValue = string | number | Message | readonly (string | Message)[];

/** Something to tell the user, before it is put into words. */
export interface Message {
  /** The catalog key, e.g. `import-log-warning-invalidCheckDigit`. */
  key: string;
  /** Values for the `{placeholders}` in the text. */
  params?: Readonly<Record<string, ParamValue>>;
}

/** One language's texts: key to text with `{placeholders}`. */
export type Catalog = Readonly<Record<string, string>>;

/** The catalogs of every language. */
export type Catalogs = Readonly<Record<Language, Catalog>>;

/** Turns a message into a sentence in one language. */
export type Translate = (message: Message | string) => string;

/**
 * What one part of a key looks like: ASCII letters and digits in camelCase,
 * starting with a lower-case letter. A regular-expression source, so it can be
 * reused inside larger patterns.
 */
export const KEY_PART = "[a-z][a-zA-Z0-9]*";

/**
 * What every key looks like: `<procedure>-<window>-<element>-<name>`, four
 * {@link KEY_PART}s joined by `-`.
 * @example
 * ```ts
 * KEY_PATTERN.test("build-main-button-buildForms"); // true
 * ```
 */
export const KEY_PATTERN = new RegExp(`^${KEY_PART}(?:-${KEY_PART}){3}$`);

/** Placeholders in a text: `{name}`. */
const PLACEHOLDER = /\{([a-zA-Z0-9_]+)\}/g;

/**
 * Makes a message.
 * @param key - The catalog key.
 * @param params - Values for its placeholders.
 * @example
 * ```ts
 * msg("import-log-warning-witnessNotSigned", { n: 1, name: "Bo Ek" });
 * ```
 */
export function msg(key: string, params?: Record<string, ParamValue>): Message {
  return params ? { key, params } : { key };
}

/** `true` if the value is a {@link Message} (not plain text). */
export function isMessage(value: unknown): value is Message {
  return typeof value === "object" && value !== null && typeof (value as Message).key === "string";
}

/**
 * Looks a key up and fills in its placeholders.
 *
 * @remarks
 * A missing key gives the key itself, so a forgotten translation is visible but
 * never crashes the program (the locale test stops it from being merged). A
 * placeholder without a value is left as it is. Message values are translated
 * with the same catalog first; lists are joined with "; ".
 * @param catalog - The texts of one language.
 * @param key - The key, or a whole message.
 * @param params - Values for the placeholders (ignored when `key` is a message).
 * @returns The sentence.
 * @example
 * ```ts
 * translate({ "common-dialog-error-fileOpen": "{file} is open." }, "common-dialog-error-fileOpen", { file: "a.xlsx" });
 * // "a.xlsx is open."
 * ```
 */
export function translate(catalog: Catalog, key: string | Message, params: Readonly<Record<string, ParamValue>> = {}): string {
  const m = typeof key === "string" ? { key, params } : key;
  const text = catalog[m.key] ?? m.key;
  const values = m.params ?? {};
  return text.replace(PLACEHOLDER, (whole, name: string) => {
    if (!(name in values)) return whole;
    return paramText(catalog, values[name]);
  });
}

/** One placeholder value as text. */
function paramText(catalog: Catalog, v: ParamValue): string {
  if (Array.isArray(v)) return v.map((x) => paramText(catalog, x)).join("; ");
  return isMessage(v) ? translate(catalog, v) : String(v);
}

/**
 * A {@link Translate} function bound to one catalog. Plain strings pass through
 * unchanged (file names, answers and other data that is never translated).
 */
export function translator(catalog: Catalog): Translate {
  return (m) => (typeof m === "string" ? m : translate(catalog, m));
}

/** The placeholder names used in a text, e.g. `["file"]` for `"{file} is open"`. */
export function placeholdersOf(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((x) => x[1]).sort();
}

/** `true` if the text names a supported language. */
export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}
