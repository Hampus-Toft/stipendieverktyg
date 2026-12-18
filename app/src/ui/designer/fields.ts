/**
 * # Designer fields - User interface helper
 *
 * **What it does:** makes the labelled input boxes the form designer uses for
 * a form's settings and for the items of its lists (shared texts,
 * scholarships, document kinds), each bound to one property of one item. It
 * also keeps track of when a change must be recorded for undo.
 *
 * **Why it exists:** those panels differ only in which properties they show.
 * Describing a property once ({@link Field}) and making its box here keeps
 * them alike: same labels, same "empty means default" rule, same marking of a
 * property that has a problem.
 *
 * **What you will find here:** {@link Field}, {@link field} (to describe one),
 * {@link FieldHooks}, {@link fieldBox}, {@link markProblems} and {@link undoRecorder}.
 *
 * @packageDocumentation
 */
import { msg, type Message } from "../../kernel/i18n/messages";
import type { DefinitionProblem } from "../../kernel/build/validate";
import { el } from "../html";

/** One property of an item, as the designer shows it. */
export type Field<T> =
  | {
    /** A line of text, or (`textarea`) a few lines. */
    kind: "text" | "textarea";
    /** The property's name, to mark it when a problem is about it. */
    property: string;
    /** Translation key of the box's label. */
    label: string;
    /** Reads the value. */
    get: (item: T) => string;
    /** Writes the value. */
    set: (item: T, value: string) => void;
  }
  | {
    /** Words separated by commas, such as document kinds or keywords. */
    kind: "words";
    /** The property's name, to mark it when a problem is about it. */
    property: string;
    /** Translation key of the box's label. */
    label: string;
    /** Reads the value. */
    get: (item: T) => string[];
    /** Writes the value. */
    set: (item: T, value: string[]) => void;
  }
  | {
    /** A whole number; an empty box gives `undefined`. */
    kind: "number";
    /** The property's name, to mark it when a problem is about it. */
    property: string;
    /** Translation key of the box's label. */
    label: string;
    /** Reads the value. */
    get: (item: T) => number | undefined;
    /** Writes the value. */
    set: (item: T, value: number | undefined) => void;
  }
  | {
    /** A tick box. */
    kind: "checkbox";
    /** The property's name, to mark it when a problem is about it. */
    property: string;
    /** Translation key of the box's label. */
    label: string;
    /** Reads the value. */
    get: (item: T) => boolean;
    /** Writes the value. */
    set: (item: T, value: boolean) => void;
  };

/** The value a field of a kind holds. */
type ValueOf<K extends Field<unknown>["kind"]> =
  K extends "words" ? string[] : K extends "number" ? number | undefined : K extends "checkbox" ? boolean : string;

/**
 * Describes a field in one line.
 * @param kind - The kind of box.
 * @param property - The property's name, to mark it when a problem is about it.
 * @param label - Translation key of the box's label.
 * @param get - Reads the value.
 * @param set - Writes the value.
 * @returns The field.
 * @example field("text", "key", "design-main-label-listKey", (s) => s.key, (s, v) => (s.key = v))
 */
export function field<T, K extends Field<T>["kind"]>(
  kind: K,
  property: string,
  label: string,
  get: (item: T) => ValueOf<K>,
  set: (item: T, value: ValueOf<K>) => void,
): Field<T> {
  return {
    kind,
    property,
    label,
    get,
    set,
  } as unknown as Field<T>;
}

/** What a box calls when it is changed. */
export interface FieldHooks {
  /** Translates a message into the window's language. */
  t: (m: Message | string) => string;
  /** Called before a change; `input` is the box typed in, if the change is typing. */
  begin: (input?: HTMLElement) => void;
  /** Called after a change. */
  edited: () => void;
}

/**
 * Makes the labelled box for one property of an item.
 * @param item - The item; the box changes it in place.
 * @param field - The property.
 * @param hooks - What to call on a change.
 * @returns The label element, with the box inside.
 */
export function fieldBox<T>(item: T, field: Field<T>, hooks: FieldHooks): HTMLElement {
  const label = (control: HTMLElement) => el("label", { class: "property" }, el("span", { text: hooks.t(msg(field.label)) }), control);
  if (field.kind === "checkbox") {
    const input = el("input", { "type": "checkbox", "data-property": field.property });
    input.checked = field.get(item);
    input.addEventListener("change", () => {
      hooks.begin();
      field.set(item, input.checked);
      hooks.edited();
    });
    return el("label", { class: "option" }, input, el("span", { text: hooks.t(msg(field.label)) }));
  }
  const input = field.kind === "textarea"
    ? el("textarea", { "rows": "2", "data-property": field.property })
    : el("input", { "type": field.kind === "number" ? "number" : "text", "data-property": field.property });
  if (field.kind === "number") input.setAttribute("min", "0");
  input.value = field.kind === "words" ? field.get(item).join(", ") : String(field.get(item) ?? "");
  input.addEventListener("input", () => {
    hooks.begin(input);
    const value = input.value;
    if (field.kind === "words") field.set(item, value.split(",").map((w) => w.trim()).filter(Boolean));
    else if (field.kind === "number") field.set(item, value.trim() === "" || Number.isNaN(Number(value)) ? undefined : Number(value));
    else field.set(item, value);
    hooks.edited();
  });
  return label(input);
}

/**
 * Marks the boxes whose property has a problem, and clears the others.
 * @param container - Where the boxes are.
 * @param problems - The problems of the item the boxes show.
 */
export function markProblems(container: HTMLElement, problems: DefinitionProblem[]): void {
  const wrong = new Set(problems.map((p) => p.property));
  for (const input of container.querySelectorAll<HTMLElement>("[data-property]")) {
    if (wrong.has(input.dataset.property)) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }
}

/**
 * Decides when to record the state for undo: once per typing burst in one
 * box, and before every other change. Leaving the box ends the burst.
 * @param container - The panel whose boxes are watched.
 * @param record - Records the state before a change.
 * @returns The `begin` function for {@link FieldHooks}, and `reset` to end a burst.
 */
export function undoRecorder(container: HTMLElement, record: () => void): { begin: (input?: HTMLElement) => void; reset: () => void } {
  let typingIn: HTMLElement | null = null;
  container.addEventListener("focusout", () => {
    typingIn = null;
  });
  return {
    begin(input) {
      if (input && input === typingIn) return;
      record();
      typingIn = input ?? null;
    },
    reset() {
      typingIn = null;
    },
  };
}
