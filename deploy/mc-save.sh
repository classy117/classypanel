#!/bin/bash
# Warn anyone still on, say goodbye, then save the whole world, before systemd stops Minecraft.
# Runs as the minecraft user, from minecraft.service.d/classypanel-save.conf
[ -n "${MAINPID:-}" ] || exit 0  # the server has already exited, so there is nothing to save
[ -n "${MC_BASE:-}" ] || [ ! -r /opt/classypanel/minecraft.env ] || . /opt/classypanel/minecraft.env  # where things are on this computer
BASE=${MC_BASE:-/opt/minecraft}
export MCRCON_HOST=127.0.0.1 MCRCON_PORT=${MC_RCON_PORT:-25575}
MCRCON_PASS=$(cat "$BASE/tools/rcon.pass") || exit 1
export MCRCON_PASS
# The panel leaves the reason here. Without a recent one, it was stopped some other way.
notice=${NOTICE_FILE:-/run/classypanel-notice/notice}
text="The server is closing. Try again in a few minutes."
# One from before this server was even started was about an earlier stop.
age=$(($(date +%s) - $(stat -c %Y "$notice" 2>/dev/null || echo 0)))
running=$(ps -o etimes= -p "$MAINPID" 2>/dev/null)
if [ "$age" -lt 1800 ] && [ "$age" -le "${running:-1800}" ]; then
  text=$(head -c 600 "$notice" | tr -d '\000-\037')
fi
what="The server closes"
more="The world is saved first."
if [ "$text" != "The server is closing. Try again in a few minutes." ]; then more=$text; fi
case "$text" in *"going back to an earlier backup"*)
  what="The server goes back to an earlier backup"
  more="What you do from now on won't be kept.";;
esac
jobs=$(timeout 3 systemctl list-jobs --no-legend 2>/dev/null)
if [[ $jobs =~ "${MC_UNIT:-minecraft.service}"\ +restart ]]; then
  what="The server restarts"
  if [ "$text" = "The server is closing. Try again in a few minutes." ]; then text="The server is restarting. Try again in a minute."; fi
fi
case "$jobs" in
  *reboot.target*) machine=restarting;;
  *poweroff.target*|*halt.target*) machine="shutting down";;
  *) machine=;;
esac
if [ -n "$machine" ]; then
  what="The server closes"
  more="The computer it runs on is $machine, and the world is saved first."
  text="The computer the server runs on is $machine. Try again in a few minutes."
fi
# The panel counts down itself, and then leaves "warned". Any other stop (SSH, a restore, a reboot) gets its countdown
# here, but only if someone is online. systemd allows two minutes for this whole script.
tell="$(dirname "$0")/mc-tell.sh"
if [ -z "$(find "$(dirname "$notice")/warned" -mmin -1 2>/dev/null)" ] && bash "$tell" "$what in 30 seconds. $more"; then
  sleep 20
  bash "$tell" "$what in 10 seconds."
  sleep 5
  bash "$tell" "$what in 5 seconds."
  sleep 5
fi
timeout 5 "$BASE/tools/mcrcon/mcrcon" "kick @a $text" >/dev/null 2>&1
if timeout 60 "$BASE/tools/mcrcon/mcrcon" "save-all flush" >/dev/null 2>&1; then
  echo "World saved. Stopping now."
else
  echo "ERROR: could not confirm a save before stopping. Minecraft's own save on exit still applies."
  exit 1
fi
