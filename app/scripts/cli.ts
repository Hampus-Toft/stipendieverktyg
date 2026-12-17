/**
 * # Command line - Entry point
 *
 * **What it is:** the same program as the desktop app, run from a terminal. It
 * uses the same kernel and use cases, wired with Node adapters. Handy for
 * development, for scripts, and for anyone who prefers a terminal.
 *
 * **Usage** (from the `app` folder):
 * ```
 * npm run cli -- create <new-project-folder>
 * npm run cli -- convert <project-folder>
 * npm run cli -- build  <project-folder> [--no-scan-marks]
 * npm run cli -- import <term-folder> --templates <project-folder>
 * ```
 * Add `--lang en` at the end for English output (Swedish is the default).
 * `build` reads the project's `blanketter.json` (the form designer's file, ADR
 * 0015) when it has one, and its workbook otherwise; `create` writes both, and
 * `convert` writes `blanketter.json` from the workbook.
 * Add `--feature <name>` or `--no-feature <name>` to switch an experimental
 * feature on or off for one run, as its toggle does in the app ({@link featureOn}).
 *
 * @packageDocumentation
 */
import { buildForms, readDefinitions, saveDefinitions } from "../src/kernel/build/buildForms";
import { UserError } from "../src/kernel/model/errors";
import type { Reporter } from "../src/kernel/ports";
import { createNodeBuildPorts, createNodePorts } from "../src/composition/node";
import { createProject } from "../src/kernel/project/createProject";
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  msg,
  translator,
} from "../src/kernel/i18n/messages";
import { CATALOGS } from "../src/locales/catalogs";
import type { FeatureToggle } from "../src/ui/features";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The language of the output: `--lang en` or `--lang sv` (default Swedish). */
const langArg = process.argv[process.argv.indexOf("--lang") + 1];
const language = process.argv.includes("--lang") && isLanguage(langArg) ? langArg : DEFAULT_LANGUAGE;
/** Translates messages into that language. */
const t = translator(CATALOGS[language]);

/** Feature names given after `--feature` or `--no-feature` (each flag may be repeated). */
const named = (flag: string) => process.argv.flatMap((arg, i) => (process.argv[i - 1] === flag ? [arg] : []));

/**
 * Whether an experimental feature is on for this run, as its toggle is in the app.
 * @param feature - The toggle, an entry of `FEATURES` in `src/ui/features.ts`.
 * @returns `false` with `--no-feature <name>`, `true` with `--feature <name>`, otherwise the feature's default.
 */
export function featureOn(feature: FeatureToggle): boolean {
  if (named("--no-feature").includes(feature.name)) return false;
  return named("--feature").includes(feature.name) || feature.defaultOn;
}

/** Prints progress to the terminal. */
const reporter: Reporter = {
  info: (m) => console.log("  " + t(m)),
  warn: (m) => console.log("  ! " + t(m)),
};

/** Runs the command given on the command line. */
async function main() {
  const [cmd, target, ...rest] = process.argv.slice(2);
  const resources = join(import.meta.dirname, "..", "resources");
  if (cmd === "create" && target) {
    const template = new Uint8Array(await readFile(join(resources, "blankettdefinitioner.xlsx")));
    const definitions = await readFile(join(resources, "blanketter.json"), "utf8");
    console.log(t(msg("project-cli-text-created", { file: await createProject((await createNodeBuildPorts()).fs, target, template, definitions) })));
  } else if (cmd === "convert" && target) {
    const ports = await createNodeBuildPorts();
    const { defs } = await readDefinitions(ports, target);
    if (await ports.fs.exists(join(target, "blanketter.json"))) throw new UserError(msg("project-dialog-error-definitionsExist", { file: "blanketter.json", folder: target }));
    console.log(t(msg("project-cli-text-created", { file: await saveDefinitions(ports, target, defs) })));
  } else if (cmd === "build" && target) {
    console.log(t(msg("build-cli-heading-builtForms")));
    await buildForms(await createNodeBuildPorts(), target, {
      reporter,
      scanMarks: !rest.includes("--no-scan-marks"),
    });
  } else if (cmd === "import" && target) {
    const { importTerm } = await import("../src/kernel/import/importTerm");
    const i = rest.indexOf("--templates");
    const projectDir = i >= 0 ? rest[i + 1] : process.cwd();
    const res = await importTerm(await createNodePorts(), {
      termDir: target,
      projectDir,
      reporter,
      language,
    });
    console.log("\n" + t(msg("import-cli-text-done", { path: res.workbookPath })));
  } else {
    console.log("Usage: cli create <folder> | cli convert <project-folder> | cli build <project-folder> [--no-scan-marks] | cli import <term-folder> --templates <project-folder>"
      + "  (add --lang en for English, --feature <name> or --no-feature <name> to switch an experimental feature)");
    process.exit(2);
  }
}

main().catch((e) => {
  if (e instanceof UserError) {
    console.error("\n" + e.toText(t) + "\n");
    process.exit(1);
  }
  throw e;
});
