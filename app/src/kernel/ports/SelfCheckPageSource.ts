/**
 * # SelfCheckPageSource - Port (interface)
 *
 * **What it does:** hands over the files of the applicant self-check page
 * (ADR 0011) as they were built by `npm run build:selfcheck`, so that
 * "Bygg blanketter" can publish the page next to the forms.
 *
 * **Why it is a port:** the page's files live in different places depending on
 * where the program runs: bundled inside the desktop app, or in the
 * `dist-selfcheck/` folder for the command line. The kernel only needs the files.
 *
 * **What you will find here:** the {@link SelfCheckPageSource} interface and the
 * {@link PageFile} type.
 *
 * **Implemented by:** `adapters/browser/FetchedSelfCheckPage.ts` (desktop app) and
 * `adapters/node/NodeSelfCheckPage.ts` (command line and tests).
 *
 * @packageDocumentation
 */

/** One file of the page. */
export interface PageFile {
  /** Path inside the page's folder, always with `/`, e.g. `selfcheck.html` or `assets/selfcheck-1a2b.js`. */
  path: string;
  /** The file's bytes. */
  data: Uint8Array;
}

/** Where the built self-check page comes from. */
export interface SelfCheckPageSource {
  /**
   * Reads every file of the built page.
   * @returns The files, or `null` when this copy of the program was built without
   *   the page (for example a developer run before `npm run build:selfcheck`).
   */
  files(): Promise<PageFile[] | null>;
}
