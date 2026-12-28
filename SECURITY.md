<p align="center"><img src="brand/banner.svg" alt="classypanel" width="480"></p>

# security

classypanel can run any command in your game server's console, so a hole in it matters. If you find one, thank you for
saying so quietly first.

## reporting a problem

**Please don't open a public issue.** Use GitHub's private form instead:
[report a vulnerability](https://github.com/classy117/classypanel/security/advisories/new). Only classy117 sees it.

What helps:

- what someone could do with it, and what they'd need first, such as being signed in as a viewer
- the steps to see it happen, and your classypanel version (at the bottom of the page)
- nothing real: leave out your own passwords, setup codes, keys and addresses

One person makes this in their free time, so there's no promised reply time and no reward. You'll be credited in the
patch notes if you'd like to be.

## which versions get fixes

The newest release. Fixes come as a new one, offered in settings under "updates".

## how it's kept safe

- The panel answers on this computer only. Reaching it from elsewhere goes through Tailscale, an SSH tunnel or
  Cloudflare Access, which you set up yourself.
- If the owner invites someone and says yes to the internet, one address is open there, where only helpers can sign in. A
  separate program without network, files or rights stands in front of it. It closes when nobody has access any more.
- If the owner lets players in from anywhere, `router.py` asks the router to send the game's own ports here. It only reaches the home
  network, and refuses the panel's port and the consoles' ports, whoever asks.
- It runs as its own limited user, and can start only the few jobs listed in `deploy/50-classypanel.rules`.
- Releases are signed, and every file is checked before one goes in, the first time too.

More on each is in [how it works](DETAILS.md#security).

<br>

<p align="center"><sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.</sub></p>
