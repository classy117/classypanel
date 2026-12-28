#!/bin/bash
# Installs or updates classypanel with one line, on a computer with Ubuntu or Debian:
#   curl -fsSL https://classy117.github.io/classypanel/get.sh | bash
#
# It gets git, ssh-keygen and python3-cryptography from apt, puts classypanel's code in ~/classypanel (or gets the newest there), and goes to the
# newest release. That has to be signed with the release key below, with exactly these files, or nothing is installed. Then it runs its
# install.sh, which says what it adds. It asks for your password through sudo. It doesn't stop anything that's running.
# Everything is in one function, so half a download does nothing.
set -euo pipefail

# The same key as in deploy/release-signers.
KEY='classypanel-release namespaces="classypanel-release" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILW3Q6ga9+KAeVOkW1frXjAynCBJsjJfh4xM29DfhwQ/'

# The newest release in this folder that's signed with the release key and holds exactly the files that were signed, like "v2.6.0".
signed_release() {
  local folder="$1" work="$2" tag version tree
  echo "$KEY" > "$work/key"
  while read -r tag; do
    [[ $tag =~ ^v([0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4})$ ]] || continue
    version="${BASH_REMATCH[1]}" tree=$(git -C "$folder" rev-parse --verify --quiet "refs/tags/$tag^{tree}") || continue
    git -C "$folder" cat-file tag "refs/tags/$tag" 2>/dev/null | sed -n '/^-----BEGIN SSH SIGNATURE-----$/,$p' > "$work/sig"
    if printf 'classypanel %s\ntree %s\n' "$version" "$tree" |
       ssh-keygen -Y verify -f "$work/key" -I classypanel-release -n classypanel-release -s "$work/sig" >/dev/null 2>&1; then
      echo "$tag"; return 0
    fi
  done < <(git -C "$folder" tag --list 'v*' --sort=-version:refname)
  return 1
}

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
  "${sudo[@]}" apt-get install -y -qq git openssh-client python3-cryptography
  if [ ! -d "$folder" ]; then git clone --quiet "$from" "$folder"; fi
  git -C "$folder" fetch --quiet --tags "$from" main
  # Changes someone made here themselves aren't thrown away.
  if ! git -C "$folder" diff --quiet HEAD || ! git -C "$folder" merge-base --is-ancestor HEAD FETCH_HEAD; then
    echo "The code in $folder has changes of its own. Move that folder, and run this again. $stop"; return 1
  fi
  local work release
  work=$(mktemp -d)
  release=$(signed_release "$folder" "$work") || release=""
  rm -rf "$work"
  [ -n "$release" ] || { echo "There's no release here with the right signature, so it isn't safe to install. $stop"
    echo "Please report it: https://github.com/classy117/classypanel/security/advisories/new"; return 1; }
  git -C "$folder" checkout --quiet -B main "refs/tags/$release"
  echo "classypanel ${release#v}: the signature is right."
  # The script itself comes in through the pipe, so the installer's questions have to come from the keyboard.
  if (: </dev/tty) 2>/dev/null; then "${sudo[@]}" bash "$folder/install.sh" </dev/tty; else "${sudo[@]}" bash "$folder/install.sh"; fi
}

get_classypanel
