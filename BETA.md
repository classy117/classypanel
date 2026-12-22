<p align="center"><img src="brand/banner.svg" alt="classypanel" width="640"></p>

<p align="center"><b>beta guide</b> &nbsp;·&nbsp; your server, from your pc and your phone, in about twenty minutes</p>

<br>

Thanks for trying classypanel early. This puts it on your own computer, builds a Minecraft server or brings in the
one you have, and opens it on your PC and your phone. The same guide as a page: [guide/index.html](guide/index.html).

## what you need

- **Ubuntu or Debian:** 64-bit. It's tested on Ubuntu 24.04. Debian should work, but nobody has tried it yet.
- **4 GB of memory:** 8 GB or more is better, for mods or more than a few players.
- **10 GB free:** for the server, its world and twelve backups.
- **SSH and sudo:** you sign in to it from another computer, and can run commands as root.

## install it

On the server, in a terminal or over SSH. Nothing here stops anything already running.

1. **Get classypanel.** Git fetches it, and the second package lets the panel send notifications.
   ```
   sudo apt update && sudo apt install -y git python3-cryptography
   git clone https://github.com/classy117/classypanel.git ~/classypanel
   ```
2. **Run the installer.** It adds a limited `classypanel` user, the panel and a few small services, and opens no
   ports. It offers to set up Tailscale, which lets your own devices reach the panel from anywhere without opening it to
   the internet, and is free for personal use. Say yes, and sign in with the link it shows. At the end it prints the
   panel's address and a one-time setup code.
   ```
   sudo bash ~/classypanel/install.sh
   ```
3. **Open it the first time.** Install Tailscale on your own computer, sign in with the same account, and go to the
   address it printed. Type the setup code, and choose the owner's password (ten letters or more).
   Without Tailscale, run the `ssh -L` line it printed on your own computer, leave it open, and go to
   http://localhost:8090.
4. **Build your server, or bring yours in.**
   - A new one: the Minecraft tab asks for the version, Fabric for mods, Paper for plugins or plain vanilla, the
     memory, and your yes to [Mojang's EULA](https://aka.ms/MinecraftEULA). It gets Java too if it's missing.
   - One you have already: stop it, then run the line below. The panel runs a copy, and your folder stays exactly
     as it was. Forge, NeoForge and Quilt aren't supported yet, and it says so before it changes anything.
     ```
     sudo bash ~/classypanel/deploy/minecraft/new-minecraft.sh --adopt /path/to/your/server
     ```
5. **Let your friends join.** If ufw is on, the installer already opened Minecraft's port. Players outside your home
   also need your router to forward port `25565` (TCP) to this computer.
6. **Put it on your phone.** If you skipped Tailscale before: `sudo bash ~/classypanel/deploy/tailscale.sh`. Put the Tailscale app on your phone and sign in with the same account. In the panel, open settings, then
   **your phone and computers**, and press **show a code**. Scan it with the phone's camera, and it opens signed in. On an
   iPhone, share, then add to home screen, makes it an app with notifications.
7. **Make it yours:** two-step sign-in, backup copies on another Windows, Mac or Linux computer, helpers (a friend as
   a moderator or a viewer), and notifications when the server is down or a backup fails. All in settings.

Updates come to you: settings, then updates, says when a new classypanel is out. Every release is signed and
checked file by file before it goes in, and Minecraft keeps running while it does.

## what's new

- **1.33.0, an easier first visit:** no SSH tunnel, and settings in three clear parts.
- **1.32.0, the panel from anywhere:** Tailscale in one script, and pairing: scan a code and your phone is signed in.
- **1.31.0, updates from GitHub:** new versions show up in settings and go in with one press, signed and checked.
- **1.30.0, bring in your server:** the panel takes in a copy of the one you have, world, mods, plugins and all.
- **1.29.0, copies on any computer:** up to ten Windows, Mac or Linux computers keep checked copies of your backups.

## if something goes wrong

If the panel breaks, the server keeps running, and you can always fix things over SSH.

- What the panel said: `journalctl -u classypanel -n 50`
- Repair or update it (always safe, and it keeps your settings): `cd ~/classypanel && git pull && sudo bash install.sh`
- Forgot the password: `sudo python3 /opt/classypanel/panel.py set-password`
- Still stuck? [Report it](https://github.com/classy117/classypanel/issues/new/choose): what you did, what it said, and a
  screenshot if there is one. Leave out passwords, setup codes and your panel's address.

To take it all out: `sudo bash ~/classypanel/uninstall.sh`. Minecraft, its worlds and its backups stay.

<sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.</sub>
