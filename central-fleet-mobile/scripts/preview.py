"""Serve the exported demo locally, including client-side navigation paths."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

parser = argparse.ArgumentParser()
parser.add_argument('--port', type=int, default=8082)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1] / 'dist'
if not (root / 'index.html').is_file():
    raise SystemExit('Export the app first: npm run export:check')


class PreviewHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        route = unquote(urlsplit(self.path).path)
        target = (root / route.lstrip('/')).resolve()
        if target.is_relative_to(root) and not target.exists() and not target.suffix:
            self.path = '/index.html'
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)
        return None


server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(PreviewHandler, directory=str(root)))
print(f'Central Fleet demo: http://localhost:{args.port}', flush=True)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
