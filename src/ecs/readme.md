# ecs

The entity world (miniplex) and the systems that step it every frame, in a fixed order.

## Public API
- `World` (`world.ts`): the miniplex world plus game state the systems share: `getByNetId`,
  `playerEntity` (the hero), `removeHero`, `mapIndex`, `terrain`, `pathfinder`, the input
  targets (`attackTarget`, `castRequest`, `pickupTarget`, `talkTarget`, ...) and the terrain
  readers (`getTerrainHeight`, `isWalkable`, `getTerrainFlag`, `getTerrainLayers`, ...).
- `Entity` (`world.ts`): one `Partial<{...}>` type with every component. Also `NetEntity`,
  `Item`, `DeathMotion`, `TerrainLayers`, `ISystemFactory`. `world.ts` also merges the bus events
  that carry an entity (`objectDamaged`, `objectEffect`) into `EventMap` (`core/eventBus/events.ts`).
- `createWorld(scene)` (`createWorld.ts`): builds the world and returns `updateSystems(dt)`.
  Called once from `app/boot.tsx`.
- `Ecs.world` (`current.ts`): the live world, null until boot sets it. Observable; imports only
  mobx, so controllers, content and windows read it without reaching the app.
- A few systems export helpers other code reads (`isHeroUnderRoof`, `mayBeCeilingPiece` in `roofDetection.ts`,
  `isTeleporting` / `teleportMountAlpha` in `teleportSystem.ts`, `autoGetItem` in `itemPickupSystem.ts`: Space walks
  to the first drawn item under three tiles, `AutoGetItem`, NewUIHotKey.cpp:455; `startPositionSlide` /
  `isSliding` in `positionSlideSystem.ts`: `modules/scope/net.ts` starts one on `ObjectMoved`, and the
  attack, cast, talk, pickup, rest, walk and gate systems wait while the hero slides).
- `systems/othersShown.ts`: the crowd options (ours, Options > Video > World): `isOtherPlayer`,
  `gearEffectsShown` (`itemGlowSystem` lights no sparkle, aura or lamp for another player's gear while
  `otherGearEffects` is off) and `petShown` (`petSystem` spawns no pet or raven for another player while
  `otherPets` is off; a ridden mount stays), `animationsHeld` (`animationHoldSystem` holds other players'
  or the NPCs' looping clips still through `ModelObject.setAnimationsHeld` while `otherPlayerAnimations` /
  `npcAnimations` is off; swings and deaths still play). The hero and the monsters are never thinned.
  `calculateVisibilitySystem.ts` `capDrawnDrops`: with `dropDrawCap` on (off by default) only the nearest
  `MAX_DRAWN_DROPS` (150) ground items stay visible; the rest are hidden and looked at again in 0.25 s.

## How it works
- A system is a factory `(world) => { update?(dt) }` in `systems/`. `createWorld.ts` lists every
  factory in `factories`; the list order is the run order, and the comments next to entries say
  why one must run before another (input before attack, animation before pets, movement before the
  screen projection, `RenderSystem` near the end with `ClothSystem` after it).
- `updateSystems(dt)` runs them in that order. With the perf overlay open (Shift+Ctrl+Alt+P) it
  also times each system (`recordSystemTime`).
- Controllers with per-frame work are stepped from their system: `EffectSystem` ->
  `effects.update`, `AttackSystem` -> `combat.update`, `WeatherSystem` -> `weather.update`,
  `ClothSystem` -> `cloth.update` (and each character's cloths, named by `cloaksFor`).
- `World.byNetId` indexes every entity with `netId` + `transform`, kept by the query's add / remove
  hooks. The newest add wins; removing one entity of a shared id falls back to the survivor.
- The visibility sweep compares squared tile distances before applying the ground item cap.
- Labels and emoji anchors share the current camera's viewport projection for one frame.
  An empty query still signals the end of the frame.
- The terrain readers on `World` are stubs until `loadMapIntoScene` binds them to the loaded map.
- `world.ts` declines hot updates: a second `World` class would fork the ECS.

## Depends on / used by
- uses: most controllers, the modules' state through their doors (`Hero`, `Session`, `Bag`,
  `HeroSkills`, `Merchant`, ...), `controllers/interface/uiState.ts`, `modules/scope/net.ts` (`spawnPlayer`), `src/core`.
- used by: `app/boot.tsx` (`createWorld`); `Entity` / `World` types everywhere an entity is
  touched (controllers, modules, `versions/shared` maps, skills, npcs, monsters, ui).

## Change it
- add a system: write `systems/<name>System.ts` exporting `const <Name>System: ISystemFactory`,
  import it in `createWorld.ts` and put it in `factories` where its inputs are ready. Say why in
  a one-line comment when the position matters.
- add a component: add an optional field to `Entity` in `world.ts`; query it with
  `world.with('field')`.
- per-frame code allocates nothing and walks no scene graph
  ([../../docs/guidelines/performance.md](../../docs/guidelines/performance.md)).

## Tests
- `systems/appearanceSystem.test.ts`: the class head bare-headed and under each open helm, off under every other
  helm and in the Chaos Castle skin, and back on when the helm allows it (SetCharacterScale, ZzzCharacter.cpp:12114-12128);
  the class's own models (Monk sets, Dark Lord masks); a held item's `ItemObjectAttribute` mesh rules; a glove weapon
  skinned to the body.
- `systems/clothSystem.test.ts`: each player body hangs what the wearers' rule names, the monsters too (the
  Nightmare off the rig, the Death King on it, a player in a monster's body as that monster), the Chaos Castle flag,
  no cloth stepped or drawn while cloaked or unseen, held under stun or sleep, the cloth's shadow while a
  link object (wing slot, held weapon, Imp) is drawn, the pants part's set and model and the shadow pass handed
  to the rule, a body's set dropped with its pants', and a dying body's sets fading once its Rot passes 1.
- `systems/animationSystem.test.ts`: the hero and a player with no reported speeds take the hero's
  attack and magic speed; another player with speeds from the scope packet keeps its own; a monster
  sliding in its walk clip (the Crust) keeps it until the slide ends.
- `systems/deathSystem.test.ts`: Chaos Castle bomb sounds on odd ticks 15..25, the pit scream,
  no sound off the Blood Castle bridge, the skill knock and Nova motes, the Dead counter in whole
  ticks at 25 fps, the Die clip at Dead 15 (less the hero's blow wait), the fade from the kill, the
  Classic shadow off a body that loses it in death.
- `systems/mapDoorSystem.test.ts`: Devias door creaks (repeat while the hero stays, stop out of
  range, one per wave, retry when a creak did not start).
- `systems/restObjectRay.test.ts`: the rest-object picking ray matches `scene.pick`.
- `systems/restObjectSystem.test.ts`: arriving at a pose box or seat sends the walk stop on its tile
  with the new facing before the action (none for a healing spot); a seat on a mount outside town is refused.
  `restAnyWall`: a click on a straight wall leans beside it on Enhanced and nowhere on Classic.
- `systems/ceilingHideSystem.test.ts`: the roof over the hero fades on Enhanced, stays drawn but
  detected on Classic, and comes back when `roofFade` is turned off.
- `systems/attackSystem.test.ts`: a swing sends the walk stop (`LetHeroStop`) before its hit, on the
  cut step's destination tile. `autoQuiver` puts the next quiver in when the server takes the empty
  one, only where the server and the player allow it, and never one the player lifted. On Enhanced
  (`swingFill`) a clip quicker than the time between swings slows after its blow to end with it.
  A swing waits while the server slides the hero in.
- `systems/positionSlideSystem.test.ts`: `ObjectMoved` lands the tile at once and draws the body a
  fifth closer each 25 fps tick, on the tile after 15 with its tile-centre offset back
  (`PushingCharacter`), on every preset and at any distance, stopped on arrival; the hero counts as sliding for the 15
  ticks even without moving; Chaos Castle's corner, stop and walk-off; the Crust's 0.07 and stop,
  and its walk as a slide (any other monster walks its path); the ball's kick (sparks, sound, hop, roll).
- `systems/itemPickupSystem.test.ts`: the pickup request marks the drop `pickupAsked`; Space takes the
  first drawn item under three tiles, not the nearest.
- `systems/gmMark.test.ts`: the GM buff or the hero's operator status asks for the Webzen mark, cloaking hides it.
- `systems/headTrackingSystem.test.ts`: a NaN head angle (a zero-sized canvas in a hidden tab) falls back to the rest pose; `turnHeadBone` turns once on a held clip and goes back to a new clip pose.
- `systems/creditsAccent.test.ts`: who the credits module draws for (the hero by the hero's name), never a
  monster, NPC or cloaked character.
- `systems/npcTalkSystem.test.ts`: the Gateway Machine is talked to from 5.5 tiles with no free tile beside it.
- `systems/calculateVisibilitySystem.test.ts`: the ground item cap leaves a normal pile alone and hides the
  farthest past it.
- `systems/itemGlowSystem.test.ts`: the bolts in a hand turn gold while Infinity Arrow holds, on both Skill effects
  branches. The gear key changes only with what the lamp reads (level, excellent, ancient,
  sockets, slot, re-apply, gear effects); it is written in place, no string per character per frame.
- `systems/modelLoaderSystem.test.ts`: `selectNearest` puts the nearest pending models first without a sort.
- `systems/othersShown.test.ts`: the crowd options hide only other players' gear effects and pets, never a
  ridden mount, the hero's or a monster's; hold other players' and the NPCs' clips, never the hero, a monster or a trap.
- `systems/playerControllerSystem.test.ts`: a ground click calls off a standing cast, except while the
  right button is held; a click while the server slides the hero in is lost, walk and attack alike.
- `systems/skillCastSystem.test.ts`: a cast that cuts a walk stops it on the path's next node.
  Dark Side's follow-up blows draw on each target the server named and send nothing; with nothing selected it is cast where the hero stands, target key 0.
  A bow skill with no arrows in hand reloads the next quiver instead of shooting, and is dropped
  when the bag has none (`CheckArrow`). Heal and the other `playerOrSelf` casts are cancelled with a
  monster selected and land on the caster with nothing selected.

## Notes
Long file comments from `systems/`, condensed.

### ambientParticleSystem.ts
Picks which weather / leaf / dust recipes (`controllers/weather/ambientWeather.ts`) live for the
current map, weather and room, and drags hero-relative ones with the hero (`MoveLeaves`). Lorencia
leaves (`CreateLorenciaLeaf`), Noria petals and Atlans drift (`CreateAtlanseLeaf` numbers), Devias
snow (`CreateDeviasSnow`), Blood Castle embers (`MoveObjectOnEffect`), rain on outdoor maps while
`WeatherStatusUpdate` says 1, dust inside tavern rooms (each map's `weather.leaves` / `weather.dust`). Sky weather is clipped by room openings
(`weather/roomClip.ts`). Nothing switches off at once: the emit rate ramps to zero and the emitter
is disposed after its last particle dies, except on a map change. A recipe with a `schedule` reads
gusts from `ambientSchedule.ts`, rolled from `serverNow()` so every client sees the same weather.

### animationSystem.ts
Clip speeds come from `controllers/anim`. The attack and magic speeds that scale them are another
player's own when the extended scope packet sent them (its `speeds` component), else the hero's: the
original's `SetAttackSpeed` writes `CharacterAttribute` into the one `MODEL_PLAYER` action table
(ZzzCharacter.cpp:812-1028), so there everyone swings at the hero's rate (and here on Classic Fidelity:
`isOn('otherPlayersOwnSpeed')`). That deviation is described
in `controllers/anim/readme.md`.

### ceilingHideSystem.ts, roofDetection.ts
`roofDetection.ts` finds the roof of the building the hero is in (Lorencia, Devias): a mesh is a
ceiling piece when its world AABB is a thin slab above head height; the piece over the hero seeds a
flood fill through touching pieces at the same height. While a room is the active area, every slab
inside the room seeds the set. It runs on every Fidelity preset: `isHeroUnderRoof` keeps the
weather and the indoor ambience out. `ceilingHideSystem.ts` steps it each frame and fades those
meshes so the fixed camera still sees inside (the Lorencia pub uses a hack in `loadMapIntoScene`);
the fade is the `roofFade` improvement, not in the original.

### deathSystem.ts
1. Kill packet: Dead = 1, movement stops. `dying.time` counts 25 Hz ticks (`dt * 25` a frame, like
   `c->Dead += FPS_ANIMATION_FACTOR`), so at 25 fps every tick lands on a whole number. The Die
   clip starts at `c->Dead >= 15`, 14 ticks after the kill (ZzzCharacter.cpp:4074-4080), less `held`
   for a hero's blow whose request waited past the swing's start; a Blood Castle bridge fall dies at
   once (`m_bActionStart`).
2. Die clip plays once and holds; two blood splats under the head. Death Cow, Stone Golem and Ice
   Monster shatter instead (`controllers/fx/deathVisuals.ts`).
3. Rot += 0.02 a tick from the kill; from Rot >= 1 (2 s) alpha fades over 2 s while the body
   sinks 0.4 cm a tick.
4. Render-only body motion: Nova / Combo kills slide toward the killer for 15 ticks (Nova also
   throws blue motes); Blood Castle bridge and Chaos Castle pit deaths fall off
   (`FallingCharacter`), Chaos Castle corpses pop `CreateBomb`s on odd ticks 15-25.
5. Alpha < 0.01: the entity is removed, except the hero, who waits for the respawn packet.

### positionSlideSystem.ts
`ReceiveMovePosition` (WSclient.cpp:2127-2153) sets `JumpTime = 1` for every `ObjectMoved`, and
`PushingCharacter` (ZzzCharacter.cpp:3144-3203) runs it: 15 ticks of `Position += (goal - Position)
* Speed`, then the body is put on its tile. Here the position lands at once and `posOffset` carries
the rest, so pathing and the server never see the slide.
- `Speed` 0.2; a body file's `slide` sets its own (the Crust: 0.07) and a stop on the tile.
- On the ground: the height follows the terrain under the drawn body. Chaos Castle aims at the
  tile corner instead of its centre, keeps its height and ends with `SetPlayerStop`; the body is
  left on the corner, and its first tile of walking fades it back to the centre (the original's
  `MovePath` starts from where the body is drawn).
- `JumpTime > 0` holds the hero: `MoveHero` returns and the gate check waits (ZzzInterface.cpp:2679),
  so the walk (`playerControllerSystem`), swing, cast, talk, pickup and rest systems and the gate
  system skip their turn while `isSliding(hero)`. A click that lands meanwhile is lost, as the
  original never reads it (the pointer, walk, pickup, talk and rest click handlers drop it, and a
  walk asked for then is thrown away); held buttons and keys go on after, and an attack or cast
  already under way resumes.
- The ball (`MonsterDef.ball`, entity `ball`): every tick it falls 6 cm onto a floor 30 cm up and
  bounces at 0.4, which never quite settles, and rolls by `Direction` fading 0.8 a tick. A kick
  sets `Gravity = 20`, a roll of 400 degrees per tile moved, SOUND_MENU01 and `CreateBomb` sparks
  80 cm over where it was drawn. Its height is the model's `HoverHeight`.
- The Crust walks by the same slide (`startWalkSlide`, `ReceiveMoveCharacter`, WSclient.cpp:2093-2101):
  `ObjectWalked` puts it on the target tile, turns it to the tile (`CreateAngle`), plays its walk clip
  (`SetPlayerWalk`; the animation system keeps it while it slides) and slides it there at 0.07.
- `ReceiveMovePosition` stops the body on arrival (`SetPlayerStop`, WSclient.cpp:2153). No Teleport
  clip meets it, in the original or here: the cast plays `SetPlayerTeleport` (ClassAttack.cpp:1547),
  the server's skill animation `CreateTeleportBegin` (WSclient.cpp:4320-4331) and its answer is
  `ReceiveTeleport` (`JumpTime = 0`, `CreateTeleportEnd`, WSclient.cpp:2157-2197), never 0x15; OpenMU
  answers a teleport with `MapChanged` and sends the teleporter no `ObjectMoved` (`ObjectMovedPlugIn`,
  MoveType.Teleport). The hero waits for it as in the original; the `teleportLandsEarly` improvement
  lands him before it (`teleportSystem.ts`).

### dropMotionSystem.ts
A fresh drop starts 180 cm up with `Gravity = 20` cm/tick, `Gravity -= 6` a tick, tumbling until
its rest height (`controllers/actors/itemAngle.ts` sets the lying pose). The fall is a render-only
`posOffset.y`, so pathing, picking and the name tag never see it. On Icarus (and Kanturu's Maya
scene) every drop bobs: `10 * sin((i * 1237 + WorldTime) * 0.002)`.

### emojiBubbleSystem.ts
The side anchor sits on the shoulder facing the camera and swaps when the character turns. The side
axis is the rendered node's local +X, `(cos yaw, 0, sin yaw)` given `RenderSystem`'s `2pi - yaw`
rotation; the sign that puts the anchor on the camera's side picks the shoulder, so the same code
works for players, NPCs and monsters.

### footprintSystem.ts
Wet prints come from the boot, so they keep appearing after a puddle and indoors. Snow prints need
settled cover under the foot and stop at a doorway. Every walker leaves prints, within budget: the
hero has its own ring (`PrintLane`), only walkers within `PRINT_RANGE` of the hero and at most
`MAX_WALKERS` are laid. What a foot looks like (boots, pads, pricks, nothing for flyers or slitherers) is the walker's
recipe in `weather/recipes.ts`; this file decides when.

Gaits (`GAIT`) are multipliers on the recipe, keyed on `c->Run` (`playerAnimation.run`). A run has a
longer stride, slightly bigger prints and throws more snow. Only players have `run`, so everything
else walks. Stride is also how far the newest print can lag behind a walker, and it must be longer
than a print so feet read as left, right, left rather than pairs; `side` must match where the
creature's feet are (a person's stance is narrow).

### terrainGrassSystem.ts
Decides which grass blocks exist and who stands in them; the blades belong to
`terrain/terrainGrass.ts`. At most one block is built a frame, so a warp streams grass in. Only
creatures press grass (server objects, the hero, offline NPCs, pets), as four incremental queries:
with every positioned entity, static props took the press budget and the hero left no path.

### headTrackingSystem.ts
The hero's head yaw follows the cursor (clamped to 60 degrees), pitch follows its height, also while
leaning or sitting; off while auto-attacking. Other players glance around at random (about every 32
ticks). Both are smoothed with `TurnAngle2(..., FarAngle * 0.2)` a tick. After about 40 idle ticks
the hero's body turns to the cursor and AT_STAND1 is sent. The cursor yaw is solved from the camera
projection instead of the original's `CreateAngle(...) + 315`, so it is exact for any camera. The
bone override runs in `onAfterAnimationsObservable`, after Babylon writes the head bone. The turn goes on the clip's pose kept per bone (`turnHeadBone`): a held clip (Low graphics, an off-screen model) does not rewrite the bone, and turning last frame's result spun the head.

### itemGlowSystem.ts
Stamps `metadata.itemTier` on item meshes (`PlayerObject.loadPartAsync` does the first stamp) and
re-stamps when the item-effects option or level cap changes; `item_fx/itemMaterial.ts` and
`render/sceneLook.ts` read it. Improved look only: +9..+15 gear and drops get a lamp
(`controllers/lighting/items.ts`), an aura and a crackle. Both looks: excellent items throw the
`CreateShiny` glints (`controllers/fx/itemSparkle.ts`). This system picks which entity is lit and
moves the lamp with the wearer. On both Skill effects branches it paints a hand's bolts or arrows gold with chrome while
Infinity Arrow holds (`controllers/actors/ammoGold.ts`), again when the part's model reloads.

### petSystem.ts
Pets that live in the world, not on the wearer's skeleton (GOBoid.cpp:66-680):
- Guardian Angel: a boid that re-rolls its heading about every 32 ticks, turns back past
  `FlyRange` and stays 100-200 units above the owner. It keeps flying in town (GOBoid.cpp:604-621).
- Uniria / Dinorant: pinned to the rider. A Dinorant sits 30 units lower and lifts the rider 30.
  Mounts fade in a safe zone (GOBoid.cpp:182, :323, :497). None is created in Chaos Castle.
- Dark Raven (`CSPetDarkSpirit`, CSPetSystem.cpp:291-610): circles about 250 units up (350 over a
  Dark Horse) and lands by the shoulder in a safe zone (an approximation of bone 37).
- Followers (`PetObject`, w_BasePet.cpp): Demon, Spirit of Guardian, Rudolph, Panda, Pet Unicorn,
  Pet Skeleton. Four of them fetch zen near the owner (`errand`).
- Dark Horse / Fenrir: pinned like the horns; Fenrir mirrors the rider's `PLAYER_FENRIR_*` clips
  (GOBoid.cpp:200-266) with the glow and lightning of ZzzObject.cpp:855-895. With `effectShedding` on, other
  players' body bolts stop at shed level 2 (`render/loadShed.ts`).
The Imp is not here: it is linked to the owner's bone 34 (`PlayerObject.Pet`).

### terrainMaskSystem.ts
The map data has no interior flag, so a roof is found by shape: the `roofDetection.ts` slab test
run on every loaded map object. It scans every 0.5 s because objects stream in with the player;
painting is additive and each entity is measured once. Only entities with `modelId` (set by
`loadMapIntoScene.createObjects`) are measured: a falling drop or a living body would otherwise
paint a permanent hole in the snow.
