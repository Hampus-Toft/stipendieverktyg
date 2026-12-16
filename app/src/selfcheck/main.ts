/**
 * # Self-check page - User interface
 *
 * **What it is:** the code behind the applicant self-check page
 * (`selfcheck.html`, ADR 0011): the applicant drops the files they are about to
 * send, and the page lists what is a problem, what to check by hand and what is
 * confirmed, and whether the application is "complete, as far as this page can
 * check".
 *
 * **Design:** deliberately thin, like the app window. It reads the template
 * index embedded in the page, wires the ports with `createSelfCheckPorts`, calls
 * the kernel's `checkApplication`, and shows the result. No rules live here.
 * Nothing is uploaded or saved: the files are read in this browser window only.
 *
 * **Texts:** every text is a key (`data-i18n` in `selfcheck.html`, keys here),
 * shown in Swedish unless the applicant picks English.
 *
 * @packageDocumentation
 */
import { createSelfCheckPorts } from "../composition/selfcheck";
import {
  checkApplication,
  type SelfCheckReport,
  type SelfCheckResult,
} from "../kernel/selfcheck/checkApplication";
import type { TemplateIndex } from "../kernel/model/template";
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  msg,
  translator,
  type Language,
  type Message,
} from "../kernel/i18n/messages";
import { CATALOGS } from "../locales/catalogs";

/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const languageSelect = $<HTMLSelectElement>("language");
const fileInput = $<HTMLInputElement>("files");
const drop = $("drop");
const result = $("result");
/** Every known form version, embedded in the page when it is built. */
const index = JSON.parse($("template-index").textContent || "{}") as TemplateIndex;

/** The chosen language: Swedish unless the applicant picks English. */
let language: Language = DEFAULT_LANGUAGE;
/** Translates into the chosen language. */
let t = translator(CATALOGS[language]);
/** The label of each result. */
const STATUS: Record<SelfCheckResult, string> = {
  problem: "selfcheck-page-status-problem",
  couldNotConfirm: "selfcheck-page-status-couldNotConfirm",
  confirmed: "selfcheck-page-status-confirmed",
};
/** The last answer, shown again when the language changes. */
let last: { report: SelfCheckReport; files: string[] } | null = null;

/** Makes text safe to put into HTML (file names can contain anything). */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]!);
}

/** A translated text as HTML. */
function html(m: Message | string): string {
  return escapeHtml(t(m));
}

/** Fills every element marked with `data-i18n` with its text in the chosen language. */
function applyTexts() {
  document.documentElement.lang = language;
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(msg(el.dataset.i18n!));
  languageSelect.value = language;
}

/** The answer as HTML: the verdict, then one line per item. */
function render(report: SelfCheckReport, files: string[]): string {
  const verdict = report.complete
    ? `<p class="verdict complete">${html(msg("selfcheck-page-heading-complete"))}</p>`
    : `<p class="verdict incomplete">${html(msg("selfcheck-page-heading-notComplete"))}</p>`;
  const items = report.items.map((i) => {
    const about = i.about ? ` <span class="about">(${escapeHtml(i.about)})</span>` : "";
    return `<li class="${i.result}"><span class="status">${html(msg(STATUS[i.result]))}</span>${about}<br>`
      + `${html(i.text ?? i.warning ?? "")}</li>`;
  });
  return verdict
    + `<ul class="items">${items.join("")}</ul>`
    + `<p class="files">${html(msg("selfcheck-page-text-filesChecked", { files: files.join(", ") }))}</p>`;
}

/** Checks the given files and shows the answer. */
async function check(files: FileList | File[]) {
  const list = [...files];
  if (!list.length) return;
  result.innerHTML = `<p><em>${html(msg("selfcheck-page-text-checking", { count: list.length }))}</em></p>`;
  try {
    const ports = createSelfCheckPorts(list);
    const report = await checkApplication(ports, index, ports.fs.list());
    last = { report, files: list.map((f) => f.name) };
    result.innerHTML = render(last.report, last.files);
  } catch (e) {
    last = null;
    const details = String((e as Error)?.message ?? e);
    result.innerHTML = `<div class="error">${html(msg("common-dialog-error-unexpected", { details }))}</div>`;
  }
}

languageSelect.addEventListener("change", () => {
  if (isLanguage(languageSelect.value)) language = languageSelect.value;
  t = translator(CATALOGS[language]);
  applyTexts();
  if (last) result.innerHTML = render(last.report, last.files);
});
fileInput.addEventListener("change", () => check(fileInput.files ?? []));
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  check(e.dataTransfer?.files ?? []);
});

applyTexts();
