"""Bygger alla blanketter (svenska + engelska) från blankettdefinitioner.xlsx.

Körs via bygg_blanketter.bat, eller:  python verktyg/bygg.py
Skapar:
  blanketter/   PDF:erna som läggs ut på hemsidan
  mallar/       arkiv som importen använder för att känna igen blanketterna (radera inte)
"""
import hashlib
import io
import json
import math
import re
import sys
from datetime import datetime
from pathlib import Path

from openpyxl import load_workbook
from reportlab.lib.colors import HexColor, black
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

BASE = Path(__file__).resolve().parent.parent
DEFS = BASE / "blankettdefinitioner.xlsx"
OUT_DIR = BASE / "blanketter"
TPL_DIR = BASE / "mallar"

W, H = A4
M = 50                      # side margin
CW = W - 2 * M              # content width
TOP = H - 50
BOTTOM = 62                 # keep clear for the footer
BOX_H = 16
GAP = 7
FIELD_BG = HexColor("#EEF3FB")
BORDER = HexColor("#7A8CA8")
GREY = HexColor("#5A6270")
LINE = HexColor("#B0B8C8")

F, FB, FI = "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"

FIELD_TYPES = {"fält", "siffror", "datum", "belopp"}
ROW_TYPES = FIELD_TYPES | {"kryss", "val"}
TYPES = ROW_TYPES | {"rubrik", "text", "liten text", "fet text", "flerrad", "krysslista", "stipendielista",
                     "kolumnrubriker", "tabell", "signatur", "vittnen", "mellanrum", "sidbrytning"}
KEY_RE = re.compile(r"^[a-z0-9_]+$")
LANGS = {"sv": ("svenska", "val_svenska", "hjälp_svenska"), "en": ("english", "val_english", "hjälp_english")}


class DefinitionError(Exception):
    pass


# ====================================================================== reading the workbook
def cell(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def read_sheet(ws):
    rows = list(ws.iter_rows(values_only=True))
    head = [cell(h).lower() for h in rows[0]]
    out = []
    for i, r in enumerate(rows[1:], start=2):
        d = {head[j]: cell(v) for j, v in enumerate(r) if j < len(head) and head[j]}
        if any(d.values()):
            d["_rad"] = i
            out.append(d)
    return out


def split(s):
    return [p.strip() for p in s.split(";")] if s.strip() else []


def num(s, default=None, where=""):
    if not s:
        return default
    try:
        return float(s.replace(",", "."))
    except ValueError:
        raise DefinitionError(f"{where}: '{s}' är inte ett tal")


def load_definitions():
    if not DEFS.exists():
        raise DefinitionError(f"Hittar inte {DEFS.name} i {BASE}")
    try:
        wb = load_workbook(DEFS, data_only=True)
    except PermissionError:
        raise DefinitionError(f"{DEFS.name} är låst. Stäng filen i Excel och försök igen.")
    for name in ("Blanketter", "Gemensamt", "Stipendier"):
        if name not in wb.sheetnames:
            raise DefinitionError(f"Fliken '{name}' saknas i {DEFS.name}")
    gem = {"sv": {}, "en": {}}
    for r in read_sheet(wb["Gemensamt"]):
        if r.get("nyckel"):
            gem["sv"][r["nyckel"]] = r.get("svenska", "")
            gem["en"][r["nyckel"]] = r.get("english", "") or r.get("svenska", "")
    stip = [r for r in read_sheet(wb["Stipendier"]) if r.get("nyckel")]
    forms = []
    for r in read_sheet(wb["Blanketter"]):
        if not r.get("id") or r.get("med", "ja").lower() in ("nej", "no", "n", "0"):
            continue
        if r["id"] not in wb.sheetnames:
            raise DefinitionError(f"Blanketter rad {r['_rad']}: det finns ingen flik som heter '{r['id']}'")
        r["rows"] = read_sheet(wb[r["id"]])
        forms.append(r)
    return gem, stip, forms


# ====================================================================== texts
def fill(text, gem, lang, extra=None, where=""):
    """Replace {key} with shared texts (recursively) and extra values."""
    values = dict(gem[lang])
    values.update(extra or {})

    def rep(m):
        k = m.group(1)
        if k not in values:
            raise DefinitionError(f"{where}: okänd platshållare {{{k}}} (finns inte på fliken Gemensamt)")
        return values[k]

    for _ in range(5):
        new = re.sub(r"\{([a-z0-9_]+)\}", rep, text)
        if new == text:
            break
        text = new
    return text


# ====================================================================== layout engine
class Layout:
    def __init__(self, form, lang, gem, stip, total_pages=None, form_hash="------"):
        self.form, self.lang, self.gem, self.stip = form, lang, gem, stip
        self.total = total_pages
        self.hash = form_hash
        self.buf = io.BytesIO()
        self.c = canvas.Canvas(self.buf, pagesize=A4)
        self.c.setTitle(self.t(form["titel_svenska"] if lang == "sv" else form.get("titel_english") or form["titel_svenska"]))
        self.page = 0
        self.y = TOP
        self.row = None
        self.fields = []           # for the template index
        self.radio_labels = {}
        self.warnings = []
        self.lw = num(form.get("etikettbredd"), 150, "Blanketter/etikettbredd")
        self.n_witness = int(num(form.get("vittnen"), 0, "Blanketter/vittnen"))
        self.n_cert = int(num(form.get("intygare"), 0, "Blanketter/intygare"))

    # ---------------------------------------------------------------- helpers
    def t(self, text, extra=None, where=""):
        return fill(text, self.gem, self.lang, extra, where)

    def txt(self, r, col_kind=0):
        """Row text in the current language (0=main, 1=val, 2=hjälp); falls back to Swedish."""
        sv_col, en_col = LANGS["sv"][col_kind], LANGS["en"][col_kind]
        s = r.get(en_col if self.lang == "en" else sv_col, "")
        if not s and self.lang == "en":
            s = r.get(sv_col, "")
            if s and col_kind == 0:
                self.warnings.append(f"{self.form['id']} rad {r['_rad']}: engelsk text saknas, svenska används")
        return self.t(s, where=f"{self.form['id']} rad {r['_rad']}")

    def label(self, x, y, text, size=9, font=F, color=black):
        self.c.setFont(font, size)
        self.c.setFillColor(color)
        self.c.drawString(x, y, text)

    def wrap(self, text, width, size=9, font=F):
        lines = []
        for para in text.split("\n"):
            lines += simpleSplit(para, font, size, width) or [""]
        return lines

    def footer(self):
        c = self.c
        sidfot = self.t(self.gem[self.lang].get("sidfot", ""))
        c.setFont(F, 7)
        c.setFillColor(GREY)
        c.drawCentredString(W / 2, 40, sidfot)
        c.setFont(F, 6.5)
        c.drawString(M, 28, f"GH-blankett {self.form['id']}-{self.lang}-{self.hash}")
        page_txt = self.t(self.gem[self.lang].get("sida", "{n}/{total}"),
                          {"n": str(self.page + 1), "total": str(self.total or "?")})
        c.drawRightString(W - M, 28, page_txt)

    def new_page(self):
        self.close_row()
        self.footer()
        self.c.showPage()
        self.page += 1
        self.y = TOP

    def ensure(self, h):
        if self.y - h < BOTTOM:
            self.new_page()

    def close_row(self):
        if self.row:
            self.y = self.row["bottom"] - GAP
            self.row = None

    def add_field(self, name, kind, rect, **extra):
        self.fields.append(dict(name=name, kind=kind, page=self.page,
                                rect=[round(v, 2) for v in rect], **extra))

    # ---------------------------------------------------------------- widgets
    def textbox(self, name, x, y, w, h, tip, maxlen=None, comb=False, multiline=False, size=10):
        flags = ["doNotScroll"]
        if multiline:
            flags.append("multiline")
        if comb:
            flags.append("comb")
        kw = dict(name=name, tooltip=tip or name, x=x, y=y, width=w, height=h, fontName=F,
                  fontSize=size, borderColor=BORDER, fillColor=FIELD_BG, borderWidth=0.6,
                  fieldFlags=" ".join(flags))
        if maxlen:
            kw["maxlen"] = int(maxlen)
        self.c.acroForm.textfield(**kw)
        self.add_field(name, "comb" if comb else ("multiline" if multiline else "text"), (x, y, x + w, y + h))

    def checkbox(self, name, x, y, tip):
        self.c.acroForm.checkbox(name=name, tooltip=tip or name, x=x, y=y, size=11, buttonStyle="cross",
                                 borderColor=BORDER, fillColor=FIELD_BG, borderWidth=0.6)
        self.add_field(name, "check", (x, y, x + 11, y + 11))

    def radio(self, name, value, x, y, tip):
        self.c.acroForm.radio(name=name, value=value, tooltip=tip or name, x=x, y=y, size=11,
                              buttonStyle="cross", shape="square", selected=False,
                              borderColor=BORDER, fillColor=FIELD_BG, borderWidth=0.6)
        self.add_field(name, "radio", (x, y, x + 11, y + 11), value=value)

    # ---------------------------------------------------------------- row elements
    def row_element(self, r, same_row, last_in_row):
        typ, key = r["typ"], r.get("nyckel", "")
        where = f"{self.form['id']} rad {r['_rad']}"
        lab = self.txt(r)
        hint = self.txt(r, 2)
        if typ == "datum" and not hint:
            hint = self.t(self.gem[self.lang].get("datumhjalp", ""))
        right = M + CW

        if same_row and self.row:
            x = self.row["x"] + 12
            y_top = self.row["top"]
            if lab:
                self.label(x, y_top - 11.5, lab)
                x += stringWidth(lab, F, 9) + 6
            label_bottom = y_top - BOX_H
        else:
            self.close_row()
            lab_lines = self.wrap(lab, self.lw - 10) if typ != "kryss" else []
            h_est = max(BOX_H, len(lab_lines) * 10.5) + (11 if hint else 0)
            self.ensure(h_est + GAP)
            y_top = self.y
            for i, line in enumerate(lab_lines):
                self.label(M, y_top - 11.5 - i * 10.5, line)
            label_bottom = y_top - max(BOX_H, len(lab_lines) * 10.5 + 2)
            x = M if typ == "kryss" else M + self.lw
            self.row = {"top": y_top, "x": x, "bottom": label_bottom}

        box_y = y_top - BOX_H
        box_x = x
        tip = f"{lab} – {hint}" if hint and lab else (lab or hint)
        avail = right - x

        if typ == "kryss":
            self.checkbox(key, x, box_y + 2.5, tip)
            lines = self.wrap(lab, right - x - 16, 9)
            for i, line in enumerate(lines):
                self.label(x + 16, y_top - 11 - i * 10.5, line)
            end_x = x + 16 + max(stringWidth(l, F, 9) for l in lines)
            bottom = y_top - max(BOX_H, len(lines) * 10.5 + 3)
        elif typ == "val":
            opts = split(self.txt(r, 1))
            keys = split(r.get("delnycklar", ""))
            sv_opts = split(r.get("val_svenska", ""))
            self.radio_labels[key] = dict(zip(keys, sv_opts))
            for k, o in zip(keys, opts):
                self.radio(key, k, x, box_y + 2.5, f"{lab}: {o}")
                self.label(x + 15, box_y + 4.5, o)
                x += 15 + stringWidth(o, F, 9) + 14
            end_x = x - 14
            bottom = box_y
        else:
            maxlen = int(num(r.get("max_tecken"), 0, where)) or None
            if typ == "siffror":
                w = maxlen * 13.5
            elif typ == "datum":
                w, maxlen = 72, 10
            elif typ == "belopp":
                w = 100
            elif r.get("bredd"):
                w = num(r["bredd"], where=where) / 100 * (CW - self.lw)
            else:
                w = avail
            unit = self.t(self.gem[self.lang].get("kr", "kr")) if typ == "belopp" else ""
            unit_w = stringWidth(unit, F, 9) + 4 if unit else 0
            w = max(24, min(w, avail - unit_w))
            self.textbox(key, x, box_y, w, BOX_H, tip, maxlen=maxlen, comb=(typ == "siffror"))
            end_x = x + w
            if unit:
                self.label(end_x + 4, box_y + 4.5, unit)
                end_x += unit_w
            bottom = box_y

        if hint and typ != "kryss":
            hw = stringWidth(hint, F, 7.5)
            if last_in_row and end_x + 8 + hw <= right:
                self.label(end_x + 8, box_y + 4.5, hint, 7.5, F, GREY)
                end_x += 8 + hw
            else:
                start = box_x
                width = (right - start) if last_in_row else max(end_x - start, 60)
                lines = self.wrap(hint, width, 7.5)
                for i, line in enumerate(lines):
                    self.label(start, box_y - 9 - i * 9, line, 7.5, F, GREY)
                bottom = min(bottom, box_y - 4 - len(lines) * 9)

        self.row["x"] = end_x
        self.row["bottom"] = min(self.row["bottom"], bottom, label_bottom)

    # ---------------------------------------------------------------- block elements
    def heading(self, r):
        self.close_row()
        self.ensure(60)
        if self.y < TOP - 1:
            self.y -= 8
        self.c.setStrokeColor(LINE)
        self.c.setLineWidth(0.5)
        self.c.line(M, self.y, W - M, self.y)
        self.y -= 15
        self.label(M, self.y, self.txt(r), 10.5, FB)
        self.y -= 11

    def paragraph(self, text, size=9, font=F, color=black, lead=None):
        self.close_row()
        lead = lead or size * 1.3
        for line in self.wrap(text, CW, size, font):
            self.ensure(lead)
            self.label(M, self.y - size, line, size, font, color)
            self.y -= lead
        self.y -= 5

    def multiline(self, r):
        self.close_row()
        key = r["nyckel"]
        lab, hint = self.txt(r), self.txt(r, 2)
        n = int(num(r.get("rader"), 3, f"{self.form['id']} rad {r['_rad']}"))
        h = n * 11 + 6
        lab_lines = self.wrap(lab, CW)
        self.ensure(len(lab_lines) * 10.5 + h + 4)
        for line in lab_lines:
            self.label(M, self.y - 9, line)
            self.y -= 10.5
        self.y -= 3
        self.textbox(key, M, self.y - h, CW, h, f"{lab} {hint}".strip(), multiline=True, size=9)
        self.y -= h + 3
        if hint:
            self.paragraph(hint, 7.5, F, GREY)
        else:
            self.y -= GAP

    def checklist(self, r, items):
        """items: list of (field_name, text)."""
        self.close_row()
        lab = self.txt(r)
        if lab:
            self.paragraph(lab)
        cols = max(1, int(num(r.get("kolumner"), 2, f"{self.form['id']} rad {r['_rad']}")))
        per_col = math.ceil(len(items) / cols)
        col_w = CW / cols
        pitch = 15
        self.ensure(min(per_col, 6) * pitch)
        start_y = self.y
        for i, (name, text) in enumerate(items):
            col, rowi = divmod(i, per_col)
            y = start_y - rowi * pitch
            if y - pitch < BOTTOM:                 # very long list: continue on next page
                self.new_page()
                start_y = self.y + rowi * pitch
                y = self.y
            x = M + col * col_w
            self.checkbox(name, x, y - 12, text)
            size = 8.5
            while stringWidth(text, F, size) > col_w - 22 and size > 6.5:
                size -= 0.5
            self.label(x + 16, y - 10, text, size)
        self.y = start_y - per_col * pitch - 4

    def column_headings(self, r):
        self.close_row()
        heads = split(self.txt(r, 1))
        widths = [num(b, where=f"{self.form['id']} rad {r['_rad']}") for b in split(r.get("bredd", ""))]
        self.ensure(40)
        x = M + self.lw
        for head, w in zip(heads, widths or [100 / max(len(heads), 1)] * len(heads)):
            self.label(x, self.y - 9, head, 8.5, FB)
            x += w / 100 * (CW - self.lw) + 12
        self.y -= 14

    def table(self, r):
        self.close_row()
        where = f"{self.form['id']} rad {r['_rad']}"
        key = r["nyckel"]
        lab = self.txt(r)
        heads = split(self.txt(r, 1))
        subs = split(r.get("delnycklar", ""))
        widths = [num(b, where=where) for b in split(r.get("bredd", ""))] or [100 / len(subs)] * len(subs)
        n = int(num(r.get("rader"), 3, where))
        if lab:
            self.paragraph(lab)
        gap = 6
        usable = CW - gap * (len(subs) - 1)
        self.ensure(14 + n * 21)
        x = M
        for head, w in zip(heads, widths):
            self.label(x, self.y - 9, head, 8)
            x += w / 100 * usable + gap
        self.y -= 14
        for i in range(1, n + 1):
            self.ensure(21)
            x = M
            for sub, head, w in zip(subs, heads, widths):
                ww = w / 100 * usable
                self.textbox(f"{key}_{i}_{sub}", x, self.y - BOX_H, ww, BOX_H, f"{head} ({i})", size=9)
                x += ww + gap
            self.y -= BOX_H + 5
        self.y -= GAP

    def signature(self, r):
        self.close_row()
        g = self.gem[self.lang]
        roles = [self.t(g.get("roll_sokande", ""))]
        if self.n_witness:
            roles.append(self.t(g.get("roll_vittnen", ""), {"antal": str(self.n_witness)}))
        if self.n_cert:
            roles.append(self.t(g.get("roll_intygare", "")))
        text = self.t(g.get("signaturtext", ""))
        if self.n_witness and g.get("signaturtext_vittnen"):
            text += " " + self.t(g["signaturtext_vittnen"])
        body = self.wrap(text, CW - 20, 8.5)
        who = f"{self.t(g.get('signeras_av', ''))} {', '.join(roles)}"
        h = 18 + len(body) * 11 + 16
        self.ensure(h + 8)
        self.c.setFillColor(HexColor("#F4F4F4"))
        self.c.setStrokeColor(BORDER)
        self.c.rect(M, self.y - h, CW, h, fill=1, stroke=1)
        y = self.y - 14
        self.label(M + 10, y, self.t(g.get("signatur_rubrik", "")), 9.5, FB)
        for line in body:
            y -= 11
            self.label(M + 10, y, line, 8.5)
        y -= 14
        self.label(M + 10, y, who, 8.5, FB)
        self.y -= h + 10

    def witnesses(self, r):
        self.close_row()
        g = self.gem[self.lang]
        text = self.txt(r)
        lines = self.wrap(text, CW, 9)
        instr = self.wrap(self.t(g.get("vittnesinstruktion", "")), CW, 7.5)
        h = len(lines) * 11.7 + 6 + self.n_witness * (BOX_H + GAP) + len(instr) * 9.5 + 6
        self.ensure(h)
        for line in lines:
            self.label(M, self.y - 9, line, 9)
            self.y -= 11.7
        self.y -= 6
        name_l = self.t(g.get("vittne_namn", ""))
        mail_l = self.t(g.get("vittne_kontakt", ""))
        lw = 80                                    # witness rows ignore the form's label width
        for i in range(1, self.n_witness + 1):
            y_top = self.y
            self.label(M, y_top - 11.5, self.t(g.get("vittne", ""), {"n": str(i)}), 9, FB)
            x = M + lw
            self.label(x, y_top - 11.5, name_l)
            x += stringWidth(name_l, F, 9) + 6
            w = (CW - lw) * 0.55 - stringWidth(name_l, F, 9) - 6
            self.textbox(f"vittne{i}_namn", x, y_top - BOX_H, w, BOX_H, f"{self.t(g.get('vittne',''), {'n': str(i)})}: {name_l}")
            x += w + 12
            self.label(x, y_top - 11.5, mail_l)
            x += stringWidth(mail_l, F, 9) + 6
            self.textbox(f"vittne{i}_kontakt", x, y_top - BOX_H, M + CW - x, BOX_H,
                         f"{self.t(g.get('vittne',''), {'n': str(i)})}: {mail_l}")
            self.y -= BOX_H + GAP
        for line in instr:
            self.label(M, self.y - 7.5, line, 7.5, F, GREY)
            self.y -= 9.5
        self.y -= 6

    # ---------------------------------------------------------------- driver
    def title(self):
        f = self.form
        title = f["titel_svenska"] if self.lang == "sv" else (f.get("titel_english") or f["titel_svenska"])
        self.label(M, self.y - 16, self.t(title), 16, FB)
        self.y -= 31
        self.label(M, self.y, self.t(self.gem[self.lang].get("undertitel", "")), 8.5, F, GREY)
        self.y -= 14

    def build(self):
        self.title()
        rows = [r for r in self.form["rows"] if not r.get("typ", "").startswith("#")]
        for i, r in enumerate(rows):
            typ = r["typ"]
            nxt = rows[i + 1] if i + 1 < len(rows) else {}
            same = bool(r.get("samma_rad"))
            last = not (nxt.get("samma_rad") and nxt.get("typ") in ROW_TYPES)
            if typ in ROW_TYPES:
                self.row_element(r, same, last)
            elif typ == "rubrik":
                self.heading(r)
            elif typ == "text":
                self.paragraph(self.txt(r))
            elif typ == "fet text":
                self.paragraph(self.txt(r), 9, FB)
            elif typ == "liten text":
                self.paragraph(self.txt(r), 7.5, F, GREY)
            elif typ == "flerrad":
                self.multiline(r)
            elif typ == "krysslista":
                keys = split(r.get("delnycklar", ""))
                self.checklist(r, [(f"{r['nyckel']}_{k}", o) for k, o in zip(keys, split(self.txt(r, 1)))])
            elif typ == "stipendielista":
                col = "english" if self.lang == "en" else "svenska"
                items = [(f"stip_{s['nyckel']}", s[col]) for s in self.stip if s.get(col)]
                self.checklist(r, items)
            elif typ == "kolumnrubriker":
                self.column_headings(r)
            elif typ == "tabell":
                self.table(r)
            elif typ == "signatur":
                self.signature(r)
            elif typ == "vittnen":
                self.witnesses(r)
            elif typ == "mellanrum":
                self.close_row()
                self.y -= num(r.get("rader"), 10)
            elif typ == "sidbrytning":
                self.new_page()
        self.close_row()
        self.footer()
        self.c.showPage()
        self.c.save()
        return self.page + 1


# ====================================================================== validation
def validate(form, stip):
    errs = []
    keys = set()
    fid = form["id"]
    has_witness_row = False

    def add(name, r):
        if name in keys:
            errs.append(f"{fid} rad {r['_rad']}: nyckeln '{name}' används redan på blanketten")
        keys.add(name)

    for r in form["rows"]:
        typ = r.get("typ", "").lower()
        r["typ"] = typ
        where = f"{fid} rad {r['_rad']}"
        if not typ or typ.startswith("#"):
            continue
        if typ not in TYPES:
            errs.append(f"{where}: okänd typ '{typ}'")
            continue
        key = r.get("nyckel", "")
        needs_key = typ in ROW_TYPES | {"flerrad", "krysslista", "tabell"}
        if needs_key and not key:
            errs.append(f"{where}: typen '{typ}' behöver en nyckel")
            continue
        if key and not KEY_RE.match(key):
            errs.append(f"{where}: nyckeln '{key}' får bara innehålla a–z, 0–9 och _")
        subs = split(r.get("delnycklar", ""))
        for s in subs:
            if not KEY_RE.match(s):
                errs.append(f"{where}: delnyckeln '{s}' får bara innehålla a–z, 0–9 och _")
        if typ in ("val", "krysslista", "tabell"):
            sv, en = split(r.get("val_svenska", "")), split(r.get("val_english", ""))
            if not sv:
                errs.append(f"{where}: val_svenska saknas")
            if len(sv) != len(subs):
                errs.append(f"{where}: {len(sv)} alternativ i val_svenska men {len(subs)} delnycklar")
            if en and len(en) != len(sv):
                errs.append(f"{where}: olika antal alternativ på svenska ({len(sv)}) och engelska ({len(en)})")
        if typ == "siffror" and not r.get("max_tecken"):
            errs.append(f"{where}: siffror behöver max_tecken (antal rutor)")
        if typ == "tabell":
            b = split(r.get("bredd", ""))
            if b and len(b) != len(subs):
                errs.append(f"{where}: {len(b)} bredder men {len(subs)} kolumner")
        for col in ("bredd", "rader", "kolumner", "max_tecken"):
            for part in split(r.get(col, "")):
                try:
                    float(part.replace(",", "."))
                except ValueError:
                    errs.append(f"{where}: kolumnen {col} ska vara ett tal, inte '{part}'")
        # field names this row will create
        if typ in ROW_TYPES | {"flerrad"}:
            add(key, r)
        elif typ == "krysslista":
            for s in subs:
                add(f"{key}_{s}", r)
        elif typ == "stipendielista":
            for s in stip:
                add(f"stip_{s['nyckel']}", r)
        elif typ == "tabell":
            for i in range(1, int(num(r.get("rader"), 3)) + 1):
                for s in subs:
                    add(f"{key}_{i}_{s}", r)
        elif typ == "vittnen":
            has_witness_row = True
    n_w = int(num(form.get("vittnen"), 0))
    if n_w and not has_witness_row:
        errs.append(f"{fid}: Blanketter anger {n_w} vittnen men fliken har ingen rad med typen vittnen")
    if has_witness_row and not n_w:
        errs.append(f"{fid}: fliken har en vittnen-rad men Blanketter anger 0 vittnen")
    for s in stip:
        if not KEY_RE.match(s["nyckel"]):
            errs.append(f"Stipendier rad {s['_rad']}: nyckeln '{s['nyckel']}' får bara innehålla a–z, 0–9 och _")
    return errs


# ====================================================================== main
def geometry_hash(form_id, lang, fields):
    data = json.dumps([form_id, lang, [(f["name"], f["page"], f["rect"], f.get("value")) for f in fields]])
    return hashlib.sha1(data.encode()).hexdigest()[:6]


def safe_filename(name):
    return re.sub(r"[^A-Za-z0-9 ._-]", "", name.replace("å", "a").replace("ä", "a").replace("ö", "o")
                  .replace("Å", "A").replace("Ä", "A").replace("Ö", "O")).strip() or "blankett"


def main():
    gem, stip, forms = load_definitions()
    errs = []
    for f in forms:
        errs += validate(f, stip)
    if errs:
        raise DefinitionError("Fel i blankettdefinitioner.xlsx:\n  - " + "\n  - ".join(errs))

    OUT_DIR.mkdir(exist_ok=True)
    TPL_DIR.mkdir(exist_ok=True)
    index_path = TPL_DIR / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {}
    warnings, built = [], []

    for f in forms:
        for lang in ("sv", "en"):
            first = Layout(f, lang, gem, stip)
            total = first.build()
            h = geometry_hash(f["id"], lang, first.fields)
            final = Layout(f, lang, gem, stip, total_pages=total, form_hash=h)
            final.build()
            warnings += [w for w in final.warnings if w not in warnings]
            pdf = final.buf.getvalue()
            name = f.get("filnamn_svenska" if lang == "sv" else "filnamn_english") or f"{f['id']}_{lang}"
            out = OUT_DIR / (safe_filename(name) + ".pdf")
            try:
                out.write_bytes(pdf)
            except PermissionError:
                raise DefinitionError(f"{out.name} är öppen i ett annat program. Stäng den och försök igen.")
            tid = f"{f['id']}-{lang}-{h}"
            (TPL_DIR / f"{tid}.pdf").write_bytes(pdf)
            index[tid] = {
                "id": f["id"], "lang": lang, "hash": h,
                "titel": f["titel_svenska"],
                "vittnen": final.n_witness, "intygare": final.n_cert,
                "kraver": split(f.get("kräver", "")),
                "byggd": datetime.now().strftime("%Y-%m-%d %H:%M"),
                "fields": final.fields,
                "radio_labels": final.radio_labels,
            }
            built.append(f"{out.name:58} {total} sid  version {h}")

    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print("Byggda blanketter (mappen blanketter):")
    for b in built:
        print("  " + b)
    if warnings:
        print("\nObservera:")
        for w in warnings:
            print("  - " + w)


if __name__ == "__main__":
    try:
        main()
    except DefinitionError as e:
        print("\n" + str(e) + "\n")
        sys.exit(1)
