/**
 * # Row editor - User interface
 *
 * **What it is:** the middle part of the *Forms* tab of the form designer
 * (ADR 0015): the rows of the chosen form, top to bottom, and a panel with
 * the properties of the chosen row. Each change goes straight into the form in
 * memory; the view around it then checks the form again and redraws the
 * preview.
 *
 * **What the user sees:** each row shows its kind, field name and Swedish
 * text, how many problems it has, and whether an English text is missing. The
 * panel offers only the properties the row's kind uses
 * ({@link ROW_PROPERTIES}), each with a plain label, and marks the property a
 * problem is about. Changing a row's kind drops the properties the new kind
 * does not use, so the saved form never carries leftovers.
 *
 * **Changing the list of rows:** the buttons above the list add a row of the
 * chosen kind after the chosen row, duplicate, move or remove the chosen row
 * (the rules are in `kernel/design/rowEdits.ts`). Rows can also be dragged to
 * another place, or moved with Alt+Up and Alt+Down. While a row's field name is
 * still the one suggested from its label (or the placeholder `falt`), typing a
 * new Swedish label suggests a new field name.
 *
 * **Design:** it changes only the model it is given. It calls `record()`
 * before a change, once per typing burst in one box, so the view can undo
 * it, and `changed()` after; checking, previewing, undo and saving belong to
 * the view around it. Empty number boxes mean "use the default", so the
 * property is left out of the model.
 *
 * **What you will find here:** {@link setUpRowEditor}, {@link RowEditor} and
 * {@link RowEditorContext}.
 *
 * @packageDocumentation
 */
import {
  ROW_PROPERTIES,
  ROW_TYPES,
  type FormDefinition,
  type FormRow,
  type LocalText,
  type RowChoice,
  type RowProperty,
  type RowType,
} from "../../kernel/model/formDefinition";
import type { DefinitionProblem } from "../../kernel/build/validate";
import {
  addRow,
  duplicateRow,
  moveRow,
  removeRow,
  suggestKey,
  takenKeys,
} from "../../kernel/design/rowEdits";
import { msg, type Message } from "../../kernel/i18n/messages";

/** What the editor needs from the view around it. */
export interface RowEditorContext {
  /** Translates a message into the window's language. */
  t: (m: Message | string) => string;
  /** A translated message as HTML (escaped, back-quoted words as code). */
  html: (m: Message | string) => string;
  /** Called before a change to the form, so it can be undone. */
  record: () => void;
  /** Called after every change to the form, to check it again and redraw the preview. */
  changed: () => void;
}

/** The row editor of the Forms tab. */
export interface RowEditor {
  /**
   * Shows a form's rows. The first row is chosen unless the same form is shown
   * again, which keeps the chosen row.
   * @param form - The form to edit; the editor changes it in place.
   * @param problems - The form's problems, to show on its rows.
   * @param row - The row to choose, e.g. after an undo; it is kept within the form's rows.
   */
  show(form: FormDefinition, problems: DefinitionProblem[], row?: number): void;
  /**
   * Shows new problems after a change, without redrawing the panel the user is typing in.
   * @param problems - The form's problems now.
   */
  update(problems: DefinitionProblem[]): void;
  /** Hides the editor, e.g. when no project is chosen. */
  hide(): void;
  /** The position of the chosen row, counted from 0. */
  chosenRow(): number;
}

/** The name of each kind of row in the type menu. */
const TYPE_NAMES: Readonly<Record<RowType, string>> = {
  text: "design-main-option-typeText",
  digits: "design-main-option-typeDigits",
  date: "design-main-option-typeDate",
  amount: "design-main-option-typeAmount",
  checkbox: "design-main-option-typeCheckbox",
  choice: "design-main-option-typeChoice",
  multiline: "design-main-option-typeMultiline",
  checklist: "design-main-option-typeChecklist",
  scholarshipList: "design-main-option-typeScholarshipList",
  table: "design-main-option-typeTable",
  columnHeadings: "design-main-option-typeColumnHeadings",
  heading: "design-main-option-typeHeading",
  paragraph: "design-main-option-typeParagraph",
  boldText: "design-main-option-typeBoldText",
  smallText: "design-main-option-typeSmallText",
  space: "design-main-option-typeSpace",
  pageBreak: "design-main-option-typePageBreak",
  signature: "design-main-option-typeSignature",
  witnesses: "design-main-option-typeWitnesses",
};

/** What each kind of row does, shown under the type menu. */
const TYPE_HELP: Readonly<Record<RowType, string>> = {
  text: "design-main-text-typeText",
  digits: "design-main-text-typeDigits",
  date: "design-main-text-typeDate",
  amount: "design-main-text-typeAmount",
  checkbox: "design-main-text-typeCheckbox",
  choice: "design-main-text-typeChoice",
  multiline: "design-main-text-typeMultiline",
  checklist: "design-main-text-typeChecklist",
  scholarshipList: "design-main-text-typeScholarshipList",
  table: "design-main-text-typeTable",
  columnHeadings: "design-main-text-typeColumnHeadings",
  heading: "design-main-text-typeHeading",
  paragraph: "design-main-text-typeParagraph",
  boldText: "design-main-text-typeBoldText",
  smallText: "design-main-text-typeSmallText",
  space: "design-main-text-typeSpace",
  pageBreak: "design-main-text-typePageBreak",
  signature: "design-main-text-typeSignature",
  witnesses: "design-main-text-typeWitnesses",
};

/** Number properties, with the label of their box. */
const NUMBER_LABELS = {
  width: "design-main-label-width",
  lines: "design-main-label-lines",
  columns: "design-main-label-columns",
  height: "design-main-label-height",
  maxLength: "design-main-label-maxLength",
} as const;

/** A property of a row that holds one whole number. */
type NumberProperty = keyof typeof NUMBER_LABELS;

/** Properties every row keeps when its kind changes. */
const KEPT: readonly (keyof FormRow)[] = [
  "type",
  "note",
  "source",
];

/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Makes an element.
 * @param tag - The element's tag.
 * @param attrs - Attributes to set; `text` sets the text content.
 * @param children - Elements to put inside it.
 */
function el<K extends keyof HTMLElementTagNameMap>(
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

/**
 * Whether a row has a Swedish text whose English text is missing.
 * @param row - The row.
 */
function missesEnglish(row: FormRow): boolean {
  const lacks = (t?: LocalText) => !!t && !!t.sv.trim() && !t.en.trim();
  return lacks(row.text) || lacks(row.help) || (row.choices ?? []).some((c) => !!c.sv.trim() && !c.en.trim());
}

/**
 * Connects the row editor to its place in the Forms tab.
 * @param ctx - What the editor needs from the view around it.
 * @returns The editor.
 */
export function setUpRowEditor(ctx: RowEditorContext): RowEditor {
  const box = $("designer-editor");
  const list = $<HTMLOListElement>("designer-rows");
  const panel = $("designer-row");
  let form: FormDefinition | null = null;
  let problems: DefinitionProblem[] = [];
  let chosen = 0;
  /** The box being typed in since the last recorded state; `null` after a discrete change. */
  let typingIn: HTMLElement | null = null;
  const newType = $<HTMLSelectElement>("designer-new-type");
  for (const type of ROW_TYPES) newType.append(el("option", { value: type, text: ctx.t(msg(TYPE_NAMES[type])) }));

  /**
   * Records the state before a change: once per typing burst in one box, every time otherwise.
   * @param input - The box being typed in, if the change is typing.
   */
  function begin(input?: HTMLElement) {
    if (input && input === typingIn) return;
    ctx.record();
    typingIn = input ?? null;
  }
  panel.addEventListener("focusout", () => {
    typingIn = null;
  });

  /** The problems of one row. */
  const rowProblems = (index: number) => problems.filter((p) => p.place.kind === "row" && p.place.row === index);

  /** Lists the rows, marking the chosen one. */
  function renderRows() {
    if (!form) return;
    list.replaceChildren(...form.rows.map((row, i) => {
      const count = rowProblems(i).length;
      const button = el(
        "button",
        {
          "type": "button",
          "data-row": String(i),
          "aria-pressed": String(i === chosen),
        },
        el("span", { class: "row-type", text: `${i + 1}. ${ctx.t(msg(TYPE_NAMES[row.type]))}` }),
        row.key ? el("code", { text: row.key }) : null,
        el("span", { class: "row-text", text: row.text?.sv ?? "" }),
        count ? el("span", { class: "row-flag warn", text: ctx.t(msg("design-main-status-problems", { count })) }) : null,
        missesEnglish(row) ? el("span", { class: "row-flag", text: ctx.t(msg("design-main-status-noEnglish")) }) : null,
      );
      return el("li", { "draggable": "true", "data-row": String(i) }, el("span", { "class": "drag-handle", "aria-hidden": "true", "text": "⋮⋮" }), button);
    }));
  }

  /** Shows the chosen row's problems at the top of the panel and marks the properties they are about. */
  function renderProblems() {
    const own = rowProblems(chosen);
    const target = $("designer-row-problems");
    target.innerHTML = own.length ? `<ul>${own.map((p) => `<li>${ctx.html(p.message)}</li>`).join("")}</ul>` : "";
    const wrong = new Set(own.map((p) => p.property));
    for (const input of panel.querySelectorAll<HTMLElement>("[data-property]")) {
      if (wrong.has(input.dataset.property)) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  /** Something in the row changed: show it in the list and let the view check and redraw. */
  function edited() {
    renderRows();
    ctx.changed();
  }

  /**
   * A labelled box for one property.
   * @param labelKey - The label's translation key.
   * @param control - The input.
   */
  function field(labelKey: string, control: HTMLElement): HTMLElement {
    return el("label", { class: "property" }, el("span", { text: ctx.t(msg(labelKey)) }), control);
  }

  /** A pair of boxes for a Swedish and an English text. */
  function textPair(row: FormRow, property: "text" | "help", svKey: string, enKey: string): HTMLElement[] {
    const make = (lang: keyof LocalText, labelKey: string) => {
      const input = el("textarea", {
        "rows": "2",
        "data-property": property,
        "lang": lang,
      });
      input.value = row[property]?.[lang] ?? "";
      input.addEventListener("input", () => {
        begin(input);
        const text = row[property] ?? { sv: "", en: "" };
        if (property === "text" && lang === "sv") followLabel(row, text.sv, input.value);
        text[lang] = input.value;
        if (text.sv || text.en) row[property] = text;
        else delete row[property];
        edited();
      });
      return field(labelKey, input);
    };
    return [make("sv", svKey), make("en", enKey)];
  }

  /**
   * Suggests a new field name from a new label, while the field name is still
   * the one suggested from the old label (or the placeholder `falt`).
   */
  function followLabel(row: FormRow, before: string, after: string) {
    if (!form || !ROW_PROPERTIES[row.type].includes("key")) return;
    const taken = takenKeys(form, row);
    const suggested = row.key === undefined || /^falt(_\d+)?$/.test(row.key) || row.key === suggestKey(before, taken);
    if (!suggested || !after.trim()) return;
    row.key = suggestKey(after, taken);
    const keyBox = panel.querySelector<HTMLInputElement>("input[data-property='key']");
    if (keyBox) keyBox.value = row.key;
  }

  /** A box for a whole number; empty leaves the property out. */
  function numberBox(row: FormRow, property: NumberProperty): HTMLElement {
    const input = el("input", {
      "type": "number",
      "min": "0",
      "step": "1",
      "data-property": property,
    });
    input.value = row[property] === undefined ? "" : String(row[property]);
    input.addEventListener("input", () => {
      begin(input);
      const value = input.value.trim() === "" ? undefined : Number(input.value);
      if (value === undefined || Number.isNaN(value)) delete row[property];
      else row[property] = value;
      edited();
    });
    return field(NUMBER_LABELS[property], input);
  }

  /** The column widths of a table, as numbers separated by commas. */
  function columnWidthsBox(row: FormRow): HTMLElement {
    const input = el("input", { "type": "text", "inputmode": "decimal", "data-property": "columnWidths" });
    input.value = (row.columnWidths ?? []).join(", ");
    input.addEventListener("input", () => {
      begin(input);
      const parts = input.value.split(",").map((s) => s.trim()).filter(Boolean);
      const numbers = parts.map(Number);
      if (numbers.some((n) => Number.isNaN(n) || n <= 0)) {
        input.setAttribute("aria-invalid", "true");
        return;
      }
      if (numbers.length) row.columnWidths = numbers;
      else delete row.columnWidths;
      edited();
    });
    return field("design-main-label-columnWidths", input);
  }

  /** The options of a choice or checklist, or the columns of a table: one line each, with a button to add one. */
  function choicesTable(row: FormRow): HTMLElement {
    const choices = row.choices ?? [];
    const cell = (choice: RowChoice, part: keyof RowChoice, labelKey: string) => {
      const input = el("input", { "type": "text", "aria-label": ctx.t(msg(labelKey)), "data-property": "choices" });
      input.value = choice[part];
      input.addEventListener("input", () => {
        begin(input);
        choice[part] = input.value;
        edited();
      });
      return el("td", {}, input);
    };
    const lines = choices.map((choice, i) => {
      const remove = el("button", { type: "button", class: "secondary small", text: ctx.t(msg("design-main-button-removeChoice")) });
      remove.addEventListener("click", () => {
        begin();
        choices.splice(i, 1);
        if (!choices.length) delete row.choices;
        edited();
        renderPanel();
      });
      return el(
        "tr",
        {},
        cell(choice, "key", "design-main-label-choiceKey"),
        cell(choice, "sv", "design-main-label-choiceSv"),
        cell(choice, "en", "design-main-label-choiceEn"),
        el("td", {}, remove),
      );
    });
    const head = el(
      "tr",
      {},
      el("th", { text: ctx.t(msg("design-main-label-choiceKey")) }),
      el("th", { text: ctx.t(msg("design-main-label-choiceSv")) }),
      el("th", { text: ctx.t(msg("design-main-label-choiceEn")) }),
      el("th"),
    );
    const add = el("button", { type: "button", class: "secondary small", text: ctx.t(msg("design-main-button-addChoice")) });
    add.addEventListener("click", () => {
      begin();
      row.choices = [...choices, { key: "", sv: "", en: "" }];
      edited();
      renderPanel();
      panel.querySelector<HTMLInputElement>(".choices tr:last-child input")?.focus();
    });
    return el(
      "fieldset",
      { class: "property choices" },
      el("legend", { text: ctx.t(msg("design-main-label-choices")) }),
      el("table", {}, el("thead", {}, head), el("tbody", {}, ...lines)),
      add,
    );
  }

  /** The boxes for one property of the row. */
  function propertyBoxes(row: FormRow, property: RowProperty): HTMLElement[] {
    switch (property) {
      case "key": {
        const input = el("input", {
          "type": "text",
          "data-property": "key",
          "spellcheck": "false",
          "autocomplete": "off",
        });
        input.value = row.key ?? "";
        input.addEventListener("input", () => {
          begin(input);
          if (input.value) row.key = input.value;
          else delete row.key;
          edited();
        });
        return [field("design-main-label-key", input)];
      }
      case "text":
        return textPair(row, "text", "design-main-label-textSv", "design-main-label-textEn");
      case "help":
        return textPair(row, "help", "design-main-label-helpSv", "design-main-label-helpEn");
      case "choices":
        return [choicesTable(row)];
      case "columnWidths":
        return [columnWidthsBox(row)];
      case "sameLine": {
        const input = el("input", { "type": "checkbox", "data-property": "sameLine" });
        input.checked = !!row.sameLine;
        input.addEventListener("change", () => {
          begin();
          if (input.checked) row.sameLine = true;
          else delete row.sameLine;
          edited();
        });
        return [el("label", { class: "option" }, input, el("span", { text: ctx.t(msg("design-main-label-sameLine")) }))];
      }
      default:
        return [numberBox(row, property)];
    }
  }

  /** Shows the properties of the chosen row. */
  function renderPanel() {
    if (!form) return;
    const row = form.rows[chosen];
    if (!row) {
      panel.replaceChildren(el("p", { class: "help", text: ctx.t(msg("design-main-text-chooseRow")) }));
      return;
    }
    const typeSelect = el("select", { "data-property": "type" });
    for (const type of ROW_TYPES) typeSelect.append(el("option", { value: type, text: ctx.t(msg(TYPE_NAMES[type])) }));
    typeSelect.value = row.type;
    typeSelect.addEventListener("change", () => {
      begin();
      const type = typeSelect.value as RowType;
      const keep = new Set<string>([...KEPT, ...ROW_PROPERTIES[type]]);
      for (const name of Object.keys(row) as (keyof FormRow)[]) if (!keep.has(name)) delete row[name];
      row.type = type;
      edited();
      renderPanel();
    });
    const properties = ROW_PROPERTIES[row.type].flatMap((p) => propertyBoxes(row, p));
    const note = el("textarea", { "rows": "2", "data-property": "note" });
    note.value = row.note ?? "";
    note.addEventListener("input", () => {
      begin(note);
      if (note.value) row.note = note.value;
      else delete row.note;
      edited();
    });
    panel.replaceChildren(
      el("h3", { text: ctx.t(msg("design-main-heading-row", { n: chosen + 1, total: form.rows.length })) }),
      el("div", { "class": "result", "id": "designer-row-problems", "aria-live": "polite" }),
      field("design-main-label-type", typeSelect),
      el("p", { class: "help", text: ctx.t(msg(TYPE_HELP[row.type])) }),
      ...(properties.length ? properties : [el("p", { class: "help", text: ctx.t(msg("design-main-text-noProperties")) })]),
      field("design-main-label-note", note),
    );
    renderProblems();
  }

  /**
   * Changes the list of rows and chooses a row afterwards.
   * @param change - Makes the change and returns the row to choose.
   */
  function changeRows(change: (form: FormDefinition) => number) {
    if (!form) return;
    begin();
    chosen = Math.max(0, change(form));
    edited();
    renderPanel();
    updateTools();
    list.querySelector<HTMLButtonElement>(`button[data-row="${chosen}"]`)?.focus();
  }

  /** Enables the row buttons that can act on the chosen row. */
  function updateTools() {
    const count = form?.rows.length ?? 0;
    const has = chosen < count;
    $<HTMLButtonElement>("designer-duplicate-row").disabled = !has;
    $<HTMLButtonElement>("designer-remove-row").disabled = !has;
    $<HTMLButtonElement>("designer-move-up").disabled = !has || chosen === 0;
    $<HTMLButtonElement>("designer-move-down").disabled = !has || chosen >= count - 1;
  }

  $("designer-add-row").addEventListener("click", () => changeRows((f) => addRow(f, newType.value as RowType, f.rows.length ? chosen : -1)));
  $("designer-duplicate-row").addEventListener("click", () => changeRows((f) => duplicateRow(f, chosen)));
  $("designer-remove-row").addEventListener("click", () => changeRows((f) => removeRow(f, chosen)));
  $("designer-move-up").addEventListener("click", () => changeRows((f) => moveRow(f, chosen, chosen - 1)));
  $("designer-move-down").addEventListener("click", () => changeRows((f) => moveRow(f, chosen, chosen + 1)));

  list.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-row]");
    if (!button) return;
    chosen = Number(button.dataset.row);
    renderRows();
    renderPanel();
    updateTools();
  });
  list.addEventListener("keydown", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-row]");
    if (!button || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = Number(button.dataset.row);
    changeRows((f) => moveRow(f, from, from + (e.key === "ArrowUp" ? -1 : 1)));
  });
  let dragged = -1;
  list.addEventListener("dragstart", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>("li[data-row]");
    if (!item) return;
    dragged = Number(item.dataset.row);
    e.dataTransfer?.setData("text/plain", item.dataset.row!);
  });
  /** Marks the row a dragged row would land on. */
  const markTarget = (item: Element | null) => {
    for (const li of list.querySelectorAll(".drop-target")) if (li !== item) li.classList.remove("drop-target");
    item?.classList.add("drop-target");
  };
  list.addEventListener("dragover", (e) => {
    if (dragged < 0) return;
    e.preventDefault();
    markTarget((e.target as HTMLElement).closest("li[data-row]"));
  });
  list.addEventListener("drop", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>("li[data-row]");
    if (dragged < 0 || !item) return;
    e.preventDefault();
    const from = dragged;
    dragged = -1;
    changeRows((f) => moveRow(f, from, Number(item.dataset.row)));
  });
  list.addEventListener("dragend", () => {
    dragged = -1;
    markTarget(null);
  });

  return {
    show(next, nextProblems, row) {
      if (row !== undefined) chosen = Math.max(0, Math.min(row, next.rows.length - 1));
      else if (next !== form) chosen = 0;
      form = next;
      problems = nextProblems;
      typingIn = null;
      box.hidden = false;
      renderRows();
      renderPanel();
      updateTools();
    },
    update(nextProblems) {
      problems = nextProblems;
      renderRows();
      renderProblems();
    },
    hide() {
      form = null;
      box.hidden = true;
    },
    chosenRow: () => chosen,
  };
}
