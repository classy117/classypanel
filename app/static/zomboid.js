'use strict';
// Zomboid's settings: the server's own, and the world's. settings.js draws them, the same way as Minecraft's.
//
// What a setting can be, and what the game says about it, comes from this server's own files (see zomboid.py). Here is only what each
// one is called on the page, which ones belong together, and which come first: the ones most people change are at the top of a
// section. A line is "Key | name | what it does | what its number is about | what else has to be on for it to do anything". "-" is nothing.
// About a number: its unit, "slide" for a slider, "per=0.01" if 0.01 of the game's is one of the page's, and values to pick from a menu, like
// "0=never" (or only "50", which is then "50 items"). "loot" is a slider that says how much its number is. What has to be on is another
// setting of the same file: "PVP", "!PVP" if it has to be off, "Speed=4" or "Speed!=4".
// "== name" starts a section, and "--" is where it folds. Whatever isn't in here, like the settings of a mod, comes after the rest.
const ZOMBOID = {
  game: `
== who can join
Open | whitelist | only players on the list can join.
MaxPlayers | player limit | admins don't count. above 32, the map can load badly. | players
Password | server password | everyone types this to join, also players on the whitelist.
MaxAccountsPerUser | accounts per steam user | how many characters one person can have here. | accounts, 0=no limit, 1=1 account, 2=2 accounts, 3=3 accounts
AllowCoop | split screen | more than one player on the same computer.
DropOffWhiteListAfterDeath | dying takes players off the whitelist | for a world where everyone has one life.
AllowNonAsciiUsername | special letters in names | such as é or ж.
== server list
Public | public server | shows this server in the game's server list.
PublicName | server name | what the server list calls it.
PublicDescription | server description | -
ServerWelcomeMessage | welcome message | in the chat, for whoever joins. <LINE> starts a new line.
== empty and busy
PauseEmpty | pause when empty | time in the game stands still until someone joins.
DenyLoginOnOverloadedServer | wait when overloaded | nobody new gets in while the server is struggling.
LoginQueueEnabled | login queue | players come in one by one, which is easier on a busy server.
LoginQueueConnectTimeout | login queue timeout | how long someone at the front of the line has to get in. | seconds | LoginQueueEnabled
== pvp
PVP | pvp | players can hurt each other.
SafetySystem | personal pvp switch | everyone turns pvp on or off for themselves. a fight needs one player who has it on. | | PVP
ShowSafety | pvp skull | shown above players who have pvp on. | | PVP
PVPMeleeDamageModifier | pvp melee damage | how much of a weapon's damage another player takes. | % | PVP
PVPFirearmDamageModifier | pvp gun damage | the same, for guns. | % | PVP
--
SafetyToggleTimer | pvp switch delay | how long turning pvp on or off takes. | seconds | PVP
SafetyCooldownTimer | pvp switch cooldown | how long until someone can switch it again. | seconds | PVP
SafetyDisconnectDelay | pvp log-out delay | how long someone has to stay after a fight. | seconds | PVP
PVPMeleeWhileHitReaction | fight back while being hit | - | | PVP
PlayerBumpPlayer | bumping knocks players over | when you run into them.
PVPLogToolChat | show pvp fights to admins | in the chat. | | PVP
PVPLogToolFile | log pvp fights | - | | PVP
== safehouses
PlayerSafehouse | safehouses | players can claim a building as their own.
AdminSafehouse | only admins claim safehouses | -
SafehouseAllowTrepass | strangers can enter | without being invited to the safehouse.
SafehouseAllowLoot | strangers can take things | -
SafehouseAllowFire | fire damages safehouses | -
SafehouseAllowRespawn | respawn in your safehouse | -
SafehousePreventsLootRespawn | loot respawns in safehouses | -
--
SafehouseDaySurvivedToClaim | days before claiming | how long someone has to survive before they can claim a safehouse. | days, 0=right away, 1=1 day, 3=3 days, 7=7 days
SafeHouseRemovalTime | safehouse expiry | players who haven't visited for this long lose it. real time, not game time. | hours, 24=1 day, 72=3 days, 144=6 days, 336=14 days, 720=30 days
SafehouseAllowNonResidential | shops can be safehouses | and other buildings that aren't homes.
DisableSafehouseWhenOwnerConnected | protected while the owner is online | off: a safehouse is only safe while its owner is away.
MaxSafezoneSize | safehouse size limit | - | tiles
SafehouseDisableDisguises | disguises in safehouses | -
== sleep and respawning
SleepAllowed | sleep | players can sleep, but don't have to.
SleepNeeded | need to sleep | players get tired and have to sleep. | | SleepAllowed
FastForwardMultiplier | sleep speed | how fast time goes while everyone is asleep. | × | SleepAllowed
PlayerRespawnWithSelf | respawn where you died | with a new character.
PlayerRespawnWithOther | respawn next to your split screen partner | with a new character.
== new characters
SpawnItems | starting items | with commas in between, like Base.Axe,Base.WaterBottle
SpawnPoint | fixed spawn point | everyone starts at this x,y,z. 0,0,0 lets players choose a town.
== chat and voice
GlobalChat | global chat | everyone can talk to the whole server.
AnnounceDeath | announce deaths | in the chat.
VoiceEnable | voice chat | -
Voice3D | directional voice | voices come from where someone is. | | VoiceEnable
VoiceMaxDistance | voice range | how far away a voice can be heard. | tiles | VoiceEnable
VoiceMinDistance | full volume range | up to here, voices are at their loudest. | tiles | VoiceEnable
--
ChatMessageSlowModeTime | slow mode | how long players wait between messages. | seconds
ChatMessageCharacterLimit | message length limit | - | letters
AnnounceAnimalDeath | announce animal deaths | -
BanKickGlobalSound | kick and ban sound | everyone hears it.
ChatStreams | chat channels | s is say, r radio, a admin, w whisper, y yell, sh safehouse, f faction, and all is everyone.
BadWordPolicy | bad word punishment | needs a file with bad words, under "edit as text".
BadWordReplacement | bad word replacement | what others see instead.
BadWordListFile | bad words file | on this computer, with one word on each line.
GoodWordListFile | allowed words file | these are fine, even with a bad word inside them.
== names
DisplayUserName | names above heads | -
ShowFirstAndLastName | character names | shows the character's first and last name as well. | | DisplayUserName
MouseOverToSeeDisplayName | names only when pointing at someone | - | | DisplayUserName
UsernameDisguises | disguises | covering your face hides your name.
HideDisguisedUserName | no name in disguise | - | | UsernameDisguises
HidePlayersBehindYou | hide players behind you | like the game does with zombies.
SneakModeHideFromOtherPlayers | sneaking hides you from players | -
== map and player list
MapRemotePlayerVisibility | players on the map | who you can see there.
ShowCoordinates | coordinates | in the corner of the screen.
DisableScoreboard | player list | in the game, with who's online.
SteamScoreboard | steam names in the player list | with their pictures. | | DisableScoreboard
HideAdminsInPlayerList | hide admins in the player list | - | | DisableScoreboard
== building, fire and things
NoFire | fire | off: only campfires burn.
AllowDestructionBySledgehammer | sledgehammers | players can break down walls and floors.
SledgehammerOnlyInSafehouse | sledgehammers only at home | they only work in your own safehouse. | | AllowDestructionBySledgehammer
ItemNumbersLimitPerContainer | items per container | nails and other small things count too. | items, 0=no limit, 50, 100, 200, 500
TrashDeleteAll | "delete all" on trash cans | -
== cleaning up
BloodSplatLifespanDays | remove blood | - | days, 0=never, 1=after 1 day, 3=after 3 days, 7=after 7 days, 30=after 30 days
RemovePlayerCorpsesOnCorpseRemoval | remove dead players | after as long as dead zombies.
== vehicles
SpeedLimit | top speed | lower is easier on the server. | mph
CarEngineAttractionModifier | engine noise range | how far away zombies hear a car. lower helps against lag. | ×
DisableVehicleTowing | towing cars | -
DisableTrailerTowing | towing trailers | -
DisableBurntTowing | towing burnt cars | -
== factions and war
Faction | factions | players can form groups.
FactionDaySurvivedToCreate | days before starting a faction | how long someone has to survive first. | days, 0=right away, 1=1 day, 3=3 days, 7=7 days | Faction
FactionPlayersRequiredForTag | members needed for a tag | - | players | Faction
War | faction wars | factions can fight over safehouses. | | Faction
WarStartDelay | war warning time | - | seconds, 60=1 minute, 300=5 minutes, 600=10 minutes, 1800=30 minutes, 3600=1 hour | War
WarDuration | war length | - | seconds, 900=15 minutes, 1800=30 minutes, 3600=1 hour, 7200=2 hours | War
WarSafehouseHitPoints | safehouse hit points | how many hits it takes to win it. | hits | War
== discord and slack
DiscordEnable | discord bot | links the chat to a discord channel.
DiscordToken | discord bot token | from discord's developer page. | | DiscordEnable
DiscordChatChannel | chat channel | the name of the discord channel for the chat. | | DiscordEnable
DiscordLogChannel | log channel | the name of the discord channel for the logs. | | DiscordEnable
DiscordCommandChannel | command channel | the name of the discord channel for commands. | | DiscordEnable
WebhookAddress | slack webhook | the address slack gives you.
== accounts and connections
SteamVAC | steam's anti-cheat (vac) | -
DoLuaChecksum | require the same game files | kicks players whose game or mods are different, also when a mod is out of date.
PingLimit | ping limit | kicks players with a slower connection than this. | ms, 0=off, 200=200 ms, 300=300 ms, 400=400 ms, 600=600 ms
== when someone cheats
AntiCheatSpeed | moving too fast | -
AntiCheatNoClip | walking through walls | -
AntiCheatHit | impossible hits | -
AntiCheatXP | impossible experience | -
AntiCheatPermission | using admin powers | -
AntiCheatSafeHouse | safehouse tricks | -
AntiCheatSafety | pvp tricks | -
AntiCheatPlayer | impossible player state | -
AntiCheatChecksum | changed game files | -
AntiCheatPacketRate | too many packets | their game sends more than it should.
AntiCheatPacketException | broken packets | their game sends nonsense.
== saving
SaveWorldEveryMinutes | save the map | - | minutes, 0=when players leave an area, 5=every 5 minutes, 10=every 10 minutes, 15=every 15 minutes, 30=every 30 minutes, 60=every hour
BackupsOnStart | zomboid's backup at every start | next to this panel's backups. these can't be restored here.
BackupsOnVersionChange | zomboid's backup after an update | -
BackupsPeriod | zomboid's timed backups | - | minutes, 0=off, 30=every 30 minutes, 60=every hour, 360=every 6 hours, 1440=every day
BackupsCount | zomboid's backups to keep | - | backups
== logs
PerkLogs | log skills | -
ClientActionLogs | logged actions | with semicolons in between.
ClientCommandFilter | commands left out of the log | with semicolons in between.
== staff radio
DisableRadioStaff | radio for staff | -
DisableRadioAdmin | radio for admins | -
DisableRadioGM | radio for gms | -
DisableRadioOverseer | radio for overseers | -
DisableRadioModerator | radio for moderators | -
DisableRadioInvisible | radio for invisible admins | -
== under the hood
MultiplayerStatisticsPeriod | server statistics | how often the game measures itself. | seconds, 0=off, 1=every second
MaxPacketsPerSecond | packet limit | the most it handles from each player in a second. | packets
SwitchZombiesOwnershipEachUpdate | switch zombie owners often | which player's game moves a zombie.
UltraSpeedDoesnotAffectToAnimals | animals age normally during sleep | off: time goes faster for them too.
UsePhysicsHitReaction | zombie ragdolls | zombies fall by the laws of physics.
KnockedDownAllowed | knock players down | the game's makers aren't done with this one. players may not be where you see them.
`,
  world: `
== population
Zombies | zombie count | -
ZombieRespawn | zombie respawn | how fast new zombies appear in places nobody has seen for a while.
Distribution | zombie distribution | urban focused puts most of them in towns.
ZombieMigrate | zombie migration | zombies move to places that are empty.
ZombieVoronoiNoise | random distribution | some chance in where they are.
== abilities
ZombieLore.Speed | zombie speed | -
ZombieLore.SprinterPercentage | sprinters | how many zombies sprint. | %, slide | ZombieLore.Speed=4
ZombieLore.Strength | zombie strength | how much damage they do.
ZombieLore.Toughness | zombie toughness | how hard they are to kill.
ZombieLore.Cognition | zombie intelligence | whether they find their way and open doors.
ZombieLore.DoorOpeningPercentage | zombies that open doors | - | %, slide | ZombieLore.Cognition=4
ZombieLore.Sight | zombie sight | -
ZombieLore.Hearing | zombie hearing | -
ZombieLore.Memory | zombie memory | how long they remember you after they lose sight of you.
ZombieLore.ActiveOnly | active time of day | when they're at their fastest. at other times they're slow and mostly ignore you.
== infection
ZombieLore.Transmission | infection | how you catch it.
ZombieLore.Mortality | time until infection kills | -
ZombieLore.Reanimate | time until the dead rise | -
== behavior
ZombieLore.ZombiesDragDown | drag down | a group of zombies can pull you to the ground and kill you.
ZombieLore.ZombiesCrawlersDragDown | crawlers help drag you down | - | | ZombieLore.ZombiesDragDown
ZombieLore.ZombiesFenceLunge | fence lunge | zombies can jump at you when they get over a fence.
ZombieLore.ThumpOnConstruction | break player buildings | zombies can destroy what players built.
ZombieLore.ThumpNoChasing | break things without a reason | also doors and walls when they aren't after anyone.
ZombieLore.TriggerHouseAlarm | set off house alarms | when zombies break a window.
ZombieLore.DisableFakeDead | zombies that play dead | some lie still until you're close.
ZombieLore.PlayerSpawnZombieRemoval | safe area for new players | no zombies where they arrive.
--
ZombieLore.SpottedLogic | new stealth system | cars, light, weather and your traits help you stay unseen.
ZombieLore.CrawlUnderVehicle | crawl under cars | -
ZombieLore.FenceThumpersRequired | zombies needed to break a tall fence | - | zombies, -1=fences don't break, 10=10 zombies, 25=25 zombies, 50=50 zombies, 100=100 zombies
ZombieLore.FenceDamageMultiplier | fence damage | how fast they break a tall fence. | ×
ZombieLore.ChanceOfAttachedWeapon | weapons stuck in zombies | how many have one you can pull out. | %, slide
ZombieLore.ZombiesArmorFactor | zombie armor | how much the clothes they wear protect them. | ×
ZombieLore.ZombiesMaxDefense | zombie armor limit | the most damage their clothes can stop. | %, slide
ZombieLore.ZombiesFallDamage | zombie fall damage | - | ×
== power and water
ElecShutModifier | electricity shutoff | when the power goes out for good, counted from july 9. | days, -1=from the start, 14=after 14 days, 30=after 30 days, 60=after 60 days, 180=after 180 days, 2147483647=never
WaterShutModifier | water shutoff | when the taps stop, counted from july 9. | days, -1=from the start, 14=after 14 days, 30=after 30 days, 60=after 60 days, 180=after 180 days, 2147483647=never
AlarmDecayModifier | house alarm batteries | how long alarms still work without power. | days, -1=not at all, 14=14 days, 30=30 days, 60=60 days, 2147483647=forever
LightBulbLifespan | light bulb life | higher is longer. | ×, 0=forever, 1=short, 2=normal, 4=long
== generators
GeneratorSpawning | generators | how often you find one.
GeneratorFuelConsumption | generator fuel use | how much goes in every hour of the game. | , 0=none, 0.05=low, 0.1=normal, 0.2=high
AllowExteriorGenerator | power outside | generators also power things like gas pumps.
GeneratorTileRange | generator range | - | tiles
GeneratorVerticalPowerRange | generator range up and down | - | floors
== time
DayLength | day length | how long a day in the game takes in real time.
NightDarkness | night darkness | -
DayNightCycle | day and night cycle | -
NightLength | night length | the game itself no longer shows this one.
== new saves only
StartMonth | start month | -
StartDay | start day | -
StartTime | start time | -
TimeSinceApo | months since the outbreak | more is overgrown, and food has gone bad.
== food loot
FoodLootNew | fresh food | - | loot
CannedFoodLootNew | canned food and drinks | - | loot
CookwareLootNew | cooking gear | - | loot
FarmingLootNew | farming supplies | - | loot
== weapon loot
WeaponLootNew | melee weapons | - | loot
RangedWeaponLootNew | guns | and what goes on them. | loot
AmmoLootNew | ammo | - | loot
== supply loot
MedicalLootNew | medical supplies | - | loot
ToolLootNew | tools | - | loot
SurvivalGearsLootNew | survival gear | - | loot
MechanicsLootNew | car parts | and the tools for them. | loot
MaterialLootNew | building materials | - | loot
ContainerLootNew | bags | - | loot
ClothingLootNew | clothing | - | loot
KeyLootNew | keys | - | loot
== other loot
SkillBookLoot | skill books | - | loot
RecipeResourceLoot | recipes | - | loot
LiteratureLootNew | other books and magazines | - | loot
MediaLootNew | tapes and cds | - | loot
MementoLootNew | keepsakes | - | loot
OtherLootNew | everything else | also what you find when you search the ground in town. | loot
== loot respawn
HoursForLootRespawn | loot respawn | when looted containers fill up again, in game time. | hours, 0=never, 24=every day, 168=every week, 720=every month, 1440=every 2 months
SeenHoursPreventLootRespawn | no loot respawn after a visit | places where someone was in this time stay empty. | hours, 0=visits don't matter, 24=1 day, 168=1 week, 720=1 month | HoursForLootRespawn
MaxItemsForLootRespawn | full containers | with this many things in it, a container doesn't fill up again. | items | HoursForLootRespawn
ConstructionPreventsLootRespawn | loot respawn near player buildings | - | | HoursForLootRespawn
== looted buildings
MaximumLooted | looted buildings | the chance that others were in a building before you. | %, 0=none, 25=low (25%), 50=normal (50%), 100=high (100%), 150=very high (150%), 200=insane (200%)
DaysUntilMaximumLooted | looted buildings build up over | - | days | MaximumLooted
RuralLooted | looted buildings in the country | compared to towns. | ×, 0=none, 0.25=low (0.25×), 0.5=normal (0.5×), 1=high (1×), 1.5=very high (1.5×), 2=insane (2×) | MaximumLooted
MaximumLootedBuildingRooms | big buildings are never looted | from this many rooms. | rooms | MaximumLooted
MaximumDiminishedLoot | loot that vanishes over time | how much less there is in the end. | %, slide
DaysUntilMaximumDiminishedLoot | loot vanishes over | - | days | MaximumDiminishedLoot
== loot rules
LootItemRemovalList | items that never appear | with commas in between, like Base.Axe,Base.Shotgun
RemoveStoryLoot | keep them out of story scenes | -
RemoveZombieLoot | keep them off zombies | -
ZombiePopLootEffect | more loot near zombies | - | ×, 0=off, 10=normal, 20=a lot
RollsMultiplier | loot rolls | better left at 1. more is a lot slower. | ×
InsaneLootFactor | what "insanely rare" means | -
ExtremeLootFactor | what "extremely rare" means | -
RareLootFactor | what "rare" means | -
NormalLootFactor | what "normal" means | -
CommonLootFactor | what "common" means | -
AbundantLootFactor | what "abundant" means | -
== experience
MultiplierConfig.Global | experience multiplier | how fast every skill goes up. | ×, 0.5=half speed (0.5×), 1=normal (1×), 1.5=1.5×, 2=twice as fast (2×), 3=3×, 5=5×, 10=10× | MultiplierConfig.GlobalToggle
MultiplierConfig.GlobalToggle | same for every skill | off: set each skill by itself, at the bottom of this page.
MinutesPerPage | reading time | how long one page of a skill book takes, in game time. | minutes
LevelForMediaXPCutoff | highest level from tv | from this level on, tv and tapes teach you nothing.
LevelForDismantleXPCutoff | highest level from dismantling | from this level on, taking furniture apart teaches you nothing. | , 0=no limit
LiteratureCooldown | books are fun again after | - | days
SeeNotLearntRecipe | show unknown recipes | -
MetaKnowledge | unfinished tapes and books | what the game shows of them.
== experience per skill
MultiplierConfig.Fitness | fitness | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Strength | strength | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Sprinting | sprinting | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Nimble | nimble | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Lightfoot | lightfooted | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Sneak | sneaking | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Aiming | aiming | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Reloading | reloading | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Axe | axe | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Blunt | long blunt | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.SmallBlunt | short blunt | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.LongBlade | long blade | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.SmallBlade | short blade | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Spear | spear | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Maintenance | maintenance | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Woodwork | carpentry | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Mechanics | mechanics | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Electricity | electrical | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.MetalWelding | welding | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Doctor | first aid | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Cooking | cooking | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Farming | agriculture | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Fishing | fishing | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Trapping | trapping | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.PlantScavenging | foraging | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Tracking | tracking | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Husbandry | animal care | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Butchering | butchering | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Tailoring | tailoring | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Masonry | masonry | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Pottery | pottery | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Carving | carving | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.FlintKnapping | knapping | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Blacksmith | blacksmithing | - | × | !MultiplierConfig.GlobalToggle
MultiplierConfig.Glassmaking | glassmaking | - | × | !MultiplierConfig.GlobalToggle
== survival
StatsDecrease | hunger, thirst and fatigue | how fast they build up.
EndRegen | endurance recovery | how fast you catch your breath.
InjurySeverity | injury severity | -
BoneFracture | broken bones | -
Nutrition | nutrition | what you eat changes your weight and health.
--
MuscleStrainFactor | muscle strain | from fighting and carrying. | ×, 0=off, 0.35=low, 0.7=normal, 1=high
DiscomfortFactor | clothing discomfort | - | ×, 0=off, 0.4=low, 0.8=normal, 1.2=high
WoundInfectionFactor | wound infection damage | the ordinary kind, not from zombies. | ×, 0=off, 0.5=low, 1=normal, 2=high
ClothingDegradation | clothing wear | how fast clothes get dirty and break.
EnablePoisoning | poisoned food | players can put poison in food.
EnableTaintedWaterText | tainted water warning | -
EasyClimbing | easy climbing | climbing walls and sheet ropes never fails.
== new characters
StarterKit | starter kit | chips, water, a small backpack, a bat and a hammer.
CharacterFreePoints | extra trait points | - | points
NegativeTraitsPenalty | negative trait limit | taking many bad traits gives fewer points.
AllClothesUnlocked | all clothing unlocked | -
NoBlackClothes | black clothing | off: clothes in a random color are never fully black.
== melee
MultiHitZombies | multi-hit | weapons that can will hit more than one zombie at once.
RearVulnerability | bites from behind | how likely they are.
AttackBlockMovements | swinging slows you down | -
== guns
FirearmUseDamageChance | gun aiming system | with this on, how well someone aims decides more than luck.
FirearmNoiseMultiplier | gunshot noise range | how far away zombies hear it. | ×
FirearmJamMultiplier | gun jams | - | ×, 0=off, 0.5=fewer, 1=normal, 2=more
FirearmMoodleMultiplier | aiming while hurt or scared | how much it makes you miss. | ×, 0=off, 0.5=low, 1=normal, 2=high
FirearmWeatherMultiplier | aiming in bad weather | how much it makes you miss. | ×, 0=off, 0.5=low, 1=normal, 2=high
FirearmHeadGearEffect | aiming with headgear | things like a welding mask make you miss.
== cars
EnableVehicles | vehicles | -
CarSpawnRate | vehicle spawn rate | - | | EnableVehicles
CarGeneralCondition | vehicle condition | - | | EnableVehicles
VehicleEasyUse | easy use | cars are never locked and need no key. | | EnableVehicles
LockedCar | locked vehicles | - | | EnableVehicles
CarAlarm | car alarms | - | | EnableVehicles
RecentlySurvivorVehicles | survivor vehicles | cars that someone took good care of. | | EnableVehicles
TrafficJam | wrecks on main roads | -
== gas
ChanceHasGas | vehicles with gas | - | | EnableVehicles
InitialGas | gas in vehicles | how full a tank is when there's some in it. | | EnableVehicles
CarGasConsumption | gas use | - | ×
FuelStationGasInfinite | infinite gas pumps | -
FuelStationGasEmptyChance | empty gas pumps | - | %, slide | !FuelStationGasInfinite
FuelStationGasMin | gas pump minimum | the least there is in a pump. | %, per=0.01, slide | !FuelStationGasInfinite
FuelStationGasMax | gas pump maximum | the most there is in a pump. | %, per=0.01, slide | !FuelStationGasInfinite
== crashes and noise
CarDamageOnImpact | crash damage to vehicles | -
PlayerDamageFromCrash | crash damage to people inside | -
DamageToPlayerFromHitByACar | damage from being run over | -
ZombieAttractionMultiplier | engine loudness | to zombies. | ×
SirenEffectsZombies | sirens attract zombies | -
SirenShutoffHours | sirens stop | in game time. | hours, 0=never, 1=after 1 hour, 6=after 6 hours, 24=after 1 day
== houses
Alarm | house alarms | -
LockedHouses | locked houses | -
SurvivorHouseChance | special houses | burnt ones, hidden stashes and other survivors' homes.
Basement.SpawnFrequency | basements | -
AnnotatedMapChance | maps with notes | -
== events
Helicopter | helicopter | it flies over and brings every zombie to you.
MetaEvent | distant gunshots and screams | they get zombies moving.
SleepingEvent | nightmares | and other things that happen while you sleep.
VehicleStoryChance | road scenes | like a police roadblock.
ZoneStoryChance | other scenes | like a campsite in the forest.
MaximumRatIndex | rats and mice | in the end, in dirty buildings. | of 50, slide
DaysUntilMaximumRatIndex | rats build up over | - | days | MaximumRatIndex
== farming
FarmingSpeedNew | plant growth speed | - | ×, 0.5=half as fast (0.5×), 1=normal (1×), 2=twice as fast (2×), 3=3×, 5=5×
FarmingAmountNew | harvest size | - | ×, 0.5=half (0.5×), 1=normal (1×), 2=double (2×), 3=3×
PlantResilience | plant resilience | how well plants handle disease and little water.
PlantGrowingSeasons | growing seasons | plants only do well in their own season.
KillInsideCrops | crops die indoors | house plants don't.
CompostTime | compost time | -
PlaceDirtAboveground | farming on upper floors | better left off. it can slow the game down.
== food
FoodRotSpeed | food spoilage | how fast it goes bad.
FridgeFactor | fridge effectiveness | how long a fridge keeps food fresh.
DaysForRottenFoodRemoval | remove rotten food | - | days, -1=never, 1=after 1 day, 7=after 7 days, 30=after 30 days
== foraging and fishing
NatureAbundance | foraging | how much you find in the wild.
FishAbundance | fish | how many there are.
ClayLakeChance | clay at lakes | - | %, per=0.01, slide
ClayRiverChance | clay at rivers | - | %, per=0.01, slide
== weather
Temperature | temperature | -
Rain | rain | -
ClimateCycle | weather cycle | -
FogCycle | fog | -
EnableSnowOnGround | snow on the ground | -
MaxFogIntensity | fog thickness limit | -
MaxRainFxIntensity | rain effect limit | how heavy it looks.
== erosion
ErosionSpeed | erosion speed | how fast plants take over the world.
ErosionDays | custom erosion | days until plants have taken over. | days, 0=use the speed above, -1=never
== map
Map.AllowWorldMap | world map | -
Map.AllowMiniMap | minimap | -
Map.MapAllKnown | whole map known from the start | - | | Map.AllowWorldMap
Map.MapNeedsLight | reading the map needs light | - | | Map.AllowWorldMap
== animals
AnimalRanchChance | animals on farms | how often you find them.
AnimalStatsModifier | animal hunger and thirst | how fast they build up.
AnimalAgeModifier | animal growth speed | -
AnimalPregnancyTime | pregnancy speed | how fast young animals are born.
AnimalEggHatch | egg hatching speed | -
AnimalMilkIncModifier | milk production speed | -
AnimalWoolIncModifier | wool growth speed | -
--
AnimalMatingSeason | breeding season | off: they breed all year.
AnimalSoundAttractZombies | animal noise attracts zombies | -
AnimalMetaPredator | foxes take chickens | when the hutch is open at night.
AnimalTrackChance | animal tracks | how often you find them in the wild.
AnimalPathChance | animal paths | how often you find them in the wild.
AnimalGrassRegrowTime | grass regrowth | after it was eaten or cut. | hours
AnimalMetaStatsModifier | animal hunger while away | the same, while no player is near.
== buildings
ConstructionBonusPoints | building strength | how much what players build can take.
FireSpread | fire spread | -
MaximumFireFuelHours | fire fuel limit | how long a fire can burn on what fits in it. | hours
== bodies and items
HoursForCorpseRemoval | remove dead zombies | bodies are hard on the server. | hours, -1=never, 24=after 1 day, 72=after 3 days, 216=after 9 days, 720=after 30 days
DecayingCorpseHealthImpact | sickness from bodies | -
ZombieHealthImpact | sickness from zombies | the ones that still walk. | | DecayingCorpseHealthImpact!=1
MaggotSpawn | maggots | -
BloodLevel | blood | how much there is.
BloodSplatLifespanDays | remove blood splats | - | days, 0=never, 1=after 1 day, 3=after 3 days, 7=after 7 days, 30=after 30 days
HoursForWorldItemRemoval | remove dropped items | only the ones on the list below. | hours, 0=never, 6=after 6 hours, 24=after 1 day, 72=after 3 days, 168=after 7 days
WorldItemRemovalList | items to remove | with commas in between. | | HoursForWorldItemRemoval
ItemRemovalListBlacklistToggle | remove everything except the list | careful: that's all that players put on the ground. | | HoursForWorldItemRemoval
== exact numbers
ZombieConfig.PopulationMultiplier | population multiplier | "zombie count" sets this. | ×
ZombieConfig.PopulationStartMultiplier | population at the start | - | ×, 0=none, 0.5=low (0.5×), 1=normal (1×), 1.5=high (1.5×), 2=very high (2×), 4=insane (4×)
ZombieConfig.PopulationPeakMultiplier | population at its peak | - | ×, 0=none, 0.5=low (0.5×), 1=normal (1×), 1.5=high (1.5×), 2=very high (2×), 4=insane (4×)
ZombieConfig.PopulationPeakDay | peak day | when there are the most zombies.
ZombieConfig.RespawnHours | respawn time | "zombie respawn" sets this and the next two. | hours, 0=never, 16=every 16 hours, 72=every 3 days, 216=every 9 days
ZombieConfig.RespawnUnseenHours | respawn unseen time | how long nobody can have seen a place. | hours | ZombieConfig.RespawnHours
ZombieConfig.RespawnMultiplier | respawn amount | the part of an area's zombies that comes back each time. | %, per=0.01, slide | ZombieConfig.RespawnHours
--
ZombieConfig.RedistributeHours | migration time | "zombie migration" sets this. | hours, 0=never, 12=every 12 hours, 24=every day
ZombieConfig.FollowSoundDistance | sound distance | how far zombies walk to a sound. | tiles
ZombieConfig.RallyGroupSize | group size | - | zombies, 0=no groups, 10=10 zombies, 20=20 zombies, 50=50 zombies
ZombieConfig.RallyGroupSizeVariance | group size difference | how much groups differ from one another. | %, slide
ZombieConfig.RallyTravelDistance | group travel distance | how far zombies walk to form a group. | tiles
ZombieConfig.RallyGroupSeparation | space between groups | - | tiles
ZombieConfig.RallyGroupRadius | space inside a group | how close to its leader a group stays. | tiles
ZombieConfig.ZombiesCountBeforeDelete | zombie limit | the game removes some above this. 300 is best for most servers. | zombies, 0=no limit, 300=300 zombies, 500=500 zombies
`,
};
// In the file these say that something is off. On the page a switch that's on always means that something is on.
const ZOMBOID_FLIP = ['Open', 'NoFire', 'DisableVehicleTowing', 'DisableTrailerTowing', 'DisableBurntTowing', 'DisableScoreboard', 'NoBlackClothes', 'SafehousePreventsLootRespawn', 'SafehouseDisableDisguises',
  'DisableSafehouseWhenOwnerConnected', 'ConstructionPreventsLootRespawn', 'DisableRadioStaff', 'DisableRadioAdmin', 'DisableRadioGM', 'DisableRadioOverseer', 'DisableRadioModerator', 'DisableRadioInvisible'];
// Only for who knows exactly what they do. They're under "edit as text", and on the page once they're different from normal.
const ZOMBOID_SPARE = ['MultiplayerStatisticsPeriod', 'MaxPacketsPerSecond', 'SwitchZombiesOwnershipEachUpdate', 'UsePhysicsHitReaction', 'ZombieVoronoiNoise', 'BadWordListFile', 'GoodWordListFile', 'ClientActionLogs', 'ClientCommandFilter',
  'game:BloodSplatLifespanDays', 'NightLength', 'RollsMultiplier', 'InsaneLootFactor', 'ExtremeLootFactor', 'RareLootFactor', 'NormalLootFactor', 'CommonLootFactor', 'AbundantLootFactor'];
// Older menus that the game itself replaced with an exact number, which is on the page.
const ZOMBOID_OLD = ['WaterShut', 'ElecShut', 'AlarmDecay', 'Farming', 'PlantAbundance', 'StartYear'];
// On a server, these menus do nothing by themselves: the game's own screen fills in numbers with them, and so does this page.
const ZOMBOID_LINKS = {
  Zombies: { 'ZombieConfig.PopulationMultiplier': ['2.5', '1.6', '1.2', '0.65', '0.15', '0'] },
  ZombieRespawn: { 'ZombieConfig.RespawnHours': ['16', '72', '216', '0'], 'ZombieConfig.RespawnUnseenHours': ['6', '16', '48', '0'], 'ZombieConfig.RespawnMultiplier': ['0.5', '0.1', '0.05', '0'] },
  ZombieMigrate: { 'ZombieConfig.RedistributeHours': { true: '12', false: '0' } },
};
const linkedTo = (key, value) => Object.entries(ZOMBOID_LINKS[key] || {}).map(([other, values]) => [other, Array.isArray(values) ? values[value - 1] : values[value]]).filter(([, one]) => one !== undefined);
const PRESETS = {
  Apocalypse: 'apocalypse (default)',
  Outbreak: 'outbreak: a bit easier',
  Rising: 'rising: few, weak zombies',
  Extinction: 'extinction: harder',
  SixMonthsLater: 'six months later',
};
const plainly = (text) => text.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toLowerCase();  // a name for what has none here
// The sections on the page: an id, a name, what's in it, and its groups. A group has a name and one or more of the lists above: "game:" is the
// server's own file and "world:" the world's.
const ZOMBOID_SECTIONS = [
  ['joining', 'joining', 'whitelist, player limit, server list', ['who can join', 'game:who can join'], ['server list', 'game:server list'], ['empty and busy', 'game:empty and busy']],
  ['players', 'gameplay', 'survival, sleep, respawning, guns', ['survival', 'world:survival'], ['sleep and respawning', 'game:sleep and respawning'], ['new characters', 'world:new characters', 'game:new characters'], ['melee', 'world:melee'], ['guns', 'world:guns'], ['names', 'game:names'], ['map and player list', 'world:map', 'game:map and player list']],
  ['skills', 'skills', 'how fast everyone learns', ['', 'world:experience'], ['each skill', 'world:experience per skill']],
  ['creatures', 'zombies', 'count, speed, respawn, infection', ['population', 'world:population'], ['abilities', 'world:abilities'], ['infection', 'world:infection'], ['behavior', 'world:behavior'], ['exact numbers', 'world:exact numbers']],
  ['world', 'world', 'time, power, weather, events', ['time', 'world:time'], ['power and water', 'world:power and water'], ['generators', 'world:generators'], ['weather', 'world:weather'], ['houses', 'world:houses'], ['events', 'world:events'], ['erosion', 'world:erosion'], ['only for a new save', 'world:new saves only']],
  ['loot', 'loot', 'how much there is to find', ['loot respawn', 'world:loot respawn'], ['food', 'world:food loot'], ['weapons', 'world:weapon loot'], ['supplies', 'world:supply loot'], ['books and other things', 'world:other loot'], ['looted buildings', 'world:looted buildings'], ['items to leave out', 'world:loot rules']],
  ['farming', 'farming and animals', 'crops, food, fishing, livestock', ['farming', 'world:farming'], ['food', 'world:food'], ['foraging and fishing', 'world:foraging and fishing'], ['animals', 'world:animals']],
  ['cars', 'vehicles', 'how many, gas, crashes, towing', ['vehicles', 'world:cars'], ['gas', 'world:gas'], ['driving and towing', 'game:vehicles'], ['crashes and noise', 'world:crashes and noise']],
  ['pvp', 'pvp and safehouses', 'fights, safehouses, factions', ['pvp', 'game:pvp'], ['safehouses', 'game:safehouses'], ['factions and war', 'game:factions and war']],
  ['building', 'building', 'fire, sledgehammers, cleaning up', ['building and fire', 'world:buildings', 'game:building, fire and things'], ['cleaning up', 'world:bodies and items', 'game:cleaning up']],
  ['chat', 'chat', 'chat, voice, discord', ['chat and voice', 'game:chat and voice'], ['discord and slack', 'game:discord and slack']],
  ['admins', 'admins', 'logs, staff radio', ['logs', 'game:logs'], ['staff radio', 'game:staff radio']],
  ['safety', 'security', 'accounts, anti-cheat, connections', ['accounts and connections', 'game:accounts and connections'], ['when someone cheats by', 'game:when someone cheats']],
  ['advanced', 'advanced', 'saving, and what you can leave alone', ['saving', 'game:saving'], ['', 'game:under the hood']],
];
// What most people change, from all of the sections.
const ZOMBOID_BASICS = [['server', 'game:PublicName', 'game:Open', 'game:MaxPlayers', 'game:Password', 'game:PauseEmpty'], ['gameplay', 'world:Zombies', 'world:ZombieLore.Speed', 'world:ZombieRespawn', 'game:PVP', 'world:MultiplierConfig.Global', 'world:DayLength', 'game:SleepAllowed', 'world:HoursForLootRespawn', 'world:StarterKit']];
const zomboidNames = {};  // "game:MaxPlayers" is "player limit", for what waits for a restart
for (const [which, text] of Object.entries(ZOMBOID)) for (const line of text.split('\n')) if (line.includes(' | ')) { const [key, name] = line.split(' | '); zomboidNames[which + ':' + key] = name; }

// What the game says, but not all of it: the first sentences, as far as they fit.
function shortly(text) {
  let said = '';
  for (const part of text.replace(/^\[!\][^[]*\[!\]\s*/, '').match(/.+?(?:[.!?](?=\s|$)|$)\s*/g) || []) { if (said && (said + part).length > 150) break; said += part; }
  return said.trim().toLowerCase();
}

// Both files, as the page's items. What this page has no name for is a mod's, by its table in the file, or something a newer Zomboid adds.
function showZomboid(data) {
  const early = !data.world.length, all = [];  // it writes them all at its first start
  for (const which of ['game', 'world']) for (const one of early ? [] : data[which]) if (one.kind !== 'odd' && !(which === 'world' && ZOMBOID_OLD.includes(one.key))) all.push({ ...one, id: which + ':' + one.key, which, name: plainly(one.key.split('.').pop()), about: '', says: one.about, ...(one.kind === 'number' && aboutNumber('')), later: which === 'world' || one.later, flip: ZOMBOID_FLIP.includes(one.key), spare: ZOMBOID_SPARE.includes(one.key) || ZOMBOID_SPARE.includes(which + ':' + one.key) });
  const made = all.map((item) => item.id + item.kind).join(), fresh = !book || book.of !== current || book.made !== made;
  if (fresh) {
    const byId = new Map(all.map((item) => [item.id, item])), lists = {}, others = {};
    for (const which of ['game', 'world']) {
      let group = null, into = null;
      for (const line of ZOMBOID[which].trim().split('\n')) {
        if (line.startsWith('== ')) { group = lists[which + ':' + line.slice(3)] = { top: [], rest: [] }; into = group.top; } else if (line === '--') into = group.rest;
        else { const [key, name, about, number, needs] = line.split(' | ').map((part) => (part === '-' ? '' : part)), item = byId.get(which + ':' + key); if (item) { Object.assign(item, { name, about, known: true, needs: needsOf(needs, which) }, item.kind === 'number' && aboutNumber(number)); into.push(item.id); } }
      }
    }
    for (const item of all) if (!item.known) { item.about = shortly(item.says || ''); (others[item.key.includes('.') ? item.key.split('.')[0] : ''] ||= []).push(item.id); }
    const sections = Object.fromEntries(ZOMBOID_SECTIONS.map(([id, , , ...groups]) => [id, groups.map(([name, ...from]) => ({ name, top: from.flatMap((list) => lists[list].top), rest: from.flatMap((list) => lists[list].rest) }))]));
    sections.others = Object.entries(others).map(([table, ids]) => ({ name: table ? 'from ' + plainly(table) : 'other', top: ids.slice(0, 8), rest: ids.slice(8) }));
    newBook(all, sections, ZOMBOID_BASICS);
    book.made = made;
    book.early = early;
    book.presets = [...data.presets].sort((a, b) => Object.keys(PRESETS).indexOf(a) - Object.keys(PRESETS).indexOf(b));
    $('presetPick').replaceChildren(...book.presets.map((name) => new Option(PRESETS[name] || plainly(name), name)), new Option('custom', ''));
    knowPresets(book);
  } else for (const item of all) Object.assign(book.items.get(item.id), { value: item.value, set: item.set, later: item.later });
  showSettings(fresh);
}

// What each preset fills in. With those, the menu says which one the world is like now.
async function knowPresets(page) {
  for (const name of page.presets) {
    try { page.filled.set(name, presetFor(page, (await api('/api/' + page.of + '/options', { op: 'preset', name })).values)); } catch { return; }  // then it just says "custom"
    if (page !== book) return;
  }
  drawPreset();
}
function presetFor(page, values) {
  const item = (key) => page.items.get('world:' + key), all = { ...values };
  // A preset can have a menu that differs from the number it stands for. The menu is what its maker meant.
  for (const key of Object.keys(ZOMBOID_LINKS)) for (const [other, one] of linkedTo(key, all[key])) if (item(other) && same(all[other] || '', item(other).usual)) all[other] = one;
  return Object.entries(all).filter(([key]) => item(key)).map(([key, value]) => ['world:' + key, value]);
}
function drawPreset() {
  if (!book || !book.presets.length || $('presetBox').hidden) return;
  $('presetPick').value = book.presets.find((name) => book.filled.has(name) && book.filled.get(name).every(([id, value]) => same(nowOf(id), value))) || '';
}
async function usePreset(name) {
  const page = book, label = (PRESETS[name] || plainly(name)).split(/[:(]/)[0].trim(), box = $('presetPick').closest('.setting');
  try {
    if (!page.filled.has(name)) box.classList.add('asks');  // a wheel instead of the arrows
    $('presetPick').disabled = true;
    if (!page.filled.has(name)) page.filled.set(name, presetFor(page, (await api('/api/' + current + '/options', { op: 'preset', name })).values));
    if (page !== book) return;
    page.wrong.clear();
    for (const [id, value] of page.filled.get(name)) putEdit(id, value);
    showSettings(false);
    if (page.edits.size) toast(label + ' is filled in. save to use it', 'wait');
  } catch (error) { failed(error); } finally { box.classList.remove('asks'); $('presetPick').disabled = false; }
}

// One file after the other. What went in stays in, also when the second one doesn't.
async function saveZomboid(page) {
  for (const which of ['game', 'world']) {
    const sent = [...page.edits].filter(([id]) => page.items.get(id).which === which);
    if (!sent.length) continue;
    const typed = $('editText').value, data = await api('/api/' + page.of + '/options', { op: 'save', which, set: Object.fromEntries(sent.map(([id, value]) => [page.items.get(id).key, value])) });
    for (const [id, value] of sent) if (page.edits.get(id) === value) page.edits.delete(id);  // not what was typed since
    if (page !== book) return;
    for (const one of data[which]) { const item = page.items.get(which + ':' + one.key); if (item) Object.assign(item, { value: one.value, set: one.set }); }
    if (page.raw === which && !page.wrong.has('the text')) {
      const { text } = await api('/api/' + page.of + '/options', { op: 'text', which });
      if (page !== book || page.raw !== which) return;
      page.text = text;
      if ($('editText').value === typed) keepPlace(writeText(which, text)); else typedText();
    }
  }
}

// ---------- the same as text ----------

// A whole file, read line by line. Only the values count: what's different from the file goes with the next save, like a change made with
// a control. So the game's own notes and the order of the lines stay how they were.
function readText(which, text) {
  const found = new Map(), tables = [], bad = (i, why) => { throw new Error('line ' + (i + 1) + ' ' + why); };
  text.split('\n').forEach((whole, i) => {
    const line = which === 'world' ? whole.trim() : whole;
    if (!line.trim() || line.startsWith(which === 'world' ? '--' : '#')) return;
    let key, value;
    if (which === 'game') {
      const one = /^(\w+)=(.*)$/.exec(line);
      if (!one) bad(i, 'isn\'t a setting. they look like PVP=true.');
      [, key, value] = one;
    } else {
      const table = /^(\w+) = \{$/.exec(line), one = /^(\w+) = (?:"((?:[^"\\]|\\.)*)"|(true|false|-?[\d.]+(?:E-?\d+)?)),?$/.exec(line);
      if (table) return void tables.push(table[1]);
      if (/^\},?$/.test(line)) return void (tables.length ? tables.pop() : bad(i, 'closes something that isn\'t open.'));
      if (!one || !tables.length) bad(i, 'isn\'t a setting. they look like Zombies = 4, with the comma.');
      if (!line.endsWith(',')) bad(i, 'needs a comma at the end.');
      key = [...tables.slice(1), one[1]].join('.');
      value = one[3] === undefined ? one[2].replace(/\\(.)/g, '$1') : one[3];
    }
    if (found.has(key)) bad(i, 'has ' + key + ' for the second time.');
    found.set(key, { value, line: i });
  });
  if (tables.length) throw new Error('there\'s a } missing at the end.');
  return found;
}

// Your changes, put in the file's text.
function writeText(which, text) {
  const lines = text.split('\n');
  for (const [key, { line }] of readText(which, text)) {
    const id = which + ':' + key;
    if (!book.edits.has(id)) continue;
    const { kind, whole } = book.items.get(id), value = book.edits.get(id);
    lines[line] = which === 'game' ? key + '=' + value : /^\s*\w+ = /.exec(lines[line])[0] + (kind === 'text' ? '"' + value.replace(/(["\\])/g, '\\$1') + '"' : kind === 'number' && !whole && !value.includes('.') ? value + '.0' : value) + ',';
  }
  return lines.join('\n');
}

// Take what the text says over as changes, or say which line can't be right.
function takeText(which, text) {
  const was = readText(which, book.text), now = readText(which, text), gone = [...was.keys()].find((key) => !now.has(key)), strange = [...now.keys()].find((key) => !was.has(key)), changed = new Map();
  if (strange) throw new Error('line ' + (now.get(strange).line + 1) + ': there\'s no setting called ' + strange + ' in this file.');
  if (gone) throw new Error(gone + ' is missing. change what it says instead of taking the line out.');
  for (const [key, { value, line }] of now) {
    if (value === was.get(key).value) continue;
    const item = book.items.get(which + ':' + key), why = item ? unfit(item, value) : 'it can\'t be changed.';
    if (why) throw new Error('line ' + (line + 1) + ', ' + key + ': ' + why);
    changed.set(which + ':' + key, value);
  }
  for (const key of was.keys()) if (book.items.has(which + ':' + key)) book.edits.delete(which + ':' + key);
  for (const [id, value] of changed) putEdit(id, value);
}
function unfit(item, value) {
  if (item.kind === 'number') return fitsNumber(item, value) ? '' : numberRule(item);
  if (item.kind === 'switch') return /^(true|false)$/.test(value) ? '' : 'use true or false.';
  if (item.kind === 'menu') return item.choices.some(([one]) => one === value) ? '' : 'use one of the numbers above it.';
  return value.length > 2000 ? 'that\'s too long.' : '';
}
