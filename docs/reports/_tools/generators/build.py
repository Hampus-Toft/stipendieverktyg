"""Regenerate the refactoring and principle reports, then fill in the shared template blocks.

    python3 docs/reports/_tools/generators/build.py

Page text lives in refactoring_*.py and principles_*.py; difficulty, plain-words boxes and
diagrams in extras.py; page layout and the SVG diagram helper in common.py. The shared CSS/JS
is not copied here: pages get empty data-shared tags and reports.mjs sync fills them.
"""
import os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import refactoring_b, principles_b  # noqa: E402

refactoring_b.build_all()
principles_b.build_all()
subprocess.run(["node", os.path.join(HERE, "..", "reports.mjs"), "sync"], check=True)
