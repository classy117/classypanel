# how it looks and works

The design guide of classypanel. Read it before you add a page, a button or a game. It's short on purpose: when something isn't in here,
do what the panel already does somewhere else.

## the measure: simple and intuitive

Running a server is complicated. Using the panel shouldn't be. Look at every page as two people:

- **Someone who runs servers already.** Everything is where they'd expect it, nothing is missing, and it takes fewer steps than they're
  used to. They should think: wow, this is easy.
- **Someone who has never done this.** They can tell what they're looking at, nothing overwhelms them, and nothing breaks because
  they pressed it to see what it does.

When the two pull in different directions: show the everyday things, and put the rest one step away. Never leave it out.

Before something ships:

1. Can you say in a few words what this page is for? Does its title say that?
2. Is there a word on it a new owner wouldn't know? Use another one, or explain it in the line under it.
3. Is anything on it twice, or only there because it was easy to add? Take it out.
4. Does the other game have this as well? Then it has the same place, the same name and the same look there.
5. Look at it on a computer and on a phone, with the server on and off, with nothing in it yet, and as a moderator and a viewer.

## the same for every game

**Every game's pages are the same pages.** A game brings its own content, and never its own layout.

| page | what's on it, in this order |
| --- | --- |
| **overview** | how it's doing now and over the last 24 hours, who's on, the console and the chat, backups, history |
| **players** | everyone who has played, the whitelist, bans |
| **game** | what has to be solved first, the setup (game version, kind of server, world), mods next to datapacks or maps, and whatever else belongs to the game itself |
| **settings** | what's changed, the search, the game's sections, backups and restarts, and then the panel's own pages |

- Names in the menu are one word.
- On every page are the server's name, how long it's on, and start or stop. "invite friends" is next to that on a computer. On a phone it's on the overview, across from the switch for the last day, so the name and what's under it have room.
- A server's light is next to "online for", always, in every state (`lightOf`). The names of the servers at the top have none, or you'd see the same one twice. The menu behind the arrow has the light of every server, with the word for it, in the same place as the menu of pcs. Next to other
  words, like "running smoothly", a light is only there when there's something to notice.
- Right of the arrow of the servers there's a light only while one of them needs someone, in the color it has in the menu (`drawTrouble`, `trouble()` in panel.py): red when it crashed and is off or doesn't answer, orange when it crashed and starts again by itself. It's gone once the server is back on, or once the crash message on its page is closed. What someone did or planned, like a stop, a restart or a restore, has no light there, and neither has a hidden server.
- Next to the pc's name there's never a light for how it is: the open menu has those. A pc that's off can't say if that was on purpose. There's an orange one only when an update waits for you, the same as in the Windows app, and in the menu a link next to the version: "get 2.17.0", or "reload to finish" if the page couldn't do that by itself (`waitsFor`). What happens by itself has no light.
- **Something you add or swap** (a version, a mod, a world) is on the game page. **Something you set** (a number, a switch, a choice) is in the
  settings. Something you do to a person is on the players page.
- What the game's own console already does gets no buttons of its own, unless people need it in a hurry or on a phone: start, stop, restart,
  chat, and kick, ban or op. The console suggests everything else while you type.
- The panel's own settings (access, notifications, devices, updates) are one and the same on every game's tab.
- The panel opens on the overview of the game you used last, with everything folded.
- Picking another game keeps you on the same page: players to players, a section of the settings to the same section. If the other game doesn't
  have it, you go back a step. So give a section that's about the same thing the same id in every game.

### settings

- One list of sections on the left, one section on the right. On a phone, each is a page of its own. Never deeper than that.
- "basics" comes first: about ten settings that most people change. They're in their own section as well.
- Sections that several games have keep their name and order: joining, players, *what the game is about* (creatures, zombies), world, loot, chat,
  operators or admins, security (anti-cheat), advanced.
- In a section, what most people change is at the top. What few people need folds behind "5 more".
- A setting has to be worth its place. What only an expert needs is under "edit as text" (`MINECRAFT_SPARE`, `ZOMBOID_SPARE`). It comes on the page by
  itself once it's not normal. What has no name yet, or is from a mod, is in "from mods".
- A setting is in one place, where it works. The whitelist's switch is also in the settings, because people look for it there, with a link to the list. What only counts for a new
  world is in the form that makes one.
- On always means on: "fire spreads" and not "stop fire from spreading". If the game has it the other way around, the page turns it (`flip`).
- Times are in seconds, minutes or hours, also when the game counts in ticks or milliseconds (`per`).
- A number has its unit in its field: "20 players". If some of its values mean something, like 0 for never, it's a menu with those in words and "custom…" at the end.
  A slider is for an amount you judge by feel, and has its number next to it.
- The name is what the game or most apps call it, in a few words, the most important one first. No "set", "manage" or whole sentences.
- What does nothing until something else is on is grey, and says what to turn on first (`needs`).
- A name makes sense without its neighbors, because the search shows it on its own: "id of the resource pack", not "its id".
- The line under it says what it does, or what off means. It's only there if the name isn't enough. The default is there once it's something else, with "reset".
- What few people need is folded in its group. The line that opens it says what's in there.
- "settings changed" floats above the list in orange, and unfolds. It's a look at the settings, not a section of them.
- A list you order yourself is dragged by the dots at the start of a line (`take`): the line follows, the others make room, and the arrow keys on the dots do the same. A finger anywhere else scrolls.
- What belongs to a line unfolds under it, with an arrow. A task gets a window, see below.
- Something with steps, like a passkey, is a line that says how it is now, with one button. The button opens one window with one step at a time (`openWay`), and it
  ends with a big tick: what just happened, and what's different from now on (`wayDone`). Nobody should have to guess if it worked.
- "edit as text" is a small link at the end of each section that has a file, on every size. It opens the whole file at the first setting of that section, and in its place comes the way back. A section with only game rules has none.
- On a computer the list and the section scroll by themselves (`apart`, `roller()`), on a phone it's one page. What moves or gets another name on one size, does on the other too.
- With a mouse, scroll bars are the page's own (`.bar`): a thin line on top of what scrolls, there while you scroll, and gone right after unless the mouse is on it. A mouse that only passes by never brings it up. Never give something a bar of its own.
- A list that can get long (mods, plugins, datapacks, visits, what's in a modpack) is a window that scrolls (`scrolls()`), never "show more". It ends halfway a row, and it fades where there's more. On a phone nothing that scrolls gets a `mask`: it doubles or triples the drawing with every step. So there the fade is a gradient that lies on top and stays put. The page bounces at its top and bottom, like everywhere on an iPhone: never turn that off. The bars there are real glass, like on a computer. What the page scrolls itself in JavaScript runs at 60 frames a second on an iPhone, and what the phone scrolls at 120. So only the switches listen to `touchmove`, and the windows that scroll for the first swipe right after the page moved, never the whole page. What's new or has an update is on top, so nobody has to scroll to notice it.
- A switch only flips for a tap or a slide to the side, on a page that lies still (`overSwitch`). It keeps track of the finger itself, because a row can be drawn again under it, and then the page hears nothing any more.
- Never hold back the frame rate: screens go up to 360 frames a second, which leaves under 3 ms for each. What moves is moved by css or by the browser's own scrolling where it can be. What JavaScript moves goes by the time that passed and never by the frame, and doesn't ask for a new layout while it moves. Only Safari limits this by itself: JavaScript runs at about 60 there.
- With a wheel, a box that scrolls inside the page never takes over a scroll that began on the page (`passing`): it waits for a short rest, or until the mouse goes to it. At its end, the next scroll is the page's. The lists, the console, the chat and the history all do the same. With a finger, what you touch is what scrolls: at the end of a box a swipe stops there, and the page goes on with the next swipe beside it. The scrolling is the phone's own: never switch a box's scrolling on or off there. What helps against accidental scrolls is room: about half the screen beside a box is page.
- Nothing is saved until you press save, and one bar at the bottom does that for all sections. It says if a restart is needed. After saving it turns green, and offers the restart. A switch that works
  right away, like the whitelist on the players page, doesn't use the bar.
- The box with changed settings is about how the game plays, next to how its makers ship it: a new world of the official Minecraft server, and
  Zomboid's Apocalypse, which is what its server starts with. Never next to the panel's own choices. Who gets in (whitelist, password, ports), what the server is called and what it's linked to are the
  owner's to fill in. They never count as changed, and "reset all" doesn't touch them. The list is `SERVERS_OWN` in `settings.js`.

## windows

- One window for each task: inviting friends, worlds, adding mods, a passkey (`showTask`). Its title is the task, its × is always at the top right, and escape or a press
  next to it closes it too. Never a window on top of a window, except a question.
- It starts with what most people need. The rest is folded behind "more options". Something you do somewhere else, like at Steam's workshop, is two or three numbered steps.
- It ends with a green tick (`taskDone`): what just happened, what's next, and the button for that. When you'd add more than one thing, like mods, a green bar counts them and has "done".
- Show how something is with a picture if that's quicker than words: your server, your router and your friends, with a tick or a cross in between (`.path`). A picture is drawn in the page itself: a real panel blocks `data:` pictures in the styles, also when the demo shows them.
- If a button can mean two things, like "invite friends", the window asks that first, with one line under each answer. After that it has an arrow back at the top left.
- Someone who gets a role gets a list of what they can and can't do (`ROLES`), next to the choice. It's what `allowed()` in `panel.py` lets through, so change them together.
- A question (`ask`) says what will happen. Its button says the same in a few words, like "restore backup", and next to it is always "cancel". Never yes and no.

## what waits for a restart

- Changes on the game page wait, and nothing happens to the server until you say so. One bar floats at the bottom of that page: what will change, "cancel", and "apply and restart". One change is named in full ("lithium will be disabled") and "cancel" takes it back right away. More of them are counted, and "cancel" asks first. The bar with unsaved settings does the same.
- Each mod, plugin and datapack has a switch, and the title counts them: "5 of 6 enabled". A line stays where it is when you press it, and says below its name what will happen.
- What stops the changes from going in is at the top, under "solve this first", and the bar's button brings you there.

## words

- Everything is lowercase, like someone talking. Names of people, worlds and mods stay as they were typed.
- Whole short sentences with a period for explanations. No period for titles, names and buttons.
- Buttons say what happens: "back up now", "add mods", "create world". Not "ok" or "submit". The word is the same everywhere: it's always
  "remove", "check for updates", "whitelist".
- Use the game's own word where players know it: worlds in Minecraft and saves in Zomboid, operators and admins. In Zomboid a save
  is what's been played, with its characters, and a map is the land: Knox Country, and what mods add to it.
- It's "default" and "reset", not "normal" and "revert".
- What went wrong comes with what to do next.
- An empty list says what goes there and how to add the first one.
- If a button needs a paragraph next to it, the button is wrong.

## colors

Black, off-white `#efeeea` and tangerine `#ff8a2a`. The variables are at the top of `style.css`: use those.

| color | means | for example |
| --- | --- | --- |
| off-white, filled | the one thing this page or window wants from you | save, start, make world |
| glass | everything else you can press | restart, copy, add mods |
| orange | yours: changed, or waiting for you. Also the end of a row that's close to its limit, with a line that says what helps. Orange glass is a button about that | changed settings, "reset all", a restart that's needed |
| red | it can't be undone, throws something or someone out, or is broken | delete, ban, a crash. never "cancel", or leaving something you didn't save |
| green | it's running, or it worked | the dot next to "online", "saved", the tick at the end of a task |

At most one filled button in a card, a bar or a window. Color never says something alone: there are always words with it.

## type, space and shape

- Four sizes of title: the server's name, a section (`h2`), a group in a section (`h3`), a row. Inter Tight for those, Inter for text, JetBrains Mono for
  the console, commands and files.
- A title sits above its card, with its main button on the same line at the right.
- A card (`glass`) holds rows. A row has its name, a gray line under it, and one control at the right. What people come for is a button they can see, like "restore" on the newest backup. What they rarely need goes in the `···` menu.
- Cards have round corners of 20 pixels, and buttons and fields are pills. Everything you can press is at least 44 pixels high.
- What floats (menus, windows, the bars) is real blurred glass. What's part of the page isn't, because that slows phones down.
- A strip (`roomBar` in `app.js`) is only for a number that's part of a fixed total: disk space. Its parts are off-white and grays, and always have their name and size under it. The parts flow
  into each other like pills on top of each other: each has a round end, and the next one, the free one too, starts in the same curve with a gap of
  1 pixel that follows it. The strip is 6 pixels high (`stripOf`, so all of them stay the same). Memory is in blocks of 1 gb
  everywhere, on the overview and in the settings (`drawBlocks`), because people set it in whole gb: what you set is what you count. In the
  settings everything that takes some has its own line, with its name and how much at it, so nobody has to tell shades of gray apart or look
  them up in a legend. No server can get more than the computer has. Two that only fit one at a time can: then the blocks that are too much are orange, and a sentence
  says that they can take turns. How something went over time is a line (`graph`), or bars
  if it counts whole things, like players (`hourly`). Those are thin, with a bit more space than bar, and every bar and gap is a whole number of the
  screen's own pixels: anything else makes some look wider than others. Gray is what was, off-white is now: that goes for the
  peak in a graph too.
- There's clearly more space between the parts of a page than inside them: 40 pixels between the parts (`--apart`; 44 on a phone, 32 on a computer's overview, so all of it fits in a window), 20 between
  the cards of the overview (12 on a phone), and less in a card. A row of settings has 15 above and under it (`--row`). What belongs to a card, like the switch for the last day, is closer to it than to what comes next. That's how you see what belongs together, so don't make them the same.
- On the overview every number looks the same, one thing on a line: its icon and name, the number, its picture, and one thing to know. Each has a shape of its own, so you know which is which without reading: small lines for performance, a
  block for every gb of memory, a pill for every seat, and a strip for the disk (`marksOf`). They're in that order: what the game asks of the computer, then who's on. They all start and end at the same place (`evenBars`, `sizeUp`).
  Each has a card of its own, with the picture under the number, as wide as the card: four in one line on a computer, two by two on a phone. Four in one
  line without cards ran into one another. Who's on and what's in the disk are folded under the cards, with an arrow on the card of players and of the disk. So all four are as
  tall, and none has an empty end. On a phone "running smoothly" is "smooth", and a press anywhere on those two cards unfolds them.
  When a value changes, the strip stays and only the marks between the old and the new value change, one after the other, in half a second: filling from the left,
  emptying from the right. Not when the page opens, for another server, or with reduced motion.
  Say a thing once: what's free is on the card, so not in the list as well.
  The console has to stay on the first screen, so a new number has to fit there without pushing it down. Try it with nobody on, a full house,
  long names, the server off and a full disk.
- The switch "now" and "24 hours" changes performance, memory and players at once. The disk has no day, so it doesn't move at all. The number at the left stays the one of now. A day has a small scale at its left (`scaleOf`): the top, the peak
  at its real height, and 0. Pointing at a graph or moving your finger over it says the value and the time, with a faint line at that height (`levelOf`).
  Performance jumps around, so its line is softened (`soften`), but the peak is always the real one. Players are 24 bars, one for each hour.
  A picture only changes if there's a graph to show. On a new server the switch is dimmer for the first two hours, and pressing it moves nothing and says next
  to it how long it still takes. After that the graphs show the hours there are, over their whole width, and the switch says how many. Never an empty box.
- Something long that you read from one end, like the console, the chat, the history and the patch notes, has a round glass arrow at the bottom, in the
  middle (`.jump`). It goes to the newest line or the next version, and it's gone when there's nothing further. In the console, the chat and the history, what scrolls out
  at the top fades, so no line is cut in half.
- The console and the history have the same buttons in the same place: search, filter, bigger. Only the small history on a computer has just "bigger", because it shows a few lines. The other two come when
  it's big, and what they did is undone when it's small again (`wholeLogs`), so nothing is left out without you seeing why.
- The overview fits in the Windows app's normal window, 1285 by 820 inside, with the box for commands and at least two full lines of the history. When something is added, look at it at that size.
- Backups are about the server, like the cards, so on a phone they come right under them (`placeBackups`). The console and the history show what happened, so they stay together.
- When the next backup is, and when the last copy was made, is no news: it's at the end of the list of backups. A copy that's late or failed is always in view.
- A long line in the small history takes two lines at most. What went wrong is always there in full, and the big history has all of it.
- Icons only where there's no room for words, next to a word in the phone's menu, or next to the names of the overview's numbers: simple and one color. An icon without a word has a label
  for screen readers.

## motion

- Quick and small, between 0.12 and 0.3 seconds. It shows where something came from, and never makes you wait.
- What comes or goes fades (`fades`): windows, the message box, the progress circle. What was under it moves up after that. Safari removes a closed window at once, so the page keeps it until it has faded.
- A long job shows what's known and never makes up a time or a percentage. Each server learns how long its own steps take (`learn`, `usual`): the middle one of the last five, and nothing before the second. The part of the circle that belongs to the busy step breathes, and the solid line slowly fills it (`stepPart`): with the clock, slower at the end, and only full once the step is done. Then the next part starts from there (`drawRing`). The bars do the same.
- Something that takes a moment to load is there from the start, in its place, and says what it's waiting for. It never pops in later. There's one look for that: a small wheel with a few gray words (`loading`, `waits` and `came` for a box, `looks` for a line, `spin` for a button).
  It shows after a quarter of a second, so what's quick never flickers, and what comes in fades in. If it didn't work, it says so there, with "try again".

## touch

- A real press works at once. A finger that scrolls, or that stops a page that's still gliding, presses nothing: no switch, row, button or field. That's one place in `app.js` (`stopping`), for the whole page.
- The glass menus are the exception: you can hold a finger on them and slide to what you want. They never take part in the rule above (`STAYS`).
- A slider moves when you take its knob, not with a tap on its track.
- What does something to a person or a server right away asks first, unless one more press puts it back.
- The big effects are for fun, and only happen when you press for them, like a player's picture. They come from the game: a creeper for
  Minecraft, zombies for Zomboid.
- Everything that moves uses `transform` and `opacity`, so they stay smooth and don't take anything from the server. With "reduce motion" on they don't move.

## a new game

The layout, the search, the save bar, the windows and the wording are there. A new game fills in:

1. **Its settings**, in a file like `minecraft.js` or `zomboid.js`: the sections, the settings with their names and lines, how the game normally comes, and
   "basics". `settings.js` draws them.
2. **Its files and commands**, in a program like `app/zomboid.py`: reading and writing the settings, worlds, players. It checks everything itself.
3. **Its words**: worlds or saves, operators or admins, what you type to join.
4. **Its pictures and effects**: the player's portrait and full body, the reactions. The game's art is never in this repository. It comes from the
   game on the server, or from where the game's makers put it.
5. **What it can do**: the panel hides what a game can't, and never shows a dead button.

Then put it next to the games that are there, page by page. If you can tell from the layout which game it is, something went wrong.
