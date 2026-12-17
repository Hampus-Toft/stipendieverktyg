/**
 * # Forms view - User interface
 *
 * **What it is:** the code behind the *Forms* tab of the form designer
 * (ADR 0015), shown only with the experimental feature `formDesigner` on. It
 * lists the project's forms with their status, lets the user change the rows
 * of the chosen form ({@link setUpRowEditor}), and shows a live preview of it
 * in the chosen language that follows every change.
 *
 * **Where the forms come from:** until the designer can save
 * `blanketter.json` (#146), the forms are read from the project's
 * `blankettdefinitioner.xlsx` and converted, exactly as *Build forms* does.
 *
 * **Changes are not saved yet:** edits change the forms in memory only;
 * *Read again* throws them away. Saving to `blanketter.json` comes with #146.
 *
 * **Undo:** the view keeps an {@link UndoHistory} of all the definitions.
 * *Undo* and *Redo* (or Ctrl+Z and Ctrl+Y, outside text boxes, which keep
 * their own undo) step through it, also across forms.
 *
 * **Design:** thin, like the main window. It calls the kernel's
 * `loadDefinitions`, `validateForm` and `previewForm` and only shows what they
 * return. The preview's grey page pictures are drawn on `<canvas>` elements.
 * After a change the preview waits {@link PREVIEW_DELAY_MS} for typing to pause,
 * so a quick typist does not start one build per letter.
 *
 * **What you will find here:** {@link setUpFormsView} and {@link FormsViewContext}.
 *
 * @packageDocumentation
 */
import type { AllPorts, GrayImage } from "../../kernel/ports";
import { loadDefinitions } from "../../kernel/build/buildForms";
import { previewForm } from "../../kernel/build/previewForm";
import { validateForm } from "../../kernel/build/validate";
import type { Lang } from "../../kernel/build/layoutEngine";
import type { FormDefinitions } from "../../kernel/model/formDefinition";
import { UserError } from "../../kernel/model/errors";
import { msg, type Message } from "../../kernel/i18n/messages";
import { escapeHtml } from "../html";
import { setUpRowEditor } from "./rowEditor";
import { UndoHistory } from "../../kernel/design/history";

/** What the view needs from the window around it. */
export interface FormsViewContext {
  /** The app's adapters, once they are loaded. */
  ports: Promise<AllPorts>;
  /** The chosen project folder, or `null`. */
  projectDir: () => string | null;
  /** Translates a message into the window's language. */
  t: (m: Message | string) => string;
  /** A translated message as HTML (escaped, back-quoted words as code). */
  html: (m: Message | string) => string;
  /** The window's language, the preview's first language. */
  language: Lang;
}

/** How long the preview waits after a change before it is drawn again, in milliseconds. */
export const PREVIEW_DELAY_MS = 400;

/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Connects the Forms tab. The forms are read the first time the tab is shown,
 * and again when the user presses *Read again*.
 * @param ctx - What the view needs from the window.
 * @returns A function to call each time the tab is shown.
 */
export function setUpFormsView(ctx: FormsViewContext): () => void {
  const list = $<HTMLUListElement>("designer-forms");
  const status = $("designer-status");
  const languageSelect = $<HTMLSelectElement>("designer-language");
  const reload = $<HTMLButtonElement>("designer-reload");
  let defs: FormDefinitions | null = null;
  let chosen: string | null = null;
  let lang: Lang = ctx.language;
  /** Counts previews, so an older, slower one never replaces a newer one. */
  let previewRun = 0;
  /** The timer of a preview waiting for typing to pause. */
  let pending: ReturnType<typeof setTimeout> | undefined;
  languageSelect.value = lang;
  const history = new UndoHistory<FormDefinitions>();
  const undoButton = $<HTMLButtonElement>("designer-undo");
  const redoButton = $<HTMLButtonElement>("designer-redo");
  const editor = setUpRowEditor({
    t: ctx.t,
    html: ctx.html,
    record: () => {
      if (defs) history.record(defs);
    },
    changed,
  });

  /** The chosen form, if any. */
  const chosenForm = () => defs?.forms.find((f) => f.id === chosen);

  /** Reads the forms of the project and lists them. */
  async function load() {
    defs = null;
    list.innerHTML = "";
    $("designer-preview").hidden = true;
    $("designer-unsaved").hidden = true;
    editor.hide();
    history.clear();
    updateUndo();
    const dir = ctx.projectDir();
    if (!dir) {
      status.innerHTML = ctx.html(msg("design-main-text-noProject"));
      return;
    }
    status.innerHTML = `<em>${ctx.html(msg("common-main-text-working"))}</em>`;
    try {
      defs = await loadDefinitions(await ctx.ports, dir);
    } catch (e) {
      status.innerHTML = `<div class="error">${escapeHtml(e instanceof UserError ? e.toText(ctx.t) : String(e))}</div>`;
      return;
    }
    status.innerHTML = ctx.html(msg("design-main-text-intro"));
    renderForms();
    const first = chosen && defs.forms.some((f) => f.id === chosen) ? chosen : defs.forms[0]?.id;
    if (first) choose(first);
  }

  /** Lists the forms with their status, marking the chosen one. */
  function renderForms() {
    if (!defs) return;
    list.innerHTML = "";
    for (const form of defs.forms) {
      const problems = validateForm(form, defs.scholarships).length;
      const state = !form.included
        ? msg("design-main-status-leftOut")
        : problems ? msg("design-main-status-problems", { count: problems }) : msg("design-main-status-ready");
      const item = document.createElement("li");
      item.innerHTML = `<button type="button" data-form="${escapeHtml(form.id)}" aria-pressed="${form.id === chosen}">`
        + `<span class="form-title">${escapeHtml(form.title.sv || form.id)}</span>`
        + `<span class="form-state ${problems ? "warn" : ""}">${ctx.html(state)}</span></button>`;
      list.append(item);
    }
  }

  /** Marks a form as chosen, opens its rows and previews it. */
  function choose(formId: string) {
    chosen = formId;
    for (const b of list.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.form === formId));
    const form = chosenForm();
    if (defs && form) editor.show(form, validateForm(form, defs.scholarships));
    void preview();
  }

  /** Enables *Undo* and *Redo* when there is something to undo or redo. */
  function updateUndo() {
    undoButton.disabled = !history.canUndo;
    redoButton.disabled = !history.canRedo;
  }

  /**
   * Puts back an earlier or later state of the definitions.
   * @param step - `history.undo` or `history.redo`.
   */
  function travel(step: (current: FormDefinitions) => FormDefinitions | undefined) {
    if (!defs) return;
    const state = step(defs);
    if (!state) return;
    defs = state;
    if (!chosenForm()) chosen = defs.forms[0]?.id ?? null;
    const form = chosenForm();
    if (form) editor.show(form, validateForm(form, defs.scholarships), editor.chosenRow());
    afterChange();
  }

  /** The chosen form was changed: check it again, update the lists and redraw the preview once typing pauses. */
  function changed() {
    const form = chosenForm();
    if (!defs || !form) return;
    editor.update(validateForm(form, defs.scholarships));
    afterChange();
  }

  /** Updates the form list, the undo buttons and the note, and redraws the preview once typing pauses. */
  function afterChange() {
    renderForms();
    updateUndo();
    $("designer-unsaved").hidden = false;
    clearTimeout(pending);
    pending = setTimeout(() => void preview(), PREVIEW_DELAY_MS);
  }

  /** Draws the chosen form in the chosen language. */
  async function preview() {
    if (!defs || !chosen) return;
    const run = ++previewRun;
    const box = $("designer-preview");
    box.hidden = false;
    $("designer-info").innerHTML = `<em>${ctx.html(msg("design-main-text-drawing"))}</em>`;
    const started = performance.now();
    const result = await previewForm(await ctx.ports, defs, chosen, lang);
    if (run !== previewRun) return;
    const ms = Math.round(performance.now() - started);
    const problems = $("designer-problems");
    problems.innerHTML = result.problems.length
      ? `<p><strong>${ctx.html(msg("design-main-heading-problems"))}</strong></p><ul>`
        + result.problems.map((p) => `<li>${ctx.html(p.message)}</li>`).join("") + "</ul>"
      : "";
    if (result.problems.length) {
      $("designer-info").innerHTML = "";
      return;
    }
    $("designer-info").innerHTML = ctx.html(msg("design-main-text-previewInfo", { hash: result.hash, pages: result.pages.length, ms }));
    const pages = $("designer-pages");
    pages.innerHTML = "";
    const title = chosenForm()?.title.sv ?? chosen;
    result.pages.forEach((page, i) => pages.append(pageCanvas(page, ctx.t(msg("design-main-text-pageLabel", { n: i + 1, total: result.pages.length, form: title })))));
  }

  list.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-form]");
    if (button) choose(button.dataset.form!);
  });
  languageSelect.addEventListener("change", () => {
    lang = languageSelect.value as Lang;
    void preview();
  });
  reload.addEventListener("click", () => void load());
  undoButton.addEventListener("click", () => travel((d) => history.undo(d)));
  redoButton.addEventListener("click", () => travel((d) => history.redo(d)));
  $("forms-view").addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement;
    if (!(e.ctrlKey || e.metaKey) || target.matches("input, textarea, select")) return;
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) travel((d) => history.undo(d));
    else if (key === "y" || (key === "z" && e.shiftKey)) travel((d) => history.redo(d));
    else return;
    e.preventDefault();
  });

  let loaded = false;
  return () => {
    if (!loaded) void load();
    loaded = true;
  };
}

/**
 * A canvas showing one grey page picture.
 * @param page - The picture.
 * @param label - What a screen reader says for it.
 */
function pageCanvas(page: GrayImage, label: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  const image = new ImageData(page.width, page.height);
  for (let i = 0; i < page.pixels.length; i++) {
    const grey = page.pixels[i];
    image.data[i * 4] = grey;
    image.data[i * 4 + 1] = grey;
    image.data[i * 4 + 2] = grey;
    image.data[i * 4 + 3] = 255;
  }
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas;
}
