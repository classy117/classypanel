#!/bin/bash
# Sends one checked backup to the panel, when the owner presses "download" (classypanel-download@.service runs it).
# It reads the backup's time, like 2026-12-18-12-00, and answers with its size on one line and then the file, or with
# "no". It only reads. The panel decides who may ask.
base=${MC_BASE:-/opt/minecraft}
read -r -t 10 when || exit 0
[[ $when =~ ^[0-9]{4}(-[0-9]{2}){4}$ ]] || { echo no; exit 0; }
for folder in "$base/backups" "$base/kept-backups"; do
  file=$folder/server-$when.tar.gz
  if [ -s "$file.sha256" ] && [ -f "$file" ]; then
    exec <"$file"  # held open, so the size stays right if a new backup takes this one's place meanwhile
    stat -L -c %s /dev/stdin
    exec cat
  fi
done
echo no
