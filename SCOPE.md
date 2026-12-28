<p align="center"><img src="brand/banner.svg" alt="classypanel" width="480"></p>

# the first public version

The goal: someone with a spare Linux computer runs one command, opens a page, and has a Minecraft or Project Zomboid server
they can run from their PC and their phone, with backups they can trust.

## what's in

- **Hosts:** Ubuntu and Debian with systemd. One computer, one or more game servers on it.
- **Minecraft: Java Edition:** vanilla, Fabric and Paper. The server files come from Mojang, Fabric and Paper
  on the user's own machine. classypanel ships none of them.
- **Project Zomboid:** build 42, on the same pages as Minecraft: players, mods and maps from the Steam Workshop, settings, saves and
  backups. A new panel builds the server from its zomboid tab (since 1.52.0). Complete, played on and tested since 2.0.0.
- **People:** one owner, plus helpers with a role: moderator (chat, players, start and restart) or viewer
  (since 1.26.0). They join from anywhere with one link and a passkey, once the owner says yes to that with an invite (since 1.34.0).
- **First visit:** install.sh offers Tailscale and ends with an address and a one-time code, no SSH tunnel (since 1.33.0).
- **Install:** one command that installs classypanel and either builds a new server or adopts an existing one.
  Then a first-run page: owner account, server type and version, memory, backup times. Building a new Fabric or
  vanilla server works from 1.25.25, and from the first page since 1.25.28. Paper, with plugins, since 1.28.0. Adopting a server that's already there, since 1.30.0. The owner claims the panel with a
  one-time code (1.25.27), and backup times are picked on the page since 1.25.29.
- **Updates:** signed releases from GitHub, checked file by file before they go in, from the settings page (since 1.31.0).
- **Reaching it:** nothing is opened to the internet by default. Tailscale first, set up with one script, and a
  phone paired by scanning a code (since 1.32.0). Cloudflare Tunnel as a guide for people who have a domain.
- **Backup copies:** up to ten other computers, Windows, Mac or Linux, keep their own checked copies. Each is
  added from the panel with a key of its own (since 1.29.0).
- **Apps:** the web app, installable on phones and computers, and an app for Windows 10 and 11, downloaded from GitHub. It opens panels, it doesn't run servers.

## what waits

- Docker, and running the servers on Windows or a Mac.
- NeoForge, Forge and Bedrock servers.
- The iPhone app. The web app does the same on a phone.
- A hosted relay, hosting, or anything that costs users money.

## rules that stay

- No "Minecraft" in the name or icon, and no Mojang art or lettering. Pages that mention Minecraft carry:
  NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
- Command and name lists for the console are made on each user's machine from their own server, not shipped.
- No game art, from either game. What needs it is drawn on the owner's own computer, from the owner's own copy.
- If the panel breaks, the servers keep running.
- A restore never happens without a checked backup, and never on a world with no copy.
- Support is best-effort, through GitHub Issues and Discussions.

<br>

<p align="center"><sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.<br>Project Zomboid is made by The Indie Stone, who have nothing to do with classypanel.</sub></p>
