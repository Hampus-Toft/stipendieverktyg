/**
 * # PdfFormFieldReader - Port (interface)
 *
 * **What it does:** reads the answers stored in the fillable fields of a PDF,
 * for forms that are still fillable (not yet signed).
 *
 * **Why it is a port:** reading PDF form fields needs a PDF library. Behind this
 * interface the library can be replaced without touching the code that decides
 * what the answers mean.
 *
 * **What you will find here:** the {@link PdfFormFieldReader} interface and the
 * {@link LiveFieldValue} and {@link LiveFieldType} types.
 *
 * **Implemented by:** `adapters/pdf-lib/PdfLibFieldReader.ts` (pdf-lib).
 *
 * @packageDocumentation
 */

/**
 * Kind of fillable field.
 * - `text`: a text box
 * - `button`: a tick box or a radio button group
 * - `choice`: a drop-down or list
 * - `signature`: a place for a digital signature
 * - `unknown`: anything else
 */
export type LiveFieldType = "text" | "button" | "choice" | "signature" | "unknown";

/** One fillable field and its current answer. */
export interface LiveFieldValue {
  /** The field's full name, e.g. `personnummer`. */
  name: string;
  /** What kind of field it is. */
  type: LiveFieldType;
  /**
   * The answer:
   * - text and choice fields: the text, or `null` if empty
   * - buttons: the chosen state without a leading slash (`"Yes"`, `"ja"`,
   *   `"Off"` for not ticked), or `null`
   * - signature fields: always `null`
   */
  value: string | null;
}

/** Reads fillable-field answers from a PDF. */
export interface PdfFormFieldReader {
  /**
   * Lists every fillable field and its answer.
   * @param bytes - The PDF file's contents.
   * @returns One entry per field (an empty list if the PDF has no fields).
   */
  readFields(bytes: Uint8Array): Promise<LiveFieldValue[]>;
}
