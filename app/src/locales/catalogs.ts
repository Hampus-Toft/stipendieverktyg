/**
 * # Translation catalogs - Translations
 *
 * **What it is:** every text the user can see, in English (`en.json`, the source
 * language) and Swedish (`sv.json`). The code names a text only by its key; see
 * `kernel/i18n/messages.ts` for the key format and `translate()`.
 *
 * **How to add a text:** write the English text in `en.json` under a new key,
 * add the Swedish translation under the same key in `sv.json` (same
 * `{placeholders}`), and use the key in the code. `test/locales.test.ts` checks
 * that both files have the same keys and that every key is used.
 *
 * **What you will find here:** {@link CATALOGS}.
 *
 * @packageDocumentation
 */
import type { Catalogs } from "../kernel/i18n/messages";
import en from "./en.json";
import sv from "./sv.json";

/** The texts of every language, loaded once by the composition roots. */
export const CATALOGS: Catalogs = { en, sv };
