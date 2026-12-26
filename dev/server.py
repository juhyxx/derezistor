# Lokální HTTPS server pro test na mobilu (kamera v Safari chce HTTPS) s ladicím logem.
# Spuštění: python3 dev/server.py  -> otevři v mobilu https://<IP Macu>:8443/?debug=1
# Při prvním spuštění vytvoří self-signed certifikát pro IP Macu (Safari ho jednou odsouhlasí).
# Log z ?debug=1 jde do dev/debug.log, výřezy obrazu do dev/debug.log.img/.
import http.server, ssl, json, os, base64, functools, subprocess, socket
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
LOG = os.path.join(HERE, 'debug.log')
def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try: s.connect(('10.255.255.255', 1)); return s.getsockname()[0]
    except Exception: return '127.0.0.1'
    finally: s.close()
IP = lan_ip()
cert, key = os.path.join(HERE, 'cert.pem'), os.path.join(HERE, 'key.pem')
if not os.path.exists(cert):
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '365',
                    '-subj', f'/CN={IP}', '-addext', f'subjectAltName=IP:{IP}'], check=True, capture_output=True)
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def do_POST(self):
        if not self.path.split('?')[0].endswith('/log'):
            self.send_response(404); self.end_headers(); return
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        try:
            d = json.loads(body); img = d.pop('img', None)
            if img:
                os.makedirs(LOG + '.img', exist_ok=True)
                name = d['t'].replace(':', '') + '.png'
                open(os.path.join(LOG + '.img', name), 'wb').write(base64.b64decode(img.split(',', 1)[1]))
                d['imgfile'] = name
            with open(LOG, 'a') as f: f.write(json.dumps(d, ensure_ascii=False) + '\n')
        except Exception: pass
        self.send_response(204); self.end_headers()
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('0.0.0.0', 8443), functools.partial(H, directory=ROOT))
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(cert, key)
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
print(f'https://{IP}:8443/?debug=1', flush=True)
srv.serve_forever()
