import os
import ssl
import sys
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

# Serve this folder regardless of where the script is launched from.
WEB_DIR = os.path.dirname(os.path.abspath(__file__))
CERT = os.path.join(WEB_DIR, "key", "cert.pem")
KEY = os.path.join(WEB_DIR, "key", "key.pem")

class NoCacheHandler(SimpleHTTPRequestHandler):
    """Tell browsers not to cache, so they always load the current page and scripts during development
    (a cached old functions.js with a new index.html stops the page from loading)."""

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        super().end_headers()


handler = partial(NoCacheHandler, directory=WEB_DIR)


# Threading: browsers hold several connections open; a single-threaded server stalls behind an idle one.
class QuietHTTPServer(ThreadingHTTPServer):
    """Don't print a traceback when the browser drops a connection mid-response (harmless)."""

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


if os.path.exists(CERT) and os.path.exists(KEY):
    port = int(os.environ.get("PORT", 443))
    httpd = QuietHTTPServer(("0.0.0.0", port), handler)
    # ssl.wrap_socket was removed in Python 3.12; SSLContext works on all versions.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile=CERT, keyfile=KEY)
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
    print(f"Serving {WEB_DIR} at https://localhost:{port}/launch.html")
else:
    # No certificate: plain HTTP. The SMART launcher accepts http://localhost launch URLs.
    port = int(os.environ.get("PORT", 8000))
    httpd = QuietHTTPServer(("0.0.0.0", port), handler)
    print(f"No key/cert.pem + key/key.pem found; serving over HTTP.", file=sys.stderr)
    print(f"Serving {WEB_DIR} at http://localhost:{port}/launch.html")

httpd.serve_forever()
