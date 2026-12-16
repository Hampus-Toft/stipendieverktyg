/**
 * # FetchedSelfCheckPage - Adapter for the `SelfCheckPageSource` port
 *
 * **Library:** none. Uses the web view's `fetch` to read files bundled with the app.
 *
 * **What it does:** hands over the self-check page that was bundled into the
 * desktop app when it was built. The bundler gives each file of
 * `dist-selfcheck/` an address inside the app; this adapter reads them back,
 * so no network is needed.
 *
 * **What you will find here:** {@link FetchedSelfCheckPage} and {@link LoadUrl}.
 *
 * @packageDocumentation
 */
import type { PageFile, SelfCheckPageSource } from "../../kernel/ports";

/** Reads the bytes behind an address. */
export type LoadUrl = (url: string) => Promise<Uint8Array>;

/** Reads a bundled file with `fetch`. */
const fetchBytes: LoadUrl = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load the bundled file ${url} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
};

/** The self-check page bundled into the app. Each method follows the `SelfCheckPageSource` port. */
export class FetchedSelfCheckPage implements SelfCheckPageSource {
  /**
   * @param urls - Each file's path inside the page's folder (with `/`) and its address in the app.
   *   Empty when the app was built without the page.
   * @param load - Reads an address; `fetch` unless a test passes another.
   */
  constructor(
    private readonly urls: Readonly<Record<string, string>>,
    private readonly load: LoadUrl = fetchBytes,
  ) {}

  async files(): Promise<PageFile[] | null> {
    const entries = Object.entries(this.urls);
    if (!entries.length) return null;
    return Promise.all(entries.map(async ([path, url]) => ({ path, data: await this.load(url) })));
  }
}
