"""Web Push: notifications to phones and computers, without a service of our own in between.

Each browser gives the panel an address at its maker (Apple, Google, Mozilla or Microsoft) and a key. The message is locked with
that key, so the maker passes it on without being able to read it (RFC 8291). The panel signs each message with its own
key, so nobody else can use the address (RFC 8292). This file only prepares messages. updates.py sends them.
"""
import base64
import json
import os
import re
import time
from urllib.parse import urlsplit

# The only places a message may go to.
SERVICES = re.compile(os.environ.get("PUSH_SERVICES") or r"https://(?:[\w-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)/[!-~]{1,1000}")
# Push services want a way to reach the sender, and Apple refuses made-up names like localhost. This doesn't say who you are.
CONTACT = "https://example.com"
KEEP_TRYING = 24 * 3600  # how long they hold on to a message while the device is off


def pack(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def unpack(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def new_key():
    """The panel's own key, as text to keep."""
    from cryptography.hazmat.primitives.asymmetric import ec
    return pack(ec.generate_private_key(ec.SECP256R1()).private_numbers().private_value.to_bytes(32, "big"))


def private(key):
    from cryptography.hazmat.primitives.asymmetric import ec
    return ec.derive_private_key(int.from_bytes(unpack(key), "big"), ec.SECP256R1())


def point(key):
    from cryptography.hazmat.primitives import serialization
    return key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def public(key):
    """What a browser needs to know to accept messages from this panel."""
    return pack(point(private(key)))


def check(endpoint, p256dh, auth):
    """Is this what a browser gives for push messages?"""
    from cryptography.hazmat.primitives.asymmetric import ec
    try:
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), unpack(p256dh))
        return bool(SERVICES.fullmatch(endpoint)) and len(unpack(auth)) == 16
    except (ValueError, TypeError, AttributeError):
        return False


def lock(text, p256dh, auth):
    """Encrypt a message so only that browser can read it."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    def derive(salt, secret, info, size):
        return HKDF(hashes.SHA256(), size, salt, info).derive(secret)
    theirs, once, salt = unpack(p256dh), ec.generate_private_key(ec.SECP256R1()), os.urandom(16)
    shared = once.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs))
    secret = derive(unpack(auth), shared, b"WebPush: info\0" + theirs + point(once), 32)
    key, nonce = derive(salt, secret, b"Content-Encoding: aes128gcm\0", 16), derive(salt, secret, b"Content-Encoding: nonce\0", 12)
    return salt + (4096).to_bytes(4, "big") + bytes([65]) + point(once) + AESGCM(key).encrypt(nonce, text.encode() + b"\2", None)


def sign(endpoint, key):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, utils
    to = urlsplit(endpoint)
    said = ".".join(pack(json.dumps(part).encode()) for part in (
        {"typ": "JWT", "alg": "ES256"}, {"aud": f"{to.scheme}://{to.netloc}", "exp": int(time.time()) + 12 * 3600, "sub": CONTACT}))
    r, s = utils.decode_dss_signature(private(key).sign(said.encode(), ec.ECDSA(hashes.SHA256())))
    return f"vapid t={said}.{pack(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}, k={public(key)}"


def message(device, key, kind, title, text, where=""):
    """What updates.py has to send. A newer message of the same kind replaces one that wasn't delivered yet."""
    return {"op": "push", "endpoint": device["endpoint"], "headers": {
        "Authorization": sign(device["endpoint"], key), "TTL": str(KEEP_TRYING), "Urgency": "high", "Topic": kind,
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream"},
        "body": base64.b64encode(lock(json.dumps({"kind": kind, "title": title, "text": text, "open": where}), device["p256dh"], device["auth"])).decode()}
