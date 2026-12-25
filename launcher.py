"""
IMPORTS
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import webbrowser
import os

"""
SETTINGS
"""

NAME = "localhost"
PORT = 8080
DIRECTORY = os.getcwd()

"""
REQUEST HANDLER
"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)


class Server(ThreadingHTTPServer):
    # The creator page requests hundreds of images at once. The default queue of 5
    # refuses some of them, and a single missing image can blank the card preview.
    request_queue_size = 128

"""
START APP
"""

if __name__ == "__main__":
    webServer = Server((NAME, PORT), Handler)
    print("Server started http://%s:%s" % (NAME, PORT))

    try:
        webbrowser.open('http://localhost:8080', new=2)
        webServer.serve_forever()
    except KeyboardInterrupt:
        pass

    webServer.server_close()
    print("Server stopped.")
