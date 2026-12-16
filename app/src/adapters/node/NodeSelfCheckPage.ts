/**
 * # NodeSelfCheckPage - Adapter for the `SelfCheckPageSource` port
 *
 * **Library:** none (Node's built-in `fs`).
 *
 * **What it does:** reads the built self-check page from a folder on disk,
 * normally `app/dist-selfcheck/` from `npm run build:selfcheck`, for the command
 * line and the tests.
 *
 * **What you will find here:** {@link NodeSelfCheckPage}.
 *
 * @packageDocumentation
 */
import { promises as fs } from "node:fs";
import { join, relative, sep } from "node:path";
import type { PageFile, SelfCheckPageSource } from "../../kernel/ports";

/** The self-check page from a folder. Each method follows the `SelfCheckPageSource` port. */
export class NodeSelfCheckPage implements SelfCheckPageSource {
  /** @param dir - The folder that holds the built page (`selfcheck.html` and `assets/`). */
  constructor(private readonly dir: string) {}

  async files(): Promise<PageFile[] | null> {
    const stat = await fs.stat(this.dir).catch(() => null);
    if (!stat?.isDirectory()) return null;
    const out: PageFile[] = [];
    for (const name of await fs.readdir(this.dir, { recursive: true })) {
      const full = join(this.dir, name);
      if (!(await fs.stat(full)).isFile()) continue;
      out.push({ path: relative(this.dir, full).split(sep).join("/"), data: new Uint8Array(await fs.readFile(full)) });
    }
    return out;
  }
}
