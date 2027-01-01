<p align="center"><img src="brand/banner.svg" alt="classypanel" width="480"></p>

# how it works

Every part in detail: what runs, where its files are, and how to do things by hand. You don't need any of this to use
classypanel. To put it on your computer, start with the [guide](https://classy117.github.io/classypanel/guide/).

| about | parts |
| --- | --- |
| **setting up** | [installing, opening and removing](#installing-opening-and-removing), [this computer's settings](#this-computers-settings), [versions](#versions), [updates of the panel](#updates-of-the-panel) |
| **getting in** | [reaching it from anywhere](#reaching-it-from-anywhere), [more pcs in one phone app](#more-pcs-in-one-phone-app), [the windows app](#the-windows-app), [passkeys](#passkeys), [two-step sign-in](#two-step-sign-in), [panel access](#panel-access), [friends from anywhere](#friends-from-anywhere), [security](#security) |
| **every day** | [suggestions in the console](#suggestions-in-the-console), [players](#players), [letting players in from anywhere](#letting-players-in-from-anywhere), [what players see](#what-players-see), [history](#history), [memory](#memory), [vibration](#vibration) |
| **backups** | [backups](#backups), [backup downloads](#backup-downloads), [restores](#restores), [copies on another computer](#copies-on-another-computer) |
| **the game** | [minecraft versions and modes](#minecraft-versions-and-modes), [files, mods, plugins and datapacks](#files-mods-plugins-and-datapacks), [mod updates](#mod-updates), [worlds](#worlds), [settings](#settings), [why it crashed](#why-it-crashed), [zomboid](#zomboid) |
| **building on it** | [adding a server, such as Zomboid](#adding-a-server-such-as-zomboid), [for other apps](#for-other-apps) |

## installing, opening and removing

- The line in the readme runs `site/get.sh`. It gets the code from GitHub into `~/classypanel`, looks for the newest release that's signed with
  the release key and holds exactly the files that were signed, goes to that one, and runs its `install.sh`. Code that isn't released yet is never
  installed that way. The key is in the script itself, so what you trust the first time is that script, from classypanel's own page.
- On a computer with no Minecraft server, `sudo bash install.sh` puts in only the panel. Its first page, after the setup
  code, builds the server: choose the version, Fabric or NeoForge for mods, Paper for plugins or vanilla, and memory, and agree to Mojang's EULA. It runs the same
  installer as below, as root through `classypanel-build.service`, and shows its progress. The zomboid tab does the same for
  [Project Zomboid](#zomboid). A new panel asks which of the two it's for. Later, the arrow after their names at the top hides, shows, renames and orders them. That only changes what you see: a hidden server keeps running if it's on. The × there takes a server that's off out of the list. Its files, worlds and backups stay, its planned backups go on, and "add" in the same menu brings it back.
- New Minecraft server and the panel from the terminal instead: `sudo bash deploy/minecraft/new-minecraft.sh`.
  It asks for the version, Fabric, NeoForge, Paper or neither, memory, and your yes to [Mojang's EULA](https://aka.ms/MinecraftEULA), and
  gets Java if it's missing. Every file from Mojang and Paper is checked against its fingerprint. It never touches a server that's there.
- Bring in a server you already have, wherever it is: stop it, then
  `sudo bash deploy/minecraft/new-minecraft.sh --adopt /home/you/my-server`. The panel runs a copy of it in
  `/opt/minecraft/server`, and the folder you had stays exactly as it was, so you can always go back.
  - It reads the version from the world's own `level.dat`, and whether it runs Fabric or NeoForge mods or Paper, Spigot or
    Purpur plugins (those become Paper, which runs them). Its world, settings, port, whitelist, ops, mods and plugins
    come along. The memory comes from its start script, if it has one.
  - It downloads checked files for that same version, turns on the console for the panel on this computer only,
    and gives it the panel's backups. A service that started the old copy at boot is turned off if you say yes.
  - Forge and Quilt servers aren't supported. Say `--version`, `--fabric`, `--neoforge`, `--paper` or `--plain` if
    it guesses wrong, and `--memory 6G` for the memory.
- Another Minecraft server next to the one you have: "add another server" in the menu behind the arrow after your servers' names, or
  `sudo bash deploy/minecraft/new-minecraft.sh --another`, which can also `--adopt` one. It gets a number, and everything of its own is called after
  that: `/opt/minecraft2`, the user `minecraft2`, `minecraft2.service`, its backups and their times, and its lines in the logs (`mc-backup-minecraft2`).
  - Its port is the first free one from 25566, so friends type it after the address, like `203.0.113.7:25566`. "invite friends" has it filled in. Its console
    port is the first free one from 25576, on this computer only.
  - The panel builds it as root through `classypanel-build@.service`, which checks the answers again. The first server isn't stopped or changed. If something goes
    wrong, what was made is taken away again.
  - To delete it: stop it, press the × next to it in that menu, then "delete it", and type its name. Its whole folder goes in the trash, `/opt/classypanel-trash`,
    with what its services were. "add another server" in the menu then has "put it back" and "empty the trash", which is for good. Until then its ports stay
    reserved, and it takes up as much of the disk as before. Its number is never used again, because other computers may still have copies of its backups in
    a folder called after it. Those copies stay. The first server of each game can't be deleted there, because the panel's own setup counts on it.
    `trash.py` does this as root, through `classypanel-trash@.service`. In the terminal: `sudo python3 -I /opt/classypanel/trash.py delete-minecraft2`,
    or `restore-minecraft2`, or `empty`. The same goes for another Zomboid server.
  - The page says how much memory fits while your other servers are on. With more than that, they take turns: it's built and stays off until you start it, and it
    doesn't start at boot.
  - Helpers don't see it until you [choose that](#panel-access). Its backups go to the computers that keep copies too, see [there](#copies-on-another-computer).
- Install or update the panel for a server you already have: `sudo bash install.sh`
- Remove: `sudo bash uninstall.sh`
- Open: on a new panel, `install.sh` offers to set up Tailscale and ends with the address. Without it, run `ssh -L 8090:127.0.0.1:8090 you@your-server` on your own computer, then go to http://localhost:8090
- Or from anywhere, on your own devices, through Tailscale: `sudo bash deploy/tailscale.sh`. Then "devices" on
  the settings page shows a code to scan, and the phone opens the panel signed in. See reaching it from anywhere below.
- Or, through a Cloudflare login, at an address you list in `hosts` (installable as an app). See security below.
- First sign-in: a new install prints a one-time setup code. The panel's first page asks for it, then for the owner's
  password, so nobody who finds the page first can claim it. Once a password is set, the code no longer works.
- Change the password (this signs every device out): under "sign-in" on the settings page. If you forgot it:
  `sudo python3 /opt/classypanel/panel.py set-password`. The one you set last counts.
- Panel log: `journalctl -u classypanel`
- Test: `python3 -m unittest discover tests` (uses fake servers, never the real one)
- Icon: `python3 icon.py capsule` (or `round`, `last-stroke`, `in-between`) draws the icon files again, then run `install.sh`.
- Logo animation for videos: `brand/logo-animation.svg`. `python3 brand/logo.py` makes it again from the styles in the panel, with a picture of its steps.
- Name animation for videos: `brand/name.html` plays it in a browser, `brand/letters.py` draws its letters, and `brand/name.py` saves it as MP4 (both say what they need).
- Banner at the top of the readme: `python3 brand/banner.py` draws `brand/banner.svg` again from the name animation's letters.
- Opening fast: fonts are served from here, and the page names its files by version so browsers keep them.
  `sw.js` also keeps the page itself on the device. Only "/" comes from there, so the Cloudflare login still works.
  The page itself is always checked, so an update shows up on the next open.
  Files and long answers go out packed (gzip). `panel.py` reads each file once, so restart it to see a change.

## this computer's settings

Nothing about one computer is written into the units or scripts. They say `@BASE@`, `@USER@` and so on, and
`install.sh` fills them in from `/etc/classypanel/servers.json`, through `deploy/render.py`:

| setting | in servers.json | if not set |
| --- | --- | --- |
| the Minecraft folder, with `server/`, `backups/` and `tools/` | `base` | `/opt/minecraft` |
| the user Minecraft runs as | `user` | `minecraft` |
| Minecraft's own systemd unit | `unit` | `minecraft.service` |
| the port players join on | `game_port` | `25565` |
| the console port, on 127.0.0.1 only | `rcon_port` | `25575` |
| the panel's port, on 127.0.0.1 only | `port`, at the top | `8090` |

The scripts read the same values from `/opt/classypanel/minecraft.env`, which `install.sh` also writes. A setting your
servers.json doesn't have yet comes from the one in `deploy/`. Change one, then run `install.sh` again.

## versions

`app/static/patch-notes.md` lists every version, newest first. The panel takes its version number from the top one and
shows the list at the bottom of the page, so each update needs an entry there. In 1.2.3, the last number goes up for
fixes, the middle one for something new, and the first for a milestone, like a second game server.

## updates of the panel

The settings page's "updates" offers each new release of classypanel from GitHub, and puts it in with one press.
It checks every 6 hours, or straight away with "check for updates". The games keep running.

- A release is a tag, like `v1.31.0`, signed with the release key. Its message holds the version and the git tree of
  its files. Before anything goes in, the signature is checked against `deploy/release-signers`, from the copy you
  have, and every file downloaded from GitHub against that tree. A tag nobody signed isn't offered, and a release that
  doesn't match is never unpacked. Only newer versions are offered.
- `classypanel-self-update.service` does it as root, with `deploy/self-update.sh`, which checks it all again itself
  instead of trusting the panel. Releases are kept in `/var/lib/classypanel/releases`, the newest two. By hand:
  `sudo /opt/classypanel/self-update.sh 1.31.0`. What happened: `journalctl -t classypanel-update`.
- Making a release: on a clean, pushed `main`, `bash deploy/release.sh`. It takes the version from the newest patch
  note, asks for the release key's password, and pushes the tag. The first time, `bash deploy/release.sh --new-key`
  makes the key in `~/.ssh/classypanel-release` and writes its public half to `deploy/release-signers`, to commit.
  Keep a list of what must never get out, such as your computers' names, one on each line in
  `~/.config/classypanel/private-names`, and nothing is released while a file or commit says any of them.
- It needs the repository to be public, since GitHub hides a private one.

## security

The panel listens on 127.0.0.1 only and runs as the `classypanel` user. A polkit rule lets that
user start, stop and restart `minecraft.service`, and start the backup and restore jobs. The owner, and the
moderators the owner gave the console, can run any Minecraft console command, so give that only to people you trust.

To reach it from away from home, put it behind a Cloudflare Tunnel with Cloudflare Access in front, letting only
your own email in, and list that address in `hosts` in servers.json. Turn on "Protect with Access" for the tunnel's
route, so the tunnel checks that login too. The panel itself refuses any address in `hosts` if the login is missing,
and any address not listed there at all. Sign-ins
last 30 days and are stored as fingerprints in `/var/lib/classypanel-sessions`.

Each game's console password is in the game's own folder. `classypanel-passwords.service` runs right before the panel starts, reads each
one as that game's user, and keeps a copy in `/run/classypanel-passwords`, which only root can open. systemd hands the panel that copy. So
nothing in a game's folder, like a mod, can make root read another file.

After five wrong passwords or codes there's a wait, from 30 seconds up to 15 minutes. Each device an account has signed in
on before (`known.json`) has a count of its own, and everyone else shares one that is forgotten after an hour without a
wrong try. So strangers can't keep you out on your own devices. On a new device you may have to wait, or pair it.

## reaching it from anywhere

`sudo bash deploy/tailscale.sh` puts the panel on [Tailscale](https://tailscale.com), free for personal use. Only
devices signed in to your own Tailscale account can reach it, and nothing is opened to the internet.

- It asks before it installs Tailscale, signs this computer in (open the link it shows), and shares the panel at
  `https://<this computer>.<your tailnet>.ts.net` with `tailscale serve`, never Funnel. Tailscale makes the HTTPS
  certificate. If your tailnet hasn't turned on MagicDNS and HTTPS yet, it says where.
- It writes that name into `tailnet_hosts` in servers.json and restarts the panel, which then answers on it. Minecraft
  keeps running. `sudo bash deploy/tailscale.sh --off` undoes it, and leaves Tailscale itself alone.
- **Pairing a phone:** put Tailscale on the phone and sign in. Then, on a page that's signed in, open "devices"
  in settings and press "show a code". Point the phone's camera at it, and it opens the panel signed in as the owner, ready
  to add to the home screen. A code works once, for ten minutes, and "cancel" takes it back. Only the owner makes them.
- Two-step sign-in shows its key as a code to scan too, on a computer.

### more pcs in one phone app

On a phone, the name at the top says which pc you're looking at, with a light (green is online, orange is connecting, red is offline).
Press it for a menu with the version, "sign out" of that pc, and "add another pc": the panel of another computer of yours, or one a
friend invited you to, by its address, an invite or a pairing link. Then you go from one to the other there, and rename, reorder or remove them. Both panels need version 2.8.0 or newer, and the phone has to be able to reach the other one by itself.

- The other panel loads from its own address, in a frame (`app/static/pcs.js`). The two pages can't read or press anything in each other,
  whoever runs them. They only tell each other things like "i'm online", and each checks who a message is from.
- A panel can only be shown by an app that's named in the address it's opened with, and it tells the browser so (`frame-ancestors`).
- You sign in there once, and that sign-in is kept apart by the browser and only works in that one app: its cookie is `Partitioned`,
  and the panel checks which app it was made in. A browser that can't keep such a cookie can't stay signed in, and the app says so.
- The list of pcs stays on the phone, without any passwords or keys. Removing one also signs the app out of it.
- A panel behind a Cloudflare login only opens in the browser, because that login page can't be shown inside another page.
- Notifications come from the panel the app belongs to. For another one, open it in the browser and put it on the home screen too.

## passkeys

The owner can sign in with a face, a fingerprint or a PIN instead of the password: "sign-in" on the settings page,
then "passkeys". It asks for your password once, and your phone or computer makes a key that never leaves it, or that it shares with your
other devices by itself, like an iPhone does. The panel only keeps the public half, in `/var/lib/classypanel-sessions/passkeys.json`.

- **Each belongs to one address**, because that's what stops a fake copy of the page from using it. If you open the panel at a Tailscale
  address and at a name of your own, add one at each. Where you have none, the sign-in page only asks for the password. An address that's a
  number, like `127.0.0.1`, can't have one. Behind Cloudflare Access, that login still comes first.
- **The password always keeps working**, as the backup. A passkey takes the place of the two-step code too, because the device checks that it's you.
- **Changing your password signs everyone out, but keeps your passkeys.** Remove the ones you don't know on the same page.
- **A lost phone:** remove its passkey in settings, and change your password so it's signed out as well. Can't get in?
  `sudo python3 /opt/classypanel/panel.py passkeys-off` removes all of the owner's.
- They don't work at [the friends' address](#friends-from-anywhere), where the owner can't sign in at all. Friends have their own there.
- It needs `python3-cryptography` on the server.

## two-step sign-in

Anyone can turn it on for their own account under "sign-in" on the settings page: put the key in an
authenticator app, then type the code it shows. From then on, signing in asks for a code after the password. Codes
change every 30 seconds and each works once. A lost phone: `sudo python3 /opt/classypanel/panel.py two-step-off` turns
it off for the owner, and a new invite code clears a helper's. The keys are in `/var/lib/classypanel-sessions/two-step.json`.

## panel access

The owner can let other people in: press "invite friends", then "to help run it". Everyone who has access is under "panel access" on the settings page, with "invite someone" too. The code and the files call them helpers. Add a name and a role, and the panel shows a
one-time invite: for a day if it's a moderator, a week if it's a viewer. It's a link that works [from anywhere](#friends-from-anywhere). For someone at your home or on your tailscale, it
can be a code instead: they press "i have an invite code" on the sign-in page, type it, and pick a name and a password. After that they sign in under "i'm not the owner", with that name.

The name is whatever you call them. They see it when they open the link, and can change it. From then on it's theirs: they can change it later under "sign-in" in the settings, and the owner can't. Until they've joined, you can still fix it with "change name" behind the ⋯. The newest name shows everywhere, also in
older lines of the history, which keep track of the person and not of the name. Whoever signs in with a password can use the name from before too, until someone else takes it. They choose a passkey or a password themselves, and you never see it.

- **moderator:** writes in the chat, kicks and bans players and undoes bans, changes the whitelist, and starts and restarts the server, with the usual countdown for
  players. They read the console and the game rules, and can't change the rules.
- **moderator with the full console:** a switch of its own for each of them. They can also type any command, which includes game rules and making operators, and stop the server: whoever has the
  console can do that anyway, and the button warns players first.
- **viewer:** sees the overview, console, players and history, and can't change anything.
- **only the owner:** files, mods, datapacks, versions, backups and restores, settings, notifications and who
  has access.

The same list is in the panel, where you pick the role, and later under "what they can do" behind the ⋯ next to their name. You change the role there too.

With more than one server, you choose which ones each person can see: with the invite, or later with "choose servers" behind the ⋯ next to their name. For
the others the panel answers as if they aren't there. If you never chose, they see the first server of each game. One that you add later stays out
of sight until you turn it on for them. Where a hidden server matters to them, like when there isn't enough memory left, it's only called "another server".

Helpers don't see players' internet addresses, which Minecraft writes in its log, nor passwords and keys that a game, a mod or a command
writes there. That goes for the answers in the full console too. Who signed in, invites, devices and the computers that keep copies are only in the owner's history.
The panel refuses everything a role may not do, not only the page. The history says who did what, like "Alex restarted the server", and the chat says who wrote a message as [Server].
Removing a helper, or giving them a new code, signs them out everywhere at once. Changing the owner's password signs
everyone out. Helpers are kept in `/var/lib/classypanel-sessions/helpers.json`, with only fingerprints of their passwords
and codes. Behind Cloudflare Access, add each helper's email to the Access rule too, or they can't reach the sign-in page.

### friends from anywhere

Closed until you invite someone. The first invite asks if the panel may have an address on the internet, and nothing is open before
your yes. After that an invite is a link right away, and a friend needs nothing but a browser. It needs [Tailscale](#reaching-it-from-anywhere) on the server, which carries the connection with its
Funnel. The first time, Tailscale asks you to allow that on its own page. "close this address" is on the same page. By hand: `sudo /opt/classypanel/door.sh off`.

- **The address** is `https://<this computer>.<your tailnet>.ts.net:8443`, on the internet. Strangers can find the sign-in
  page. Tailscale passes the traffic along without being able to read it.
- **Who gets in:** helpers only. The owner's account doesn't work there, and what's the owner's isn't there at all.
- **How they sign in:** with a passkey, or with a password of 15 letters or more for a viewer, and one of 8 or more with
  an authenticator app for a moderator. Helpers from before whose sign-in is weaker need a new invite.
- **What stands in front:** `app/door.py`, a small program with no network, files or rights of its own. It passes on only
  a short list of requests, over a socket the panel knows is the door, and the panel checks them all again.
- **It closes itself** when nobody has access any more and no invite is waiting. Also when a newer release fixes a security problem,
  until you've updated and opened it again.
- **People from before 2.5.0:** an update never opens the address. If it was closed, "let them in from anywhere" is under the list.

## suggestions in the console

The suggestions are made on your own computer, because nothing of Mojang's comes with classypanel. When the panel sees a
Minecraft version it has no lists for, `classypanel-lists@VERSION.service` runs `app/lists.py`: it downloads that version's
server file from Mojang, checks its fingerprint, runs Mojang's own data generator, and writes `commands.js` (every command)
and `names.js` (items, mobs, sounds and so on) to `/var/lib/classypanel-lists/now`. It runs with the lowest priority and at
most 1.5 GB of memory. Until it's done the console works without suggestions, and an old list does no harm. To try again by
hand: `sudo systemctl start classypanel-lists@26.4.service`, and `journalctl -t classypanel-lists` says how it went.

`names.js` is only loaded when you go to the console. `files.py` adds what only this server knows: teams, objectives,
datapacks, their functions and banned addresses. `suggest.js` decides what fits, and `app.js` shows it. Names from mods
aren't in the lists, but can be typed as always. `node tests/page.js` opens the page in a made-up browser and tries all of
this. It needs the lists once: `python3 app/lists.py make 26.4 tests/lists`.

Zomboid's console has its own, at the end of `suggest.js`: its commands are written down there, and the items, vehicles and
settings come from the server's own files, so a mod's are in there too. Only the owner gets those three.

What you use most comes first. The browser keeps that (`used` in its storage), and only commands and names from the game go in.

## vibration

Android phones vibrate when the page asks. iPhones only give a haptic for a finger on a real switch (`<input type="checkbox" switch>`), since
iOS 26.5 no longer for a script. So the toggles are real switches there, and `feelable()` in `app.js` puts an invisible one over a few buttons.
Anything that isn't a press, like a message that comes in, stays silent on an iPhone.
The same goes for `knock()`, the three taps when the server changes: newer iPhones only give the first.
Safari drops the click, and the haptic with it, when the page changes between lifting the finger and the click. So there the button's own work
waits for the switch's click.

## players

The players page lists everyone in Minecraft's own files: who has played, the whitelist, operators and bans. Changes go
through the server's console, so it has to be online. Only the whitelist's switch also works while it's off. Who you take off the whitelist is
kicked too if it's on, unless they're an operator. Faces come from the skins at Mojang, which `updates.py` asks for at
most once a day per player. Until one is there, a letter stands in.

Each player has a page. Time played, deaths and distance come from Minecraft's own `stats`, and the first visit from the oldest date in their
`advancements`. When someone was on comes from the server's log. The panel writes that down every hour in
`/var/lib/classypanel-sessions/visits.json`, because the log only goes back so far, and keeps the last 100 visits of each player.
Viewers don't see visits. "Remove" on a player's page deletes them.

## backups

`minecraft-backup.timer` starts `/opt/minecraft/tools/backup.sh` at noon and midnight. `install.sh` moved that here from the
minecraft user's crontab, and kept a copy in `/etc/classypanel/minecraft-crontab.before`. While a backup runs, the panel
won't stop or restart the server.

Other times are picked under "backups and restarts" on the settings page, or when a server is built from the first page. The panel
can only start `classypanel-backup-times.service`, which runs `/opt/classypanel/backup-times.sh` as root: it checks the
hours again and writes them to `/etc/systemd/system/minecraft-backup.timer.d/classypanel-times.conf`. Delete that file
(then `sudo systemctl daemon-reload`) to go back to noon and midnight. By hand:
`sudo /opt/classypanel/backup-times.sh minecraft-backup.timer 0,6,12,18`. Zomboid's work the same way.

## memory

How much memory a game may use is under "memory" in the settings. The picture there counts the most each server can use, not what it uses
now: for Minecraft its `-Xmx` and a tenth, plus 300 MB, and for Zomboid the limit in its service. A block is 1 GB (more on a
computer with over 32 GB, and then it says so), and a server has as many as you set. What it takes on top of that is under "the pc itself", with
everything that isn't a game and half a gigabyte that stays free. A server can't get more than there is while
the others are off. What it says an amount is good for is rough, from what hosting companies measured and advise in 2026.

The panel can only start `classypanel-memory.service`, which runs
`/opt/classypanel/memory.sh` as root: it checks the number again, writes it to `-Xmx` in `minecraft.service`, or to `/opt/zomboid/heap`
and Zomboid's memory limit, and restarts nothing. The game gets it at its next start. By hand: `sudo /opt/classypanel/memory.sh minecraft.service 6`.
Zomboid can only get less while it's off, because systemd would hold it to the lower limit right away.

The overview's row is about what you set, and how much of that the game itself uses. What the whole process takes says little about that: Java
keeps memory it once needed, and Zomboid's takes all of it at the start. So the game's helper reads Java's own counts (`app/heap.py`), from the
file `jstat` uses too, and nothing is asked of the game. It's what was still in use when Java last cleaned up. If the start command switches
that file off, with `-XX:+PerfDisableSharedMem` or `-XX:-UsePerfData`, the row says what all of it takes, "with what java takes".

A row's end turns orange when it's close to its limit: for memory when at least 85% of it stayed in use for ten minutes, for performance
when it was at 85% for two minutes or the game can't keep up, and for the disk when less than a tenth is free.

## backup downloads

"Download" in a backup's menu sends the file to the browser. The panel itself can't read the backups:
`classypanel-download.socket` starts `download-backup.sh` as the `minecraft` user for each one, which can read the two backup folders
and change nothing. The whole world is in a backup, so only the owner can do this, never a helper and never at the friends' address.
The history says when it happened. Zomboid's work the same way, with `classypanel-zomboid-download.socket`.

Planned restarts are under "backups and restarts" too. The panel does those by itself, without a timer: at that hour it does the same
as "restart when empty". It skips one if the server is off, or was restarted less than six hours before.

## restores

The old world is renamed to `/opt/minecraft/server-before-restore-<time>`. These copies are never
deleted for you, so remove old ones by hand when you're sure.

"Delete" in the panel starts `minecraft-delete@<time>.service`, which can only change the two backup
folders. The last backup that passed its check is never deleted. Copies on another computer aren't touched.

To test a backup without stopping or changing anything:
`sudo /opt/classypanel/mc-restore.sh --check 2026-12-18-12-00`

`minecraft-check.timer` does that with the newest backup on the first of every month, at 4 AM, and only with computer time
that Minecraft doesn't need. To run it now: `sudo systemctl start minecraft-check`, then look at the history in the panel.

## files, mods, plugins and datapacks

`files.py` runs as the `minecraft` user with no network, and only the panel can reach it. Config
edits are saved right away. The last 20 versions are kept in `panel-files/versions`, only for repairs by hand. The
page only shows `server.properties`. Mod, plugin and datapack changes are queued,
and applied only by "back up, test and restart". World data, logs and the RCON settings are off limits.

Old versions, the trash and the queue are in `/opt/minecraft/panel-files`. The trash stays
until you press "empty trash", and after that the last changes can't be undone. If a mod stops the server from starting, use "undo them" in the version box, then start.
To start without the queued changes, empty the queue by writing `[]` to `pending.json` there.

"Back up, test and restart" goes like this, and stops without changing anything if a step fails:

1. Every mod's own list of what it needs and clashes with is checked for the whole set (`compat.py`).
2. A checked backup is made while the server is online.
3. `minecraft-test.service` unpacks that backup into `/opt/minecraft/panel-test`, puts the changes in and
   boots it with no network (`trial.py`). This needs nobody online. If there's too little memory for
   two servers, the real one is off during the test. The log is `panel-files/test-log.txt`.
4. If someone joined since the backup of a version or mode change, even briefly, a new one is made first.
   If anyone is still on who wasn't agreed to, it stops here.
5. The real server restarts, with the changes put in while it's stopped.
6. If it doesn't come back, the old mods are put back. After a version or mode change, the backup from
   step 2 is restored instead, and the failed copy stays in `server-before-restore-<time>`.

Plain restarts and crashes leave the queue alone. If the panel itself is restarted halfway through a job,
it says so afterwards, and `install.sh` refuses to run until a job is done.

### why it crashed

After a crash the panel reads the last lines of that run, and `files.py` reads the crash report they name, and the mods that
are on. `crash.py` turns that into one sentence: out of memory, a full disk, a port that's taken, mods that don't fit
together, or a mod that couldn't start. A mod is also named when the error came out of its own code, at most six steps from
where it went wrong. That's a good guess and not proof, so it says "probably". If nothing is clear, it says that. It's on the
overview until you close it, do something about it, or three days have passed. Nothing is sent anywhere, and only the owner
sees the error itself.

### worlds

A world is a folder in the server folder, and `level-name` in `server.properties` says which one is played. "New world" and "switch"
wait for "apply and restart" like the other changes, in `panel-files/world.json`. Minecraft makes a new world itself
at its first start in it. The form also asks for the kind of world, structures and hardcore, which go in `server.properties` then. Going to another
world sets `hardcore` to what that world is. A world you remove goes to `panel-files/trash/worlds`, and the one that's played can't be removed. A world that was
played on a newer Minecraft can't be picked. Datapacks belong to a world, so changes to those and another world don't go in together.
A backup holds the whole server folder, so the other worlds are in it too.

### settings

`settings.js` draws the settings of every game, with the search, the list of what's changed and the text files. What there is to set is in
`minecraft.js`: everything in `server.properties` and every game rule, by subject, with how the game normally comes. The game keeps its rules in the
world, so they show and change while it runs, right away. What a mod or a newer Minecraft adds to the file is under "other".
If you change the link of the resource pack, the panel fills in its `resource-pack-sha1` when the link always gives the same file (Modrinth and
mc-packs), and empties it for any other link. Its message is plain text on the page, and Minecraft's json in the file. The ports, the server's
address and `level-name` are only in the text.

### datapacks from Vanilla Tweaks

Their site asks programs to stay out of the version lists and downloads, so picking packs is done by
hand. The rest is in `packs.py`:

- "add datapacks" takes the zip from their site as it is. Packs that are new or newer are queued and
  replace the old version. The same or older ones are skipped, and packs that aren't in the zip stay.
- The file names say which Minecraft a pack was made for. The panel lists the ones that are behind
  (26.4 is fine on 26.4.1).
- The test start reads Minecraft's log for datapack errors and names the pack. Errors the real server
  already had at its last start don't count. If Minecraft does start, "use them anyway" lets it through.

### plugins on a Paper server

A Paper server lists plugins where a Fabric server lists mods, from `server/plugins`. Each one's name and version come
from its `plugin.yml`, and a Fabric mod is refused there, like a plugin is on a Fabric server. Plugins are queued,
tested and disabled like mods. Their settings, in the folders next to them, stay when a plugin is updated or removed.
Paper starts without a plugin that doesn't load, so the test start reads its log and names the plugin. Plugins that were
already in don't count, unless the version changes. "Use them anyway" lets it through.

### letting players in from anywhere

A home's router only lets people in at a port when it's told to. `app/router.py` asks it, with UPnP or NAT-PMP, after the owner presses
"unblock my game". It's a program of its own, which runs as a throwaway user and can reach the home network and nothing else. What it does:

- It only talks to the router itself, and only asks for the game's own ports. The panel's port and the consoles' ports are refused.
- Its lines in the router are called "classypanel" and the port. A line for another device is left alone, and so is one you made by hand.
- A line lasts two hours, and the panel asks for it again every half hour. Some routers only know lines that stay. Turning it off, or `uninstall.sh`,
  takes them away.
- "Check now" asks ipify.org what this home's address is, and mcstatus.io to try the server there. That only happens when the owner presses it, or
  finishes the steps. mcstatus.io gives the same answer for a minute, so after a "no" the page waits until it really looks again. Zomboid can't
  be tried that way, so there the owner says if a friend got in.
- If the provider shares one address between homes, no router can let players in, and the page says so.

What's kept is in `/var/lib/classypanel-sessions/far.json`.

### settings files of mods and plugins

- They're the text files in `config` and `plugins`, and with Paper also `bukkit.yml` and `spigot.yml`. "settings" in the menu of a mod opens the ones that are named after it, or after a mod that's packed in it. Files that go by no mod that's here aren't on the page, and the panel leaves them alone. Paper's own are under the plugins.
- Removing a mod or plugin takes its settings along, at the same restart: the file or folder right in `config` or `plugins` that's named after it, with at most a word like "common" or "client" behind that. For a plugin that's all of its data. An update keeps them, and so does another mod here that goes by the same name. They wait in `panel-files/trash/settings`, come back with the mod, and are gone when you empty the trash. For Zomboid nothing is needed: mods have their settings in the world settings, and the game itself leaves out those of a mod that's gone when it starts.
- The game reads them when it starts, so a change goes in at the next restart. Unlike a new mod, it isn't test started first.
- The version you save over is kept, and "bring back the version before" fills it in again.
- A json file with a typo isn't saved. One that had comments in it already is, because then its mod can read those.

## mod updates

Only two parts go online: `updates.py`, and `workshop.py` for [zomboid](#zomboid)'s mods. Once a day, or when asked, `updates.py` sends Modrinth the
SHA-512 of each mod, plugin and datapack that is on, plus the Minecraft version and loader. It can't see
the server's files. Downloads are checked against Modrinth's SHA-512, then queued like any other
change. Nothing is updated without a click.

"Add mods" searches Modrinth through `updates.py` as well, for the server's Minecraft version and loader. It sends what you type and the
same fingerprints, to tell what you already have. A mod's required mods are downloaded with it, all of them or none, and they wait
for the restart like a file you add yourself. The pictures come through the panel, so your browser never talks to Modrinth.
The name of a mod, plugin or datapack opens its page on Modrinth, found by the same fingerprints, also for what's disabled. Datapacks from
Vanilla Tweaks, known by their file names, open its datapacks page. A file that Modrinth doesn't know has no link.
CurseForge isn't searched: its rules don't let an open source program share the key it needs.

## history

The history on the overview comes straight from systemd's journal: what Minecraft's service did, the last line of each
backup script, and what was done in the panel, which the panel logs itself as `did minecraft: ...`. Nothing extra is stored.

## what players see

- Chat messages from a red [Server]: when an update is being prepared, when a backup starts, and a countdown
  with the reason at 30, 10 and 5 seconds before the server goes down with people on. The panel counts down for
  its own stops and restarts. For all others (SSH, a restore, a reboot) `mc-save.sh` does it, when systemd stops
  Minecraft. Only a crash, or `/stop` typed in the game, gives no warning.
- When they're disconnected, the reason (`mc-save.sh` kicks with it, just before the save).
- While Minecraft is off, `minecraft-doorman.service` answers on its port with the same reason, in the
  server list and on joining. systemd always stops it before Minecraft starts. For the last ten
  seconds or so, while Minecraft loads, nothing answers.

## minecraft versions and modes

`minecraft.service` runs `start.py`, which starts the version and mode in `server/.classypanel.json`.
That file is inside the server folder, so every backup goes with the version it was made on. Without
it, the jar in `minecraft.service` is used. The memory limit comes from `minecraft.service` too,
and the settings page changes it there.

- Modded: Fabric, with all mods and datapacks that aren't disabled one by one.
- Modded, NeoForge: the same with NeoForge. Fabric's mods don't run on it, and the other way around. When you switch, every mod gets its
  file for the other one from Modrinth, if there is one, and the rest are disabled. "Add mods" then looks for the right kind.
- Modded, Forge: the same with Forge, for its mods. You get Forge's installer yourself, see below.
- Datapacks: Mojang's own server, so no mods. They stay installed.
- Vanilla: the same, with Minecraft's `--safeMode`, so no datapacks either.
- Paper: Paper's own server, with plugins and datapacks. Paper keeps the nether and the end in folders of their own,
  so a Paper server stays one, and a Fabric or vanilla server can't become one. Choose it when the server is built.

NeoForge comes from [its own download site](https://maven.neoforged.net), checked against its SHA-256: a finished version, or the newest beta if a
Minecraft version only has those. It's an installer, which downloads the rest itself. That happens in the test start, or at the first start of a new
server.

Forge's makers ask programs not to download it, because the ads on its page pay for their work. So the panel doesn't: when something needs
Forge, it opens [Forge's page](https://files.minecraftforge.net) for that version, you give it the installer you got there, and what you were
doing goes on. It asks Forge's site for one thing, the file's fingerprint, and only runs an installer that matches it. It stays on the server, so
you do this once for each version.

Modpacks have a section of their own on the game page. It shows which one is enabled, and the arrow on a pack lists the mods it brings and how your
own go with it: already in the pack, not compatible, not made for its version, or fine. That comes from what the makers say on Modrinth, so the
test start still has the last word. They come from Modrinth, and there are two ways to add one:

- **In the world you have**, if the pack is out for your Minecraft version and loader. The mods you don't have come in, older ones are updated, and
  your own mods and world stay. What only runs in the players' own game, isn't on Modrinth, or clashes with a mod of yours stays out, and so does a
  library that no mod on the server needs, in a new world too. The pack's own settings come along: what it has for `config`, `defaultconfigs`,
  `kubejs` and `scripts`. Yours are kept, and come back when the pack is disabled or removed, and changes you make to either stay with it. A new
  version of the pack only replaces the settings its maker changed. It's one line with one switch: that turns all of the pack's mods on or off, except
  for one that another mod still needs. "remove" only takes the mods that came with it. Which those are is in `mods/.classypanel-packs.json`, and the
  settings that aren't in use now are in the folder next to it. The mods update like your own, and when the pack has a new version for your Minecraft,
  its line says so.
- **In a new world.** The pack brings its Minecraft version, its loader and its files, all checked. One world is played at a time, so two of these packs
  never meet. Its maker decides the versions, so the panel offers no updates in that world.

A new world can be on any Minecraft version from 1.7.2, with Fabric (from 1.14), NeoForge (from 1.20.2), Forge or no mods. It gets a folder of mods,
settings and datapacks of its own, like a modpack does, and the world you have keeps its own. Going to the other world switches all of it, with the
right version, at the restart. The panel gets the Java that version wants: 8, 11, 17, 21 or 25, next to each other, through
`classypanel-java@.service`. A mod that needs a newer one says so, with a button for it.

Paper comes from [Paper's download service](https://docs.papermc.io/misc/downloads-service/): only stable builds, and
only from the address it gives, checked against its SHA-256. The panel offers a newer build of the same Minecraft
("paper build 133 is out"), and a newer Minecraft once Paper has a stable build for it, which is often a few weeks
after Mojang. Either goes through the same test start. Paper builds itself from Mojang's server on its first start;
the test start does that part with network, so the real server doesn't have to.

A world can't go back to an older version. The backup from before a version or mode change is kept in
`/opt/minecraft/kept-backups` until you delete it in the panel.

## copies on another computer

Up to ten computers can keep their own copies of the backups, of Minecraft and Zomboid: a Windows PC, a Mac or another Linux
computer. Each one runs its copy script at 12:30 and 18:30, or when it's next on. The script downloads the newest
checked backup over SSH, compares its SHA-256 with the original, and keeps three copies in their own folders:
`daily` (the newest), `weekly` (0 to 7 days old) and `monthly` (about 7 to 37 days old). Saved copies are
rechecked weekly, and before they move up. Put a copy you want to keep forever in any other folder.

- Set up: open "backups" on the settings page, press "add a computer" and download the script on that computer. It
  comes with this computer's address already in it. Run it there, paste the line it shows into the panel, and press Enter
  in the script. Running it again is fine: it skips what's done.
  - Windows: open the zip and double-click `set-up-copies.cmd`. Copies go in `%USERPROFILE%\classypanel-backups`. For
    another folder, run it in a terminal the first time: `.\set-up-copies.cmd -Folder D:\backups`.
  - Mac or Linux: `bash classypanel-copies.sh` in a terminal. Copies go in `~/classypanel-backups`. A Mac uses
    a LaunchAgent; Linux a systemd user timer, or cron where there's no systemd.
- Each computer has a key of its own, named after it, and that key can only fetch backups. The panel lists every
  computer with when it last made a verified copy, and tells you when one falls behind.
- From a terminal instead: `sudo /opt/classypanel/allow-copies.sh 'ssh-ed25519 AAAA... laptop'`.
- What happened: `log.txt` in the copy folder on that computer (`%LOCALAPPDATA%\classypanel-copies` on
  Windows, `~/.classypanel-copies` on a Mac or Linux). The 7 and 30 days are at the top of the script.
- Zomboid's copies are in a folder `zomboid` next to `daily`, `weekly` and `monthly`, with the same three in it. The computers
  are the same for both games. One that was added before 1.51.0 only copies Minecraft's until you download the script again
  and run it there; its key and its copies stay. On the server, `classypanel-zomboid-copies.socket` hands Zomboid's backups
  to the key's user, who can't read them otherwise.
- Another server, like `minecraft2` or `zomboid2`, has a folder called that, with the same three in it. The computers are the same ones. One that was added
  before the version with "add another server" needs the script once more, like above: the panel says so on that server's settings page.
- Remove a computer: "remove" next to it on the panel stops the server letting it in. Then on the computer,
  delete the "classypanel backup copy" task in Task Scheduler and that folder, or run
  `bash classypanel-copies.sh remove` on a Mac or Linux.
- A PC set up before 1.29.0 keeps the `-backup-copy` folder and the task it has, and keeps working.

## adding a server, such as Zomboid

1. Give it a systemd service, and backup and restore jobs like the ones in `deploy/`, with its folder, user and ports as
   settings in `servers.json` (see above), never written into the files.
2. Fill in its entry in `servers.json`, using the Minecraft one as the example.
3. Add its unit names to `50-classypanel.rules`, and its RCON password as a `LoadCredential` from `/run/classypanel-passwords`, where `app/passwords.py` puts it.

What is different about each game lives in `app/games.py`: how to ask who's online, how to tell players something,
which console command would stop it without a warning, and which parts of the panel it can use. Set `players` in its
`servers.json` entry to that game's name, such as `"zomboid"`. A game it doesn't know yet is a new class there.
How its pages should look and read, and what a new game fills in, is in the [design guide](DESIGN.md).

## zomboid

`deploy/zomboid/install-zomboid.sh` builds a Project Zomboid server from nothing: a `zomboid` user, the server from
Steam in `/opt/zomboid`, `zomboid.service`, its console password for the panel and an admin password for the game
(`sudo cat /opt/zomboid/admin.pass`). It's off until you start it in the panel, and doesn't start at boot. On a new panel the zomboid
tab does this for you, as root through `classypanel-build-zomboid.service`: it asks for the memory, the backup times and your yes to
[Steam's Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/). Log: `journalctl -t pz-build`

- The download: about 7 GB, by steamcmd, without an account. If Ubuntu's `steamcmd` isn't installed, Valve's own goes in
  `/opt/zomboid/steam/cmd` and runs as the `zomboid` user. The one thing it needs from Ubuntu is `lib32gcc-s1`. It needs a 64-bit Intel or AMD computer.
- Memory: Zomboid's heap is in `/opt/zomboid/heap` (4g to start). It's put back after every Steam update.
  If you make it bigger, give the whole server 2 GB more than that: `sudo systemctl edit zomboid.service`, with `MemoryMax=10G` under `[Service]` for 8g.
- Any number of servers can be on together, and each goes on and off by itself. Before one starts, `app/room.py` looks if the memory it may use is
  still there, counting what the running ones may still grow. If not, the panel shows how much is missing and offers to turn the other one off first, and the service doesn't start by itself either.
  A moderator without the full console only sees why.
- Ports: 16261 and 16262 (UDP), opened in ufw by the installer. For friends outside, see [letting players in](#letting-players-in-from-anywhere). The game's own UPnP is off on a new server, so only that switch opens the router.
- Settings: they come from two files in `/opt/zomboid/data/Server`: `NAME.ini` for the server and `NAME_SandboxVars.lua` for the
  world. The page mixes them, sorted by what they're about, and "edit as text" has both. `classypanel-zomboid.service` changes them: it runs as the `zomboid` user, without network,
  and only the panel can ask it anything. The page shows what this server's own files say about each setting, so a mod's
  are there too. Only the lines you change are touched, and the last 20 versions stay in `/opt/zomboid/panel-files/versions`.
  Console password, ports and seed aren't on the page, and mods have a page of their own. Don't use `changeoption` in the console for a setting that
  waits for a restart: Zomboid then writes back everything it has in memory.
- Who can join: a new server only lets in people with an account. The whitelist on the players page makes them, and the player
  picks a password the first time. In the console, with a password of your own: `adduser "name" "password"`.
- Players and chat: from the game's own database, saves and `Logs` folder, which are only read. The chat shows what's said to
  everyone and to people nearby. Private, faction, safehouse, admin and radio messages stay out of the panel.
- Looks: drawn on this computer (`faces.py`) from the hair, beard, skin, colors and worn items in the save, as a face and from
  head to toe. The game saves a player every 3 minutes and when they leave, so that's how old it can be. The models come with the server.
  The pictures on them only come with the full game and aren't part of classypanel, so the owner picks the game's `media/textures`
  folder once, on the players page. What characters look like and wear (about 25 MB) goes to `/opt/zomboid/panel-files/pictures`,
  and what's drawn to `faces` next to it. Clothes from mods aren't drawn. If the save can't be read as far as the clothes, for
  example after an update of the game, players show up in a plain shirt.
- Backups: at noon and midnight (or the times picked on the zomboid tab's settings page), and with "back up now", the
  world, its players and its settings go to `/opt/zomboid/backups`. Each is read back in full before it counts, and the
  newest 12 are kept. At those times a world that was off and hasn't changed is skipped. Log: `journalctl -t pz-backup`
- Restores: from the zomboid tab. The backup is checked and unpacked first, anyone playing gets a 30 second countdown,
  and the world from before is set aside in `/opt/zomboid/data-before-restore-<time>`, never deleted.
  To only test one: `sudo /opt/classypanel/zomboid-restore.sh --check 2026-12-21-12-00`. `zomboid-check.timer` does that with the
  newest one on the first of every month, at 5 AM.
- Mods and maps: from the Steam Workshop, on the game page. `classypanel-workshop.service` (`workshop.py`) asks Steam about them
  and downloads them with steamcmd, without an account. It can only write in `/opt/zomboid/steam`, and can't see the world or the
  passwords. Changes wait until you press "back up and restart". Then the server is stopped, `zomboid.py` sets the world and the old
  mods aside in `/opt/zomboid/panel-files/before`, puts the new ones in, and fills in the `WorkshopItems`, `Mods` and `Map` lines of
  `NAME.ini`. If the server doesn't come up with them, all of that goes back and it starts again as it was.
- Saves to play on: the one that's played is `data/Saves/Multiplayer/NAME`. The others wait in `data/worlds`, each with the world settings, seed and `ResetID` that
  belong to it. Zomboid players start over with a new character in a new save. The accounts and the whitelist stay. It goes in at "back up and
  restart", and if the server doesn't start on it, the old save is put back. Removed ones are in `panel-files/worlds-trash`.
- Updates of mods: the game gets the newest version of its mods whenever it starts, also without the panel. Steam doesn't keep old
  versions, so a mod whose update breaks the server is disabled.
- Modes: "maps" keeps the maps on, with the mods that those need, and turns the others off. It's there once a mod brings a map. "vanilla" is no mods and no
  maps from the Workshop. What was on is remembered in `/opt/zomboid/panel-files/mods.json`.
- Update Zomboid: on the game page. The new version is made ready in `/opt/zomboid/steam/next`, next to the running one, and they
  trade places at the restart. Running the installer again, with Zomboid stopped, works too.
- Another Zomboid server next to the one you have: "add another server" in the menu behind the arrow after your servers' names, or
  `sudo bash deploy/zomboid/install-zomboid.sh --another`. It gets a number, and everything of its own is called after that: `/opt/zomboid2`, the user
  `zomboid2`, `zomboid2.service`, its backups and their times, and its lines in the logs (`pz-backup-zomboid2`). Its ports are the next two that are free,
  like 16263 and 16264 (UDP). The game itself is downloaded again, about 7 GB, so each can have its own mods and version. If that stops halfway, building it again goes on where it was.
- Remove: `sudo bash deploy/zomboid/uninstall-zomboid.sh` (the world and its backups stay in `/opt/zomboid`). For another one, add which: `zomboid2`.

## the windows app

It's in [`desktop/`](desktop): one window, made with [Tauri](https://tauri.app), that opens the panels on its list. It has no servers
of its own and nothing in it is needed on the server. Each panel's page comes from that panel, in Windows' own browser part
(WebView2), and can't use the app's commands. The addresses are in `%APPDATA%\io.github.classy117.classypanel`, and
signing in works like in a browser.

- **Notifications:** once a minute the app asks each panel you're signed in to what's wrong (`GET /api/alerts`), because
  pages in an app can't get the ones a browser gets. The switches are in the panel's settings, under "notifications". The page changes them by
  going to a `classypanel://notifications/...` link, which the app catches. That's all a page can ask for.
  Pressing one opens the part it's about, like `#console-zomboid`.
- **The list of pcs** is under the name at the top left. Drag them by their dots, and rename one with the pencil: that's only for this app, and an
  empty name gives it its own again. The light next to each says if its panel answers: green is online, orange is connecting or
  restarting, and red is offline. The app asks every few seconds, and only while the menu is open. With a Cloudflare login in
  front it can only tell once you've signed in there.
- **Signing out** is at the end of that menu, to the right of the app's version. It's about the pc that's showing. The app says so to the panel's page (`signs_out`),
  which then leaves its own "sign out" away. In an older app, and in a browser, it stays in the page.
- **With the window closed** it stays by the clock if you switched that on, without the panels' pages, to save memory. It
  then also starts there with Windows, because a PC that restarted would otherwise stay silent. Windows lists it under "startup apps".
- **Downloads,** like a backup, go to your Downloads folder. Closing the window asks first while one is going.
- **New versions:** once a day it asks GitHub if there's one, and then its menu has a line that opens the download page. It
  never installs anything by itself.
- **Building it:** GitHub does, from the code here, and tries the installer on a Windows computer
  (`.github/workflows/windows-app.yml`). A tag like `windows-v1.0.0` on main, with that version in `desktop/Cargo.toml`,
  also makes the release with `classypanel-setup.exe` and its fingerprint. The panel's own updates don't look at those tags.
- **The download page** is `site/`, put online by `.github/workflows/site.yml` together with the guide.

## for other apps

`API.md` describes what the page asks the panel, so any app can use the same things. The Windows app does. Names that
belong to this setup are in `servers.json`: `name` is what the page calls this computer, and `copy_to` where backup copies go.

<br>

<p align="center"><sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.</sub></p>
