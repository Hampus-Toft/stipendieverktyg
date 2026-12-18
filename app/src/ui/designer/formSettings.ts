/**
 * # Form settings - User interface
 *
 * **What it is:** the *Form settings* panel above a form's rows in the form
 * designer's *Forms* tab (ADR 0015): whether the form is built, its titles and
 * file names in both languages, how many witnesses and certifiers sign, what
 * an applicant must send with it, and the width of its label column.
 *
 * **Design:** the same boxes as the list editor ({@link fieldBox}); it changes
 * the form it is given and calls `record()` before and `changed()` after each
 * change. The form's id is shown but not editable: other forms and
 * scholarships name it in their requirements, and built forms carry it.
 *
 * **What you will find here:** {@link setUpFormSettings}, {@link FormSettings}
 * and {@link FORM_FIELDS}.
 *
 * @packageDocumentation
 */
import type { FormDefinition } from "../../kernel/model/formDefinition";
import type { DefinitionProblem } from "../../kernel/build/validate";
import { msg, type Message } from "../../kernel/i18n/messages";
import {
  field,
  fieldBox,
  markProblems,
  undoRecorder,
  type Field,
} from "./fields";

/** The usual width of the label column, used when the box is emptied. */
const DEFAULT_LABEL_WIDTH = 150;

/** The settings of a form, in the order they are shown. */
export const FORM_FIELDS: Field<FormDefinition>[] = [
  field("checkbox", "included", "design-main-label-included", (f) => f.included, (f, v) => (f.included = v)),
  field("text", "title", "design-main-label-titleSv", (f) => f.title.sv, (f, v) => (f.title.sv = v)),
  field("text", "title", "design-main-label-titleEn", (f) => f.title.en, (f, v) => (f.title.en = v)),
  field("text", "fileName", "design-main-label-fileNameSv", (f) => f.fileName.sv, (f, v) => (f.fileName.sv = v)),
  field("text", "fileName", "design-main-label-fileNameEn", (f) => f.fileName.en, (f, v) => (f.fileName.en = v)),
  field("number", "witnesses", "design-main-label-witnesses", (f) => f.witnesses, (f, v) => (f.witnesses = v ?? 0)),
  field("number", "certifiers", "design-main-label-certifiers", (f) => f.certifiers, (f, v) => (f.certifiers = v ?? 0)),
  field("words", "requires", "design-main-label-requires", (f) => f.requires, (f, v) => (f.requires = v)),
  field("number", "labelWidth", "design-main-label-labelWidth", (f) => f.labelWidth, (f, v) => (f.labelWidth = v ?? DEFAULT_LABEL_WIDTH)),
];

/** What the panel needs from the view around it. */
export interface FormSettingsContext {
  /** Translates a message into the window's language. */
  t: (m: Message | string) => string;
  /** A translated message as HTML (escaped, back-quoted words as code). */
  html: (m: Message | string) => string;
  /** Called before a change, so it can be undone. */
  record: () => void;
  /** Called after every change, to check the form again and redraw the preview. */
  changed: () => void;
}

/** The form settings panel. */
export interface FormSettings {
  /**
   * Shows a form's settings.
   * @param form - The form; the panel changes it in place.
   * @param problems - The problems of the form itself (not of its rows).
   */
  show(form: FormDefinition, problems: DefinitionProblem[]): void;
  /**
   * Shows new problems after a change, without redrawing the boxes.
   * @param problems - The form's own problems now.
   */
  update(problems: DefinitionProblem[]): void;
}

/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Connects the form settings panel.
 * @param ctx - What the panel needs from the view around it.
 * @returns The panel.
 */
export function setUpFormSettings(ctx: FormSettingsContext): FormSettings {
  const body = $("designer-settings-body");
  const recorder = undoRecorder(body, ctx.record);
  const hooks = {
    t: ctx.t,
    begin: recorder.begin,
    edited: () => ctx.changed(),
  };

  /** Shows the problems and how many there are. */
  function renderProblems(problems: DefinitionProblem[]) {
    $("designer-settings-problems").innerHTML = problems.length
      ? `<ul>${problems.map((p) => `<li>${ctx.html(p.message)}</li>`).join("")}</ul>`
      : "";
    $("designer-settings-count").textContent = problems.length ? ctx.t(msg("design-main-status-problems", { count: problems.length })) : "";
    markProblems(body, problems);
  }

  return {
    show(form, problems) {
      recorder.reset();
      $("designer-settings-id").textContent = form.id;
      body.replaceChildren(...FORM_FIELDS.map((f) => fieldBox(form, f, hooks)));
      renderProblems(problems);
    },
    update: renderProblems,
  };
}
