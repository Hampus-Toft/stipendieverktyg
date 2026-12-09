"""Shared helpers for the refactoring and principle report generators.

Pages are written in the docs/reports/_template layout. The shared CSS/JS blocks are emitted
empty (data-shared tags) and filled by `node docs/reports/_tools/reports.mjs sync`.
"""
import html, os, re

def code(text, lang="ts"):
    text = text.strip("\n")
    return f'<pre><code class="language-{lang}">{html.escape(text)}</code></pre>'

def compare(before, after, lang="ts", blabel="Today", alabel="Proposed"):
    return (f'<div class="compare"><div class="before"><div class="label">{blabel}</div>{code(before, lang)}</div>'
            f'<div class="after"><div class="label">{alabel}</div>{code(after, lang)}</div></div>')

def sources(items):
    lis = "".join(f'<li><a href="{html.escape(u)}">{html.escape(t)}</a></li>' for t, u in items)
    return f'<h2 id="sources">Sources and further reading</h2><ul>{lis}</ul>'

def difficulty(level, label=True):
    b = f"<b>Difficulty {level}/5</b>" if label else ""
    return (f'<span class="badge difficulty" data-level="{level}" title="1 = a first-year student can follow it on first read; '
            f'5 = needs deep experience" aria-label="Difficulty {level} of 5"><i></i><i></i><i></i><i></i><i></i>{b}</span>')

# ------------------------------------------------------------------ diagrams
COLW, ROWH, BW, BH, PAD = 252, 108, 184, 72, 20

def _wrap(s, n=22):
    words, lines, cur = s.split(), [], ""
    for w in words:
        if cur and len(cur) + 1 + len(w) > n:
            lines.append(cur); cur = w
        else:
            cur = f"{cur} {w}".strip()
    if cur: lines.append(cur)
    return lines

def diagram(did, title, desc, nodes, edges, caption, legend=("core", "new", "gone")):
    """nodes: (id, col, row, cls, title, text); cls in core/new/gone/box/head. edges: (a, b, style, label)."""
    cols = max(n[1] for n in nodes) + 1
    rows = max(n[2] for n in nodes) + 1
    W = cols * COLW + PAD
    H = rows * ROWH + PAD
    pos = {}
    out = []
    for nid, c, r, cls, t, txt in nodes:
        x, y = PAD + c * COLW, PAD + r * ROWH
        pos[nid] = (x, y)
        cx = x + BW / 2
        if cls == "head":
            out.append(f'<text class="d-title" style="font-size:18px" x="{cx}" y="{y + BH/2 + 6}" text-anchor="middle">{html.escape(t)}</text>')
            continue
        out.append(f'<rect class="d-{cls}" x="{x}" y="{y}" width="{BW}" height="{BH}" rx="10"/>')
        tl = _wrap(t, 20)[:2]
        lines = (_wrap(txt) if txt else [])[:3 - len(tl)]
        n = len(tl) + len(lines)
        ty = y + (BH - 17 * n) / 2 + 13
        for i, ln in enumerate(tl):
            out.append(f'<text class="d-title" style="font-size:16px" x="{cx}" y="{ty + i*17:.0f}" text-anchor="middle">{html.escape(ln)}</text>')
        for i, ln in enumerate(lines):
            out.append(f'<text class="d-text" style="font-size:14.5px" x="{cx}" y="{ty + (len(tl) + i)*17:.0f}" text-anchor="middle">{html.escape(ln)}</text>')
    for a, b, style, label in edges:
        (ax, ay), (bx, by) = pos[a], pos[b]
        if ax == bx:
            x1, y1, x2, y2 = ax + BW/2, (ay + BH if by > ay else ay), bx + BW/2, (by - 2 if by > ay else by + BH + 2)
        else:
            x1, y1 = (ax + BW if bx > ax else ax), ay + BH/2
            x2, y2 = (bx - 2 if bx > ax else bx + BW + 2), by + BH/2
        cls = "d-edge bad" if style == "bad" else "d-edge"
        marker = "" if style == "bad" else f' marker-end="url(#{did}a)"'
        out.append(f'<path class="{cls}" d="M{x1:.0f},{y1:.0f} L{x2:.0f},{y2:.0f}"{marker}/>')
        if label:
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            if ax == bx:
                out.append(f'<text class="d-label" style="font-size:13.5px" x="{mx + 8:.0f}" y="{my + 4:.0f}">{html.escape(label)}</text>')
            else:
                out.append(f'<text class="d-label" style="font-size:13.5px" x="{mx:.0f}" y="{my - 6:.0f}" text-anchor="middle">{html.escape(label)}</text>')
    wide = ' class="wide"' if cols > 2 else ""
    names = {"core": "unchanged", "new": "new", "gone": "removed", "box": "outside the change"}
    leg = "".join(f'<span class="{k}">{names[k]}</span>' for k in legend if k != "box")
    return (f'<div class="diagram"><div class="canvas"><svg{wide} style="max-width:{W}px;min-width:{min(W, 440)}px" viewBox="0 0 {W} {H}" role="img" aria-labelledby="{did}t {did}d">'
            f'<title id="{did}t">{html.escape(title)}</title><desc id="{did}d">{html.escape(desc)}</desc>'
            f'<defs><marker id="{did}a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
            f'<path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker></defs>' + "".join(out) + '</svg></div>'
            + '<div class="swipe">Swipe sideways to see the whole diagram.</div>'
            + f'<div class="legend">{leg}</div><div class="caption">{caption}</div></div>')

# ------------------------------------------------------------------ page
def _sections(body):
    body = body.replace("<strong>In short:</strong> ", "")
    body = body.replace("<table>", '<div class="scroll"><table class="t">').replace("</table>", "</table></div>")
    parts = re.split(r"(?=<h2[ >])", body.strip())
    out = []
    for p in parts:
        if not p.strip():
            continue
        if not p.startswith("<h2"):
            p = "<h2>In short</h2>" + p
        out.append(f'<section class="doc">{p}</section>')
    return "\n".join(out)

def page(path, title, lead, body, crumbs, meta=None, srcs=None, level=None, eli5=None, drawing=None, footer=""):
    badges = "".join(f'<span class="badge">{html.escape(k)}: {html.escape(v)}</span>' for k, v in (meta or []))
    if level: badges += difficulty(level)
    drawn = ""
    if eli5 or drawing:
        drawn = '<h2 id="drawn">The idea, drawn</h2>'
        if eli5: drawn += f'<div class="eli5"><b>In plain words</b>{eli5}</div>'
        if drawing: drawn += drawing
    # insert the drawn section right after the opening summary
    m = re.search(r"(?=<h2[ >])", body)
    if m and m.start() > 0:
        body = body[:m.start()] + drawn + body[m.start():]
    else:
        body = drawn + body
    if srcs:
        body += sources(srcs)
    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>{html.escape(title)} · Stipendieverktyg</title>
<style data-shared="template.css"></style>
<style data-shared="code-kit.css"></style>
<script data-shared="theme.js"></script>
</head>
<body>
<div class="top"><div class="wrap">
  <div class="crumb">{crumbs}</div>
  <h1>{html.escape(title)}</h1>
  <p class="lede">{lead}</p>
  <div class="badges">{badges}</div>
</div></div>
<main class="wrap">
{_sections(body)}
</main>
<footer class="f">Stipendieverktyg · {html.escape(title)} · December 2026. Line numbers refer to commit <code>1ea6255</code> on <code>tauri-app</code>. Proposals for discussion, not decisions.{footer}</footer>
</body>
</html>
"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(doc)
