<p align="center"><img src="brand/banner.svg" alt="classypanel" width="640"></p>

<p align="center">your game servers, from your pc and your phone. a self-hosted panel for minecraft and project zomboid, with backups you can trust.</p>

<p align="center"><b><a href="#1-put-the-panel-on-your-server">install the panel</a></b> &nbsp;·&nbsp; <b><a href="https://classy117.github.io/classypanel/">get the windows app</a></b> &nbsp;·&nbsp; <a href="BETA.md">step-by-step guide</a> &nbsp;·&nbsp; <a href="#if-something-goes-wrong">help</a></p>

<br>

<p align="center"><a href="https://classy117.github.io/classypanel/demo/"><img src="brand/screens/clip.gif" alt="a short look at the panel on a computer and a phone: the console, a command, and the backups" width="800"></a></p>

<p align="center"><b><a href="https://classy117.github.io/classypanel/demo/">try it in your browser</a></b>, with made-up servers. nothing to install.</p>

> **I'm looking for the first 5 people to try this.** Do you run a Minecraft or Project Zomboid server for friends, or want to? Put classypanel on
> a spare PC or a virtual machine, and [tell me what was confusing or broken](https://github.com/classy117/classypanel/issues/new/choose). Small things count too.

<br>

## get started

classypanel is a free control panel for your own Minecraft or Project Zomboid server. You start it, see who's online, back it up and add mods with
buttons, instead of typing commands and editing files.

| you want to | what to do |
| --- | --- |
| **run your own server** | put the panel on a Linux computer that stays on: start with step 1. New to this? The [guide](BETA.md) explains every step, from an empty computer to friends playing on it. |
| **help run a friend's server** | ask them for an invite link and open it. There's nothing to set up: [your three steps](https://classy117.github.io/classypanel/#invited). |
| **play on a friend's server** | you don't need classypanel. Ask them for the server's address, and type it in the game. |
| **just look around** | [the demo](https://classy117.github.io/classypanel/demo/), with made-up servers. |

### 1. put the panel on your server

On a computer with **Ubuntu 24.04 or newer, or Debian 12 or newer**, **4 GB of memory** and **10 GB free**, paste this line in a terminal:

```
curl -fsSL https://classy117.github.io/classypanel/get.sh | bash
```

<details><summary>What does that line do, and how do I do it by hand?</summary>

It runs [this short script](site/get.sh). That gets classypanel's newest release, checks that it's signed and that no file was changed, and
installs it. "curl not found"? `sudo apt install -y curl` first. By hand, so you can read everything before it runs:

```
sudo apt update && sudo apt install -y git
git clone https://github.com/classy117/classypanel.git ~/classypanel
bash ~/classypanel/site/get.sh
```

</details>

- It offers to set up **Tailscale**, which is free for personal use. Press Enter for yes, and sign in with the link it shows. Then your own devices can
  open the panel from anywhere, and nothing is opened to the internet.
- It ends with **the panel's address** and **a one-time code**. Put [Tailscale](https://tailscale.com/download) on your own computer
  too, with the same account, and go to that address. Type the code and choose your password.
- The Minecraft tab then **builds your server**: pick the version, mods, plugins or neither, and the memory. Already have a server?
  [Bring it in](BETA.md#4-build-your-server). The panel uses a copy, and yours stays as it was.
- For Project Zomboid, **the zomboid tab does the same**: pick the memory, and it gets the server from Steam.

### 2. open it on your pc and your phone

- **Windows app:** [download it](https://classy117.github.io/classypanel/), run the installer, and paste your panel's address in it. It has your
  panels in a window of their own, and tells you when something is wrong. Windows warns about it, because the app isn't signed: press
  "More info", then "Run anyway".
- **Phone:** put the Tailscale app on it, with the same account. In the panel's settings, open "your devices and sign-in", press "show a code" and scan it with the
  phone's camera. On an iPhone, "share", then "add to home screen" makes it an app.
  It can open [your other pcs and friends' panels](DETAILS.md#more-pcs-in-one-phone-app) too.
- **Anything else:** any browser works, on a Mac and on Linux too.

### 3. let friends in

- **To play:** add their names to the whitelist on the players page (a new server lets nobody in until you do), and give them your address. Most home routers block everyone outside, and "invite friends" on that page helps you past yours.
  [How to do that](BETA.md#5-let-your-friends-play).
- **To help you run it:** in settings, open "who has access", and invite them as a moderator or a viewer. The first time, it asks if it may open an
  address on the internet for them. Say yes, and you get a link to send. Neither gets into your computer: a viewer only looks, and a moderator can chat, look after players, and start or restart the server. They open the link, and have an account of their own. That part is new, so
  [tell me](https://github.com/classy117/classypanel/issues/new/choose) if it gives trouble.

## what it does

- **Overview:** start, stop and restart with a countdown for players, how it runs (performance, players, memory and disk, now and over the last 24 hours), and the console with search and chat.
- **Backups:** made at the times you pick and checked before they count. Restore or download one, and keep copies on up to ten other computers.
- **Mods, plugins and datapacks:** search Modrinth and add them from the page, along with what they need, and edit their settings files. Mod changes are tried on a copy of your world first, after a backup. If the server doesn't come back, the old ones do.
- **Players:** kick, ban and the whitelist, and a page for each player with time played and visits.
- **Your say in it:** every setting and rule without editing files, several servers of one game, several worlds or saves on each, restarts on a schedule when nobody is online, and two-step sign-in.
- **Updates:** new versions show up in settings and go in with one press. They're signed and checked, and your games keep running.

It's made of systemd and small scripts, so if the panel breaks, the servers keep running. It's in beta: Minecraft can be vanilla, Fabric, NeoForge or
Paper, and [SCOPE.md](SCOPE.md) says what's in and what waits.

classypanel is built with [Claude](https://claude.com/claude-code), which writes the code, and it runs my own servers.

## if something goes wrong

Your server keeps running without the panel. On the server, in a terminal:

| | |
| --- | --- |
| see what the panel said | `journalctl -u classypanel -n 50` |
| repair or update it (your settings stay) | `bash ~/classypanel/site/get.sh` |
| forgot the password | `sudo python3 /opt/classypanel/panel.py set-password` |
| take it out (worlds and backups stay) | `sudo bash ~/classypanel/uninstall.sh` |

Still stuck? [Report it](https://github.com/classy117/classypanel/issues/new/choose). Found a security problem? Please don't open an issue:
[SECURITY.md](SECURITY.md) says how to report it privately.

## more

[guide](BETA.md) &nbsp;·&nbsp; [how it works, in detail](DETAILS.md) &nbsp;·&nbsp; [security](SECURITY.md) &nbsp;·&nbsp; [what's in and what waits](SCOPE.md) &nbsp;·&nbsp; [design guide](DESIGN.md) &nbsp;·&nbsp; [api](API.md) &nbsp;·&nbsp; [patch notes](app/static/patch-notes.md)

## license

classypanel is free software under the GNU Affero General Public License, version 3 ([LICENSE](LICENSE)).
You can use it, change it and share it. If you share a changed copy, or let other people use a changed copy
over a network, you must offer them its source under the same license. The fonts keep their own license
([FONTS-LICENSE.txt](FONTS-LICENSE.txt)).

Copyright (C) 2026 [classy117](https://github.com/classy117).

## contributing

By sending a change, you agree that it is shared under the AGPL-3.0 and that classy117 may also offer it under
other terms, such as in a paid app. This keeps a store version of the apps possible.

<br>

<p align="center"><sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.<br>Project Zomboid is made by The Indie Stone, who have nothing to do with classypanel.</sub></p>
