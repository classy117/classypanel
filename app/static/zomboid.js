'use strict';
// Zomboid's settings: the server's own, and the world's. app.js has the rest of the page, and calls what's in here.
//
// What a setting can be, and what the game says about it, comes from this server's own files (see zomboid.py). Here is only what each
// one is called on the page, which ones belong together, and which come first: the ones most people change are at the top of a
// section. A line is "Key | name | what it does". Without the last part the game's own words are shown, and "-" shows none.
// "== name" starts a section, and "--" is where it folds. Whatever isn't in here, like the settings of a mod, comes after the rest.
const ZOMBOID = {
  game: `
== who can join
Open | let anyone join | off: only people on the whitelist get in.
MaxPlayers | player limit | admins don't count. above 32, the map can load badly.
Password | password to join | empty: none. people on the whitelist need it as well.
PauseEmpty | pause when nobody is on | the time in the game stands still until someone is back.
Public | show it in the game's server list | -
PublicName | name in the server list | -
--
PublicDescription | description in the server list | -
ServerWelcomeMessage | welcome message | in the chat, for whoever joins. <LINE> starts a new line.
MaxAccountsPerUser | accounts for each steam user | 0 is no limit.
DropOffWhiteListAfterDeath | dying takes you off the whitelist | for a world where everyone has one life.
AllowCoop | split screen | more than one player on the same computer.
PingLimit | highest ping | in milliseconds. slower connections are kicked. 0 turns it off.
SteamVAC | steam's anti-cheat | -
LoginQueueEnabled | wait in line to join | players come in one by one, which is easier on a busy server.
LoginQueueConnectTimeout | time to join from that line | in seconds.
DenyLoginOnOverloadedServer | nobody joins while it's struggling | -
AllowNonAsciiUsername | names with letters like é or ж | -
== pvp
PVP | pvp | players can hurt each other.
SafetySystem | everyone chooses for themselves | players turn their own pvp on and off. a fight needs at least one who has it on.
ShowSafety | skull above who has pvp on | -
PVPMeleeDamageModifier | damage from hand weapons | in percent, for player against player.
PVPFirearmDamageModifier | damage from guns | in percent, for player against player.
--
SafetyToggleTimer | time to turn pvp on or off | how long it takes for a player.
SafetyCooldownTimer | time until they can again | -
SafetyDisconnectDelay | time to leave after a fight | -
PVPMeleeWhileHitReaction | hit back while being hit | -
PlayerBumpPlayer | running into someone knocks them over | -
PVPLogToolChat | tell admins about fights in the chat | -
PVPLogToolFile | keep a log of fights | -
== safehouses
PlayerSafehouse | players can claim a safehouse | -
SafehouseAllowTrepass | others can walk in | also without being invited.
SafehouseAllowLoot | others can take things | -
SafehouseAllowFire | fire can damage them | -
SafehouseAllowRespawn | come back in your safehouse after dying | -
SafehousePreventsLootRespawn | no new loot in safehouses | -
--
SafehouseDaySurvivedToClaim | days to survive before claiming one | -
SafeHouseRemovalTime | leave it alone and you lose it | after this many real hours without a visit.
AdminSafehouse | only admins can claim | -
SafehouseAllowNonResidential | shops and other buildings too | not just homes.
DisableSafehouseWhenOwnerConnected | only safe while the owner is away | -
MaxSafezoneSize | biggest safe area | in squares.
SafehouseDisableDisguises | no disguises in safehouses | -
== sleeping and dying
SleepAllowed | players can sleep | they don't have to.
SleepNeeded | players need sleep | only with sleeping turned on.
FastForwardMultiplier | speed of a night's sleep | how much faster time goes while everyone sleeps.
PlayerRespawnWithSelf | come back where you died | -
PlayerRespawnWithOther | come back at your split screen friend | -
--
SpawnItems | things new players start with | with commas in between, like Base.Axe,Base.WaterBottle
SpawnPoint | everyone starts at this spot | as x,y,z. 0,0,0 lets players choose a town.
KnockedDownAllowed | players can be knocked down | the game's makers aren't done with this one. players may not be where you see them.
== chat and voice
GlobalChat | chat with the whole server | -
VoiceEnable | voice chat | -
AnnounceDeath | say it in the chat when someone dies | -
Voice3D | voices come from where someone is | -
VoiceMaxDistance | how far voices carry | in squares.
VoiceMinDistance | up to where they're loudest | in squares.
--
ChatMessageSlowModeTime | time between messages | in seconds, for each player.
ChatMessageCharacterLimit | longest message | in letters.
AnnounceAnimalDeath | say it when an animal dies | -
BanKickGlobalSound | sound for everyone at a kick or ban | -
ChatStreams | kinds of chat | s says, r is the radio, a admins, w whispers, y yells, sh is the safehouse, f the faction, and all is everyone.
BadWordPolicy | after a bad word | what happens to whoever said it.
BadWordReplacement | shown instead of a bad word | -
BadWordListFile | file with bad words | on this computer, with one word on each line.
GoodWordListFile | file with words that are fine | even with a bad word inside them.
== names and the map
MapRemotePlayerVisibility | who you see on the map | -
DisplayUserName | names above heads | -
ShowFirstAndLastName | the character's name too | first and last.
MouseOverToSeeDisplayName | only when you point at someone | -
ShowCoordinates | show where you are, in numbers | in the corner of the screen.
--
HidePlayersBehindYou | hide players you can't see | like zombies behind your back.
SneakModeHideFromOtherPlayers | sneaking hides you from players | -
UsernameDisguises | covering your face hides your name | -
HideDisguisedUserName | nothing instead of a disguised name | -
SteamScoreboard | steam names and pictures in the players list | -
DisableScoreboard | no players list | -
HideAdminsInPlayerList | leave admins out of the players list | -
== building, fire and things
NoFire | no fire | except campfires.
AllowDestructionBySledgehammer | sledgehammers break buildings | -
SledgehammerOnlyInSafehouse | only in your own safehouse | -
ItemNumbersLimitPerContainer | most things in one container | 0 is no limit. small clutter counts too.
TrashDeleteAll | "delete all" on trash cans | -
--
BloodSplatLifespanDays | clean up blood | after this many days. 0 never does.
RemovePlayerCorpsesOnCorpseRemoval | clean up dead players too | along with the zombies, see the world settings.
== cars
SpeedLimit | top speed | lower is easier on the server.
CarEngineAttractionModifier | how far zombies hear engines | lower helps against lag.
DisableVehicleTowing | no towing cars | -
DisableTrailerTowing | no towing trailers | -
DisableBurntTowing | no towing burnt cars | -
== factions and war
Faction | players can make factions | -
FactionDaySurvivedToCreate | days to survive before making one | -
FactionPlayersRequiredForTag | members needed for a tag | -
War | factions can go to war | over safehouses.
--
WarStartDelay | warning before a war | in seconds.
WarDuration | how long a war lasts | in seconds.
WarSafehouseHitPoints | hits a safehouse can take | -
== discord and slack
DiscordEnable | link the chat to discord | -
DiscordToken | your discord bot's token | -
DiscordChatChannel | channel for the chat | -
--
DiscordLogChannel | channel for the logs | -
DiscordCommandChannel | channel for commands | -
WebhookAddress | slack's webhook address | -
== against cheating
DoLuaChecksum | everyone needs the same game files | others are kicked. this also catches a mod that's out of date.
AntiCheatSpeed | moving too fast | -
AntiCheatNoClip | walking through walls | -
AntiCheatHit | impossible hits | -
AntiCheatXP | impossible experience | -
--
AntiCheatPermission | doing what only admins may | -
AntiCheatSafeHouse | tricks with safehouses | -
AntiCheatSafety | tricks with pvp | -
AntiCheatPlayer | tricks with a player's state | -
AntiCheatChecksum | changed game files | -
AntiCheatPacketRate | sending too much | -
AntiCheatPacketException | sending nonsense | -
== saving
SaveWorldEveryMinutes | save the map every so many minutes | 0 only saves a place when everyone has left it, and when the server stops.
BackupsOnStart | its own backup at every start | next to the panel's backups. these can't be restored here.
BackupsOnVersionChange | its own backup after an update | -
--
BackupsPeriod | its own backup every so many minutes | 0 turns it off.
BackupsCount | how many of its own to keep | -
== admins and logs
PerkLogs | keep a log of skills | -
ClientActionLogs | actions to log | with semicolons in between.
ClientCommandFilter | commands to leave out of the log | with semicolons in between.
--
DisableRadioStaff | no radio for staff | -
DisableRadioAdmin | no radio for admins | -
DisableRadioGM | no radio for gms | -
DisableRadioOverseer | no radio for overseers | -
DisableRadioModerator | no radio for moderators | -
DisableRadioInvisible | no radio for who's invisible | -
== under the hood
MultiplayerStatisticsPeriod | time between measurements | in seconds. 0 turns them off.
MaxPacketsPerSecond | messages from each player | the most it handles in a second.
SwitchZombiesOwnershipEachUpdate | hand zombies over at every update | which player's game moves a zombie.
UltraSpeedDoesnotAffectToAnimals | animals don't speed up with sleep | -
UsePhysicsHitReaction | zombies fall by the laws of physics | -
`,
  world: `
== zombies
Zombies | how many zombies | -
ZombieLore.Speed | how fast they are | -
ZombieRespawn | new zombies | how often they come back to places nobody has seen for a while.
ZombieLore.Transmission | how you get infected | -
ZombieLore.Strength | how strong they are | -
ZombieLore.Toughness | how hard they are to kill | -
ZombieLore.SprinterPercentage | sprinters among them | in percent, when their speed is random.
--
Distribution | where they are | -
ZombieLore.Cognition | how smart they are | -
ZombieLore.Sight | how well they see | -
ZombieLore.Hearing | how well they hear | -
ZombieLore.Memory | how long they remember you | -
ZombieLore.Mortality | time until an infection kills | -
ZombieLore.Reanimate | time until the dead get up | -
ZombieLore.ActiveOnly | when they're active | at other times they're slower and mostly leave you alone.
ZombieLore.DoorOpeningPercentage | zombies that open doors | in percent, when how smart they are is random.
ZombieLore.DisableFakeDead | dead ones that aren't | some lie still until you're close.
ZombieLore.ZombiesDragDown | a group can drag you down | -
ZombieLore.ZombiesCrawlersDragDown | crawlers help with that | -
ZombieLore.ZombiesFenceLunge | they lunge at you over a fence | -
ZombieLore.CrawlUnderVehicle | crawling under cars | -
ZombieLore.SpottedLogic | better hiding | cars, light, weather and your traits help you to stay unseen.
ZombieLore.ThumpOnConstruction | they break what players built | -
ZombieLore.ThumpNoChasing | also when they aren't after anyone | -
ZombieLore.FenceThumpersRequired | zombies needed to break a tall fence | -
ZombieLore.FenceDamageMultiplier | how fast they break it | -
ZombieLore.TriggerHouseAlarm | they set off house alarms | -
ZombieLore.PlayerSpawnZombieRemoval | room to start | where there are no zombies when a new player arrives.
ZombieLore.ChanceOfAttachedWeapon | zombies with a weapon stuck in them | in percent.
ZombieLore.ZombiesArmorFactor | how much their armor helps them | -
ZombieLore.ZombiesMaxDefense | the most it can stop | in percent.
ZombieLore.ZombiesFallDamage | hurt by falling | -
ZombieVoronoiNoise | some chance in where they are | -
== power and water
ElecShutModifier | days until the power goes out | counted from july 9. -1 has it out from the start, and 2147483647 never.
WaterShutModifier | days until the water stops | counted the same way.
GeneratorSpawning | finding a generator | -
GeneratorFuelConsumption | fuel a generator uses | for every hour in the game.
AllowExteriorGenerator | generators power things outside | such as gas pumps.
--
GeneratorTileRange | how far a generator reaches | in squares.
GeneratorVerticalPowerRange | floors up and down | -
LightBulbLifespan | how long light bulbs last | higher is longer. 0 is forever.
AlarmDecayModifier | days that alarms still work | after the power is out.
== time
DayLength | how long a day takes | in real time.
StartMonth | month it starts in | only for a new world.
StartDay | day it starts on | only for a new world.
StartTime | time it starts at | only for a new world.
TimeSinceApo | months since it all began | for a new world. more is overgrown, and food has gone bad.
NightDarkness | how dark nights are | -
DayNightCycle | day and night | -
--
NightLength | how long nights are | the game itself no longer shows this one.
== loot
FoodLootNew | fresh food | -
CannedFoodLootNew | canned food and drinks | -
WeaponLootNew | weapons | -
RangedWeaponLootNew | guns | and what goes on them.
AmmoLootNew | ammo | -
MedicalLootNew | medicine | -
ToolLootNew | tools | -
SurvivalGearsLootNew | survival gear | -
--
ContainerLootNew | bags | -
MechanicsLootNew | car parts | and the tools for them.
SkillBookLoot | skill books | -
RecipeResourceLoot | recipes | -
ClothingLootNew | clothes | -
MaterialLootNew | materials | for crafting and building.
FarmingLootNew | farming | -
CookwareLootNew | for the kitchen | -
KeyLootNew | keys | -
LiteratureLootNew | other things to read | -
MediaLootNew | tapes and cds | -
MementoLootNew | keepsakes | -
OtherLootNew | everything else | also what you find when you search the ground in town.
== more or less loot over time
HoursForLootRespawn | hours until loot comes back | in what someone looted before. 0 is never.
MaximumLooted | buildings that were looted before you | in percent.
SeenHoursPreventLootRespawn | not where someone just was | hours in the game since a visit. 0 doesn't look at it.
MaxItemsForLootRespawn | not in what's still full | containers with this many things or more stay as they are.
ConstructionPreventsLootRespawn | not where players built | -
--
DaysUntilMaximumLooted | days until that many are | -
RuralLooted | in the country | how much of that counts for buildings there.
MaximumLootedBuildingRooms | big buildings are left alone | from this many rooms.
MaximumDiminishedLoot | loot that's gone in the end | in percent, as the days go by.
DaysUntilMaximumDiminishedLoot | days until that much is | -
ZombiePopLootEffect | more loot where more zombies are | 0 turns it off.
LootItemRemovalList | things that never show up | with commas in between, like Base.Axe,Base.Shotgun
RemoveStoryLoot | also not in the world's little stories | -
RemoveZombieLoot | also not on zombies | -
RollsMultiplier | tries for each container | better left at 1. more is a lot slower.
InsaneLootFactor | what "insanely rare" means | -
ExtremeLootFactor | what "extremely rare" means | -
RareLootFactor | what "rare" means | -
NormalLootFactor | what "normal" means | -
CommonLootFactor | what "common" means | -
AbundantLootFactor | what "abundant" means | -
== experience and skills
MultiplierConfig.Global | experience | for every skill. 2 is twice as fast.
MultiplierConfig.GlobalToggle | the same for every skill | off: each skill has its own, further down.
CharacterFreePoints | extra points for a new character | -
MinutesPerPage | minutes to read a page | in the game, for skill books.
LevelForMediaXPCutoff | no more learning from tv | from this level.
--
LevelForDismantleXPCutoff | no more learning from taking apart furniture | from this level. 0 always teaches.
LiteratureCooldown | days until a book is fun again | -
NegativeTraitsPenalty | cost of many bad traits | they then give fewer points.
SeeNotLearntRecipe | show recipes you don't know yet | -
MetaKnowledge | tapes and books you haven't finished | what the game shows of them.
MultiplierConfig.Fitness | fitness | -
MultiplierConfig.Strength | strength | -
MultiplierConfig.Sprinting | sprinting | -
MultiplierConfig.Nimble | nimble | -
MultiplierConfig.Lightfoot | lightfooted | -
MultiplierConfig.Sneak | sneaking | -
MultiplierConfig.Aiming | aiming | -
MultiplierConfig.Reloading | reloading | -
MultiplierConfig.Axe | axe | -
MultiplierConfig.Blunt | long blunt | -
MultiplierConfig.SmallBlunt | short blunt | -
MultiplierConfig.LongBlade | long blade | -
MultiplierConfig.SmallBlade | short blade | -
MultiplierConfig.Spear | spear | -
MultiplierConfig.Maintenance | maintenance | -
MultiplierConfig.Woodwork | carpentry | -
MultiplierConfig.Mechanics | mechanics | -
MultiplierConfig.Electricity | electrical | -
MultiplierConfig.MetalWelding | welding | -
MultiplierConfig.Doctor | first aid | -
MultiplierConfig.Cooking | cooking | -
MultiplierConfig.Farming | agriculture | -
MultiplierConfig.Fishing | fishing | -
MultiplierConfig.Trapping | trapping | -
MultiplierConfig.PlantScavenging | foraging | -
MultiplierConfig.Tracking | tracking | -
MultiplierConfig.Husbandry | animal care | -
MultiplierConfig.Butchering | butchering | -
MultiplierConfig.Tailoring | tailoring | -
MultiplierConfig.Masonry | masonry | -
MultiplierConfig.Pottery | pottery | -
MultiplierConfig.Carving | carving | -
MultiplierConfig.FlintKnapping | knapping | -
MultiplierConfig.Blacksmith | blacksmithing | -
MultiplierConfig.Glassmaking | glassmaking | -
== survivors
StarterKit | start with a few things | chips, water, a small backpack, a bat and a hammer.
MultiHitZombies | hit more than one zombie at once | with weapons that can.
StatsDecrease | getting hungry, thirsty and tired | -
EndRegen | catching your breath | -
InjurySeverity | how bad injuries are | -
Nutrition | food changes your weight | -
--
BoneFracture | broken bones | -
RearVulnerability | bitten from behind | how likely that is.
MuscleStrainFactor | sore muscles | from fighting and carrying. 0 turns it off.
DiscomfortFactor | uncomfortable clothes | 0 turns it off.
WoundInfectionFactor | infected wounds | the kind that isn't the zombies'. 0 does no harm.
AttackBlockMovements | swinging slows you down | -
EasyClimbing | climbing always works | over walls and up sheet ropes.
EnablePoisoning | poisoning food | -
EnableTaintedWaterText | warn about bad water | -
AllClothesUnlocked | every piece of clothing for a new character | -
NoBlackClothes | no clothes that look all black | -
ClothingDegradation | clothes wear out | -
== cars
EnableVehicles | cars | -
CarSpawnRate | how many cars | -
CarGeneralCondition | what shape they're in | -
VehicleEasyUse | easy cars | no locks, and no keys needed.
InitialGas | gas in the tank | -
ChanceHasGas | cars with any gas | -
--
LockedCar | locked cars | -
CarGasConsumption | gas they use | -
FuelStationGasInfinite | gas stations never run out | -
FuelStationGasEmptyChance | empty gas pumps | in percent.
FuelStationGasMin | least gas in a pump | 1 is full.
FuelStationGasMax | most gas in a pump | 1 is full.
TrafficJam | wrecks on the main roads | -
CarAlarm | car alarms | -
RecentlySurvivorVehicles | cars of other survivors | in good shape.
CarDamageOnImpact | damage to a car in a crash | -
PlayerDamageFromCrash | crashes hurt who's inside | -
DamageToPlayerFromHitByACar | being hit by a car | -
ZombieAttractionMultiplier | how loud engines are | to zombies.
SirenEffectsZombies | sirens attract zombies | -
SirenShutoffHours | hours until a siren stops | 0 never does.
== houses and events
Helicopter | the helicopter | it brings every zombie around to you.
MetaEvent | gunshots and screams far away | they get zombies moving.
Alarm | house alarms | -
LockedHouses | locked houses | -
SurvivorHouseChance | special houses | burnt ones, hidden stashes and other survivors' homes.
--
VehicleStoryChance | scenes on the road | like a police roadblock.
ZoneStoryChance | scenes elsewhere | like a campsite in the forest.
AnnotatedMapChance | maps with notes on them | -
Basement.SpawnFrequency | basements | -
SleepingEvent | nightmares and such | while you sleep.
MaximumRatIndex | rats and mice | -
DaysUntilMaximumRatIndex | days until that many | -
== food and farming
FarmingSpeedNew | how fast plants grow | -
FarmingAmountNew | how much you harvest | -
FoodRotSpeed | how fast food goes bad | -
FridgeFactor | how well fridges work | -
NatureAbundance | what you find in the wild | -
FishAbundance | fish | -
--
PlantResilience | how much plants can take | less water, and diseases.
PlantGrowingSeasons | plants have their season | -
KillInsideCrops | crops die indoors | house plants don't.
CompostTime | making compost | -
DaysForRottenFoodRemoval | days until rotten food disappears | -1 is never.
== weather and nature
Temperature | temperature | -
Rain | rain | -
ErosionSpeed | how fast nature takes over | -
ClimateCycle | the weather | -
FogCycle | fog | -
--
ErosionDays | or in days | 0 uses the menu above.
MaxFogIntensity | thickest fog | -
MaxRainFxIntensity | heaviest rain | -
EnableSnowOnGround | snow on the ground | -
== the map
Map.AllowMiniMap | small map on the screen | -
Map.AllowWorldMap | big map | -
Map.MapAllKnown | all of it known from the start | -
Map.MapNeedsLight | reading it needs light | -
== guns
FirearmUseDamageChance | how shots hit | with this, how well a player aims matters most.
FirearmNoiseMultiplier | how far shots are heard | by zombies.
FirearmJamMultiplier | jamming | 0 turns it off.
FirearmMoodleMultiplier | moods make you miss | such as panic. 0 turns it off.
FirearmWeatherMultiplier | weather makes you miss | 0 turns it off.
FirearmHeadGearEffect | so does what's on your head | like a welding mask.
== animals
AnimalRanchChance | animals on farms | -
AnimalStatsModifier | getting hungry and thirsty | -
AnimalAgeModifier | growing up | -
AnimalPregnancyTime | time until they give birth | -
AnimalEggHatch | time until eggs hatch | -
AnimalMilkIncModifier | milk | -
AnimalWoolIncModifier | wool | -
--
AnimalMatingSeason | they have a season for it | off: all year.
AnimalSoundAttractZombies | their noise attracts zombies | -
AnimalMetaPredator | foxes take chickens | when the hutch is open at night.
AnimalTrackChance | tracks of wild animals | -
AnimalPathChance | paths of wild animals | -
AnimalGrassRegrowTime | hours until grass is back | -
AnimalMetaStatsModifier | hungry and thirsty while nobody is near | -
== cleaning up and building
HoursForCorpseRemoval | hours until bodies disappear | -1 is never. bodies are hard on the server.
HoursForWorldItemRemoval | hours until dropped things disappear | only what's on the list below. 0 is never.
WorldItemRemovalList | what disappears | with commas in between.
ItemRemovalListBlacklistToggle | everything except that list | careful: that's all that players put on the ground.
FireSpread | fire spreads | -
ConstructionBonusPoints | how strong your buildings are | -
--
BloodLevel | blood | -
BloodSplatLifespanDays | days until blood disappears | 0 is never.
DecayingCorpseHealthImpact | bodies make you sick | -
ZombieHealthImpact | zombies too | the ones that still walk.
MaggotSpawn | maggots | -
MaximumFireFuelHours | hours that a fire can burn | on what fits in it.
ClayLakeChance | clay at lakes | 1 is everywhere.
ClayRiverChance | clay at rivers | 1 is everywhere.
PlaceDirtAboveground | dirt on upper floors | better left off. it can slow the game down.
== zombie numbers, exactly
ZombieConfig.PopulationMultiplier | how many | "how many zombies" at the top changes this too.
ZombieConfig.PopulationStartMultiplier | at the start | -
ZombieConfig.PopulationPeakMultiplier | at their peak | -
ZombieConfig.PopulationPeakDay | day of that peak | -
ZombieConfig.RespawnHours | hours until new ones | 0 turns it off. "new zombies" at the top changes these three too.
ZombieConfig.RespawnUnseenHours | hours a place must be unseen | -
ZombieConfig.RespawnMultiplier | how many come back at a time | 1 is all of them.
--
ZombieConfig.RedistributeHours | hours until they spread out again | to places that are empty. 0 turns it off.
ZombieMigrate | they move to empty places | -
ZombieConfig.FollowSoundDistance | how far they walk to a sound | -
ZombieConfig.RallyGroupSize | size of a group | 0 makes no groups.
ZombieConfig.RallyGroupSizeVariance | how much that differs | in percent.
ZombieConfig.RallyTravelDistance | how far they walk to a group | -
ZombieConfig.RallyGroupSeparation | room between groups | -
ZombieConfig.RallyGroupRadius | how close a group stays | -
ZombieConfig.ZombiesCountBeforeDelete | most zombies at once | the game removes some above this. 0 never does.
`,
};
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
  Apocalypse: 'apocalypse, how a new world starts out',
  Outbreak: 'outbreak, a bit easier',
  Rising: 'rising, few zombies and weak ones',
  Extinction: 'extinction, harder',
  SixMonthsLater: 'six months later, overgrown and without power',
};
const plainly = (text) => text.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toLowerCase();  // a name for what has none here
const same = (a, b) => a === b || (a !== '' && b !== '' && Number(a) === Number(b));
const zomboidNames = {};  // "game:MaxPlayers" is "player limit", for what waits for a restart
for (const [which, text] of Object.entries(ZOMBOID)) for (const line of text.split('\n')) if (line.includes(' | ')) { const [key, name] = line.split(' | '); zomboidNames[which + ':' + key] = name; }

// Each page: the settings as the server has them, what you changed since, and the rows that show them.
const optionPages = { game: null, world: null };
let optionsFor = '';  // the server and the settings the rows were made for
const optionsDirty = () => Object.values(optionPages).some((page) => page && (page.edits.size > 0 || page.wrong.size > 0));

async function loadOptions() {
  const id = current;
  try {
    const data = await api('/api/' + id + '/options', { op: 'read' });
    if (id === current && !optionsDirty()) showOptions(data);
  } catch (error) { failed(error); }
}

function closeOptions() {
  optionsFor = '';
  for (const which of Object.keys(optionPages)) { optionPages[which] = null; $(which + 'Editor').hidden = true; $(which + 'Settings').replaceChildren(); }
}

function showOptions(data) {
  const made = current + ' ' + ['game', 'world'].map((which) => data[which].map((item) => item.key + item.kind).join()).join(' ');
  const fresh = made !== optionsFor;
  const early = !data.world.length;  // it writes them all at its first start
  for (const which of ['game', 'world']) {
    $(which + 'Early').hidden = !early;
    $(which + 'Editor').hidden = early;
  }
  if (early) { closeOptions(); for (const which of ['game', 'world']) setText(which + 'Sum', 'start the server once first.'); return; }
  for (const which of ['game', 'world']) {
    if (fresh) optionPages[which] = buildOptions(which, data[which]);
    const page = optionPages[which];
    for (const item of data[which]) page.items.set(item.key, item);
    for (const [key, row] of page.rows) row.show(optionNow(page, key));
    optionState(which);
  }
  if (fresh) {
    const pick = $('presetPick');
    pick.replaceChildren(new Option('choose one', ''), ...data.presets.sort((a, b) => Object.keys(PRESETS).indexOf(a) - Object.keys(PRESETS).indexOf(b)).map((name) => new Option(PRESETS[name] || plainly(name), name)));
    $('presetBox').hidden = !data.presets.length;
    optionsFor = made;
    feel();
  }
}

const optionNow = (page, key) => (page.edits.has(key) ? page.edits.get(key) : page.items.get(key).value);

function buildOptions(which, list) {
  const page = { which, items: new Map(list.map((item) => [item.key, item])), edits: new Map(), wrong: new Set(), rows: new Map(), cards: [] };
  const box = $(which + 'Settings');
  box.replaceChildren();
  let card = null;
  const section = (name) => {
    const main = groupCard(box, name), rest = make('div'), more = make('button', 'plain fold');
    more.type = 'button';
    rest.hidden = true;
    rest.id = which + 'Rest' + page.cards.length;
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-controls', rest.id);
    folds(more, rest);
    card = { main, rest, more, part: main.parentNode, name, into: main, rows: [] };
    page.cards.push(card);
  };
  const add = (key, name, about) => {
    const row = optionRow(page, page.items.get(key), name, about);
    page.rows.set(key, row);
    card.rows.push(row);
    card.into.append(row.row);
  };
  for (const line of ZOMBOID[which].trim().split('\n')) {
    if (line.startsWith('== ')) section(line.slice(3));
    else if (line === '--') card.into = card.rest;
    else { const [key, name, about] = line.split(' | '); if (page.items.has(key)) add(key, name, about); }
  }
  // What this page has no name for: a mod's, by its table in the file, and whatever a newer Zomboid adds.
  const others = {};
  for (const key of page.items.keys()) if (!page.rows.has(key) && !(which === 'world' && ZOMBOID_OLD.includes(key)) && page.items.get(key).kind !== 'odd') (others[key.includes('.') ? key.split('.')[0] : ''] ||= []).push(key);
  for (const [table, keys] of Object.entries(others)) {
    section(table ? 'from ' + plainly(table) : 'other');
    keys.forEach((key, i) => { if (i === 8) card.into = card.rest; add(key, plainly(key.split('.').pop())); });
  }
  for (const one of page.cards) {
    const hidden = one.rest.children.length;
    one.part.hidden = !one.rows.length;
    if (!hidden) continue;
    one.more.dataset.words = one.more.textContent = 'show ' + hidden + ' more';
    one.main.append(one.more, one.rest);
  }
  $(which + 'Find').value = '';
  return page;
}

// What the game says, but not all of it: the first sentences, as far as they fit.
function shortly(text) {
  let said = '';
  for (const part of text.replace(/^\[!\][^[]*\[!\]\s*/, '').match(/.+?(?:[.!?](?=\s|$)|$)\s*/g) || []) { if (said && (said + part).length > 150) break; said += part; }
  return said.trim().toLowerCase();
}

function optionRow(page, item, name, about) {
  const { key, kind } = item, whole = item.whole, row = make('label', 'setting'), words = make('span'), problem = make('small', 'bad');
  const control = make(kind === 'menu' ? 'select' : kind === 'text' ? 'textarea' : 'input'), notes = [];
  problem.setAttribute('role', 'alert');
  const bounds = kind === 'number' && (item.high >= 1e9 ? item.low + ' or more' : 'from ' + item.low + ' to ' + item.high);
  if (about && about !== '-') notes.push(about);
  else if (!about && item.about) notes.push(shortly(item.about));
  if (kind === 'number') notes.push(bounds + ', normally ' + Number(item.usual) + '.');
  const usual = kind === 'menu' && item.usual && (item.choices.find(([value]) => value === item.usual) || [])[1];
  if (usual && !/^normal$/i.test(usual)) notes.push('normally ' + usual.toLowerCase() + '.');
  if (item.later) notes.push('after a restart.');
  words.append(make('span', '', name));
  if (notes.length) words.append(make('small', '', notes.join(' ')));
  words.append(problem);
  if (kind === 'menu') control.append(...item.choices.map(([value, label]) => new Option(label.toLowerCase(), value)));
  else if (kind === 'number') { control.type = 'number'; control.min = item.low; control.max = item.high; control.step = whole ? 1 : 'any'; control.inputMode = item.low < 0 ? 'text' : whole ? 'numeric' : 'decimal'; control.onwheel = () => control.blur(); }
  else if (kind === 'switch') { control.type = 'checkbox'; control.className = 'switch-box'; control.setAttribute('role', 'switch'); }
  else if (kind === 'secret') { control.type = 'password'; control.autocomplete = 'off'; row.classList.add('wide'); }
  else { control.rows = item.value.length > 60 || ['ServerWelcomeMessage', 'PublicDescription'].includes(key) ? 2 : 1; control.maxLength = 2000; row.classList.add('wide'); }
  control.spellcheck = false;
  const fine = (value) => kind !== 'number' || ((whole ? /^-?\d{1,10}$/ : /^-?\d{1,10}(\.\d{1,6})?$/).test(value) && Number(value) >= item.low && Number(value) <= item.high);
  const show = (value) => {
    problem.textContent = '';
    control.removeAttribute('aria-invalid');
    if (kind === 'switch') control.checked = value === 'true';
    else if (kind === 'secret') { control.value = value; control.placeholder = page.items.get(key).set ? 'there is one. type another to replace it' : 'none yet'; }
    else {
      if (kind === 'menu' && !item.choices.some(([one]) => one === value) && ![...control.options].some((one) => one.value === value)) control.append(new Option(value, value));
      if (control.value !== value) control.value = value;
    }
  };
  control.oninput = () => {
    const value = kind === 'switch' ? String(control.checked) : kind === 'text' ? control.value.replace(/\s*\n\s*/g, key === 'ServerWelcomeMessage' ? ' <LINE> ' : ' ') : control.value.trim();
    const good = fine(value);
    problem.textContent = good ? '' : 'use a ' + (whole ? 'whole ' : '') + 'number ' + (item.high >= 1e9 ? 'of ' : '') + bounds + '.';
    control.setAttribute('aria-invalid', String(!good));
    page.wrong[good ? 'delete' : 'add'](key);
    if (good) {
      setOption(page, key, value);
      for (const [other, one] of linkedTo(key, value)) if (page.rows.has(other)) { page.wrong.delete(other); setOption(page, other, one); page.rows.get(other).show(one); }
    }
    optionState(page.which);
  };
  if (kind === 'menu') { const both = make('span', 'pop'); both.append(control); row.append(words, both); } else row.append(words, control);
  return { row, show, say: (name + ' ' + notes.join(' ') + ' ' + key + ' ' + (item.choices || []).map(([, label]) => label).join(' ')).toLowerCase() };
}

function setOption(page, key, value) {
  const item = page.items.get(key);
  if (item && (item.kind === 'number' ? same(value, item.value) : value === item.value)) page.edits.delete(key); else if (item) page.edits.set(key, value);
}

function optionState(which) {
  const page = optionPages[which], changed = page.edits.size > 0 || page.wrong.size > 0, shown = new Set([...page.edits.keys(), ...page.wrong]);
  for (const [key, { row }] of page.rows) row.classList.toggle('changed', shown.has(key));
  const n = shown.size;
  $(which + 'Save').disabled = !changed || page.wrong.size > 0;
  $(which + 'Discard').hidden = !changed;
  $(which + 'Editor').classList.toggle('changed', changed || Boolean(page.settling));
  if (changed || !page.settling) $(which + 'Note').textContent = changed ? 'waiting: ' + (n > 1 ? n + ' changes' : '1 change') + ' not saved yet' : '';
  const word = (key) => { const item = page.items.get(key); return ((item && item.choices && item.choices.find(([value]) => value === optionNow(page, key))) || [])[1]; };
  const now = (key) => page.items.has(key) && optionNow(page, key);
  const sum = which === 'game' ? ['up to ' + now('MaxPlayers') + ' players', now('Open') === 'true' ? 'anyone can join' : 'whitelist only', 'pvp ' + (now('PVP') === 'true' ? 'on' : 'off')]
    : [word('Zombies') && (word('Zombies') === 'None' ? 'no' : word('Zombies') + ' amount of') + ' zombies', word('ZombieLore.Speed') && word('ZombieLore.Speed').replace('Random', 'random speed'), word('DayLength') && 'days of ' + word('DayLength').replace(', ', ' ')].filter(Boolean);
  setText(which + 'Sum', changed ? 'you have changes that aren\'t saved yet.' : sum.join(', ').toLowerCase() + '.');
  $(which + 'Sum').classList.toggle('wait', changed);
}

// Searching goes through both what's in view and what's folded away. Each word has to be somewhere in a row.
function findOptions(which) {
  const page = optionPages[which], wanted = $(which + 'Find').value.toLowerCase().split(/\s+/).filter(Boolean);
  if (!page) return;
  let n = 0;
  for (const card of page.cards) {
    let here = 0;
    for (const { row, say } of card.rows) { row.hidden = !wanted.every((word) => say.includes(word) || card.name.includes(word)); if (!row.hidden) here++; }
    n += here;
    card.part.hidden = !here;
    card.more.hidden = wanted.length > 0;
    card.rest.hidden = !wanted.length && card.more.getAttribute('aria-expanded') !== 'true';
  }
  if (which === 'world') $('presetBox').hidden = wanted.length > 0 || $('presetPick').options.length < 2;
  setText(which + 'Found', !wanted.length ? '' : n ? n + (n === 1 ? ' setting' : ' settings') : 'nothing by that name. try another word.');
  $(which + 'Found').hidden = !wanted.length;
}

async function usePreset(name) {
  const page = optionPages.world, label = (PRESETS[name] || plainly(name)).split(',')[0];
  try {
    const { values } = await api('/api/' + current + '/options', { op: 'preset', name });
    if (page !== optionPages.world) return;
    // A preset can have a menu that differs from the number it stands for. The menu is what its maker meant.
    for (const key of Object.keys(ZOMBOID_LINKS)) for (const [other, one] of linkedTo(key, values[key])) if (page.items.has(other) && same(values[other] || '', page.items.get(other).usual)) values[other] = one;
    page.wrong.clear();
    for (const [key, value] of Object.entries(values)) if (page.items.has(key) && page.items.get(key).kind !== 'odd') setOption(page, key, value);
    for (const [key, row] of page.rows) row.show(optionNow(page, key));
    optionState('world');
    toast(page.edits.size ? label + ' is filled in, not saved yet' : 'that\'s how it is already');
  } catch (error) { failed(error); }
}

async function saveOptions(which) {
  const page = optionPages[which], id = current, held = document.activeElement === $(which + 'Save'), sent = Object.fromEntries(page.edits);
  let done = false;
  await spin($(which + 'Save'), async () => {
    try {
      const data = await api('/api/' + id + '/options', { op: 'save', which, set: sent });
      toast('saved');
      done = page.settling = true;
      if (optionPages[which] !== page) return;  // closed meanwhile
      for (const [key, value] of Object.entries(sent)) if (page.edits.get(key) === value) page.edits.delete(key);  // not what was typed since
      if ([...page.items].some(([key, item]) => !data[which].some((one) => one.key === key && one.kind === item.kind))) { optionsFor = ''; }
      const off = last.status === 'offline' || last.status === 'crashed', waits = which === 'world' || Object.keys(sent).some((key) => page.items.get(key).later);
      showOptions(data);
      optionProblem(which, '');
      if (optionPages[which] && !optionsDirty()) $(which + 'Note').textContent = off ? 'saved, for the next start.' : waits ? 'saved. restart the server when it suits you to use it.' : 'saved, and in use right away.';
      refresh();
    } catch (error) { if (error.status === 401) showLogin(); else optionProblem(which, error.message); }
  }, 'saving…');
  if (!done) return;
  ticked($(which + 'Save'));
  setTimeout(() => {
    page.settling = false;
    if (optionPages[which] !== page) return;
    $(which + 'Editor').classList.toggle('changed', page.edits.size > 0 || page.wrong.size > 0);
    if (held && document.activeElement === document.body) $(which + 'Title').focus({ preventScroll: true });
  }, 1300);
}
function optionProblem(which, text) { $(which + 'Problem').textContent = text; $(which + 'Problem').hidden = !text; }

// app.js calls this once, when the page is there.
function startOptions() {
  for (const which of ['game', 'world']) {
    $(which + 'Editor').onsubmit = (event) => { event.preventDefault(); if (!$(which + 'Save').disabled) saveOptions(which); };
    $(which + 'Discard').onclick = () => ask('discard your changes? the settings go back to what was last saved.', 'discard changes', () => {
      const page = optionPages[which];
      page.edits.clear();
      page.wrong.clear();
      for (const [key, row] of page.rows) row.show(optionNow(page, key));
      optionProblem(which, '');
      optionState(which);
      loadOptions();
    }, true);
    $(which + 'Find').oninput = () => findOptions(which);
    $(which + 'Find').onkeydown = (event) => {
      if (event.key === 'Enter') event.preventDefault();  // that would save
      if (event.key === 'Escape' && $(which + 'Find').value) { event.stopPropagation(); $(which + 'Find').value = ''; findOptions(which); }
    };
    $(which + 'Editor').addEventListener('keydown', (event) => { if (event.key === 's' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $(which + 'Editor').requestSubmit(); } });
  }
  $('presetPick').onchange = () => { const name = $('presetPick').value; $('presetPick').value = ''; if (name) usePreset(name); };
}
