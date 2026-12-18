# Scan-mark test kit (issue #170, proposal only)

Three A4 sheets, each split into four A6 test cells. Every cell has its own four
corner markers, QR code and six tick boxes, drawn with one marker/QR variant
(A-L, see `variants.ts`; sheet 3 puts a large made-up logo under the markers). A photo of a whole A4 sheet gives each cell the same
pixel density as a photo of a real A4 form.

Run from `app/`:

```bash
npx tsx scripts/scan-mark-kit/make-sheets.ts scan-mark-test-sheets.pdf      # the printable PDF
npx tsx scripts/scan-mark-kit/read-photos.ts <photos or folders...>          # score real photos
npx tsx scripts/scan-mark-kit/simulate.ts scan-mark-test-sheets.pdf out/ 3   # simulated photos (self-test)
```

`read-photos.ts` mirrors the importer (`readScannedPage`): a cell counts as
identified when at least two of its markers are found and its QR code is read
after straightening. Name photos `ark<sheet>-<condition>-<n>.jpg` (for example
`ark1-dim-2.jpg`) to get a summary per condition. HEIC photos are not supported.
