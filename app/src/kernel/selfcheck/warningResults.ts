/**
 * # Warning results - Kernel logic (self-check)
 *
 * **What it does:** says, for every warning the import can give, what the
 * applicant self-check page makes of it: a *problem* (the page is certain
 * something is wrong) or *could not confirm* (the page cannot tell, so the
 * applicant must check it by hand), and which text tells the applicant what to do.
 *
 * **Why it exists:** the import's warnings are written for a reviewer who looks
 * at the file anyway, and some of them are guesses (an attachment recognised by
 * keywords, a name that matches word by word). The self-check page must never
 * call an incomplete application complete, so every warning needs a deliberate
 * decision (ADR 0011, rules 3, 5 and 6). `test/kernel/warningResults.test.ts`
 * fails when a new import warning is missing here. When in doubt, a warning is
 * *could not confirm*.
 *
 * **What you will find here:** {@link WARNING_RESULTS}, {@link WRAPPER_WARNINGS},
 * and the {@link WarningResult} and {@link WarningForApplicant} types.
 *
 * @packageDocumentation
 */

/**
 * What the self-check page makes of an import warning.
 *
 * - `problem`: the page is certain something is wrong (for example no signature at all).
 * - `couldNotConfirm`: the warning is a guess or something the page cannot read, so
 *   the applicant must check it by hand. It still prevents "complete".
 */
export type WarningResult = "problem" | "couldNotConfirm";

/** One row of {@link WARNING_RESULTS}. */
export interface WarningForApplicant {
  /** Whether the warning is certain or a guess. */
  result: WarningResult;
  /**
   * The applicant-facing text key (`selfcheck-page-warning-*`). It uses only
   * placeholders that the import warning has, so the warning's values fill it in.
   */
  text: string;
}

/**
 * Import warnings that only wrap another warning with the file or form it is
 * about (`{file}: {warning}`). They have no result of their own: the wrapped
 * warning decides.
 */
export const WRAPPER_WARNINGS: readonly string[] = [
  "import-log-warning-aboutFile",
  "import-log-warning-aboutForm",
];

const PAPER_FORM = "selfcheck-page-warning-paperForm";

/**
 * Every import warning key (except {@link WRAPPER_WARNINGS}) with its result
 * for the applicant and the text that says what to do.
 *
 * @remarks
 * Only certain checks are `problem`: no signature or too few, the same person
 * signing twice, a personal identity number with a wrong date or check digit, and
 * an empty required field. Name matching (`samePerson`), attachment recognition
 * (`DOC_TYPES`), signature verdicts other than "ok", and anything about paper
 * forms are guesses or out of the page's reach, so they are `couldNotConfirm`.
 * A 12-digit length warning is `couldNotConfirm` because international students
 * may have no Swedish personal identity number.
 */
export const WARNING_RESULTS: Readonly<Record<string, WarningForApplicant>> = {
  "import-log-warning-applicantNotSigned": { result: "couldNotConfirm", text: "selfcheck-page-warning-applicantNotSigned" },
  "import-log-warning-attachmentNotChecked": { result: "couldNotConfirm", text: "selfcheck-page-warning-attachmentNotChecked" },
  "import-log-warning-cannotStraighten": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-certifierNotSigned": { result: "couldNotConfirm", text: "selfcheck-page-warning-certifierNotSigned" },
  "import-log-warning-checkGoranssonSandvikenThesis": { result: "couldNotConfirm", text: "selfcheck-page-warning-checkGoranssonSandvikenThesis" },
  "import-log-warning-filesToReview": { result: "couldNotConfirm", text: "selfcheck-page-warning-filesToReview" },
  "import-log-warning-formFieldsUnreadable": { result: "couldNotConfirm", text: "selfcheck-page-warning-formFieldsUnreadable" },
  "import-log-warning-handwrittenFields": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-invalidCheckDigit": { result: "problem", text: "selfcheck-page-warning-invalidCheckDigit" },
  "import-log-warning-missingAttachment": { result: "couldNotConfirm", text: "selfcheck-page-warning-missingAttachment" },
  "import-log-warning-missingScholarshipAttachment": { result: "couldNotConfirm", text: "selfcheck-page-warning-missingScholarshipAttachment" },
  "import-log-warning-noCornerMarks": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-noFormFound": { result: "couldNotConfirm", text: "selfcheck-page-warning-noFormFound" },
  "import-log-warning-noPersonalNumberOrBirthDate": { result: "problem", text: "selfcheck-page-warning-noPersonalNumberOrBirthDate" },
  "import-log-warning-notSigned": { result: "problem", text: "selfcheck-page-warning-notSigned" },
  "import-log-warning-notSignedStillFillable": { result: "problem", text: "selfcheck-page-warning-notSignedStillFillable" },
  "import-log-warning-oldForm": { result: "couldNotConfirm", text: "selfcheck-page-warning-oldForm" },
  "import-log-warning-pagesMissing": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-paperCheckSignatures": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-personalNumberDate": { result: "problem", text: "selfcheck-page-warning-personalNumberDate" },
  "import-log-warning-personalNumberLength": { result: "couldNotConfirm", text: "selfcheck-page-warning-personalNumberLength" },
  "import-log-warning-qrPageMismatch": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-qrUnreadable": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-scholarshipAttachmentNotChecked": { result: "couldNotConfirm", text: "selfcheck-page-warning-scholarshipAttachmentNotChecked" },
  "import-log-warning-scholarshipReminder": { result: "couldNotConfirm", text: "selfcheck-page-warning-scholarshipReminder" },
  "import-log-warning-signatureProblem": { result: "couldNotConfirm", text: "selfcheck-page-warning-signatureProblem" },
  "import-log-warning-signedTwice": { result: "problem", text: "selfcheck-page-warning-signedTwice" },
  "import-log-warning-textContinuesInAttachment": { result: "couldNotConfirm", text: "selfcheck-page-warning-textContinuesInAttachment" },
  "import-log-warning-textMayBeCut": { result: "couldNotConfirm", text: "selfcheck-page-warning-textMayBeCut" },
  "import-log-warning-tooFewCornerMarks": { result: "couldNotConfirm", text: PAPER_FORM },
  "import-log-warning-tooFewSignatures": { result: "problem", text: "selfcheck-page-warning-tooFewSignatures" },
  "import-log-warning-unknownFormVersion": { result: "couldNotConfirm", text: "selfcheck-page-warning-unknownFormVersion" },
  "import-log-warning-unknownFormVersionCode": { result: "couldNotConfirm", text: "selfcheck-page-warning-unknownFormVersion" },
  "import-log-warning-unknownSigners": { result: "couldNotConfirm", text: "selfcheck-page-warning-unknownSigners" },
  "import-log-warning-witnessIsApplicant": { result: "couldNotConfirm", text: "selfcheck-page-warning-witnessIsApplicant" },
  "import-log-warning-witnessNameMissing": { result: "problem", text: "selfcheck-page-warning-witnessNameMissing" },
  "import-log-warning-witnessNotSigned": { result: "couldNotConfirm", text: "selfcheck-page-warning-witnessNotSigned" },
};
