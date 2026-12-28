"""Nagemaakte uitgavepagina voor de proef met bijwerken: python uitgave.py <map>

Net als GitHub geeft het eerste adres (127.0.0.1:8099) het bestand niet zelf, maar verwijst het door naar een ander
adres (127.0.0.2:8098). Een updatecontrole die zo'n doorverwijzing niet volgt, valt hier door de mand.
"""
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

MAP = sys.argv[1]
OPSLAG = "http://127.0.0.2:8098"


class Uitgave(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not os.path.isfile(self.translate_path(self.path)):
            return self.send_error(404)
        self.send_response(302)
        self.send_header("Location", OPSLAG + self.path)
        self.send_header("Content-Length", "0")
        self.end_headers()


opslag = ThreadingHTTPServer(("127.0.0.2", 8098), partial(SimpleHTTPRequestHandler, directory=MAP))
threading.Thread(target=opslag.serve_forever, daemon=True).start()
ThreadingHTTPServer(("127.0.0.1", 8099), partial(Uitgave, directory=MAP)).serve_forever()
