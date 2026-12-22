#!/bin/bash
# The only thing a backup copy key can run (see copies.sh). It runs as the minecraft user and can list the newest
# checked backup, send a checked backup, and report the result. Which computer is asking comes from its key's name.
[ -n "${MC_BASE:-}" ] || [ ! -r /opt/classypanel/minecraft.env ] || . /opt/classypanel/minecraft.env  # where things are on this computer
DIR=${MC_BASE:-/opt/minecraft}/backups
name_ok='^server-[0-9]{4}(-[0-9]{2}){4}\.tar\.gz$'
read -r verb name count extra <<<"${SSH_ORIGINAL_COMMAND:-}"
refuse() { echo "$1" >&2; exit 1; }
# sshd says which key signed in (ExposeAuthInfo). Its name is at the end of its line in the keys file.
who=$(awk 'NR == 1 && $1 == "publickey" {print $3}' "${SSH_USER_AUTH:-/dev/null}" 2>/dev/null)
who=$( [ -n "$who" ] && awk -v b="$who" '$3 == b {print $4}' "${COPIES_KEYS:-/etc/ssh/classypanel-backup-key}" 2>/dev/null | head -n 1)
[[ $who =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$ ]] || who="the other computer"
[ -z "$extra" ] || refuse "not allowed"
cd "$DIR" || refuse "no backups folder"

case "$verb" in
  newest)
    shopt -s nullglob
    best=
    for sum in server-*.tar.gz.sha256; do  # names sort by date
      [ -s "$sum" ] && [ -f "${sum%.sha256}" ] && best=${sum%.sha256}
    done
    [ -n "$best" ] || refuse "no checked backup yet"
    echo "$best $(stat -c %s "$best") $(cut -d' ' -f1 "$best.sha256")"
    ;;
  get)
    [[ $name =~ $name_ok ]] && [ -s "$name.sha256" ] && [ -f "$name" ] || refuse "no such backup"
    exec nice -n 10 cat -- "$name"
    ;;
  done)
    [[ $name =~ $name_ok && $count =~ ^[0-9]{1,3}$ ]] || refuse "not allowed"
    logger -t mc-offsite "OK: $who has a verified copy of $name ($count kept)"
    ;;
  failed)
    logger -t mc-offsite "ERROR: $who could not make or verify a copy. See log.txt there."
    ;;
  *) refuse "not allowed" ;;
esac
