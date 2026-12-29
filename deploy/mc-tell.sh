#!/bin/bash
# Say something to everyone in the game, as a chat message from a red [Server]:
#   mc-tell.sh "The world is being backed up."
# Runs as the minecraft user. Exits with 1 if nobody is online to read it.
# Minecraft doesn't log these, so they go to: journalctl -t mc-tell
[ -n "${MC_BASE:-}" ] || [ ! -r /opt/classypanel/minecraft.env ] || . /opt/classypanel/minecraft.env  # where things are on this computer
BASE=${MC_BASE:-/opt/minecraft}
export MCRCON_HOST=127.0.0.1 MCRCON_PORT=${MC_RCON_PORT:-25575}
MCRCON_PASS=$(cat "$BASE/tools/rcon.pass") || exit 1
export MCRCON_PASS
here=$(timeout 3 "$BASE/tools/mcrcon/mcrcon" "list" 2>/dev/null)
[[ $here =~ There\ are\ ([0-9]+) ]] && [ "${BASH_REMATCH[1]}" -gt 0 ] || exit 1
text=${1//\\/}
text=${text//\"/\'}
timeout 3 "$BASE/tools/mcrcon/mcrcon" "tellraw @a [{\"text\":\"[Server]\",\"color\":\"red\"},{\"text\":\" $text\",\"color\":\"white\"}]" >/dev/null 2>&1 || exit 1
logger -t "mc-tell${MC_TAG:-}" -- "[Server] $text"
exit 0
