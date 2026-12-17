/**
 * # Generated application cases - Test data
 *
 * **What it is:** the generated test set of ADR 0014: one complete application
 * in each language and one application per defect the self-check page must
 * catch, each with the result the page must give. Every person in it is
 * invented, every signature comes from a test certificate made on the spot.
 *
 * **Used by:** `test/adapters/generatedApplications.e2e.test.ts` (checks the
 * results) and `scripts/make-test-applications.ts` (writes the files and the
 * print pack to photograph).
 */
import type { WarningResult } from "../../src/kernel/selfcheck/warningResults";
import {
  fillForm,
  photo,
  sign,
  textPdf,
  type Answers,
  type Signer,
  type TestProject,
} from "./applications";

/** A file of a generated application. */
export interface GeneratedFile {
  /** File name, as the applicant would send it. */
  name: string;
  /** Its content. */
  bytes: Uint8Array;
}

/** One generated application and what the self-check page must say about it. */
export interface ApplicationCase {
  /** Folder name, ASCII, e.g. `complete-sv`. */
  id: string;
  /** What is wrong with it (or that nothing is), for the shot list. */
  what: string;
  /** Makes its files. */
  files(project: TestProject): Promise<GeneratedFile[]>;
  /** Whether the page must call it complete. */
  complete: boolean;
  /** Every warning the page must show, with its result; no others may appear. */
  warnings: [WarningResult, string][];
}

const APPLICANT: Signer = { name: "Test Testsson", login: "tete1234@user.uu.se" };
const WITNESS1: Signer = { name: "Vera Vittne", login: "vevi1111@user.uu.se" };
const WITNESS2: Signer = { name: "Ville Vittnesson", login: "vivi2222@user.uu.se" };

/** Answers of a correct application by the invented applicant. */
const ANSWERS: Answers = {
  namn: APPLICANT.name,
  personnummer: "199001011239",
  uu_anvandarnamn: "tete1234",
  vittne1_namn: WITNESS1.name,
  vittne2_namn: WITNESS2.name,
};

const LADOK = [
  "Ladok",
  "Resultatintyg",
  "Test Testsson, 199001011239",
  "Kandidatprogram i testning, 180 hp",
];

/** Fills in a form and lets each signer sign it in turn. */
async function signed(pdf: Uint8Array, answers: Answers, signers: Signer[]): Promise<Uint8Array> {
  let out = await fillForm(pdf, answers);
  for (const s of signers) out = await sign(out, s);
  return out;
}

/**
 * A full application: the application form and the self-declaration, both
 * signed by the applicant and two witnesses, and a Ladok transcript. Each
 * case changes one thing; changed answers and signers apply to the
 * application form only, so each defect shows once.
 */
async function application(
  p: TestProject,
  change: { lang?: "sv" | "en"; answers?: Answers; signers?: Signer[]; ladok?: "pdf" | "photo" | "none" } = {},
): Promise<GeneratedFile[]> {
  const lang = change.lang ?? "sv";
  const answers = { ...ANSWERS, ...change.answers };
  const signers = change.signers ?? [APPLICANT, WITNESS1, WITNESS2];
  const files: GeneratedFile[] = [
    { name: `ansokan_${lang}.pdf`, bytes: await signed(await p.form("ansokan", lang), answers, signers) },
    {
      name: `sjalvdeklaration_${lang}.pdf`,
      bytes: await signed(await p.form("sjalvdeklaration", lang), ANSWERS, [APPLICANT, WITNESS1, WITNESS2]),
    },
  ];
  const ladok = change.ladok ?? "pdf";
  if (ladok === "pdf") files.push({ name: "ladok.pdf", bytes: await textPdf(LADOK) });
  if (ladok === "photo") files.push({ name: "ladok.jpg", bytes: await photo(LADOK) });
  return files;
}

/** Appends bytes after the last signature, as an edit after signing would. */
function changedAfterSigning(pdf: Uint8Array): Uint8Array {
  const tail = new TextEncoder().encode("\n% changed after signing\n");
  const out = new Uint8Array(pdf.length + tail.length);
  out.set(pdf, 0);
  out.set(tail, pdf.length);
  return out;
}

/** The generated test set. */
export const CASES: ApplicationCase[] = [
  {
    id: "complete-sv",
    what: "Complete application on the Swedish forms.",
    files: (p) => application(p),
    complete: true,
    warnings: [],
  },
  {
    id: "complete-en",
    what: "Complete application on the English forms.",
    files: (p) => application(p, { lang: "en" }),
    complete: true,
    warnings: [],
  },
  {
    id: "unsigned",
    what: "Application form filled in but not signed by anyone.",
    files: (p) => application(p, { signers: [] }),
    complete: false,
    warnings: [["problem", "import-log-warning-notSignedStillFillable"]],
  },
  {
    id: "second-witness-missing",
    what: "The second witness did not sign the application form.",
    files: (p) => application(p, { signers: [APPLICANT, WITNESS1] }),
    complete: false,
    warnings: [
      ["problem", "import-log-warning-tooFewSignatures"],
      ["couldNotConfirm", "import-log-warning-witnessNotSigned"],
    ],
  },
  {
    id: "witness-misspelled",
    what: "The second witness's name is misspelled on the application form.",
    files: (p) => application(p, { answers: { vittne2_namn: "Wille Vitnesson" } }),
    complete: false,
    warnings: [
      ["couldNotConfirm", "import-log-warning-witnessNotSigned"],
      ["couldNotConfirm", "import-log-warning-unknownSigners"],
    ],
  },
  {
    id: "signed-twice",
    what: "The first witness signed the application form twice, the second not at all.",
    files: (p) => application(p, { signers: [APPLICANT, WITNESS1, WITNESS1] }),
    complete: false,
    warnings: [
      ["problem", "import-log-warning-signedTwice"],
      ["couldNotConfirm", "import-log-warning-witnessNotSigned"],
      ["couldNotConfirm", "import-log-warning-unknownSigners"],
    ],
  },
  {
    id: "witness-is-applicant",
    what: "The applicant wrote their own name as the second witness.",
    files: (p) => application(p, { answers: { vittne2_namn: APPLICANT.name } }),
    complete: false,
    warnings: [
      ["couldNotConfirm", "import-log-warning-witnessIsApplicant"],
      ["couldNotConfirm", "import-log-warning-witnessNotSigned"],
      ["couldNotConfirm", "import-log-warning-unknownSigners"],
    ],
  },
  {
    id: "witness-name-missing",
    what: "The second witness's name is left empty on the application form.",
    files: (p) => application(p, { answers: { vittne2_namn: "" } }),
    complete: false,
    warnings: [
      ["problem", "import-log-warning-witnessNameMissing"],
      ["couldNotConfirm", "import-log-warning-unknownSigners"],
    ],
  },
  {
    id: "check-digit-wrong",
    what: "The personal identity number has a wrong check digit.",
    files: (p) => application(p, { answers: { personnummer: "199001011238" } }),
    complete: false,
    warnings: [["problem", "import-log-warning-invalidCheckDigit"]],
  },
  {
    id: "no-personal-number",
    what: "Neither a personal identity number nor a date of birth is given.",
    files: (p) => application(p, { answers: { personnummer: "" } }),
    complete: false,
    warnings: [["problem", "import-log-warning-noPersonalNumberOrBirthDate"]],
  },
  {
    id: "text-continues",
    what: "The box saying the text continues in an attachment is ticked.",
    files: (p) => application(p, { answers: { fortsattning_bilaga: true } }),
    complete: false,
    warnings: [["couldNotConfirm", "import-log-warning-textContinuesInAttachment"]],
  },
  {
    id: "ladok-missing",
    what: "No Ladok transcript is attached.",
    files: (p) => application(p, { ladok: "none" }),
    complete: false,
    warnings: [["couldNotConfirm", "import-log-warning-missingAttachment"]],
  },
  {
    id: "ladok-photo",
    what: "The Ladok transcript is sent as a photo, which the page cannot read.",
    files: (p) => application(p, { ladok: "photo" }),
    complete: false,
    warnings: [
      ["couldNotConfirm", "import-log-warning-filesToReview"],
      ["couldNotConfirm", "import-log-warning-missingAttachment"],
    ],
  },
  {
    id: "changed-after-signing",
    what: "The application form was changed after the last signature (each of its three signatures reports it).",
    files: async (p) => {
      const files = await application(p);
      files[0].bytes = changedAfterSigning(files[0].bytes);
      return files;
    },
    complete: false,
    warnings: [
      ["couldNotConfirm", "import-log-warning-signatureProblem"],
      ["couldNotConfirm", "import-log-warning-signatureProblem"],
      ["couldNotConfirm", "import-log-warning-signatureProblem"],
    ],
  },
  {
    id: "no-form",
    what: "Only the Ladok transcript is sent, no form.",
    files: async (p) => (await application(p)).slice(2),
    complete: false,
    warnings: [["couldNotConfirm", "import-log-warning-noFormFound"]],
  },
];
