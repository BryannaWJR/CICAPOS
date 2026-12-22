"""Local Flow + published stylesheet preview; no Power Pages/Dataverse writes.

python3 tools/preview-header.py --port 4396 --reference /absolute/path/citf.html
Open /flow/?ai=demo#/p/home; add &baseline to compare the HEAD stylesheet.
Add &no-images and/or &nojs to exercise browser-enforced CSP fallbacks.
"""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import subprocess
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "portal/cic-portal-app---site-9m48j"
CSS = "portal/cic-portal-app---site-9m48j/web-files/citf-portal.css"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=4396)
parser.add_argument("--reference", type=Path)
parser.add_argument("--prepared", type=Path, help="Serve the exact packed Flow artifact")
args = parser.parse_args()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        mime = "text/html; charset=utf-8"
        if url.path == "/reference.html" and args.reference:
            data = args.reference.read_bytes()
        elif url.path == "/citf-logo.png":
            data = (SITE / "web-files/citf-logo.png").read_bytes()
            mime = "image/png"
        elif url.path == "/citf-portal.css":
            data = (subprocess.check_output(["git", "show", "HEAD:" + CSS], cwd=ROOT)
                    if "baseline" in url.query else (ROOT / CSS).read_bytes())
            mime = "text/css; charset=utf-8"
        elif url.path == "/citf-field-checks.js":
            data = (SITE / "web-files/citf-field-checks.js").read_bytes()
            mime = "application/javascript"
        elif url.path == "/flow/":
            # Render the raw SPA, omitting the server-only authenticated Liquid block.
            flow = (args.prepared or (SITE / "web-pages/flow/content-pages/Flow.en-US.webpage.copy.html")).read_text()
            flow = flow.split("{% raw %}", 1)[1].replace("{% endraw %}", "")
            css = "/citf-portal.css?baseline" if "baseline" in url.query else "/citf-portal.css"
            data = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
                    '<meta name="viewport" content="width=device-width,initial-scale=1">'
                    f'<link rel="stylesheet" href="{css}"></head><body>{flow}</body></html>').encode()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        policies = []
        if "no-images" in url.query:
            policies.append("img-src 'none'")
        if "nojs" in url.query:
            policies.append("script-src 'none'")
        if policies:
            self.send_header("Content-Security-Policy", "; ".join(policies))
        self.end_headers()
        self.wfile.write(data)


print(f"Header preview: http://127.0.0.1:{args.port}/flow/?ai=demo#/p/home", flush=True)
HTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
