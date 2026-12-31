"""Tries the installed app on Windows: adds two pretend panels, switches between them, restarts it, and takes pictures.

    python desktop/tests/try_app.py C:\\path\\to\\classypanel.exe pictures

Only for a throwaway Windows computer: it empties the app's own data, sets a policy that lets it look inside the app, and
adds pretend names and a certificate for a pretend Cloudflare login.
Run by .github/workflows/windows-app.yml. Needs Playwright (only to look inside the app, not its browsers), pywinauto and Pillow.
The pretend panels are the panel's own page with nobody signed in, so nothing real is touched.
"""
import ctypes
import ctypes.wintypes
import functools
import http.server
import json
import os
import re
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
from pywinauto import Desktop, mouse
from pywinauto.keyboard import send_keys

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../app/static")
APP, PICTURES = sys.argv[1], sys.argv[2]
DATA = os.path.join(os.environ["APPDATA"], "io.github.classy117.classypanel")
KINDS = {".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".webmanifest": "application/json"}


BACKUP = 5_000_000_000  # more than fits in 32 bits
ALERTS = {}  # what's wrong at each pretend panel


class PretendPanel(http.server.BaseHTTPRequestHandler):
    def __init__(self, name, *more):
        self.name = name
        super().__init__(*more)

    def do_GET(self):
        path = self.path.split("?")[0]
        if self.name == "slow server":
            time.sleep(4)
        if path == "/api/alerts" and "pretend=1" in self.headers.get("Cookie", ""):
            return self.answer(200, "application/json", json.dumps({"alerts": ALERTS.get(self.name, [])}).encode())
        if path == "/api/minecraft/download" and "pretend=1" in self.headers.get("Cookie", ""):
            self.send_response(200)
            self.send_header("Content-Type", "application/gzip")
            self.send_header("Content-Length", str(BACKUP))
            self.send_header("Content-Disposition", 'attachment; filename="server-pretend.tar.gz"')
            self.end_headers()
            print("a backup is asked for", flush=True)
            for _ in range(BACKUP // 1_000_000):
                self.wfile.write(bytes(1_000_000))
                time.sleep(.005)
            return
        if path == "/api/minecraft/copies/windows" and "pretend=1" in self.headers.get("Cookie", ""):
            return self.answer(200, "application/zip", b"pretend zip", [("Content-Disposition", 'attachment; filename="pretend-copies.zip"')])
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


def memory():
    """What the app and its pages take together, in MB."""
    add = "[math]::Round((Get-Process classypanel, msedgewebview2 | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)"
    return int(subprocess.run(["powershell", "-NoProfile", "-Command", add], capture_output=True, text=True, check=True).stdout)


def shown():
    """How many of the app's pages are shown. The pages can't say so themselves, because Playwright tells each of them it's in front."""
    user32, found = ctypes.windll.user32, []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def look(window, _):
        name = ctypes.create_unicode_buffer(99)
        user32.GetClassNameW(ctypes.c_void_p(window), name, 99)
        if name.value == "WRY_WEBVIEW" and user32.GetWindowLongW(ctypes.c_void_p(window), -16) & 0x10000000:
            found.append(window)
        return True
    main = user32.FindWindowW(None, "classypanel")
    user32.EnumChildWindows(ctypes.c_void_p(main), look, None)
    return len(found)


def menu_there():
    """If the menu itself is shown. While one page takes another's place, shown() can be one short for a moment."""
    user32, found = ctypes.windll.user32, []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def look(window, _):
        title = ctypes.create_unicode_buffer(99)
        user32.GetWindowTextW(ctypes.c_void_p(window), title, 99)
        if title.value == "your pcs" and user32.IsWindowVisible(ctypes.c_void_p(window)):
            found.append(window)
        return True
    main = user32.FindWindowW(None, "classypanel")
    if main:
        user32.EnumChildWindows(ctypes.c_void_p(main), look, None)
    return bool(found)


def menu_in_front():
    """If the menu is what's on the screen where it should be, and not a page on top of it."""
    user32, found = ctypes.windll.user32, []
    user32.WindowFromPoint.restype = user32.GetParent.restype = ctypes.c_void_p
    user32.WindowFromPoint.argtypes, user32.GetParent.argtypes = [ctypes.wintypes.POINT], [ctypes.c_void_p]

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def look(window, _):
        title = ctypes.create_unicode_buffer(99)
        user32.GetWindowTextW(ctypes.c_void_p(window), title, 99)
        if title.value == "your pcs":
            found.append(window)
        return True
    user32.EnumChildWindows(ctypes.c_void_p(user32.FindWindowW(None, "classypanel")), look, None)
    box = ctypes.wintypes.RECT()
    user32.GetWindowRect(ctypes.c_void_p(found[0]), ctypes.byref(box))

    def whole(window):  # the box around a page
        name = ctypes.create_unicode_buffer(99)
        while window:
            user32.GetClassNameW(ctypes.c_void_p(window), name, 99)
            if name.value == "WRY_WEBVIEW":
                return window
            window = user32.GetParent(window)
    there = user32.WindowFromPoint(ctypes.wintypes.POINT((box.left + box.right) // 2, (box.top + box.bottom) // 2))
    return whole(there) is not None and whole(there) == whole(found[0])


def spot(page, what):
    """Where that is on the screen."""
    corner = ctypes.wintypes.POINT(0, 0)
    ctypes.windll.user32.ClientToScreen(ctypes.c_void_p(ctypes.windll.user32.FindWindowW(None, "classypanel")), ctypes.byref(corner))
    x, y = page.evaluate("(what) => { const box = document.querySelector(what).getBoundingClientRect(); return [(box.left + box.width / 2) * devicePixelRatio, Math.min(box.top + box.height / 2, innerHeight / 2) * devicePixelRatio]; }", what)
    return int(corner.x + x), int(corner.y + y)


def look_inside():
    """The environment variable for this is ignored when the app runs as an administrator, as it does on GitHub."""
    with winreg.CreateKey(winreg.HKEY_LOCAL_MACHINE, r"Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments") as key:
        winreg.SetValueEx(key, os.path.basename(APP), 0, winreg.REG_SZ, "--remote-debugging-port=9333")


class Tried:
    def __init__(self, play):
        self.play, self.count = play, 0

    def start(self, *words):
        began = time.time()
        with open(os.path.join(PICTURES, "said.txt"), "a") as said:  # an app with a window only gets this if it's given, and not a pipe: its pages would keep that open
            self.app = subprocess.Popen([APP, *words], stdout=said, stderr=said)
        self.look()
        return time.time() - began

    def look(self):
        self.browser = wait("the app", lambda: self.play.chromium.connect_over_cdp("http://127.0.0.1:9333"))
        self.session = self.browser.new_browser_cdp_session()
        self.session.send("Browser.setDownloadBehavior", {"behavior": "default"})  # playwright would put them in a folder of its own
        self.page("bar")

    def look_away(self):
        """Playwright tells each page that it has the focus and never loses it, so what the app does when it moves can only be tried without it."""
        self.browser.close()  # only the connection
        self.browser = None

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

    def press_notification(self, words, title, name):
        """The panels are asked once a minute. GitHub's computer has "do not disturb" on, so they're in the list by the clock."""
        def told():
            with open(os.path.join(DATA, "told.json")) as f:
                return words in f.read()
        wait(f"told about {words}", told, 80)
        self.press_in_list(title, name)

    def press_in_list(self, title, name):
        time.sleep(2)
        send_keys("{VK_LWIN down}n{VK_LWIN up}")

        def find():
            for window in Desktop(backend="uia").windows():
                if window.process_id() != self.app.pid:
                    for one in window.descendants():
                        if title in one.window_text():
                            return one
        found = wait(title, find)
        self.picture(name)
        found.click_input()

    def stop(self):
        self.page("bar").evaluate("void setTimeout(() => ask('window', {button: 'close'}), 100)")  # the page is gone before it could answer
        self.app.wait(20)
        self.browser = None
        time.sleep(2)


def seen():
    """If the window is there to see, and if it fills the screen."""
    user32 = ctypes.windll.user32
    main = ctypes.c_void_p(user32.FindWindowW(None, "classypanel"))
    return bool(user32.IsWindowVisible(main)), bool(user32.IsZoomed(main))


def starts_with_windows():
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run") as key:
        try:
            return winreg.QueryValueEx(key, "classypanel")[0]
        except FileNotFoundError:
            return None


def said(app):
    return app.page("bar").inner_text("#said")


def ask_app(page, what, key, value):
    """What the switches on the panel's settings page do. That page needs someone signed in, so the test asks like it does."""
    page.evaluate(f"location.href = 'classypanel://notifications/{what}'")
    wait(f"{what} done", lambda: page.evaluate(f"classypanelApp.{key}") is value)


def downloads():
    folder = os.path.join(os.environ["USERPROFILE"], "Downloads")
    return {os.path.join(folder, name): os.path.getsize(os.path.join(folder, name)) for name in os.listdir(folder)}


def download(page):
    """A backup, the way the panel does it."""
    before = downloads()
    page.evaluate("(() => { const file = document.createElement('a'); file.href = '/api/minecraft/download?backup=1'; file.download = 'server-pretend.tar.gz'; document.body.append(file); file.click(); file.remove(); })()")
    wait("a file in Downloads", lambda: downloads().keys() - before)


def whole():
    """The browser may put a number in the name, so any file of that size will do."""
    try:
        file = wait("the whole backup", lambda: [file for file, size in downloads().items() if size == BACKUP], 240)[0]
    finally:
        print("in Downloads:", downloads())
    time.sleep(3)
    for file in downloads():
        if "pretend" in file:
            os.remove(file)
    print("after that:", downloads())


def says(app, words, light):
    """The small message at the top of the panel's page. It stays there after it's gone from sight, so this isn't in a hurry."""
    page = app.page("http://localhost:8090")
    wait(words, lambda: (page.inner_text("#toastText"), page.evaluate("document.querySelector('#toast .dot').className")) == (words, light))


def bar_answers(app):
    """This goes through the thread that draws the window, so it says if that one is stuck."""
    return app.page("bar").evaluate("ask('bar').then((now) => now.name)")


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
    serve("slow server", 8092)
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
        wait("a menu that fits", lambda: app.page("menu").evaluate("innerWidth > 200 && Math.abs(innerHeight - $('menu').offsetHeight) < 2"))
        app.picture("menu-one")
        bar.evaluate("ask('menu', {open: false})")
        wait("closed", lambda: bar.get_attribute("#name", "aria-expanded") == "false")
        name, beside = spot(bar, "#name"), spot(panel, "body")
        app.look_away()
        for turn in range(5):  # one press opens it, also when the panel had the focus, and it stays. these are with the real mouse
            mouse.click(coords=beside)
            time.sleep(1)
            mouse.click(coords=name)
            wait("the menu", lambda: shown() == 3, 5)
            time.sleep(1.5)
            assert shown() == 3, f"the menu went away by itself, turn {turn + 1}"
            mouse.click(coords=name)  # and one more closes it
            wait("closed", lambda: shown() == 2, 5)
            time.sleep(1)
            assert shown() == 2, f"the menu came back by itself, turn {turn + 1}"
        for turn in range(3):
            mouse.click(coords=name)
            wait("the menu", lambda: shown() == 3, 5)
            time.sleep(1)
            mouse.click(coords=beside)
            wait("closed by a press next to it", lambda: shown() == 2, 5)
            time.sleep(.5)
        app.app.kill()
        for turn in range(4):  # right after a start is when windows moves the focus around the most, and nobody looks inside
            time.sleep(2)
            with open(os.path.join(PICTURES, "said.txt"), "a") as told:
                app.app = subprocess.Popen([APP], stdout=told, stderr=told)
            wait("a page", lambda: shown() == 2)
            time.sleep(turn)  # the first times, the panel's own page only comes while the menu is open
            for press in range(3):
                for late in (True, True, False):  # right after the start, the title bar may not be there yet
                    mouse.click(coords=name)
                    try:
                        wait("the menu", menu_there, 2)
                        break
                    except AssertionError:
                        if press or not late:
                            raise
                end = time.time() + 3.5
                while time.time() < end:
                    assert menu_there(), f"the menu went away by itself, start {turn + 1}, press {press + 1}, after {3.5 - end + time.time():.2f}s"
                    time.sleep(.02)
                assert menu_in_front(), f"the menu is behind the page, start {turn + 1}, press {press + 1}"
                mouse.click(coords=beside)
                wait("closed by a press next to it", lambda: not menu_there(), 5)
                time.sleep(.5)
            app.app.kill()
        time.sleep(2)
        app.start()
        wait("the panel again", lambda: said(app) == "homebase")
        bar, panel, first = app.page("bar"), app.page("http://localhost:8090"), app.page("first")
        assert bar.get_attribute("#name", "aria-expanded") == "false", "the title bar thinks the menu is open"
        bar.click("#name")
        wait("the menu", lambda: bar.get_attribute("#name", "aria-expanded") == "true")
        assert app.page("menu").inner_text("#add").lower() == "add another pc", app.page("menu").inner_text("#add")
        app.page("menu").click("#add")
        wait("the same words", lambda: app.page("first").inner_text("#title").lower() == "add another pc")
        app.picture("add-another")
        connect(app, "http://localhost:8091/#join=ABCDEFGH-JK")
        invited = app.page("http://localhost:8091")
        wait("the invite", lambda: invited.evaluate("joining") == "ABCDEFGH-JK")
        wait("the second name", lambda: said(app) == "maple's server")
        bar.click("#name")
        wait("both in the menu", lambda: app.page("menu").locator(".one").count() == 2)
        wait("a menu that fits", lambda: app.page("menu").evaluate("innerWidth > 200 && Math.abs(innerHeight - $('menu').offsetHeight) < 2"))
        app.picture("menu-two")
        assert app.page("menu").locator("#out:visible").count() == 0, "nobody is signed in yet"
        app.page("menu").click(".one >> nth=0 >> .go")
        wait("the first again", lambda: said(app) == "homebase")

        # signing out is at the end of the menu, across from the version. the pretend panel only looks like someone is signed in
        assert panel.evaluate("getComputedStyle($('logout')).display") == "none", "the top bar shouldn't have it too"
        panel.evaluate("$('login').hidden = !($('panel').hidden = false)")
        time.sleep(1)
        bar.click("#name")
        wait("sign out", lambda: app.page("menu").locator("#out:visible").count() == 1)
        app.picture("menu-sign-out")
        app.page("menu").click("#out")
        wait("signed out", lambda: panel.evaluate("$('panel').hidden && !$('login').hidden"))
        wait("closed", lambda: bar.get_attribute("#name", "aria-expanded") == "false")
        time.sleep(.5)  # a press right after it closed doesn't open it again

        # the order and the names, like the servers in the panel's own menu. a drag that goes back up leaves the order the other tests expect
        names, menu = (lambda: app.page("menu").locator(".who b").all_inner_texts()), app.page("menu")
        bar.click("#name")
        wait("the menu", lambda: shown() == 3)
        wait("both, with their dots", lambda: menu.locator(".grip:visible").count() == 2)
        before = names()
        for by, expected in ((60, before[::-1]), (-60, before)):
            box = menu.locator(".one.on .grip").bounding_box()
            x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            menu.mouse.move(x, y)
            menu.mouse.down()
            menu.mouse.move(x, y + by, steps=8)
            menu.mouse.up()
            wait("the new order", lambda: names() == expected)
            time.sleep(.5)
        menu.click(".one.on .pencil")
        app.picture("menu-rename")
        menu.fill(".one.renaming input", "basement")
        menu.press(".one.renaming input", "Enter")
        wait("the new name", lambda: said(app) == "basement")
        menu.click(".one.on .pencil")
        menu.fill(".one.renaming input", "")
        menu.press(".one.renaming input", "Enter")
        wait("its own name again", lambda: said(app) == "homebase")
        bar.evaluate("ask('menu', {open: false})")
        wait("closed", lambda: bar.get_attribute("#name", "aria-expanded") == "false")

        bar.click("#big")
        wait("the whole screen", lambda: bar.get_attribute("#big", "aria-label") == "restore")
        app.picture("maximized")
        bar.click("#big")
        wait("the old size", lambda: bar.get_attribute("#big", "aria-label") == "maximize")

        # minimized, the page rests
        assert shown() == 2, shown()
        bar.evaluate("ask('window', {button: 'small'})")
        wait("asleep", lambda: shown() == 1)  # only the title bar
        subprocess.Popen([APP]).wait(20)
        wait("awake", lambda: shown() == 2)

        # a panel that answers late doesn't come up after another was opened
        bar.click("#name")
        app.page("menu").click("#add")
        connect(app, "localhost:8092")
        first.click("#back")
        wait("the other one", lambda: said(app) == "homebase")
        time.sleep(5)
        assert said(app) == "homebase", said(app)
        size = bar.evaluate("[innerWidth, screenX, screenY]")

        subprocess.Popen([APP]).wait(20)  # a second start only brings the first one back
        with open(os.path.join(DATA, "panels.json")) as f:
            kept = json.load(f)
        assert [p["url"] for p in kept["panels"]] == ["http://localhost:8090", "http://localhost:8091"] and "pair" not in json.dumps(kept) and "join" not in json.dumps(kept), kept
        app.stop()

        print(f"second start: {app.start():.1f}s")
        wait("the last panel", lambda: said(app) == "homebase")
        again = app.page("bar").evaluate("[innerWidth, screenX, screenY]")
        assert again == size, (size, again)
        app.picture("again")
        app.page("bar").click("#name")
        app.page("menu").click(".one >> nth=1 >> .go")
        wait("the second", lambda: said(app) == "maple's server")

        # a panel's page can only ask for its own notifications, and for one to see what they look like
        maple_page = app.page("http://localhost:8091")
        assert maple_page.evaluate("classypanelApp") == {"notifications": True, "closed": False, "starts": True, "signs_out": True, "allowed": True}, maple_page.evaluate("classypanelApp")
        maple_page.evaluate("location.href = 'classypanel://notifications/something'")
        maple_page.evaluate("location.href = 'classypanel://open?panel=http://localhost:8090'")
        ask_app(maple_page, "off", "notifications", False)
        with open(os.path.join(DATA, "panels.json")) as f:
            assert [p.get("quiet", False) for p in json.load(f)["panels"]] == [False, True]
        ask_app(maple_page, "on", "notifications", True)
        assert said(app) == "maple's server", said(app)
        maple_page.evaluate("location.href = 'classypanel://notifications/test'")
        app.press_in_list("It works", "test-notification")
        wait("still that one", lambda: said(app) == "maple's server")

        # something goes wrong at the panel that isn't in front
        ALERTS["homebase"] = [{"id": "down-minecraft", "title": "oakcraft is down", "text": "It hasn't come back by itself. The console in the panel may say why.", "open": "console", "server": "minecraft", "since": 1}]
        app.press_notification("8090 down-minecraft", "oakcraft is down", "notification")
        wait("the panel it's about", lambda: said(app) == "homebase")
        wait("the part it's about", lambda: app.page("http://localhost:8090").evaluate("location.hash") == "#console-minecraft")

        # something small is there right away, so its folder opens
        app.page("http://localhost:8090").evaluate("(() => { const file = document.createElement('a'); file.href = '/api/minecraft/copies/windows'; file.download = ''; document.body.append(file); file.click(); file.remove(); })()")
        folder = wait("the folder it's in", lambda: [w for w in Desktop(backend="win32").windows(class_name="CabinetWClass") if "Downloads" in w.window_text()])[0]
        time.sleep(5)
        app.picture("shown-in-its-folder")
        folder.close()
        says(app, "the script is in your downloads folder", "dot on")
        wait("nothing in the title bar", lambda: not app.page("bar").is_visible("#loading"))

        # a backup is big, and closing the window would stop it. so that asks first
        download(app.page("http://localhost:8090"))
        asked = time.time()
        wait("the window still answers", lambda: bar_answers(app))
        print(f"the window answers after {time.time() - asked:.1f}s")
        wait("how far it is", lambda: re.fullmatch(r"downloading, \d+%", app.page("bar").inner_text("#loading")))
        app.picture("download")
        assert BACKUP not in downloads().values(), "too fast to try this"
        assert "the backup" not in app.page("http://localhost:8090").inner_text("#toastText"), "it isn't there yet"
        app.page("bar").evaluate("void setTimeout(() => ask('window', {button: 'close'}), 100)")
        asked = time.time()
        question = wait("the question", lambda: [w for w in Desktop(backend="win32").windows(class_name="#32770", process=app.app.pid) if w.is_visible()])[0]
        print(f"the question took {time.time() - asked:.1f}s")
        app.picture("still-downloading")
        question.type_keys("n")
        whole()
        says(app, "the backup is in your downloads folder", "dot on")
        app.picture("downloaded")

        # and it can be stopped, but not with one press
        download(app.page("http://localhost:8090"))
        app.page("bar").click("#loading")
        wait("the question", lambda: app.page("bar").inner_text("#loading") == "stop the download?")
        app.picture("stop-it")
        app.page("bar").click("#loading")
        wait("it stops", lambda: not app.page("bar").is_visible("#loading"))
        says(app, "download stopped", "dot off")
        try:
            wait("nothing is left of it", lambda: not [file for file in downloads() if "pretend" in file])
        finally:
            print("after stopping:", downloads())

        # closed, but keeping watch
        ask_app(app.page("http://localhost:8090"), "closed-on", "closed", True)
        wait("the other page knows", lambda: app.page("http://localhost:8091").evaluate("classypanelApp.closed"))
        full = memory()
        download(app.page("http://localhost:8090"))
        app.page("bar").evaluate("void setTimeout(() => ask('window', {button: 'close'}), 100)")
        time.sleep(6)
        print("closed, with", [one["url"] for one in app.session.send("Target.getTargets")["targetInfos"] if one["type"] == "page"], downloads())
        assert app.app.poll() is None, "it should still be there, by the clock"
        app.picture("by-the-clock")
        whole()  # it goes on, and the pages go once it's done
        time.sleep(5)
        small, pages = memory(), [one["url"] for one in app.session.send("Target.getTargets")["targetInfos"] if one["type"] == "page"]
        print(f"memory: {full} mb open, {small} mb by the clock, with {pages}")
        assert small < full and len(pages) == 2, (small, full, pages)
        ALERTS["maple's server"] = [{"id": "backup-minecraft", "title": "A backup failed", "text": "maplecraft: the disk is full.", "open": "backups", "since": 1}]
        app.press_notification("8091 backup-minecraft", "A backup failed", "notification-closed")
        wait("the window is back", lambda: said(app) == "maple's server")
        app.picture("back")
        ALERTS.clear()
        ask_app(app.page("http://localhost:8091"), "closed-off", "closed", False)
        assert starts_with_windows() is None, starts_with_windows()
        app.page("bar").click("#big")
        wait("the whole screen", lambda: seen() == (True, True))
        app.stop()

        # the pc restarts: windows starts the app by the clock, with nothing to see, and it still tells what's wrong
        app.start()
        ask_app(app.page("http://localhost:8091"), "closed-on", "closed", True)
        line = starts_with_windows()
        assert line == f'"{APP}" --by-the-clock' or line.lower().replace("/", "\\") == f'"{APP}" --by-the-clock'.lower().replace("/", "\\"), (line, APP)
        app.app.kill()
        time.sleep(4)
        app.start("--by-the-clock")
        time.sleep(4)
        assert seen()[0] is False, seen()
        print(f"started by the clock: {memory()} mb, with", [one["url"] for one in app.session.send("Target.getTargets")["targetInfos"] if one["type"] == "page"])
        app.picture("started-with-windows")
        subprocess.Popen([APP, "--by-the-clock"]).wait(20)
        time.sleep(1)
        assert seen()[0] is False, "a second quiet start shows nothing either"
        ALERTS["maple's server"] = [{"id": "down-zomboid", "title": "knoxtown is down", "text": "It hasn't come back by itself. The console in the panel may say why.", "open": "console", "server": "zomboid", "since": 1}]
        app.press_notification("8091 down-zomboid", "knoxtown is down", "notification-after-restart")
        wait("the window", lambda: seen()[0] and said(app) == "maple's server")
        wait("its console", lambda: app.page("http://localhost:8091").evaluate("[location.hash, current]") == ["#console-zomboid", "zomboid"])
        app.picture("opened-by-notification")
        ALERTS.clear()
        if seen()[1]:
            app.page("bar").click("#big")
        ask_app(app.page("http://localhost:8091"), "closed-off", "closed", False)
        assert starts_with_windows() is None, starts_with_windows()
        app.stop()

        # a server that's off
        maple.shutdown()
        maple.server_close()
        app.start()
        first = app.page("first")
        wait("away", lambda: "is away" in first.inner_text("#awayName"))
        app.picture("away")
        app.page("bar").click("#name")
        light = lambda at: app.page("menu").locator(f".one >> nth={at} >> .lamp").get_attribute("class")
        wait("one light is green and one is red", lambda: (light(0), light(1)) == ("lamp on", "lamp away"))
        app.picture("menu-lights")
        serve("maple's server", 8091)
        wait("green again by itself", lambda: light(1) == "lamp on")
        app.page("menu").press("#add", "Escape")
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

        # the demo, which is gone after the app closes
        app.page("first").click("#demo")
        demo = app.page("http://demo.localhost")
        wait("the made-up server", lambda: "oakcraft" in demo.inner_text("body").lower() and "MossyMo" in demo.inner_text("body"))
        wait("its name", lambda: said(app) == "demo")
        wait("a face", lambda: demo.locator("#names .face canvas, .face canvas").count() >= 3)
        app.picture("demo")
        demo.click("#showChat")
        demo.fill("#chatText", "hello from windows")
        demo.click("#chatSend")
        wait("what was said", lambda: "hello from windows" in demo.inner_text("#chat"))
        demo.evaluate("pick('zomboid')")
        wait("the other game", lambda: "knoxtown" in demo.inner_text("body").lower() and "Rosie" in demo.inner_text("body"))
        app.picture("demo-zomboid")
        answer = demo.evaluate("window.__TAURI_INTERNALS__.invoke('window', {button: 'close'}).then(() => 'let in', (error) => 'refused: ' + error)")
        assert answer.startswith("refused"), answer
        with open(os.path.join(DATA, "panels.json")) as f:
            assert "demo" not in f.read()
        app.page("bar").click("#name")
        wait("a menu that fits", lambda: app.page("menu").evaluate("innerWidth > 200 && Math.abs(innerHeight - $('menu').offsetHeight) < 2"))
        assert "app 2." in app.page("menu").inner_text("#version"), app.page("menu").inner_text("#version")
        app.picture("menu-demo")
        app.page("menu").click("#add")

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
