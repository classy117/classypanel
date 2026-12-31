<p align="center"><img src="brand/banner.svg" alt="classypanel" width="640"></p>

<p align="center">a free control panel for your own minecraft or project zomboid server, on your pc and your phone.</p>

<p align="center"><a href="https://classy117.github.io/classypanel/guide/"><img src="brand/buttons/set-up.png" alt="set up my server" height="46"></a>&nbsp; <a href="https://classy117.github.io/classypanel/friend/"><img src="brand/buttons/invited.png" alt="a friend invited me" height="46"></a>&nbsp; <a href="https://classy117.github.io/classypanel/demo/"><img src="brand/buttons/demo.png" alt="try the demo" height="46"></a></p>

<br>

<p align="center"><a href="https://classy117.github.io/classypanel/demo/"><img src="brand/screens/clip.gif" alt="a short look at the panel on a computer and a phone: the console, a command, and the backups" width="800"></a></p>

## set up your server

You need a computer that stays on, with **Ubuntu 24.04 or newer**, **4 GB of memory** and **10 GB free**. Paste this in its terminal:

```
curl -fsSL https://classy117.github.io/classypanel/get.sh | bash
```

It offers Tailscale, a free app that lets only your own devices open the panel, and ends with an address and a one-time code. Put Tailscale on
your PC too, open the address, type the code, and the panel builds your server.

**New to this? [The guide](https://classy117.github.io/classypanel/guide/) takes you through it one step at a time,** from an empty computer to friends playing.

<details><summary>Zomboid, Debian, or a server you already have</summary>

<br>

- **Project Zomboid** needs 15 GB free and an Intel or AMD computer.
- **Debian** 12 or newer should work too, but nobody has tried it yet.
- **A Minecraft server you already have** can come along. [The panel runs a copy](https://classy117.github.io/classypanel/guide/#build), and your folder stays as it was.

</details>

<details><summary>What that line does, and how to do it by hand</summary>

<br>

It runs [this short script](site/get.sh). That gets the newest release, checks that it's signed and that no file was changed, and installs it.
Nothing that already runs on that computer stops. To read everything first:

```
sudo apt update && sudo apt install -y git
git clone https://github.com/classy117/classypanel.git ~/classypanel
bash ~/classypanel/site/get.sh
```

</details>

## open it anywhere

| on | how |
| --- | --- |
| **a windows pc** | [get the app](https://classy117.github.io/classypanel/#app), or use your browser |
| **a phone** | [scan a code](https://classy117.github.io/classypanel/guide/#phone) from the panel's settings |
| **a mac or linux** | use your browser |
| **a friend's server** | [open the invite link](https://classy117.github.io/classypanel/friend/) they send you |

## what it does

- **Run it:** start, stop and restart with a countdown for players, see how it's doing, and use the console and chat.
- **Keep it safe:** backups are checked before they count. Restore one, download it, or keep copies on other computers.
- **Look after players:** the whitelist, kick and ban, and help with getting friends past your router.
- **Make it yours:** mods, modpacks, plugins, worlds and every setting, without editing files. Mod changes are tried on a copy of your world first.
- **Share the work:** let friends help as a viewer or a moderator, with a sign-in of their own.

If the panel breaks, your servers keep running.

> **I'm looking for the first 5 people to try this.** If you set it up, [tell me what was confusing or broken](https://github.com/classy117/classypanel/issues/new/choose). Small things count too.

## more

| you want to | go to |
| --- | --- |
| fix something, or take it out | [something went wrong](https://classy117.github.io/classypanel/guide/#help) |
| ask, or report a problem | [issues](https://github.com/classy117/classypanel/issues/new/choose) |
| report a security problem privately | [SECURITY.md](SECURITY.md) |
| see what's new | [patch notes](app/static/patch-notes.md) |
| know what works, and what doesn't yet | [SCOPE.md](SCOPE.md) |
| know how a part works | [DETAILS.md](DETAILS.md) |
| build on it | [API.md](API.md) and the [design guide](DESIGN.md) |

## license

Free software under the [AGPL-3.0](LICENSE): use it, change it and share it. If you share a changed copy, or let others use one over a network,
offer them its source under the same license. The fonts have [their own](FONTS-LICENSE.txt). Copyright (C) 2026 [classy117](https://github.com/classy117).

By sending a change, you agree that it's shared under the AGPL-3.0, and that classy117 may also offer it under other terms, such as in a
paid app. This keeps a store version of the apps possible.

Built with [Claude](https://claude.com/claude-code), which writes the code. It runs my own servers.

<br>

<p align="center"><sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.<br>Project Zomboid is made by The Indie Stone, who have nothing to do with classypanel.</sub></p>
