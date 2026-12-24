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
| **overview** | how it's doing, who's on, the console and the chat, backups, logs. The owner makes things happen in the world with the live view on top of the activity: it shows the weather and the time in the game, and pressing it opens the actions |
| **players** | everyone who has played, how to join, the whitelist, bans |
| **game** | the version and mode, mods, worlds, and whatever else belongs to the game itself |
| **settings** | what's changed, the search, the game's sections, backups and restarts, and then the panel's own pages |

- Names in the menu are one word.
- **Something you add or swap** (a version, a mod, a world) is on the game page. **Something you set** (a number, a switch, a choice) is in the
  settings. Something you do to a person is on the players page.
- The panel's own settings (access, notifications, devices, updates) are one and the same on every game's tab.
- The panel opens on the overview of the game you used last, with everything folded.
- Picking another game keeps you on the same page: players to players, a section of the settings to the same section. If the other game doesn't
  have it, you go back a step. So give a section that's about the same thing the same id in every game.

### settings

- One list of sections on the left, one section on the right. On a phone, each is a page of its own. Never deeper than that.
- "the basics" comes first: about ten settings that most people change. They're in their own section as well.
- Sections that several games have keep their name and order: joining, players, *what the game is about* (creatures, zombies), world, loot, chat,
  operators or admins, safety, under the hood.
- In a section, what most people change is at the top. What few people need folds behind "show 5 more".
- Every setting the game has is there. What has no name yet, or is from a mod, is in "other".
- A name makes sense without its neighbors, because the search shows it on its own: "id of the resource pack", not "its id".
- The line under it says what it does, or what off or 0 means. It only says what's normal if the control doesn't show that.
- "settings changed" floats above the list in orange, and unfolds. It's a look at the settings, not a section of them.
- What belongs to a line unfolds under it, with an arrow. A window is only for a question, or for something that needs all your attention.
- "edit as text" is a small link at the bottom, for who's used to the files.
- Nothing is saved until you press save, and one bar at the bottom does that for all sections. It says if a restart is needed. A switch that works
  right away, like the whitelist on the players page, doesn't use the bar.
- The box with changed settings is about how the game plays, next to how its makers ship it: a new world of the official Minecraft server, and
  Zomboid's Apocalypse, which is what its server starts with. Never next to the panel's own choices. Who gets in (whitelist, password, ports), what the server is called and what it's linked to are the
  owner's to fill in. They never count as changed, and "revert all" doesn't touch them. The list is `SERVERS_OWN` in `settings.js`.

## words

- Everything is lowercase, like someone talking. Names of people, worlds and mods stay as they were typed.
- Whole short sentences with a period for explanations. No period for titles, names and buttons.
- Buttons say what happens: "back up now", "add mods", "make world". Not "ok" or "submit". The word is the same everywhere: it's always
  "remove", "check for updates", "whitelist".
- Use the game's own word where players know it: worlds in Minecraft and saves in Zomboid, operators and admins. In Zomboid a save
  is what's been played, with its characters, and a map is the land: Knox Country, and what mods add to it.
- What went wrong comes with what to do next.
- An empty list says "none yet." or "nothing yet."
- If a button needs a paragraph next to it, the button is wrong.

## colors

Black, off-white `#efeeea` and tangerine `#ff8a2a`. The variables are at the top of `style.css`: use those.

| color | means | for example |
| --- | --- | --- |
| off-white, filled | the one thing this page or window wants from you | save, start, make world |
| glass | everything else you can press | restart, copy, add mods |
| orange | yours: changed, or waiting for you. Orange glass is a button about that | changed settings, "revert all", a restart that's needed |
| red | it can't be undone, throws something away, or is broken | delete, discard, a crash |
| green | it's running | the dot next to "online" |

At most one filled button in a card, a bar or a window. Color never says something alone: there are always words with it.

## type, space and shape

- Four sizes of title: the server's name, a section (`h2`), a group in a section (`h3`), a row. Inter Tight for those, Inter for text, JetBrains Mono for
  the console, commands and files.
- A title sits above its card, with its main button on the same line at the right.
- A card (`glass`) holds rows. A row has its name, a gray line under it, and one control at the right. More than one thing to do goes in the `···` menu.
- Cards have round corners of 20 pixels, and buttons and fields are pills. Everything you can press is at least 44 pixels high.
- What floats (menus, windows, the bars) is real blurred glass. What's part of the page isn't, because that slows phones down.
- Icons only where there's no room for words, or next to a word in the phone's menu: filled, simple and one color. Every icon has a label
  for screen readers.

## motion

- Quick and small, between 0.12 and 0.3 seconds. It shows where something came from, and never makes you wait.
- The big effects are for fun, and only happen when you press for them, like a player's picture. They come from the game: a creeper for
  Minecraft, zombies for Zomboid.
- What only the owner uses now and then gets no page of its own. It's a button where you'd look for it, that opens a window. The actions are one (events, in the
  code): the same window for each game, with weather first, then trouble, then gifts. The way in is the live view on the overview. All of it is one button, and a small arrow in its corner says so. It shows the weather and the hour the game has, only moves while you can see it, and is dark while the server is off. A new game brings its own list
  (in `events.js`), a land and its stories.
- **The view is cut from paper.** Every world is a few layers of paper that hang behind each other, with real light on them: the hour colors everything, and
  lamps, fires and windows light whoever walks past. Zomboid's paper is cut with scissors, Minecraft's in squares. The same friend with the orange hat and scarf
  walks through both, with a dog or a cat. The rules: it never stops and never jumps. Nobody pops up or vanishes in the middle of the picture, they walk in or are there already when the view gets there.
  Feet stand still on the ground. What's dangerous is seen first and comes later. Zomboid may be sad and grim, with a drop of blood that's never a person's. Minecraft is gentler. While a
  server is off it's another place, a boarded up house or an old mineshaft, and you see that right away.
  `journey.js` says how a land and a story work, and `stage.js` and `cast.js` have the light and everyone who plays.
- **Everything stands where it could really stand.** A shadow lies on the ground, only under whoever touches it: not in the air, in the water or on someone's back. Whoever walks past a fire, a candle or its smoke walks in front of it.
- **Minecraft is made of blocks.** Animals and creatures there are a few straight boxes in even colors, without speckles, in the measure of the game (`BEASTS` in `cast.js`), and never rounder or more lifelike than that. Hills and caves too. Still our own drawings.
  Nobody walks over water; there's a bridge, a boat or a way around. Whoever rides, sleeps or holds something really sits, lies and grips.
- A gift's name is only its name, in the lettering of its game: square pixel letters for Minecraft, smooth lowercase ones for Zomboid.
- An action plays over the whole page, most of them for about five seconds and never more than eight, on a little paper stage that folds up from the bottom, with
  the weather on threads. You can still read what's under it, and a press or a scroll ends it. Only something that hits, like a shot, shakes the window, and only a little. The
  shapes are our own, look like the thing in the game at a glance, and fit the game: Minecraft's are all squares. There
  are never more than two flashes in a second, because fast ones are dangerous for some people.
- The others use `transform` and `opacity`, so they stay smooth and don't take anything from the server. With "reduce motion" on they don't move.

## a new game

The layout, the search, the save bar, the windows and the wording are there. A new game fills in:

1. **Its settings**, in a file like `minecraft.js` or `zomboid.js`: the sections, the settings with their names and lines, how the game normally comes, and
   the basics. `settings.js` draws them.
2. **Its files and commands**, in a program like `app/zomboid.py`: reading and writing the settings, worlds, players. It checks everything itself.
3. **Its words**: worlds or saves, operators or admins, what you type to join.
4. **Its pictures and effects**: the player's portrait and full body, the reactions. The game's art is never in this repository. It comes from the
   game on the server, or from where the game's makers put it.
5. **What it can do**: the panel hides what a game can't, and never shows a dead button.

Then put it next to the games that are there, page by page. If you can tell from the layout which game it is, something went wrong.
