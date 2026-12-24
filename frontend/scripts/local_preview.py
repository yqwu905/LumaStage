"""Offline web fallback for an already-built LumaStage distribution."""
import http.server, urllib.parse, os, pathlib, webbrowser
folder=pathlib.Path(__file__).resolve().parents[1]/'dist'
if not (folder/'index.html').is_file():
    raise SystemExit('请先运行 npm ci 和 npm run build，或使用源码包内置的 dist。')
os.chdir(folder)
class Preview(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm','.js':'text/javascript','.mjs':'text/javascript','.webp':'image/webp'}
    def list_directory(self,path):
        self.send_error(403)
    def do_GET(self):
        if self.headers.get('Host')!=f'127.0.0.1:{self.server.server_port}':
            return self.send_error(403)
        return super().do_GET()
    def end_headers(self):
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header('Cache-Control','no-store')
        super().end_headers()
    def log_message(self,*args):pass
with http.server.ThreadingHTTPServer(('127.0.0.1',0),Preview) as server:
    url=f'http://127.0.0.1:{server.server_port}/'
    print('LumaStage',url,'\n可用 Chrome 或 Edge 打开此本机地址。退出请按 Control-C。',flush=True)
    webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:pass

