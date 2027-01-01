# Patch notes

## 2.18.1: Two holes closed (2027-01-01)
- Security: a harmful mod on your server could use the moment you restore a backup to have the computer itself move files that aren't its own, like those of another game server. Now a restore only touches what belongs to that server.
- Security: someone who can already open your panel's address, through Tailscale or Cloudflare, could hide a request behind another one and have it count as yours. Now they can't. The address for friends never let this through.
- Fixed: starting a server again shortly after you stopped it halfway its start no longer counts that first try in how long a start usually takes.

## 2.18.0: It learns how long things take (2027-01-01)
- Improved: each server learns how long its own backups, updates, starts, stops and restores take. Before, all servers on a pc shared one time for each step, so a slow start of one counted for the others too.
- Improved: the time you see is the middle one of the last five, so a single odd run doesn't count. Until a step has run twice on a server, it doesn't say a time. So after this update you'll see that a few times first.
- Improved: in the circle, the part of the step that's busy pulses, and a solid line slowly fills it. It's only full once the step is really done, and then it flows into the next one. The bars do the same.
- Improved: every step in the list says its time the same way. Only the test copy had a percentage. Downloads keep theirs.
- Fixed: the circle sat a little too high in its box.

## 2.17.5: Nothing changes by itself (2026-12-31)
- Fixed: on a phone, scrolling over a list of mods, datapacks or plugins while it was loading could flip a switch. That change then waited for the next restart. Now a switch only listens to a tap or a slide to the side.

## 2.17.4: As many frames as your screen can show (2026-12-31)
- Improved: with a mouse, the highlight in the menus follows your mouse right away when you slide it. It was a little behind.
- Improved: the thin scroll bars ask less of the browser, so there's more room for screens that show hundreds of frames a second.
- Fixed: on a fast screen, a swipe that started on a switch glided on too far, and a list you drag something in scrolled along at the wrong speed.

## 2.17.3: Smooth on an iPhone (2026-12-31)
- Improved: on an iPhone with a 120 hz screen, scrolling in the lists, the console, the chat and the history is as smooth as the rest of the phone.
- Fixed: in the app on an iPhone, the page bounces at its top and bottom again.
- Improved: on a phone, the bars at the top and bottom are real glass again, and a list fades at its ends where there's more.

## 2.17.2: Tightened up (2026-12-31)
- Security: a harmful mod on your server could make the panel read files that only the computer itself may read. Now it can't. Nobody could do this from outside, or as a helper.
- Fixed: looking for updates now works with more than 200 mods, plugins and datapacks, and it's faster, because the panel asks Modrinth far fewer questions.
- Fixed: a modpack keeps its own name. When the panel left out a library that nothing needs, the pack got that file's name.
- Fixed: in the settings files of mods, a slow answer could show up in another file you opened meanwhile. What you type while it saves now stays too.
- Fixed: after a short hiccup, "nobody can join yet" didn't come back until you opened the page again.
- Improved: a console password that can't be read no longer keeps the panel from starting. Only that server's console doesn't work then.
- Improved: signing in on two devices at the same moment is always remembered.

## 2.17.1: Lists that catch your finger (2026-12-31)
- Fixed: on an iPhone, a swipe on a list right after you stopped the page moved the page again. Now it moves the list, and so do the console, the chat and the history.
- Improved: on a phone, a swipe that reaches the end of a list stops there, and the page doesn't move along. Swipe next to the list to move the page.
- Fixed: in a console with a lot in it, the lines no longer move away while you read further up.

## 2.17.0: Calmer, roomier, and lists that scroll (2026-12-31)
- Changed: long lists scroll by themselves, and "show more" is gone: mods, datapacks, plugins, Zomboid mods, what's in a modpack, a player's visits and backups. New mods and ones with an update stay on top.
- Changed: when the next backup is and when the last one was copied is at the end of the list of backups.
- Changed: fewer lights. How a server is, is next to "online for", and not at its name in the top row as well.
- New: the menu where you order and rename your servers has a light for each of them, so you see how all of them are.
- New: a light next to the arrow of that menu when a server needs you: red if it crashed or stopped answering, orange if it crashed and is starting again. It goes away once the server is back, or once you close the message about the crash.
- Changed: "invite friends" is a button. On a phone it's on the overview, across from "now / 24 hours", so the server's name has more room.
- New: on a phone, an orange light next to your pc's name says that a new version is out. It's in the menu there, next to the version, and one press brings you to it.
- Improved: more space between the parts of a page and around each setting, on every device.
- Improved: on a phone, a long server name is smaller, so it doesn't fill the screen.
- Improved: with a mouse, scrolling down the page no longer gets stuck in a list, the console, the chat or the history on the way.
- Improved: scrolling is smoother on a phone. The bars at the top and bottom look the same, but don't blur what's behind them any more.
- Fixed: a new line in the console, the chat or the history no longer pulls it back down while your finger is on it.
- Fixed: the message about a crash went away after three days, also when the server was still off.
- Fixed: on a tablet, "now / 24 hours" was almost against the numbers above it.

## 2.16.0: More history at a glance (2026-12-31)
- Changed: on a computer, the history shows more lines, and the whole overview fits in the Windows app's normal window, with the box where you type commands.
- Changed: on a phone, backups are right under the numbers of your server, above the console and the history.
- Changed: when the next backup is and when the last one was copied is under "older backups". A copy that's late or failed still shows right away.
- Changed: on a computer, search and filter in the history are there once you make it bigger. On a phone nothing changes there.
- Improved: lines in the history are shorter. A long one takes two lines until you make the history bigger.
- Changed: "get it" next to a mod with an update is gone. The button above the list downloads all of them.

## 2.15.0: Room to scroll (2026-12-31)
- Changed: on a computer, the list of settings and the settings you're working on scroll by themselves. One stays where it is while you scroll the other.
- Changed: with a mouse, scroll bars are a thin line that's only there while you scroll, everywhere in the panel. While it's there, you can drag it.
- Changed: "edit as text" is at the end of each section that has a file, on a computer and on a phone. It opens the file at that section, and "back to the normal view" brings you back.
- Improved: the box with what you changed folds up when you search or pick a section, so it isn't in front of what you're looking for.
- Changed: once a friend has joined, only they can change their name, in the settings under "sign-in". Until then you can still fix the name on the invite.
- Fixed: the ⋯ menu of a player closed by itself when someone else joined or left.

## 2.14.0: Safer, and everyone by name (2026-12-31)
- Security: people who help run your server see less that's only yours. Passwords, keys and addresses that a game or a mod writes in its log are hidden from them, also in the answers of the full console. If you have helpers, please update.
- Security: the history shows helpers what happened with the server. Sign-ins, invites, devices and the computers that keep your copies are only for you.
- Added: the history says who did what, like "Alex restarted the server", and the chat in the panel says who wrote a message as [Server].
- Added: you and your friend can both change that name later. The newest one shows everywhere, and they can still sign in with the one from before.
- Added: the invite says that your friend chooses their own passkey or password, and that you never see it. They can change their name when they join too.
- Fixed: pressing the words of a setting could reset it. Now it does the same as pressing its switch or menu.
- Fixed: helpers got a message that only the owner can do something, when they had only restarted the server.
- Fixed: "sign out" said you were signed out when the panel hadn't answered. Now it tells you to try again.
- Fixed: when someone else signs in on the same page, it starts over, so nothing of the person before is left on it.
- Improved: screen readers say the name of every setting.

## 2.13.0: Clearer and calmer (2026-12-31)
- Changed: "invite friends" first asks what it's for: to play, or to help run your server. Both get you something to send. "panel access" in the settings opens the same window.
- Added: when you pick a role for someone, you see what they can and can't do. For someone who's already in, it's under the ⋯ next to their name.
- Changed: using a web address of your own instead of numbers has steps of its own, for one you have and for a new one, and tests it at the end.
- Improved: everything that's still loading says so, with a small wheel and a few words. Before, pages could stay empty, and boxes jumped in later.
- Improved: the picture of the connection to your friends is always there, and moves while your router is checked.
- Changed: what waits for a restart or isn't saved yet has a normal "cancel" instead of a red "discard". One change is named in full, like "lithium will be disabled", and goes back right away. More of them ask first.
- Improved: on a phone, scrolling over a switch, a button or a field no longer presses it, and a tap that stops the page doesn't either. Sliders move by their knob. Sliding through the menus works like before.
- Changed: "deop", "make normal player" and "unban" ask first.
- Improved: windows, messages and the progress circle fade out instead of vanishing, on iPhones too. Emptying the trash shows a little trash can.
- Fixed: after switching servers, the players page could show the other server's players for a moment.
- Fixed: while the game rules were loading, the settings said to start the server, also when it was on.

## 2.12.0: Modpacks in your own world (2026-12-31)
- Added: a modpack that's out for your version can go in the world you have. Your world and your own mods stay, and other packs still get a new world.
- Added: one switch for all of a pack's mods. A mod that your other mods need stays on, and removing a pack only takes what it added.
- Added: a pack's own settings for its mods come along. Yours are kept, and come back when you disable or remove the pack.
- Added: adding a pack leaves out what a server has no use for: mods that only run in the players' own game, and libraries that no other mod needs. The mod list says which.
- Added: "check for updates" also says when a pack in your world has a new version, with "get it" next to it.
- Added: the name of a mod, plugin or datapack opens its page. For zomboid that's its page on the workshop.

## 2.11.0: One thing at a time (2026-12-30)
- Changed: inviting friends, worlds and saves, and adding mods each have a window of their own. It shows one thing at a time, and ends with a green tick that says what happened and what's next.
- Changed: "invite friends" is at the top of every page. It shows your server, your router and your friends, and where it stops if they can't get in. The message to send them is ready to copy.
- Changed: every mod, plugin and datapack has a switch, and the title says how many are enabled. The separate list of disabled mods is gone.
- Changed: what waits for a restart is in one bar at the bottom of the game page, by name, with "discard" and "apply and restart".
- Added: if something has to be solved before a restart, it's at the top of the game page, and the bar brings you there.
- Changed: a new world only asks for a name and a version. Everything else is under "more options".
- Changed: questions have a button that says what it does, like "restore backup", and "cancel" next to it.
- Added: a light next to each server's name at the top says if it's on.
- Improved: "restore" is right on your newest backup, which also says when the next one is made. A player's page has kick, ban and the rest in plain sight.
- Improved: the overview switches between "now" and "24 hours", and shorter names say the same: "memory", "disk", "setup".
- Improved: an empty list says what goes there and how to add the first one.
- Fixed: searching for mods didn't work in the demo on the website.

## 2.10.0: Settings that make sense (2026-12-30)
- Changed: every setting of minecraft and zomboid has a short, standard name, often the one the game uses itself.
- Changed: numbers have their unit in the field, like "20 players". Where a number means something else, like 0 for never, you pick it from a menu, and "custom" is there for a number of your own.
- Changed: zomboid's loot settings say how much it is, from "none" to "abundant", next to the slider.
- Changed: adding a passkey, changing your password and setting up two-step sign-in each happen in one window with the steps in it. It ends with a big tick that says what changed and what to do next time.
- Added: the list of passkeys says which one is this device, and when each was last used.
- Added: the whitelist is a switch in the settings too.
- Added: a setting you changed shows its default, with "reset" next to it. What does nothing yet is grey, and says what to turn on first.
- Added: after saving, the bar says "saved", and has "restart now" if the server needs that.
- Improved: zomboid's preset menu shows the preset your world is on now.
- Improved: things are where you'd look for them. Zomboid has a section for farming and animals, and what only counts for a new save has its own group.
- Changed: a few pages in settings have a new name. "who has access" is "panel access", and "your devices and sign-in" is two pages now: "devices" and "sign-in".

## 2.9.1: Always at hand (2026-12-30)
- Changed: the history's search and filter are always next to it again, just like the console's, so you don't have to make it bigger first.
- Fixed: with many servers in the row at the top, tapping a long name that was partly out of view could open the server next to it.
- Fixed: on a narrow phone, a server name longer than the row ends in dots, instead of being cut off on both sides.

## 2.9.0: Room for more servers (2026-12-29)
- Added: you can have several servers of one game, each with its own world, settings, mods and backups. Open the servers menu, press "add another server" and pick minecraft or zomboid. The panel says how much memory is left for it.
- Added: a server you added can be deleted. Stop it, press its × and type its name. It goes in the trash first, so you can put it back until you empty the trash. The first server of each game can only be taken off the list.
- Added: you choose which servers each person sees, when you invite them or later under "who has access". A new server stays hidden from the people who are there already, until you turn it on for them.
- Added: passkeys. Sign in with your face, fingerprint or pin instead of typing your password. Add one in settings, under "your devices and sign-in". It works at the address you add it at, so if you open the panel at two, add one at each. Your password keeps working as the backup.
- Changed: a small arrow right after your servers' names opens the servers menu. It takes the place of the icon at the top right.
- Changed: the overview has more breathing room. On a computer, what fills the disk is behind the arrow on its card, like on a phone. The history's search and filter show once you make it bigger.
- Improved: other computers can keep copies of every server's backups. Zomboid and minecraft servers you add need the newest copy script there: set it up once more, and the panel says so if that's left to do.
- Fixed: a long world name no longer pushes "change" to the next line. It's cut short, and you see the whole name in the menu that "change" opens.

## 2.8.0: One app for every pc (2026-12-28)
- Added: the phone app can show your other pcs too, and the panels of friends who invited you. Press the name at the top, then "add another pc", and paste an address or an invite. After that you switch with one press. Both panels need 2.8.0 or newer.
- Added: a light next to each pc says if it's online. You can rename them, drag them into order and take them off the list.
- Changed: on a phone, that menu is always there, also with one pc. The version and "sign out" are at the bottom of it, so "sign out" isn't in settings any more. It only signs you out of the pc you're looking at.
- Changed: the servers icon at the top right gets a circle while its menu is open, like search and filter.

## 2.7.0: Any version, any mods (2026-12-28)
- Added: a new world can be on any version of minecraft, back to 1.7.2. It gets its own mods and settings and the right java, and the world you have keeps its own. You can switch between them any time.
- Added: modpacks, in a section of their own. You see which one is enabled, and press "enable" or "disable" to change that. Each has its own world, so they can't clash with each other or with your mods, and your own world and mods wait for you.
- Added: the arrow on a modpack opens its list of mods, with the version of each and the game it is for, and how your own mods go with it: which are in it too, which aren't compatible, and which aren't made for its version.
- Added: forge. Its makers ask programs not to download it, so the panel opens forge's page for you. You give it the file you get there, and the rest goes by itself.
- Added: when a mod needs a newer java, one press gets it.
- Added: neoforge, for the mods that are only made for that. Pick it when you build a server, or under "change" on the game page.
- Added: when you switch between fabric and neoforge, every mod gets its file for the other one. The few without one are disabled, and you see which before anything changes.
- Added: when a server crashes, the overview says why in plain words, and offers what helps, like disabling the mod it came from.
- Added: "invite friends" on the players page has everything someone needs to come and play, with a message ready to paste. It replaces "how to join", so the whitelist is right next to the players. If your internet provider is what keeps friends out, it says what you can do about it.
- Added: the icon at the top right manages your servers. Drag them into order, rename them, hide the ones you don't use, or add one. A hidden server keeps running if it's on. The × takes a server off the list: its files, worlds and backups stay, and "add" brings it back.
- Added: a new panel first asks which game you want.
- Changed: the server memory page is a lot simpler. Every server has its own line of blocks, 1 gb each, and so does what's free to allocate. You press − or +, and one sentence says what that amount is good for. It stops at what your pc can really give, and it says when two servers can't be on at the same time.
- Changed: on a phone, performance, memory, players and disk are four cards too, two by two. Press players or disk to see more.
- Changed: on a phone, "sign out" is at the bottom of settings.
- Improved: a long list of disabled mods has thinner rows, and shows ten at first.
- Improved: "add mods" and the check before a restart know which of the two your server runs. A mod for the wrong one says so.
- Improved: the pictures on the overview move smoothly when a number changes, and "last 24 hours" stays in place.
- Improved: every amount under "disk used" says gb or mb.
- Improved: the first install checks the signature of the release, like updates do.
- Improved: the eye in the password box matches the other icons.
- Fixed: the players menu says "op", "deop" and "remove" again.

## 2.6.0: Easier on the eyes (2026-12-28)
- Changed: on a computer, performance, memory, players and disk each have a card of their own on the overview, with wider bars and graphs. They were in one line, and ran into each other. "last 24 hours" is above them.
- Changed: logs on the overview are called history.
- Changed: on the game page, mods and datapacks are next to each other on a computer.
- Changed: worlds and saves are in the version section of the game page. "change" opens a "choose a world" box that shows the one you're playing now, with a "switch to this world" button on each of the others.
- Changed: "new world" opens its own box, and says what copying your datapacks to it does.
- Changed: mods and datapacks say "enable" and "disable" instead of "turn on" and "turn off". "1 mod is disabled" opens a box with everything that's disabled, each with an "enable" button.
- Changed: mods and datapacks are listed by name, with the disabled ones at the bottom.
- Changed: on a computer, dropdown lists look like the rest of the panel, in chrome, edge and the windows app.
- Fixed: the progress window closes by itself a few seconds after the work is done, also when you unfolded its steps. It stays when something went wrong, and while you point at it.

## 2.5.0: Clear settings, easy invites (2026-12-28)
- Changed: inviting someone to help you run the server is one step. You press "invite" and get a link that works from anywhere. The first time, the panel asks if it may open an address on the internet for that. The switch for it is gone.
- Improved: if tailscale isn't set up yet, or still wants your yes, the invite says what to do, and the link shows up by itself after that.
- Improved: the address closes by itself when nobody has access any more and no invite is waiting. You can also close it yourself, under the list of people.
- Kept: if the address was closed, this update doesn't open it. "let them in from anywhere" under the list does, after a yes. For someone at your home there's still a code.
- Improved: every setting and menu has been gone through. About 180 names and explanations are clearer, on always means on, and times are in seconds or minutes.
- Added: "new world" asks what kind of world, if it has villages and other structures, and if it's hardcore. Those were settings that did nothing for the world you have.
- Added: change your password in the panel, under "your devices and sign-in".
- Changed: taking someone off the whitelist also sends them out, if they're playing and the whitelist is on. Its switch is only on the players page now, and works while the server is off.
- Improved: for a resource pack you only fill in the link. The panel does the technical part, and the message for players is plain text.
- Removed: the padlocks on a few settings. 30 settings that only experts need are under "edit as text" now. The ones you changed stay on the page.
- Fixed: a server without paper offered paper as a mode, and that never worked. The choice is gone.

## 2.4.5: Tidier (2026-12-28)
- Changed: removing a mod or a plugin removes its settings too, at the same restart. A plugin's own data goes with it. All of it waits in the trash, so putting the mod back brings its settings back. Updating a mod or turning it off keeps them, and so does anything the panel can't match to that mod for sure. What a mod did in your world stays.
- Removed: "other settings files" on the game page. You only see settings of what you have installed, in the menu next to each. On paper, its own settings have a button under the plugins.
- Fixed: settings of mods that come packed inside another mod are in the menu of that one.
- Fixed: on a phone, the patch notes and the panel's questions stay clear of the notch and the bar at the bottom. The title and the close button were nearly under it.
- Fixed: the arrow in the patch notes goes to the next version on the first press, and leaves some room above its title.

## 2.4.4: Memory you can trust (2026-12-28)
- Changed: server memory on the overview is about what you set. 4 gb is 4 blocks, for both games, and what's filled is how much of that the game itself uses. Before, it also counted what running the game takes on top, so it looked fuller than it was. The graph of the last 24 hours starts again with this number, so it's back after a day.
- Added: when performance, server memory or the disk gets close to its limit, the end of its row turns orange, and a line says what helps. For memory that's only when the game really needs nearly all of it, not when it's full for a moment.
- Improved: where you set the memory, it says how much running the game takes on top of that.
- Fixed: with a zomboid server on, the picture of this pc's memory counted part of it twice, so another server could seem not to fit.
- Changed: opening the app always starts with how it is now, not with the last 24 hours.

## 2.4.3: Also while it's off (2026-12-28)
- Fixed: server memory on the overview was an empty space while a server is off, and always for zomboid. Now you see its blocks, like the other rows.
- Improved: server memory for zomboid also says how much it may use and how much is free, counted with what running the game takes besides.
- Improved: "last 24 hours" says it more clearly when the server is off: it has to be online for at least 2 hours.
- Added: the demo's zomboid server has a game page too, with mods, saves and an update to try.

## 2.4.2: From the first hour (2026-12-27)
- Changed: server memory on the overview is a row of blocks, one for each gb, so you see how much is in use without reading. It's right under performance now.
- Improved: "last 24 hours" switches quicker and smoother, and only what has a graph moves. The disk stays as it is.
- Improved: on a new server the graphs start after two hours and always fill their whole width. Before that, pressing "last 24 hours" says how long it still takes.
- Fixed: the top number next to a graph stays when you move over the graph. What you point at stands a bit higher now.
- Fixed: right after an update or an install, "last 24 hours" could move things without showing a graph, or show an almost empty one.

## 2.4.1: One overview (2026-12-27)
- Added: performance on the overview has a graph like the others: how close the game is to its limit.
- Added: "last 24 hours" on the overview switches all the graphs to the last day, with the peak of each and a small scale next to it. Move your finger or mouse over one to see the amount and the time.
- Improved: performance, players, memory and disk each have an icon and a shape of their own, and they start and end on the same lines. Every amount says if it's gb or mb.
- Changed: who's online is behind the arrow next to the number of players.
- Added: the patch notes have an arrow that jumps to the next version. The console, the chat and the logs have the same one, to jump to the newest line.
- Added: "how to join" says which minecraft the server runs.
- Fixed: the bars of the player graph are all the same width, with the same space between them. On many screens some looked wider than others.
- Fixed: a new zomboid server tries again by itself when steam stops early, which it often does the first time.
- Improved: on a linux that's too old, the install says which versions work.

## 2.4.0: Mods and friends (2026-12-27)
- Added: "add mods" finds mods for you. Search all of modrinth from the game page, or paste a link. You only see what's made for your version, and what a mod needs comes along by itself. It works for plugins and datapacks too.
- Added: this works for older versions of minecraft too, from 1.14 for mods and 1.13 for datapacks. What a mod needs comes along even if its page doesn't say so, and you're told when one needs a newer java.
- Fixed: a new server of minecraft 1.17 gets a java that exists.
- Added: with every mod you see if your friends have to install it as well, and "show server-side mods only" leaves those out.
- Added: the settings files of your mods and plugins. A mod that has them says "settings" in its menu, and you edit them right there. You can always bring back the version before.
- Added: "server memory" in the settings. You see what each server needs, what they need together and if that fits on this pc. A short guide helps you pick, and you change it right there. It goes in the next time the game starts.
- Improved: when a server doesn't fit next to the ones that are on, you see the same picture, and the panel offers to turn the other one off first. Players on it get their countdown.
- Added: "disk used" on the overview shows what fills it: your worlds, your backups and the rest, and how much is free.
- Improved: players on the overview are a bar for each hour of the last day, and server memory is a strip that shows how full it is, with the peak of the last 24 hours in gray. Press "last 24 hours" to see how the memory went.
- Improved: the overview's numbers are easier to read at a glance. On a phone everything starts at the same line, and who's online is right under how many. With many players it shows the first few, and the rest are on the players page.
- Improved: what waits for the restart has its real name in the list, instead of its file name.
- Improved: adding a file of your own is still there, under "use a file". Dropping it on the page works like before.
- Added: "getting your friends in", on the players page. It checks from outside if friends can reach your server. If not, it takes you through it one step at a time, and says at the end if it works, with a message to send your friends. If it doesn't work yet, it says what to try.
- Added: many routers let the panel open the way for your friends, and then it's one press. For the others, every number you need is there to copy.
- Improved: "how to join" starts with the address to send your friends, and says when it was last checked.
- Added: a new owner is asked on the overview if anyone will play from outside their home, so friends don't get stuck at the router.
- Improved: a moderator you allow the console gets the stop button too. The console could already stop the server, and this way players get their countdown. Without the console, a moderator can only start and restart it.
- Added: a web address of your own, like play.example.net, for your friends to use.
- Added: the panel says so when your internet provider shares one address between homes, and what to ask them.
- Improved: a new zomboid server leaves your router alone until you press that. The game used to open its ports there by itself.
- Improved: "who has access" says what each role can and can't do, and what someone can do with the full console before you allow it.
- Improved: "invite links work from anywhere" is called "people you invite can open this panel from anywhere" now, so it can't be mixed up with playing.
- Safe: only the game's own ports open, never the panel's or a console's. If this computer is gone, most routers close them again within two hours.

## 2.3.0: Easier to get in (2026-12-27)
- Improved: the overview is one piece again. The players and memory charts of the last 24 hours are at the top, next to their own numbers.
- Added: a new server lets nobody in until there's a name on its whitelist. The overview says so now, with a button to add yourself.
- Improved: an invite that's only a code says where it works, and one button turns it into a link that works from anywhere.
- Improved: a friend who opens an invite link reads what it's for, and what a passkey is.
- Fixed: opening your invite link again, after you joined with it, told you to ask for a new one. Now it opens the panel, or lets you sign in.
- Fixed: after a restart of your own, the panel sometimes said again that earlier changes were in.
- Fixed: a zomboid server that crashed hard stayed off. It starts again by itself now, like minecraft does.
- Improved: while a server is built, you see what it's doing and how far it is. The technical lines are under "show the details".
- Improved: "how to join" has a way to the steps for friends who aren't at your home, and the first page says what to do when you lost its code.

## 2.2.0: Straight to the console (2026-12-27)
- Improved: the top of every page is a lot smaller. On the overview you see how it's doing, who's on and the console without scrolling, and on a phone it all sits closer together too.
- Improved: the overview only has what you need to run your server. What the console can do, you do there: type a few letters, and it suggests the rest.
- Improved: zomboid's console also finds a command by what it does. "heli" finds chopper, and "clear" finds stopweather.
- Improved: the page's own code is a third of its old size, so it opens faster and asks less of your phone.
- Improved: the lines of the last 24 hours have a place of their own at the bottom of the overview, and they're wider.
- Fixed: on the players page, the whitelist stood a bit lower than the list next to it.
- Fixed: a world of a few gb says so, instead of "3900 mb".
- For who makes something with the panel's api: it's version 2 now. API.md says what's in it.

## 2.0.1: Dressed again (2026-12-25)
- Fixed: a zomboid player who carried a stack of the same thing, like nails, lost their clothes on their page and turned into one smooth blob. The panel reads their clothes again, and how long they've survived.
- Improved: when the panel can't tell what somebody wears, they get a plain shirt, trousers and shoes.
- Fixed: black and leather trousers, aprons, some vests and jackets, and the school bag were missing on zomboid players.
- Improved: the windows app's first page says "connect" now, instead of "open it". You get it with the app's version 2.1.0.

## 2.0.0: Two games, one panel (2026-12-24)
- Added: minecraft and project zomboid are both complete now, played on and tested. That makes it 2.0. The windows app 2.0 comes out together with this.
- Added: a new way to set up backup copies on another computer. It's one file to open, it says what to do and how it went, and the panel only shows the steps for your kind of computer.
- Added: when something downloads, the panel says so with an orange light, and with a green one when it's really there. For backups and scripts, only the windows app can see the end. A browser shows that by itself.
- Added: a notification you press opens the server it's about, on your phone and in the windows app.
- Added: a demo to try in your browser, and one line that installs classypanel on a new computer. Both are on the website.
- Improved: before you remove a computer that keeps copies, the panel says that it stops for every game.
- Improved: minecraft's player menu says "op" and "deop" now, like the game does.
- Fixed: the progress wheel jumped a little on every turn while a server started, stopped or restarted. All wheels and progress bars move smoothly now.

## 1.55.0: All together now (2026-12-23)
- Improved: every server goes on and off by itself, and as many as you like can be on together. The panel only stops you when there isn't enough memory, and then it says how much is missing.
- Added: the demo in the windows app has a zomboid server too. You get it with the app's next version.

## 1.54.0: Spring cleaning (2026-12-23)
- Fixed: a password you type in zomboid's console, such as for a new account, no longer shows up in the logs.
- Improved: on the players page the whole row opens a player, not only the name. That's a lot easier to hit on a phone.
- Improved: on a phone, a setting with a long menu has it under its name, so nothing gets squeezed.
- Fixed: the small red buttons are red on a phone too, and small backups say their size in mb instead of "0 gb".
- Fixed: a half-filled form for a new world or a workshop link no longer comes along to your other server.
- Fixed: a few messages talked about minecraft or the chat when they were about zomboid, and if you press restart twice, the panel says it's already restarting.
- Improved: zomboid's chat and players take less work, because the panel only reads the game's logs again when they changed.
- Improved: the guide covers zomboid and everything that's new, and the front page has new pictures.

## 1.52.0: Zomboid from nothing (2026-12-23)
- Added: a new panel can build a project zomboid server too, right from its zomboid tab. Pick the memory and the backup times, agree to steam's terms, and it does the rest. If you have a server already, nothing changes for you.

## 1.51.0: Two worlds, two homes (2026-12-23)
- Added: zomboid's backups can be copied to your other computers too, like minecraft's. It's the same list of computers for both games. One that already keeps copies needs the new script once: press "add a computer" under backups, download it there and run it.
- Added: zomboid's console helps you while you type, like minecraft's. It knows its commands, who's online, and every item, vehicle, skill and server setting, so "additem" and then "axe" is enough.
- Fixed: on a server the panel built itself, computers couldn't fetch their copies.
- Improved: the logs say how zomboid's monthly backup test went.

## 1.46.0: Safe and sound (2026-12-23)
- Added: zomboid's backups can be downloaded, from the menu next to each one, like minecraft's.
- Added: zomboid's newest backup is tested every month, by unpacking all of it, like minecraft's. You hear about it if that ever fails.

## 1.45.0: Stay where you are (2026-12-23)
- Improved: switching between minecraft and zomboid keeps you on the same page. Players goes to players, and an open part of the settings stays open if the other game has it too.
- Added: a "maps" mode for zomboid. It keeps your maps on, with the mods they need, and turns the others off. It's under "change mode" once you have a mod with a map.

## 1.44.1: Call it what it is (2026-12-23)
- Improved: zomboid's game page uses the game's own words. "saves" are the worlds you've played, with their characters, and "maps" is the land: knox country, and what mods add to it.
- Improved: in the box with changed settings, the way back is shorter: "revert to 4".
- Added: "revert all" at the bottom of that box puts everything back to normal in one go. Nothing changes until you save.
- Improved: the whitelist, passwords, the server's name and other things that are just yours don't count as changed settings any more, so "revert all" never touches them.

## 1.44.0: A whole new world (2026-12-23)
- Added: worlds on minecraft and maps on zomboid. Start a new one with a name and a seed, go back to an old one, or throw one away. There's always a backup first, and the world you have is kept.
- Added: every minecraft setting and game rule is in the panel now, also the ones with a number.
- Added: a box above the settings shows what's different from how the game comes. Press it and it unfolds, so you can change them or put them back right there.
- Added: the full body skin on each minecraft player's page.
- Added: zomboid's settings can be edited as text too, for who's used to the files. It's the small link at the bottom.
- Added: "how to join" has its own place on the players page, with buttons to copy the address and port.
- Improved: the settings have a new layout, the same for both games: the basics first, then everything by subject, with one search and one save button for all of it.
- Improved: "add-ons" is called "game" now, with a controller for an icon. Versions, mods, and worlds or maps are all in there.
- Improved: clearer names, the same words in both games, and colors that always mean the same: orange is yours or waiting for you, red can't be undone.

## 1.43.0: Bring your own apocalypse (2026-12-22)
- Added: zomboid has its add-ons page. Paste a steam workshop link and the panel shows what it is and what else it needs, then downloads it. Your players don't have to install anything by hand: steam gives them the same mods when they join.
- Added: zomboid maps, and which one goes on top where two want the same place.
- Added: updates for zomboid and its mods, right from the panel. They download first, and go in when you choose to restart.
- Added: if zomboid doesn't start with your changes, the panel puts the old mods and the world back by itself and tells you why.
- Added: switch zomboid between modded and vanilla, undo the last changes, and a trash for removed mods, like on the minecraft side.
- Added: locks on how many zombies there are and how fast they are, like the ones on minecraft's difficulty and game mode.
- Added: minecraft's players page says how to join too.
- Improved: both games say "none" when nobody is online, and use the same words for making someone an operator or admin.
- Fixed: a zomboid server that hangs while loading can be stopped.

## 1.42.0: Found him (2026-12-22)
- Added: the chat has a search too, for both games: the magnifying glass above it looks through the last 90 days.
- Added: the panel opens on the server you were last on, on each device. Everything else still starts folded up on the overview.
- Added: stubble shows on zomboid players.
- Fixed: zomboid players had no hair or beard and a plain shirt. Now it's their own hair, beard, skin and clothes, and how many zombies they've killed shows too.
- Fixed: zomboid's overview was measuring forever. It shows how busy the game is now, and the memory it really uses.
- Fixed: a player with the same name in both games had the wrong picture in the chat.

## 1.41.0: Dressed to survive (2026-12-22)
- Added: zomboid players show up in what they're wearing: clothes, hats, glasses and bags. It comes from the save, so it's a few minutes behind while they play, and it stays the way they left. Pick the game's textures folder on the players page once more to add the clothes.
- Added: the whole character on each zomboid player's page, from head to toe. It can be poked too.
- Added: how many zombies each player has killed.
- Improved: zomboid's players page explains which name goes on the whitelist, and how to join.

## 1.40.0: Survivors (2026-12-22)
- Added: zomboid has a players page, like minecraft's: who's on, who has played, the whitelist, admins and bans. Add a name, and they pick their own password the first time they join.
- Added: a page for each zomboid player: time played, first visit, deaths, how long their character has survived, and when they were on.
- Added: zomboid's chat, with who joined, left and died. You can answer from the panel, and it goes across everyone's screen. Private, faction and safehouse messages stay private.
- Added: zomboid players show up the way they look in the game, with their own hair, beard, colors and skin. The panel draws them with the game's own pictures, so add those once on the players page, on the computer that has the game.
- Added: survivors have moods too. Go on, poke one. Whatever you do, don't keep going.
- Fixed: loading the page again brings you back to the zomboid tab, if that's where you were.
- Fixed: zomboid's backups no longer say that a copy is missing. Those are only for minecraft so far.

## 1.39.1: Look it up (2026-12-22)
- Added: minecraft's game settings and game rules have the search box too, just like zomboid's settings.
- Added: when what you're looking for is on the other settings page, the search says so and takes you there, for both games.

## 1.39.0: Knox County (2026-12-22)
- Added: the zomboid tab has settings, laid out like minecraft's. The classypanel ones, like notifications and who has access, are the same on both tabs: change one, and it's changed on the other.
- Added: zomboid's game settings: who can join, pvp, safehouses, chat and more. Most work right away, while people play, and the ones that need a restart say so.
- Added: zomboid's world settings: zombies, loot, power and water, skills, cars and more. They wait for a restart, and one of the game's own presets can fill in the whole page.
- Added: both pages show the settings people change most at the top of each section, fold the rest away, and have a search box that finds all of them. What a mod adds shows up too.
- Added: restarts on a schedule for zomboid, once nobody is online.
- Changed: a new zomboid server only lets in people with an account, until you turn on "let anyone join".
- Changed: zomboid's side is updated along with the panel now, without running its own installer again.
- Fixed: before a restore, players on zomboid get their countdown. It was skipped, because the console's answers came one too late.

## 1.38.2: One list (2026-12-22)
- Changed: every settings page is one list from top to bottom now, on a computer as well as on a phone. No more cards next to each other.
- Changed: in game settings, the save button only shows up once you change something.

## 1.38.1: In line (2026-12-22)
- Changed: "who has access" is laid out like the other classypanel settings: the people across the page, and the switch for invite links under them.
- Fixed: on a computer, a player's page has its way back again.
- Added: in the chat, press a player's name or face to open their page.

## 1.38.0: Side by side (2026-12-22)
- Changed: on a computer, settings has its list on the left, and what you pick opens next to it. Every setting is one click away, and there's nothing to go back from. On a phone, each line still opens a page of its own.
- Changed: all of the notification settings are together under "notifications". Two-step sign-in, vibration and the code for your phone are under "devices and sign-in".
- Added: the logs have the console's three buttons: search, only what went wrong, and bigger. On a phone they fill the screen, and on a computer they take the width of the page.
- Added: the console's magnifying glass looks around when you open the search, and the full screen arrows get a white circle while they're on, like the buttons next to them.
- Added: more goes on behind that friendly face. Keep patting to find out what.
- Added: on the players page, a face opens someone's page too, just like their name.
- Added: in the Windows app, all its notification settings are in settings, under "notifications": also when the app is closed, and a test to see what they look like. People you invited get them there too.
- Fixed: for moderators and viewers, settings no longer starts with an empty card.
- Fixed: loading the page again brings you back to the same part of settings, or the same player.

## 1.37.0: Regulars (2026-12-22)
- Added: a page for each player: time played, first visit, deaths, distance, and when they were on. Press a name on the players page.
- Added: press someone who's online, on the overview, to kick, ban or op them, or to open their page.
- Added: search the console. The magnifying glass goes through the last 90 days, also what has long scrolled away.
- Added: restarts on a schedule, every day or once a week, under "backups and restarts" in settings. They wait until nobody has been online for a few minutes, and are skipped if the server was restarted less than 6 hours before.
- Added: download a backup from its menu on the overview. Only the owner can, and never at the friends' address.
- Added: two small secrets. One is in the console, one is a friendly face.

## 1.36.0: One look (2026-12-22)
- Changed: every screen follows the same rules now. The same titles, rows, cards, buttons and spacing, on a phone and on a computer. Orange only marks what is waiting.
- Changed: on a computer, settings is three cards of the same height side by side. Game settings and rules are cards in two columns, each with its name above it.
- Changed: on a phone, the server's name is smaller on every page but the overview, so what you came for is higher up.
- Changed: mods, plugins and datapacks are in view right away. A long list shows its first ten.
- Changed: mods that are off are mentioned in grey, not in a yellow warning. Turning one off is a choice, not a problem.
- Changed: the whitelist has a switch, and its list is dimmed while it's off.
- Changed: the logs are on the overview, under the backups. On the overview, "dashboard" is "activity", and on the add-ons page "details" is "version".
- Fixed: the boxes for adding a computer that keeps backup copies look like all the others.

## 1.35.0: Everything in its place (2026-12-22)
- Changed: settings is a short list now. Each line says how things are, and most open a page of their own. Everything you could set is still there.
- Changed: helpers and "let friends in from anywhere" are together under "who has access", and backup times and copies under "backups".
- Changed: clearer names. "Config" is "game settings", "logs" is "activity", "pair a device" is "your phone and computers", "panel updates" is "updates", "haptics" is "vibration", and the files page is "add-ons". On the sign-in page, "i'm a helper" is "i'm not the owner".
- New: an eye in every password field, that opens and closes with a blink.
- New: small signs of life. Copy and save answer with a tick, the field shakes at a wrong password, the status light pulses once when the server is up, and faces on the overview fade in and out as players come and go.
- Fixed: the copy scripts told you to press "add a computer", and now there is such a button.

## 1.34.1: Quiet at the door (2026-12-22)
- New: apps can ask the panel what's wrong right now, for their own notifications. The Windows app needs this.
- Fixed: strange requests at the friends' address are refused earlier, and don't fill the logs.

## 1.34.0: One link, and they're in (2026-12-22)
- New: "let friends in from anywhere", under settings. Turn it on, invite someone by name, and send them the link. They open it, confirm with their face, fingerprint or PIN, and they're in. No Tailscale, no app and no email address. It's off until you turn it on.
- Only helpers can sign in at that address. Your own account, files, mods, backups and stopping the server stay on your own devices.
- New: helpers can join with a passkey. Without one, a viewer picks a password of 15 letters or more, and a moderator one of 8 and an authenticator app.
- New: you get a notification when someone you invited joins, and the address closes itself when classypanel needs an urgent fix.
- Changed: the full console is a switch of its own for each moderator now, and off for new ones, because the console can make anyone an operator. Your moderators from before keep it. The chat always works.
- Changed: an invite for a moderator works for a day, and one for a viewer for a week.
- Changed: helpers no longer see players' internet addresses in the console and the logs.
- Fixed: the console sends more ways of typing "stop" to the stop button, so players get their warning.

## 1.33.3: A better doorkeeper (2026-12-22)
- Fixed: the limit on wrong passwords and codes is stricter, and counts apart for each device that has signed in before. Updating is recommended for everyone who has helpers.
- Someone else's wrong tries no longer keep you out on a device you've signed in on. A device picks this up at its next sign-in, or within a day of using the panel.

## 1.33.2: Hello, everyone (2026-12-22)
- New: the readme starts with what the panel looks like and three lines to install it, there's a form for reporting bugs, and a page on reporting security problems privately.
- Fixed: on Ubuntu 24.04 and Debian 12, a new Minecraft server was built and started, but the build was then marked as failed, and the backup times picked with it weren't set.
- Fixed: on a new panel, the part that looks up versions couldn't start until the Minecraft server was built.
- Fixed: installing Java for a new server refreshes the list of packages first, and waits if the computer is busy with its own updates.
- Fixed: a harmless error in the log each time the computer shut down with Minecraft running.

## 1.33.1: Ready to share (2026-12-22)
- Fixed: the console's suggestions are made a minute after the panel starts, when they're missing for your Minecraft version. Before, that could wait for the daily update check, or for a visit to the files page.
- Fixed: `/opt/classypanel/allow-copies.sh`, which the readme names for letting a computer keep backup copies, is really there now.
- Changed: nothing in classypanel's own files names a person's computer, server or address any more, and a release that would is refused.

## 1.33.0: An easier first visit (2026-12-22)
- New: on a new panel, install.sh offers to set up Tailscale right away. Say yes, and it ends with an https address that opens on your own computer and phone, and the setup code. No SSH tunnel needed. Say no, and it works like before.
- New: the settings page is in three parts: this server, the panel, and you. So it's clear what changes one server, what counts for all of them, and what's only yours.
- Changed: the console's suggestions are made on your own computer, from your server's own Minecraft version, instead of coming with classypanel. It happens in the background, once for each version, and Minecraft goes first. Until they're ready, a panel that had suggestions keeps the old ones.

## 1.32.1: Never backwards (2026-12-22)
- Fixed: running install.sh from an older copy of classypanel, after the panel updated itself from GitHub, no longer puts the older version back. It says to get the newest first, and changes nothing.
- Fixed: while a pairing code is showing, a moment without a connection no longer fills the page with warnings. It quietly checks again.
- Smaller: some code nothing used any more is gone.

## 1.32.0: The panel from anywhere (2026-12-21)
- New: `deploy/tailscale.sh` lets your own phones and computers reach the panel from anywhere, through Tailscale. Nothing is opened to the internet: only devices signed in to your Tailscale account can get to it, over HTTPS. It asks before it installs anything, and `--off` undoes it.
- New: "pair a device" on the settings page. Press "show a code", point a phone's camera at it, and the phone opens the panel signed in as you. No password to type. A code works once, for ten minutes.
- The panel draws its codes itself, so nothing about your panel goes to another website to make one. Two-step sign-in shows its key as one too, on a computer.

## 1.31.0: Panel updates from GitHub (2026-12-21)
- New: "panel updates" on the settings page. When a new classypanel is out, it says so, and "update" puts it in. The panel restarts for a few seconds once it's in. Minecraft keeps running, and nobody is kicked.
- Every release is signed. Before anything goes in, the signature is checked against the release key that came with your copy, and every file from GitHub against what was signed. A release that doesn't match is never unpacked, and a panel never goes back to an older version.
- It runs as root through its own small service, which checks everything again itself instead of taking the panel's word.
- New for whoever makes releases: `deploy/release.sh` signs one and puts it on GitHub.

## 1.30.0: Bring in a server you have (2026-12-21)
- New: `new-minecraft.sh --adopt /path/to/your/server` takes in a Minecraft server that's already on the computer. Stop it, run that, and the panel runs a copy of it. The folder you had stays exactly as it was, so you can always go back.
- It finds the version from the world itself, and whether it runs Fabric mods or Paper, Spigot or Purpur plugins. The world, settings, port, whitelist, mods and plugins come along, and it gets checked files for that same version, a console for the panel and the panel's backups.
- A new panel's first page says how, under "or bring in one you have", with the line ready to paste.
- Forge, NeoForge and Quilt servers aren't supported yet, and it says so before it changes anything.

## 1.29.1: The first PC keeps its name (2026-12-21)
- Fixed: a key from the very first copy script, named after its PC with -backup on the end, now shows as that PC, like the others from before 1.29.0. install.sh renames it in the SSH key file too.

## 1.29.0: Copies on any computer (2026-12-21)
- New: up to ten computers can keep copies of the backups, and now a Mac or a Linux computer can too, not only a Windows PC. Add them under "backup copies" on the settings page: download the script, run it there, and paste the key it prints.
- The scripts come from the panel with this computer's address already in them. Each computer gets a key of its own, named after it, and that key can only fetch backups.
- The backups page shows when each computer last made a verified copy, and the panel tells you when any one of them falls behind. Remove one from the panel and the server stops letting it in right away.
- Nothing changes for a PC that already keeps copies. install.sh gives its key the PC's name.

## 1.28.0: Paper servers (2026-12-21)
- New: build a Paper server from the first page, or with `new-minecraft.sh --paper`. Paper runs plugins, and runs faster than Mojang's own server. It comes from Paper's own download service, stable builds only, checked against its fingerprint.
- New: on a Paper server, the files page lists plugins instead of mods. Add, turn off, remove and update them from Modrinth like mods, and every change goes through the test start, which names a plugin that doesn't load.
- New: the panel tells you when Paper has a newer build of your Minecraft, and when it supports a newer Minecraft. Both go in with "back up, test and restart".
- A Paper server stays one, and a Fabric or vanilla server can't become one, because Paper keeps the nether and the end in folders of their own.
- Fixed, for Paper: the console, chat, warnings and crash checks read Paper's way of writing its log too.

## 1.27.0: Two-step sign-in (2026-12-21)
- New: turn on two-step sign-in on the settings page. After your password, the panel asks for the 6-digit code from an authenticator app, like Passwords on an iPhone or Google Authenticator. Each code works once.
- Helpers can turn it on for their own accounts too. A new invite code clears a helper's, and if you lose your phone, `sudo python3 /opt/classypanel/panel.py two-step-off` switches off yours.
## 1.26.0: Helpers (2026-12-21)
- New: let other people in, under "helpers" on the settings page. Pick a name and a role, and send them the invite code the panel shows. It works once, for a week. They choose their own password, then sign in with their name.
- Moderators get the console, chat, player actions, and start and restart. Viewers see everything and press nothing. Stop, files, backups, settings and the helpers list stay the owner's, and the panel refuses the rest, not only the page.
- The logs say which helper did what. Removing a helper signs them out everywhere right away.
## 1.25.29: Backup times (2026-12-21)
- New: pick when backups run, under "backup times" on the settings page: once a day, twice a day or four times a day. It says how far back the 12 kept backups then go. The first page asks too, when it builds a server.
- The panel can't change the timer itself. A small service checks the hours again as root and writes them next to the timer, so install.sh never undoes them.
- Fixed: the build's progress showed in lowercase, and an empty error line took up space under the build card.
## 1.25.28: Build a server from the first page (2026-12-21)
- New: on a computer with no Minecraft server, install.sh puts in only the panel, and its minecraft tab builds one. Choose the version, mods or plain and memory, agree to Mojang's EULA, and watch it go. It's the same checked installer as new-minecraft.sh, run as root by its own small service, which checks every answer again.
- Nothing changes on a computer that already has a server.

## 1.25.27: A first page for new panels (2026-12-21)
- New: a new install prints a one-time setup code instead of asking for a password in the terminal. The panel's first page asks for that code, then for the owner's password, and signs them straight in. Without the code nobody can claim it, and after five wrong tries it waits before taking another.
- Nothing changes on a panel that already has a password.

## 1.25.26: Zomboid backups (2026-12-21)
- New: Zomboid backups, like Minecraft's. At noon and midnight and with "back up now", each one read back in full before it counts, and the newest 12 kept. A world that was off and hasn't changed isn't backed up again at noon and midnight.
- New: restore and delete Zomboid backups from its tab. Anyone playing gets a 30 second countdown first, and the world from before is set aside, never deleted.
- Fixed: the history on each tab only shows that server's own backups and restores.

## 1.25.25: A Minecraft server from nothing (2026-12-21)
- New: `new-minecraft.sh` builds a Minecraft server on a computer that has none, then installs the panel to run it. It asks for the version, plain or with mods, and memory, and gets Java if needed. The server comes with the same checked backups, whitelist and console as this one.
- Fixed: stopping Zomboid left a harmless error in its log, because the panel hung up a moment before Zomboid answered.

## 1.25.24: A Zomboid server to try (2026-12-20)
- New: an installer that builds a Project Zomboid server from nothing, for the zomboid tab. It stays off until you start it.
- New: Minecraft and Zomboid take turns. Each refuses to start while the other runs, so they never run out of memory together.

## 1.25.23: Ready for a second game (2026-12-20)
- Changed: what is Minecraft's own, like how the panel asks who's online, talks to players and spots lag, is now in one place (games.py). Minecraft works exactly as before.
- New, not switched on yet: the panel can run a Project Zomboid server. It counts players and sends messages across everyone's screen through Zomboid's console, and "quit" goes through the stop button like Minecraft's "stop". Zomboid itself comes with 2.0.

## 1.25.22: Copy scripts with plain names (2026-12-20)
- Changed: the scripts that keep backup copies on a Windows PC are now in `windows/` as `install-copies.ps1` and `copy-backups.ps1`, and the line they ask you to run on the server is `allow-copies.sh`. A PC that already makes copies keeps working as it is.

## 1.25.21: Your names are settings too (2026-12-20)
- Changed: the name the panel calls this computer, its web address and where backup copies go now come only from servers.json. Nothing of this computer ships with the panel any more. A new install calls the computer by its own name until you give it another.
- Changed: the sign-in page shows that name from the first moment, instead of a fixed one.
- Changed: the backup copy scripts for a Windows PC ask for the server's address when they are first set up, instead of having this one built in.

## 1.25.20: Ready for other computers (2026-12-20)
- Changed: where Minecraft lives, the user it runs as, its unit and its ports are now settings in servers.json, and the installer fills them into the panel's files. Before, they were written into those files. Nothing changes on this computer: the installer fills in the same values as before.
- The project now has a license (AGPL-3.0), a scope for the first public version, and a README in the panel's own look.

## 1.25.19: Your page stays while the app waits (2026-12-20)
- Changed: going to another app and coming back keeps the page you were on, however long you were away. Opening the app again after closing it still starts on the overview.
- Fixed: an iPhone sometimes reloads a web app that waited in the background, and that sent you back to the overview. When the app comes back within 5 minutes of being left, it now stays on your page.

## 1.25.18: Scrolling over the bars (2026-12-20)
- Fixed: a finger that started on the page bar, the tabs at the top or the console and chat switch and then scrolled up or down could make the page stutter or stop, and the glass followed the finger as if you were choosing. Now a finger that moves up or down scrolls the page, and the bar lets go and stays as it was. Sliding sideways along a bar and tapping work like before.

## 1.25.17: Room for the light in pop-ups (2026-12-20)
- Fixed: in the pop-up messages at the top, like "you're on the latest version", the light sat almost against the words. It now has the same space as the server status light.

## 1.25.16: Scrolling over switches, take three (2026-12-20)
- Fixed: on an iPhone, scrolling with a finger that started on a switch or a button could still make it glow or look pressed. Now the pressed look goes as soon as the finger starts to move, and a tap still looks pressed like before.

## 1.25.15: Scrolling over switches, take two (2026-12-20)
- Fixed: on an iPhone, scrolling with a finger that started on a switch could still light the switch up, stop the page and give a haptic again and again. Once the finger moves up or down, the switch doesn't get the finger any more. The page follows the finger and glides on a little when you let go.

## 1.25.14: Scrolling over switches (2026-12-20)
- Fixed: on an iPhone, a finger that scrolled the page but started on a switch, like notifications or a game rule, could flip it and the page didn't move. The same could happen on the buttons that give a haptic, like start, stop and restart. Now a finger that moves up or down scrolls the page, and only a tap flips a switch or presses a button.

## 1.25.13: Sliders let you scroll past (2026-12-20)
- "[Server]" is classypanel orange when you write in the chat, in the panel and in the game, instead of red.
- Fixed: scrolling the page with a finger over the render or simulation distance slider made its knob look held. It only looks held now when you really move it, and if a phone moved the knob to where the finger landed, it goes back when the finger scrolls.

## 1.25.12: Three blinks (2026-12-20)
- At the end of the logo, the cursor blinks three times instead of two before it holds still.

## 1.25.11: An orange status light (2026-12-20)
- The status light for a server that is starting or working hard is classypanel orange instead of yellow, like the rest of what is on its way.

## 1.25.10: A tidy pass (2026-12-20)
- Every fold and menu starts closed when you open the app, also when a phone kept it open in the background for more than a minute. Before, the settings parts you opened stayed open for next time.
- On phones and tablets the buttons of the waiting changes and of the save bar fill the width under the words, side by side when they fit. Before, "save" or "cancel" could end up alone on a second line.
- On phones, "sign out" fades out of the way while the logo plays.
- At the end of the logo, the spin of the "c" slows down softly before it stands still.
- Fixed: after downloading an update the message said it goes in at the next restart. It goes in with "apply update and restart".
- What will happen once it goes in or is saved is classypanel orange now instead of yellow, like "will be added" on the files page and "you have changes that aren't saved yet" under config. Yellow is only for warnings.
- The small "cancel" by a mod or datapack that is waiting is soft red too, like the other cancel buttons.

## 1.25.9: The same words for waiting changes (2026-12-20)
- The save bar in settings starts with "waiting:" too, like "waiting: 1 change not saved yet", the same as the waiting changes on the files page.

## 1.25.8: Always starts on the overview (2026-12-20)
- Opening the panel starts on the overview, with the console, the chat and the logs at their newest lines. A notification still opens the part it's about.
- Coming back after more than a minute away counts as opening it again, so a phone that kept the page around also starts fresh. Settings you're still editing keep their page.

## 1.25.7: Matching save bar and an evenly spaced logo (2026-12-20)
- The bar that shows up when you change a setting looks like the waiting changes on the files page now: a red edge, the words first, a clear "save" and a red "discard changes".
- The dot next to a changed setting is classypanel orange instead of yellow.
- The space after the logo is as wide as the space before it, on computers and on phones.

## 1.25.6: Red buttons match (2026-12-20)
- Every red button is the same soft red now, also in the question boxes, and turns full red when you point at it.
- Removing someone from the whitelist asks first, like removing a player from the list.

## 1.25.5: Remove players from the list (2026-12-20)
- The three-dot menu of a player who isn't online has "remove" now. It takes them off the players list, and also deops them and takes them off the whitelist. Their things in the world are kept, and if they join again they're back on the list.
- "remove op" is called "deop" now, like the command in Minecraft.

## 1.25.4: A calmer apply button (2026-12-20)
- "apply update and restart" is clear like "check for updates" now, and turns white when you point at it, like "yes" in the question after it.

## 1.25.3: Waiting changes in details (2026-12-20)
- The box with the waiting changes is now at the end of details on the files page, right under the update check, instead of floating at the bottom of the page.
- In the box with the waiting changes, "cancel all" is now a red "cancel".
- With one update, everything says "update": the button is "apply update and restart", and the note and messages say one update.
- "apply updates and restart" asks a short yes or no question now, and "no" is red like "cancel". "yes" is clear like "check for updates" and turns white when you point at it. Fixed: words from the page behind could show faintly through the buttons of a question box. It only adds a line when players are online or the backup will be kept, because the progress bars already show the backup and the test.
- After the logo has typed its name, the cursor blinks a couple of times before it holds still.

## 1.25.2: Updates go in at the bottom (2026-12-20)
- After you download updates, there's no separate "apply updates" button any more. The button at the bottom of the mods page says "apply updates and restart" instead, and puts them in together with any other waiting changes.

## 1.25.1: Readable jump button (2026-12-20)
- Fixed: "jump to newest" in the console and the chat turned see-through when you pointed at it, so the text behind it showed through. It stays solid now, and gets a little lighter instead.

## 1.25.0: The logo says its name (2026-12-20)
- Press the logo and it types the name it stands for: "classy", then the "c" turns into the "p" of "panel", then "classypanel". At the end the cursor keeps going after the last letter, curls onto the "c" and knocks it into a spin, and it's the logo again.
- The computer's name and the server tabs follow the letters to make room, and keep working the whole time. While your finger is on a tab, everything waits, so it never moves away from under it.
- On a phone "sign out" steps aside until it's done.

## 1.24.1: The logo turns on the spot (2026-12-20)
- Fixed: the logo moved up a little while it was a "p", and jumped when it became a "c" again. The circle now stays exactly where it is, and the stem of the "p" reaches a bit further down instead.
- The cursor in the logo lines up exactly with the bottom of the "c".

## 1.24.0: The logo has a trick (2026-12-20)
- Press the logo at the top and its cursor starts to flash, while the "c" turns into a "p" and back again. It does nothing else, it's only for fun.
- On smaller phones, "sign out" fits next to the server tabs instead of dropping to a second line.

## 1.23.2: Faster and steadier (2026-12-20)
- Every answer from the panel is about 40 milliseconds faster, because each one was waiting for nothing. You notice it with every press.
- After an update, the app downloads about a quarter of what it did before.
- Opening the panel, checking for updates and showing the players' faces take less waiting.
- When your phone wakes up or the panel is being updated, "can't reach the panel" no longer flashes by. It only shows up if the next try fails as well.
- When the disk is full you can still sign in. Before, that could go wrong right when you need the panel.
- Fixed: looking at the files page just as the server starts with new mods could show an error for no reason.
- Fixed: a game rule could jump back for a moment when you flipped it while the list was loading.

## 1.23.1: The locks click (2026-12-20)
- The locks in the config give a haptic when you press them. On Android it's a small click and a firm one, like a latch falling in, and the other way around when you unlock. An iPhone gives one light tap.
- The lock closes while you press it and clicks shut when you let go, in step with the haptic.

## 1.23.0: The console knows the whole game (2026-12-20)
- The console now suggests nearly everything a command can ask for: mobs, blocks, effects, enchantments, sounds, particles, biomes, structures, advancements, recipes, game modes, scoreboard places and more. Like with items, any word of the name works, and a space is fine instead of an underscore.
- It knows your own server too: teams, scoreboards, datapacks and their functions.
- Numbers come with what they mean, like "1 minute" for an effect, "level 2" or "a full stack". For an enchantment you get the levels it really has.
- Type "@" to pick a group, like everyone online or the nearest mob. Inside the brackets it helps as well: "kill @e[type=zombie,distance=..20]" can be put together without knowing it by heart. The same goes for enchantments and names on an item.
- Where a command needs a place, it offers "~ ~ ~" and says which spot that is.
- The everyday game rules say what they do.
- What you use most often and used lately comes first, in the long lists and among the commands. Each of your devices remembers that for itself, and only the names from the game, never what you said or to whom.
- On a phone, numbers show what they mean on their button, the row fades out at the edge when there's more to swipe to, buttons give a little when you press them, and the next words fade in. While you type, nothing moves.
- Haptics: a light tap in your hand when you flip a toggle, go to another page or tab, or confirm something. Android phones also give one for messages and sliders, which an iPhone doesn't allow. Starting, stopping or restarting the server gives three quick taps on Android, and one on an iPhone. You can turn it off under settings, for each device.
- With a finger, only the toggle itself flips a setting, and no longer the words next to it. So scrolling over them does nothing.
- Notifications no longer have to be unfolded first. Their toggle sits right above the one for haptics. Which devices get them is in the same card.

## 1.22.0: Item names in the console (2026-12-20)
- The console suggests item names too, for "give", "clear" and every other command that takes an item. All of Minecraft's items are in it.
- Any word of the name works: "sword" finds every sword. A space is fine instead of an underscore, so "diamond sw" finds diamond_sword.
- Before you type anything, it shows a few handy ones, like diamonds, food and torches.

## 1.21.0: The console helps you type (2026-12-20)
- The console suggests commands while you type, with a few words about what the everyday ones do. After a command it suggests what can follow, like the game modes or a player.
- Player names are filled in too. Who's online comes first, and you only get names that make sense: "pardon" shows who is banned, and "deop" shows operators.
- On a computer it's a list above the box. Tab fills in the first one, and the arrow keys go through them. On a phone it's a row of buttons above the keyboard.
- Nothing is sent until you send it. Enter always sends exactly what's in the box.
- A command that couldn't be sent stays in the box, so you don't have to type it again.
- Going back through earlier commands with the arrow keys no longer loses what you were typing.
- Switching servers during an update check can't show the answer on the wrong page any more.

## 1.20.1: Drag the page bar on a computer too (2026-12-19)
- You can click and drag the highlight in the page bar (overview, players, files, settings) with the mouse, the same way as the minecraft and zomboid one. Before, that only worked on a phone.

## 1.20.0: Drag files in, and a bigger console (2026-12-19)
- Drag mods and datapacks from your computer onto any page of the panel. Jar files go to mods, zip files to datapacks, also several at once. They wait on the files page until you restart, like before.
- The arrows next to the console and the chat make them bigger. On a phone they fill the screen, with the text box right above the keyboard. The window grows out of its place and slides back into it, and the glass looks the same all the way. On a computer the box gets taller, and stays that way until you change it back.
- The arrows jump apart or pinch together, and the three lines of the filter button turn into a funnel while the filter is on.
- If the panel ever gets stuck on the logo while opening, a "try again" link shows up after ten seconds.
- The chat has the same colors as in the game: yellow when someone joins or leaves, green and purple for advancements, white for deaths. Names have the color players picked in the game. A new color can take a few minutes to show up.
- Sliding the glass highlight with your finger is smoother: it moves in step with the screen, and doesn't jump when you start or let go.
- The distance sliders under settings have no hard line inside the glass any more while you hold them.
- No more second spinner next to the progress card. Start, stop, restart, "back up now" and the other buttons stay pressed in until they're done, and most say what they're doing. Checking for updates, downloading and uploading keep their spinner, because nothing else shows that they're still going.
- The bar at the top has fully round ends, like the page bar.
- Switching between minecraft and zomboid slides the highlight over, the same way as in the page bar. You can also drag it.
- "Edit as text" is now a small link at the top of the config section. The bottom only has "save" and "discard changes", so nothing jumps to a second line when you change something.
- On computers and Android, the app icon has rounded corners and a soft, dark glass background instead of a flat black square.
- The panel does less work while nothing changes, and an upload or update download stays with the server you started it for.
- An upload that gets cut off halfway, for example by a panel update, no longer leaves half a file on the disk.

## 1.19.0: Liquid glass and a new logo (2026-12-19)
- A new logo: a rounder c, finished by a tangerine cursor in the same shape as the panel's toggles.
- With the red gone from the logo, red stands out where it matters: problems and deleting. "Waiting" is a brighter yellow, and the typing cursor is tangerine like the logo.
- Every button, toggle, slider, menu and text box is now made of the same glass. Buttons light up where you press them.
- Toggles and sliders turn into a clear drop of glass while you hold them.
- The panel feels quicker: pages, lists and what you unfold are there at once, without fading or sliding in. What still moves is short.
- The three dots open a small glass menu that grows out of them. The arrow keys work in it too.
- Opening the panel is smoother: the logo melts into the page, and stays behind the glass as a soft light.
- The console and chat switch has the same sliding highlight as the page bar. You can drag it.
- Pressing beside a window closes it.
- Scrolling takes less work for your phone, because cards no longer blur what's behind them. You can't see the difference.
- The "restore an earlier version" menu is gone from the config section.
- Fixed: on an iPhone, buttons stayed lit after a tap and flashed grey, and pressing long on one selected its words.
- Fixed: on an iPhone, a tap on an empty spot didn't always close the three dots.
- Fixed: the page behind an open window scrolled along.
- Fixed: with the phone on its side, the bars covered a third of the screen. Now they scroll away.
- Fixed: in a narrow window on a computer, the page bar disappeared while you typed.
- Fixed: scrolling with the mouse on a number could change it, and a wrong number didn't get its red edge.
- Getting ready for later: the panel can tell other apps what it is and what each server can do, and a new kind of game is easier to add.

## 1.18.0: Glass page bar, graphs and fewer missed crashes (2026-12-19)
- On a phone, the page buttons are now a glass bar at the bottom of the screen. Tap a page, or slide the highlight to it. On a computer they stay under the header while you scroll.
- The dashboard shows how well the server keeps up, from "running smoothly" to "struggling".
- Small graphs show players and memory over the last 24 hours. Point at one to see a moment.
- The settings page is folded into four parts. The ones you open stay open.
- The panel remembers which page you were on, and the back button goes to the page before.
- Pressing a notification opens the part of the panel it's about.
- The small filter icon above the console shows just the warnings and errors, also older ones.
- "Jump to newest" shows up when you've scrolled up in the console, the chat or the logs.
- You get a notification when your other PC hasn't copied a backup for more than three days.
- You stay signed in as long as you use the panel at least once a month.
- Fixed: after some crashes, the server stayed off without a notification, because it looked like a normal stop. The panel now starts it again.
- Fixed: "back up, test and restart" always took the server offline for the test. Now it only does when memory is short.
- Fixed: you got a notification when an update only had to wait, for example because someone joined.
- Fixed: "restart pending" showed while the server was off.
- Fixed: buttons could keep waiting for minutes after your phone switched networks.

## 1.17.0: Notifications for emergencies (2026-12-19)
- Your phone or computer can tell you when something needs your attention: the server is down or keeps crashing, an update or restart went wrong, a backup or its test failed, the disk is almost full, or memory is running low.
- Switch it on for each device under settings, where you can also send yourself a test.

## 1.16.0: Game rules and patient restarts (2026-12-19)
- Switches for game rules like keep inventory, mob griefing and phantoms, under settings. They work right away.
- A "restart pending" note when you've saved settings that the game hasn't used yet. It says which ones, and it goes away after a restart.
- Restart when empty: when someone is online, the restart button can also wait until nobody has been online for 3 minutes, and then restart once.

## 1.15.1: A clearer name for older settings (2026-12-19)
- The menu next to server settings is called "restore an earlier version" now, instead of "current version".

## 1.15.0: Mod versions and setting locks (2026-12-19)
- Every mod on the files page says which Minecraft version it's for, like the datapacks already did.
- A lock next to difficulty and game mode under settings, so they can't be changed by accident. Press it to lock or unlock. Locked ones are greyed out. It's the same on all your devices.
- Render distance and simulation distance are sliders, with the number next to them.
- Clearer names in the server settings, and three that aren't needed are gone. What they were set to stays the same.

## 1.14.0: Faces for everything in the chat (2026-12-19)
- Players' faces are also next to the messages about joining, leaving, dying, and earning advancements.
- When someone dies, their face turns black and white.
- Clearer descriptions under modded, datapacks and vanilla on the files page.
- A warning under the mode when not all mods or datapacks are enabled. Press it to see which ones are disabled.
- Fixed: the logs under settings showed the newest at the top. They're at the bottom now, so scrolling up goes back in time.
- Fixed: older chat messages were upside down when you opened the panel.
- The panel no longer notes how long opening the app took. That was only there to find the slow start, which is fixed.

## 1.13.4: The logo holds still (2026-12-18)
- Fixed: the loading logo started a little too high on iPhones, and then jumped to the middle.

## 1.13.3: A steadier logo (2026-12-18)
- The loading logo is part of the page itself now, so it's there from the first moment instead of popping in.

## 1.13.2: A lighter background (2026-12-18)
- The glow behind the glass looks the same but is much less work for a phone to draw, because nothing shows until it's done.
- The panel notes how long opening the app took in its own log on the server, to find out what's slow.

## 1.13.1: Opens without the white page (2026-12-18)
- The app keeps a copy of its page on your device, so it opens right away instead of showing white while it waits for the internet. Nothing about your server is kept, and it still updates itself.

## 1.13.0: Players, chat, and a full review (2026-12-18)
- A players page with everyone's face, to op, kick or ban people, undo a ban, and add or remove people on the whitelist.
- The game's chat, in the same box as the console with a switch between them. Players' faces are next to what they say, and you can write to everyone in the game from there.
- Everything the server tells players, like the countdown before a restart, is now a chat message from a red [Server].
- Players always get a 30 second countdown that says why, also when the server is stopped over SSH, the whole computer restarts, or a backup is put back.
- When you stop or restart with people on, you can tap a reason for them to see (update, config or maintenance) or type your own. Without one, they see "Stopping server…" or "Restarting server…".
- Players are told when a backup starts, because it can cause a little lag.
- Typing "stop" in the console points you to the stop button, because that one warns players.
- Restarts and stops can be cancelled during the countdown.
- The noon and midnight backups show in the panel while they run, and the server can't be stopped in the middle of one.
- Buttons show a spinning wheel while they work. Start, stop and restart keep it until the server is really done.
- The details section on the files page shows the version and mode side by side. One button checks for updates, then downloads them, then applies them.
- Backups show the newest one, with the older ones folded away. Every backup except the last can be deleted. The section starts with the latest copy on your other PC.
- The app opens faster, and black instead of white.
- The logo is at the top of the panel and on the sign-in page, with the server tabs right beside it.
- Mods and datapacks with nothing to do are folded away.
- The trash moved to the bottom of the files page, with its own heading and "empty trash" beside it.
- The server settings are switches, menus and numbers now, each with what it does. "Edit as text" still shows the whole file.
- Logs on the settings page: restarts, updates, backups, bans, file edits and sign-ins of the last 90 days, newest at the bottom like the chat. Scroll up for the older ones.
- On the first of every month, the newest backup is unpacked as a test. The backups section says so if that fails.
- Short pop-ups say when something went well.
- The top of the overview is now called dashboard, and no longer shows the next backup.
- The mods tab is now called files, and the config tab is now called settings.
- Version numbers and these patch notes.
- Fixed: turning the whitelist on or off undid settings that were saved but still waiting for a restart.
- Fixed: settings couldn't be saved if the server had restarted while you were changing them.
- Fixed: a laggy server could be stopped without the countdown while people were on.
- Fixed: stopping the server during a backup could spoil that backup.
- Fixed: a server that kept crashing only said "starting".
- Fixed: an open page kept running the old version after an update.
- Fixed: a lost connection could leave the page hanging.
- Fixed: saving a config file moved the cursor, and phones could change what you typed in the console.

## 1.12.0: A logo of its own (2026-12-18)
- The app has its own icon: a c finished by a red cursor.

## 1.11.0: Small animations (2026-12-18)
- A highlight slides between pages, and menus, messages and progress move a little. All off if your device asks for less motion.

## 1.10.0: Separate pages (2026-12-18)
- Config files and the trash have their own pages, and the trash can be emptied.
- The status light is green when the server is online, amber while it's busy, and red when something is wrong.
- Three-dot menus close by themselves.

## 1.9.0: Spring cleaning (2026-12-18)
- One progress circle that unfolds into the steps, and goes away when it's done.
- Questions and errors show on top of the page. Less text and fewer buttons.
- Refreshing is much lighter on the server.

## 1.8.0: Vanilla Tweaks datapacks (2026-12-18)
- Add the zip from Vanilla Tweaks as it is. Only packs that are new or newer go in.
- Shows which Minecraft each pack was made for, and which ones are behind.
- The test start catches datapack errors.

## 1.7.0: Players know what's going on (2026-12-18)
- Chat messages and a countdown before a restart, and a reason on the disconnect screen.
- Anyone who tries to join while the server is off sees a message instead of an error.
- The newest 12 backups are kept, instead of 6.

## 1.6.1: Safer upgrades (2026-12-18)
- Fixed: if someone joined during an upgrade's test, going back could have lost what they played. A new backup is made first now.

## 1.6.0: Live progress (2026-12-18)
- Long jobs show each step, with a timer and a bar.
- Fixed: the test start couldn't unpack its copy of the server.

## 1.5.0: Minecraft upgrades and modes (2026-12-18)
- Upgrade Minecraft from the panel, and switch between Modded, Datapacks and Vanilla.
- Mods are checked against each other, then tried in a copy of the server before the real restart.
- If the server doesn't come back, everything is put back by itself.

## 1.4.0: Mod updates (2026-12-18)
- Finds mod and datapack updates on Modrinth and downloads them.
- Changes go in only when you choose to back up and restart.

## 1.3.0: Files, mods and datapacks (2026-12-18)
- Edit config files, with older versions kept.
- Add, remove and turn off mods and datapacks. Removed files go to the trash.

## 1.2.0: Backups on a second computer (2026-12-18)
- Your PC keeps a daily, a weekly and a monthly copy, each checked against the original.

## 1.1.0: On your phone (2026-12-18)
- Open the panel from anywhere behind the Cloudflare login, and install it as an app.
- Sign-ins last 30 days.

## 1.0.1: A safer stop (2026-12-18)
- The world is saved before every stop.
- Backups can be tested without touching the server.

## 1.0.0: The first version (2026-12-18)
- Status, start, stop and restart, a live console, players, and backups with restore.
