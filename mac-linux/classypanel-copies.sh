#!/bin/bash
# Keeps copies of a classypanel server's newest checked backup on this Mac or Linux computer. No sudo needed.
#   bash classypanel-copies.sh            set it up: a key that can only download backups, and a daily run
#   bash classypanel-copies.sh copy       make a copy now (the daily run does this)
#   bash classypanel-copies.sh remove     stop the daily run. The copies and this folder stay.
#
# It keeps three copies of different ages, each in its own folder: daily (the newest), weekly (replaced by the daily
# copy once that is 7 days old) and monthly (replaced by the outgoing weekly copy once that is 30 days old). An old copy
# is deleted only after a new one has been downloaded and matches the server's SHA-256, and a copy is checked again
# before it moves up, and once a week. Files outside those three folders are never touched.
#
# With more than one server there, each has its own copies: the first Minecraft server's are right in the folder, Zomboid's in "zomboid",
# and another one's in a folder like "minecraft2".
#
# Its own files are in ~/.classypanel-copies: settings, the key, and log.txt, which says what each run did.
# Get this script from the panel (settings, backups), so the server's address is filled in.
set -uo pipefail
APP="$HOME/.classypanel-copies"
GAME=''
SERVER_DEFAULT='@SERVER@'  # the panel fills these in when you download it
USER_DEFAULT='@USER@'
NAME_PATTERN='^server-[0-9]{4}(-[0-9]{2}){4}\.tar\.gz$'
WEEKLY_DAYS=7 MONTHLY_DAYS=30
RESERVE=${COPIES_RESERVE:-5368709120}  # free space to leave on this computer, in bytes
LABEL=net.classypanel.copies

say() { local line; line="$(date '+%Y-%m-%d %H:%M:%S')  ${GAME:+${GAME# }: }$*"; echo "$line" >> "$APP/log.txt"; echo "$line"; }
fail() { say "ERROR: $*"; [ -n "${SERVER:-}" ] && server failed$GAME >/dev/null 2>&1; exit 1; }
hash_of() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
size_of() { wc -c < "$1" | tr -d ' '; }
# The time in a backup's name, as seconds. date reads it differently on a Mac and on Linux.
when() {
  local stamp=${1:7:16}
  date -j -f '%Y-%m-%d-%H-%M' "$stamp" +%s 2>/dev/null || date -d "${stamp:0:10} ${stamp:11:2}:${stamp:14:2}" +%s
}
load() {
  [ -r "$APP/settings" ] || { echo "Not set up yet. Run: bash $0"; exit 1; }
  # shellcheck disable=SC1091
  . "$APP/settings"
}
save() { printf 'SERVER=%q\nSERVER_USER=%q\nFOLDER=%q\nNAME=%q\n' "$SERVER" "$SERVER_USER" "$FOLDER" "$NAME" > "$APP/settings"; }
# One command on the server. The key can only do these: games, newest, get NAME, done NAME COUNT, failed. A server's id can follow.
server() {
  ssh -n -i "$APP/key" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new \
    -o UserKnownHostsFile="$APP/known_hosts" -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 \
    "$SERVER_USER@$SERVER" "$*"
}
# The finished copies in one folder, newest first. Each has a .sha256 file beside it.
copies() {
  local f
  for f in "$FOLDER/$1"/server-*.tar.gz; do
    [ -f "$f" ] && [ -f "$f.sha256" ] && [[ $(basename "$f") =~ $NAME_PATTERN ]] && echo "$f"
  done | sort -r
}
newest() { copies "$1" | head -n 1; }
# Compare a saved copy with its fingerprint. A damaged one is set aside, so it is never moved up.
check() {
  [ "$(hash_of "$1")" = "$(tr -d ' \r\n' < "$1.sha256")" ] && return 0
  say "DAMAGED: $(basename "$1") in $(basename "$(dirname "$1")") no longer matches. It was renamed to .damaged"
  mv -f "$1" "$1.damaged"; rm -f "$1.sha256"
  return 1
}
move_up() {
  mv -f "$1" "$FOLDER/$2/" && mv -f "$1.sha256" "$FOLDER/$2/"
  say "$(basename "$1") is now the $2 copy"
}

# Every server that computer has backups of. A server from before 1.51.0 doesn't know the question, and only has Minecraft's.
copy() {
  load
  local games game bad=0
  games=$(server games 2>/dev/null) || games=minecraft
  for game in ${games:-minecraft}; do
    case "$game" in
      minecraft) (copy_game "" "$games") || bad=1 ;;
      daily | weekly | monthly) ;;
      *) [[ ! $game =~ ^[a-z]{1,20}[0-9]{0,2}$ ]] || (FOLDER="$FOLDER/$game"; copy_game " $game" "$games") || bad=1 ;;
    esac
  done
  return $bad
}
copy_game() {
  GAME=$1  # what goes after a command, so the server knows which game it's about
  local slot f damaged=0 recheck="$APP/last-recheck${1:+-${1# }}"
  for slot in daily weekly monthly; do mkdir -p "$FOLDER/$slot" || fail "can't make $FOLDER/$slot"; done
  # Once a week, read every saved copy again to be sure it is still good.
  if [ -z "$(find "$recheck" -mtime -7 2>/dev/null)" ]; then
    for slot in daily weekly monthly; do
      while IFS= read -r f; do check "$f" || damaged=$((damaged + 1)); done < <(copies "$slot")
    done
    touch "$recheck"
    say "Rechecked the saved copies. Damaged: $damaged"
  fi

  local reply name size hash
  if ! reply=$(server newest$GAME 2>&1); then
    # With two games, one that was never played has nothing to copy.
    [[ $reply == *"no checked backup yet"* && $2 == *$'\n'* ]] && { say "There's no backup yet"; return 0; }
    fail "the server said: $reply"
  fi
  read -r name size hash <<<"$reply"
  [[ $name =~ $NAME_PATTERN && $size =~ ^[0-9]+$ && $hash =~ ^[0-9a-f]{64}$ ]] || fail "the server sent something unexpected"
  local target="$FOLDER/daily/$name"
  if [ -f "$target.sha256" ]; then
    say "Already have the newest backup, $name"
  else
    local free; free=$(df -Pk "$FOLDER" | awk 'NR == 2 {print $4 * 1024}')
    [ "$free" -ge $((size + RESERVE)) ] || fail "not enough free space on this computer"
    local part="$FOLDER/download.part" good=no try
    for try in 1 2 3; do
      say "Downloading $name, try $try"
      server get "$name$GAME" > "$part"
      [ "$(size_of "$part")" = "$size" ] && [ "$(hash_of "$part")" = "$hash" ] && { good=yes; break; }
      say "The download did not match the original."
    done
    [ "$good" = yes ] || { rm -f "$part"; fail "three downloads in a row did not match"; }

    # The new backup is safely here. Now move the older copies up, if it is time.
    local daily weekly monthly now
    daily=$(newest daily) weekly=$(newest weekly) monthly=$(newest monthly) now=$(when "$name")
    if [ -n "$daily" ] && { [ -z "$weekly" ] || [ $(( (now - $(when "$(basename "$weekly")")) / 86400 )) -ge $WEEKLY_DAYS ]; } && check "$daily"; then
      if [ -n "$weekly" ] && { [ -z "$monthly" ] || [ $(( (now - $(when "$(basename "$monthly")")) / 86400 )) -ge $MONTHLY_DAYS ]; } && check "$weekly"; then
        move_up "$weekly" monthly
      fi
      move_up "$daily" weekly
    fi
    mv -f "$part" "$target" && echo "$hash" > "$target.sha256"
    say "OK: $name is copied and matches the original"
  fi

  # Everything is in place, so each folder only needs its newest copy.
  local count=0
  for slot in daily weekly monthly; do
    while IFS= read -r f; do rm -f "$f" "$f.sha256"; say "Removed $(basename "$f") from $slot"; done < <(copies "$slot" | tail -n +2)
    rm -f "$FOLDER/$slot"/server-*.tar.gz.damaged
    count=$((count + $(copies "$slot" | wc -l)))
  done
  server done "$name" "$count$GAME" >/dev/null || say "The copy is fine, but the server didn't hear about it. It will next time."
}

# Twice a day, in case this computer is off or asleep at the first. The second does nothing if the copy is made.
schedule() {
  local me="$APP/classypanel-copies.sh"
  if [ "$(uname)" = Darwin ]; then
    local plist="$HOME/Library/LaunchAgents/$LABEL.plist"
    mkdir -p "$HOME/Library/LaunchAgents"
    cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$me</string><string>copy</string></array>
  <key>StartCalendarInterval</key><array>
    <dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>30</integer></dict>
    <dict><key>Hour</key><integer>18</integer><key>Minute</key><integer>30</integer></dict>
  </array>
  <key>LowPriorityIO</key><true/>
</dict></plist>
PLIST
    launchctl unload "$plist" 2>/dev/null; launchctl load "$plist"
    echo "A Mac runs it at 12:30 and 6:30 PM, or when it wakes up if it was asleep then."
  elif systemctl --user show-environment >/dev/null 2>&1; then
    local units="$HOME/.config/systemd/user"
    mkdir -p "$units"
    printf '%s\n' "[Unit]" "Description=Copy the newest classypanel backup to this computer" "" "[Service]" "Type=oneshot" \
      "ExecStart=/bin/bash $me copy" "Nice=10" > "$units/classypanel-copies.service"
    printf '%s\n' "[Unit]" "Description=Copy the newest classypanel backup twice a day" "" "[Timer]" "OnCalendar=*-*-* 12,18:30:00" \
      "Persistent=true" "" "[Install]" "WantedBy=timers.target" > "$units/classypanel-copies.timer"
    systemctl --user daemon-reload && systemctl --user enable --now classypanel-copies.timer
    echo "It runs at 12:30 and 6:30 PM, or as soon as this computer is on again if it was off then."
    echo "It only runs while you're signed in. To run it when you're not: sudo loginctl enable-linger $USER"
  else
    ( crontab -l 2>/dev/null | grep -v "$LABEL"; echo "30 12,18 * * * /bin/bash $me copy >/dev/null 2>&1 # $LABEL" ) | crontab -
    echo "cron runs it at 12:30 and 6:30 PM. If this computer is off then, it waits for the next time."
  fi
}

unschedule() {
  if [ "$(uname)" = Darwin ]; then
    launchctl unload "$HOME/Library/LaunchAgents/$LABEL.plist" 2>/dev/null; rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
  else
    systemctl --user disable --now classypanel-copies.timer 2>/dev/null
    rm -f "$HOME/.config/systemd/user/classypanel-copies."{service,timer}
    crontab -l 2>/dev/null | grep -q "$LABEL" && crontab -l | grep -v "$LABEL" | crontab -
  fi
  echo "The daily copy is off. The copies stay in their folder, and $APP stays too: delete them by hand if you like."
}

setup() {
  command -v ssh >/dev/null && command -v ssh-keygen >/dev/null || { echo "ssh is missing. On Linux: sudo apt install openssh-client"; exit 1; }
  mkdir -p "$APP" && chmod 700 "$APP"
  cp -f "$0" "$APP/classypanel-copies.sh"
  if [ ! -r "$APP/settings" ]; then
    local address="" folder name user=minecraft default=""
    [[ $SERVER_DEFAULT =~ ^[A-Za-z0-9.:-]+$ ]] && default=$SERVER_DEFAULT
    [[ $USER_DEFAULT =~ ^[a-z_][a-z0-9_-]*$ ]] && user=$USER_DEFAULT
    address=$default
    while [ -z "$address" ]; do
      read -r -p "The address of the computer running classypanel, like 192.168.1.20: " address </dev/tty
    done
    read -r -p "Where should the copies go? [$HOME/classypanel-backups] " folder </dev/tty
    folder=${folder:-$HOME/classypanel-backups}
    name=$(hostname -s 2>/dev/null || hostname); name=$(tr -c 'A-Za-z0-9._\n-' '-' <<<"$name" | sed 's/^[^A-Za-z0-9]*//' | cut -c1-30)
    SERVER=$address SERVER_USER=$user FOLDER=$folder NAME=${name:-my-computer}
    save
  fi
  load
  [ -f "$APP/key" ] || ssh-keygen -q -t ed25519 -N "" -C "$NAME" -f "$APP/key"
  echo
  echo "Looking for the computer running classypanel, at $SERVER..."
  local said other told=""
  until said=$(server games 2>&1); do
    echo
    if [[ $said == *"Permission denied"* ]]; then
      if [ -n "$told" ]; then echo "The panel hasn't let this computer in yet. Paste this line there and press add:"
      else echo "Found it. Now go back to the panel, to \"add a computer\", and paste this line there:"; fi
      echo
      echo "  $(cat "$APP/key.pub")"
      echo
      read -r -p "Pressed add there? Then press Enter here " _ </dev/tty
      told=yes
    else
      echo "This computer can't reach it. It has to be on the same network as that computer, or on the same Tailscale."
      echo "(ssh said: $said)"
      read -r -p "Press Enter to try $SERVER again, or type another address: " other </dev/tty
      if [ -n "$other" ]; then SERVER=$other; save; fi
    fi
  done
  echo "This computer can download the backups."
  schedule
  echo "Making the first copy now. This can take a few minutes."
  if (copy); then
    echo; echo "All set. Copies are in the daily, weekly and monthly folders in $FOLDER."
    echo "The weekly and monthly folders fill up over the next week or so."
  else
    echo "The first copy didn't work. What went wrong is above, and in $APP/log.txt."; exit 1
  fi
}

case "${1:-setup}" in
  setup) setup ;;
  copy) copy ;;
  remove) unschedule ;;
  *) echo "bash $0 [setup|copy|remove]"; exit 1 ;;
esac
