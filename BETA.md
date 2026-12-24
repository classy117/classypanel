<p align="center"><img src="brand/banner.svg" alt="classypanel" width="640"></p>

<p align="center"><b>step by step</b> &nbsp;·&nbsp; your server, from your pc and your phone, in about twenty minutes</p>

<br>

This puts classypanel on your own computer, builds a Minecraft or Project Zomboid server or brings in the Minecraft server you have, and opens it on
your PC and your phone. You don't need to know Linux: every line to type is here. The same guide as a page:
[classy117.github.io/classypanel/guide](https://classy117.github.io/classypanel/guide/).

**Want to look first?** [Try it in your browser](https://classy117.github.io/classypanel/demo/), with made-up servers.

**Were you invited to a friend's panel?** Then you don't need any of this. Open the invite in your browser, or paste it into the
[Windows app](https://classy117.github.io/classypanel/).

## what you need

- **A computer that stays on:** an old PC or a mini PC is perfect. It doesn't need a screen once it's set up.
- **Ubuntu or Debian on it:** 64-bit. It's tested on Ubuntu 24.04. Debian should work, but nobody has tried it yet. Starting
  with an empty computer? Put [Ubuntu Server](https://ubuntu.com/download/server) on it, and tick "install OpenSSH server" on the way.
- **4 GB of memory:** 8 GB or more is better, for mods or more than a few players.
- **10 GB free:** for the server, its world and twelve backups. Project Zomboid needs 15 GB, and an Intel or AMD computer.

## install it

### 1. get to your server

You can type at the server itself, or from your own computer over SSH, which is easier because you can paste.

1. At the server, type `hostname -I`. The first number, like `192.168.1.20`, is its address at home.
2. On your own computer, open Terminal (PowerShell on Windows 10) and type this, with your user name on the server and that
   address. Type `yes` if it asks about a fingerprint, then your password. You don't see it while you type.
   ```
   ssh you@192.168.1.20
   ```

### 2. install classypanel

Paste this line. Nothing here stops anything already running on that computer. If it says curl isn't found, type `sudo apt install -y curl` first.

```
curl -fsSL https://classy117.github.io/classypanel/get.sh | bash
```

It runs [this short script](site/get.sh). Rather do it by hand? These three lines do the same:

```
sudo apt update && sudo apt install -y git python3-cryptography
git clone https://github.com/classy117/classypanel.git ~/classypanel
sudo bash ~/classypanel/install.sh
```

It adds a limited `classypanel` user, the panel and a few small services, and opens no ports. Then it offers to set up Tailscale. That lets your own
devices open the panel from anywhere, without opening it to the internet, and is free for personal use. Press Enter for yes, and sign in with the link it
shows.

At the end it prints two things you need next: **the panel's address** and **a one-time setup code**.

### 3. open it the first time

Put [Tailscale](https://tailscale.com/download) on your own computer and sign in with the same account. Then go to the address it printed, like
`https://your-server.tail1234.ts.net`. Type the setup code, and choose your password: ten letters or more.

Without Tailscale: run the `ssh -L` line it printed on your own computer, leave it open, and go to http://localhost:8090.

### 4. build your server or bring yours in

- **A new Minecraft server:** the Minecraft tab asks for the version, Fabric for mods, Paper for plugins or plain vanilla, the memory, and your yes to
  [Mojang's EULA](https://aka.ms/MinecraftEULA). It gets Java too if it's missing.
- **A new Project Zomboid server:** the zomboid tab asks for the memory, the backup times and your yes to
  [Steam's agreement](https://store.steampowered.com/subscriber_agreement/). It gets the game from Steam, about 7 GB, without an account. When it's done, press start. The first start makes the world, which takes a few minutes.
  Both games can be on together if the computer has memory for both. If not, the panel says so when you press start.
- **A Minecraft server you have already:** stop it, then run the line below on the server, with the folder it's in. The panel runs a copy, and your folder stays exactly as it was.
  Forge, NeoForge and Quilt aren't supported yet, and it says so before it changes anything.
  ```
  sudo bash ~/classypanel/deploy/minecraft/new-minecraft.sh --adopt /path/to/your/server
  ```

### 5. let your friends play

If ufw is on, the installer already opened the game's port. Players outside your home also need your router to send it to this
computer: port `25565` (TCP) for Minecraft, or `16261` and `16262` (UDP) for Zomboid. That's called port forwarding, and it's in your router's settings.
"How to join" on the players page says what your friends type.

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
- **who has access:** a friend as a moderator or a viewer, with an account of their own. "Invite links work from anywhere" lets them in without Tailscale. That
  part is new, so please report it if it gives trouble.
- **notifications:** when the server is down or a backup fails.
- **devices and sign-in:** two-step sign-in, with any authenticator app.
- **updates:** says when a new classypanel is out. Every release is signed and checked file by file before it goes in, and your games keep running.

## what's new

- **2.0, two games, one panel:** Minecraft and Project Zomboid are both complete. The live view is a little world cut from paper now, backup copies on another computer are easier to set up, and you see when a download is done.
- **1.52, signs of life:** the overview has a live view of your world, with its weather, its time of day and little things that happen in it.
- **1.51, copies of both games:** the computers that keep copies of your backups take Zomboid's too.
- **Actions:** make something happen in the world, such as rain, lightning, a horde, or an item for a friend.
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
