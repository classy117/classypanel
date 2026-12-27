<p align="center"><img src="brand/banner.svg" alt="classypanel" width="640"></p>

<p align="center"><b>step by step</b> &nbsp;·&nbsp; your server, from your pc and your phone, in about twenty minutes</p>

<br>

Set up a Minecraft or Project Zomboid server on your own computer. You don't need to know Linux: every line to type is here. It takes about
twenty minutes, plus an hour or so if that computer doesn't have Linux yet. The same guide as a page:
[classy117.github.io/classypanel/guide](https://classy117.github.io/classypanel/guide/).

**Want to look first?** [Try it in your browser](https://classy117.github.io/classypanel/demo/), with made-up servers.

**Invited to help with a friend's server?** Then you don't need any of this.
[Your three steps are here](https://classy117.github.io/classypanel/#invited).

## what you need

Two computers: one that runs the game and stays on, and the PC or phone you already use, to open the panel from.

- **A computer that stays on:** an old PC, a laptop or a mini PC is fine. We'll call it the server. It doesn't need a screen once it's set up.
- **4 GB of memory:** 8 GB or more is better, for mods or more than a few players.
- **10 GB free:** for the server, its world and twelve backups. Project Zomboid needs 15 GB, and an Intel or AMD computer.
- **Ubuntu or Debian on it:** free kinds of Linux, instead of Windows. It's tested on Ubuntu 24.04. Debian should work, but nobody has tried it yet.

**No Ubuntu on it yet?** Follow [Ubuntu's own guide](https://ubuntu.com/tutorials/install-ubuntu-server) first. You put it on a USB stick with your
normal PC, and start the other computer from that. It **erases everything on that computer**, so save your files. On the way, tick "install
OpenSSH server", and write down the name and password you choose.

## install it

### 1. open a terminal on the server

A terminal is a window where you type a line and press Enter. Ubuntu Server shows one by itself once you sign in with the name and
password you chose. It's easier from the PC you normally use, because there you can paste.

1. On the server, type `hostname -I`. The first number, like `192.168.1.20`, is its address at home.
2. On your own PC, open the start menu, type "terminal" and open it. On Windows 10 it's "PowerShell", and a Mac has Terminal too.
3. Type this, with your name on the server and its address:
   ```
   ssh you@192.168.1.20
   ```

The first time it asks if you trust it: type `yes`. Then type your password. Nothing shows while you type it, and that's normal.

### 2. install classypanel

Paste this line in that terminal and press Enter. Nothing that's already running on that computer stops.

```
curl -fsSL https://classy117.github.io/classypanel/get.sh | bash
```

It asks for your password, and then if you want **Tailscale**. Press Enter for yes. Tailscale is a free app that connects your own devices to each
other, so you can open the panel from anywhere and strangers can't. Open the link it shows and make an account.

At the end it prints two things you need next: **the panel's address** and **a one-time code**. Leave the window open.

"curl not found"? Type `sudo apt install -y curl` first. Here's [what the line does](site/get.sh), and
[how to do it by hand](README.md#1-put-the-panel-on-your-server).

### 3. open the panel

Put [Tailscale](https://tailscale.com/download) on your own PC too, and sign in with **the same account**. Then open your browser and go to the
address it printed, like `https://your-server.tail1234.ts.net`. Type the one-time code, and choose your password: ten letters or more.

The page doesn't open? Check that Tailscale is on, on your PC, with the same account. Said no to Tailscale? Type the `ssh -L` line it
printed on your own PC, leave that window open, and go to http://localhost:8090.

### 4. build your server

Pick **minecraft** or **zomboid** at the top. Not sure about a question? Leave it the way it is. Say yes to the game's terms, and press
**build it**. It takes a few minutes and shows how far it is.

- **Minecraft** starts by itself when it's done. Fabric is for mods, Paper is for plugins, and vanilla is the plain game.
- **Project Zomboid** is about 7 GB to download, and you don't need a Steam account for it. When it's done, press start. The first start makes
  the world, so give it a few minutes.
- **Already have a Minecraft server?** Stop it, then type the line below on the server, with the folder it's in. The panel runs a copy, and your
  folder stays exactly as it was. Forge, NeoForge and Quilt aren't supported yet, and it says so before it changes anything.
  ```
  sudo bash ~/classypanel/deploy/minecraft/new-minecraft.sh --adopt /path/to/your/server
  ```

### 5. let your friends play

**First, say who may join.** A new server only lets in the players on its whitelist, and that list starts empty, so not even you get in. Open the
**players** page and add your own name in the game, then your friends' names.

**Then get past your router.** Friends play from their own homes, and most home routers block everyone outside until you change that. On the
players page, "how to join" says if yours does, and helps you fix it:

- **"Unblock my game":** press it, and send your friends the address that appears.
- **"Check now":** it tries your server from outside. If friends can already reach it, you get the address right away.
- **"Show me how":** your router wants you to do it by hand, once. The panel shows the steps with your own numbers filled in.

This only opens your game. Nobody gets into your computer or the panel. Someone in the same house as the server types the smaller address
under it.

By hand, it's called port forwarding:

- **Open your router's page.** Its address and password are often on a sticker on it, and some have an app instead.
- **Find "port forwarding"** and add a line to your server's address from step 1. For Minecraft: port `25565`, TCP. For Zomboid: ports `16261`
  and `16262`, UDP.
- **Let the server keep its address**, if your router offers it. It's often called "reserve" or "static".
- **Press "check now"** on the players page. It says if friends can get in, and shows the address to send them. Only give it to people you trust.

It still doesn't work? Some internet providers share one address between homes, and then forwarding can't work. If your router's page shows
another internet address than the panel does, ask your provider for a public IPv4 address.

### 6. put the app on your windows pc

The app is optional, because any browser can open the panel. It gives your panels a window of their own, and tells you when something is wrong.

1. [Download it](https://classy117.github.io/classypanel/) and open the file. Windows warns about it, because the app is new and isn't signed: press "More info", then "Run
   anyway". Some PCs have "Smart App Control" on, which blocks it completely. Use your browser there.
2. In the panel, open settings, then **devices and sign-in**. Press **show a code**, then **copy link**.
3. Paste that link into the app, and it opens signed in. Pasting the panel's address works too, and then you sign in with your password.
4. In the app, settings, then **notifications**, has the switches, and a test to see what one looks like.

### 7. put it on your phone

Put the Tailscale app on your phone and sign in with the same account. In the panel, open settings, then **devices and sign-in**, and press **show a
code**. Scan it with the phone's camera, and it opens signed in. On an iPhone, "share", then "add to home screen", makes it an app with notifications.

Skipped Tailscale before? `sudo bash ~/classypanel/deploy/tailscale.sh` on the server sets it up.

### 8. make it yours

All in settings:

- **backups and restarts:** when backups are made, copies on another Windows, Mac or Linux computer, and restarts when nobody is online.
- **who has access:** someone to help you run the server, with an account of their own. A viewer only looks. A moderator can chat, look after
  players, and start or restart the server. Neither gets into your computer. The console is a switch of its own: it lets a moderator type any command
  in the game and stop the server, so keep that for people you fully trust. Turn on "people you invite can open this panel from anywhere" first: then the
  invite is a link they only have to open. That part is new, so please report it if it gives trouble.
- **notifications:** when the server is down or a backup fails.
- **devices and sign-in:** two-step sign-in, with any authenticator app.
- **updates:** says when a new classypanel is out. Every release is signed and checked file by file before it goes in, and your games keep running.

## what's new

- **2.2, straight to the console:** the numbers, who's on, the console and the backups on one screen. The console finds a command by what it does.
- **2.0, two games, one panel:** Minecraft and Project Zomboid are both complete. Backup copies on another computer are easier to set up, and you see when a download is done.
- **1.51, copies of both games:** the computers that keep copies of your backups take Zomboid's too.
- **Project Zomboid:** the same pages as Minecraft, with mods and maps from the Steam Workshop, every setting, saves, and players the way they look in the game.
- **The Windows app:** your panels in a window of their own, with notifications. It can start with Windows and keep watch by the clock, and a pressed notification opens the server it's about.
- **1.37, regulars:** a page for each player, console search, restarts on a schedule, and backups to download.
- **1.34, friends from anywhere:** one link lets a friend in with an account of their own, if you turn that on.
- **1.32, the panel from anywhere:** Tailscale in one script, and a code to scan that signs your phone in.

All of it is in the [patch notes](app/static/patch-notes.md).

## if something goes wrong

If the panel breaks, the server keeps running, and you can always fix things over SSH.

- What the panel said: `journalctl -u classypanel -n 50`
- Repair or update it (always safe, and it keeps your settings): paste the line from [install classypanel](#2-install-classypanel) again
- Forgot the password: `sudo python3 /opt/classypanel/panel.py set-password`
- Still stuck? [Report it](https://github.com/classy117/classypanel/issues/new/choose): what you did, what it said, and a
  screenshot if there is one. Leave out passwords, setup codes and your panel's address.

To take it all out: `sudo bash ~/classypanel/uninstall.sh`. Your games, their worlds and their backups stay.

<sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT. Project Zomboid is made by The Indie Stone, who have nothing to do with classypanel.</sub>
