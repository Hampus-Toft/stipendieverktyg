/**
 * # In-memory ports - Test helpers
 *
 * **What it is:** simple stand-ins for ports, used by the kernel unit tests: a
 * file system in memory, a text measurer where every character is equally
 * wide, and a "renderer" that records layouts instead of drawing PDFs.
 */
import type {
  DirEntry,
  FileSystem,
  PdfFormRenderer,
  TextMetrics,
} from "../../src/kernel/ports";
import type { LayoutDocument } from "../../src/kernel/model/layout";

export class MemoryFileSystem implements FileSystem {
  readonly files = new Map<string, Uint8Array>();
  async readFile(p: string) {
    const f = this.files.get(p);
    if (!f) throw new Error(`no such file ${p}`);
    return f;
  }
  async writeFile(p: string, d: Uint8Array) { this.files.set(p, d); }
  async readTextFile(p: string) { return new TextDecoder().decode(await this.readFile(p)); }
  async writeTextFile(p: string, t: string) { this.files.set(p, new TextEncoder().encode(t)); }
  async readDir(p: string): Promise<DirEntry[]> {
    const prefix = p.endsWith("/") ? p : p + "/";
    const names = new Map<string, boolean>();
    for (const k of this.files.keys()) {
      if (!k.startsWith(prefix)) continue;
      const rest = k.slice(prefix.length).split("/");
      names.set(rest[0], rest.length > 1 || names.get(rest[0]) === true);
    }
    return [...names].map(([name, isDir]) => ({ name, isDirectory: isDir, isFile: !isDir }));
  }
  async exists(p: string) { return this.files.has(p) || [...this.files.keys()].some((k) => k.startsWith(p + "/")); }
  async mkdir() { /* directories are implicit */ }
}

/** Every character is 5 units wide per point of size. */
export const fixedWidthMetrics: TextMetrics = { widthOf: (t, _f, size) => t.length * size * 0.5 };

/** Records the layouts instead of drawing PDFs. */
export class RecordingRenderer implements PdfFormRenderer {
  readonly docs: LayoutDocument[] = [];
  async render(doc: LayoutDocument) {
    this.docs.push(doc);
    return new TextEncoder().encode(`%PDF-fake ${doc.title}`);
  }
}
