#!/usr/bin/env python3
"""The part of the panel that talks to your router, so friends outside your home can reach the game. It asks the router to send the game's
port to this computer, the way consoles and games do (UPnP), or in a second way that some routers have (NAT-PMP). Only when the owner
turned that on, only for the game's own ports, and it can't reach anything but the home network.
"""
import contextlib
import http.client
import ipaddress
import json
import os
import re
import socket
import struct
import sys
import threading
import time
import xml.etree.ElementTree as xml
from urllib.parse import urljoin, urlsplit

ROUTES = os.environ.get("ROUTES_FILE", "/proc/net/route")
SEARCH_PORT = int(os.environ.get("SSDP_PORT", 1900))
PMP_PORT = int(os.environ.get("PMP_PORT", 5351))
IDLE = float(os.environ.get("ROUTER_IDLE", 120))  # it stops when it has nothing to do, and systemd starts it when it's needed
OURS = "classypanel"  # the name our lines have in the router, so we never take away someone else's
WANTED = ("urn:schemas-upnp-org:service:WANIPConnection:2", "urn:schemas-upnp-org:service:WANIPConnection:1",
          "urn:schemas-upnp-org:service:WANPPPConnection:1")
HOLD = 7200  # seconds a line stays when nobody asks for it again. the panel does that every half hour
SHARED = ipaddress.ip_network("100.64.0.0/10")  # what a provider uses when several homes share one address


class Problem(Exception):
    def __init__(self, text, kind="failed"):
        super().__init__(text)
        self.kind = kind


def gateway():
    """The router's address: where this computer sends what isn't for the home network."""
    try:
        with open(ROUTES) as f:
            rows = [line.split() for line in f.readlines()[1:]]
    except OSError:
        return None
    ways = sorted((int(r[6]), r[2]) for r in rows if len(r) > 7 and r[1] == r[7] == "00000000" and int(r[3], 16) & 2)
    return socket.inet_ntoa(struct.pack("<L", int(ways[0][1], 16))) if ways else None


def here(router):
    """This computer's address, as the router sees it."""
    with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_DGRAM)) as way:
        way.connect((router, 9))
        return way.getsockname()[0]


def outside(address):
    """What an address the router says it has means: (address or None, whether several homes share it)."""
    try:
        ip = ipaddress.IPv4Address(address)
    except ValueError:
        return None, False
    if ip.is_unspecified:
        return None, False
    return (None, True) if ip in SHARED or ip.is_private else (str(ip), False)


# ---------- UPnP ----------

def search(router, patience=2.5):
    """Where the router describes itself. It's asked directly too: a firewall here lets that answer in, and not the one to everybody."""
    ask = "\r\n".join(["M-SEARCH * HTTP/1.1", f"HOST: 239.255.255.250:{SEARCH_PORT}", 'MAN: "ssdp:discover"', "MX: 1",
                       "ST: urn:schemas-upnp-org:device:InternetGatewayDevice:1", "", ""]).encode()
    with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_DGRAM)) as sock:
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 2)
        for to in (router, "239.255.255.250"):
            for text in (ask, ask.replace(b"Device:1", b"Device:2")):
                with contextlib.suppress(OSError):
                    sock.sendto(text, (to, SEARCH_PORT))
        end = time.monotonic() + patience
        while (left := end - time.monotonic()) > 0:
            sock.settimeout(left)
            try:
                data, sender = sock.recvfrom(4096)
            except OSError:
                return None
            found = re.search(rb"^location:\s*(\S+)", data, re.I | re.M)
            if sender[0] == router and found:  # only the router itself counts, not whatever else is on the network
                url = found[1].decode("ascii", "replace")
                with contextlib.suppress(ValueError):
                    if urlsplit(url).scheme == "http" and urlsplit(url).hostname == router:
                        return url
    return None


def talk(url, router, body=None, headers=None):
    place = urlsplit(url)
    if place.scheme != "http" or place.hostname != router:
        raise Problem("the router pointed somewhere else")
    line = http.client.HTTPConnection(router, place.port or 80, timeout=6)
    try:
        line.request("POST" if body else "GET", (place.path or "/") + ("?" + place.query if place.query else ""), body, headers or {})
        reply = line.getresponse()
        return reply.status, reply.read(300_000)
    except (OSError, http.client.HTTPException):
        raise Problem("the router didn't answer")
    finally:
        line.close()


def parse(data):
    if b"<!DOCTYPE" in data[:2000].upper() or b"<!ENTITY" in data.upper():  # nothing a router needs, and a way to make a small file huge
        raise Problem("the router said something i don't understand")
    try:
        return xml.fromstring(data)
    except xml.ParseError:
        raise Problem("the router said something i don't understand")


def tag(element):
    return element.tag.rpartition("}")[2]


class Upnp:
    way = "upnp"

    def __init__(self, router):
        self.router, url = router, search(router)
        if not url:
            raise Problem("the router doesn't answer", "none")
        tree = parse(talk(url, router)[1])
        base = next((e.text for e in tree.iter() if tag(e) == "URLBase" and e.text), url)
        self.name = next((e.text.strip()[:60] for e in tree.iter() if tag(e) == "friendlyName" and e.text), "")
        services = {}
        for service in (e for e in tree.iter() if tag(e) == "service"):
            said = {tag(part): (part.text or "").strip() for part in service}
            services.setdefault(said.get("serviceType"), said.get("controlURL"))
        self.kind = next((kind for kind in WANTED if services.get(kind)), None)
        if not self.kind:
            raise Problem("the router can't do this", "none")
        self.control = urljoin(base, services[self.kind])

    def ask(self, action, **values):
        inside = "".join(f"<{k}>{str(v).replace('&', '&amp;').replace('<', '&lt;')}</{k}>" for k, v in values.items())
        body = ('<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
                's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>'
                f'<u:{action} xmlns:u="{self.kind}">{inside}</u:{action}></s:Body></s:Envelope>').encode()
        status, data = talk(self.control, self.router, body, {"Content-Type": 'text/xml; charset="utf-8"', "SOAPAction": f'"{self.kind}#{action}"'})
        said = {tag(e): (e.text or "").strip() for e in parse(data).iter()} if data.strip() else {}
        if status != 200:
            raise Problem(said.get("errorDescription") or f"the router said no ({status})", said.get("errorCode", "failed"))
        return said

    def address(self):
        try:
            return self.ask("GetExternalIPAddress").get("NewExternalIPAddress", "")
        except Problem:
            return ""

    def line(self, port, protocol):
        """What the router does with a port now: None, or (the computer it goes to, the line's name)."""
        try:
            said = self.ask("GetSpecificPortMappingEntry", NewRemoteHost="", NewExternalPort=port, NewProtocol=protocol)
        except Problem as problem:
            if problem.kind in ("714", "713"):  # no such line
                return None
            raise
        return said.get("NewInternalClient", ""), said.get("NewPortMappingDescription", "")

    def add(self, port, protocol, me):
        found = self.line(port, protocol)
        if found and found[0] != me:
            raise Problem(f"your router already sends port {port} to another device ({found[0]}). take that away on the router's own page first.", "taken")
        if found and not found[1].startswith(OURS):
            return  # someone made it by hand, and it's right
        for hold in (HOLD, 0):  # some routers only know lines that stay
            try:
                return self.ask("AddPortMapping", NewRemoteHost="", NewExternalPort=port, NewProtocol=protocol, NewInternalPort=port, NewInternalClient=me,
                                NewEnabled=1, NewPortMappingDescription=f"{OURS} {port}", NewLeaseDuration=hold)
            except Problem as problem:
                if problem.kind != "725" or not hold:
                    raise Problem("your router said no: " + str(problem).lower(), "refused")

    def drop(self, port, protocol, me):
        found = self.line(port, protocol)
        if found and found[0] == me and found[1].startswith(OURS):
            self.ask("DeletePortMapping", NewRemoteHost="", NewExternalPort=port, NewProtocol=protocol)


# ---------- NAT-PMP ----------

class Pmp:
    way, name = "nat-pmp", ""

    def __init__(self, router):
        self.router = router
        self.found = socket.inet_ntoa(self.ask(b"\0\0", 12)[8:12])

    def ask(self, request, size):
        with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_DGRAM)) as sock:
            sock.connect((self.router, PMP_PORT))
            for wait in (.4, .8, 1.2):
                sock.settimeout(wait)
                try:
                    sock.send(request)
                    data = sock.recv(64)
                except OSError:
                    continue
                if len(data) < size or data[1] != 128 + request[1]:
                    continue
                if code := struct.unpack("!H", data[2:4])[0]:
                    raise Problem(f"your router said no ({code})", "refused")
                return data
        raise Problem("the router doesn't answer", "none")

    def address(self):
        return self.found

    def line(self, port, protocol):
        return None  # it can't be asked

    def add(self, port, protocol, me):
        said = self.ask(struct.pack("!BBHHHI", 0, 2 if protocol == "TCP" else 1, 0, port, port, HOLD), 16)
        got = struct.unpack("!H", said[10:12])[0]
        if got != port:  # it was taken, so it gave another one, which the game doesn't have
            self.drop(port, protocol, me)
            raise Problem(f"your router already uses port {port} for something else. look at port forwarding on the router's own page.", "taken")

    def drop(self, port, protocol, me):
        with contextlib.suppress(Problem):
            self.ask(struct.pack("!BBHHHI", 0, 2 if protocol == "TCP" else 1, 0, port, 0, 0), 16)


def find(router):
    for kind in (Upnp, Pmp):
        try:
            return kind(router)
        except Problem:
            continue
    return None


def never():
    """The ports that stay closed whoever asks: the panel's own, and the games' consoles."""
    try:
        with open(os.path.join(os.environ.get("CREDENTIALS_DIRECTORY", ""), "servers.json")) as f:
            config = json.load(f)
    except FileNotFoundError:
        return set()
    return {config.get("port")} | {server.get("rcon_port") for server in config.get("servers", [])}


def ports_of(request):
    ports = [(int(port), str(protocol)) for port, protocol in request["ports"]]
    if not 1 <= len(ports) <= 4 or any(not 1024 <= port <= 65535 or protocol not in ("TCP", "UDP") for port, protocol in ports):
        raise Problem("bad request")
    if request["op"] == "open" and never() & {port for port, _ in ports}:
        raise Problem("that port stays closed", "refused")
    return ports


def answer(request):
    ports, router = ports_of(request), gateway()
    if not router or not ipaddress.IPv4Address(router).is_private:
        return {"router": None, "me": None, "can": False}
    me, way = here(router), find(router)
    reply = {"router": router, "me": me, "can": bool(way), "name": way.name if way else ""}
    if not way:
        return reply
    reply["outside"], reply["shared"] = outside(way.address())
    if request["op"] == "open":
        for port, protocol in ports:
            way.add(port, protocol, me)
        reply["open"] = True
    elif request["op"] == "close":
        for port, protocol in ports:
            way.drop(port, protocol, me)
        reply["open"] = False
    else:
        lines = [way.line(port, protocol) for port, protocol in ports]
        reply["open"] = all(found and found[0] == me for found in lines)
    return reply


def forget(path):
    """For uninstall.sh: take away every line the panel put in the router."""
    try:
        with open(path) as f:
            kept = json.load(f)
    except (OSError, ValueError):
        return
    for one in kept.values():
        if one.get("on") and one.get("ports"):
            try:
                answer({"op": "close", "ports": one["ports"]})
            except (Problem, OSError) as problem:
                print(f"router: {problem}", file=sys.stderr)


def serve_one(conn):
    with conn:
        conn.settimeout(60)
        try:
            request = json.loads(conn.makefile("rb").readline(10_000))
            if request["op"] not in ("look", "open", "close"):
                raise Problem("bad request")
            reply = answer(request)
        except Problem as problem:
            reply = {"error": str(problem), "status": 409 if problem.kind in ("taken", "refused") else 502}
        except Exception as error:
            print(f"router: {error!r}", file=sys.stderr, flush=True)
            reply = {"error": "something went wrong with the router", "status": 500}
        with contextlib.suppress(OSError):
            conn.sendall(json.dumps(reply).encode() + b"\n")


def main():
    if sys.argv[1:2] == ["--forget"]:
        return forget(sys.argv[2])
    if os.environ.get("LISTEN_FDS"):
        listener = socket.socket(fileno=3)
    else:
        listener = socket.socket(socket.AF_UNIX)
        listener.bind(os.environ["ROUTER_SOCKET"])
        listener.listen()
    listener.settimeout(IDLE)
    print("ready", flush=True)
    while True:
        try:
            conn, _ = listener.accept()
        except TimeoutError:
            if threading.active_count() == 1:
                return
            continue
        threading.Thread(target=serve_one, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
