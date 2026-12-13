/**
 * # PdfLibFieldReader - Adapter for the `PdfFormFieldReader` port
 *
 * **Library:** `pdf-lib` (MIT).
 *
 * **What it does:** lists every fillable field of a PDF and its answer, i.e. the
 * field's stored value (PDF key `V`), also when the value is stored on a parent
 * field.
 *
 * **What you will find here:** {@link PdfLibFieldReader}.
 *
 * @packageDocumentation
 */
import {
  PDFArray,
  PDFButton,
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFString,
  PDFTextField,
  type PDFField,
  type PDFObject,
} from "pdf-lib";
import type { LiveFieldType, LiveFieldValue, PdfFormFieldReader } from "../../kernel/ports";

/** Our field kind for a pdf-lib field object. */
function typeOf(f: PDFField): LiveFieldType {
  if (f instanceof PDFTextField) return "text";
  if (f instanceof PDFCheckBox || f instanceof PDFRadioGroup || f instanceof PDFButton) return "button";
  if (f instanceof PDFDropdown || f instanceof PDFOptionList) return "choice";
  if (f instanceof PDFSignature) return "signature";
  return "unknown";
}

/** A field value as text: names lose their slash, strings are decoded, lists give their first item. */
function decode(v: PDFObject | undefined): string | null {
  if (!v) return null;
  if (v instanceof PDFName) return v.decodeText();
  if (v instanceof PDFString || v instanceof PDFHexString) return v.decodeText();
  if (v instanceof PDFArray) return v.size() ? decode(v.lookup(0)) : null;
  return null;
}

/** Reads fillable-field answers with pdf-lib. */
export class PdfLibFieldReader implements PdfFormFieldReader {
  async readFields(bytes: Uint8Array): Promise<LiveFieldValue[]> {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    return doc.getForm().getFields().map((f) => {
      const type = typeOf(f);
      return { name: f.getName(), type, value: type === "signature" ? null : decode(f.acroField.V()) };
    });
  }
}
