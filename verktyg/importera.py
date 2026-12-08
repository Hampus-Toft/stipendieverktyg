"""Läser in inkomna ansökningar till Excel.

Körs via importera.bat (dra terminsmappen till filen), eller:
    python verktyg/importera.py "C:\\...\\Stipendier\\HT26"

Terminsmappen ska innehålla mappen 'inkommet' med en undermapp per sökande.
Resultatet hamnar i terminsmappen som ansokningar.xlsx.
"""
import json
import logging
import re
import sys
import unicodedata
from pathlib import Path

import pdfplumber
import pypdfium2 as pdfium
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from pdfminer.high_level import extract_pages
from pdfminer.layout import LTChar, LTFigure
from pypdf import PdfReader

# pyhanko logs every untrusted certificate loudly; we report the result ourselves
for _name in ("pyhanko", "pyhanko_certvalidator", "pyhanko.sign.validation"):
    logging.getLogger(_name).setLevel(logging.CRITICAL)
logging.basicConfig(level=logging.CRITICAL)

BASE = Path(__file__).resolve().parent.parent
TPL_DIR = BASE / "mallar"

FOOTER_RE = re.compile(r"GH-blankett ([a-z0-9_]+)-(sv|en)-([0-9a-f]{6})")
RENDER_SCALE = 3
INK_THRESHOLD = 0.06
EDGE = 0.8
REVIEW = '"Ej granskad,Godkänd,Komplettering,Avslag"'
WARN = PatternFill("solid", fgColor="FFD7D7")
OK = PatternFill("solid", fgColor="DFF0D8")
HEAD = PatternFill("solid", fgColor="1F3A5F")

# Files that are not our forms, recognised by words in the text
DOC_TYPES = [
    ("ladok_intyg", ["Ladok", "ladok", "Resultatintyg", "Registreringsintyg", "Studieintyg", "Transcript of Records"]),
    ("personbevis", ["Personbevis", "personbevis", "Skatteverket"]),
    ("gymnasiebetyg", ["Slutbetyg", "Gymnasieexamen", "Examensbevis från gymnasie"]),
    # old paper forms (scanned with text, or filled in by hand)
    ("sjalvdeklaration", ["SJÄLVDEKLARATION", "FINACIAL DECLARATION", "FINANCIAL DECLARATION"]),
    ("ansokan", ["Ansökan nationsstipendium", "Scholarship Application"]),
    ("bevakning", ["BEVAKNINGSBLANKETT", "MONITORING FORM"]),
]
OLD_FORMS = {"sjalvdeklaration", "ansokan", "bevakning"}


# ====================================================================== templates
def load_index():
    p = TPL_DIR / "index.json"
    if not p.exists():
        sys.exit("Hittar inte mallar/index.json. Kör bygg_blanketter.bat först.")
    return json.loads(p.read_text(encoding="utf-8"))


def first_page_text(path):
    try:
        with pdfplumber.open(str(path)) as p:
            return p.pages[0].extract_text() or "", " ".join((pg.extract_text() or "") for pg in p.pages[:3])
    except Exception:
        return None, None


# ====================================================================== reading a form
def _figures(path):
    pages = []
    for layout in extract_pages(str(path)):
        figs, stack = [], list(layout)
        while stack:
            item = stack.pop()
            if isinstance(item, LTFigure):
                figs.append((item.bbox, [c for c in item if isinstance(c, LTChar)]))
                stack.extend(c for c in item if isinstance(c, LTFigure))
        pages.append(figs)
    return pages


def _near(a, b, tol=2.0):
    return all(abs(x - y) <= tol for x, y in zip(a, b))


def _chars_to_text(chars, multiline):
    lines = {}
    for c in sorted(chars, key=lambda c: (-round(c.y0), c.x0)):
        lines.setdefault(round(c.y0), []).append(c.get_text())
    rows = ["".join(v).strip() for _, v in sorted(lines.items(), key=lambda kv: -kv[0])]
    return ("\n" if multiline else " ").join(r for r in rows if r)


def _ink(img, rect, page_h):
    x0, y0, x1, y1 = rect
    dx, dy = (x1 - x0) * 0.25, (y1 - y0) * 0.25
    box = ((x0 + dx) * RENDER_SCALE, (page_h - y1 + dy) * RENDER_SCALE,
           (x1 - dx) * RENDER_SCALE, (page_h - y0 - dy) * RENDER_SCALE)
    hist = img.crop(tuple(int(v) for v in box)).convert("L").histogram()
    return sum(hist[:110]) / max(sum(hist), 1)


def read_form(path, entry):
    """Return (values, fields_with_overflow, flattened?)."""
    labels = entry.get("radio_labels", {})
    # 1) not flattened (not signed yet): read the form fields directly
    live = PdfReader(str(path)).get_fields() or {}
    if any(f.get("/V") not in (None, "", "/Off") for f in live.values() if f.get("/FT") != "/Sig"):
        vals = {}
        for name, f in live.items():
            if f.get("/FT") == "/Sig":
                continue
            v = f.get("/V")
            v = "" if v is None else str(v)
            if f.get("/FT") == "/Btn":
                key = v.lstrip("/")
                if key in ("", "Off"):
                    v = ""
                elif name in labels:
                    v = labels[name].get(key, key)
                else:
                    v = "X"
            vals[name] = v
        return vals, [], False

    # 2) flattened by eduSign: read what is drawn in each field's box
    values, overflow = {}, []
    figs = _figures(path)
    pdf = pdfium.PdfDocument(str(path))
    images = {}
    with pdfplumber.open(str(path)) as plumb:
        for f in entry["fields"]:
            if f["page"] >= len(plumb.pages):
                continue
            page = plumb.pages[f["page"]]
            h = float(page.height)
            x0, y0, x1, y1 = f["rect"]
            if f["kind"] in ("text", "comb", "multiline"):
                match = next((ch for bbox, ch in figs[f["page"]] if _near(bbox, f["rect"])), None)
                if match is not None:
                    txt = _chars_to_text(match, f["kind"] == "multiline")
                    if any(c.x1 > x1 + EDGE or c.x0 < x0 - EDGE or c.y0 < y0 - EDGE or c.y1 > y1 + EDGE
                           for c in match):
                        overflow.append(f["name"])
                else:
                    crop = page.within_bbox((x0 - 1, h - y1 - 1, x1 + 1, h - y0 + 1), relative=False)
                    txt = (crop.extract_text() or "").strip()
                if f["kind"] == "comb":
                    txt = txt.replace(" ", "")
                values[f["name"]] = txt
            else:
                if f["page"] not in images:
                    images[f["page"]] = pdf[f["page"]].render(scale=RENDER_SCALE).to_pil()
                checked = _ink(images[f["page"]], f["rect"], h) > INK_THRESHOLD
                if f["kind"] == "check":
                    values[f["name"]] = "X" if checked else ""
                elif checked:
                    label = labels.get(f["name"], {}).get(f["value"], f["value"])
                    prev = values.get(f["name"])
                    values[f["name"]] = f"{prev} + {label}" if prev else label
                else:
                    values.setdefault(f["name"], "")
    return values, overflow, True


# ====================================================================== signatures
def signatures(path):
    """List of dicts: status, namn, id, tid. Empty list if unsigned."""
    try:
        from pyhanko.pdf_utils.reader import PdfFileReader
        from pyhanko.sign.validation import validate_pdf_signature
    except ImportError:
        return [{"status": "pyhanko saknas", "namn": "", "id": "", "tid": ""}]
    out = []
    try:
        with open(path, "rb") as fh:
            r = PdfFileReader(fh, strict=False)
            for sig in r.embedded_signatures:
                try:
                    st = validate_pdf_signature(sig)
                    subj = st.signing_cert.subject.native
                    name = subj.get("common_name") or " ".join(
                        filter(None, [subj.get("given_name"), subj.get("surname")])) or subj.get("organization_name", "")
                    level = getattr(st, "modification_level", None)
                    level = getattr(level, "name", "")
                    if not st.intact:
                        status = "OGILTIG"
                    elif st.coverage.name == "ENTIRE_FILE" or level in ("NONE", "LTA_UPDATES", "FORM_FILLING"):
                        status = "OK"
                    else:
                        status = "ÄNDRAD EFTER SIGNERING"
                    when = st.signer_reported_dt.strftime("%Y-%m-%d %H:%M") if st.signer_reported_dt else ""
                    out.append({"status": status, "namn": name, "id": subj.get("serial_number", ""), "tid": when})
                except Exception as e:
                    out.append({"status": f"FEL: {e.__class__.__name__}", "namn": "", "id": "", "tid": ""})
    except Exception as e:
        out.append({"status": f"FEL: {e.__class__.__name__}", "namn": "", "id": "", "tid": ""})
    return out


def _tokens(s):
    s = unicodedata.normalize("NFC", s or "").lower()
    return [t for t in re.split(r"[^\wåäöéü]+", s) if t]


def same_person(a, b):
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return False
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    return set(short) <= set(long_) and (len(short) >= 2 or ta == tb)


def check_roles(values, sigs, n_witness, n_cert):
    """Warnings about who has (not) signed."""
    w = []
    expected = 1 + n_witness + n_cert
    if not sigs:
        return ["inte signerad"]
    for s in sigs:
        if s["status"] != "OK":
            w.append(f"signatur av {s['namn'] or '?'}: {s['status']}")
    if len(sigs) < expected:
        w.append(f"{len(sigs)} av {expected} signaturer")
    ids = [s["id"] or s["namn"] for s in sigs]
    if len(set(ids)) < len(ids):
        w.append("samma person har signerat mer än en gång")

    used = set()
    applicant, uid = values.get("namn", ""), values.get("uu_anvandarnamn", "").strip().lower()
    app_idx = [i for i, s in enumerate(sigs)
               if (uid and uid in s["id"].lower()) or same_person(s["namn"], applicant)]
    if app_idx:
        used.add(app_idx[0])
    else:
        w.append(f"sökanden ({applicant or 'namn saknas'}) har inte signerat")
    for i in range(1, n_witness + 1):
        name = values.get(f"vittne{i}_namn", "")
        if not name:
            w.append(f"vittne {i}: namn saknas på blanketten")
            continue
        if same_person(name, applicant):
            w.append(f"vittne {i} är sökanden själv")
        hit = [j for j, s in enumerate(sigs) if j not in used and same_person(s["namn"], name)]
        if hit:
            used.add(hit[0])
        else:
            w.append(f"vittne {i} ({name}) har inte signerat")
    if n_cert:
        name = values.get("intygare_namn", "")
        hit = [j for j, s in enumerate(sigs) if j not in used and name and same_person(s["namn"], name)]
        if hit:
            used.add(hit[0])
        else:
            w.append(f"intygaren ({name or 'namn saknas'}) har inte signerat")
    extra = [sigs[j]["namn"] for j in range(len(sigs)) if j not in used]
    if extra and len(sigs) >= expected:
        w.append("okänd signerare: " + ", ".join(extra))
    return w


# ====================================================================== other checks
def personnummer_problem(pnr):
    if not pnr:
        return ""
    if len(pnr) != 12 or not pnr.isdigit():
        return "personnummer: ska vara 12 siffror"
    from datetime import date
    y, m, d = int(pnr[:4]), int(pnr[4:6]), int(pnr[6:8])
    if d > 60:
        d -= 60
    try:
        date(y, m, d)
    except ValueError:
        return "personnummer: ogiltigt datum"
    total = 0
    for i, ch in enumerate(pnr[2:11]):
        n = int(ch) * (2 if i % 2 == 0 else 1)
        total += n - 9 if n > 9 else n
    if (10 - total % 10) % 10 != int(pnr[11]):
        return "personnummer: fel kontrollsiffra"
    return ""


def classify(path, index):
    """(type, template entry or None, note)."""
    suf = path.suffix.lower()
    if suf in (".jpg", ".jpeg", ".png", ".heic", ".gif"):
        return "bild", None, ""
    if suf != ".pdf":
        return "annan filtyp", None, ""
    page1, text = first_page_text(path)
    if page1 is None:
        return "kan ej läsas", None, ""
    m = FOOTER_RE.search(page1) or FOOTER_RE.search(text)
    if m:
        tid = "-".join(m.groups())
        if tid in index:
            return m.group(1), index[tid], ""
        return m.group(1), None, "okänd blankettversion (mallen saknas i mappen mallar)"
    for kind, words in DOC_TYPES:
        if any(word in text for word in words):
            return kind, None, ("gammal blankett, granska manuellt" if kind in OLD_FORMS else "")
    return ("övrigt" if text.strip() else "skannad/utan text"), None, ""


# ====================================================================== excel
def style_header(ws):
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = HEAD
    ws.freeze_panes = "C2"


def review_dropdown(ws, col_letter):
    dv = DataValidation(type="list", formula1=REVIEW, allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"{col_letter}2:{col_letter}5000")


OVERVIEW_COLS = ["mapp", "granskning", "granskad_av", "kommentar", "varningar", "blanketter", "bilagor"]
FILE_COLS = ["mapp", "fil", "typ", "signaturer", "signerad_av", "anmärkning", "granskning", "granskad_av", "kommentar"]
FORM_META = ["mapp", "fil", "språk", "version", "signaturer", "signerad_av", "varningar"]


def open_book(path):
    if path.exists():
        wb = load_workbook(path)
    else:
        wb = Workbook()
        ws = wb.active
        ws.title = "Översikt"
        ws.append(OVERVIEW_COLS)
        style_header(ws)
        review_dropdown(ws, "B")
        for col, w in zip("ABCDEFG", (24, 14, 14, 30, 60, 30, 40)):
            ws.column_dimensions[col].width = w
        wf = wb.create_sheet("Bilagor")
        wf.append(FILE_COLS)
        style_header(wf)
        review_dropdown(wf, "G")
        for col, w in zip("ABCDEFGHI", (24, 40, 18, 22, 40, 30, 14, 14, 30)):
            wf.column_dimensions[col].width = w
    return wb


def sheet_for_form(wb, form_id, field_names):
    if form_id not in wb.sheetnames:
        ws = wb.create_sheet(form_id[:31])
        ws.append(FORM_META + field_names)
        style_header(ws)
        ws.column_dimensions["G"].width = 50
    ws = wb[form_id[:31]]
    header = [c.value for c in ws[1]]
    for name in field_names:
        if name not in header:
            ws.cell(1, len(header) + 1, name)
            ws.cell(1, len(header) + 1).font = Font(bold=True, color="FFFFFF")
            ws.cell(1, len(header) + 1).fill = HEAD
            header.append(name)
    return ws, header


def existing_keys(ws, cols=2):
    return {tuple(r[:cols]) for r in ws.iter_rows(min_row=2, values_only=True)}


# ====================================================================== main
def process(term_dir):
    term_dir = Path(term_dir.strip().strip('"'))
    inbox = term_dir / "inkommet" if (term_dir / "inkommet").is_dir() else term_dir
    xlsx = (inbox.parent if inbox.name == "inkommet" else term_dir) / "ansokningar.xlsx"
    if not inbox.is_dir():
        sys.exit(f"Hittar inte mappen {inbox}")
    index = load_index()
    wb = open_book(xlsx)
    wo, wf = wb["Översikt"], wb["Bilagor"]
    overview_rows = {r[0].value: r[0].row for r in wo.iter_rows(min_row=2) if r[0].value}
    files_done = existing_keys(wf)

    folders = sorted(p for p in inbox.iterdir() if p.is_dir())
    if not folders:
        print(f"Inga sökandemappar i {inbox}")
    for folder in folders:
        files = sorted(p for p in folder.rglob("*") if p.is_file() and not p.name.startswith((".", "~$")))
        warnings, forms_found, types_found, required = [], [], {}, set()
        for f in files:
            kind, entry, note = classify(f, index)
            types_found[kind] = types_found.get(kind, 0) + 1
            sigs = signatures(f) if f.suffix.lower() == ".pdf" else []
            sig_txt = f"{sum(s['status'] == 'OK' for s in sigs)} OK av {len(sigs)}" if sigs else ""
            signers = "\n".join(f"{s['namn']} ({s['id']}) {s['tid']}".strip() for s in sigs)
            if note:
                warnings.append(f"{f.name}: {note}")
            if entry:
                values, overflow, flattened = read_form(f, entry)
                fw = []
                if not flattened and not sigs:
                    fw.append("inte signerad (formuläret är fortfarande ifyllbart)")
                else:
                    fw += check_roles(values, sigs, entry["vittnen"], entry["intygare"])
                fw += [f"text kan vara avklippt i '{n}' (hela texten finns i cellen)" for n in overflow]
                p = personnummer_problem(values.get("personnummer", ""))
                if p:
                    fw.append(p)
                if "personnummer" in values and not values.get("personnummer") and not values.get("fodelsedatum"):
                    fw.append("varken personnummer eller födelsedatum")
                if values.get("fortsattning_bilaga") == "X":
                    fw.append("texten fortsätter i en separat bilaga")
                if values.get("stip_goransson_sandviken_stud") == "X":
                    fw.append("Göransson-Sandvikens studerandestipendium: kontrollera kandidatuppsats och studiemål")
                warnings += [f"{entry['id']}: {x}" for x in fw]
                required |= set(entry.get("kraver", []))
                forms_found.append(f"{entry['id']} ({entry['lang']})")
                names = [fl["name"] for fl in entry["fields"]]
                names = list(dict.fromkeys(names))
                ws, header = sheet_for_form(wb, entry["id"], names)
                if (folder.name, f.name) not in existing_keys(ws):
                    row = {"mapp": folder.name, "fil": f.name, "språk": entry["lang"], "version": entry["hash"],
                           "signaturer": sig_txt, "signerad_av": signers, "varningar": "\n".join(fw), **values}
                    ws.append([row.get(h, "") for h in header])
                    c = ws.cell(ws.max_row, header.index("varningar") + 1)
                    c.fill = WARN if fw else OK
                    c.alignment = Alignment(wrap_text=True, vertical="top")
            if (folder.name, f.name) not in files_done:
                wf.append([folder.name, f.name, kind, sig_txt, signers, note, "Ej granskad"])
                wf.cell(wf.max_row, 5).alignment = Alignment(wrap_text=True, vertical="top")
                if any(s["status"] != "OK" for s in sigs) or note:
                    wf.cell(wf.max_row, 4).fill = WARN
                files_done.add((folder.name, f.name))

        if not forms_found and not any(k in OLD_FORMS for k in types_found):
            warnings.append("ingen blankett hittad i mappen")
        for req in sorted(required):
            if req not in types_found:
                warnings.append(f"saknar {req}")
        for k in ("övrigt", "bild", "skannad/utan text", "annan filtyp", "kan ej läsas"):
            if k in types_found:
                warnings.append(f"{types_found[k]} fil(er) av typen '{k}' att granska")

        computed = {"varningar": "\n".join(warnings), "blanketter": ", ".join(forms_found),
                    "bilagor": ", ".join(f"{k}: {v}" for k, v in sorted(types_found.items()))}
        if folder.name in overview_rows:
            r = overview_rows[folder.name]
        else:
            wo.append([folder.name, "Ej granskad"])
            r = wo.max_row
            overview_rows[folder.name] = r
        for col, key in ((5, "varningar"), (6, "blanketter"), (7, "bilagor")):
            wo.cell(r, col, computed[key]).alignment = Alignment(wrap_text=True, vertical="top")
        wo.cell(r, 5).fill = WARN if warnings else OK
        print(f"  {folder.name:30} {len(forms_found)} blankett(er), {len(warnings)} varning(ar)")

    try:
        wb.save(xlsx)
    except PermissionError:
        sys.exit(f"\nKunde inte spara {xlsx.name}: filen är öppen i Excel. Stäng den och kör igen.")
    print(f"\nKlart: {xlsx}")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        target = sys.argv[1]
    else:
        target = input("Dra terminsmappen (t.ex. HT26) hit och tryck Enter: ")
    process(target)
