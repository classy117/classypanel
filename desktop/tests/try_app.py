"""Tries the installed app on Windows: adds two pretend panels, switches between them, restarts it, and takes pictures.

    python desktop/tests/try_app.py C:\\path\\to\\classypanel.exe pictures

Only for a throwaway Windows computer: it empties the app's own data, sets a policy that lets it look inside the app, and
adds pretend names and a certificate for a pretend Cloudflare login.
Run by .github/workflows/windows-app.yml. Needs Playwright (only to look inside the app, not its browsers) and Pillow.
The pretend panels are the panel's own page with nobody signed in, so nothing real is touched.
"""
import functools
import http.server
import json
import os
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import winreg

from PIL import ImageGrab
from playwright.sync_api import sync_playwright

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../app/static")
APP, PICTURES = sys.argv[1], sys.argv[2]
DATA = os.path.join(os.environ["APPDATA"], "io.github.classy117.classypanel")
KINDS = {".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".webmanifest": "application/json"}


class PretendPanel(http.server.BaseHTTPRequestHandler):
    def __init__(self, name, *more):
        self.name = name
        super().__init__(*more)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/setup":
            return self.answer(200, "application/json", b'{"open": false}')
        if path.startswith("/api/"):
            return self.answer(401, "application/json", b'{"error": "sign in first"}')
        file = os.path.join(STATIC, "index.html" if path == "/" else os.path.basename(path))
        if not os.path.isfile(file):
            return self.answer(404, "text/plain", b"")
        with open(file, "rb") as f:
            data = f.read()
        if path == "/":
            data = data.replace(b"@NAME@", self.name.encode())
        self.answer(200, KINDS.get(os.path.splitext(file)[1], "text/html"), data, [("Set-Cookie", "pretend=1; Path=/; Max-Age=9999; HttpOnly")])

    do_POST = do_GET

    def answer(self, status, kind, data, more=()):
        self.send_response(status)
        for name, value in [("Content-Type", kind), ("Content-Length", str(len(data))), *more]:
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


def serve(name, port):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(PretendPanel, name))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class PretendCloudflare(PretendPanel):
    """A panel with a Cloudflare login in front, and a helper who signs in to it. The login page is only as real as the app needs."""
    seen = []  # what the panel got: the page's cookies, and who signed in

    def do_GET(self):
        cookies, path = self.headers.get("Cookie", ""), self.path.split("?")[0]
        if self.headers["Host"].startswith("team.cloudflareaccess.com"):
            return self.answer(200, "text/html", b'<h1>pretend login</h1><form method="post"><input name="code"><button>sign in</button></form>')
        if path == "/authorized":
            return self.send_on("/", [("Set-Cookie", "CF_Authorization=yes; Path=/; Max-Age=9999; Secure; HttpOnly; SameSite=None")])
        if "CF_Authorization=yes" not in cookies:
            return self.send_on("https://team.cloudflareaccess.com:8443/login")
        self.seen.append(cookies)
        super().do_GET()

    def do_POST(self):
        said = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.headers["Host"].startswith("team.cloudflareaccess.com"):
            return self.send_on(FRIEND + "/authorized")
        if self.path == "/api/login":
            self.seen.append(json.loads(said))
            return self.answer(200, "application/json", b'{"ok": true}', [("Set-Cookie", "helper=yes; Path=/; Max-Age=9999; Secure; HttpOnly; SameSite=Strict")])
        super().do_GET()

    def send_on(self, to, more=()):
        self.answer(302 if self.command == "GET" else 303, "text/plain", b"", [("Location", to), *more])


FRIEND = "https://panel.friend.test:8443"


def serve_cloudflare(folder):
    names, key, cert = ["panel.friend.test", "team.cloudflareaccess.com"], os.path.join(folder, "key.pem"), os.path.join(folder, "cert.pem")
    with open(os.path.join(os.environ["SystemRoot"], r"System32\drivers\etc\hosts"), "a") as f:
        f.write("".join(f"\n127.0.0.1 {name}" for name in names) + "\n")
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=pretend", "-keyout", key, "-out", cert,
                    "-addext", "subjectAltName=" + ",".join("DNS:" + name for name in names)], check=True, capture_output=True, env={**os.environ, "MSYS_NO_PATHCONV": "1"})
    subprocess.run(["certutil", "-addstore", "-f", "Root", cert], check=True, capture_output=True)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 8443), functools.partial(PretendCloudflare, "friend's server"))
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    server.socket = tls.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
    threading.Thread(target=server.serve_forever, daemon=True).start()


def wait(what, work, seconds=30):
    end, last = time.time() + seconds, None
    while time.time() < end:
        try:
            if found := work():
                return found
        except Exception as error:  # a page that's just coming or going
            last = error
        time.sleep(0.2)
    raise AssertionError(f"waited {seconds}s for: {what}" + (f" ({last})" if last else ""))


def look_inside():
    """The environment variable for this is ignored when the app runs as an administrator, as it does on GitHub."""
    with winreg.CreateKey(winreg.HKEY_LOCAL_MACHINE, r"Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments") as key:
        winreg.SetValueEx(key, os.path.basename(APP), 0, winreg.REG_SZ, "--remote-debugging-port=9333")


class Tried:
    def __init__(self, play):
        self.play, self.count = play, 0

    def start(self):
        began = time.time()
        self.app = subprocess.Popen([APP])
        self.browser = wait("the app", lambda: self.play.chromium.connect_over_cdp("http://127.0.0.1:9333"))
        self.session = self.browser.new_browser_cdp_session()
        self.page("bar")
        return time.time() - began

    def page(self, name):
        def find():
            for context in self.browser.contexts:
                for page in context.pages:
                    if (f"{name}.html" in page.url) if name in ("bar", "menu", "first") else page.url.startswith(name):
                        return page
            # new pages only show up here while playwright is asked something
            there = self.session.send("Target.getTargets")["targetInfos"]
            raise LookupError([(one["type"], one["url"]) for one in there])
        return wait(name, find)

    def picture(self, name):
        time.sleep(1)
        self.count += 1
        ImageGrab.grab().save(os.path.join(PICTURES, f"{self.count:02}-{name}.png"))

    def stop(self):
        self.page("bar").evaluate("void setTimeout(() => ask('window', {button: 'close'}), 100)")  # the page is gone before it could answer
        self.app.wait(20)
        self.browser = None
        time.sleep(2)


def said(app):
    return app.page("bar").inner_text("#said")


def connect(app, text):
    first = app.page("first")
    wait("the box", lambda: first.is_visible("#address"))
    first.fill("#address", text)
    first.click("#go")
    return first


def main():
    shutil.rmtree(DATA, ignore_errors=True)
    look_inside()
    serve("homebase", 8090)
    maple = serve("maple's server", 8091)
    with sync_playwright() as play:
        app = Tried(play)
        print(f"first start: {app.start():.1f}s")
        first = app.page("first")
        wait("the first page", lambda: first.is_visible("#address"))
        app.picture("first")

        # words for what can't work
        for text, words in [("homebase", "doesn't look like"), ("http://example.com", "isn't private"), ("localhost:8099", "nothing answers"), ("https://example.com", "isn't a classypanel")]:
            connect(app, text)
            wait(f"{text}: {words}", lambda: words in first.inner_text("#why"))
        app.picture("not-a-panel")

        connect(app, "localhost:8090/#pair=abcdEFGH1234abcdEFGH")
        panel = app.page("http://localhost:8090")
        wait("the panel's page", lambda: panel.is_visible("#login") or panel.is_visible("#loginForm"))
        wait("its name", lambda: said(app) == "homebase")
        app.picture("homebase")

        # the panel's page can't ask the app for anything
        for what, more in [("connect", {"text": "localhost:8091"}), ("window", {"button": "close"}), ("bar", {}), ("plugin:window|close", {"label": "main"}), ("plugin:opener|open_url", {"url": "https://example.com"})]:
            answer = panel.evaluate("([what, more]) => window.__TAURI_INTERNALS__.invoke(what, more).then(() => 'let in', (error) => 'refused: ' + error)", [what, more])
            assert answer.startswith("refused"), (what, answer)
        panel.evaluate("location.href = 'https://example.com/'")
        time.sleep(2)
        assert panel.url.startswith("http://localhost:8090"), panel.url
        subprocess.run(["taskkill", "/f", "/im", "msedge.exe"], capture_output=True)  # the normal browser opened it, and would cover the pictures

        bar = app.page("bar")
        bar.click("#name")
        wait("the menu", lambda: bar.get_attribute("#name", "aria-expanded") == "true")
        app.picture("menu-one")
        app.page("menu").click("#add")
        connect(app, "http://localhost:8091")
        app.page("http://localhost:8091")
        wait("the second name", lambda: said(app) == "maple's server")
        bar.click("#name")
        wait("both in the menu", lambda: app.page("menu").locator(".one").count() == 2)
        app.picture("menu-two")
        app.page("menu").click(".one >> nth=0 >> button >> nth=0")
        wait("the first again", lambda: said(app) == "homebase")

        bar.click("#big")
        wait("the whole screen", lambda: bar.get_attribute("#big", "aria-label") == "restore")
        app.picture("maximized")
        bar.click("#big")
        wait("the old size", lambda: bar.get_attribute("#big", "aria-label") == "maximize")
        size = bar.evaluate("[innerWidth, screenX, screenY]")

        subprocess.Popen([APP]).wait(20)  # a second start only brings the first one back
        with open(os.path.join(DATA, "panels.json")) as f:
            kept = json.load(f)
        assert [p["url"] for p in kept["panels"]] == ["http://localhost:8090", "http://localhost:8091"] and "pair" not in json.dumps(kept), kept
        app.stop()

        print(f"second start: {app.start():.1f}s")
        wait("the last panel", lambda: said(app) == "homebase")
        again = app.page("bar").evaluate("[innerWidth, screenX, screenY]")
        assert again == size, (size, again)
        app.picture("again")
        app.page("bar").click("#name")
        app.page("menu").click(".one >> nth=1 >> button >> nth=0")
        wait("the second", lambda: said(app) == "maple's server")
        app.stop()

        # a server that's off
        maple.shutdown()
        maple.server_close()
        app.start()
        first = app.page("first")
        wait("away", lambda: "is away" in first.inner_text("#awayName"))
        app.picture("away")
        serve("maple's server", 8091)
        first.click("#again")
        wait("it's back", lambda: said(app) == "maple's server")

        app.page("bar").click("#name")
        menu = app.page("menu")
        menu.hover(".one >> nth=1")
        menu.click(".one >> nth=1 >> .off")
        app.picture("remove")
        menu.click(".one >> nth=1 >> .off")
        wait("removed", lambda: said(app) == "classypanel")
        app.picture("removed")

        # a helper, through a cloudflare login
        with tempfile.TemporaryDirectory() as folder:
            serve_cloudflare(folder)
        connect(app, "panel.friend.test:8443")
        login = app.page("https://team.cloudflareaccess.com:8443")
        wait("the name so far", lambda: said(app) == "panel")
        login.fill("input", "123456")
        app.picture("cloudflare")
        login.click("button")
        friend = app.page(FRIEND)
        wait("the panel behind it", lambda: friend.is_visible("#loginForm"))
        wait("its real name", lambda: said(app) == "friend's server")
        friend.click("#asHelper")
        friend.fill("#helperName", "sam")
        friend.fill("#password", "a pretend password")
        app.picture("helper")
        friend.press("#password", "Enter")
        wait("sam signed in", lambda: {"password": "a pretend password", "name": "sam"} in PretendCloudflare.seen)
        time.sleep(3)  # the page goes on asking, and gets a 401 from this pretend panel
        app.stop()
        PretendCloudflare.seen.clear()
        app.start()
        wait("still signed in to both", lambda: any("CF_Authorization=yes" in seen and "helper=yes" in seen for seen in PretendCloudflare.seen))
        wait("the name again", lambda: said(app) == "friend's server")
        app.picture("helper-again")
        app.stop()
    print("all of it works")


os.makedirs(PICTURES, exist_ok=True)
try:
    main()
except BaseException:
    ImageGrab.grab().save(os.path.join(PICTURES, "failed.png"))
    show = "Get-CimInstance Win32_Process -Filter \"name='classypanel.exe' or name='msedgewebview2.exe'\" | ForEach-Object { $_.CommandLine }"
    print(subprocess.run(["powershell", "-NoProfile", "-Command", show], capture_output=True, text=True).stdout)
    raise
