"""Checks the site: links and metadata first, then every page in real Chrome.

Needs only Python 3 and Chrome. Run: python tests/run.py
"""
import http.server, json, os, re, shutil, subprocess, sys, tempfile, threading, time
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

TESTS = Path(__file__).resolve().parent
ROOT = TESTS.parent
SITE = 'https://lesterdms.github.io/'
SUITES = ['contact', 'fleet', 'home', 'uplink', 'layout', 'projects', 'pages']  # slowest first
TIMEOUT = 90
problems = []


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids, self.urls, self.no_alt = [], [], 0
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get('id'):
            self.ids.append(a['id'])
        self.urls += [a[k] for k in ('src', 'href') if a.get(k)]
        if tag == 'meta' and a.get('property') == 'og:image':
            self.urls.append(a['content'])
        if tag == 'img' and 'alt' not in a:
            self.no_alt += 1


def static_checks():
    files = sorted(ROOT.glob('*.html'))
    pages = {p.name: Page(p.read_text('utf-8')) for p in files}
    for name, page in pages.items():
        for i in {i for i in page.ids if page.ids.count(i) > 1}:
            problems.append(f'{name}: id "{i}" is used twice')
        if page.no_alt:
            problems.append(f'{name}: {page.no_alt} image(s) without alt')
        for url in page.urls:
            u = urlsplit(url[len(SITE):] if url.startswith(SITE) else url)
            if u.scheme or u.netloc:
                continue
            path = unquote(u.path).lstrip('/') or ('index.html' if url.startswith(SITE) else name)
            # Compare exact names, so a wrong capital fails on Windows too
            if not (ROOT / path).is_file() or Path(path).name not in os.listdir((ROOT / path).parent):
                problems.append(f'{name}: missing {url}')
            elif u.fragment and path in pages and u.fragment not in pages[path].ids:
                problems.append(f'{name}: no such section {url}')
        for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', (ROOT / name).read_text('utf-8'), re.S):
            try:
                json.loads(block)
            except ValueError as e:
                problems.append(f'{name}: bad JSON-LD, {e}')
    print(f'{"FAIL" if problems else "PASS"} links and metadata on {len(pages)} pages')


results = {}


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        rel = unquote(urlsplit(path).path).lstrip('/')
        base = TESTS if (TESTS / rel).is_file() else ROOT
        full = (base / rel.removeprefix('site/')).resolve()
        return str(full if full.is_relative_to(ROOT) else ROOT / 'none')

    def do_GET(self):
        path = Path(self.translate_path(self.path))
        if not self.path.startswith('/site/') or path.suffix != '.html' or not path.is_file():
            return super().do_GET()
        # Listen from the first line, so errors while the page loads are caught too
        body = path.read_bytes().replace(b'<head>', b'<head><script>early=[];onerror=m=>{early.push(m)}</script>', 1)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = self.rfile.read(int(self.headers['Content-Length'])).decode()
        self.send_response(200)
        self.end_headers()
        results[self.path.strip('/')] = body

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # Chrome drops connections when it closes
            super().handle_error(request, client_address)


def chrome():
    found = [shutil.which(n) for n in ('google-chrome', 'google-chrome-stable', 'chromium', 'chrome')]
    found += [p for p in (r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') if os.path.exists(p)]
    path = next((p for p in found if p), None)
    return path or sys.exit('Chrome not found')


def run(suite, port, exe):
    start = time.time()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        proc = subprocess.Popen([exe, '--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars',
                                 '--no-first-run', '--remote-debugging-port=0', f'--user-data-dir={profile}', '--window-size=1300,900',
                                 f'http://127.0.0.1:{port}/{suite}.html'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        while suite not in results and time.time() - start < TIMEOUT:
            time.sleep(.2)
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
    lines = results.get(suite, 'FAIL no result in time').strip().splitlines()
    bad = [l for l in lines if not l.startswith('PASS')]
    problems.extend(f'{suite}: {l}' for l in bad)
    print(f'{"FAIL" if bad else "PASS"} {suite}: {len(lines) - len(bad)} of {len(lines)} checks, {time.time() - start:.0f}s', flush=True)


if __name__ == '__main__':
    static_checks()
    server = Server(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    exe = chrome()
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda s: run(s, server.server_port, exe), SUITES))
    print('\n'.join(['', *problems]) if problems else '\nAll checks passed')
    sys.exit(bool(problems))
