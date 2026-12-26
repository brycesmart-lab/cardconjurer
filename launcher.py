"""
IMPORTS
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

from card_store import CardError, CardExists, CardStore

"""
SETTINGS
"""

NAME = "localhost"
PORT = 8080
DIRECTORY = os.getcwd()
CARDS = CardStore()

"""
REQUEST HANDLER
"""


def open_folder(path):
    if sys.platform == "win32":
        os.startfile(path)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", path])


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def end_headers(self):
        # Browsers may keep files, but must check for a newer version before using them.
        # Without this, updates to the site can stay hidden for hours.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    # Saved cards (see card_store.py and js/cardStorage.js)
    #   GET    /api/cards         the names of all saved cards
    #   GET    /api/cards/NAME    one card
    #   PUT    /api/cards/NAME    save a card (?overwrite=1 to replace an existing one, ?deck=DECK to put it in a deck)
    #   DELETE /api/cards/NAME
    #   Outside of PUT, the NAME of a card in a deck is DECK/CARD (with an encoded slash)
    #   POST   /api/open-folder   show the saved cards in the file manager
    def do_GET(self):
        if self.path.startswith("/api/"):
            self.handle_api()
        else:
            super().do_GET()

    def do_PUT(self):
        self.handle_api()

    def do_POST(self):
        self.handle_api()

    def do_DELETE(self):
        self.handle_api()

    def handle_api(self):
        try:
            # The body has to be read even if it won't be used, or the browser reports a lost connection
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            if not self.is_from_this_site():
                self.send_json(403, {"error": "Saved cards are only available to Card Conjurer."})
                return
            status, result = self.run_api(body)
        except CardExists as conflict:
            status, result = 409, {"name": conflict.name, "suggestion": conflict.suggestion, "deck": conflict.deck}
        except CardError as error:
            status, result = 400, {"error": str(error)}
        except ValueError:
            status, result = 400, {"error": "The request could not be understood."}
        except OSError as error:
            status, result = 500, {"error": "%s (%s)" % (error.strerror or error, error.filename or CARDS.folder)}
        self.send_json(status, result)

    def is_from_this_site(self):
        # Other websites can send requests to localhost too, and must not be able to touch the user's files
        host = self.headers.get("Host", "")
        if urlsplit("//" + host).hostname not in ("localhost", "127.0.0.1"):
            return False
        origin = self.headers.get("Origin")
        return origin is None or origin == "http://" + host

    def run_api(self, body):
        url = urlsplit(self.path)
        if url.path == "/api/cards" and self.command == "GET":
            return 200, {"folder": CARDS.folder, "cards": CARDS.names(), "decks": list(CARDS.decks())}
        if url.path == "/api/open-folder" and self.command == "POST":
            open_folder(CARDS.make_folder())
            return 200, {}
        if url.path.startswith("/api/cards/"):
            name = unquote(url.path[len("/api/cards/"):])
            if self.command == "GET":
                card, missing = CARDS.load(name)
                return 200, {"card": card, "missing": missing}
            if self.command == "PUT":
                options = parse_qs(url.query)
                deck = options.get("deck", [None])[0]
                return 200, {"name": CARDS.save(name, json.loads(body), "overwrite" in options, deck)}
            if self.command == "DELETE":
                CARDS.delete(name)
                return 200, {}
        return 404, {"error": "Not found"}

    def send_json(self, status, result):
        content = json.dumps(result).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


class Server(ThreadingHTTPServer):
    # The creator page requests hundreds of images at once. The default queue of 5
    # refuses some of them, and a single missing image can blank the card preview.
    request_queue_size = 128
    # Windows would let several launchers share the port, and an outdated one could keep answering the browser
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def explain_port_in_use():
    """Another program has the port. Uses it if it's a working launcher, and otherwise tells the user what to do."""
    url = "http://%s:%s" % (NAME, PORT)
    try:
        with urllib.request.urlopen(url + "/api/cards", timeout=10) as response:
            is_launcher = "cards" in json.load(response)
    except (OSError, ValueError):
        is_launcher = False
    if is_launcher:
        print("Card Conjurer is already running, so it was opened in your browser. This window will close.")
        webbrowser.open(url, new=2)
        time.sleep(4)
    else:
        print("Card Conjurer could not start, because another program is using port %s." % PORT)
        print("It's probably an older Card Conjurer launcher. Close all of its windows, then start this one again.")
        try:
            input("Press Enter to close this window.")
        except (EOFError, RuntimeError):
            pass  # there is no keyboard to wait for
    sys.exit(0 if is_launcher else 1)

"""
START APP
"""

if __name__ == "__main__":
    try:
        webServer = Server((NAME, PORT), Handler)
    except OSError:
        explain_port_in_use()
    print("Server started http://%s:%s" % (NAME, PORT))
    print("Saved cards are in %s" % CARDS.folder)

    try:
        webbrowser.open('http://localhost:8080', new=2)
        webServer.serve_forever()
    except KeyboardInterrupt:
        pass

    webServer.server_close()
    print("Server stopped.")
