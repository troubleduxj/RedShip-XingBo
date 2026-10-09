import sys

from .cli import main

# Console lines contain Chinese names; keep output UTF-8 even when piped on Windows.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8")

raise SystemExit(main())
