#!/usr/bin/env python3
"""Checked updates of classypanel itself, from its releases on GitHub.

A release is a tag, vX.Y.Z, whose message names the version and the git tree of its files, signed with the release key:

    classypanel 1.31.0
    tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904
    -----BEGIN SSH SIGNATURE-----
    ...
    -----END SSH SIGNATURE-----

deploy/release.sh makes one. Here, the signature is checked against the keys in release-signers, which came with
this copy of classypanel, and the files downloaded from GitHub must add up to that same tree, file by file, the way git
counts them. So a release that GitHub, or anyone between it and here, changed is refused, and so is one nobody signed.

  release.py check CURRENT       the newest signed release after CURRENT, as one line of JSON ({"newest": null} if none)
  release.py get VERSION FOLDER  download that release, check it, and unpack it into FOLDER, which mustn't exist yet

The panel asks for "check" through classypanel-updates. "get" runs as root, from deploy/self-update.sh, which
checks everything again itself rather than trust what the panel was told.
"""
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request

REPO = os.environ.get("CLASSYPANEL_REPO", "classy117/classypanel")
GITHUB = os.environ.get("GITHUB_API", "https://api.github.com")
CODELOAD = os.environ.get("GITHUB_CODELOAD", "https://codeload.github.com")
SIGNERS = os.environ.get("CLASSYPANEL_SIGNERS", os.path.join(os.path.dirname(os.path.abspath(__file__)), "release-signers"))
NAMESPACE = "classypanel-release"
HEADERS = {"User-Agent": "classypanel (+https://github.com/classy117/classypanel)", "Accept": "application/vnd.github+json"}
TAG = re.compile(r"v([0-9]{1,4})\.([0-9]{1,4})\.([0-9]{1,4})")
VERSION = re.compile(r"[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}")
SIGNED = re.compile(r"classypanel ([0-9.]+)\ntree ([0-9a-f]{40})\n(-----BEGIN SSH SIGNATURE-----\n[A-Za-z0-9+/=\n]{40,4000}-----END SSH SIGNATURE-----)\n?")
URGENT_TAG = re.compile(r"security-v([0-9]{1,4})\.([0-9]{1,4})\.([0-9]{1,4})")
URGENT = re.compile(r"classypanel ([0-9.]+) fixes a security problem\n(-----BEGIN SSH SIGNATURE-----\n[A-Za-z0-9+/=\n]{40,4000}-----END SSH SIGNATURE-----)\n?")
MAX_TARBALL = 50 * 1024 * 1024


class Problem(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


web = urllib.request.build_opener(NoRedirect)


def get(url, limit):
    try:
        with web.open(urllib.request.Request(url, headers=HEADERS), timeout=30) as reply:
            data = reply.read(limit + 1)
    except urllib.error.HTTPError as error:
        raise Problem("github has no releases to give yet" if error.code == 404 else f"github answered with an error ({error.code})")
    except OSError:
        raise Problem("can't reach github right now")
    if len(data) > limit:
        raise Problem("github's answer is bigger than it should be")
    return data


def get_json(path):
    try:
        return json.loads(get(f"{GITHUB}/repos/{REPO}/{path}", 5_000_000))
    except ValueError:
        raise Problem("github's answer doesn't look right")


def number(version):
    return tuple(int(part) for part in version.split("."))


def signers():
    """The release keys this copy of classypanel trusts. None yet means no update can be trusted."""
    try:
        with open(SIGNERS) as f:
            return any(line.strip() and not line.startswith("#") for line in f)
    except OSError:
        return False


def verified(said, signature):
    """True if the release key signed exactly this text."""
    with tempfile.TemporaryDirectory() as work:
        with open(os.path.join(work, "said.sig"), "w") as f:
            f.write(signature + "\n")
        try:
            done = subprocess.run(["ssh-keygen", "-Y", "verify", "-f", SIGNERS, "-I", NAMESPACE, "-n", NAMESPACE, "-s", os.path.join(work, "said.sig")],
                                  input=said.encode(), capture_output=True, timeout=30)
        except (OSError, subprocess.TimeoutExpired):
            raise Problem("ssh-keygen, which checks the signature, isn't working")
    return done.returncode == 0


def message(name):
    """What's written in a tag, or nothing if it has no message of its own."""
    ref = get_json(f"git/ref/tags/{name}")
    target = ref.get("object") if isinstance(ref, dict) else None
    if not isinstance(target, dict) or target.get("type") != "tag" or not re.fullmatch(r"[0-9a-f]{40}", str(target.get("sha"))):
        return ""
    tag = get_json(f"git/tags/{target['sha']}")
    return str(tag.get("message", "")).replace("\r\n", "\n") if isinstance(tag, dict) else ""


def release(version):
    """The signed tree of one release, from its tag. Refused unless the signature is right."""
    if not VERSION.fullmatch(version):
        raise Problem("that isn't a version")
    match = SIGNED.fullmatch(message(f"v{version}"))
    if not match or match[1] != version:
        raise Problem(f"v{version} isn't a signed release")
    if not verified(f"classypanel {version}\ntree {match[2]}\n", match[3]):
        raise Problem(f"the signature on v{version} isn't from the release key. it wasn't installed.")
    return match[2]


def versions(prefix, pattern):
    """The versions that have a tag like this, newest first."""
    refs = get_json(f"git/matching-refs/tags/{prefix}")
    return sorted({".".join(m.groups()) for r in refs if isinstance(r, dict) and (m := pattern.fullmatch(str(r.get("ref", "")).removeprefix("refs/tags/")))},
                  key=number, reverse=True) if isinstance(refs, list) else []


def urgent(current):
    """The newest release after this one that fixes a security problem, or None. deploy/release.sh --security marks one with a
    signed tag of its own, security-vX.Y.Z, because panels from before 1.34.0 only take release tags they know the shape of."""
    for version in versions("security-v", URGENT_TAG):
        if number(version) <= number(current):
            break
        match = URGENT.fullmatch(message(f"security-v{version}"))
        if match and match[1] == version and verified(f"classypanel {version} fixes a security problem\n", match[2]):
            return version
    return None


def check(current):
    """The newest signed release after this one, if there is one, and the newest that fixes a security problem."""
    if not VERSION.fullmatch(current):
        raise Problem("that isn't a version")
    if not signers():
        return {"newest": None, "why": "this copy has no release key, so it can't check updates"}
    for version in versions("v", TAG):
        if number(version) <= number(current):
            break
        try:
            release(version)
        except Problem:
            continue  # an unsigned tag isn't a release: look at the one before
        security = urgent(current)
        return {"newest": version, **({"security": security} if security else {})}
    return {"newest": None}


def tree_of(files):
    """The git tree id of these files, as {path: (mode, content)}, the way `git rev-parse HEAD^{tree}` gives it."""
    def blob(data):
        return hashlib.sha1(b"blob %d\0" % len(data) + data).digest()

    def tree(prefix):
        entries, folders = [], set()
        for path, (mode, data) in files.items():
            if not path.startswith(prefix):
                continue
            rest = path[len(prefix):]
            if "/" in rest:
                folders.add(rest.split("/", 1)[0])
            else:
                entries.append((rest.encode(), b"100755" if mode & 0o111 else b"100644", blob(data)))
        entries += [(name.encode(), b"40000", tree(prefix + name + "/")) for name in folders]
        # git sorts a folder as if its name ended in a slash
        entries.sort(key=lambda e: e[0] + b"/" if e[1] == b"40000" else e[0])
        body = b"".join(mode + b" " + name + b"\0" + sha for name, mode, sha in entries)
        return hashlib.sha1(b"tree %d\0" % len(body) + body).digest()

    return tree("").hex()


def unpack(data):
    """The files in GitHub's tarball, without its top folder. Anything but plain files and folders is refused."""
    files = {}
    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
            for member in tar:
                if member.name == "pax_global_header" or member.type == tarfile.XGLTYPE:
                    continue
                parts = member.name.split("/", 1)
                path = parts[1] if len(parts) == 2 else ""
                if not path or member.isdir():
                    continue
                if not member.isfile() or path.startswith("/") or ".." in path.split("/") or "\\" in path or len(files) > 5000:
                    raise Problem("the release has something in it that isn't a plain file. it wasn't installed.")
                files[path.rstrip("/")] = (member.mode, tar.extractfile(member).read())
    except (tarfile.TarError, OSError, EOFError):
        raise Problem("the release download is damaged. try again.")
    return files


def fetch(version, folder):
    """Download one release into folder, once its signature and every one of its files check out."""
    if os.path.exists(folder):
        raise Problem(f"{folder} is already there")
    tree = release(version)
    files = unpack(get(f"{CODELOAD}/{REPO}/tar.gz/refs/tags/v{version}", MAX_TARBALL))
    if tree_of(files) != tree:
        raise Problem(f"the files github gave for v{version} aren't the ones that were signed. it wasn't installed.")
    part = folder + ".part"
    shutil.rmtree(part, ignore_errors=True)
    for path, (mode, data) in files.items():
        target = os.path.join(part, path)
        os.makedirs(os.path.dirname(target), mode=0o755, exist_ok=True)
        with open(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o755 if mode & 0o111 else 0o644), "wb") as f:
            f.write(data)
    os.replace(part, folder)
    return {"version": version, "tree": tree, "folder": folder}


def main(args):
    try:
        if args[:1] == ["check"] and len(args) == 2:
            return print(json.dumps(check(args[1])))
        if args[:1] == ["get"] and len(args) == 3:
            return print(json.dumps(fetch(args[1], args[2])))
    except Problem as problem:
        raise SystemExit(f"ERROR: {problem}")
    raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
