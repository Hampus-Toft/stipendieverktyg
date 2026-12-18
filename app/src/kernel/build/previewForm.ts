/**
 * # Preview a form - Use case
 *
 * **What it does:** builds one form in one language in memory and draws its
 * pages as pictures, for the form designer's live preview (ADR 0015, rule 5).
 * Nothing is written to disk, and `mallar/index.json` is not touched.
 *
 * **Why it builds the real PDF:** the preview uses the same layout engine and
 * the same PDF renderer as *Build forms*, and then draws the PDF the way the
 * importer does (`PdfPageRasterizer`). So the preview cannot differ from the
 * printed form, and there is no second drawing code to keep in step. The
 * pictures are grey, as the rasterizer draws them.
 *
 * **When the form has problems:** the problems are returned and no pages are
 * drawn, because a form with, say, two fields of the same name cannot be
 * built. The designer keeps showing the last good preview next to the problems.
 *
 * **What you will find here:** {@link previewForm}, {@link PreviewPorts} and
 * {@link FormPreview}.
 *
 * @packageDocumentation
 */
import type { BuildPorts, GrayImage, PdfPageRasterizer } from "../ports";
import type { FormDefinitions } from "../model/formDefinition";
import { DefinitionError } from "../model/errors";
import type { Message } from "../i18n/messages";
import { layOutForm } from "./buildForms";
import type { Lang } from "./layoutEngine";
import { validateForm, validateRequirements, type DefinitionProblem } from "./validate";

/** The adapters a preview needs: those that lay out and draw a form, and one that draws PDF pages as pictures. */
export type PreviewPorts = Pick<BuildPorts, "metrics" | "renderer" | "hasher" | "markers"> & {
  /** Draws the built PDF's pages. */
  rasterizer: PdfPageRasterizer;
};

/** What a preview produced. */
export interface FormPreview {
  /** One picture per page; empty when the form has problems. */
  pages: GrayImage[];
  /** The form's problems (as the build would report them); empty when it can be built. */
  problems: DefinitionProblem[];
  /** Notes that do not stop a build, such as a missing English text. */
  warnings: Message[];
  /** The version code the form would get; empty when it has problems. */
  hash: string;
}

/** Preview settings. */
export interface PreviewOptions {
  /** Pixels per PDF point (default 1, so an A4 page is 595 x 842 pixels). */
  scale?: number;
  /** Draw the scan marks, as a build with them on would (default `true`). */
  scanMarks?: boolean;
}

/** A preview of a form that cannot be built: its problems, no pages. */
function notBuilt(problems: DefinitionProblem[]): FormPreview {
  return {
    pages: [],
    problems,
    warnings: [],
    hash: "",
  };
}

/**
 * Builds one form in memory and draws its pages.
 * @param ports - The adapters (see {@link PreviewPorts}).
 * @param defs - All definitions (the form uses the shared texts and scholarships).
 * @param formId - Which form.
 * @param lang - Which language.
 * @param opts - Scale and scan marks.
 * @returns The pages, or the problems that stop the form from being built.
 * @throws `Error` if `formId` names no form.
 * @example
 * ```ts
 * const { pages, problems } = await previewForm(ports, defs, "ansokan", "sv");
 * ```
 */
export async function previewForm(
  ports: PreviewPorts,
  defs: FormDefinitions,
  formId: string,
  lang: Lang,
  opts: PreviewOptions = {},
): Promise<FormPreview> {
  const form = defs.forms.find((f) => f.id === formId);
  if (!form) throw new Error(`no form with the id ${formId}`);
  const problems = [
    ...validateForm(form, defs.scholarships),
    ...validateRequirements(defs).filter((p) => p.place.kind === "form" && p.place.formId === formId),
  ];
  if (problems.length) return notBuilt(problems);
  let built;
  try {
    built = await layOutForm(ports, defs, form, lang, (opts.scanMarks ?? true) ? ports.markers : null);
  } catch (e) {
    // an unknown placeholder is only found while laying out
    if (!(e instanceof DefinitionError)) throw e;
    return notBuilt([{ place: { kind: "form", formId }, message: e.text }]);
  }
  const pdf = await ports.renderer.render(built.layout.document);
  const doc = await ports.rasterizer.open(pdf);
  try {
    const pages: GrayImage[] = [];
    for (let i = 0; i < doc.pageCount; i++) pages.push(await doc.renderPage(i, opts.scale ?? 1));
    return {
      pages,
      problems: [],
      warnings: built.layout.warnings,
      hash: built.hash,
    };
  } finally {
    await doc.close();
  }
}
