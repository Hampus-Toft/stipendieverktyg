/**
 * # Check an application - Test
 *
 * **What it checks:** {@link judgeApplication} (ADR 0011, rules 3 and 4) on
 * made-up file reports: a signed form with its attachments is "complete"; any
 * problem, any point that could not be confirmed, a picture, an unreadable file,
 * an unknown form version or a paper form prevents it; wrapped warnings are
 * unwrapped and keep the form or file they are about.
 *
 * The same use case over the real sample applications is tested in
 * `test/adapters/selfCheck.e2e.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { msg } from "../../src/kernel/i18n/messages";
import { summariseApplicant, type ApplicantReport } from "../../src/kernel/import/applicant";
import { KIND_IMAGE, KIND_UNREADABLE } from "../../src/kernel/import/classify";
import type { FileReport } from "../../src/kernel/import/inspectFile";
import type { ScannedForm } from "../../src/kernel/import/scans";
import type { TemplateEntry } from "../../src/kernel/model/template";
import { judgeApplication, selfCheckItemsOf } from "../../src/kernel/selfcheck/checkApplication";

const ENTRY = {
  id: "ansokan",
  lang: "sv",
  hash: "abc123",
  vittnen: 2,
  intygare: 0,
  kraver: ["ladok_intyg"],
} as TemplateEntry;

function file(name: string, kind: string, extra: Partial<FileReport> = {}): FileReport {
  return {
    name,
    kind,
    notes: [],
    noteIsWarning: true,
    signatures: [],
    form: null,
    paperPages: [],
    ...extra,
  };
}

const signedForm = (warnings = [] as ReturnType<typeof msg>[]) => file("ansokan.pdf", "ansokan", { form: { entry: ENTRY, values: {}, warnings } });
const transcript = file("intyg.pdf", "ladok_intyg");
const judge = (files: FileReport[]) => judgeApplication(summariseApplicant("", files));

describe("judgeApplication", () => {
  it("calls a signed form with every required attachment complete", () => {
    const r = judge([signedForm(), transcript]);
    expect(r.complete).toBe(true);
    expect(r.items.map((i) => [i.result, i.text?.key])).toEqual([
      ["confirmed", "selfcheck-page-text-formChecked"],
      ["confirmed", "selfcheck-page-text-attachmentFound"],
    ]);
  });

  it("is not complete with a problem, and lists the problem first", () => {
    const r = judge([signedForm([msg("import-log-warning-tooFewSignatures", { count: 1, expected: 3 })]), transcript]);
    expect(r.complete).toBe(false);
    expect(r.items[0]).toEqual({
      result: "problem",
      text: msg("selfcheck-page-warning-tooFewSignatures", { count: 1, expected: 3 }),
      about: "ansokan",
      warning: msg("import-log-warning-tooFewSignatures", { count: 1, expected: 3 }),
    });
    expect(r.items.some((i) => i.text?.key === "selfcheck-page-text-formChecked")).toBe(false);
  });

  it("is not complete when something could not be confirmed", () => {
    const r = judge([signedForm([msg("import-log-warning-witnessNotSigned", { n: 1, name: "Bo Ek" })]), transcript]);
    expect(r.complete).toBe(false);
    expect(r.items[0].result).toBe("couldNotConfirm");
  });

  it("is not complete when a required attachment was not recognised", () => {
    const r = judge([signedForm()]);
    expect(r.complete).toBe(false);
    expect(r.items[0].warning).toEqual(msg("import-log-warning-missingAttachment", { kind: "ladok_intyg" }));
  });

  it("is not complete with a picture or an unreadable file", () => {
    for (const kind of [KIND_IMAGE, KIND_UNREADABLE]) {
      const r = judge([signedForm(), transcript, file("x", kind)]);
      expect(r.complete, kind).toBe(false);
      expect(r.items[0].warning?.key, kind).toBe("import-log-warning-filesToReview");
    }
  });

  it("is not complete without a form, or with an unknown form version", () => {
    expect(judge([transcript]).complete).toBe(false);
    const unknown = file("ansokan.pdf", "ansokan", { notes: [msg("import-log-warning-unknownFormVersion")] });
    const r = judge([unknown, transcript]);
    expect(r.complete).toBe(false);
    expect(r.items.map((i) => [i.result, i.about, i.warning?.key])).toContainEqual([
      "couldNotConfirm",
      "ansokan.pdf",
      "import-log-warning-unknownFormVersion",
    ]);
  });

  it("is never complete with a paper form", () => {
    const applicant: ApplicantReport = {
      ...summariseApplicant("", [signedForm(), transcript]),
      paperForms: [{ form: {} as ScannedForm, warnings: [] }],
    };
    expect(judgeApplication(applicant).complete).toBe(false);
  });

  describe("ticked scholarships (ADR 0012)", () => {
    const withRules = {
      ...ENTRY,
      documentKinds: [
        {
          key: "ladok_intyg",
          sv: "Ladok",
          en: "Ladok",
          keywords: ["Ladok"],
          pdf: true,
        },
        {
          key: "personbevis",
          sv: "Personbevis",
          en: "Personal certificate",
          keywords: ["Skatteverket"],
          pdf: true,
        },
        {
          key: "medlemskap",
          sv: "Medlemskap",
          en: "Membership",
          keywords: [],
          pdf: false,
        },
      ],
      scholarshipRules: [
        {
          key: "fodd",
          requires: ["personbevis"],
          reminderSv: "Bifoga personbevis som visar födelseort.",
          reminderEn: "",
        },
        {
          key: "nation",
          requires: ["medlemskap"],
          reminderSv: "",
          reminderEn: "",
        },
      ],
    } as TemplateEntry;
    const formTicking = (values: Record<string, string>) => file("ansokan.pdf", "ansokan", {
      form: { entry: withRules, values, warnings: [] },
    });
    const certificate = file("personbevis.pdf", "personbevis");
    const results = (files: FileReport[]) => judge(files).items.map((i) => [i.result, i.text?.key]);

    it("confirms a PDF kind found by its keywords, and always shows the reminder", () => {
      const r = judge([formTicking({ stip_fodd: "X" }), transcript, certificate]);
      expect(r.items.map((i) => [i.result, i.text?.key])).toEqual([
        ["couldNotConfirm", "selfcheck-page-warning-scholarshipReminder"],
        ["confirmed", "selfcheck-page-text-formChecked"],
        ["confirmed", "selfcheck-page-text-attachmentFound"],
        ["confirmed", "selfcheck-page-text-scholarshipAttachmentFound"],
      ]);
      expect(r.items[3].text?.params).toEqual({ kind: "personbevis", scholarship: "fodd" });
      expect(r.complete).toBe(false);
    });
    it("asks for a PDF kind that was not found as a PDF", () => {
      expect(results([formTicking({ stip_fodd: "X" }), transcript])).toContainEqual([
        "couldNotConfirm",
        "selfcheck-page-warning-missingScholarshipAttachment",
      ]);
    });
    it("never confirms a kind that need not be a PDF, and says to check it by hand", () => {
      const r = results([formTicking({ stip_nation: "X" }), transcript, file("medlem.png", "#image")]);
      expect(r).toContainEqual(["couldNotConfirm", "selfcheck-page-warning-scholarshipAttachmentNotChecked"]);
      expect(r.filter(([result]) => result === "confirmed").map(([, key]) => key)).toEqual([
        "selfcheck-page-text-formChecked",
        "selfcheck-page-text-attachmentFound",
      ]);
    });
    it("ignores the rules of scholarships that are not ticked", () => {
      expect(judge([formTicking({ stip_fodd: "", stip_nation: "" }), transcript]).complete).toBe(true);
    });
  });

  it("counts a warning missing from the table as could not confirm", () => {
    const r = judge([signedForm([msg("import-log-warning-somethingNew")]), transcript]);
    expect(r.complete).toBe(false);
    expect(r.items[0]).toMatchObject({ result: "couldNotConfirm", text: null });
  });
});

describe("selfCheckItemsOf", () => {
  it("unwraps a list of warnings about one file", () => {
    const wrapped = msg("import-log-warning-aboutFile", {
      file: "a.pdf",
      warning: [msg("import-log-warning-oldForm"), msg("import-log-warning-formFieldsUnreadable")],
    });
    expect(selfCheckItemsOf(wrapped).map((i) => [i.about, i.warning?.key])).toEqual([
      ["a.pdf", "import-log-warning-oldForm"],
      ["a.pdf", "import-log-warning-formFieldsUnreadable"],
    ]);
  });
});
