/**
 * # List editor - User interface
 *
 * **What it is:** the part of the form designer's *Forms* tab (ADR 0015) that
 * edits the lists every form draws on: the shared texts (`{nation}`, the
 * footer), the scholarships applicants can tick, and the kinds of document
 * they attach (ADR 0012). Each item is a small card with its boxes, buttons to
 * move or remove it, and its problems; a button at the end adds an item.
 *
 * **Design:** one editor for all three lists. What differs is described by a
 * {@link ListSpec}: the heading, the boxes ({@link Field}) and what a new item
 * looks like. Like the row editor it only changes the list it is given and
 * calls `record()` before and `changed()` after each change.
 *
 * **What you will find here:** {@link setUpListEditor}, {@link ListEditor},
 * {@link ListSpec}, {@link SHARED_TEXTS}, {@link SCHOLARSHIPS} and
 * {@link DOCUMENT_KINDS}.
 *
 * @packageDocumentation
 */
import type { DocumentKind } from "../../kernel/model/template";
import type { Scholarship, SharedText } from "../../kernel/model/formDefinition";
import type { DefinitionProblem } from "../../kernel/build/validate";
import { msg, type Message } from "../../kernel/i18n/messages";
import { el } from "../html";
import {
  field,
  fieldBox,
  markProblems,
  undoRecorder,
  type Field,
} from "./fields";

/** How one of the lists is shown and edited. */
export interface ListSpec<T> {
  /** Translation key of the heading. */
  heading: string;
  /** Translation key of the explanation under the heading. */
  help: string;
  /** The boxes of each item. */
  fields: Field<T>[];
  /** A new, empty item. */
  create: () => T;
}

/** The shared texts: a key used as `{key}`, Swedish, English and a note. */
export const SHARED_TEXTS: ListSpec<SharedText> = {
  heading: "design-main-heading-sharedTexts",
  help: "design-main-text-sharedTexts",
  fields: [
    field("text", "key", "design-main-label-listKey", (s) => s.key, (s, v) => (s.key = v)),
    field("textarea", "sv", "design-main-label-listSv", (s) => s.sv, (s, v) => (s.sv = v)),
    field("textarea", "en", "design-main-label-listEn", (s) => s.en, (s, v) => (s.en = v)),
    field("text", "note", "design-main-label-note", (s) => s.note ?? "", (s, v) => (v ? (s.note = v) : delete s.note)),
  ],
  create: () => ({ key: "", sv: "", en: "" }),
};

/** The scholarships: key, names, required documents and reminders. */
export const SCHOLARSHIPS: ListSpec<Scholarship> = {
  heading: "design-main-heading-scholarships",
  help: "design-main-text-scholarships",
  fields: [
    field("text", "key", "design-main-label-listKey", (s) => s.key, (s, v) => (s.key = v)),
    field("textarea", "sv", "design-main-label-scholarshipSv", (s) => s.sv, (s, v) => (s.sv = v)),
    field("textarea", "en", "design-main-label-scholarshipEn", (s) => s.en, (s, v) => (s.en = v)),
    field("words", "requires", "design-main-label-requires", (s) => s.requires, (s, v) => (s.requires = v)),
    field("textarea", "reminder", "design-main-label-reminderSv", (s) => s.reminder.sv, (s, v) => (s.reminder.sv = v)),
    field("textarea", "reminder", "design-main-label-reminderEn", (s) => s.reminder.en, (s, v) => (s.reminder.en = v)),
  ],
  create: () => ({
    key: "",
    sv: "",
    en: "",
    requires: [],
    reminder: { sv: "", en: "" },
  }),
};

/** The kinds of document applicants attach: key, names, keywords and whether it must be a PDF. */
export const DOCUMENT_KINDS: ListSpec<DocumentKind> = {
  heading: "design-main-heading-documentKinds",
  help: "design-main-text-documentKinds",
  fields: [
    field("text", "key", "design-main-label-listKey", (d) => d.key, (d, v) => (d.key = v)),
    field("text", "sv", "design-main-label-listSv", (d) => d.sv, (d, v) => (d.sv = v)),
    field("text", "en", "design-main-label-listEn", (d) => d.en, (d, v) => (d.en = v)),
    field("words", "keywords", "design-main-label-keywords", (d) => d.keywords, (d, v) => (d.keywords = v)),
    field("checkbox", "pdf", "design-main-label-pdfOnly", (d) => d.pdf, (d, v) => (d.pdf = v)),
  ],
  create: () => ({
    key: "",
    sv: "",
    en: "",
    keywords: [],
    pdf: true,
  }),
};

/** What the editor needs from the view around it. */
export interface ListEditorContext {
  /** Translates a message into the window's language. */
  t: (m: Message | string) => string;
  /** A translated message as HTML (escaped, back-quoted words as code). */
  html: (m: Message | string) => string;
  /** Called before a change, so it can be undone. */
  record: () => void;
  /** Called after every change, to check the definitions again and redraw the preview. */
  changed: () => void;
}

/** The list editor of the Forms tab. */
export interface ListEditor {
  /**
   * Shows a list.
   * @param spec - How to show it.
   * @param items - The list; the editor changes it in place.
   * @param problems - The problems of its items, each with the item's position in `place.index`.
   */
  show<T>(spec: ListSpec<T>, items: T[], problems: DefinitionProblem[]): void;
  /**
   * Shows new problems after a change, without redrawing the boxes.
   * @param problems - The list's problems now.
   */
  update(problems: DefinitionProblem[]): void;
  /** Hides the editor. */
  hide(): void;
}

/** The position a problem is at, for list problems. */
const indexOf = (p: DefinitionProblem) => ("index" in p.place ? p.place.index : -1);

/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Connects the list editor to its place in the Forms tab.
 * @param ctx - What the editor needs from the view around it.
 * @returns The editor.
 */
export function setUpListEditor(ctx: ListEditorContext): ListEditor {
  const box = $("designer-list");
  const itemsBox = $("designer-list-items");
  const recorder = undoRecorder(box, ctx.record);
  let render: (() => void) | null = null;
  let problems: DefinitionProblem[] = [];

  /** Shows each item's problems and marks the boxes they are about. */
  function renderProblems() {
    itemsBox.querySelectorAll<HTMLElement>("[data-item]").forEach((card) => {
      const own = problems.filter((p) => indexOf(p) === Number(card.dataset.item));
      card.querySelector<HTMLElement>(".item-problems")!.innerHTML = own.length
        ? `<ul>${own.map((p) => `<li>${ctx.html(p.message)}</li>`).join("")}</ul>`
        : "";
      markProblems(card, own);
    });
  }

  /**
   * Draws a list.
   * @param spec - How to show it.
   * @param items - The list.
   */
  function draw<T>(spec: ListSpec<T>, items: T[]) {
    $("designer-list-heading").textContent = ctx.t(msg(spec.heading));
    $("designer-list-help").innerHTML = ctx.html(msg(spec.help));
    const hooks = {
      t: ctx.t,
      begin: recorder.begin,
      edited: () => ctx.changed(),
    };
    /** Changes the list itself, then draws it again. */
    const change = (edit: () => void) => {
      recorder.begin();
      edit();
      ctx.changed();
      render?.();
    };
    const button = (key: string, disabled: boolean, action: () => void) => {
      const b = el("button", { type: "button", class: "secondary small", text: ctx.t(msg(key)) });
      b.disabled = disabled;
      b.addEventListener("click", () => change(action));
      return b;
    };
    itemsBox.replaceChildren(...items.map((item, i) => el(
      "fieldset",
      { "class": "list-item", "data-item": String(i) },
      el("legend", { text: `${i + 1}.` }),
      el("div", { "class": "result item-problems", "aria-live": "polite" }),
      ...spec.fields.map((f) => fieldBox(item, f, hooks)),
      el(
        "div",
        { class: "item-tools" },
        button("design-main-button-moveUp", i === 0, () => items.splice(i - 1, 0, ...items.splice(i, 1))),
        button("design-main-button-moveDown", i === items.length - 1, () => items.splice(i + 1, 0, ...items.splice(i, 1))),
        button("design-main-button-removeItem", false, () => items.splice(i, 1)),
      ),
    )));
    const add = $<HTMLButtonElement>("designer-list-add");
    add.onclick = () => {
      change(() => items.push(spec.create()));
      itemsBox.querySelector<HTMLElement>(".list-item:last-child input, .list-item:last-child textarea")?.focus();
    };
    renderProblems();
  }

  return {
    show(spec, items, nextProblems) {
      problems = nextProblems;
      recorder.reset();
      render = () => draw(spec, items);
      box.hidden = false;
      render();
    },
    update(nextProblems) {
      problems = nextProblems;
      renderProblems();
    },
    hide() {
      render = null;
      box.hidden = true;
    },
  };
}
