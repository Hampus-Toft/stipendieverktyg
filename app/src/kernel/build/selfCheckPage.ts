/**
 * # Self-check page - Kernel logic (building)
 *
 * **What it does:** writes the applicant self-check page (ADR 0011) into
 * `blanketter/sjalvkontroll/`, next to the forms, with the project's template
 * index embedded, so the page recognises exactly the form versions this project
 * has built: the new ones and every older one still in circulation.
 *
 * **Why it exists:** the page must match the published forms. Writing it in the
 * same step as the forms means it can never be forgotten or out of date.
 *
 * **What you will find here:** {@link writeSelfCheckPage}, {@link embedTemplateIndex},
 * {@link BUILT_PAGE} and {@link PUBLISHED_PAGE}.
 *
 * @packageDocumentation
 */
import type { FileSystem, SelfCheckPageSource } from "../ports";
import type { TemplateIndex } from "../model/template";
import { SELFCHECK_DIR } from "../project/projectFiles";
import { joinPath } from "../util/path";

/** The page's HTML file as `npm run build:selfcheck` names it. */
export const BUILT_PAGE = "selfcheck.html";
/** The name it is published under, so the folder's address opens the page. */
export const PUBLISHED_PAGE = "index.html";

/** The block in the page that holds the template index. */
const INDEX_BLOCK = /(<script type="application\/json" id="template-index">)[\s\S]*?(<\/script>)/;

/**
 * Puts a template index into the page's HTML.
 *
 * @remarks
 * Every `<` is written as `<`, so no text in the index (a form title, a
 * field name) can end the `<script>` block early.
 * @param html - The page as built.
 * @param index - Every form version the page must recognise.
 * @returns The page with the index in its `template-index` block.
 * @throws If the page has no such block (a broken build of the page).
 */
export function embedTemplateIndex(html: string, index: TemplateIndex): string {
  if (!INDEX_BLOCK.test(html)) throw new Error(`The self-check page has no template-index block (${BUILT_PAGE})`);
  const json = JSON.stringify(index).replace(/</g, "\\u003c");
  return html.replace(INDEX_BLOCK, (_, open: string, close: string) => open + json + close);
}

/**
 * Writes the self-check page into the forms folder.
 *
 * @param fs - Where to write.
 * @param source - The built page, or `undefined` when this program has none.
 * @param outputDir - The `blanketter` folder.
 * @param index - The project's template index, embedded in the page.
 * @returns The folder the page was written to, or `null` when there was no page to write.
 */
export async function writeSelfCheckPage(
  fs: FileSystem,
  source: SelfCheckPageSource | undefined,
  outputDir: string,
  index: TemplateIndex,
): Promise<string | null> {
  const files = await source?.files();
  if (!files?.some((f) => f.path === BUILT_PAGE)) return null;
  const dir = joinPath(outputDir, SELFCHECK_DIR);
  for (const f of files) {
    const parts = f.path.split("/");
    await fs.mkdir(joinPath(dir, ...parts.slice(0, -1)));
    if (f.path === BUILT_PAGE) {
      const html = embedTemplateIndex(new TextDecoder().decode(f.data), index);
      await fs.writeTextFile(joinPath(dir, PUBLISHED_PAGE), html);
    } else {
      await fs.writeFile(joinPath(dir, ...parts), f.data);
    }
  }
  return dir;
}
