/**
 * # Row edits and undo - Test
 *
 * **What it checks:** the form designer's row changes (add, duplicate,
 * remove, move), the field names it suggests, and undo and redo.
 */
import { describe, expect, it } from "vitest";
import {
  addRow,
  duplicateRow,
  moveRow,
  removeRow,
  suggestKey,
  takenKeys,
} from "../../src/kernel/design/rowEdits";
import { UndoHistory } from "../../src/kernel/design/history";
import { validateForm } from "../../src/kernel/build/validate";
import type { FormDefinition } from "../../src/kernel/model/formDefinition";

/** A small form with a heading and two text fields. */
function form(): FormDefinition {
  return {
    id: "test",
    included: true,
    title: { sv: "Test", en: "" },
    fileName: { sv: "", en: "" },
    witnesses: 0,
    certifiers: 0,
    requires: [],
    labelWidth: 150,
    rows: [
      { type: "heading", text: { sv: "Personuppgifter", en: "Personal details" } },
      { type: "text", key: "namn", text: { sv: "Namn", en: "Name" } },
      { type: "text", key: "epost", text: { sv: "E-post", en: "Email" } },
    ],
  };
}

const keys = (f: FormDefinition) => f.rows.map((r) => r.key ?? r.type);

describe("suggestKey", () => {
  it("writes a label as a field name", () => {
    expect(suggestKey("Födelsedatum", new Set())).toBe("fodelsedatum");
    expect(suggestKey("Gatuadress och ort (Sverige)", new Set())).toBe("gatuadress_och_ort_sverige");
    expect(suggestKey("År", new Set())).toBe("ar");
  });

  it("adds a number when the name is taken", () => {
    expect(suggestKey("namn", new Set(["namn"]))).toBe("namn_2");
    expect(suggestKey("namn_2", new Set(["namn", "namn_2"]))).toBe("namn_3");
  });

  it("falls back to falt and keeps names short", () => {
    expect(suggestKey("!!!", new Set(["falt"]))).toBe("falt_2");
    expect(suggestKey("a".repeat(50), new Set()).length).toBe(30);
  });
});

describe("row edits", () => {
  it("adds a row after the chosen one, with a free field name", () => {
    const f = form();
    expect(addRow(f, "date", 0)).toBe(1);
    expect(keys(f)).toEqual([
      "heading",
      "falt",
      "namn",
      "epost",
    ]);
    expect(addRow(f, "pageBreak", -1)).toBe(0);
    expect(f.rows[0]).toEqual({ type: "pageBreak" });
  });

  it("starts every kind of row valid except for its missing texts", () => {
    const f = form();
    addRow(f, "digits", 2);
    addRow(f, "choice", 3);
    expect(validateForm(f, []).map((p) => p.property)).not.toContain("key");
    expect(validateForm(f, []).map((p) => p.property)).not.toContain("maxLength");
  });

  it("duplicates a row with a new field name", () => {
    const f = form();
    expect(duplicateRow(f, 1)).toBe(2);
    expect(keys(f)).toEqual([
      "heading",
      "namn",
      "namn_2",
      "epost",
    ]);
    f.rows[2].text!.sv = "Ändrat";
    expect(f.rows[1].text!.sv).toBe("Namn");
  });

  it("removes a row and chooses the one that took its place", () => {
    const f = form();
    expect(removeRow(f, 1)).toBe(1);
    expect(removeRow(f, 1)).toBe(0);
    expect(removeRow(f, 0)).toBe(-1);
    expect(f.rows).toEqual([]);
  });

  it("moves a row up, down and to the ends", () => {
    const f = form();
    expect(moveRow(f, 2, 1)).toBe(1);
    expect(keys(f)).toEqual(["heading", "epost", "namn"]);
    expect(moveRow(f, 0, 99)).toBe(2);
    expect(keys(f)).toEqual(["epost", "namn", "heading"]);
  });

  it("lists the field names in use", () => {
    const f = form();
    expect([...takenKeys(f)]).toEqual(["namn", "epost"]);
    expect([...takenKeys(f, f.rows[1])]).toEqual(["epost"]);
  });
});

describe("UndoHistory", () => {
  it("undoes and redoes changes, and a new change drops the redo", () => {
    const history = new UndoHistory<{ n: number }>();
    let state = { n: 1 };
    expect(history.canUndo).toBe(false);
    history.record(state);
    state = { n: 2 };
    history.record(state);
    state.n = 3; // changed in place after recording
    state = history.undo(state)!;
    expect(state).toEqual({ n: 2 });
    state = history.undo(state)!;
    expect(state).toEqual({ n: 1 });
    expect(history.undo(state)).toBeUndefined();
    state = history.redo(state)!;
    expect(state).toEqual({ n: 2 });
    history.record(state);
    expect(history.canRedo).toBe(false);
  });

  it("forgets the oldest states beyond its limit", () => {
    const history = new UndoHistory<number>(2);
    for (const n of [1, 2, 3]) history.record(n);
    expect(history.undo(4)).toBe(3);
    expect(history.undo(3)).toBe(2);
    expect(history.undo(2)).toBeUndefined();
  });
});
