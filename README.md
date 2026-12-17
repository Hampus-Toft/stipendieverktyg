# Stipendieverktyg

A desktop app (Windows, Mac, Linux) for a student nation's scholarship
applications. It **builds fillable PDF application forms**, designed in the
app itself, and **reads submitted applications into an Excel review workbook**,
checking signatures, personal identity numbers and attachments on the way.
Paper copies can be scanned or photographed and are read too.

- **How it works and why:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **The app's source:** [app/](app/) (see [app/README.md](app/README.md))
- **Notes for AI coding assistants:** [CLAUDE.md](CLAUDE.md)

---

## Kom igång (för nationen)

1. **Ladda ner appen.** Gå till *Releases* på GitHub-sidan och hämta filen för din
   dator: `.msi` eller `.exe` för Windows, `.dmg` för Mac, `.AppImage` eller `.deb`
   för Linux.
   - *Windows* kan visa "Windows skyddade datorn": klicka **Mer info → Kör ändå**.
   - *Mac* kan säga att appen inte kan öppnas: öppna **Systeminställningar →
     Integritet och säkerhet** och klicka **Öppna ändå** (behövs bara första gången).
2. **Projektmapp.** Starta appen och välj **Skapa ny projektmapp…** (eller välj en
   befintlig mapp som redan har `blanketter.json` eller `blankettdefinitioner.xlsx`).
3. **Anpassa blanketterna.** Öppna fliken **Blanketter**. Välj en blankett och en
   rad för att ändra den; förhandsvisningen visar direkt hur blanketten blir.
   Längst ned i listan finns de gemensamma texterna, stipendierna och
   dokumenttyperna. Klicka **Spara**: allt sparas i `blanketter.json` i
   projektmappen. (En äldre projektmapp med bara `blankettdefinitioner.xlsx`
   läses in därifrån och får sin `blanketter.json` när du sparar första gången.)
4. **Bygg.** Klicka **Bygg blanketter**. PDF:erna hamnar i mappen `blanketter` –
   lägg ut dem på hemsidan. Radera aldrig mappen `mallar`; den behövs för att
   läsa ansökningarna.
5. **Läs in ansökningar.** Lägg varje sökandes filer i en egen mapp under
   `HT26/inkommet/` (eller motsvarande termin). Klicka **Läs in ansökningar** och
   välj terminsmappen. Resultatet blir `HT26/ansokningar.xlsx`. Det ni skriver i
   Excel (beslut, kommentarer) finns kvar när ni läser in igen.

**Pappersblanketter:** blanketterna har små markeringar i hörnen och en QR-kod
överst. En skannad eller fotograferad blankett kan läggas i sökandens mapp som
PDF eller JPEG; kryssrutorna läses då automatiskt och textfälten listas för
manuell inmatning.

## For developers

```bash
cd app
npm install
npm test               # all tests (about 15 seconds)
npm run app:dev        # run the desktop app (needs Rust)
npm run cli -- build <project-folder>
```

Releases are built by GitHub Actions when a `v*` tag is pushed; see
[docs/ARCHITECTURE.md § 12](docs/ARCHITECTURE.md#12-building-and-releasing).

## What else is in this repository

`blankettdefinitioner.xlsx`, `blanketter/`, `mallar/` and `exempel/` are the
nation's form definitions, published forms, template archive and samples.

The app was ported from an earlier **Python prototype**. The app does not stay
compatible with it (ADR 0006). The prototype has been removed from the tree but
is kept in git history: `git checkout 1ea6255 -- verktyg` brings it back.
