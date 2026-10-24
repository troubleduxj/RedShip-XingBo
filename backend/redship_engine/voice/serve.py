"""Minimal local TTS HTTP for live 播报链路. GET /speak?id=&text= → audio/mpeg."""
from __future__ import annotations

import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote_plus, urlparse

from .tts import synthesize


def make_handler():
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args) -> None:  # quieter
            sys_stderr = __import__("sys").stderr
            sys_stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_GET(self) -> None:
            u = urlparse(self.path)
            if u.path in ("/", "/health"):
                body = b"ok voice-cast\n"
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self._cors()
                self.end_headers()
                self.wfile.write(body)
                return
            if u.path != "/speak":
                self.send_error(404, "use /speak?id=&text=")
                return
            qs = parse_qs(u.query)
            cid = (qs.get("id") or [""])[0].strip()
            text = unquote_plus((qs.get("text") or [""])[0].strip())
            if not cid or not text:
                self.send_error(400, "id and text required")
                return
            try:
                with tempfile.TemporaryDirectory() as td:
                    path = synthesize(cid, text, out=Path(td) / "out.mp3")
                    data = path.read_bytes()
            except KeyError as e:
                self.send_error(404, str(e))
                return
            except Exception as e:  # noqa: BLE001 — surface to client
                self.send_error(500, f"{type(e).__name__}: {e}")
                return
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            self.wfile.write(data)

        def _cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "*")

    return Handler


def run(host: str = "127.0.0.1", port: int = 8765) -> None:
    httpd = ThreadingHTTPServer((host, port), make_handler())
    print(f"voice-cast listening http://{host}:{port}/speak?id=&text=", flush=True)
    httpd.serve_forever()
