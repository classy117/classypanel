#!/bin/bash
# Let one more computer download backups, and do nothing else. The copy scripts print this line for you:
#   sudo /opt/classypanel/allow-copies.sh 'ssh-ed25519 AAAA... NAME'
# NAME is the end of the key line, which the copy scripts set to that computer's name. The same works on the panel's
# settings page, under "backup copies". It reloads the SSH server's settings. Open SSH sessions stay connected.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
[ -x /opt/classypanel/copies.sh ] || { echo "Run install.sh first."; exit 1; }
read -r kind blob name extra <<<"${1:-}"
name=${2:-${name:-}}
[ -n "$name" ] && [ "$name" != classypanel-backup ] || { echo "Give the computer a name too: allow-copies.sh 'KEY' NAME"; exit 1; }
exec /opt/classypanel/copies.sh add "$name" "$kind $blob"
