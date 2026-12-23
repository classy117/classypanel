'use strict';
// Zomboid's settings: the server's own, and the world's. settings.js draws them, the same way as Minecraft's.
//
// What a setting can be, and what the game says about it, comes from this server's own files (see zomboid.py). Here is only what each
// one is called on the page, which ones belong together, and which come first: the ones most people change are at the top of a
// section. A line is "Key | name | what it does". Without the last part the game's own words are shown, and "-" shows none.
// "== name" starts a section, and "--" is where it folds. Whatever isn't in here, like the settings of a mod, comes after the rest.
const ZOMBOID = {
  game: `
== who can join
Open | only let in who's on the whitelist | the players page has this too.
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
RemovePlayerCorpsesOnCorpseRemoval | clean up dead players too | along with the zombies, see "cleaning up".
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
// The sections on the page: an id, a name, what's in it, and its groups. Those are the sections of the two lists above, "game:" for the
// server's own and "world:" for the world's.
const ZOMBOID_SECTIONS = [
  ['joining', 'joining', 'who gets in, and the server list.', ['', 'game:who can join']],
  ['players', 'players', 'survivors, sleep and dying.', ['survivors', 'world:survivors'], ['sleeping and dying', 'game:sleeping and dying'], ['names and the map', 'game:names and the map']],
  ['skills', 'skills', 'how fast everyone learns.', ['', 'world:experience and skills']],
  ['creatures', 'zombies', 'how many, how fast, and animals.', ['zombies', 'world:zombies'], ['their numbers, exactly', 'world:zombie numbers, exactly'], ['animals', 'world:animals']],
  ['world', 'world', 'time, weather, power and farming.', ['time', 'world:time'], ['power and water', 'world:power and water'], ['weather and nature', 'world:weather and nature'], ['food and farming', 'world:food and farming'], ['houses and events', 'world:houses and events'], ['the map', 'world:the map']],
  ['loot', 'loot', 'how much, and if it comes back.', ['how much', 'world:loot'], ['over time', 'world:more or less loot over time'], ['guns', 'world:guns']],
  ['pvp', 'pvp and safehouses', 'fights, safehouses and factions.', ['pvp', 'game:pvp'], ['safehouses', 'game:safehouses'], ['factions and war', 'game:factions and war']],
  ['cars', 'cars', 'how many, their state and top speed.', ['cars', 'world:cars'], ['driving and towing', 'game:cars']],
  ['building', 'building', 'fire, sledgehammers and cleaning up.', ['building and fire', 'game:building, fire and things'], ['cleaning up', 'world:cleaning up and building']],
  ['chat', 'chat', 'chat, voice and discord.', ['chat and voice', 'game:chat and voice'], ['discord and slack', 'game:discord and slack']],
  ['admins', 'admins', 'logs and radios.', ['', 'game:admins and logs']],
  ['safety', 'safety', 'what happens to cheaters.', ['', 'game:against cheating']],
  ['advanced', 'under the hood', 'you can leave these alone.', ['saving', 'game:saving'], ['', 'game:under the hood']],
];
// What most people change, from all of the sections.
const ZOMBOID_BASICS = ['world:Zombies', 'world:ZombieLore.Speed', 'game:MaxPlayers', 'game:PVP', 'world:MultiplierConfig.Global', 'world:DayLength', 'game:SleepAllowed', 'world:ZombieRespawn', 'world:HoursForLootRespawn', 'world:StarterKit'];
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
  for (const which of ['game', 'world']) for (const one of early ? [] : data[which]) if (one.kind !== 'odd' && !(which === 'world' && ZOMBOID_OLD.includes(one.key))) all.push({ ...one, id: which + ':' + one.key, which, name: plainly(one.key.split('.').pop()), about: '', says: one.about, later: which === 'world' || one.later, flip: one.key === 'Open' });
  const made = all.map((item) => item.id + item.kind).join(), fresh = !book || book.of !== current || book.made !== made;
  if (fresh) {
    const byId = new Map(all.map((item) => [item.id, item])), lists = {}, others = {};
    for (const which of ['game', 'world']) {
      let group = null, into = null;
      for (const line of ZOMBOID[which].trim().split('\n')) {
        if (line.startsWith('== ')) { group = lists[which + ':' + line.slice(3)] = { top: [], rest: [] }; into = group.top; } else if (line === '--') into = group.rest;
        else { const [key, name, about] = line.split(' | '), item = byId.get(which + ':' + key); if (item) { Object.assign(item, { name, about: about === '-' ? '' : about, known: true }); into.push(item.id); } }
      }
    }
    for (const item of all) if (!item.known) { item.about = shortly(item.says || ''); (others[item.key.includes('.') ? item.key.split('.')[0] : ''] ||= []).push(item.id); }
    const sections = Object.fromEntries(ZOMBOID_SECTIONS.map(([id, , , ...groups]) => [id, groups.map(([name, list]) => ({ name, ...lists[list] }))]));
    sections.others = Object.entries(others).map(([table, ids]) => ({ name: table ? 'from ' + plainly(table) : 'other', top: ids.slice(0, 8), rest: ids.slice(8) }));
    newBook(all, sections, ZOMBOID_BASICS);
    book.made = made;
    book.early = early;
    book.presets = [...data.presets].sort((a, b) => Object.keys(PRESETS).indexOf(a) - Object.keys(PRESETS).indexOf(b));
    $('presetPick').replaceChildren(new Option('choose one', ''), ...book.presets.map((name) => new Option(PRESETS[name] || plainly(name), name)));
  } else for (const item of all) Object.assign(book.items.get(item.id), { value: item.value, set: item.set, later: item.later });
  showSettings(fresh);
}

async function usePreset(name) {
  const page = book, held = LOCKS.filter((key) => page.items.has('world:' + key) && last.locked.includes(key)).map((key) => page.items.get('world:' + key).name);
  if (held.length) return showProblem('first unlock ' + held.join(' and ') + '. a preset changes those too.');
  const label = (PRESETS[name] || plainly(name)).split(',')[0];
  try {
    const { values } = await api('/api/' + current + '/options', { op: 'preset', name });
    if (page !== book) return;
    const item = (key) => page.items.get('world:' + key);
    // A preset can have a menu that differs from the number it stands for. The menu is what its maker meant.
    for (const key of Object.keys(ZOMBOID_LINKS)) for (const [other, one] of linkedTo(key, values[key])) if (item(other) && same(values[other] || '', item(other).usual)) values[other] = one;
    page.wrong.clear();
    for (const [key, value] of Object.entries(values)) if (item(key)) putEdit('world:' + key, value);
    showSettings(false);
    toast(page.edits.size ? label + ' is filled in, not saved yet' : 'that\'s how it is already');
  } catch (error) { failed(error); }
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
