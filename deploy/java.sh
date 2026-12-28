#!/bin/bash
# Installs another Java next to the one that's here, for a world or a mod that needs it. classypanel-java@.service runs this as root,
# started from the panel when someone picks one. Nothing that's running is stopped, and the Java that's here stays the usual one.
#   By hand: sudo /opt/classypanel/java.sh 21
#   To take it away again: sudo apt remove openjdk-21-jre-headless
# What it did: journalctl -t classypanel-java
set -euo pipefail
case ${1:-} in 8|11|17|21|25) ;; *) echo "ERROR: which Java? 8, 11, 17, 21 or 25"; exit 1 ;; esac
package=openjdk-$1-jre-headless
if ls /usr/lib/jvm/java-"$1"-openjdk*/bin/java >/dev/null 2>&1; then echo "OK: Java $1 is already here"; exit 0; fi
command -v apt-get >/dev/null || { echo "ERROR: this computer has no apt, so install Java $1 by hand"; exit 1; }
usual=$(readlink -f /etc/alternatives/java 2>/dev/null || true)
# "l" only lists what could be restarted: installing Java must never restart a game.
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
apt-get -q -o DPkg::Lock::Timeout=300 update || echo "NOTE: the list of packages couldn't be refreshed. Trying with the one that's here."
apt-get -o DPkg::Lock::Timeout=300 install -y -q --no-install-recommends --no-upgrade "$package"
if [ -n "$usual" ] && [ "$(readlink -f /etc/alternatives/java)" != "$usual" ]; then update-alternatives --set java "$usual" || true; fi
ls /usr/lib/jvm/java-"$1"-openjdk*/bin/java >/dev/null 2>&1 || { echo "ERROR: Java $1 didn't install"; exit 1; }
echo "OK: Java $1 is installed"
