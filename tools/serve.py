import http.server, socketserver, os, sys, threading, functools
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
H.extensions_map.update({'.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.webp': 'image/webp'})
def start(port=8765):
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', port), functools.partial(H, directory=ROOT))
    t = threading.Thread(target=httpd.serve_forever, daemon=True); t.start()
    return httpd
