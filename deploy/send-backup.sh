#!/bin/bash
# The only thing a backup copy key can run (see copies.sh). It runs as the minecraft user and can say which games have
# backups here, list the newest checked backup, send a checked backup, and report the result. Which computer is asking
# comes from its key's name. A command that ends with another server's id, like "zomboid" or "minecraft2", is about that one's backups. The
# minecraft user can't read those, so classypanel-zomboid-copies@.service runs this same script as the zomboid user and hands them over, and so
# does each other server's.
sockets=${COPIES_SOCKETS:-/run} sock=""
if [ -n "${COPIES_SIDE:-}" ]; then
  read -r -t 10 SSH_ORIGINAL_COMMAND || exit 0  # that service: the command comes in over its socket, and it only reads
  case "$SSH_ORIGINAL_COMMAND" in newest | "get "*) ;; *) exit 0 ;; esac
fi
[ -n "${MC_BASE:-}" ] || [ ! -r /opt/classypanel/minecraft.env ] || . /opt/classypanel/minecraft.env  # where things are on this computer
DIR=${MC_BASE:-/opt/minecraft}/backups
name_ok='^server-[0-9]{4}(-[0-9]{2}){4}\.tar\.gz$'
command=${SSH_ORIGINAL_COMMAND:-} tag=mc-offsite game=minecraft
if [ -z "${COPIES_SIDE:-}" ] && [[ $command =~ ^(.*)\ (zomboid|(minecraft|zomboid)([2-9]|[1-9][0-9]))$ ]]; then
  command=${BASH_REMATCH[1]} game=${BASH_REMATCH[2]}
  case $game in zomboid*) tag=pz-offsite ;; esac
  [ "$game" = zomboid ] || tag=$tag-$game
  sock=$sockets/classypanel-$game-copies.sock
fi
read -r verb name count extra <<<"$command"
refuse() { echo "$1" >&2; exit 1; }
# Ask the other user's side, and pass on what it sends. Nothing at all means no.
over_there() {
  python3 -I -c '
import shutil, socket, sys
s = socket.socket(socket.AF_UNIX)
s.connect(sys.argv[1])
s.sendall(sys.argv[2].encode() + b"\n")
with s.makefile("rb") as answer:
    first = answer.read(65536)
    if not first:
        sys.exit(1)
    sys.stdout.buffer.write(first)
    shutil.copyfileobj(answer, sys.stdout.buffer, 1 << 20)' "$sock" "$1" 2>/dev/null
}
# sshd says which key signed in (ExposeAuthInfo). Its name is at the end of its line in the keys file.
who=$(awk 'NR == 1 && $1 == "publickey" {print $3}' "${SSH_USER_AUTH:-/dev/null}" 2>/dev/null)
who=$( [ -n "$who" ] && awk -v b="$who" '$3 == b {print $4}' "${COPIES_KEYS:-/etc/ssh/classypanel-backup-key}" 2>/dev/null | head -n 1)
[[ $who =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$ ]] || who="the other computer"
[ -z "$extra" ] || refuse "not allowed"
if [ "$game" = minecraft ] && [ "$verb" != games ]; then cd "$DIR" || refuse "no backups folder"; fi

case "$verb" in
  games)
    [ -z "$name" ] || refuse "not allowed"
    [ ! -d "$DIR" ] || echo minecraft
    for sock in "$sockets"/classypanel-*-copies.sock; do
      game=${sock##*/classypanel-} game=${game%-copies.sock}
      [ ! -S "$sock" ] || [[ ! $game =~ ^(zomboid|(minecraft|zomboid)([2-9]|[1-9][0-9]))$ ]] || echo "$game"
    done
    ;;
  newest)
    [ -z "$name" ] || refuse "not allowed"
    if [ "$game" != minecraft ]; then over_there newest || refuse "no checked backup yet"; exit; fi
    shopt -s nullglob
    best=
    for sum in server-*.tar.gz.sha256; do  # names sort by date
      [ -s "$sum" ] && [ -f "${sum%.sha256}" ] && best=${sum%.sha256}
    done
    [ -n "$best" ] || refuse "no checked backup yet"
    echo "$best $(stat -c %s "$best") $(cut -d' ' -f1 "$best.sha256")"
    ;;
  get)
    [[ $name =~ $name_ok ]] && [ -z "$count" ] || refuse "no such backup"
    if [ "$game" != minecraft ]; then over_there "get $name" || refuse "no such backup"; exit; fi
    [ -s "$name.sha256" ] && [ -f "$name" ] || refuse "no such backup"
    exec nice -n 10 cat -- "$name"
    ;;
  done)
    [[ $name =~ $name_ok && $count =~ ^[0-9]{1,3}$ ]] || refuse "not allowed"
    logger -t $tag "OK: $who has a verified copy of $name ($count kept)"
    ;;
  failed)
    logger -t $tag "ERROR: $who could not make or verify a copy. See log.txt there."
    ;;
  *) refuse "not allowed" ;;
esac
