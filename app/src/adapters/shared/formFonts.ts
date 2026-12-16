/**
 * # Form fonts - Adapter helper (shared)
 *
 * **What it is:** the font files the forms are drawn with, one per style
 * (regular, bold, italic). They are Noto Sans, an open-licence font (SIL Open
 * Font License) that covers every Latin letter, Vietnamese included, so an
 * applicant named "Nguyễn" can write their name.
 *
 * **Why it is shared:** the text measurer and the PDF drawer must use the very
 * same font, or measured and drawn widths would differ. The composition roots
 * load the files once (`loadNodeFormFonts` in `composition/node.ts`,
 * `loadTauriFormFonts` in `composition/tauri.ts`) and hand the same bytes to both.
 * The font ships with the app, so building forms works offline.
 *
 * **What you will find here:** {@link FormFontFiles} and {@link FORM_FONT_FILES}.
 *
 * @packageDocumentation
 */
import type { FontStyle } from "../../kernel/model/layout";

/** The contents of one TrueType font file per style. */
export type FormFontFiles = Record<FontStyle, Uint8Array>;

/**
 * Where each style's font file lives inside the npm package
 * `@expo-google-fonts/noto-sans`, which packages Google's Noto Sans files.
 * The Node wiring resolves these paths; the app's wiring imports the same
 * files with `?url` (Vite needs literal import paths, so it repeats them).
 */
export const FORM_FONT_FILES: Record<FontStyle, string> = {
  regular: "@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf",
  bold: "@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf",
  italic: "@expo-google-fonts/noto-sans/400Regular_Italic/NotoSans_400Regular_Italic.ttf",
};
