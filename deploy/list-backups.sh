#!/bin/bash
# Print "name size" for each backup that passed its check (it has a .sha256 file).
# Backups in the second folder were set aside before an upgrade, and print as "kept/name size".
shopt -s nullglob
before=
for folder in "$@"; do
  for sum in "$folder"/server-*.tar.gz.sha256; do
    file=${sum%.sha256}
    [ -s "$sum" ] && [ -f "$file" ] && echo "$before${file##*/} $(stat -c %s "$file")"
  done
  before=kept/
done
exit 0
