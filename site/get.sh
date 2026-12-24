#!/bin/bash
# Installs or updates classypanel with one line, on a computer with Ubuntu or Debian:
#   curl -fsSL https://classy117.github.io/classypanel/get.sh | bash
#
# It does the same as the three lines in the guide: get git and python3-cryptography from apt, put classypanel's code in ~/classypanel (or get
# the newest there), and run its install.sh, which says what it adds. It asks for your password through sudo. It doesn't stop anything that's running.
# Everything is in one function, so half a download does nothing.
set -euo pipefail

get_classypanel() {
  local folder="$HOME/classypanel" from=https://github.com/classy117/classypanel.git sudo=(sudo) stop="Nothing was changed."
  [ "$(id -u)" != 0 ] || sudo=()
  command -v apt-get >/dev/null && [ -d /run/systemd/system ] || { echo "classypanel needs Ubuntu or Debian, with systemd. $stop"; return 1; }
  [ "${#sudo[@]}" = 0 ] || command -v sudo >/dev/null || { echo "This needs sudo. Run it as root, or install sudo first. $stop"; return 1; }
  if [ -e "$folder" ] && [ ! -d "$folder/.git" ]; then
    echo "There's something else in $folder already. Move it, and run this again. $stop"; return 1
  fi
  echo "Getting what classypanel needs. It may ask for your password."
  "${sudo[@]}" apt-get update -qq
  "${sudo[@]}" apt-get install -y -qq git python3-cryptography
  if [ -d "$folder" ]; then git -C "$folder" pull --ff-only; else git clone --quiet "$from" "$folder"; fi
  # The script itself comes in through the pipe, so the installer's questions have to come from the keyboard.
  if (: </dev/tty) 2>/dev/null; then "${sudo[@]}" bash "$folder/install.sh" </dev/tty; else "${sudo[@]}" bash "$folder/install.sh"; fi
}

get_classypanel
