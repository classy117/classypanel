# what an app can ask the panel

The page is one user of this, and the Windows app's notifications another. Anything else can do the same. Answers are JSON.
`/api/about` says which version of this list the panel speaks (`api`, now 2). New things can be added without changing that
number, so ignore what you don't know. It goes up when something here stops working as written.

## rules

- Sign in with `POST /api/login`. It sets a cookie that lasts 30 days from the last use. Send it with everything else.
  Keep the second cookie, `classypanel-device`, too, also after signing out: it lets this device have its own limit on wrong tries.
- Every `POST` needs the header `X-Classypanel: 1`, and a JSON object as its body (`{}` when there's nothing to say).
- When something doesn't work you get a status of 400 or higher, with `{"error": "..."}` in words that can be shown to a person.
  401 means: sign in again.
- The panel's own page also sends `X-Classypanel-App: https://...` when another panel's phone app shows it (`/?app=https://...`). A sign-in
  made with that header has cookies of its own, which only work together with the same header. Other apps don't need it.
- `ID` is a server's `id` from `/api/about`. Only offer what's in that server's `can`.
- `me` in `/api/about` and the state says who is signed in: `role` is owner, moderator or viewer. A helper signs in
  with `{"name", "password"}`. A moderator may only use command, rules, player, cancel, whenempty, start, restart, stop and
  the files op `players`. Without `"console": true` in their `me`, command takes only `say` and `list`, and player no op,
  deop or forget, and stop answers 403. A viewer may only read. Anything else answers 403. A server that the owner didn't choose for them isn't in any answer, and
  asking for it gives 404.
- At the friends' address (`"door": true` in `/api/setup` and in a helper's state) only helpers can sign in, and what
  isn't for them answers 404. While it's closed, everything there answers 503.

## the panel

| Request | What it does |
| --- | --- |
| `POST /api/login` | `{"password"}` |
| `POST /api/logout` | |
| `POST /api/password` | `{"old", "new"}`: another password for the owner. It signs everyone out, and answers with a new cookie for this device. Owner only, and not at the friends' address |
| `POST /api/join` | `{"code", "password"}`: a helper's first sign-in, with the owner's invite code. At the friends' address a moderator gets 409 with `"two_step": {"secret", "uri", "qr"}` until `"app_code"` is there too |
| `POST /api/invite` | `{"code"}`: who an invite is for, as `{"name", "role", "host", "letters"}`. It doesn't use it up. Only at the friends' address |
| `POST /api/passkey` | `{"do": "join", "code"}` then `{"do": "joined", "code", "client", "auth", "key"}`, or `{"do": "start"}` then `{"do": "finish", "id", "client", "auth", "signature"}`. That's at the friends' address. At the others it's for the owner only: `start` and `finish` sign in, and once signed in `{"do": "status"}`, `{"do": "new", "password"}` then `{"do": "add", "name", "client", "auth", "key"}`, or `{"do": "remove", "id"}` answer `{"here", "others", "passkeys": [{"id", "host", "name", "added"}]}`. `here` is empty at an address that can't have one, like 127.0.0.1. `"passkey": true` in `GET /api/setup` says there's one for this address |
| `POST /api/door` | `{"do": "status", "on" or "off"}`: the friends' address. Answers `{"state", "host", "link", "unsafe", "ready", "setup", "error"}`; `on` needs someone who's invited. `state` is closed, busy, waiting (for the owner, at `link`), open, shut (for an update) or failed. Owner only |
| `POST /api/pair` | `{"code"}`: signs this device in as the owner, with the code from a pairing link (`https://<host>/#pair=CODE`). Each code works once, for ten minutes |
| `POST /api/two-step` | `{"do": "status", "start", "confirm" or "off"}`, with `"code"`: two-step sign-in for the account that's signed in. With it on, `/api/login` answers 401 with `"code_needed": true` until it gets `"code"` too |
| `POST /api/helpers` | `{"do": "list", "add", "invite", "role", "console", "servers" or "remove"}`, with `"name"`, `"role"`, `"on"`, `"servers"` or `"id"`. `"servers"` is a list of server ids, also with `"add"`: the ones they can see, at least one. The answer has `"all"`, the servers to choose from as `{"id", "tab"}`, empty when there's nothing to choose, and each helper's own `"servers"`. A new invite has its `"code"`, and a `"link"` if the friends' address is open. Owner only |
| `GET /api/about` | name, version, and the servers with what each one can do |
| `GET /api/state?server=ID&cursor=CURSOR` | everything that changes. Ask every few seconds, with the `cursor` from the last answer's `log` to get only new lines. `servers` is the row of servers, each with its `id`, `tab`, `game` and if it's `on`. `disk` has `used`, `total` and `free` in bytes, and, once the panel has counted them, what the `worlds` and `backups` of all its servers take. `game_version` is what the game says it is. `why` is null, or why it last crashed: `{"time", "kind", "title", "text"}`, and for the owner also `mod` (`{"file", "name", "kind"}`), the `details` of the error, and `changed` if the last changes were less than a day ago |
| `GET /api/alerts` | what's wrong right now, for an app's own notifications: `{"alerts": [{"id", "title", "text", "open", "server", "since"}]}`, empty when all is fine. `since` is in milliseconds, `open` is the part of the page it's about, and `server` is the id of the server, or empty if it's about the computer. `/#console-zomboid` opens that part of that server. Ask about once a minute: the panel starts looking when someone asks, so what's wrong shows up a little later. Helpers only hear about a server that's down |
| `POST /api/notifications` | `{"do": "list", "add", "remove" or "test"}`, for web push |
| `POST /api/servers` | `{}` to look, or any of `"hidden"`, `"removed"` and `"order"`, all lists of server ids (`"order": null` is by name), and `"id"` with `"name"` (empty for its first name): what the row of servers shows. Hiding one changes nothing about the server itself. Removing one takes it off the list in the menu too, deletes nothing, and is refused while it's on. Answers `{"sorted", "servers": [{"id", "tab", "game", "name", "given", "installed", "hidden", "removed", "on", "deletes", "size"}]}`. One has to stay. `{"add": "minecraft"}`, or `"zomboid"`, makes a page for another server of that game, if `another` in the answer has that game, and `added` says its id. It isn't built yet (`draft`): build it with `/api/ID/build`, or put its id in `removed` to throw the page away. `{"delete": ID, "name": its tab}` puts a server with `deletes` in the trash, once it's off, `{"restore": ID}` puts it back, and `{"empty": true}` deletes what's in there for good. That takes a moment, and the panel restarts on the way: ask again until `busy` is null. `trash` in the answer is `[{"id", "name", "game", "size", "deleted"}]`, and `trouble` says why something didn't work, by what was asked, like `delete-minecraft2`. |
| `POST /api/pairing` | `{"do": "status", "new" or "cancel"}`: pairing codes. Answers `{"kind", "host", "setup", "until"}`, with `"url"` and `"qr"` (rows of 1s and 0s) after new. `kind` is `"tailscale"`, `"cloudflare"` or null when nothing outside can reach the panel, and `setup` is the line that sets up Tailscale. Owner only |
| `POST /api/panel-update` | `{"do": "status", "check" or "install"}`, install with `"version"`: updates of classypanel itself. Answers `{"current", "newest", "checked", "running", "failed", "lines"}`; `newest` is only ever a newer signed release. Owner only |

## a server

| Request | Needs | What it does |
| --- | --- | --- |
| `POST /api/ID/start` | power | If it doesn't fit next to the servers that are on, that's a 409 with the `room` (see memory) and `instead`: which to turn off, and who is playing there. Send `{"instead": ["ID"]}` to turn those off first, with their countdown. That takes the right to stop |
| `POST /api/ID/stop` | power | `{"why"}`, optional. Players get a countdown first |
| `POST /api/ID/restart` | power | the same |
| `POST /api/ID/cancel` | power | stops that countdown |
| `POST /api/ID/whenempty` | power, count | `{"on"}`: restart once nobody is online |
| `POST /api/ID/options` | options | `{"op": "read"}` gives Zomboid's settings as `game` and `world`, with what each can be. `{"op": "save", "which", "set": {key: value}}` changes some, every value as text, and answers like read. `later` ones and all of the world's wait for a restart. `usual` is how the game normally comes, where that's known. `{"op": "text", "which"}` gives a whole file as text, without the passwords and ports. `{"op": "preset", "name"}` gives the values of one of the game's presets. `{"op": "things"}` lists the game's `items` and `vehicles`, each `[id, name, kind]`. `{"op": "wanted"}` lists the game's own `pictures` that faces and clothes are drawn with, and which are `needed`. `{"op": "pictures", "pictures": {name: png in base64}, "last"}` adds some, up to 3 MB at a time, with `last` true on the last ones. Owner only |
| `POST /api/ID/schedule` | schedule | `{"on", "day", "hour"}`: restart every week on that day (0 is monday), or every day with null, once nobody is online. `restarts_at` in the state says what it is now. Owner only |
| `GET /api/ID/search?q=WORDS` | console | lines of the console from the last 90 days, newest first, at most 200: `{"lines": [{"time", "level", "text"}], "more"}`. With `&in=chat` it's only the chat, and each line has its `chat` too |
| `GET /api/ID/history` | power | `points` over the last 24 hours: time, memory, players, load, from 0 to 1, and how much of the memory it was given the game itself used. A point from before 2.4.1 has no load, and one from before 2.4.4 not the last |
| `GET /api/ID/events` | power | what happened lately, newest first |
| `POST /api/ID/command` | console | `{"command"}` |
| `POST /api/ID/rules` | rules | the game rules of the world that's played, each true, false or a number |
| `POST /api/ID/rule` | rules | `{"rule", "value"}`: true, false or a whole number, whatever the rule takes. It works right away |
| `POST /api/ID/player` | players | `{"do", "name"}`: kick, ban, unban, op, deop, allow, disallow, whitelist-on, whitelist-off. With the whitelist on, disallow also kicks them, if they aren't an operator |
| `GET /api/ID/person?player=UUID&name=NAME` | players | `{"played" (seconds), "first", "deaths", "travelled" (blocks), "visits"}`. `visits` are `[from, to]`, newest first, with null for who is still on. A viewer doesn't get those. For Zomboid it's `"character"`, `"dead"`, `"killed"` (zombies) and `"survived"` (hours of the game's own time) instead of `travelled`, and UUID is the `id` from the players list |
| `GET /api/ID/skin?player=UUID` | players | a picture: Minecraft's whole skin, or for Zomboid a drawn face, or all of them with `&whole=1`. 404 if there's none |
| `POST /api/ID/far` | players | `{"do": "look", "on", "off", "check", "worked", "home" or "address"}`, the last with `"address"`, home with `"on"` (only people in this home play), and worked with `"on": false` if a friend could not get in: how friends outside this home get in. Answers `{"router": {"router", "me", "can", "name", "shared", "open"}, "ports", "on", "address", "outside", "works", "failed", "by", "given", "home", "trouble", "tries"}`; `check` and `address` leave `router` out, and `check` has `answers` where `tries` is true, with `again`: in how many seconds a new check can say something else. Owner only |
| `POST /api/ID/backup` | backups | |
| `GET /api/ID/download?backup=ID` | download | the backup itself, a `.tar.gz` of a few GB. Owner only, and not at the friends' address |
| `POST /api/ID/restore` | restore | `{"backup"}` |
| `POST /api/ID/delete` | backups | `{"backup"}` |
| `POST /api/ID/times` | times | `{"hours"}`: the hours of the day backups run at, like `[0, 12]`. `backups.hours` in the state says what they are now |
| `POST /api/ID/memory` | memory | `{"gb"}`: how much memory the game may use, in whole GB, from its next start on. The state's `memory` says how much of it is `used`, of which `limit`, and what's `chosen`. With `own` that's only the game's part, and `whole` is all that the process takes. `short` is `close` or `full` when the game has too little. The `least` and `most` it can be are there too: `most` is what this computer can give while no other game is on, and more is refused. `{"op": "look"}` changes nothing. Both answer with the `room` there is, `look` with only that: `total`, `free` and `system` (what isn't a game) in bytes, and `servers` with the `most` each can use and the GB that was `set` for it. Owner only |
| `POST /api/ID/build` | | `{"version", "mode", "memory", "hours", "eula"}`: builds a server that isn't there yet, when the state has `building`. `mode` is modded, datapacks or paper. For Zomboid only `memory` (GB, from 2), `hours` and `eula`, which is Steam's agreement. `building.game` says which of the two it is, and `building.eula` where to read it Another Minecraft server (`draft`) takes a `name` too, and `building.room` says how much memory it can get: `most`, and what `fits` while the `others` are on. |
| `POST /api/ID/files` | files | `{"op"}`: read, write, extras, players, on, off, remove, restore, cancel, clear, undo, allow, empty, and world: `{"op": "world", "do": "new", "name", "seed", "packs", "type", "hardcore", "structures"}` (without the last three, `server.properties` decides), or `do` use or remove with a `name`. `extras` lists them in `worlds`, and the settings files of mods and plugins in `configs`: `[{"path", "of"}]`, where `of` is the mod's file, or null for Paper's own. `read` and `write` work on those paths |
| `POST /api/ID/files` | workshop | for Zomboid, all answered with what the game page shows: `{"op": "extras"}`, `{"op": "change", "do", "id"}` with on, off, remove or cancel, `{"op": "change", "do": "mod", "id", "mod", "on"}` for one of the mods in an item, `{"op": "change", "do": "maps", "order"}`, `{"op": "change", "do": "world-new", "name", "seed"}`, and `world-use` or `world-remove` with the `id` of one in `worlds`, `{"op": "mode", "to"}` with one of `modes`: modded, maps or plain, and clear, undo, empty, or restore with `"id"`. Changes wait for `apply`. Owner only |
| `POST /api/ID/upload?kind=KIND&file=NAME` | files | the file itself as the body, up to 100 MB. `KIND` is mods, datapacks or plugins (plugins only on a Paper server) |
| `POST /api/ID/updates` | updates | `{"op"}`: check, get, add, prepare, find, take. `{"op": "find", "kind", "text", "from", "easy"}` looks on Modrinth for mods, plugins or datapacks that fit this server, and answers `{"items", "more", "game"}`; `easy` leaves out what players have to install too. `{"op": "take", "kind", "id"}` downloads one with what it needs, and puts them with the waiting changes; `took` in the answer names them. `{"op": "modpack", "id", "version"}` says what a modpack is made for, which `mods` it brings and how your own (`mine`) go with it, and `{"op": "play-modpack", "id"}` gets it ready with a world of its own. `{"op": "releases"}` lists the Minecraft versions, and `{"op": "fresh", "name", "seed", "version", "mode"}` gets a new world on one of them ready. `{"op": "java", "java"}` runs the server on a newer Java. A job that needs Forge's installer fails with `forge: {game, loader}`: upload it as kind `forge`, and `{"op": "again"}` goes on. Owner only |
| `POST /api/ID/updates` | workshop | for Zomboid: `{"op": "look", "text"}` says what's behind a Workshop link, `{"op": "add", "ids"}` and `{"op": "get", "ids"}` download mods or their updates, `{"op": "prepare"}` a new version of the game, and `{"op": "check"}` looks for updates. Owner only |
| `GET /api/ID/picture?id=ITEM` | workshop | a mod's picture, small. Owner only |
| `POST /api/ID/apply` | files or workshop, backups | back up, test (Minecraft only) and restart |
| `POST /api/ID/copies` | copies | `{"do"}`: list, add or remove. add takes `{"key", "name"}`, remove takes `{"name"}`. Answers `{"copies", "address", "user"}`. Owner only |
| `GET /api/ID/copies/windows` | copies | a zip with the Windows copy script, with this computer's address in them. Owner only |
| `GET /api/ID/copies/mac-linux` | copies | the Mac and Linux copy script, the same way. Owner only |
