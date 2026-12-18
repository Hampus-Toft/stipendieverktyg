/**
 * # App window - User interface
 *
 * **What it is:** the code behind the desktop app's single window
 * (`index.html`): choosing or creating the project folder, building the forms,
 * importing a term, and showing results and a log.
 *
 * **Design:** deliberately thin. Each button calls one use case from the kernel
 * (`createProject`, `buildForms`, `importTerm`) with the app's ports and shows
 * the result. No business rules live here.
 *
 * **Views:** tabs under the header switch between building and importing and
 * the form designer (ADR 0015, `designer/formsView.ts`). The *Experimental
 * features* card lists the toggles in `features.ts` and is hidden when there are none.
 *
 * **Texts:** the window names every text by its key (`data-i18n` attributes in
 * `index.html`, keys in this file) and shows it in the chosen language, Swedish
 * unless the user picks English in the header. Back-quoted words in a text
 * (`` `blanketter` ``) are shown as code.
 *
 * **Error handling:** a `UserError` (something the user can fix) is shown as is;
 * anything else is shown as "An unexpected error occurred" plus details, and also
 * written to the log.
 *
 * @packageDocumentation
 */
import { open } from "@tauri-apps/plugin-dialog";
import templateUrl from "../../resources/blankettdefinitioner.xlsx?url";
import definitionsUrl from "../../resources/blanketter.json?url";
import { createTauriPorts } from "../composition/tauri";
import { buildForms, type BuildReport } from "../kernel/build/buildForms";
import { importTerm, type ImportResult } from "../kernel/import/importTerm";
import { createProject } from "../kernel/project/createProject";
import { UserError } from "../kernel/model/errors";
import type { Reporter } from "../kernel/ports";
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  msg,
  translator,
  type Message,
} from "../kernel/i18n/messages";
import { CATALOGS } from "../locales/catalogs";
import { setUpFormsView } from "./designer/formsView";
import { FEATURES, isFeatureOn, setFeature } from "./features";
import { escapeHtml } from "./html";
import { loadSetting, saveSetting } from "./settings";

/** The app's adapters, loading in the background (the form fonts are read first), so the window shows at once. */
const portsReady = createTauriPorts();
/** Shorthand for `document.getElementById`. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const projectPath = $("project-path");
const buildButton = $<HTMLButtonElement>("build");
const importButton = $<HTMLButtonElement>("import");
const languageSelect = $<HTMLSelectElement>("language");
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
  info: (m) => appendLog(t(m)),
  warn: (m) => appendLog("! " + t(m)),
};

/** Adds a line to the log box. */
function appendLog(line: string) {
  log.textContent += line + "\n";
  log.scrollTop = log.scrollHeight;
}

/** A translated text as HTML: escaped, with back-quoted words shown as code. */
function html(m: Message | string): string {
  return escapeHtml(t(m)).replace(/`([^`]+)`/g, "<code>$1</code>");
}

/** Fills every element marked with `data-i18n` with its text in the chosen language. */
function applyTexts() {
  document.documentElement.lang = language;
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = el.dataset.i18n!;
    if (el.tagName === "TITLE") el.textContent = t(msg(key));
    else el.innerHTML = html(msg(key));
  }
  languageSelect.value = language;
}

/** Shows the project folder and enables the buttons that need one. */
function showProject() {
  projectPath.textContent = projectDir ?? t(msg("project-main-text-noFolderChosen"));
  buildButton.disabled = !projectDir;
  importButton.disabled = !projectDir;
}

/** Opens the system's folder dialog. Returns `null` if the user cancels. */
async function chooseFolder(title: Message): Promise<string | null> {
  // recursive: grants access to everything inside the picked folder (persisted by the persisted-scope plugin)
  const picked = await open({
    directory: true,
    multiple: false,
    recursive: true,
    title: t(title),
  });
  return typeof picked === "string" ? picked : null;
}

/** Runs an action with buttons disabled; shows user errors as plain messages. */
async function run(target: HTMLElement, action: () => Promise<string>) {
  const buttons = [...document.querySelectorAll("button")];
  buttons.forEach((b) => (b.disabled = true));
  target.innerHTML = `<em>${html(msg("common-main-text-working"))}</em>`;
  try {
    target.innerHTML = await action();
  } catch (e) {
    const message = e instanceof UserError
      ? e.toText(t)
      : t(msg("common-dialog-error-unexpected", { details: String((e as Error)?.message ?? e) }));
    target.innerHTML = `<div class="error">${escapeHtml(message)}</div>`;
    appendLog(message);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
    showProject();
  }
}

/** The build result as HTML: one row per created PDF, then any notes. */
function renderBuild(report: BuildReport): string {
  const rows = report.built
    .map((b) => `<tr><td>${escapeHtml(b.file)}</td><td>${html(msg("build-main-text-pageCount", { pages: b.pages }))}</td>`
      + `<td>${html(msg("build-main-text-version", { hash: b.hash }))}</td></tr>`)
    .join("");
  const warnings = report.warnings.length
    ? `<p><strong>${html(msg("build-main-heading-notes"))}</strong></p><ul>${report.warnings.map((w) => `<li>${html(w)}</li>`).join("")}</ul>`
    : "";
  return `<p>${html(msg("build-main-text-formsBuilt", { count: report.built.length }))}</p><table>${rows}</table>${warnings}`;
}

/** The import result as HTML: one row per applicant with forms and warnings. */
function renderImport(res: ImportResult): string {
  const rows = res.applicants
    .map((a) => `<tr><td>${escapeHtml(a.folder)}</td><td>${escapeHtml(a.forms.map(t).join(", ") || "-")}</td>`
      + `<td class="${a.warnings.length ? "warn" : "ok"}">${a.warnings.map((w) => escapeHtml(t(w))).join("<br>") || html(msg("import-main-text-noWarnings"))}</td></tr>`)
    .join("");
  return `<p>${html(msg("import-main-text-done", { path: res.workbookPath }))}</p>`
    + `<table><tr><th>${html(msg("import-main-column-applicant"))}</th><th>${html(msg("import-main-column-forms"))}</th>`
    + `<th>${html(msg("import-main-column-warnings"))}</th></tr>${rows}</table>`;
}

/** Connects the tabs, which show the view of the chosen tab. */
function setUpViews() {
  const showForms = setUpFormsView({
    ports: portsReady,
    projectDir: () => projectDir,
    t,
    html,
    language,
  });
  const tabs = [...document.querySelectorAll<HTMLButtonElement>("#tabs [role=tab]")];
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      for (const other of tabs) {
        const chosen = other === tab;
        other.setAttribute("aria-selected", String(chosen));
        $(other.getAttribute("aria-controls")!).hidden = !chosen;
      }
      if (tab.id === "tab-forms") showForms();
    });
  }
}

/**
 * Lists every feature toggle under "Experimental features", or hides the card
 * when there is none. Switching one reloads the window so it takes effect everywhere.
 */
function setUpFeatureToggles() {
  $("experimental-card").hidden = FEATURES.length === 0;
  for (const feature of FEATURES) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.id = `feature-${feature.name}`;
    box.checked = isFeatureOn(feature);
    box.addEventListener("change", () => {
      setFeature(feature, box.checked);
      location.reload();
    });
    const label = document.createElement("label");
    label.className = "option";
    const text = document.createElement("span");
    text.textContent = t(msg(feature.label));
    label.append(box, text);
    $("feature-list").append(label);
  }
}

languageSelect.addEventListener("change", () => {
  saveSetting("language", languageSelect.value);
  location.reload();
});

$("choose-project").addEventListener("click", async () => {
  const dir = await chooseFolder(msg("project-dialog-heading-chooseProjectFolder"));
  if (!dir) return;
  projectDir = dir;
  saveSetting("projectDir", dir);
  showProject();
});

$("create-project").addEventListener("click", () =>
  run($("build-result"), async () => {
    const dir = await chooseFolder(msg("project-dialog-heading-chooseEmptyFolder"));
    if (!dir) return "";
    const template = new Uint8Array(await (await fetch(templateUrl)).arrayBuffer());
    const definitions = await (await fetch(definitionsUrl)).text();
    const file = await createProject((await portsReady).fs, dir, template, definitions);
    projectDir = dir;
    saveSetting("projectDir", dir);
    return `<p>${html(msg("project-main-text-projectCreated", { file, button: msg("build-main-button-buildForms") }))}</p>`;
  }),
);

buildButton.addEventListener("click", () =>
  run($("build-result"), async () => {
    appendLog(t(msg("build-log-text-building")));
    const scanMarks = $<HTMLInputElement>("scan-marks").checked;
    return renderBuild(await buildForms(await portsReady, projectDir!, { scanMarks, reporter }));
  }),
);

importButton.addEventListener("click", () =>
  run($("import-result"), async () => {
    const termDir = await chooseFolder(msg("import-dialog-heading-chooseTermFolder"));
    if (!termDir) return "";
    appendLog(t(msg("import-log-text-reading", { folder: termDir })));
    return renderImport(await importTerm(await portsReady, {
      termDir,
      projectDir: projectDir!,
      reporter,
      language,
    }));
  }),
);

applyTexts();
setUpViews();
setUpFeatureToggles();
showProject();
