"""Passkeys, for the owner at home and for helpers who sign in at the friends' door: the part of WebAuthn the panel needs, and no more.

A passkey is a key that lives on someone's phone or computer, opened with a face, a fingerprint or a PIN. The panel keeps
only the public half. To sign in, the device signs a challenge, together with the address of the page that asked for it, so
a fake copy of the page gets nothing it can use. https://www.w3.org/TR/webauthn-3/ says how, in 7.1 and 7.2.

Challenges aren't kept anywhere: each one carries the time it ends and a mark only this panel can make. So a stranger who
asks for a million of them uses up nothing. The ones that signed somebody in are remembered until they end, and work once.
"""
import base64
import binascii
import hashlib
import hmac
import json
import secrets
import struct
import threading
import time

CHALLENGE_SECONDS = 300
PRESENT, VERIFIED, NEW_KEY = 0x01, 0x04, 0x40  # flags: someone touched it, the device checked it's them, there's a new key in it
KINDS = [-7, -8, -257]  # ES256, EdDSA and RS256, in the order the panel likes them

MISSING = "passkeys don't work here until the owner runs this on the server: sudo apt install python3-cryptography"

secret = secrets.token_bytes(32)  # new each time the panel starts, which only ends the challenges that are out
used, used_lock = {}, threading.Lock()


class Refused(Exception):
    pass


class Copied(Refused):
    pass


def text(data):
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def data(value, limit=4096):
    if not isinstance(value, str) or len(value) > limit * 4 // 3 + 4:
        raise Refused("that doesn't look like a passkey")
    try:
        return base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
    except (binascii.Error, ValueError):
        raise Refused("that doesn't look like a passkey")


def mark(what, purpose):
    return hmac.new(secret, what + purpose.encode(), "sha256").digest()


def challenge(purpose):
    """Something to sign, which only works for this purpose, once, for five minutes."""
    what = secrets.token_bytes(16) + struct.pack(">Q", int(time.time()) + CHALLENGE_SECONDS)
    return text(what + mark(what, purpose))


def spend(value, purpose):
    raw, now = data(value, 100), time.time()
    if len(raw) != 56 or not hmac.compare_digest(mark(raw[:24], purpose), raw[24:]):
        raise Refused("that wasn't asked for here. try again.")
    until = struct.unpack(">Q", raw[16:24])[0]
    with used_lock:
        for old in [k for k, end in used.items() if end < now]:
            del used[old]
        if until < now or raw in used:
            raise Refused("that took too long. try again.")
        used[raw] = until


def said(raw, kind, origin, app=""):
    """What the browser says it was asked, checked: the right kind of question, on the panel's own page. Gives the challenge.
    With app, the panel is shown inside that phone app, and then the browser says so. It may only be inside that one."""
    try:
        client = json.loads(raw)
    except ValueError:
        client = None
    if not isinstance(client, dict) or client.get("type") != kind or client.get("origin") != origin \
            or client.get("crossOrigin") and not app or client.get("topOrigin", app) != app:
        raise Refused("that passkey is for another address")
    return client.get("challenge")


def look(auth, host):
    """The flags and the count in what the device signed, if it's about this address and the device checked who it is."""
    if len(auth) < 37 or not hmac.compare_digest(auth[:32], hashlib.sha256(host.encode()).digest()):
        raise Refused("that passkey is for another address")
    flags, count = struct.unpack(">BI", auth[32:37])
    if not flags & PRESENT or not flags & VERIFIED:
        raise Refused("your device has to check that it's you, with a face, a fingerprint or a pin")
    return flags, count


def ready():
    """Can this computer check a passkey at all? Better to say so before someone makes one."""
    try:
        import cryptography  # noqa: F401
    except ImportError:
        raise Refused(MISSING)


def load_key(der):
    try:
        from cryptography.exceptions import UnsupportedAlgorithm
        from cryptography.hazmat.primitives.asymmetric import ec, ed25519, rsa
        from cryptography.hazmat.primitives.serialization import load_der_public_key
    except ImportError:
        raise Refused(MISSING)
    try:
        key = load_der_public_key(der)
    except (ValueError, TypeError, UnsupportedAlgorithm):
        raise Refused("this panel can't use that kind of passkey")
    if isinstance(key, ec.EllipticCurvePublicKey) and isinstance(key.curve, ec.SECP256R1) or isinstance(key, ed25519.Ed25519PublicKey) or \
            isinstance(key, rsa.RSAPublicKey) and 2048 <= key.key_size <= 4096:
        return key
    raise Refused("this panel can't use that kind of passkey")


def new(answer, purpose, host, origin, app=""):
    """A new passkey, from what the browser gave: what to keep of it. Whose it is, the invite says.

    The browser takes the public key out of the device's answer itself (getPublicKey), so nothing here reads CBOR. Lying
    about the key only gets someone a passkey that doesn't work, or that's theirs anyway."""
    wanted = said(data(answer.get("client")), "webauthn.create", origin, app)
    auth = data(answer.get("auth"))
    flags, count = look(auth, host)
    if not flags & NEW_KEY or len(auth) < 55:
        raise Refused("that doesn't look like a passkey")
    size = struct.unpack(">H", auth[53:55])[0]
    ident = auth[55:55 + size]
    if not 16 <= size <= 1023 or len(ident) != size:
        raise Refused("that doesn't look like a passkey")
    der = data(answer.get("key"), 1000)
    load_key(der)
    spend(wanted, purpose)
    return {"id": text(ident), "key": text(der), "count": count}


def check(answer, kept, purpose, host, origin, app=""):
    """Signs in with a passkey that's kept. Gives its new count, or raises Refused."""
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
    client, auth, signature = data(answer.get("client")), data(answer.get("auth")), data(answer.get("signature"), 1024)
    wanted = said(client, "webauthn.get", origin, app)
    _, count = look(auth, host)
    key, signed = load_key(data(kept["key"], 1000)), auth + hashlib.sha256(client).digest()
    try:
        if isinstance(key, ec.EllipticCurvePublicKey):
            key.verify(signature, signed, ec.ECDSA(hashes.SHA256()))
        elif isinstance(key, rsa.RSAPublicKey):
            key.verify(signature, signed, padding.PKCS1v15(), hashes.SHA256())
        else:
            key.verify(signature, signed)
    except InvalidSignature:
        raise Refused("that passkey didn't work here")
    # A device that counts goes up each time. One that doesn't, was copied. Passkeys that sync between devices stay at 0.
    if (count or kept.get("count")) and count <= kept.get("count", 0):
        raise Copied("that passkey may have been copied, so it doesn't work any more.")
    spend(wanted, purpose)
    return count
