/**
 * # App window — User interface
 *
 * **What it is:** the code behind the desktop app's single window
 * (`index.html`): choosing or creating the project folder, building the forms,
 * importing a term, and showing results and a log.
 *
 * **Design:** deliberately thin. Each button calls one use case from the kernel
 * (`createProject`, `buildForms`, `importTerm`) with the app's ports and shows
 * the result. No business rules live here. All texts are in Swedish, for the
 * nation's volunteers.
 *
 * **Error handling:** a `UserError` (something the user can fix) is shown as is;
 * anything else is shown as "Ett oväntat fel inträffade" plus details, and also
 * written to the log.
 *
 * @packageDocumentation
 */
import { open } from "@tauri-apps/plugin-dialog";
import templateUrl from "../../resources/blankettdefinitioner.xlsx?url";
import { createTauriPorts } from "../composition/tauri";
import { buildForms, type BuildReport } from "../kernel/build/buildForms";
import { importTerm, type ImportResult } from "../kernel/import/importTerm";
import { createProject } from "../kernel/project/createProject";
import { UserError } from "../kernel/model/errors";
import type { Reporter } from "../kernel/ports";
import { DEFAULT_LANGUAGE, isLanguage, translator } from "../kernel/i18n/messages";
import { CATALOGS } from "../locales/catalogs";
import { loadSetting, saveSetting } from "./settings";

/** The app's adapters. */
const ports = createTauriPorts();
/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const projectPath = $("project-path");
const buildButton = $<HTMLButtonElement>("build");
const importButton = $<HTMLButtonElement>("import");
const log = $("log");
/** The chosen language, remembered between runs (Swedish unless changed). */
const savedLanguage = loadSetting("language");
const language = isLanguage(savedLanguage) ? savedLanguage : DEFAULT_LANGUAGE;
/** Translates messages into the chosen language. */
const t = translator(CATALOGS[language]);
/** The chosen project folder, remembered between runs. */
let projectDir: string | null = loadSetting("projectDir");

/** Shows progress messages in the log box. */
const reporter: Reporter = {
  info: (m) => appendLog(m),
  warn: (m) => appendLog("! " + m),
};

/** Adds a line to the log box. */
function appendLog(line: string) {
  log.textContent += line + "\n";
  log.scrollTop = log.scrollHeight;
}

/** Makes text safe to put into HTML (file and folder names can contain anything). */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Shows the project folder and enables the buttons that need one. */
function showProject() {
  projectPath.textContent = projectDir ?? "Ingen mapp vald";
  buildButton.disabled = !projectDir;
  importButton.disabled = !projectDir;
}

/** Opens the system's folder dialog. Returns `null` if the user cancels. */
async function chooseFolder(title: string): Promise<string | null> {
  // recursive: grants access to everything inside the picked folder (persisted by the persisted-scope plugin)
  const picked = await open({ directory: true, multiple: false, recursive: true, title });
  return typeof picked === "string" ? picked : null;
}

/** Runs an action with buttons disabled; shows user errors as plain messages. */
async function run(target: HTMLElement, action: () => Promise<string>) {
  const buttons = [...document.querySelectorAll("button")];
  buttons.forEach((b) => (b.disabled = true));
  target.innerHTML = "<em>Arbetar…</em>";
  try {
    target.innerHTML = await action();
  } catch (e) {
    const message = e instanceof UserError ? e.toText(t) : `Ett oväntat fel inträffade:\n${(e as Error)?.message ?? e}`;
    target.innerHTML = `<div class="error">${escapeHtml(message)}</div>`;
    appendLog(message);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
    showProject();
  }
}

/** The build result as HTML: one row per created PDF, then any notes. */
function renderBuild(report: BuildReport): string {
  const rows = report.built.map((b) => `<tr><td>${escapeHtml(b.file)}</td><td>${b.pages} sid</td><td>version ${b.hash}</td></tr>`).join("");
  const warnings = report.warnings.length
    ? `<p><strong>Observera:</strong></p><ul>${report.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>`
    : "";
  return `<p>${report.built.length} blanketter skapade i mappen <code>blanketter</code>.</p><table>${rows}</table>${warnings}`;
}

/** The import result as HTML: one row per applicant with forms and warnings. */
function renderImport(res: ImportResult): string {
  const rows = res.applicants
    .map((a) => `<tr><td>${escapeHtml(a.folder)}</td><td>${escapeHtml(a.forms.join(", ") || "–")}</td>`
      + `<td class="${a.warnings.length ? "warn" : "ok"}">${a.warnings.map(escapeHtml).join("<br>") || "Inga varningar"}</td></tr>`)
    .join("");
  return `<p>Klart. Resultatet finns i <code>${escapeHtml(res.workbookPath)}</code></p>`
    + `<table><tr><th>Sökande</th><th>Blanketter</th><th>Varningar</th></tr>${rows}</table>`;
}

$("choose-project").addEventListener("click", async () => {
  const dir = await chooseFolder("Välj projektmappen (där blankettdefinitioner.xlsx finns)");
  if (!dir) return;
  projectDir = dir;
  saveSetting("projectDir", dir);
  showProject();
});

$("create-project").addEventListener("click", () =>
  run($("build-result"), async () => {
    const dir = await chooseFolder("Välj en tom mapp för det nya projektet");
    if (!dir) return "";
    const template = new Uint8Array(await (await fetch(templateUrl)).arrayBuffer());
    const file = await createProject(ports.fs, dir, template);
    projectDir = dir;
    saveSetting("projectDir", dir);
    return `<p>Skapade <code>${escapeHtml(file)}</code>. Öppna den i Excel, anpassa texterna, spara och tryck sedan <em>Bygg blanketter</em>.</p>`;
  }),
);

buildButton.addEventListener("click", () =>
  run($("build-result"), async () => {
    appendLog("Bygger blanketter…");
    const scanMarks = $<HTMLInputElement>("scan-marks").checked;
    return renderBuild(await buildForms(ports, projectDir!, { scanMarks, reporter }));
  }),
);

importButton.addEventListener("click", () =>
  run($("import-result"), async () => {
    const termDir = await chooseFolder("Välj terminsmappen (t.ex. HT26)");
    if (!termDir) return "";
    appendLog(`Läser in ${termDir}…`);
    return renderImport(await importTerm(ports, { termDir, projectDir: projectDir!, reporter }));
  }),
);

showProject();
