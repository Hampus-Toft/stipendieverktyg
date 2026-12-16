import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// The applicant self-check page (ADR 0011): static files that work offline from
// any folder of a web server, so asset paths are relative ("./").
// `npm run build:selfcheck` writes them to dist-selfcheck/.

/** The template index embedded in the page: the repository's mallar/index.json, or SELFCHECK_INDEX. */
const INDEX = process.env.SELFCHECK_INDEX ?? resolve(import.meta.dirname, "..", "mallar", "index.json");

/** Puts the template index into the page's `<script id="template-index">`, escaped so it cannot end the tag. */
function embedTemplateIndex(): Plugin {
  return {
    name: "embed-template-index",
    transformIndexHtml(html) {
      const json = JSON.stringify(JSON.parse(readFileSync(INDEX, "utf8"))).replace(/</g, "\\u003c");
      return html.replace(/(<script type="application\/json" id="template-index">)[\s\S]*?(<\/script>)/, `$1${json}$2`);
    },
  };
}

export default defineConfig({
  base: "./",
  clearScreen: false,
  plugins: [embedTemplateIndex()],
  build: {
    target: "es2022",
    outDir: "dist-selfcheck",
    emptyOutDir: true,
    // pdf.js and its worker are about 1.3 MB each; the whole page is measured by scripts/selfcheck-smoke.ts.
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: resolve(import.meta.dirname, "selfcheck.html") },
  },
});
