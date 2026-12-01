"""Static web server for the GrowSmart pages.

Local testing:  python main.py   -> http://localhost:8000/launch.html (or launch-local.html)

Settings (environment variables):
  PORT                       port to listen on (default 8000; 443 when a certificate is given)
  GROWSMART_HOST             address to listen on (default 127.0.0.1, this computer only; the container uses 0.0.0.0)
  GROWSMART_TLS_CERT, _KEY   certificate and key files for HTTPS. Keep them outside this folder. In production,
                             Nemours' web server or reverse proxy normally handles TLS instead.
"""
import os
import ssl
import sys
from functools import partial
from http import HTTPStatus
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import unquote, urlsplit

# Serve this folder regardless of where the script is launched from.
WEB_DIR = os.path.dirname(os.path.abspath(__file__))
HOST = os.environ.get("GROWSMART_HOST", "127.0.0.1")
CERT = os.environ.get("GROWSMART_TLS_CERT", "")
KEY = os.environ.get("GROWSMART_TLS_KEY", "")

# Only page and asset files are served, so this script, the Dockerfile, keys or anything else that ends up in
# the folder can't be downloaded.
SERVED_TYPES = {".html", ".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".pdf", ".docx",
                ".woff", ".woff2"}


class AppHandler(SimpleHTTPRequestHandler):
    # Correct types for the bundled fonts (with nosniff, browsers rely on the declared type).
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".woff2": "font/woff2", ".woff": "font/woff", ".js": "text/javascript"}

    def send_head(self):
        path = unquote(urlsplit(self.path).path)
        parts = [p for p in path.split("/") if p]
        blocked = (any(p.startswith(".") for p in parts)          # hidden files, .git, ..
                   or any(p.lower() == "key" for p in parts))     # certificate folder
        is_folder = path.endswith("/")
        if blocked or (not is_folder and os.path.splitext(path)[1].lower() not in SERVED_TYPES):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()

    def list_directory(self, path):
        # No folder listings (a folder without index.html returns 404).
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

    def end_headers(self):
        # Don't cache: browsers always load the current page and scripts (a cached old functions.js with a new
        # index.html stops the page from loading).
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        # Don't guess file types, and don't send this page's address (it can hold ?state=... or a child's first
        # name, popup3.html?name=...) to the sites the resource links open.
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        # Log the path without its ?query, so no patient name (popup3.html?name=...) reaches the logs
        # (InfoSec intake Q18).
        if isinstance(code, HTTPStatus):
            code = code.value
        method, _, rest = self.requestline.partition(" ")
        target, _, version = rest.partition(" ")
        self.log_message('"%s %s %s" %s %s', method, target.split("?", 1)[0], version, str(code), str(size))


handler = partial(AppHandler, directory=WEB_DIR)


# Threading: browsers hold several connections open; a single-threaded server stalls behind an idle one.
class QuietHTTPServer(ThreadingHTTPServer):
    """Don't print a traceback when the browser drops a connection mid-response (harmless)."""

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


if __name__ == "__main__":
    if CERT and KEY:
        port = int(os.environ.get("PORT", 443))
        httpd = QuietHTTPServer((HOST, port), handler)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(certfile=CERT, keyfile=KEY)
        httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
        print(f"Serving {WEB_DIR} at https://localhost:{port}/launch.html")
    else:
        # No certificate: plain HTTP. The SMART launcher accepts http://localhost launch URLs.
        port = int(os.environ.get("PORT", 8000))
        httpd = QuietHTTPServer((HOST, port), handler)
        print("No GROWSMART_TLS_CERT / GROWSMART_TLS_KEY given; serving over HTTP.", file=sys.stderr)
        print(f"Serving {WEB_DIR} at http://localhost:{port}/launch.html")

    httpd.serve_forever()
