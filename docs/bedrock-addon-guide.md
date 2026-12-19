# Bedrock playable add-ons

Read before changing entity geometry, vehicle controls, cameras, pack generation, or device QA. For block structure exports, see [Minecraft export](minecraft-pipeline-guide.md).

[Project guide](../CLAUDE.md). Paths in code spans are relative to the repository root unless explicitly qualified.

## Bedrock playable add-on — entity geometry (2026-09-14)

Tracker + architecture: **[TASKS-BEDROCK-ADDON.md](../TASKS-BEDROCK-ADDON.md)**;
spec: `docs/bedrock-entity-spec-2026-09-14.md`. The `.mcaddon` vehicle entity is
compiled from REAL part geometry (`engine/ldraw-part-geometry.ts` →
`ldraw-part-prototype.ts` → `ldraw-entity-compiler.ts`), colours are LDraw RGB
(`ldraw-entity-materials.ts`, classes generated from LDConfig), and each entity
ships MER/normal texture sets with `capabilities:["pbr"]`. Hard-won facts:
- **Derive the RP's `pbr` capability from its FINISHED texture-set files**,
  not the initial component list: coaster actors are compiled later and once
  shipped their maps without the flag. Printed face atlases keep their exact
  RGBA/alpha-test path and declare uniform ABS MER `[0,0,92]` in a texture set,
  without a normal map. `_mcaddon_check.py` checks the capability and every
  referenced PBR image. PBR files alone do not set the phone's lighting:
  Vibrant Visuals needs `pbr` (and engine >= 1.21.120, [Microsoft's
  guide](https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/vvresourcepacks?view=minecraft-bedrock-stable);
  our packs declare 1.26.40), so record Video -> Graphics Mode with any
  judgement of gloss, shadows or plastic. Saga (fidelity audit, 2026-10-05/06): matched ground-level
  coaster views in Fancy and Vibrant Visuals both drew readable geometry
  (Fancy sharper, Vibrant softer); that pair proves the mode change, not
  improved gloss.
- **Bedrock's entity frame is left-handed.** Compile in a right-handed render
  frame (Y up, nose −Z, right +X; LDraw→render is a proper rotation `A`) and
  mirror ONLY at the JSON step: `origin.x = −max.x`, `pivot.x = −pivot.x`,
  bone `rotation = (−a, −b, c)` from a ZYX Euler of `A·R·Aᵀ`. That is
  Blockbench's codec convention and it was proven on the Pixel with an
  asymmetric calibration model. The previous `transformPoint` mirrored one
  facing (det −1) and nobody noticed because vehicles are symmetric.
- **LDraw parts are open at the bottom and model the inner ceiling.** Ray
  parity leaves every brick hollow; the prototype compiler floods air from
  the top and four sides instead (six sides for translucent parts), so a brick
  is one cuboid and a pin hole stays open. Stud primitives are stripped from
  prototypes and re-emitted only where the model leaves them exposed.
- **Budgets are device policy**: balanced 6,144 cuboids keeps a 340-part
  X-wing at 4 LDU and a 1,906-part DeLorean at 8 LDU, both ≥ 0.95 six-view
  silhouette IoU (`scripts/_entity_silhouette.ts`); the spec's 4,096 pushed
  them to 8/16 LDU. `scripts/_playable_ref.ts` is the CLI export gate.
- **Saga input and recording** (clearing the chat field, the world-list tap,
  `screenrecord`): the [testing guide](testing-guide.md), "Saga input".
- **A blocked native dismount does not prove the recovery branch ran.** In an
  isolated 10796 stone-cage test, physical Sneak left the player mounted and
  no recovery message appeared: Minecraft itself may refuse the exit. Keep
  that separate from the simulator's body/floor search and remount tests.
- **A scenery-seat landing that fits the body can still trap it** (10796,
  fidelity audit 2026-10-05/06): natural Sneak set the player into a sealed one-cell pocket
  (0.0125 block of headroom) it could not walk out of. Scenery-seat recovery
  now requires a supported one-block walking path, sampled through the
  collider boxes in between, and skips trapped candidates; ride and door
  set-downs keep their default policy. A half-block diagonal can fit inside a
  sealed pocket from an off-centre start, so the regression
  (`test/bedrock-figure-life.test.ts`) walks a full block. Clean packs of
  10796 and 10797 then exited and walked on the Saga in Creative and in
  explicit Survival (health/hunger HUD visible); a Creative recording with
  uncaptured flight state proves collision escape, not gravity.
- **Keep native regression proof separate from simulator coverage.** The Saga
  reproduces the archived 10797 car fall (forward 3 s, release 0.3 s,
  forward-right 2.5 s: the car ends six blocks under the floor) and the
  current pack drives the same gesture on the ground: the native fix is
  proved. The offline replay of the old pack still does not reproduce the
  fall (its ideal 60/6/50-tick phases drive 24 blocks where the device moved
  about one; the device's processed input intervals are unmeasured), so that
  case stays NOT TESTED with a nonzero exit. An old regression pack that does
  not reproduce its recorded symptom is NOT TESTED, whatever the new pack
  does; never tune inferred ticks, or teleport through rounded HUD
  positions, to manufacture a reproduction.
- **Verify the loaded world after every reload.** Correct on-disk bindings do
  not prove the world the UI opened: the Saga's rotated input selected
  Blank(1) while 925's files were correct. Confirm a known pack function or
  entity resolves before placing, or before reading an empty scene as a
  load/spawn defect, and restore unintended changes to other worlds only
  from captured state (never an invented position). For byte-exact
  restoration reuse `_pixel_dev_deploy.py`'s `Adb.write_in_place` /
  `read_bytes`: they keep file metadata and avoid PowerShell splitting
  `su -c` redirection.
- **Placing in a retained world retires the previous placement**, even at a
  fresh anchor. Take a complete closed-world snapshot (Save & Quit first)
  before testing Place; the testing guide has the procedure.
- **Pixel QA mechanics** (helpers: `scripts/_pixel_shot.sh <name>` screenshots
  to a ≤1999 px jpg, `scripts/_pixel_cmd.sh "/cmd"` types one chat command; both
  set `MSYS_NO_PATHCONV=1`, without which Git Bash rewrites `/tp …` into
  `C:/Program Files/Git/tp`). The Pixel's wireless-adb address rotates and its
  mDNS entry doubles it ("more than one device"): `adb devices -l`, then
  `export ANDROID_SERIAL=<ip:port>`. Import with the game at its main menu via
  `am start -n com.mojang.minecraftpe/.MainActivity -a android.intent.action.VIEW
  -d 'content://com.android.externalstorage.documents/document/primary%3ADownload%2F<f>.mcaddon'
  -t application/octet-stream --grant-read-uri-permission` (a `file://` VIEW
  imports nothing; an implicit intent lands in the chooser). A re-import of the
  same pack uuid lands in a `<name>(1)` folder and the world list must name the
  NEW version. Verified 2026-09-21: the command can report delivery to the
  existing top-most Minecraft activity; establish import success by reading the
  new behavior/resource pack manifests and their matching dependency UUIDs, not
  from the `am start` exit status alone. For ADB taps, use raw screenshot
  coordinates, not the tool's resized display: a 2244×1008 landscape capture
  viewed at 1600×719 needs coordinates multiplied by 2244/1600. `wm size`
  may still report portrait 1008×2244; that is not the active input frame.
  Activate packs by editing the world's `world_*_packs.json` ONLY
  after `am force-stop` (the running app rewrites them from memory); `adb shell
  rm` inside `Android/data/com.mojang.minecraftpe` is denied, `adb push` works.
  The world list is sorted by last played — screenshot it before tapping a tile.
  `/ride @s start_riding @e[type=craftmatic:<cid>,c=1] teleport_rider` mounts
  without a touch; `/testfor` only sees entities in ticking chunks. **After an
  elevated `/tp` the player FALLS back to the ground before the screenshot**
  (Creative, not flying) — an afternoon of "entities vanish when viewed from
  above" was the camera pitched into the grass at ground level. For an exact
  viewpoint use `/camera @s set minecraft:free pos X Y Z facing X Y Z`, then
  `/camera @s clear`, and check the Position readout.
- **Undo must outlive an unloaded vehicle.** A flown/driven actor can be
  outside both the placement box and the loaded area. Retire its exact
  placement tag and missing IDs in world dynamic properties before dropping
  the player's Undo record; remove it on `entityLoad`, and sweep loaded actors
  after a script reload. Read saved world state on the first tick, not at
  module evaluation ([Script API startup privileges](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/v2-overview?view=minecraft-bedrock-stable)).
  Active placement tags must survive both paths. The child-play Undo check
  must actually load escaped actors' chunks before judging deferred removal.
- **Riding facts measured 2026-09-15 (Pixel, 1.26.45)**: a first-person rider
  sits inside the entity's cuboids. A rider-driven ground vehicle is
  client-authoritative: `getVelocity()` reads ~0 while it visibly drives (planes
  report fine), so speed is measured from the position delta — `riddenVelocity`
  in both runtimes. `follow_orbit` has NO block collision.
- **Second device round (2026-09-15, captures in
  `output/bedrock-entity-qa/captures-2026-09-15b/`), all measured:**
  - **The nose is inferred, never assumed** (`vehicle-facing.ts`): driver parts
    (minifig torso/head/legs, seats, steering stands all face local −Z),
    windscreen lean, trans-red tail lights, wheel count/size asymmetry, canopy
    position and the narrow end (planes) vote; the decision and votes ship in
    `craftmatic-diagnostics.json`. Before this every golden model drove
    tail-first and an X-long plane flew sideways. Check a change with
    `_entity_silhouette.ts --out`: in `left.png` the nose must be on the LEFT.
  - **A camera preset's `control_scheme` key is IGNORED; `/controlscheme` works.**
    Under the default locked scheme the joystick's left/right STRAFES (the
    "just forward and backwards" report); `vehicle-camera.js` runs
    `controlscheme @s set player_relative` on mount so the stick ROTATES the
    rider, which is the heading `input_ground_controlled` follows. Neither
    `follow_orbit` nor `fixed_boom` turns with the rider, so ground vehicles
    get a script-driven `minecraft:free` camera placed behind the rider's yaw
    every tick (`easeTime 0.15`); aircraft keep the orbit preset because look
    pitch is their climb/dive input. Cleared on dismount.
  - **Jump is a native camel `dash_action`** (hold charges, release dashes;
    the touch UI shows horse-style Jump + Dismount buttons, so Jump no longer
    exits). The driver script only plays effects and the cooldown HUD.
  - **Aircraft follow bedrock-samples' Happy Ghast at format 1.26.30**:
    `free_camera_controlled` (NOT `input_air_controlled`, which needs
    ≥1.21.90 and the entity declared 1.20.80), `vertical_movement_action`,
    `movement.hover`/`navigation.hover`, `jump.static`, `is_tamed` +
    `behavior.player_ride_tamed`. Speeds are the ghast's scaled
    (movement 0.3, flying_speed `ROTOR_FLYING_SPEED` 0.3, vertical 0.5): at
    1.35/0.9 the X-wing climbed 206 blocks in a second; at these it climbs
    ~17-22 blocks/s and flies forward 38.3 blocks/s (measured on the Nimbus
    with CMVT telemetry, Pixel 2026-09-29; the "~5 blocks/s" an earlier round
    read was a ramped touch stick). A flyer mount is written with
    `FLYER.FLYING_SPEED` 0.0725 (~11 blocks/s; 0.09 measured 13.1, the
    response is not proportional) instead.
  - **Format 1.26.30 removed `minecraft:pushable` from the schema** — the whole
    entity fails to parse (`… is not a valid entity type` at spawn). Vanilla
    mobs use `pushable_by_block` (pistons) and, only when shovable,
    `pushable_by_entity`. **A Bedrock identifier's name may not start with a
    digit** (`craftmatic:75892mclaren_preview` never registered; structures
    named that way fail `structure load` silently — the wand now checks
    `successCount`). Every id in the pack carries a `v_`/`p_` guard; the
    export stem from the LEGO tab is name-first, so real exports are safe, but
    a CLI `--label` starting with the set number is not.
  - **Reading the Pixel's content log**: Settings → Creator → "Enable content
    log file" + "Show content log UI" (both ON now); errors show on world load
    and land in `games/com.mojang/logs/ContentLog*.txt` (adb-pullable). Android
    logcat has nothing. `options.txt` is in internal storage — not reachable.
  - **Brick Wand**: a ghost entity (`bedrock-preview-entity.ts`) shows the
    whole build at the pin, turned with the rotation; the action bar carries a
    progress bar; "Pin centred on me" puts the footprint centre on the player
    (a vehicle-only pack used to land half a model away — the "nothing
    appeared" report); each tile's ticking area is held 8 ticks after its load
    and the last one 40. World-tile taps on the Play screen need a 120 ms press
    (`input swipe x y x y 120`); a plain `input tap` does nothing. Joystick
    steering over adb is a DRAG from the stick centre (`input swipe 337 550 470
    550 1500`); a press at the stick edge does nothing, and look-area swipes did
    not register at all.
  - **Test ground vehicles on flat open ground.** The Tumbler summoned at a
    shoreline (shallow water, sand steps) read 0.0 mph on every input; on
    grass it drove, turned ~90° and kept the camera behind. An aircraft flies
    where the rider LOOKS: the Milano dived 26 blocks over 32 forward because
    the free-look pitch was down. `/fill` for a test platform silently does
    nothing when its chunks are not loaded.
  - **Silhouette gate scores the placements the compiler kept** (`IoU kept`),
    with `IoU full` and the stand / detached / internal counts beside it; the
    old single number blamed the compiler for the display stand it drops on
    purpose (76240: 0.84 full vs 0.957 kept). `mergeAlignedCuboids` is
    lossless and worth ~6 %; cell size was never the limit (76240 at 4 LDU /
    39k cubes still 0.854 full).

## Minifig scale, extras, cockpit ranking, buildings (2026-09-16)

Built and gated offline (`output/bedrock-entity-qa/round-2026-09-16/`); the
device claims are listed in `TASKS-BEDROCK-ADDON.md` until the Pixel round
settles them.
- **One scale** (`engine/lego-scale.ts`): a standing minifig is 96 LDU
  (measured from 3816/3815/973/3626 at their standard offsets) and the player
  1.8 blocks, so 1 block = 53.33 LDU, 1 stud = 6 geometry units. The entity
  compiler, the `.mcaddon` block export (`resolution: 'minifig'`, the default
  when the setting is `auto`) and the placement of figures/seats all use it.
  The old 1 block = 5 studs made every vehicle 1.8× too small - "erratic"
  because a display-scale Tumbler and a minifig-scale Senna read as the same
  mistake at different sizes.
- **Cockpit is ranked evidence on the primary object** (`findCockpit`): a
  seated figure (torso inside the 8 %-shrunk footprint, feet above the model's
  lowest point) → seat mould → steering wheel → the LARGEST windscreen/canopy
  mould → the largest translucent part ≥ 30 LDU on two axes → default cabin.
  Eyes: 11 LDU above a torso origin, 51 above a seat pan, 20 above a wheel
  and 30 behind it, the centre of a canopy. The old average over every
  translucent part put the X-wing's rider under its tail (engine glows and
  the cart's lamps outvoted one canopy). The driver figure is removed from the
  geometry (`driverFigureRemoved`); the player sits in its place. Printed
  ids resolve to their mould (`baseMould`: `30372p79` → `30372`).
- **Extras** (`prepareEntityPlacements`): connected clusters on real part
  bounds, largest = vehicle; every other cluster is a `figure` (torso group +
  ≤ a few carried/stood-on parts, whole figures dropped by the stand rules
  included), a secondary `vehicle` (≥ 12 parts with wheels or a seat, or ≥
  15 % of the vehicle) or a `prop`. Figures become minifig NPCs
  (`figureBehavior`: random stroll, open doors, look at players, no damage),
  a wheeled object a rideable car, a wheel-less one a static prop; props
  such as stands are not exported. `mainVehicleOnly` (settings popover
  "Main vehicle only", `--main-only`) leaves them all out. Placement is in
  the vehicle's own levelled frame (`extraPlacement`; frame reasoning in its
  doc comment - the (−x, y, −z) yaw-0 mapping is the one assumption the
  device round must confirm).
- **Facing** (`vehicle-facing.ts`): planes vote on `engine glow` (translucent
  round/dish/cone parts, footprint-weighted, away from their centroid; weight
  3) and `canopy position` (glass only, 1.5); centroid votes are measured
  from the MASS centre in both axes; the narrow-end test runs on both axes
  but only on an axis at least half the other. The Milano's wingspan
  (1,504 LDU) is longer than its hull (785), so "along the long axis" read
  across the ship and its symmetric engine dishes cancelled - the 90° error.
- **Aircraft steer like cars**: `player_relative` + the script chase camera
  for every kind; for a plane the camera looks along the rider's exact yaw
  AND pitch so `free_camera_controlled` and the rider's look agree. The orbit
  preset's drag orbited the camera and never turned the rider. (Superseded
  2026-10-07: under `player_relative` a drag ALSO turns only the camera, so
  every rider is in the default scheme now; see "The cockpit eye, the first
  mount and the Nimbus's drag".)
- **Buildings** (`bedrock-scene-actors.ts`, on the placements that are not a
  vehicle): figures (torso + ≥ 2 parts) become NPCs and leave the block
  scenery; seat moulds (4079 family, "Seat/Chair/Bench" descriptions) get an
  invisible rideable `<stem>_seat` entity at the pan (rider 0.3 blocks under
  it; `lock_rider_rotation: 181`); door LEAVES ("Door …" descriptions, not
  Frame/Glass/Sliding/Revolving) have their cells cut to air and vanilla
  doors hung at the bottom (one per cell of width, outer hinges; the
  hinge end is the mould's origin end on every LDraw leaf; wood by colour,
  `oak_door` renamed to Bedrock's `wooden_door`); leaves under two cells
  tall stay blocks. LDraw has NO bed mould and modular chairs are brick-built,
  so beds and brick chairs are not detected. Census of the target sets:
  10326 - 7 leaves, 1 seat, 9 figures; 910004 - 3 leaves, 9 seats, 7
  figures; 910047 - 9 figures; 76419 is microscale (1 figure).
- **Pipeline trap fixed**: the bricks path threw the geometry voxelizer's
  result away when it produced fewer cells than bricks - at 53 LDU cells a
  192-part Senna is ~35 cells - and with it the grid origin, so every
  component and scene actor failed to align ("Component alignment requires
  resolved source geometry"). The test is now the resolver's own fallback
  count.
- **Third device round (2026-09-16, `output/bedrock-entity-qa/captures-2026-09-16/`,
  58 shots + `notes.md`)**: rider IN the X-wing cockpit (seat 0, 1.89, 1.5 =
  the player's readout), both planes fly nose-first, Senna 2.70 × 2.01 × 7.12
  blocks, the cart on the pilot's LEFT (so `extraPlacement`'s frame holds),
  the seat entity seats and the Dismount button frees. Found and fixed the
  same day: `minecraft:pushable_by_entity` takes NO members at 1.26.30 (every
  figure failed to parse and the wand aborted on its first actor - the
  placement script now skips a failed actor and says so); a scripted
  `controlscheme` once on mount did not take while the chat command did, so
  it is re-applied every 10 ticks; doors sat entombed in the second cell of
  a straddled 20 LDU wall and three floated over air (the cut now opens every
  cell the FRAME straddles and steps the door down onto the floor). Still
  open: the Tumbler's 32 LDU grain reads 14.5 wide (11.5 true) with blobs
  where the rear tyres are (the repeated-part budget item). Device facts:
  Pixel at `192.168.0.122:5555` with an `SM_X730` also attached (always set
  `ANDROID_SERIAL`); a `… && adb … &` chain backgrounds the whole chain in
  Git Bash (wrap the backgrounded part in `{ … & }`); the chase camera is
  re-set every tick, so `/camera @s clear` cannot give a first-person view
  while riding; `/execute … positioned ^ ^ ^N run summon` ignores the
  offset; the flat 61×61 test platform is at −123/66/500 in the QA world.
- **Round 2 (2026-09-16, `captures-2026-09-16b/`)**: the round-1 fixes hold
  (figures parse, wand places all actors, stick turns car and plane with zero
  strafe, figures 1.96 blocks tall and strolling). New findings: the
  **DbixConvV3 sources are exploded instruction layouts** (Winter Chalet
  125 × 116 studs vs 41 × 18 in its `.io`) - export buildings from the `.io`
  / `IOModel2V2` files; at 53 LDU cells an 8 LDU baseplate makes its whole
  cell solid, so a door leaf sitting on it reads the floor row as its bottom
  cell (the door now hangs one cell up, judged on in-grid neighbours); a
  door implies a passage, so solid cells between the door and the nearest
  air within three cells are opened on both sides (the outside of the model
  counts as air); 60616's unofficial file is described `GLASS DOOR FOR FRAME`;
  BrickLink Designer Program `.io` files name torsos `bl_973…c01_torso`;
  figures carry `minecraft:home` (radius 12) so they do not wander off.
  Device facts: `/tp @s ~ ~ ~` DISMOUNTS a rider; yaw probe = `/execute as
  @e[type=…] at @s rotated as @s run summon armor_stand ^ ^ ^6`; the entity's
  server yaw lags the client while driving (use travel deltas); `input text`
  drops `"`; the stick rotates the RIDER and the body follows on forward
  input (no pivot in place); the wand menu needs `input swipe 1119 820 1119
  420 500` to reach Place/Undo.
- **Round 4 (2026-09-16, `captures-2026-09-16d/`, 64 shots + `notes.md`)**: the
  brick-accurate shell + collider grid and the jointed minifig rig are CONFIRMED on
  the device. Content log **zero `[error]`** in 39,876 lines. Walls stop the player
  at **offset 0.00** on both axes at rotation 0° and again at 90°; the player stands
  at y 67.00 (ground) / 70.00 (upper) with the drawn plate under the feet; 4/4 doors
  hang in their openings and an NPC had already opened one (`behavior.open_door`
  works). Figures: 7/7 chalet, 7/7 museum, 8/8 modular, all jointed (arms, hands,
  two legs), legs at different swing angles across rapid frames, **2.03 blocks** tall
  beside the 1.80 player. **Structure rotation 90° is CLOCKWISE**:
  `wx = ox + (sizeZ−1−lz)`, `wz = oz + lx` (verified on 4/4 doors). Open defect:
  the museum, modular and Hogwarts SHELLS render near-black in full daylight while
  the chalet and the X-wing are lit correctly and the figures beside them are bright —
  the shell entity's light sample is almost certainly taken inside the
  `light_dampening` collider volume. Device facts:
  - **`/sdcard/Android/data/<pkg>` is only mounted while the app process lives.**
    After `am force-stop`, every `adb push`/`shell` into `minecraftWorlds/<id>/`
    fails `Transport endpoint is not connected` AND kills the adb-over-wifi
    transport. Working recipe: force-stop → relaunch the app to its MAIN MENU →
    `adb push` to `/sdcard/Download/` → `adb shell cp` into the world dir, one op
    per connection with a disconnect/connect retry. Editing `world_*_packs.json`
    at the main menu is safe; the game only reads them at world load.
  - **Walking over adb**: `adb shell input swipe 337 550 337 380 <ms>` from the
    joystick centre drives the player forward for the duration; background it and
    screenshot mid-walk. This is what makes the wall-collision test measurable.
  - **`/effect @e[family=craftmatic_figure] slowness 60 20 true` pins figures still**
    — without it a figure walks 2-7 blocks between the `/tp` and the screenshot and
    every same-depth pixel measurement is meaningless (two wasted attempts).
  - **The BP `.mcstructure` is the door oracle** (little-endian NBT; ~50-line
    parser): `size`, the palette with full block states and every door's LOCAL
    x/y/z. Add the placement origin and `/testforblock` needs no guessing.
  - **A bare `/testforblock <pos> <block>` (no states)** compares the DEFAULT
    permutation, and the failure text distinguishes wrong-state
    (`did not match the expected block state`) from wrong-block — a cheap
    "is this door here at all" probe.
  - `/kill @e[family=craftmatic_figure]` / `craftmatic_seat` clears a round's
    actors in one command; a plain `/fill <box> air` reports the non-air count.
  - `adb shell input text` occasionally drops leading characters (a `/give`
    arrived as `giv`) — screenshot the result before relying on it.
- **Patch hygiene**: a Python `"""…"""` patch string turns `\b` into a
  BACKSPACE; seven regex word boundaries in the compiler silently became
  `\x08` and `isFigurePart('…','Minifig Hair')` returned false. Use raw
  strings or write the TypeScript with the Write tool; `cat -A` shows `^H`.

## Jointed minifigs and brick-accurate buildings (2026-09-16, round 4)

Built and gated offline (`output/bedrock-entity-qa/round-2026-09-16b/`,
`QA-BRIEF.md` there lists the device claims); commit `66b0367`.
- **Every figure is rebuilt on the canonical minifig rig** (`engine/minifig-rig.ts`,
  `assembleMinifig`), not compiled as the pile of parts the source carries.
  Converted sources are lossy: the IOModel2V2 museum has NO arms in any of
  its nine figures, three have no legs and two no head; the old path shipped
  those as legless torsos or left them in the blocks ("some seem to be
  missing legs"). The rig classifies each part of a torso group into a slot
  by the library description first and the id family second
  (`classifyMinifigPart`), re-places the body at the STANDARD offsets and
  supplies what is missing (3626c head, 3815 hips, 3816/3817 legs, 3818/3819
  arms, 3820 hands) in the colours the figure gives away (limbs = torso,
  hips = legs, hands = head). A hips-and-legs composite (`3815c01`/`970c00`)
  is split into three moulds so the legs can move. Headwear keeps its offset
  from the head, a cape/backpack from the torso, a held item from the
  nearest hand re-expressed in the canonical hand's frame.
- **Canonical offsets, torso-local LDU (Y down, figure faces −Z, its RIGHT
  is −X)**, measured from OMR 7140 and BrickLink Designer Program `.io` files:
  head 0,−24,0 · hips 0,32,0 · legs 0,44,0 · arms ±15.552,9,0 turned 10°
  about Z (right arm +10°) · hands ±23.86,26.6,−10.32 = the arm's turn then
  45° about X. Feet at y 72, head top at −24: 96 LDU (`LDU_PER_MINIFIG`).
  `Minifig Leg Right` 3816 spans x −19.5..−1.5 and `Minifig Arm Right` 3818
  stands at −15.552: the figure's right is −X. Cape 4524's origin is the neck
  (bounds y 0..40, z −10.5..20.5): it hangs at torso 0,0,0.
- **The compiler takes a rig** (`CompileLdrawEntityOptions.rig` + `frame` +
  `wholeModel`): bones with pivots at the joints (`MINIFIG_BONES`: body →
  head, arm_right/left → hand_right/left, hips → leg_right/left), aligned
  parts authored in their bone, a rotated part as a child bone `r<i>` under
  its rig bone (so the 10° arms and 45° hands follow the arm bone). Every
  mesh chunk carries its bones' parent chain (empty bones are fine), parents
  before children. `kind: 'figure'` without a rig runs the rig automatically
  and returns `figure.facingLdu` (the torso's EXACT horizontal direction) so
  the actor yaw is no longer snapped to an axis (`extraPlacement` takes it).
- **Animations** (`MINIFIG_ANIMATIONS`, one shared
  `animations/craftmatic_minifig.animation.json`): walk = legs ±32° and arms
  ±25° in opposite phase on `math.cos(query.modified_distance_moved * 38.17)`
  gated by `query.is_moving` (phase tied to distance, so no foot slide);
  look = vanilla's look_at_target on the head; sit = legs −90° while
  `query.is_riding`. The client entity gets `animations` + `scripts.animate`
  (`MINIFIG_CLIENT_ANIMATIONS`). `figureRole`: a torso plus one more BODY
  part is an NPC (the rig fills the rest); one colour and ≥ 3 parts is a
  statue; a torso with only a hand is partial.
- **Custom minifigs** (`minifigFromSpec`): head / torso / hair / legs / arms /
  hands / held items / cape / back accessories by part id + colour;
  `bun scripts/_minifig_ref.ts --label=Knight --torso=973:4 --hair=3901:0
  --legs=1 --held-right=3847:71 --cape=4` builds a one-figure pack (12 parts,
  174 cuboids, 108 ms). The add-on builder accepts a figures-only pack.
- **Brick-accurate buildings** (`engine/bedrock-building-shell.ts`, on by
  default, `addonBuildingBricks` / `--buildings=blocks`): everything that is
  not a vehicle, a figure or a door leaf is compiled as ONE static "shell"
  entity (`<id>_shell`, kind `prop`, `wholeModel`, no clustering so a loose
  tree or signpost stays) at the vehicle pipeline's fidelity, and the block
  structure becomes `craftmatic:collider` blocks. Budgets
  (`LEGO_SHELL_QUALITY`): balanced 16,384 cuboids from 8 LDU, high 32,768
  from 4, ultra 65,536; the compiler coarsens when over. Measured: museum
  10,931 cuboids / 12 meshes / 22.9 s, chalet 6,922 / 8 / 6.6 s, 910047
  8,806, Hogwarts 6,488, all at 8 LDU without coarsening.
- **The grid frame is LDraw turned half a turn about X (since 2026-09-22).**
  The voxelizer maps LDraw (x, y, z) to cells (x, −y, −z): LDraw and
  Minecraft are both right-handed, so that is the proper rotation between
  them (det +1), and the model's −Z front lands at grid +Z (south). Until
  2026-09-22 the grid was (x, −y, z) — a MIRROR — so every block export was
  the model's mirror image, and the shell used the point reflection −I as
  its LDraw→render matrix purely to land on that mirrored grid. That
  compensation is gone: the shell is now compiled like a vehicle whose nose
  is LDraw −Z (`SHELL_FRAME = ldrawToRenderRotation('-z')`, det +1); the
  world at yaw 0 sees render (−x, y, −z) (`extraPlacement`, Pixel-proven),
  which composes to exactly (x, −y, −z) — the grid's frame. Its actor stands
  at `sceneGridPoint(frame, originLdu)` with yaw 0 and turns with the wand
  like every actor. The full change and what it invalidated on the device:
  "The grid was a mirror" (2026-09-22) at the end of this guide.
- **Colliders** (`buildColliderGrid`): integer states `craftmatic:lo` (0..15)
  and `craftmatic:hi` (1..16), sixteenths; 136 permutations each setting
  `minecraft:collision_box` origin/size; measured per cell from the shell's
  `partBoxesLdu` (every body cuboid's LDraw AABB; a TILTED part's cuboid
  is laid from its own oriented box, `obb` / `isTiltedBox`), so a cell whose
  only content is an 8 LDU baseplate collides 0..3/16 and the player stands
  ON the drawn plate. Full block when no box reaches a solid cell (gap fill).
  Alpha-tested clear texture (`textures/blocks/craftmatic_collider.png`,
  registered in `blocks.json` + `terrain_texture.json`), `light_dampening: 0`
  (daylight reaches the interior; the shell is lit from its origin block),
  `selection_box: false` (taps reach the vanilla door behind). Doors,
  trapdoors, lanterns/torches/lights, beds and signs stay visible
  (`isSceneBlock`). `toBedrockBlock` passes `craftmatic:` ids through with
  namespaced int/bool/string states. Chalet: 1,020 colliders, 302 part-height.
- **Shell entity**: `shellBehavior` - no gravity, no collision, 0.1 collision
  box, unhurt, `craftmatic_shell` family; a display stand left beside a
  vehicle ships the same way (the Senna golden model now lists a `(shell)`).
- **Seated figures ride their seat.** A figure the source sat on a seat mould
  (`SceneFigure.seated`, torso within 30 LDU of the pan and up to 60 above it)
  used to take the seat out of the free list and spawn standing. Now the seat
  entity ships anyway (`seatIndex` on the figure → `PlacementActor.rideOf`),
  the seat's `family_types` admit `craftmatic_figure`, and placement.js calls
  the seat's `minecraft:rideable` `addRider` once both are spawned; the `sit`
  animation (legs −90°, sign unverified on a device) plays on
  `query.is_riding`. Chalet: 9 seats, figures 4/5/6 ride seats 12/13/16 of the
  actor list. Unverified on the Pixel (built after round 4's packs were cut).
- **Round 5 (2026-09-16, `captures-2026-09-16e/`)**: the shell lighting fix
  holds (museum wall 15.5 → 114.9/255 mean grey at noon, modular 12.1 → 110.7;
  the entity's light IS the block at its own origin, so a shell's origin sits a
  block over its roof, `originAboveModel`); colliders still at offset 0.00
  after the lift; seated figures ride their seats and stay put 22 min; the
  player sits on a free seat. Device facts: each pack ships its OWN wand item
  `craftmatic:<stem>_brick_wand` (a hotbar wand drives the model it belongs
  to - `/give` the right one); opening a wand needs a ~700 ms long press; the
  wand menu now has a "Lighting / night vision" row, so button offsets shifted;
  with `MSYS_NO_PATHCONV=1` an `adb push` needs a `C:/…` local path (a `/c/…`
  path silently pushes nothing and the follow-up `cp` still reports success).

## Making a playable add-on: the exact UI chain, and every source (2026-09-17)

**The web UI chain, in full.** Load a set in the LEGO tab (search + click a
`.lego-result-card`, or drop a file on the upload input), then:

1. Leave the `Vehicle` select beside the download menu on **"Detect vehicle
   components"** (`#lego-vehicle-mode`, value `auto`).
2. Leave `⚙ MC settings` at its defaults. The rows the add-on actually reads
   are **Resolution** = "Auto — finest that fits", **Model scale (playable
   add-on)** = "Auto", **Brick-accurate buildings** = ON, **Main vehicle only**
   = OFF, **Vehicle detail** = "Balanced", **Vehicle front** = "Auto".
   *`Main vehicle only` ON removes every figure, seat and door;* `Brick-accurate
   buildings` OFF replaces the shell entity with a coloured block structure.
3. `Download…` → **"Add-on — controls detected or selected components
   (.mcaddon)"** (the `mcaddon` option under the `Minecraft: Bedrock` optgroup).
   No other option makes a playable pack: `mcpack` is a static structure,
   `lego-mcpack` is only a texture pack, `live` pushes blocks to a running game.

**For a stud-dense model, the default drops the studs — set Vehicle detail to
Ultra.** `balanced` allows `maxStudCubes` 4,096 within a `maxModelCubes` budget
of 16,384, and the stud budget is what is LEFT after the render cuboids
(`ldraw-entity-compiler.ts:1382`), so a large shell can leave almost nothing for
studs and they are dropped whole. Measured on the named sets (default → ultra):

| set | cuboids | studs | omitted at default |
|---|---|---|---|
| 71043 Hogwarts Castle | 15,650 → **48,057** | 0 → **9,172** | 1,938 |
| 31201 Hogwarts Crests | 1,860 → **23,537** | 0 → **9,256** | 9,256 |
| 76435, 910004, 10326, 76405 | — | full at the default | 0 |

71043 goes 0.62 MB → 1.55 MB. The two that need it are the dense ones: a castle
whose shell alone spends the cuboid budget, and a flat crest mosaic whose studs
ARE the picture. **The default is deliberately not changed** — `ultra` is
labelled desktop-class and the QA device is a phone — so this is a per-model
choice, not a bug.

That is the whole chain — the tested Winter Chalet and Natural History Museum
packs used **nothing but these defaults**. The CLI gate
`bun scripts/_playable_ref.ts <model> <out> --label="<name>"` runs the same
`runSchemPipeline`, and re-cutting the chalet from `IO/910004.io` in 2026-09-17
reproduced the round-2026-09-17 reference pack's component list (shell + 7
figures + 9 seats) and both warnings exactly, at 307,690 vs 307,380 bytes.

**Every source reaches this path — measured, not assumed.** Figures, seats,
doors and the shell are found geometrically and from LDraw part descriptions,
never from submodel names, so a flat part list qualifies. One add-on cut per
source class on 2026-09-17 (`output/addon-evidence-2026-09-17/`), all defaults:

| source | model | shell | figures | seats | arm warnings |
|---|---|---|---|---|---|
| `io` | 910004 Winter Chalet | 1 | 7 | 9 | 0 |
| `io_model2_v2` | 10326 Natural History Museum | 1 | 7 | 1 | 0 (was 7) |
| `lxf` (through the real UI) | 71043 Hogwarts Castle | 1 | 4 | 0 | 0 |
| `dbix_conv_v3` (through the real UI) | 76435 Great Hall | 1 | 10 | 3 | 0 after the fix |
| `mecabricks` | 71799 NINJAGO City Markets | 1 | 21 | 1 | 0 |
| `omr` | 10176 King's Castle | 1 | 10 | 0 | 0 |
| `recon_v3` | 10041 | 1 | 4 | 7 | **4** |

`recon_v3` is the one class that still loses arms, and for its own reason: its
arms are present but flung (median 276 LDU from a torso, 0 % within 25), so they
fall outside `groupFigures`' 40 LDU horizontal radius and the rig supplies
standard moulds. That is a corpus defect, not an add-on one. Two limits stay:

- **Coaster car footprints are not ownership proof.** In 10261's embedded MPD,
  four station pieces had origins inside the front car's footprint, including
  a 160-LDU boarding stripe that projected out of the moving car. Ordinary
  coaster membership now consults MPD ancestry: retain chassis descendants
  and seated-rider props; admit sibling body subassemblies only inside a
  shared subtree without track moulds. Spatial scoring still separates
  repeated instances because `sourcePath` contains names, not instance IDs.
  STEP is not identity either: nested STEP directives advance the shared
  counter. Flat/unstructured sources retain the spatial fallback, and a
  track-free shared subtree remains a heuristic, not a connectivity proof.
  The six 10261 bodies contain 16/13/14/13/13/16 parts; the third includes
  the rider's ticket. 31084's front car retains its eleven nested shark-nose
  parts. Corpus and synthetic regressions check actual membership, not just
  the number of detected cars.
- **A 200 percent shell still has a finite native draw distance**, and the
  cull follows the CAMERA, not the player (Saga 26.52, clean 10261 at 200 %,
  fidelity audit 2026-10-05/06): a free camera 50.34 blocks from the shell's root drew it, one
  75.82 away did not (still gone after 8 s) while the player stood ~72 away
  throughout; the independently rooted cars could remain. Two samples bracket
  the transition; they do not measure a cutoff, nor separate 3D from
  horizontal distance (`TODO(cull)`). The whole shell goes at once; nothing
  is spawned partially. No supported entity render-distance override exists
  (Mojang's [schemas](https://github.com/Mojang/bedrock-samples/blob/main/documentation/Schemas.html)
  and the [client-entity docs](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/entityreference/examples/cliententitydocumentation/cliententitydocumentationintroduction?view=minecraft-bedrock-stable),
  reviewed 2026-10-06): do not emit a speculative `render_distance_multiplier`;
  `visible_bounds` and the similarly named camera/nameplate/debug/ticking
  fields do not change model culling.
- **A large static shell is drawn by lattice-cell actors.** `splitStaticShell`
  (bedrock-building-shell.ts) partitions the FINISHED cubes - after the one
  global grain/cull/merge/coplanar plan, never recompiling a part - by the cell
  holding each cube's drawn centre on a fixed lattice in the model's JSON
  frame: `STATIC_SHELL_CELL_BLOCKS` (13) per edge, derived from the 54-block
  reach target (`STATIC_SHELL_RADIUS_LIMIT_BLOCKS`: the 70-block draw ceiling
  less the 16-block LOD margin) at the LARGEST size step
  (`STATIC_SHELL_CULL_MAX_SCALE`, 4 = `max(SIZE_STEPS)`) with a 2-block
  straddle margin, so every cube inside a cell is within reach of the cell's
  root, its CENTRE (`shellCellRoot`: `sqrt(3)/2 x 13 x 4` + 8 = 53 blocks at
  400 %), at every size group. The x/z lattice is anchored at the origin (the
  floor centre), the y lattice at the model's floor plane (`-originLiftBlocks`),
  so no root is ever in the ground. Until 2026-10-11 the lattice was 20-block
  cells planned for 200 % with the root at each cell's TOP face: at 400 % a
  root sat up to 98 blocks from its cubes and 10261's whole shell culled from
  40 blocks west of the pin (round 30m, COL-03; the simulator's
  `shell-unseen-400-10261-30m`). A shell whose whole radius fits at 400 %
  keeps its single actor and id. Chunk id and root depend on the cell and the
  floor plane alone - `<shell>_c<ix>_<iy>_<iz>` (`n` spells a negative index;
  `shellChunkId`, `shellChunkCell`, `isShellEntityId` and
  `SHELL_ENTITY_ID_PATTERN` are the one classifier the Walk preview, the
  geometry audit and the reports use) - so a later compile of the same model
  keeps every placed chunk's id and root (a list-position id and a
  median-split root moved 1.4 blocks on one added cube). A pack built before
  2026-10-11 counted y cells from the origin (negative indices), so none of
  its chunk ids coincides with a new one: a saved world's old chunks are
  undefined types under the new pack (inert), never new geometry at an old
  root; re-place the model. Roots are whole geometry units (a cell's centre
  is a half-block: 8 units) and every shifted origin and pivot is rounded to
  the compiler's two decimals; a chunk keeps only the bones with a
  cube in it plus their ancestors; the chunks of one shell bind one face atlas
  (`<shell>_faces.png`); a rotated cube without a pivot is refused. A cube
  straddling its cell past the target is retained and counted
  (`oversizedCubes`); a root inside a drawn cube is reported
  (`buriedRootCubes`), not avoided: an entity is lit by the WORLD block at its
  root, entity cubes dampen no light, the colliders dampen none, and every
  cell root is above the model's floor. Colliders and the aggregate
  diagnostics stay keyed by the whole-model id; `spatialShell` lists every
  chunk's cell, root offset, radius, cubes, meshes and bones
  (`bun scripts/_shell_chunk_report.ts <before> <after>` compares two packs).
  Measured on the 2026-10-11 builds (`output/fix-scale-1011/`): the 13-block
  lattice draws 10261 as 16 chunks (was 12), 76417 as 11 (was 8) and 10326
  as 6 (was a single actor), the same cubes (42,391 / 47,862 / 46,614); the
  largest root-to-corner reach at 400 % is 51.7 blocks on 76417, while a
  cube whose CENTRE sits in a cell but whose length straddles it is drawn
  from that cell's root all the same: 10261 keeps three such cubes (one
  reaching 102 blocks at 400 %) and 10326 seventeen (84 blocks), so a part
  of those cubes is not drawn until the camera is within 70 of the root
  (`oversizedCubes`, warned). **Since 2026-11-15 (A-18) such a cube is CUT**
  (`cutOversizedShellCubes`): halved along its longest local axis until each
  piece reaches within the target from its own cell's root, every piece
  keeping the cube's rotation, pivot, UV and `inflate`, so the drawn box is
  the same and the cut faces sit back to back inside it. The added pieces are
  resident cuboids and are counted in the shell's `cubeCount`; a piece may
  land in a cell no other cube used, which is a NEW chunk id a world placed
  with an older pack does not spawn until the model is re-placed. In the simulator 10261 at 400 % from 40 blocks
  west of the pin now draws 1 and 2 of its 4 loaded chunks (nearest root
  53.9 / 57.2 blocks) where the 20-block lattice drew none of 6 (nearest
  87.1). Whether the phone draws a 400 % chunk out to the 70-block ceiling
  is unmeasured (`TODO(cull)`: the 300/400 % draw ceiling).
- **A landmark is split on a finer lattice** (cull-400, the user 2026-11-25:
  "only do the 400% fix for models we want 400%"). `shellLatticeFor` gives
  `LANDMARK_SHELL_LATTICE` to a pack with a landmark detail level
  (`PlacementDetail`, brickgen/levels) or a set marked `landmark` in
  set-canon.ts (21061 Notre-Dame, 21063 Neuschwanstein, 21065 Sagrada
  Familia); every other model keeps the 13-block lattice, its ids and roots
  untouched. The landmark reach target is the 70-block ceiling less a 30-block
  view edge (`LANDMARK_VIEW_EDGE_BLOCKS`, the same 30 the simulator's
  `model-vanishes` uses): 40 blocks at 400 %, so 9-block cells
  (`(40 / 4 - 2) / 0.866`). Then a camera within 30 blocks of ANY cube is
  within 70 of the root that draws it - inside the nave, on the roof, flying
  past a tower; the 13-block lattice guarantees that only within 16 blocks
  (70 - 54). Its chunk ids spell the cell with `f`
  (`<shell>_f<ix>_<iy>_<iz>`), so a world placed with the standard lattice
  never draws landmark geometry at an old root: re-place the model. Cubes are
  cut to the 40-block target as to 54 elsewhere (A-18). The chunks ship no
  hull (FID-03) and no runtime script iterates them per tick (placement and
  undo only), so the cost is entity count, not script time. Measured
  2026-11-25 (`output/fav4-1124/cull400-1/`, `scripts/_lattice_view_share.ts`,
  `sim.ts --scenario=walk-away --size=400 --bearings=8` +
  `scripts/_walk_away_table.ts`): shell entities 21061 5->12, 21063 5->11,
  21065 10->23 chunks, the same cubes (+5/+2/+6 cut pieces), packs +2-3 %
  bytes; near guarantee 17-24 -> 30-31 blocks. Seen from outside it is NOT
  uniformly better: a big standard chunk draws its far cubes too once its
  root is in reach, so 21065 drew 33 -> 27 percent of its shell (mean of 8
  bearings) from 20-30 blocks off, while 21061 / 21063 drew more at 10-30.
  No lattice lets a 400 % landmark be seen whole from 50 blocks: that is the
  70-block ceiling (`TODO(cull)`: whether a 400 % box lifts it).
- **An old whole-model shell migrates into the chunks when it loads.** The old
  type `<shell>` stays defined with its behaviour document unchanged (so a
  saved actor's size group and `minecraft:scale` still read) and a client
  entity bound to the shared empty geometry: no cuboids, no LOD hull. The pack
  budget counts it as an entity only. `placement.js` carries `shellMigrations`
  (`ShellMigration`, bedrock-placement-pack.ts); on `entityLoad`,
  `entitySpawn` and a startup scan the runtime spawns each chunk at
  `root + scale · R(yaw) · offset` with the old actor's yaw, size event, label
  and tags, records each spawned chunk id ON the old actor
  (`craftmatic:shell_migrated`, so a reload between a spawn and the removal
  never doubles one, and a chunk whose spot is unloaded is retried while the
  old actor lives), writes the old id -> chunk ids mapping as a world property
  (`craftmatic:<alias>:migrated:<id>`) that `retireActors` resolves - so Undo
  or a re-place of the OLD placement retires every chunk by id, with nothing
  pending - and removes the old actor. `test/bedrock-shell-migration.test.ts`
  runs the serialised runtime on the simulator at yaw 0/90 and 100/200 %,
  across reloads, from an interrupted migration, and through Undo. Device
  acceptance of the cull fix is pending: stand near ground-level geometry
  more than ~75 blocks from where the old whole-shell root stood (the measured
  absence distance), check station alignment, lighting and a complete Undo; a
  distant free-camera view beyond every root proves nothing.
- **Round facets remain a conservative preflight, not a compiler replacement.**
  The shared selector rejects preserved fine-grain interior air, explicit triangle
  colours, transparency, caller-supplied surface-preserving mode, print fallback,
  AABB/empty fallback, non-saving candidates and any of six silhouette views
  that regress; at least one view must strictly improve. Its finite raster and caller-supplied
  surface policy are not universal topology or print proofs. Corrected 10303
  preflight accepts four opaque 98138 placements and saves four hypothetical
  cubes out of 156242 (0.00256 percent); broad integration is not justified.
- **Vehicle-inside-scenery isolation needs named submodels** (`sourcePath`, set
  only from MPD `0 FILE` sections). `.lxf` and the converted corpora are flat,
  so a vehicle parked in a scenery build falls back to the road-wheel heuristic
  and otherwise exports without a movable subset.
- **The 50 % `fallbackPartCount` cliff** (`engine/schem-pipeline.ts`): if fewer
  than half the parts resolve to real geometry the pack silently degrades to a
  coloured block structure, and a partial vehicle component throws outright.

**A bad source shows up as a bad add-on, not as an error.** Before the DBIX
placement fix below, the chalet cut from `DbixConvV3/910004.ldr` warned
*"the source lacked the figure's right arm, left arm; standard moulds were
supplied"* for **all seven figures**, hung 2 doors instead of 4 and dropped one
leaf outside the export bounds. The same file after the fix hangs 4 doors in 3
doorways with no arm warnings — the `.io` reference's exact profile.

**A retired LDraw mould has no name, and that cost the museum every arm.**
LDraw retires a mould with a one-line stub whose whole description is
`~Moved to <newid>`, so a `^Minifig Arm` description test misses it and the
literal id misses every id list. The `.io`-derived Natural History Museum
places its arms as `981`/`982` and its hands as `983`; `983` happened to be in
the hand id list and `981`/`982` were in no list at all, so `isFigurePart` left
both arms in the building shell and the rig supplied standard moulds — "the
source lacked the figure's right arm, left arm", for all seven figures. **The
museum add-on signed off in the 2026-09-16 round shipped that way.**
`mouldFamilyId(part, description)` in `engine/minifig-rig.ts` now resolves the
redirect once and every figure classifier asks it, which covers the whole
retired-mould family rather than one id at a time. Measured through
`scripts/_playable_ref.ts` on `IOModel2V2/10326-noprint.ldr`: arm warnings
**7 → 0**. Blast radius: **292 of 802 `IOModel2V2` files carry 981/982, 2,616
placements** — every one of those sets' figures was armless in an add-on.
`OMR`, `MecabricksLDR`, `ReconV3` and `DbixConvV3` use `3818`/`3819` and were
never affected. Do not "fix" the next missing body part by appending an id to
`FIGURE_PART_IDS` without first checking whether its description is a stub.

**DbixConvV3 files really are exploded instruction layouts — the 2026-09-16
note stands.** A draft of this section briefly claimed the spread was a
placement bug; that was measured on a conversion variant which was afterwards
rejected, where the footprint collapse came from mis-placing parts rather than
correcting them. On what ships, the minifig-arm fix moves footprints only a
little: Winter Chalet 125 × 116 → 124 × 97 studs (0.19 → 0.23 parts/stud²),
Natural History Museum 114 × 54 → 83 × 54 (0.65 → 0.89). **Keep cutting
buildings from the `.io` / `IOModel2V2` file where one exists.** Density below
~0.3 parts/stud² marks a spread layout.

The arm fix does reach the add-on: the chalet cut from `DbixConvV3/910004.ldr`
warned "the source lacked the figure's right arm, left arm" for all seven
figures before it and for none after, while the door count (2 hung, 1 leaf
outside the export bounds, against 4 in 3 doorways from the `.io`) is unchanged
— that difference is the layout, not the arms.

## Model scale, aircraft descend and the wand's size/aim (2026-09-17)

> **2026-11-15 (audit A-01/A-02/A-15):** the caller's `auto` plan has no part meshes, so it cannot see a car its
> title does not name. With `addonScaleChoice: 'auto'` the pipeline plans the scale again from the geometry
> (`planScaleFromGeometry` in schem-pipeline.ts, `modelVehicleFromGeometry` in scene-vehicles.ts, the same call
> the vehicle discovery makes) before voxelizing, and reports it in `mcpack.scale`: a whole-model car labelled
> with a set number or renamed is sized by its own extent like its titled build. A titled car or boat holding
> >= 8 non-figure placements wholly beside its footprint leaves them out as scenery (`vehicleApartFromScenery`).
> A whole-model vehicle's furniture seats and beds are its passenger seats (`extraSeatBricks`); its doors, lids
> and turnables are reported (`vehicleCarriedParts`). A set with a minifig or mini-doll gets a 100 %
> walk-through recommendation (`recommendAccessScale` `minifigScale`).
>
> **A vehicle's doors, lids and cupboards (2026-11-15, branch `audit-vix`, vehicle-parts.ts).** On a SCRIPTED vehicle
> (every car, hover craft, boat and ship) each moving part the interactivity stage finds in it (up to 16) is a hinge
> chain of BONES in the vehicle's own geometry (`hingeChain`, the interactives' tilt -> spin -> un-tilt, under `body`),
> driven by one float actor property `craftmatic:vpart_<k>` that the client eases toward. So the part rides with the
> vehicle for free: no owned entity, no per-tick teleport, no extra native call per tick. A TAP on the parked vehicle
> (hull or board point) goes to `pickVehiclePart` first: a part whose box is within 2.5 blocks of the eye and on the
> view ray toggles; otherwise the tap boards as before, and a hold always boards. (A 60-degree view cone, the first
> rule, took a tap aimed at a fresh 50 % McLaren's body for its steering wheel and boarded nobody: regression
> `fresh-car-tap-50-30zd`, 2026-11-15; `VEHICLE_PART.CONE_DEG` is 0.)
> Moving (speed > 0.05), every swinging part closes and taps board: an open leaf stands outside the footprint the move
> resolver sweeps. Levers and turnables stay as left. A vehicle has no colliders, so the doorway rules do not apply:
> a parked bus is entered by its seats. A native ROTORCRAFT's parts open too (2026-11-15, `audit-vslide`): the
> device flies it, and vehicle-driver.js answers a hit on it with the same pick and shuts the swinging parts once it
> moves (the windowed speed, or its own step over the 2-tick pass: the window alone saw a start a second late). Only
> a component flown as a `flyer` keeps its parts fixed (`TODO(vehicle-interactives)`). A board column also stands
> under every part or slide the clipped 8-wide hull hit box leaves out at the live size and turn (`tapAt`). A
> part whose box bottom is over a base column's top (`COLUMN_HEIGHT` 3 at 100 %) gets its column LIFTED to span it:
> above 100 % a child taps 8097's hatches (4.1-5.5 up at 100 %) standing level with them on the model, and the
> tap passed over a column on the base (2026-11-18, `TODO(vehicle-part-tap-scaled)` for a high part inside the hull
> box's footprint). A slide's column stays on the base: it is tapped looking up from the ground.
> The pick turns the eye and view back by the body's leftover lean (`fl_pitch`/`fl_bank`, the drive animation's
> `[-pitch, 0, -bank]` on `body` about its pivot, shipped as the type's `bodyPivot`), so a part is tested where the
> leaned body draws it. Device-unproven: whether a touch tap's view direction is the camera centre or the finger's
> ray (`TODO(vehicle-parts-touch-aim)`; if it is the centre, a door tapped at the screen's edge boards instead).
>
> **A slide on a vehicle (2026-11-15, branch `audit-vslide`).** A building's slide is a ride seat at the top of a
> WORLD path the placement wrote; a vehicle drives away from any such path. So a scripted vehicle ships each slide
> it carries (`findSlides` over its bricks) as a `VehicleSlideRuntime`: the running line and the slide part's box in
> its ENTITY frame (`sourceToEntityBlocks`: level, `A`, origin, scale, half round), and a `slide` entry of rides.js
> with `onVehicle` (no seat placed). A tap picks (`pickVehicleTap`) a part the view RAY enters, else a slide it
> enters within `SLIDE_REACH_BLOCKS` 8 (x the size above 100 %: 41395's slide is on the roof, 4.2-7.9 blocks up, which
> no child climbs - the device delivers the tap through the hull box or a board column, the runtime rides the slide
> the child looks at), never a part by a cone (`CONE_DEG` 0); on a PARKED vehicle the
> vehicle runtime turns the path to where it stands (`vehicleSlideWorldPath`), spawns the pack's ride seat at the top
> with rides.js's own keys plus `craftmatic:ride_owner`, copies the placement tags (Undo) and seats the tapper
> `RETRY_TICKS` later; rides.js runs it as any slide (same path runner, same `colliderBodyProbe` set-down), skips the
> owner vehicle in the foot's hop and REMOVES the seat at the foot. The probe reads blocks only, so a roof slide's foot
> (41395's, 4.5 blocks up the bus) set the rider down on air over the hull: once off the seat the vehicle runtime sets
> them down beside the hull as a dismount is (`setDown` / `vehicleEgress`, the foot standing for the seat). Moving, the tap is refused with an action-bar line;
> a rider of the vehicle never starts it. A native vehicle's slide stays fixed geometry (reported). Sim step
> `vehicleSlides`. Not followed: the parked lean on the path (`TODO(vehicle-slide-lean)`, ~0.15 blocks on a 3-block
> chute at 3 degrees), and a driver who drives off while someone is still sliding (the path stays where it began).

Built and gated offline (`output/bedrock-entity-qa/round-2026-09-17/`, vitest 1,627
passing); the device claims are listed in `TASKS-BEDROCK-ADDON.md` until the Pixel
round settles them.
- **Model scale** (`engine/addon-scale.ts`, `planAddonScale`): ONE multiplier of the
  minifig scale drives the voxel cell (`LDU_PER_BLOCK / scale`, so blocks and colliders),
  the entity compiler's units per LDU (`BEDROCK_UNITS_PER_LDU × scale`, every compile
  call in `buildPlayableAddon`) and the figure placement beside a vehicle
  (`extraPlacement(..., lduPerBlock)`), so geometry, colliders and actors always agree.
  `ui/schem-export.ts` derives BOTH from one plan (`planResolutionAtCell`); an explicit
  block resolution still sets the cell and the entities follow it (`modelScale =
  LDU_PER_BLOCK / cellLDU`). `auto`: a minifig body part (973/3814/76382 torso, 3815
  hips, 3816/3817 legs, `_torso` custom parts) → 1×; a figure-less model whose TITLE
  reads as a vehicle → shrunk so its longest origin extent (+1 stud a side) is the real
  thing's length (car 4.6 / boat 9 / aircraft 12 blocks), never enlarged, floor ¼×;
  a microfigure (85863, 48 LDU with its base) and no minifig → 2× (`MICROFIG_SCALE`, the
  microfig stands player height); anything else 1×. The settings popover's "Model scale" row shows the decision for
  the loaded set. Measured: 10242 Mini Cooper (OMR) auto → **0.38×**, cell 140 LDU,
  geometry bounds 7×5 vs 14×9 at 1×, collision 2.8×1.8 vs 3.5×2.5, seat 0.3 vs 2.84
  high, same 6,113 cuboids (the part grain stays in LDU). LEGO Icons car names
  (`mini cooper|aston martin|land rover|defender|volkswagen|caterham|ecto-1`) were
  added to `CAR_WORDS` so their sets read as vehicles. A genuine LDraw door leaf is
  measured in the exported grid for both a one-block width and two-block headroom.
  If a supported wand step (100–400%) reaches both, the Brick Wand offers that exact
  “Use door size …%” action and lays a rotated Bedrock door permutation after the
  resized colliders; it does not claim a door above 400%. A leaf whose threshold is
  at any supported threshold is partitioned by exact `SceneDoor.brick` identity out of the monolithic
  shell and compiled as a separate static leaf actor on the same source/grid frame.
  `PlacementActor.maxSizeExclusive` keeps that authentic leaf below its measured
  threshold and hides it above only when the vanilla replacement was installed;
  failed support/clearance checks keep the authentic leaf visible and report the
  reason instead of leaving a hole. At 100% the actor hides only when `applySceneDoors`
  recorded that exact source door as hung. Re-placing at 100% restores the leaf,
  while the normal placement history removes the prior actor on resize and Undo.
  Leaves that still cannot meet both dimensions at 400% remain part of the shell and
  are not falsely advertised as interactive.
  Retain a candidate's fractional model-local floor until `worldPoint` scales it;
  quantize only in world space. Flooring 1.8 before 300% incorrectly places the
  door at 3 blocks instead of 5 (physical edge 5.4). A source and serialized-runtime
  regression pin this upper-storey case.
- **Aircraft descend**: vanilla's only vertical input is Jump = climb; the Happy Ghast
  descends by LOOKING down, and under the script chase camera (which sets a
  `minecraft:free` camera every tick) that pitch was reported not to reach the entity.
  The plane entity carries `craftmatic:descending` (`vertical_movement_action`
  −0.5, `AIRCRAFT_DESCEND_GROUP`) with `craftmatic:descend_on/off` events; the driver
  script adds it while the rider pulls the stick BACK and holds Jump, or looks down
  past `FLYER.DIVE_PITCH_DEG` (25; the Saga proved on 26.52 that the native
  controller ignores the look pitch, so `LOOK DOWN: DIVE` did nothing until the
  driver read the pitch, 2026-09-29), and removes it when the stick returns and the
  look levels (`vehicle.triggerEvent`), HUD `[JUMP: DESCEND]` /
  `LOOK DOWN + JUMP: DIVE`. Sneak could not be the input: on a mount it is Dismount.
- **Wand rework** (`bedrock-placement-pack.ts`): state per player is
  `{anchor, dimension, rotation, size, aim}`.
  - *Follow my aim* (menu 9): every 4 ticks `getBlockFromViewDirection` (96 blocks);
    the footprint centre is put on the hit FACE (Up → the block above, East → x+1, …),
    the anchor floored, the ghost teleported. Any pin/edit/place clears `aim`.
  - *Size* (menu 10, steps 150/200/300/400/25/50/75/100 %): actor positions scale
    about the pin (`worldPoint`), each spawned actor gets `craftmatic:size_<pct>`
    (`withSizeGroups`: one component group per step with `minecraft:scale`, the
    `collision_box` and, for a mount, `minecraft:rideable`, the box and every seat
    declared in the entity's UNSCALED frame and the camera radius scaled -
    `minecraft:scale` MULTIPLIES a declared seat position and the collision box,
    measured on the Saga 2026-10-07, rounds 30k and 30l; see "A seat is declared
    unscaled" under "Where the player sits"), the
    ghost gets the same event. Blocks: a brick-shell pack ships its collider grid as
    run-length text (`encodeColliderRuns`, value 0..136 = air or a `(lo,hi)` pair,
    `[valueChar][countChar]` pairs, chalet ≈ a few KB) and the script re-lays it at the
    new size in ≤48-block boxes (backup → clear → `setPermutation` of
    `craftmatic:collider[lo,hi]`, sixteenths re-cut per world row, a block two cells
    share keeps min lo / max hi, 400 blocks per tick), leaving doors/lights out except
    measured semantic door leaves that are re-hung with Bedrock `BlockPermutation`
    states at their offered size; a
    coloured-block export refuses a resized place with a message (entities-only sizing
    is still offered). Undo restores the boxes. Brick-built furniture is intentionally
    not guessed from arbitrary geometry: packs offer **Add seat here** only when the
    player marks a chair surface at their feet. Up to 12 model-local anchors are
    deduplicated, persisted per player across script reloads, rotated/scaled with the
    placement, and removable via **Manage marked seats**.
  - *Fine turn*: a pack with no tiles (a vehicle, a figure) rotates in 15° steps both
    ways (`pointAt` turns about the footprint centre; `size()` is the turned bounding
    box); block packs keep 90°. DeLorean controls stay the LAST button.
  - **Invisible walls after scaling (fixed 2026-09-18, offline; device round pending).**
    Two defects in the re-lay, both found by `test/bedrock-collider-scale.test.ts`:
    (1) the box clear never ran - `dim.fillBlocks({from,to}, 'minecraft:air')` passes a
    plain object where `fillBlocks(volume: BlockVolumeBase, …)` needs a `BlockVolume`
    INSTANCE, and the call sat inside `try {} catch {}`, so every re-lay UNIONED with the
    colliders already standing. Cycling 100 → 150 → … → 400 without undo left every
    earlier size's walls in place, invisible. Fix: `clearColliders()` walks the box in
    32-cubes (`fillBlocks` is capped at 32768 blocks like `/fill`) with
    `blockFilter.includeTypes = [craftmatic:collider]`, so the player's own world inside
    the footprint is untouched; the placement now records its `bounds` and the NEXT one
    sweeps them first (a smaller re-lay does not reach the bigger one's footprint), in
    ≤48-block boxes because a bigger `tickingarea add` is refused. The lo/hi merge is
    also now restricted to cells THIS pass wrote. (2) a cell claimed every world column
    its scaled span touched, dilating the model outward by up to a whole block at any
    fractional factor: at 150 % the wall beside a doorway claimed the doorway's own first
    column. Fix `cellColumns()`: at f ≥ 1 a column is claimed when its CENTRE is inside
    the span (the ranges still tile exactly, so no wall gets a hole); below 100 % several
    cells share a column and "any overlap" stays, or the floor gets holes. Integer steps
    (200/300/400 %) are unchanged, which is why the earlier 2× device round looked clean.
  - Tests: `test/bedrock-placement-size.test.ts` (size groups, collider runs, 200 %
    re-lay geometry, refusal, aim-follow, 15° turn) beside the runtime/ghost tests, and
    `test/bedrock-collider-scale.test.ts` — the re-lay at EVERY size step against the
    model's own volume derived from geometry (X/Z: an exact set of columns; Y: the
    sixteenth hull a single `[lo,hi]` pair can express), a doorway that must stay
    walkable, repeated placement at growing sizes, and the same run over 31141's real
    shipped pack (skips without the clego corpus). Both share `test/_placement-host.ts`,
    whose `fillBlocks` now rejects a non-`BlockVolume` the way the game does — the old
    `vi.fn()` stub is what hid defect (1).
- **Custom-minifig UI** (`ui/minifig-builder.ts`): the LEGO tab's "🧍 Minifig" popover is
  the browser face of `minifigFromSpec` - part ids + LDraw colour ids per slot, colour
  names from `/ldraw-color-names.json`, values persisted in localStorage, the compile on
  the main thread (`buildPlayableAddon` with a 3×3 empty grid and one figure, parts from
  `/ldraw-parts` like the Worker). `scripts/_minifig_browser_check.mjs` drives it headless
  and captures the download. The export stem is the shared 12-char name stem
  (`Browser Knight` → `Browser.mcaddon`, pack id `browser`, `/function b_f53710`).
- **LXF placement** (`docs/lego-renderer-guide.md`): Studio's `ldraw.xml` row is applied
  as its inverse and is primary; measured on 91 native `.lxf` files with authentic
  truth. 71043's floating/pierced pieces came from the forward-applied fallback path;
  it now takes the Studio path for all 5,967 placements.
- **Device round 2026-09-17 (world "917", Bedrock 1.26.51.1, `captures-2026-09-17/notes.md`,
  142 shots)**: BACK+JUMP descends (ALT −43→−60 in 3.5 s), the 0.38× Mini Cooper measures
  4.55 × 2.0 blocks and drives, the whole wand rework passes (aim-follow, size cycle, 200 %
  colliders re-laid and walls stop the player at the doubled position, upper floor at the
  doubled height, figures 3.9–4.1 blocks at 200 % and 0.9–1.1 at 50 %, Undo restores). Five
  defects found and fixed the same day:
  - **`starting_rot_x` is not in the 1.26.51 camera-preset schema** and ONE bad preset fails
    the whole pack's presets (`Failed to load camera presets`). Dropped from `fixed_boom`.
  - **Removing a component group removes its components outright, even ones the base
    `components` also declare.** The descend group's removal left the plane with no
    `vertical_movement_action`, so Jump neither climbed nor descended and dismounted the
    rider. Both directions are now groups (`craftmatic:climbing` added on
    `minecraft:entity_spawned`, swapped by `descend_on`/`descend_off`); the base has none.
  - **An unscaled player cannot sit inside a model shorter than itself**: the 0.38× Mini's
    cockpit seat put the rider through the flank at y −61 (ground −60). A model under
    2.0 blocks seats the rider on it (seat y ≥ height − 0.55). **Superseded 2026-09-26**: the
    rider sits in the driver's seat and is hidden where the body does not fit ("Where the
    player sits", below).
  - **Figures with a 0.9 × 2.0 collision box could not path out of the rooms the 0.6 × 1.8
    player walks**: 6 of 7 chalet figures never moved until `/tp`'d to open ground. Boxes are
    now capped at the player's, and a figure spawned in a full collider cell is lifted to the
    first clear cell.
  - Aim-follow says "look at a block" when the raycast finds nothing (looking at the sky).
  Device facts: the 1.26.51 joystick ring is NOT at round-5's (337,550) (that is the look area
  now) and two simultaneous touches are impossible from adb; `input keyboard keyevent
  --duration` holds a key and a stylus pointer source counts as a second pointer; keyboard
  SPACE dismounts a rider (use the touch Jump button); `/rotate` does not exist; `/tp @s …
  facing …` dismounts; a `/fill` ruler from y −60 shows 4 blocks (the top ground block is
  replaced). Flat world surface y −60; chalet placed at −17/−60/32, Mini at −1/−61/−186.
- **Round b (2026-09-17, `captures-2026-09-17b/notes.md`)**: content log 0 `[error]`;
  climb survives three descend cycles (the climb group swap works, an event-only cycle on
  an unridden plane too); aim-at-sky message shown. The Mini's CAR sits on the ground
  (y −60.00) - the rider's location reads a block lower (Bedrock reports a rider at its
  seat minus its own ride offset), and the arm/shoe still clipped the driver-side flank at
  the compiler's offset seat → models under 2.4 tall or 2.2 wide now seat the rider on the
  roof line, centred. The figure lift misfired: a 3/16 floor plate is a
  `craftmatic:collider` too, so "any collider = blocked" lifted a ground-floor figure to
  +4 and an upper-floor one onto the ROOF (+8); only a collider spanning ≥ 12 sixteenths is
  a wall now, and a figure with no clear cell within three blocks stays put. Figures 4/5/6
  of the chalet are the seated ones and never walk by design. Device facts: **`adb push`
  into `Android/data/…` does not truncate an existing file** - pad a pushed
  `world_*_packs.json` to at least the old byte length or the JSON ends in trailing garbage
  (`adb shell rm` there is denied); the content log is 16 KiB block-buffered, so the tail of
  a session is missing until the game flushes it.
- **Round c (2026-09-17, `captures-2026-09-17c/notes.md`)**: the Mini rider sits on the roof
  line, centred (+1.33 over the car origin = height − 0.55 for the real 1.9-block car; nothing
  through the flanks; drives). Chalet figures: **0 of 7 roam** with the corrected lift; the
  walkers stand on floor-plate colliders (hi 1/3/15) under a ~2.25-block ceiling and the mob
  navigation does not path there while the player walks the same rooms - see the tracker's
  hypothesis and next experiment. Device fact: quotes CAN be typed over adb with
  `input keycombination 59 75` (Shift+apostrophe), which makes `/testforblock … ["craftmatic:lo"=0]`
  state probes possible.

## Pack identity: the manifest UUIDs are keyed on the model, not on the stem (2026-09-18)

**Three different Hogwarts sets shipped the SAME BP/RP header uuid.** Every
manifest uuid was `deterministicUuid('<salt>:' + id)` where `id =
toBedrockIdentifier(stem)` and the stem carries at most `NAME_STEM_MAX` = 12
characters of the model's NAME (`engine/export-name.ts`). `Hogwarts Castle`,
`Hogwarts Castle and Grounds` and `Hogwarts Castle: The Great Hall` all reduce to
`Hogwarts` → `hogwarts`, so all three got BP header `ae1e85e9-c183-4543-8b2c-2a5d1e7ca0f7`
and RP header `50b68212-9b9b-47cb-97bb-d196628c4460` — measured on two real
archives, not inferred. Minecraft keys a pack by its header uuid: the second
import lands in a `<name>(1)` folder and a world can only ever activate one of
them, so the player silently loses a set.

- **The uuids now come from `packIdentity(stem, label)`** (`engine/mcpack.ts`),
  used by both the `.mcaddon` (`playable-addon.ts`) and the `.mcpack`
  (`mcpack.ts buildManifest`) manifests. It is the FULL label followed by the
  full stem, each reduced to lowercase alphanumeric words and de-duplicated:
  `hogwarts castle 71043 | hogwarts 71043`. Normalizing that far means the LEGO
  tab's `Hogwarts Castle (71043)` and a CLI `--label="Hogwarts Castle 71043"`
  name the SAME pack, so a re-export updates the player's pack in place.
  Deliberately **not** a content hash — re-exporting at another quality or scale
  must replace the pack, not add a second one.
- **`scripts/_playable_ref.ts` passed `setNumber` where `modelExportStem` takes
  `setNum`.** The key was silently dropped, so every CLI export was named by the
  bare 12-char name stem. Nothing caught it because **`scripts/` is outside both
  tsconfigs** (root is `src/`, `web/tsconfig.json` is `web/src/`), so TypeScript
  never excess-property-checked the literal. Treat any object literal in
  `scripts/` as untyped.
- **Blast radius of the old scheme, over `web/public/lego-models-index.json`:
  5,116 of 10,169 sets (50.3 %) shared a 12-char name stem with another set, in
  1,336 clusters** — `heartlake` ×70, `police` ×58, `creative` ×57, `hogwarts`
  ×54, `helicopter`/`imperial` ×35. Name **+ set number** (what the LEGO tab
  already passed, and what the CLI passes now) leaves **0** clusters, which is
  why indexed exports from the tab were never affected; the CLI and the Minifig
  popover (`ui/minifig-builder.ts`, a label with no set number) were.
- **The pack id itself is unchanged in shape** — still `toBedrockIdentifier(stem)`,
  so `/function` (`placementAlias`, a 6-hex hash of the id), the wand item id and
  the entity/structure namespace all still derive from it. With the CLI fix the
  ids become `hogwarts_71043` / `hogwarts_76419` / `hogwarts_76435`, which is
  readable and already unique for every indexed set. **Residual:** two packs with
  no set number and a shared 12-char stem (two custom minifigs named
  `Harry Potter …`) now get distinct uuids but still share the pack id, so their
  entity ids would collide if both were active at once.
- **Every previously exported pack's uuids change with this fix.** A user
  re-exporting a set they already have installed gets a new pack beside the old
  one, once.
- Evidence: `output/uuid-fix-2026-09-18/` (before/after `.mcaddon`s + CLI JSON,
  the collision scan and the re-derivation check). Gates: three packs re-cut
  (71043 `--quality=ultra`, 76419, 76435), 15/15 uuids pairwise distinct, each
  set byte-identical across two builds, `python scripts/_mcaddon_check.py` OK on
  all of them, the shipped `/function b_*.mcfunction` matching each manifest's
  description. Regression tests: `test/playable-addon.test.ts` "pack identity".

---

## The device ceiling is CUBOIDS, not packs and not bytes (2026-09-18)

**Minecraft Bedrock 1.26.51.1 on a Pixel 8 Pro (11.83 GB RAM) dies loading a
world with 10 Ultra-quality add-on packs; 9 load.** The kill is an in-process
OOM, not the low-memory killer: `libc++abi: terminating due to uncaught
exception of type St9bad_alloc` followed by `Fatal signal 6 (SIGABRT)`.

- **Retained cost fits `native heap = 739 MB + 3.08 kB per cuboid`**, which
  predicted three surviving configurations within 2 %. At N=9 the active packs
  summed 258,972 cuboids and 1.58 GB settled; at N=10, 281,185 cuboids and
  death. The ceiling is therefore **~260,000 cuboids summed over every active
  pack** — `DEVICE_CUBOID_BUDGET` in `engine/playable-addon.ts` — and it is a
  cuboid sum, not a pack count.
- **Minifying does NOT reduce memory.** Decisive A/B on the same pack, identical
  cuboids, pretty (131.7 MB of JSON) vs minified (23.0 MB): settled native
  allocation 947,571 kB vs 951,340 kB, **0.4 % apart**, the minified one very
  slightly higher. Never present minification as the OOM fix.
- **Better merging is not available.** `hiddenCubesCulled` and
  `mergeAlignedCuboids` are near-exhausted (culled 0.0-2.5 %, merged
  0.0-11.8 %); an independent greedy same-colour merge found **0.1 %** more and
  zero duplicate cubes. Chunking (1024 cubes per geometry) is not the problem
  either: cube objects are 97.4 % of the bytes, all bone and description headers
  together 2.6 %.

### What the exporter does about it

1. **Every FIGURE is compiled at `balanced` detail however fine the pack is**
   (`clampFigureQuality`, applied in `compileLdrawEntityGeometry` for
   `kind === 'figure'`; vehicles, props and building shells keep the requested
   quality). Ultra exists to spend what is left of `maxModelCubes` after the
   render cuboids **on a dense model**; a minifig is ~10 placements on the rig
   and never approaches that budget. Measured on 76286's four figures, six-view
   silhouette IoU against the figures' own source triangles is **0.940-0.959 at
   1 LDU (1,268-1,586 cuboids), 0.904-0.932 at 2 LDU (444-544) and 0.852-0.897
   at 4 LDU (133-155)** — the head and hands round off, nothing else moves, and
   4 LDU is what a figure has always been given in a balanced pack. If that ever
   reads as too coarse next to a player, clamp to `high` (2 LDU) rather than
   removing the clamp: 1 LDU is 3x the cuboids again for 0.03 more IoU.
2. **The pack's own cuboid total is reported and warned about.**
   `maxModelCubes` caps ONE entity; nothing capped a pack, and one measured pack
   shipped 82,163 cuboids over 12 entities in silence. `packCuboidBudget()`
   puts `pack: { cuboids, entities, deviceCuboidBudget, shareOfDeviceBudget,
   packsThatFitTogether, … }` into `craftmatic-diagnostics.json` on every
   export, and raises an export warning from 10 % of the device budget:
   *"Castle: 82,163 cuboids across 12 entities - 32% of the ~260,000-cuboid
   budget a phone has for ALL of its add-on packs together (measured on a
   Pixel 8 Pro). About 3 packs this size can be active at once; a 4th is likely
   to crash the world as it loads."*
3. **Geometry JSON ships minified** (`geoJson` in `playable-addon.ts`; every
   other file stays pretty-printed for a human opening the archive). This is a
   download-and-storage fix ONLY — see the A/B above.

### Measured effect (2026-09-18)

| pack | quality | cuboids | archive | unpacked | packs that fit in 260k |
|---|---|---|---|---|---|
| 71043 Hogwarts Castle | ultra | 53,695 → **48,683** (-9.3 %) | 1.593 → **0.574 MB** | 95.11 → **16.10 MB** | 4 → **5** |
| 76286 Guardians' Ship | ultra | 23,577 → **18,599** (-21.1 %) | 0.718 → **0.252 MB** | 41.35 → **6.06 MB** | 11 → **13** |
| 76435 Great Hall | balanced | 8,875 → 8,875 (control) | 0.332 → **0.173 MB** | 16.49 → **3.46 MB** | 29 → 29 |

Figures in the two Ultra packs fall 5,602 → 590 (4 figures) and 5,552 → 574
(4 figures); 76435 was already balanced, so its cuboids are unchanged — the
control that shows the clamp only ever touches a pack above balanced.
Gates: `bun run typecheck`, `bun run typecheck:web`, `bun run test`,
`python scripts/_mcaddon_check.py` OK on all three. Regression tests:
`test/bedrock-cuboid-budget.test.ts`.

---

## Entity instancing is a NO-GO; cheaper cubes is worth ~1/3 (2026-09-19)

Three experiments on the Pixel 8 Pro (Bedrock 1.26.51.1, world `917`, the eight
shipped Craftmatic packs active, 71043 Ultra among them — its shell is **48,093
cuboids**). Raw evidence, every `dumpsys` dump and every screenshot:
`output/bedrock-entity-qa/instancing-2026-09-18/` (`samples.tsv`, `fps.tsv`,
`loadtimes.tsv`). Harness: `scripts/_pixel_perf.sh` (`mem` / `fps` / `ref` /
`load`); probe pack generator: `scripts/_bedrock_probe_pack.py`.

The proposal under test was: ship each distinct part SHAPE once and express a set
as transforms — one entity type per part prototype, per-instance rotation/colour
through client-synced `minecraft:entity_properties`. The headroom looked large
(71043 Ultra's 50,319 cuboids reduce to 1,754 distinct shapes, 28.7x; 455
prototypes / 8,612 definition cubes against 30,642 placements).

### 1. The 3.08 kB/cuboid IS definition-side — the premise held

With the pack active and **zero** shell instances, then summoning the shell
repeatedly (`nativePss` from `dumpsys meminfo`, kB):

| instances | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| nativePss | 1,211,473-1,213,777 | 1,180,329 | 1,191,121 | 1,212,049 | 1,215,709 | 1,221,025 |
| GL mtrack | 249,528 | 280,380 | 285,304 | 287,920 | 287,696 | 289,156 |

Slope 2 to 5 is **+10.3 MB per extra instance**, 1 to 5 is +10.4, and an
independent 1 to 3 run gave +13.7. So an extra instance of a 48,093-cuboid entity
costs **10-14 MB = 0.21-0.29 kB per cuboid**, against the 3.08 kB/cuboid paid once
when the pack loads: **~93 % of the memory is definition-side.** GL mtrack
confirms the mechanism — the FIRST instance uploads +31 MB of vertex buffer and
every later one adds 1-2 MB, i.e. **the mesh is shared across instances.**

Combined with experiment 2 the whole surface fits one two-term model:
**per instance = 40 kB fixed (the Actor) + 0.22 kB per cuboid.**

Frame cost of rendered cuboids, same run (`SurfaceFlinger --latency`, 60 Hz cap):
1 shell 16.70 ms median (21.25 mean), 2 -> 33.34, 3 -> 33.35, 5 -> 66.67. About
**50-100k visible cuboids for 60 fps, ~150k for 30.**

### 2. Per-Actor cost — NO-GO on both thresholds

`craftmatic:probe_part`: 12 cubes (a 2x4 brick at minifig scale), one
client-synced int property driving bone yaw plus a declared colour slot, no AI,
no physics, no gravity, `is_summonable`. Spawned nearest-first at 2-block spacing
around the player by `/function`.

| entities | nativePss (kB) | delta per entity | frame median | vs 0 entities |
|---|---|---|---|---|
| 0 | 1,289,552-1,289,660 | — | 16.68 ms | — |
| 500 | 1,308,836 | **38.5 kB** | 16.68 ms (17.48 mean) | +0 % |
| 2,000 | 1,380,496-1,381,100 | **47.9 kB** | 33.35 ms | **+100 %** |
| 6,000 | 1,538,392-1,545,084 | **40.1 kB** | 116.7-150.1 ms | **+600-800 %** |

The gate was 10 kB or less per entity **and** under 25 % frame-time regression at
2,000. Measured **31-48 kB** and **+100 %**. Both fail, by about 4x each.

- **It is not overdraw.** With the same 6,000 entities and a `minecraft:free`
  camera 200 blocks away — none of them in frame — the frame time was still
  133 ms (7.5 fps). The cost is CPU-side per-entity work; culling cannot help.
- **Splitting geometry into entities costs ~4x the frame budget per cuboid.**
  96,186 cuboids in **2** entities render at 33.3 ms; 72,000 cuboids in **6,000**
  entities take 117-150 ms.
- **Actor churn leaks.** After killing all 6,000 the heap settled at 1,431,604 kB
  against a 1,289,606 kB pre-spawn baseline — **142 MB not returned**.
- **Persistence works but costs load time.** 2,000 entities saved and reloaded
  fine: **58.4 s vs a 47.8 s control, +22 %, ~5.3 ms per entity.** The spawn
  itself (4,000 `summon`s in one `/function`) was survivable.

Applied to 71043's 30,642 placements: 30,642 x 40 kB = **1.23 GB** of Actor
overhead alone, plus ~128 MB of per-instance cuboids and 26 MB of prototype
definitions — **~1.38 GB against the 148 MB the pack costs today, ~9x worse**, on
a device whose entire add-on budget is ~260,000 cuboids (~780 MB). Break-even is
(48,093 - 8,612) x 3.08 kB / 40 kB = **~3,040 entities**; the set needs ten times
that, and 6,000 idle entities already run at 7 fps. **Do not build it.**

### 3. Cheaper cubes is real but modest — about a third

All 48,093 cubes of the shipped `hogwarts_71043_shell.geo.json` rewritten from
six-face UV objects to box UV `"uv": [u, v]` (each cube keeping its own north-face
uv), cuboid count identical, **file padded to the original byte length so file
size is not a variable**, pushed over the device copy, cold app restart + world
load for every reading:

| | nativePss (kB) | nativeAlloc (kB) |
|---|---|---|
| A original | 1,280,812 / 1,280,960 | 1,145,409 |
| B box UV | 1,224,889 / 1,224,553 | 1,131,114 / 1,130,746 |
| C original restored | 1,269,852 / 1,269,908 | 1,140,935 |

A and C reproduce within 11 MB (0.9 %). Against their mean, box UV saves
**50.7 MB = 1.05 kB per cuboid = 34 % of the 3.08 kB** on `nativePss`, and
12.2 MB = 0.26 kB = 8 % on `nativeAlloc`. The geometry was still parsed and drawn:
content log **0 errors**, and a summoned shell reproduced the original's exact
frame signature (16.68 median / 20.98 mean / 33.35 p90 vs 16.70 / 21.25 / 33.35).

Dropping 5 of every 6 face descriptors removed only about a third of the cost,
because a cube still becomes six quads and 24 vertices however its UVs were
written. **Per-cube face data is a minority of the 3.08 kB, not the bulk.** It is
still the cheapest lever available — worth roughly a third, taking the device
ceiling from ~260k cuboids to maybe ~350-400k — but it is not the 28.7x the
prototype ratio suggested, and instancing cannot deliver that either. Shipping it
means the exporter emitting box UV, which needs one geometry (and a flat swatch
texture) per colour, since box UV maps all six faces from one atlas rect.

### Shipped: box UV + one swatch per colour (2026-09-19)

`compileLdrawEntityGeometry` now groups its cuboids by LDraw colour and emits
**one geometry per colour** whose cubes carry `"uv": [0, 0]`, textured with a
16x16 swatch of that one colour (`generateLegoMaterialSwatch` /
`legoMaterialSwatchName` in `engine/ldraw-entity-atlas.ts`, which replaced the
per-entity 32 x (1+16N) atlas). The swatch is uniform, which is the whole point:
box UV lays the six faces out in a cross **scaled by the cube's size**, so a
50-unit cube walks — and wraps past — hundreds of texels, and on a uniform
texture every one of them, at every mip level and under any filter or wrap mode,
is the same colour. A swatch is a pure function of the colour id, so all the
entities in a pack share one set of files. `CompiledLdrawGeometry.meshes`
(`{id, material, translucent}`) replaced `meshIds` + `canopyMeshId`; the client
entity binds `Texture.default`/`Texture.tex_N` per geometry and
`Material.blend` (`entity_alphablend`) for the translucent colours, which are
still emitted last so they draw over the opaque ones.

Offline before/after over the three gate packs (cuboids identical in all three,
which is the point — this buys memory per cuboid, not fewer cuboids):

| pack | quality | cuboids | geometries | pack bytes | entity-texture bytes | texture size |
|---|---|---|---|---|---|---|
| 71043 Hogwarts Castle | ultra | 50,057 (unchanged) | 52 -> **89** | 584,701 -> **505,857** | 320,446 -> **137,392** | 32x481 + 32x161 atlases -> 41 x **16x16** |
| 76286 Guardians' Ship | ultra | 19,950 (unchanged) | 24 -> **54** | 262,171 -> **244,583** | 252,334 -> **97,504** | -> 29 x 16x16 |
| 76435 Great Hall | balanced | 8,875 (unchanged) | 21 -> **56** | 173,295 -> **175,780** | 330,270 -> **110,886** | -> 33 x 16x16 |

- **Geometry count grows ~1.7-2.7x** (one geometry per colour, still chunked at
  `meshChunkCubes` = 1024 within a colour), and with it the render-controller
  count. Bone headers barely move (71043: 4,092 -> 4,070 — grouping by colour
  concentrates bones as much as splitting duplicates them), and headers were
  2.6 % of the bytes to begin with. **What this costs in draw calls is NOT
  covered by the A/B above**, which kept the original chunking and only rewrote
  UVs; it needs a device round.
- **Colours are provably unchanged.** `scripts/_entity_color_diff.ts` resolves the
  RGBA every cube actually samples end to end (geometry -> render controller ->
  texture -> decoded PNG texel) and diffs before against after, keyed by
  entity + bone + origin + size + rotation + pivot: **79,392 cubes over the three
  packs, 0 changed, 0 added, 0 missing.** The same pass confirms the premise the
  grouping rests on — in the BEFORE packs, **0 cubes had six faces of more than
  one colour**.
- **What box UV cannot express** is the stud-top tile, and only the square-peg
  stud fallback (`studFacets` 1) ever used it: a fanned stud's facets always
  shared one plain tile. `studTopTilesDropped` counts them in
  `craftmatic-diagnostics.json` and raises an export warning. All three packs
  report 0 (they run at 3-4 facets).
- **`DEVICE_CUBOID_BUDGET` stays at 260,000.** It is fitted to an observed
  crash; the A/B's two counters disagree by 4x on the saving (2.03 kB/cuboid by
  `nativePss`, 2.78 by `nativeAlloc`), which puts the real ceiling somewhere
  between ~288,000 and ~394,000. The export warning now says exactly that.
  Raising the constant needs the pack-stacking run repeated on box-UV packs.
- **Not converted:** the BlockGrid voxel fallback in `playable-addon.ts`
  (`geometry()`), whose cubes carry an embossed stud tile on top and a bevelled
  seam tile on the sides — two tiles box UV cannot address — and the wand's
  preview ghost, which is already one uniform tint. Both are capped well below
  the budget.

Gates: `bun run typecheck`, `bun run typecheck:web`, `bun run test`
(1,702 passing), `python scripts/_mcaddon_check.py` OK on all three rebuilt
packs. Regression tests: `test/ldraw-entity-atlas.test.ts`,
`test/ldraw-entity-compiler.test.ts` ("gives every geometry ONE colour…"),
`test/playable-addon.test.ts`, `test/playable-golden-models.test.ts`.

### Device facts this round paid for

- **`adb push` into `Android/data` does NOT truncate.** A 761-byte restore over
  the game's 850-byte `world_behavior_packs.json` left the old 89-byte tail
  behind and produced invalid JSON while still reporting "1 file pushed". Pad any
  shorter replacement to the on-device byte length (trailing whitespace is valid
  JSON), or let the game rewrite the file itself.
- **`adb push` cannot create a directory there** (`remote secure_mkdirs() failed:
  Permission denied`) and `rm` is denied, so `development_behavior_packs/` is
  unusable over adb: a pack can ONLY be installed by letting the game import an
  `.mcaddon`, and it can never be removed over adb afterwards.
- **A freshly imported pack is invisible to world loads until the app restarts.**
  The world's `world_*_packs.json` entry for it is silently dropped and the file
  rewritten with the surviving packs. force-stop + relaunch to the main menu
  FIRST, then write the pack list.
- **The game keeps rewriting a world's `world_*_packs.json` after Save & Quit**,
  so a restore written at the menu is overwritten. Restore after a force-stop +
  relaunch, then let the game write the canonical copy on the next quit — that
  came back byte-identical to the backup (md5 verified).
- **A pack manifest uuid built from a sha1 slice is not a valid UUID** (wrong
  version/variant nibbles). Use `uuid5`.
- **`dumpsys gfxinfo com.mojang.minecraftpe` is useless** — Minecraft draws into a
  SurfaceView, so HWUI recorded 3 frames in a whole session. Use
  `dumpsys SurfaceFlinger --latency "<hex> SurfaceView[com.mojang.minecraftpe/com.mojang.minecraftpe.MainActivity](BLAST)#<id>"`;
  column 2 is the actual present time in ns.
- **Enter both sends AND closes the Bedrock chat** on 1.26.51 — re-open the chat
  to screenshot a command's reply.
- Detecting "world finished loading" by screen brightness fails (a screen full of
  entities is as bright as the loading dialog). RMSE against a crop of the HUD's
  right-hand buttons is clean: ~0.00-0.11 in world, 0.15-0.58 while loading.

---

## A resident "master" part library: the coverage frontier is real, the consumer is still missing (2026-09-19, second pass)

Second audit of the proposal "install one large master add-on (behaviours + textures +
geometry for thousands of parts) once, then ship every set as a few hundred kB of assembly
instructions". The first pass (same day) priced the library on ONE number — every distinct
corpus part once, 534,354 cuboids = 2.06x the ~260,000 ceiling — and closed the question
on it. That number is right and it answers the wrong question: nobody needs every part
resident. This pass asks how many SETS a library of a given cuboid cost fully serves, what
the rest ship themselves, where the cuboids go inside a part, and — the part that actually
decides it — what on the device could draw a library part per placement. Every number
below is computed from the cached census and cost rows in `output/master-addon-audit/`
(the corpus itself was being regenerated and was not re-read); harnesses:
`scripts/corpus-part-census.ts`, `scripts/part-library-cost.ts`, `scripts/part-block-bounds.ts`
(first pass), `scripts/master-addon-frontier.ts`, `scripts/block-route-per-set.ts`,
`scripts/part-decomposition-compare.ts` (this pass), writing `frontier.json`,
`block-route-per-set.json` and `decomposition-compare-*.json` beside the inputs.

| part of the proposal | verdict | the number |
|---|---|---|
| shared behaviour/mechanism pack | **yes** (unchanged) | `placement.js` 99 % line-identical across packs; per-set behaviour payload 3.9-8.8 kB; a set's whole BP compresses to 12-29 kB |
| shared texture pack | **yes, already done** | one 16x16 swatch per colour (2026-09-19); 18.8 kB byte-identical across every pack |
| per-set assembly manifest | **yes** (unchanged) | 71043 = 133 kB raw / 47 kB gzip (22 B per placement); 10307 (25,403 placements) = 528 kB / 158 kB |
| a library that covers most sets fits the ceiling | **yes — the first pass was wrong to imply otherwise** | 7,563 parts ranked by sets-per-cuboid = 259,957 cuboids (1.00x) fully cover **7,201 / 10,169 sets (70.8 %)**; at half the ceiling the median set's residue is 71 cuboids |
| resident geometry library, drawn per placement | **still no** | a block cell holds one block and 71043 puts **3.1 placements in each cell** (9.8 % alone in theirs); per-placement entities are the measured NO-GO above; and the library IS the ceiling — the entity route ships a median set for ~3,600 cuboids |

Facts from the first pass that stand: **corpus** 4,310,010 placements over 10,169 sets
(0 parse failures), 14,278 distinct part ids (11,454 resolve offline), 66,954 (part,
colour) pairs, 66.9 % axis-aligned; concentration 80 / 394 / 820 / 1,448 / 4,024 parts cover
50 / 80 / 90 / 95 / 99 % of placements, 5,564 ids (39 %) are single-set; per set median 194
placements, 60 parts, 13 colours. **Library** at every quality: balanced 460,546 body +
73,808 stud = 534,354 (2.06x), high 1,193,897 (4.59x), ultra 2,550,577 (9.81x); per part
median 34 / p90 87 / max 128 at balanced. A set's per-part subset is 2.35x smaller than
what it places (median 1,492 vs 3,626 cuboids; 71043 9,802 vs 98,816 before culling) —
the prize an instancer would win. `tint_method` is biome tints only, so colour is never
per-instance for free. `manifest.json` `dependencies[]` and `pack_scope: "global"` exist;
no script API creates a block type, entity type or geometry at runtime.

### 1. Reconciling the numbers under review

A table circulated with "6,000 parts = 218,013 cuboids = 0.84x, 60.8 % of sets" and a
whole-library total of 472,244. Reproduced exactly: it merged only the five shard files
(10,954 rows) and missed `proto-cost-balanced.json`, the unsharded run of the **500
most-placed parts** (10,201 cuboids), and it counted each stud as 1 cuboid where a library
carries 4 (`studFacets`). Whole library: 11,454 rows = 460,546 body + 18,452 studs x 4 =
**534,354**, as the first pass said. Its coverage column was right (39.2 / 60.7 / 71.1 /
80.2 % at 4,000 / 6,000 / 7,139 / 8,514 parts is the strict definition below); its cost
column was 15-17 % low. Corrected, ranking all ids by set frequency:

| library parts | balanced cuboids (studs) | x ceiling | sets fully covered, resolvable parts | sets fully covered, strict |
|---|---|---|---|---|
| 4,000 | 154,037 (22,136) | 0.59x | 4,297 (42.3 %) | 3,900 (38.4 %) |
| 5,000 | 202,847 (28,984) | 0.78x | 5,560 (54.7 %) | 4,981 (49.0 %) |
| 6,000 | 249,874 (33,516) | 0.96x | 6,607 (65.0 %) | 5,850 (57.5 %) |
| 7,139 | 301,989 (38,852) | 1.16x | 7,658 (75.3 %) | 6,739 (66.3 %) |
| 8,514 | 364,825 (46,464) | 1.40x | 8,586 (84.4 %) | 7,510 (73.9 %) |
| 14,278 | 534,354 (73,808) | 2.06x | 10,169 (100 %) | 8,786 (86.4 %) |

Two coverage definitions, because 2,824 of the 14,278 ids resolve in no library (LSynth
hoses, submodel names, missing files — 1.76 % of placements) and **1,383 sets (13.6 %) use
at least one**: "resolvable" counts a set covered when every part that CAN render is in
the library (what a library could ever do); "strict" additionally requires no unresolved
id (what the set would look like complete). Denominator everywhere: 10,169 sets.

### 2. The frontier: selection matters, and the naive ranking is not the best one

"Maximise sets fully covered per cuboid" is a covering problem. Three selections at equal
balanced budgets, studs at 4 facets (`master-addon-frontier.ts`):

| budget | naive (by set count): parts / sets covered | ratio (sets per cuboid): parts / sets covered | greedy cheapest-set-first: parts / sets covered |
|---|---|---|---|
| 50,000 (0.19x) | 1,646 / 1,146 (11.3 %) | 2,390 / 1,687 (16.6 %) | 2,102 / **1,954 (19.2 %)** |
| 100,000 (0.38x) | 2,809 / 2,627 (25.8 %) | 3,892 / **3,011 (29.6 %)** | 3,394 / 2,978 (29.3 %) |
| 130,000 (0.50x) | 3,466 / 3,575 (35.2 %) | 4,651 / **3,936 (38.7 %)** | 4,049 / 3,484 (34.3 %) |
| 175,000 (0.67x) | 4,338 / 4,784 (47.0 %) | 5,747 / **5,270 (51.8 %)** | 5,029 / 4,476 (44.0 %) |
| 218,000 (0.84x) | 5,231 / 5,897 (58.0 %) | 6,696 / **6,316 (62.1 %)** | 5,839 / 5,129 (50.4 %) |
| 260,000 (1.00x) | 6,098 / 6,847 (67.3 %) | 7,563 / **7,201 (70.8 %)** | 6,596 / 5,850 (57.5 %) |
| 325,000 (1.25x) | 7,451 / 7,976 (78.4 %) | 8,873 / **8,323 (81.8 %)** | 7,878 / 7,306 (71.8 %) |
| 400,000 (1.54x) | 9,005 / 8,925 (87.8 %) | 10,187 / **9,204 (90.5 %)** | 9,357 / 8,779 (86.3 %) |

Sets covered are by resolvable parts; strict is 4-8 points lower throughout (260k ratio:
6,344 = 62.4 %). Ranking parts by sets-per-cuboid beats the naive ranking at every budget
from 100k up (+3.5 points at the ceiling, with 1,465 more parts for the same cuboids,
because it prefers 1-cuboid box parts over 128-cuboid sculpts). The greedy that admits
whole sets cheapest-first wins only below ~100k and is clearly worse above: it spends the
budget completing small sets that share few parts, and its residue distribution is the
worst of the three (median 706 vs 0 at 260k). The frontier is concave — the 60-70 %
point costs the whole ceiling and 90 % costs 1.5x it.

### 3. The hybrid: a set ships its own residue

A set does not need every part resident; it needs its common parts in the library and
ships the rest. Residue = cuboids of a set's resolvable parts NOT in the library, priced at
library stud cost (an upper bound: a shipped residue culls covered studs):

| library | parts / cuboids | sets with residue 0 | residue cuboids median / p75 / p90 / p99 / max | residue parts median / p90 / max | sets with residue <= 500 / <= 1,000 |
|---|---|---|---|---|---|
| naive 4,000 | 4,000 / 155,587 | 4,333 (42.6 %) | 30 / 137 / 306 / 986 / 4,269 | 1 / 6 / 53 | 95.8 % / 99.1 % |
| naive 6,000 | 6,000 / 255,171 | 6,736 (66.2 %) | 0 / 43 / 141 / 540 / 3,915 | 0 / 3 / 36 | 98.8 % / 99.8 % |
| naive 8,514 | 8,514 / 378,034 | 8,764 (86.2 %) | 0 / 0 / 40 / 259 / 3,491 | 0 / 1 / 29 | 99.8 % / 99.9 % |
| ratio @130k | 4,651 / 129,989 | 3,936 (38.7 %) | 71 / 215 / 425 / 1,223 / 4,540 | 1 / 6 / 46 | 92.6 % / 98.3 % |
| ratio @260k | 7,563 / 259,957 | 7,201 (70.8 %) | 0 / 53 / 158 / 653 / 3,990 | 0 / 2 / 33 | 98.3 % / 99.6 % |

(naive rows here use the resolvable-only ranking, hence 155,587 not 154,037.) So yes: at
4,000 parts the median set is 30 residue cuboids and 96 % of sets are under 500 — a residue
pack is a few kB. **The hybrid is the right shape for any architecture that can consume the
library**; it does not need 100 % coverage and never did. It changes nothing about §5.

### 4. Where a part's cuboids go

- **Studs are 13.8 % of a balanced library** (73,808 of 534,354; 6.2 % at high, 2.9 % at
  ultra) and they are concentrated: 2,894 of 11,454 parts have any (median 2, p90 10, max
  812), and the 479 `exact-box` parts — 1 body cuboid each, **1,538,794 placements = 35.7 %
  of the corpus** — cost 479 body + 8,412 stud cuboids, studs being 95 % of their price.
  A library cannot know exposure, but the consumer can hide it: block geometry
  `bone_visibility` takes a Molang expression per bone since 1.20.10 (learn.microsoft.com,
  `minecraft:geometry`), so a stud bone driven by a block state costs one boolean state, not
  a second geometry. That removes the DRAW, not the definition memory, which is
  definition-side (§1 of the instancing section). The cheaper stud is `studFacets` 1
  (square peg): -55,356 cuboids, 534,354 -> 478,998 (-10.4 %), and it is what box UV
  already drops the disc tile for. Not taken: the round stud is the LEGO read.
- **Coarsening is common, truncation is rare.** At balanced 1,738 parts (15.2 %) needed a
  coarser microcell to meet `maxPartCubes` 128 (1,405 once to 8 LDU, 282 twice, 51 three
  times) — they are 34,370 placements, 0.8 % of the corpus; 19 parts sit exactly at 128; 4
  are `aabb-fallback`; 52 `empty`. Sources by placements: mesh-decomposition 2,695,040
  (10,919 parts), exact-box 1,538,794 (479), aabb-fallback 11 (4), empty 114 (52).
- **The greedy merge is near its class optimum; a best-of pass buys 7-8 %.** On the same
  coarse lattice, so every candidate tiles exactly the same cells in the same colours
  (checked cell-for-cell, `decomposition-compare-*.json` `allCoverExact: true`): the other
  five axis orders save 1.4-1.6 %; largest-box-first saves 5.4-6.1 % but is WORSE on 85 of
  399 random parts; the per-part minimum of all seven candidates saves **7.4 % on 399
  random parts (15,692 -> 14,529, balanced), 8.4 % on the 69 costliest (6,907 -> 6,329),
  6.7 % at high (37,348 -> 34,833)**. Shipped as the opt-in `decomposition: 'best-of'` in
  `compilePartPrototype` (default unchanged; `test/ldraw-part-prototype.test.ts`). The
  same lever reads as QUALITY at the cap: a dome that greedy has to coarsen to 4 LDU at
  `high` (80 cuboids) fits under 256 at 2 LDU with best-of (247). Cost: largest-box-first is
  quadratic in cells — 7 s / 399 parts at balanced, 35 s at high; measure ultra on a 300-part
  set before making it the default.
- **Per-part quality by frequency is cheap at the top and expensive below it.** Re-costing
  the 260k ratio library: `high` for the 168 parts used by >= 1,000 sets adds 2,541 cuboids
  (+1.0 %) and upgrades 346,655 of 784,891 set-uses (44 %); `high` for the 1,250 parts in
  >= 100 sets adds 45,587 (+17.5 %, 87 % of set-uses); `high` for >= 10 sets adds 204k
  (1.78x); ultra/high/balanced tiers at 1,000/100 cost 1.19x. The first tier is free and
  should be the policy of any library; the second is the practical ceiling.

### 5. The consumer, re-examined — and the number that closes it

The first pass rejected the block route on a corpus-wide permutation count. Three things
it assumed are wrong or irrelevant, and one thing it did not measure is decisive.

- **Cross-pack geometry is documented.** `minecraft:geometry` "must either match an existing
  geometry identifier in any of the loaded resource packs or be one of the currently
  supported Vanilla identifiers" (learn.microsoft.com/minecraft/creator, Block Components
  Documentation - minecraft:geometry, updated 2026-08-25). So a master RP can declare the
  geometries and a per-set BP can declare blocks that reference them. Not device-tested.
- **The 65,536 cap is per WORLD, counts permutations, and is a warning.** "A cap of 65,536
  permutations that all blocks on a map can generate has been placed due to performance
  concerns. Attempting to add a resource pack with more permutations than said cap will
  result in the following warning: 'Worlds with over 65536 block permutations may degrade
  performance. Current world has XXXXXX permutations.' This warning will block marketplace
  ingestion" (learn.microsoft.com, Block Documentation - Block States and Permutations,
  2025-03-05). Permutations are the product of a block's state value counts; the community
  wiki (wiki.bedrock.dev/blocks/block-permutations) adds a hard per-BLOCK cap of 65,536
  (excess states dropped with a content-log error) — community source, not Microsoft.
  Colour and rotation do not have to be separate states: one integer "variant" state can
  enumerate exactly the (colour, rotation) pairs a set uses, with `minecraft:transformation`
  per permutation ("rotation in increments of 90 degrees", plus `translation` and `scale`,
  format 1.19.80+) and `minecraft:material_instances` per permutation for the swatch.
- **Per set the count is small** (`block-route-per-set.ts`, on the two cached full
  manifests): 71043 needs **659** permutations (309 parts, 42 colours, 24 aligned rotations;
  2,197 aligned placements), 10307 **1,632** (259 parts, 31 colours; 13,530 aligned). Baking
  the origin's 1/16-block offset into the variant via `translation` raises those to 1,802 and
  10,403. From the census, the median set's upper bound min(aligned, parts x colours x 24) is
  107 (p90 681, max 13,530). The corpus-wide 208,074 / 1.6 M figures of the first pass are
  what a single pack of every set would declare, and nothing proposes that. **The cap is not
  the blocker.**
- **What blocks cannot do is unchanged**: the 30x30x30 px bound ("Your block is limited to
  30x30x30 pixels in size … at least 1 pixel … within the 16x16x16 block unit",
  wiki.bedrock.dev/blocks/block-components) is 100 LDU at minifig scale and excludes 13 % of
  corpus placements (89.6 % / 89.5 % of 71043 / 10307 fit); 33.1 % of corpus placements are
  not axis-aligned (71043: 63.2 %, 10307: 46.7 %; per set the aligned share is median 82 %,
  p10 11 %, and only 2,829 sets are 100 % aligned). Those would stay on the entity path.
- **The decisive number is block-cell occupancy, which the first pass never measured.** A
  block cell holds one block. At minifig scale (1 block = 53.33 LDU = 2.67 studs) the
  placements of 71043 fall into 1,903 cells at **3.14 per cell, max 22, and only 9.8 % of
  placements are alone in theirs**; restricted to the aligned-and-fitting subset it is still
  3.01 per cell (11 % alone). 10307: 2.90 per cell, 9.9 % alone (aligned-and-fitting 2.37,
  16.2 %). Halving the model (1 block = 106.67 LDU, so 98 % of parts fit the bound) makes it
  10.6 per cell with 1.2 % alone; doubling it (26.67 LDU, only 71 % fit) still leaves 1.37 per
  cell with 52 % alone. LEGO parts sit 8-20 LDU apart; a block cell is 53. **No scale exists
  at which most placements get a cell of their own**, so "one part = one block" cannot
  represent a set, and cutting a cell's worth of parts into one block is the
  `buildings=blocks` voxel path already measured at 1.01-1.07x — per-set geometry again, no
  library. Measured on two sets (the two largest); the density is a property of LEGO
  geometry, not of set size, but the median set is unmeasured.
- **Entities per placement** are closed above (40 kB Actor, 2,000 double frame time). One
  entity drawing many library geometries through many render controllers is not a
  workaround either: a render controller has no per-controller transform and animations
  address bones BY NAME, so two placements of the same part cannot be posed apart. Not
  device-tested; it fails on the format, not on a measurement.
- **And the library is the ceiling.** Its cuboids are definition-side memory (~3.08 kB each,
  §1 of the instancing section — measured on entity geometry; that block geometry costs the
  same is an ASSUMPTION, the format and loader are shared but it was not measured). A 130k
  library is half the device's add-on budget before a set is placed; a 260k one is all of it.
  The entity route ships a median set for **3,625 cuboids** before culling
  (`analysis.json`, `per_set_placed_cuboids`), 71043 for 48,093: the resident library is
  36-72x the median set's device memory and 2.7-5.4x the castle's, and it would still need a
  consumer that does not exist. What a library saves is bytes over the wire and the
  import-a-pack-per-set UX (a pack can only be installed by importing an `.mcaddon` and is
  invisible to worlds until an app restart, "Device facts" above); what it costs is memory,
  which is the scarce thing.

### Verdict

The first pass's headline was the wrong measurement and its "2.06x" should not be quoted
as the reason: **a 7,563-part library fits the ceiling and fully covers 70.8 % of sets, and a
hybrid needs far less** (§2, §3). The proposal still does not ship because nothing on the
device can draw a resident part per placement: entities are the measured NO-GO, and blocks
fail on occupancy (3.1 placements per cell) before the cap (per-world, 659 permutations for
71043) or the bound (13 %) come into it — and a library that fits the ceiling is the
ceiling. Keep the shared BP/RP split (yes), the per-set manifest (yes) and the per-part
levers, which apply to the entity path today: `decomposition: 'best-of'` (-7 %), `high` for
the top-168 parts (+1 %), and box UV (-34 % memory per cuboid, shipped). Re-open only if
Bedrock ships per-placement geometry instancing (a geometry reference inside a geometry, or
a per-render-controller transform) or a multi-block cell.

### Not verified here

- Block-geometry definition memory per cuboid (assumed equal to entity geometry's 3.08 kB).
- Cross-pack geometry resolution and the per-world permutation warning on the Pixel (docs only).
- The median set's cell occupancy (two manifests measured; the census has no positions).
- `best-of` compile time at ultra on a full set, and its effect on `mergeAlignedCuboids`
  downstream (the per-part count is measured; the per-pack count after merging is not).
- The 1.76 % of placements whose ids resolve nowhere: absent from every architecture alike.

### The decomposition saving is a per-PACK number, and it depends on the grain

`best-of` (five extra axis orders plus a largest-box-first pass, same cells
tiled) measured **-7.4 % per PART**. That is not the number that reaches the
device: `mergeAlignedCuboids` runs over the whole model afterwards and absorbs
same-colour face-adjacent boxes across part boundaries, so a per-part win can
hand it a worse arrangement. Measured per pack with
`scripts/decomposition-pack-ab.ts` over the three golden models:

| quality | greedy | best-of | | per set |
|---|---:|---:|---:|---|
| balanced (4 LDU) | 10,828 | 10,746 | **-0.8 %** | -6.8 % / -2.3 % / **+2.0 %** |
| high (2 LDU) | 18,128 | 17,150 | **-5.4 %** | -5.3 % / -6.4 % / -4.3 %, and 7140 loses a mesh |

At a coarse grain the merge has already taken most of what `best-of` would win,
and 10300 comes out worse. So the compiler's default follows the MICROCELL —
`best-of` at 2 LDU and finer, `greedy` at 4 LDU — and an explicit
`decomposition` option overrides both. Nothing about the geometry changes
either way; only the cuboid count does.

## Device round on world 919 (2026-09-19): scale culling, collider clear, box UV cohabitation

Pixel 8 Pro, Bedrock 1.26.51, a fresh flat world with every add-on deleted
first; three packs (71043 ultra 49,833 cuboids, 76286 ultra 18,501, 76435
balanced 9,011 = 77,345 active). Evidence `output/device-919/` (REPORT.md,
HANDOFF.md, shots/, perf/).

- **Culling at scale — fixed.** With the origin pushed out of the frustum
  (pitch −40° to −45°, 74 blocks back) the hull renders in full at 100, 200,
  300 and 400 %, and at 400 % turned 30° off-axis with the fine-turn — the
  case the ender-dragon-style radius box was at risk on. No diagonal pad
  needed.
- **Collider clear — fixed.** 76435 cycled 100→150→200→300→400→25→50→75→100
  at a fixed origin; `/testforblock` reads the door gap as Air and the wall as
  `craftmatic:collider` identically before and after — no merged walls. A
  400 % place reports "100 % · done" 3.6–7.5 s after the confirm tap.
- **Three different packs together, box UV**: nativePss 1,029,199 kB, GL
  mtrack 709,736 kB, totalPss 2,108,722 kB, median frame 33.3 ms = 30 fps at
  77k active cuboids — consistent with "~150k visible hold 30". An extra
  Actor of the 49,833-cuboid castle costs ≈ 2.7 MB (1,029,199 → 1,028,447 →
  1,034,615 kB over +2), the definition-side share again.
- `DEVICE_CUBOID_BUDGET` stays at 260,000: the stacking run that would place
  the box-UV ceiling (288k–394k) needs ~10 distinct Ultra packs and was not
  repeated.
- Traps: `/testforblock` at a known local offset beats joystick walking for a
  collider test; the wand menu's scroll position resets to the top after
  EVERY tap; screenshot coordinates are ×1.1226 to native (2244x1008); the
  Play screen's LAN-world tile appears and disappears with the host's
  broadcast and shifts every local tile one slot — read the label before each
  tap (an agent joined the wrong world this round).

## Five cost proposals measured (2026-09-19, evening)

Five proposals to cut device cost were put forward together; four were settled
against the shipped compiler output (harnesses `scripts/_probe-geo-audit.ts`,
`scripts/_probe-hull-lod.ts`; evidence `output/_probe-q-2026-09-19/`), the fifth
is the device ceiling run tracked in `TASKS-BEDROCK-ADDON.md`. Numbers are the
three golden packs as shipped (71043 ultra 48,093 shell cuboids, 76286 ultra
16,565, 76435 balanced 7,521) plus 71043 rebuilt at balanced (15,654).

| proposal | verdict | the number |
|---|---|---|
| 1. boolean boundary pass (merge flush cuboids, cull interior faces; claimed -30 to -55 %) | **not real** | same-colour merge re-run on the shipped set removes 0.00-0.03 %; a colour-blind merge 0.37-1.40 % and is forbidden by box UV; hidden faces are 8.5-18.1 % of all faces, and omitting them needs per-face UV, which costs back the 1.05 kB/cuboid box UV saved: net about +43 % memory |
| 2. LOD hull swapped by `query.distance_from_camera` (claimed hull 3-5k cuboids, -80 % drawn) | **real as an fps lever**, not a memory one | per-colour 1-block hull = 1,946 / 456 / 710 cuboids (+4.0 % of the three packs, 1.2 % of the budget); mechanism documented; expected about 2x frame rate with one set near and two far (77,345 to ~49,000 drawn cuboids on the measured frame curve) |
| 3. spawn/despawn proxies so only nearby sets exist as actors (claimed 50 sets per world) | **not real** | memory is definition-side: a second 49,833-cuboid Actor costs about 2.7 MB against ~100 MB of definitions per such pack, and every activated pack's definitions stay resident whether or not an entity exists; entities in non-ticking chunks are already neither simulated nor drawn; killing entities leaks (142 MB after 6,000) |
| 4. macro-actor decomposition (~40-50k cuboids per actor) | **already shipped** | one shell actor per set (48,093 cuboids for 71043); the other 4-11 entities are figures, seats and door leaves the game needs as actors (3.5-16.5 % of cuboids); 1,024 cubes per geometry is a renderer-safety partition, not an actor split, and Bedrock documents no per-geometry cap |
| 5. measure the box-UV ceiling by stacking packs on world 919 | **accurate; running** | the 260,000 budget came from the six-face-UV OOM; box UV saves 34 % per cuboid so the expected crossing is 288k-394k |

### 1. Hidden faces and merging: what is actually left

`cullHiddenCuboids` (`ldraw-entity-compiler.ts`) is a sampled-ring test at
`min(4, microcellLdu)` LDU: a cuboid is culled when every sample in the one-cell
ring around its AABB is occupied by an aligned OPAQUE cuboid of ANY colour, so
there is no cross-colour or cross-part blind spot. Studs are appended after the
cull and the merge and are never culled. **What it did have was a silent bailout**:
`nx*ny*nz > 40,000,000` returned an empty set, which fires on 71043 at every
quality (1511x1449x1760 LDU = 61.3 M cells at 4 LDU), so the culler had never
run on the largest golden model. Re-run at coarser cells on the shipped set: 6 LDU
culls 219 (0.46 %), 8 LDU 262 (0.54 %), 12 LDU 338 (0.70 %); 16 LDU (3 studs)
culls visible material. Fixed by coarsening to the smallest cell that fits the
budget, bounded at 12 LDU, with the choice in the diagnostics: measured −0.33 % on 71043 ultra (165 culled,
the compiler culls before studs and merging, so less than the probe): hygiene rather than strategy.

Faces: only axis-aligned cubes can have a coplanar neighbour, and rotated-bone
cubes are 66-72 % of the castle. Hidden faces are 29.8 / 28.1 / 34.0 / 28.8 %
of axis-aligned faces and **8.5 / 8.8 / 11.7 / 18.1 % of ALL faces** (71043 ultra
/ 71043 balanced / 76286 / 76435); adding rotated cubes' AABBs as occluders moves
that at most 0.7 points. Cubes fully enclosed on six faces but shipped: 14 / 17 /
0 / 3. Cubes strictly inside one larger cube: 211 / 225 / 220 / 153 (0.4-2.0 %,
part interiors, not studs). Every cube-level lever together is at most ~1.1 %.

Omitting a face needs the per-face UV object form (schema `minecraft:geometry`
1.21.0: "Omitting a face will cause that face to not get drawn"). Emitted bytes
for 71043 ultra: box UV 3,409 kB, six-face 13,930 kB, per-face with hidden faces
omitted 13,038 kB. Bytes are not memory (pretty vs minified: 0.4 %), so the
decisive figure is the device one: box UV saves 1.05 kB of the 3.08 kB per
cuboid; per-face UV pays it back, and the omitted 0.51 faces per cube save at
most ~0.17 kB even crediting the whole remaining 2.03 kB to face data. Break-even
needs at least 52 % of faces hidden; the ceiling is 8.5-18.1 %. The one place
omission could matter is GL mtrack (709 MB at 77k active = 9.2 kB/cuboid of GPU
memory, at most 8.5 % = ~60 MB): unmeasured, and not the nativePss OOM ceiling
either way.

### 2. LOD hull: what it is and what it must prove on the device

Mechanism (documented): a render controller's `geometry` accepts a Molang
expression returning one resource. Mojang's own example is
`"geometry": "query.is_sheared ? geometry.sheared : geometry.woolly"`
(bedrock.dev Molang, doc build 1.26.50.4), and `arrays.geometries` with
`"geometry": "Array.geos[expr]"`, `index = max(0, expr) % size`, is in the Learn
schema `render_controller.v1.8.0` (sheep example). One geometry per controller;
there is no "draw nothing", so the full-detail controllers switch to a shared
EMPTY geometry at distance and the hull controllers do the inverse. Bedrock has
no LOD feature of its own (`conditional_bandwidth_optimization` is packet
throttling; `visible_bounds_*` is a frustum box). `query.distance_from_camera`
("distance of the root of this entity from the camera", Learn 2026-01-08) has
UNDOCUMENTED units and undocumented validity inside a render controller; it
carries neither the client-only nor the server-only tag.

Hull sizes on the block cell (surface voxels, greedy-merged): 1-block
single-colour 573 / 185 / 215 (1.2 / 1.1 / 2.9 %), per-colour 1,946 / 456 / 710
(4.0 / 2.8 / 9.4 %), 2-block per-colour 756 / 242 / 282. Per-colour is the
default because box UV binds one colour per geometry; a single hull geometry
would draw the castle as one flat colour. The proposal's 3-5k was 5-10x too high:
the castle is 30x29x34 blocks at minifig scale.

Cost/benefit: memory +3,112 cuboids for all three golden packs (+4.0 %, 1.2 % of
the budget, ~6.3 MB) because both geometries stay resident; neither a memory
lever nor a memory cost. fps on the world-919 scene (77,345 active = 33.3 ms
measured): one set near + two far draws ~49,259, which lands on the measured
one-shell datapoint (16.7 ms, 60 fps); all three far draws 3,112. That is an
inference from the measured frame curve, not a device number. Shipped as
`lod: 'hull'` (default `'none'`; nothing changes until the device round passes).
The device must settle: (1) the far view actually shows the hull (the query
resolves in a render controller), (2) near/far frame time against 33.3 ms with
all three placed, (3) the switch distance in blocks (the query's units), and
(4) that ~117 controllers per entity (77 today) do not cost more in draw calls
than the hull saves; the box-UV round left the draw-call effect of controller
count unmeasured.

### 3. Spawn/despawn proxies: why the premise fails

The claim is that with marker blocks spawning the heavy actor only when a player
is near, "only the 2 or 3 sets in the player's vicinity exist in native memory".
Every number in this guide says the opposite: the pack's cost is definition-side
(a second Actor of the 49,833-cuboid castle costs about 2.7 MB against ~100 MB
for its definitions; 93 % of the instancing cost was definition-side),
definitions of every activated pack load with the world whether or not an entity
is summoned, entities outside ticking chunks are already neither simulated nor
drawn (`/testfor` cannot even see them), and actor churn leaks (142 MB not
returned after killing 6,000). A world with 50 large sets activated is 50 packs
of definitions: the cuboid budget is a sum over ACTIVATED packs, not over
summoned entities. Nothing to build.

## The buried-cuboid culler had never run on the largest model (2026-09-19)

`cullHiddenCuboids` allocates a dense `Uint8Array` occupancy grid and used to
**return an empty set** whenever `nx·ny·nz` exceeded 40 M cells — silently, with
nothing in the diagnostics. 71043 at ultra needs 61.3 M cells at its 4 LDU
occupancy cell, so the cull had never run on it at ultra OR at balanced.

- Fix: `cullHiddenCuboidsWithinBudget` coarsens the occupancy cell up
  `CULL_CELL_LADDER` = 4, 6, 8, 12 LDU to the finest cell that fits
  `CULL_GRID_CELL_BUDGET` (40 M), and only skips when even 12 LDU does not.
  **The ladder stops at 12 deliberately**: measured on 71043 ultra
  (`scripts/_probe-geo-audit.ts`), 6 LDU culls 219 cuboids (0.46 %), 8 LDU 262,
  12 LDU 338 — and **16 LDU culls visible material** (three exposed studs).
  A coarser occupancy cell is strictly more conservative in the ring test, so
  coarsening cannot over-cull relative to the requested cell; a model that
  already fits keeps its cell and its exact previous result.
- Everything lands in the diagnostics: `hiddenCull { cellLdu,
  requestedCellLdu, gridCells, coarsened, skipped }` per entity, and a skip
  also raises an export warning.
- Measured on 71043 at ultra (`output/_probe-q-2026-09-19/71043-ultra-cullfix.mcaddon`,
  same invocation as `output/device-919/build-71043.log`): the shell's occupancy
  cell coarsens 4 → 6 LDU (18.3 M cells), `hiddenCubesCulled` 0 → **165**, shell
  cuboids **48,093 → 47,936 (−0.33 %)**, pack 49,833 → 49,676, archive 505,416 →
  504,758 bytes. The net is under the probe's 0.46 % because the probe counted on
  the SHIPPED cube set (studs included, after the merge) while the compiler culls
  before studs and before `mergeAlignedCuboids`.
- Regression tests: `test/ldraw-entity-compiler.test.ts` (fits-keeps-its-cell,
  forced coarsening still culls the enclosed cube, skip only past 12 LDU, and
  the diagnostics field).

## Opt-in per-colour LOD hull, switched by camera distance (2026-09-19)

`engine/bedrock-lod-hull.ts` + `lod: 'none' | 'hull'` / `lodDistance` on
`buildPlayableAddon` (threaded through `runSchemPipeline`; CLI
`--lod=hull [--lod-distance=N]`). **Default `none`, and nothing shipped changes
until a device round settles the mechanism** — the UI does not offer it yet.

- **It cannot save memory, and must not be sold as if it could.** Add-on cost is
  DEFINITION-side (`DEVICE_CUBOID_BUDGET`), so both geometries stay resident
  whatever the camera does: the hull is *extra* cuboids and is counted in
  `pack.cuboids` / `pack.lodCuboids`. What it can buy is draw and vertex work at
  distance, and that is exactly what is not yet measured.
- **Per colour, not one colour.** Box UV means one geometry carries one colour,
  so keeping the model's colours at distance means one hull geometry per colour.
  Measured at a 1-block cell: 71043 ultra 1,944 cuboids over 39 colours (4.1 %
  of the shell), 76286 492 over 18 (3.0 %), 76435 724 over 29 (9.6 %). A
  single-colour hull is ~3x cheaper (the probe measured 573/185/215) and renders
  the set as one flat blob — a regression, not an LOD. Each hull geometry binds
  the colour's EXISTING 16x16 swatch, so no new textures.
- **Built from the FINAL emitted cube list**, i.e. from the geometry document
  itself (after cull, merge and studs): every cube reduced to its world AABB
  (bone-chain and per-cube rotations applied), voxelised on the block cell,
  reduced to surface voxels (a solid cell with an empty 6-neighbour) and
  greedy-merged. The rasteriser is HALF-OPEN on the max face — treating it as
  closed makes a 1x1x1 block fill 2x2x2 and one colour's hull paints over its
  neighbour's skin (the throwaway probe had that inflation, which is why its
  71043 number was 1,946 and the shipped one is 1,944).
- **The switch is the documented `arrays.geometries` mechanism**: every
  controller gets `arrays.geometries {"Array.g": ["Geometry.mesh_N",
  "Geometry.empty"]}` and `"geometry": "Array.g[query.distance_from_camera <op> D]"`
  — `>` for the full-detail controllers (far → empty), `<=` for the hull ones.
  Index is `max(0, expr) % size`, so a boolean picks element 0 or 1. One shared
  empty geometry (a single bone, NO cubes — the format accepts that) is declared
  once per pack and bound as `empty` in each LOD client entity. Doc URLs are
  cited in `meshControllers`.
- **`query.distance_from_camera`'s UNIT IS UNDOCUMENTED**, and so is whether the
  query is evaluated inside a render controller's `geometry` field at all
  (Mojang's example there is `query.is_sheared`). That is stated in the code, in
  the export warning and in the `lod.note` of `craftmatic-diagnostics.json`.
  **Device round pending**: `output/device-919/lod/packs.md` has the three packs
  (71043/76286/76435, `_mcaddon_check.py` 3/3), their uuids — unchanged, keyed on
  the model; the **version** bumps from the build clock, `[2, 691, …]` vs the
  device's `[2, 690, …]`, which is what makes the re-import activatable — and the
  exact three measurements: (1) does the far view show the hull, (2) frame time
  near vs far against the 33.3 ms / 77k-cuboid world-919 baseline, (3) the switch
  distance in blocks, which calibrates the query's unit. If (1) shows no change
  at any distance, the approach is dead and the option should be removed rather
  than tuned.
- Figures are never hulled (already clamped to a few hundred cuboids, and the
  player stands beside them); the BlockGrid voxel fallback and the wand ghost are
  not hulled either.
- Tests: `test/bedrock-lod-hull.test.ts` — the greedy over a 3x3x3 solid (26
  surface cells in exactly 6 boxes), per-colour grouping with a buried cell,
  cell-size scaling, the empty geometry, and through a real pack: default `none`
  leaves the controllers/geometry/diagnostics exactly as they were, `hull` adds
  the file, declares one empty geometry, inverts the index expression, and the
  pack's cuboid budget counts the hull.

### The box-UV ceiling run: 487,856 cuboids survived, no crash found (2026-09-19)

`output/device-919/ceiling/CEILING.md`, `packs.md`. 14 more distinct Ultra packs
(10278, 10297, 75827, 10307, 10255, 71040, 10305, 10256, 10276, 10294, 10272,
21058, 10318, 42115; 10,109-54,849 cuboids each) were activated in world 919 on
top of the three installed ones, in eight steps, with three sets placed
throughout and nothing from the new packs placed:

| step | packs | cuboids | nativePss | totalPss | GL mtrack | median frame |
|---|---:|---:|---:|---:|---:|---:|
| 0 | 3 | 77,345 | 969 MB | 1.76 GB | 415 MB | 16.68 ms |
| 2 | 9 | 246,385 | 1.31 GB | 2.26 GB | 405 MB | 16.68 ms |
| 3 | 10 | 283,319 | 1.60 GB | 2.37 GB | 400 MB | 16.68 ms |
| 5 | 12 | 374,978 | 1.86 GB | 2.58 GB | 387 MB | 16.69 ms |
| 8 | 17 | **487,856** | **2.21 GB** | **2.99 GB** | 392 MB | 16.73 ms |

- No bad_alloc, no low-memory kill, no ANR at any step; 60 fps throughout
  (the new packs' entities were never summoned, so this is the DEFINITION
  side only). nativePss slope 2.4-2.7 kB per cuboid: the on-device
  confirmation of the box-UV A/B. GL mtrack did not move (nothing new drawn).
- The run stopped for lack of prepared packs, not device stress, so the true
  box-UV ceiling is ABOVE 487,856 and unmeasured. `DEVICE_CUBOID_BUDGET` is now
  **480,000**, the highest observed survival, and the warning text says so
  ("past the highest sum measured to survive", not "likely to crash").
- The old six-face-UV crash (bad_alloc at 281k, 1.58 GB native) is therefore
  not a native-heap total limit either: 2.21 GB of box-UV definitions load.
  What it was is unknown; do not quote 260k for anything any more.
- Drawn cuboids remain a separate limit (~50-100k visible hold 60 fps,
  ~150k hold 30); the budget expresses resident definitions only.
- **The four favourites over the `standard` tier's 60,000 (audit A-19, 2026-11-15)** are within this budget:
  10261 88,949 (18.5 %), 10303 87,906, 76417 68,904, 76269 60,491 resident cuboids (favourites sweep `4da29033`).
  The shell is most of each (74,650 / 70,629 / 57,672 / 46,668) and is already COARSENED by the grain planner, which
  asks 217,068 / 143,911 / 131,338 / 110,578 cuboids at 2 LDU and ships at fidelity 0.907 / 0.927 / 0.956 /
  0.948 (0.932 / 0.942 / 0.964 / 0.957 at 2 LDU), so any further cut is a fidelity loss; the rest is figures
  (7,289 / 4,964 / 7,625 / 13,503), ride cars (6,194 / 6,708 / 3,288 / -) and doors. Not reduced: the 60k tier is a
  "~8 such packs at once" planning number, not a measured limit.
- **Milano 76286-v2 (mast fix): PASS at 100 %** — the v2 ship rests its gear
  on the ground (`ceiling/shots/milano-v2-100-view.jpg`); 400 % not tested.
- Traps: **`adb push` does not truncate a shorter target** — reverting a 137-line
  `world_*_packs.json` to 18 lines left the old tail after the new `]`; run
  `adb shell "echo -n '' > <path>"` before pushing a shorter file. A cosmetic
  dark overlay stuck to one screen position appeared after the Milano version
  swap and survived Save & Quit; not investigated. The 14 new packs remain
  installed on the phone, active in no world.

### The LOD hull shipped broken for two days (user report 2026-09-21)

A user placed 10303 and called the result "horrendous… even up close", with
surfaces that "jitter between different colors in a seizure-inducing spasm".
Both causes were in the LOD, and both are the kind that a host test cannot see.

**`query.distance_from_camera` measures to the entity ROOT, and a shell's root
is not inside the model.** `originAboveModel` spawns the actor
`ceil(height)+1` blocks ABOVE the build, with the geometry hanging below it, so
for 10303 the root sits 45 blocks over the ground track. Measured on the
shipped hull: **68.7 % of the skin (2,190 of 3,189 cells) was already past the
32-block threshold**, so any ground-level camera saw the hull at ANY distance —
the user's point-blank screenshot is a blob. A bare distance constant cannot be
right across a minifig and a 44-block tower: the switch is now
`lodDistance + the entity's reach from its root` (`buildLodHull` returns
`extentBlocks`/`radiusBlocks`, rotation-aware), which guarantees the camera is
at least `lodDistance` from every cube. The default rose 32 -> 96: at Bedrock's
70 degree FOV on the Pixel's 1344-px screen a block covers 960/D px, so at 32 a
brick face was 11 px in plain sight, and at 96 it is 3.75 px. 10303 switches at
146.3. Diagnostics now report `radiusBlocks` and `switchDistance` per entity.

**A per-colour hull must give each cell ONE owner.** The rasteriser ran each
colour's mask independently, so a skin cell touched by several colours got a
full-cell cube from each — **1,523 of 3,189 cells carried 2 to 9 cubes**, since
a block is 53 LDU and a brick 20. Coplanar faces of different colours are the
diagonal hatching, and which one wins flips with camera motion: that is the
"seizure" flicker. A cell now belongs to the colour with the most clipped cube
volume in it, ties to the earlier draw order. Every cell is single-claimant and
the hull got CHEAPER: 1,143 -> 753 cuboids, 28 -> 22 colour geometries.

Consequence worth weighing: for a large set the hull now draws only past ~146
blocks, and entities have been seen drawn at 128 on the Pixel, so it may never
appear while still costing ~753 resident cuboids. `lod: 'none'` is the switch if
a pack should not pay for it.

### LOD hull verified on the Pixel; default ON at the pipeline (2026-09-19, night)

`output/device-919/lod/LOD-RESULT.md`, `shots/`. The three LOD packs (same uuids,
version bumped) replaced the installed ones in world 919:

- **The query resolves in a render controller's `geometry` field and its unit
  is blocks.** Camera walked out from the Hogwarts/Great Hall origin in 4-block
  steps with `/camera … free`: full detail through 26 blocks, the flat
  per-colour hull from 28 blocks, hull at every distance to 128. The default
  `lodDistance` 32 measures 26-28 because the query reads from the entity root
  and the camera sits ahead of the player; left at 32.
- **Frame time**: near (~12 blocks, full detail) median 16.68 ms but mean 21.25
  and p90 33.37 ms; far (~92 blocks, all hulls) median/mean/p90 all ~16.7 ms.
  In this scene the hull removes the spikes rather than moving the median (the
  three placed sets were already under the 60 fps band); the "2x in a
  multi-set world" figure remains an inference from the frame curve. Memory did
  not move with distance (975 vs 961 MB nativePss): a render-cost lever only.
- Content log: zero errors or warnings with the LOD packs loaded.
- Consequence: `runSchemPipeline` and `_playable_ref.ts` now default to
  `lod: 'hull'`; `buildPlayableAddon` itself keeps `none` as its default so the
  bare-form unit tests and golden packs stay pinned, and `--lod=none` ships the
  pre-LOD bytes. The client entity declares one `empty` geometry with no
  controller of its own. Not exposed in the UI (a per-export toggle is a
  memory-for-frame-time trade of +3-10 % cuboids per entity).

### Device round 2026-09-20: LOD on five sets, chalet collision height, Milano at 400 % (evidence `output/device-919/round-2026-09-20/REPORT.md`)

- **LOD on a five-set row** (Milano, Hogwarts, Great Hall, Titanic 10294,
  Colosseum 10276; 179k non-LOD / 185k LOD active cuboids): hull confirmed
  at distance on a second scene, nativePss unchanged by distance (definition-
  side again), and every perf row 16.7 ms median. That is NOT a null result
  for LOD: the sets landed 66–108 blocks apart, so no camera position had more
  than one full-detail set in range. The 09-19 spike (mean 21.25 / p90 33.37
  ms) needed three full-detail sets inside 32 blocks; that crowded A/B is
  still unrepeated. Taj Mahal was dropped: duplicate wands in the hotbar made
  its slot unidentifiable — grant each wand fresh via `/function` before use.
- **Chalet figures, `collision_box.height` 1.8 vs 0.95** (`--figure-collision-
  height`, 910004, fresh flat world, ~6 min dwell each): 0 of 7 moved at 1.8,
  **1 of 7 at 0.95**. A real but weak signal; six stay stuck, so a global cut
  is not the mechanism. Next: per-figure height from the interior clearance.
- **Milano 76286-v2 at 400 %: FAIL** — the gear hangs with a visible gap
  (`shots/186-milano400-under.jpg`). The grounding held at 100 % only. Root
  cause found and fixed offline the same day (next subsection); evidence and
  the device procedure in `GROUNDING.md`.
- Traps: `/camera` far from loaded chunks fails silently and renders black
  silhouettes (teleport the player instead); the transport dropped before
  nearly every wand-menu tap this round.

### Crowded LOD follow-up (2026-09-20; evidence `output/corpus-improvements-2026-09-20/device/REPORT.md`)

The crowded distance transition was measured with one Hogwarts 71043, one Milano
76286 and one Great Hall 76435 main actor in the same isolated scene. All three
roots were 20–25 blocks from the near camera: **71,884 full-detail cuboids**
gave 16.72 ms median / 24.74 mean / 33.40 p90 over 62 frames. The identical
actors from an 80-block camera drew **3,160 hull cuboids** and held 16.67 /
16.67 / 16.74 ms. Active definitions were 80,210 cuboids in both views;
nativePss was 426 vs 416 MB and GL mtrack 362.5 vs 361.8 MB. This is **not a
controlled LOD performance A/B**: distance changes screen coverage, and 62
frames is a short sample. Keep the same-camera full-versus-hull gate open;
do not attribute the observed frame-time difference to LOD alone or infer a
memory effect. The chalet repeat was aborted before world load
after repeated wireless-ADB chat-input drops, so the previous 0/7 vs 1/7 result
remains the only evidence. Both worlds' pack JSON was restored and SHA-256
verified; the app was returned to its starting Play screen.

For the controlled repeat, no production feature is missing: export the same
source/label/options twice with `--lod=hull --lod-distance=1024` (full at the
fixed near camera) and `--lod=hull --lod-distance=1` (hull at that same camera).
Both packs retain the same full and hull geometry, so residency is held fixed.
`test/bedrock-lod-hull.test.ts` checks equal geometry, entities, scripts, pack
cuboid counts and UUIDs; controller thresholds are the intended difference.
Select the correct generated pack version explicitly and verify its diagnostics
after each switch. Use identical actor positions/camera, warm up, then collect
longer alternating full/hull samples (e.g. ≥30 seconds each, several repeats).
Record thermal/load conditions and actor counts; restore exact original pack
JSON afterward. This fixture test prepares the experiment, not a device pass.

### The wand's size factor multiplied a constant lift (fixed 2026-09-20; device PASS at 100/200/400 %)

Evidence: `output/device-919/round-2026-09-20/GROUNDING.md`; the device check
`GROUNDING-RESULT.md` — `76286-v3` placed at one pin at 100, 200 and 400 %,
gear tips on the grass in all three shots (`shots/g-100-under.jpg`,
`g-200-under.jpg`, `under-400-approach.jpg`, pixel-sampled leg-to-grass with no
sky between), and the 100 % ghost now starts at ground level.

Every actor coordinate a pack ships is scaled about the pin by the wand's size
factor (`worldPoint`: `anchor + p × f`), so each one has to be a measurement
INSIDE the model — a height above the model's own floor plane, which is the
same `anchor.y` the structure tiles, the collider grid and the ghost stand on.
The component actor's Y defaulted to a **constant 1 block**, which is not such
a height, so `f` multiplied it and the model floated `f` blocks over the pin:
1 at 100 %, **4 at 400 %**. Only an aircraft shows it — `kind === 'plane'`
ships `has_gravity: false` with hover movement/navigation, so nothing pulls it
back down; a car or a boat falls the difference away. The default applied
exactly when the component covers the whole source model (`schem-pipeline.ts`
pushes it with no x/y/z), i.e. every vehicle-only export.

Fix: one helper, `componentSpawnPoint` (`engine/playable-addon.ts`), used by
the actor, the extras' `primaryPos`, the preview points and the ghost, with
Y defaulting to **0** — the model's own floor. A component inside a larger
scene keeps the floor height the pipeline gives it, which IS a real height in
the model and scales correctly. Measured on the built packs (actor Y +
geometry floor, both × f): 76286 goes from `0.25/0.5/0.75/1/1.5/2/3/4` blocks
over the pin at 25…400 % to **0 at every step**. The same +1 shifted the ghost
preview up a block and pushed its top row out of the scene bounds
(`sceneOccupancy` marks at `c.y + y`): the Milano's ghost was 1..13 blocks and
is now 0..13.

What was NOT wrong, each re-checked rather than assumed: the render frame
already grounds a model on its lowest cuboid (`floorY = all.min[1]`, so the
shipped `.geo.json` has `minY = 0`); the building shell's origin lift cancels
because the geometry is authored `−lift` and the actor spawned `+lift`, both
scaled; the collider grid grows up from the pin (`wy0 = (y + lo/16) × f`);
`minecraft:scale` pivots on the entity origin; and `modelScale` rescales the
cell and the units-per-LDU together, so `modelScale × f` still multiplies a
zero. Guarded by `test/bedrock-placement-grounding.test.ts` (6 tests through
the serialized runtime; 3 fail on the pre-fix code, 3 pin the halves that were
already right).

### 21060 access measurement (2026-09-21, offline only)

The selected `DbixConvV3/21060.ldr` has no recognized semantic door leaves.
At export scale 4× its collider archive contains 30,084 occupied cells in a
108×40×55 footprint. The corrected supported-two-high-cell traversal reaches
1,768 cells from the exterior, including the raised front approach at
`y=5,z=3,x=34…63` and further terraces. Evidence and reproducible reader:
`output/pipeline-2026-09-21/21060-access/{analyze.ts,result.json}`.
An earlier palette-decoding error counted every grid cell as solid; discard
that result. This proves a stepped approach exists, not that an interior door
works. Do not advertise “400% working doors” for this source until an actual
opening and interactive-door placement are verified in game. The current
semantic-door recommendation correctly abstains; explicit marked seats still
work independently of door recognition.

### Measured coaster runtime (2026-09-21, acceptance in progress)

`coaster-path.ts` validates explicit sampled routes, rejects oversized or
zero-length segments, and joins only mutually unique compatible endpoints.
`bedrock-coaster.ts` packages an added grey ride cart; it does not replace the
source's LEGO cars. Each cart stores the model origin, rotation, size and route
index through the normal placement lifecycle. Movement preserves distance on
failed teleports or unloaded chunks, stops without a rider, and restores its
saved progress after script reload. Undo/re-place removes the cart.

**Device-proved on 10303 (2026-09-21):** the cart spawned, climbed the measured
track from y 66 to y 100 on a build spanning y 63-107, dwelled at the far end
and retraced it, carried its rider 377 s unbroken, logged zero Actor/Molang/
Scripting errors across the session, and Undo removed both cart and shell. Two
things that run did NOT establish: whether the cart MODEL pitches and rolls
through the loop (the chase camera clips inside the shell and an unmounted cart
does not move, so there is no side-on view), and the touch "interact to ride"
path — on a dense set the cart sits inside the shell with no reachable prompt,
so boarding used `/ride`. Both are open items in `TASKS-BEDROCK-ADDON.md`.

Closed paths circulate; open paths pause and reverse at their actual ends.
Boarding has a two-second delay and sneak dismounts. Cart geometry, collision
and seat scale with both export scale and wand size. Parallel-transport track
frames animate cart pitch and roll, including inverted loops. The nine-cuboid
cart uses the measured 60-LDU wheel gauge and rail-top contact datum. This does
not promise upside-down player roll or a physical train
simulation. Rider retention during actual Bedrock movement is a separate
device gate, not established by host-script tests or successful pack import.

#### A `float` actor property needs a FLOAT LITERAL in the JSON (2026-09-21)

Bedrock types an actor property's `default`/`range` numbers by their **literal
form**, not by the declared `type`. `JSON.stringify(0)` writes `0`, and the game
then rejects the property:

```
[Actor][error]-… craftmatic:coaster_qa_coaster_cart | minecraft:entity | description |
  Error loading property 'craftmatic:track_pitch': 'default' value does not match the specified type 'float'
[Actor][error]-… | Error loading Actor Properties
```

One bad property drops the **whole** property component, so the failure surfaces
far from its cause: the client's `query.property(...)` animation errors on every
frame (`query.property called on an actor without a property component`) and the
server's `Entity.setProperty` throws inside the movement tick, which the ride
runtime catches, warns about and untracks — the cart stops after one step. The
in-game symptom is a generic "Coaster paused" message with no mention of JSON.

`web/src/engine/bedrock-json.ts` wraps such values in `bedrockFloat()` and the
pack serializer restores them as bare `0.0` / `-90.0` literals; `int`, `bool` and
`enum` properties are safe as plain numbers (the creator wand's are). Covered by
a byte-level test on the emitted entity file in `test/bedrock-coaster.test.ts`.

Read the device **content log**, not logcat, for this class of fault: Bedrock
writes nothing about it to logcat. The log lives in
`/sdcard/Android/data/com.mojang.minecraftpe/files/games/com.mojang/logs/`
(newest file by mtime, tens of MB — grep it on-device).

**Gate a device round on `grep -cE '\[Molang\]\[error\]'`.** The three quiet
`[Actor][error]` lines at load are easy to miss; the same defect also produced
**348,797** `query.property called on an actor without a property component`
lines — one distinct message at ~60/s for two hours — and that single number
catches the whole class (dropped property component, typo'd property name,
property queried on the wrong entity). A clean pack reads 0.

#### An entity identifier may not begin with a digit (2026-09-21)

`craftmatic:10303loop_10303_coaster_cart` is refused outright —
`ERROR: Invalid entity identifier …, identifier cannot begin with a number` —
and the entity then does not exist: the wand places the build and reports
`1 entity could not be spawned`, and `/testfor @e[type=…]` is a *syntax* error
rather than "no targets matched". **Most LEGO set stems are numeric**, so this
silently removed the ride cart and marked seats of essentially every set while
shells, figures and previews (which carried a `b_`/`f_`/`p_` prefix) were fine.

Every entity id now goes through `entityId(raw, prefix)` in `playable-addon.ts`.
The rule is also in `scripts/_mcaddon_check.py`, so it fails offline: five
separate inline copies of the same test is how the two newest entities missed
it, and a convention that is not enforced by a gate is not a convention.

Other device facts from that round: **the content log can stop growing while
the app runs** (it died at 34,893,824 bytes and never rotated, so a world load
produced on-screen error toasts and nothing on disk) — force-stop and relaunch
to start a fresh log before trusting a zero count. `input tap`/`input swipe`
are unreliable on Bedrock's UI where `input motionevent DOWN/UP` works; the
chat field drops and reorders characters from `input text`, so type one
character at a time and insert the leading `/` LAST (typing it first opens
command autocomplete, which steals focus). A 16,904-cuboid shell actor is not
drawn at all from ~69 blocks away — stay within ~35 blocks for screenshots.

#### Bedrock culls an actor by its COLLISION BOX, not its visible bounds (2026-09-22)

A device round photographed 10303 in full detail at 60 blocks and **completely
absent** at 70, 86, 100 and 168 — the model popped out of existence. It was not
the LOD, not frustum culling (the shell declares `visible_bounds` of 177 x 189
blocks, so a camera 70 out is well inside it) and not simulation distance (the
player never left the model's own ticking chunks).

It is Bedrock's per-actor render cull, which scales with
`minecraft:collision_box` — and a brick shell declared **0.1 x 0.1**. Three
observations fit `cull = 64 x max(1, box diagonal)` blocks: the 0.1-box shell
stops at ~64, the 0.6 x 1.8 figures were still drawn at 100 and gone by 168, and
the guide's earlier "drawn at 128" was the Milano, not a shell. The 64-per-unit
constant is Java's `shouldRenderAtSqrDistance` rule; Bedrock's counterpart is
undocumented, so treat the fit as measured-not-documented.

Two consequences. The shell's box is now a needle sized for four times the
model's largest dimension, so 10303 draws to 176 blocks instead of 64, and the
size groups scale it (a 25 % placement would otherwise cull at 16). And the LOD
hull is the SAME actor, so it culls at the same distance: a switch past the cull
can never be reached. `planLodSwitch` derives the switch from the entity's own
cull and SKIPS the hull when nothing fits, rather than shipping geometry no
camera can see — for a while 10303 was carrying 760 such cuboids.

#### On 26.51 / 26.52 no actor draws past ~72 blocks, whatever its box (round 2026-09-26a)

Measured on both phones with the needle in place (Pixel 26.51 and Saga 26.52;
render distance 192, simulation distance 8 chunks, Pixel dithering on): the
76417 shell (needle 0.1 x 2.115, 135 blocks by the fit) drawn at 71.4 and gone
at 72.4, a door (0.25 x 2.5, fit 160) 71.3 / 72.3, a vanilla armor stand
70.6 / 71.6, a figure gone by 72; everything near the model gone at 75-140; the
Saga 71.5-73 (`output/device-round-2026-09-26a/pixel/cull_a.png`, `cull_b.png`,
`output/saga-followup-0925/`). The whole model and its actors vanish in the
same step, so this is a distance limit on actors, not the per-box cull the fit
describes; the fit still describes the SMALL end (a 0.1 box shell at ~64).
The two older observations of an actor drawn farther - the Milano at 92-128
(09-19) and figures at 100 (09-21) - were on earlier builds and measured to
the model, not the actor; neither is reproduced.

What follows from it, and what changed:

- **The LOD plan uses the ceiling.** `entityRenderCullBlocks` is
  `min(64 x diagonal, ACTOR_DRAW_CEILING_BLOCKS = 70)` (the lowest measured
  "gone", rounded down). The 76417 shell's needle had planned its hull switch
  near 120 blocks - 50 past the last distance anything draws - so its hull
  cuboids were resident and never drawn. Now the switch can be at most 54
  (70 minus the 16-block margin), which puts a large shell's camera closer
  than the 32 blocks at which the 1-block hull is acceptable, so a large
  shell's hull is DROPPED (the existing rule), and a small model or vehicle
  switches at 54 at the latest. Moving the switch under 72 for a large shell
  would show the hull as a blob at point-blank range, which the earlier round
  rejected.
- **The needle stays.** At 100 % it buys nothing, but it costs nothing (0.1
  wide, above the roof, intercepts no taps), and the size groups scale it with
  the wand. A 200-percent shell was visible at root distance 50.34 and absent
  at 75.82 on Saga; that bracket is not an exact cutoff. The 300/400-percent
  ceiling remains unmeasured (`TODO(cull)` in `bedrock-building-shell.ts`). `actorCullDistance` reports the
  capped value; `actorCullFit` is the fit the needle is sized for.
- **What it means in play.** The pre-partition monolithic shell could disappear
  while independently rooted cars remained. Each actor is culled relative to
  its own root; the local-root shells described above can therefore disappear
  independently. Collider blocks remain invisible terrain. Partitioning can
  keep nearby geometry close to a drawing root; it does not remove the native
  per-actor ceiling. Native acceptance of the new partition remains pending.

#### Every rideable needs its dismount hint (round 2026-09-26a)

While a player rides an entity with `minecraft:rideable`, Bedrock draws the
translation of `action.hint.exit.<namespace>:<name>` under the hotbar - the
full identifier, as vanilla's `action.hint.exit.horse` and third-party packs'
`action.hint.exit.cubecraft:sitting.entity`. A pack whose `.lang` has no such
line shows the raw key: the Saga showed
`action.hint.exit.craftmatic:hogsmeade_76457_seat` on 76457's Bed and 41732's
chairs. `rideableExitHintLines` (`playable-addon.ts`) now writes one line per
rideable the behaviour pack declares, read from the emitted entity files
(seats, beds, the pinball console: "Sneak to stand up"; cars, boats, planes,
coaster cars: "Sneak to get off"), into every language file shipped (today
only `en_US`). `scripts/_mcaddon_check.py` fails a pack whose rideable lacks
the line in any `texts/*.lang`; every pack of round 26a fails it.

#### Bedrock's form renderer deletes a bare `%` (2026-09-22)

The wand's size button rendered `100%` as `100`, and the walk-through reason
lost every sign: "at 100 ;", "reaches 5  of the model's height". Mojang's own
`en_US.lang` escapes a literal percent as `%%` (`options.percent.format=%s%%`),
but nothing here confirms a script FORM honours that escape, and a visible `%%`
would be worse than the loss — so in-game strings spell "percent" while
`craftmatic-diagnostics.json` keeps the measured `%`. A device round can try
`%%` on one string; if it renders, `bedrockInGameText()` is the only change.

#### A same-UUID pack upgrade needs the ACTIVE FOLDER overwritten (2026-09-21)

Deterministic manifest UUIDs make a rebuilt pack upgrade in place — but each
import creates a NEW folder (`Name—`, `Name—(1)`, `Name—(2)`), and Bedrock
resolves a world's pack by UUID to the folder its own store already associates
with it. Editing `world_behavior_packs.json` / `world_resource_packs.json` to
pin the new version is silently reverted on world load; Edit World → Behavior
Packs → "Technical details" kept reporting the OLD version at the original
folder path, and a reload produced fresh `[Actor][error]` lines from the stale
copy — so a passing import and an activated pack proved nothing.

What works: confirm the old and new folders have identical file lists, back up
every file with its SHA256, then copy the new content OVER the active folder
on-device and verify with `md5sum`. Check the version by reading the ACTIVE
folder's `manifest.json`, never the newest folder's.

**Deactivating and re-activating the pack in the UI does NOT clear it** — the
store keeps the uuid pinned to the folder it first saw, and the Available list
exposes no Technical details link, so no folder can be chosen from the UI.
Three more traps found overwriting a pack whose files had been RENAMED:

- `adb push` cannot create a directory under `Android/data` **and still reports
  "1 file pushed"**. Sha256-verify every pushed file; a new `texts/` directory
  silently did not land.
- Push does not truncate, so a file that shrank keeps its old tail. Pad the new
  content to at least the old length (or write it elsewhere and copy on-device).
- `rm` is denied there, so stale files from the previous build cannot be
  removed — and a stale entity definition still loads and re-raises its errors.
  Write the new content into the OLD filenames: Bedrock keys on the
  `identifier` field in the JSON, not on the path.

`/ride @s start_riding @e[type=…,c=1]` boards deterministically and does
exercise a pack's ride runtime (Bedrock selectors use `c=1`, not `limit=1`), and
`/camera @s set minecraft:third_person` works while riding. It is not a
substitute for testing the touch interact path.

Profile extraction must use the mould's rail endpoint/axis, not merely stud or
sleeper origins. In 10303 those frames can differ by 32 LDU, producing false
45-LDU gaps after rotation. A visually closed source model does not authorize
nearest-endpoint shortcuts. Keep unresolved connections explicit until mesh
measurements and route-overlay views agree; current acceptance is recorded in
`TASKS-BEDROCK-ADDON.md`.

`coaster-track.ts` supports ten measured track moulds, including source-embedded
80564 geometry. It requires compatible endpoint tangents, mutual unique joins,
and available render geometry; it never bridges a missing piece. In 10303 the
main 29-fragment course includes all six repaired loop sections. A geometrically
verified opposed vertical 25061 pair is treated as one composite running curve.
Vertical guide-only chains and isolated decorative moulds do not spawn carts.
The tower transfer remains a TODO: the main course shuttles at its real ends,
not a fabricated closed circuit. This mechanism also applies to other sets
using supported moulds; unsupported track shapes remain explicit gaps.

### The set's own cars are the ride, and its own lift closes the circuit (2026-09-22)

The fabricated grey cart is now the fallback, not the ride. Where
`detectCoasterAssemblies` (`coaster-assemblies.ts`, `ab2aebf9`) finds ride cars
on a route, `coasterRoutesFromAssemblies` (`bedrock-coaster.ts`) hands the pack
those cars, their posed riders and the set's lift, and `schem-pipeline.ts` takes
every one of their bricks out of the static shell, so nothing is drawn twice.
The rules are data, never set-specific:

- **Car → entity.** Each car's bricks are re-expressed in a canonical frame
  (`canonicalCoasterCar`: travel +X, up -Y, the running datum at the origin; a
  det -1 Studio frame is made proper by flipping local Z) and compiled with
  `ldrawToRenderRotation('+x')` and `originLdu [0,0,0]`, so the entity origin is
  the point the runtime puts on the track and the car sits its measured
  `originAboveDatum` above the rails. Every root bone is re-parented under
  `track_pitch` → `track_roll` (`wrapTrackBones`), the same pitch/roll bones
  the cart had. **One entity type per distinct car body** (`planCoasterVehicles`
  keys on part+colour+pose of the body bricks); cars with the same body share
  the definition and are instanced per car.
- **Riders ride along.** A car's posed rider is compiled INTO the car as a
  `rider_<k>` rig bone (one variant per distinct rider on that body), selected
  per instance by the `craftmatic:rider` int property and hidden while a player
  has the seat (`craftmatic:occupied` bool; the track animation scales the
  bone to 0). The player's seat is the rider's measured hips joint through the
  compiler's own seated-eye rule (`RIDER_EYE_ABOVE_HIPS_LDU` 55 = torso 44 +
  eye 11, then `SEATED_EYE_HEIGHT_BLOCKS`), so the player sits where the figure
  sat. The rider's figure parts also leave the NPC list (10261's riders sit
  upright in the station and would have wandered off).
- **Heading is authored.** A car's nose keeps its measured heading along the
  route (`cars.heading` ±1); the fabricated cart keeps facing its motion
  (`heading` 0). A shuttle with real cars therefore runs backwards on the
  return leg instead of spinning every car round at the dead end.
- **Platform lift = the route plus the deck.** On an open route with a platform
  lift the runtime path is the route with the deck's own running line
  appended at BOTH terminals: the deck at its parked pose before arc 0 and,
  translated by the measured travel, after the far end (`coasterRuntimeConfig`;
  a lift docked at the `end` terminal reverses the route first, so every lift
  route reads the same way, direction -1 toward the deck). Both docks are
  SNAPPED onto their terminals; 10303's authored pose sits 30.2 LDU above and
  15.2 short of the station terminal, and the deck's 27-LDU tilt rise means the
  travel that meets both terminals is **1,884.9 LDU** (1,857.8 terminal-to-
  terminal, 1,854.6 authored), 22.8 LDU off vertical (0.7°). The physics, the
  brake and the frames need no special case: the train rolls off the course
  onto the deck, brakes to its centre, the platform entity (the deck's 55
  bricks, compiled like a shell at yaw 0) and its counterweight (the strays
  riding the tower guides parallel to the hoist within
  `COUNTERWEIGHT_LATERAL_MAX_LDU`, moving opposite) translate at
  `PLATFORM_SPEED` 2.5 blocks/s carrying the cars, the arc is re-based onto the
  delivered deck (`arc + total - deckLength`) and the train departs down the
  course. The platform returns once the train has cleared the deck; a train
  arriving before it is back holds at the terminal. Holding guarantees are the
  cart's: an unloaded chunk or a refused teleport under the hoist holds
  progress; a removed platform lets the cars proceed; Undo retires everything.
- **Chain lift = the assist, confined.** A measured chain drive sets the
  circuit's direction (the way it climbs) and confines the existing chain assist
  to its arc span (`route.chain`); elsewhere a climb is on momentum down to the
  0.8 floor. No entity is needed. A set with no detected drive keeps the assist
  on every climb, as device-proved.
- **A siding stays parked.** An open route shorter than `PARKED_SIDING_FACTOR`
  (2) train lengths holding a train is display, not a ride: no route is
  emitted for it and its bricks stay in the shell (10261's 480-LDU siding with
  a 394-LDU train).
- **Fallback unchanged.** A route with no detected car keeps the rider-measured
  train and the fabricated cart, byte-for-byte the device-proved behaviour
  (`rideHost` suite, 49 tests unchanged).

Measured on the two sets (`bun --preload <scratch>/preload.ts scripts/_playable_ref.ts`,
the tree's `playable-addon.ts` served patched; the patch is in the report):

| | 10303 Loop Coaster | 10261 Roller Coaster |
|---|---|---|
| Route | open, 8,930.5 LDU + deck ×2 = **181.6 blocks** (1,044 samples) | closed, **244.7 blocks** (1,713 samples) |
| Cars | 3 × `26021` at 2.25 blocks, heading -1, 3 body types (bodies differ), 1 rider each | 3 × `26021c01` at 2.363 blocks, heading +1, 3 types, 1 rider each; 3 more parked on Track 2 |
| Lift | platform: deck 7.06 blocks, travel (-0.43, 35.34, 0.005), 390 cuboids + 2,351-cuboid counterweight | chain over arcs 2.39–31.7 blocks (7 drive parts), direction +1 |
| Station | stop 20.29 (was 13.23 + the 7.06 deck) | stop 219.41 (unchanged) |
| Cuboids | cart 0; vehicles 6,719; pack 57,579 / 14 entities (was 50,765 / 10) | cart 0; vehicles 4,922; pack 54,538 / 12 entities (was 52,750 / 13: three rider NPCs gone) |
| Host cycle (`scratch/sim/sim-lift.ts` on the built pack's own `coaster.js`) | station dwell → deck stop at arc 3.53 → 14 s hoist → delivered at 178.07 → course → station, 1,112 ticks per lap; counterweight 102.5 → 67.2 while the platform 65.8 → 101.1; cars 2.03–2.25 apart; rider kept through the lift | circulates, chain holds 2.5 on the hill, max 7.5 blocks/s, cars 2.14–2.36 apart |

Both packs pass `scripts/_mcaddon_check.py`. `coaster-track.ts` now strips a
leading `<set> - ` from embedded part stems, so the OMR `10261-1.mpd` (parts
named `10261 - 25061.dat`) extracts its track at all.

**Not verified on the device** (host-simulated only): the compiled cars' pitch
and roll SIGN through the loop (the same convention as the cart, itself never
seen side-on), the rider bone actually hiding under `scale: 0.0`, the seat
height inside the tub at 0.3 blocks (the compiler's clamp), and the platform
carrying a player visibly (a rider is retained through the lift on the host).

### Ride polish after the first rides (2026-09-22): speed, wheelbase, track ups, the rider inside the loop, two trains

The user rode both sets ("nearly flawless" / "nearly perfect") and reported
four things; every one was measured on the host before it was touched, in
`bedrock-coaster.ts` only (`output/bedrock-entity-qa/coaster-polish-2026-09-22/
sim-ride.ts` runs a pack's own `coaster.js` and prints the numbers below).

- **"Friction too high" was the sample-spacing ceiling**, not friction: the
  per-tick arc step was clamped to one authored sample (7.5 blocks/s on 10303).
  A tick is now integrated in SUBSTEPS no longer than a sample spacing, each
  sampling the grade where the train is, so the polyline bounds the step and
  the physics bounds the speed (`MAX_SPEED` 12 → 16, `ROLLING` 0.15 → 0.12,
  `DRAG` 0.012 → 0.008). Drops: 10303 peak 8.9 → **16.0**, mean 7.3 → 10.2
  blocks/s; 10261 peak 7.5 → **13.0**, mean 5.7 → 7.7.
- **Cars see-sawed because each pitched on the local tangent.** A car now
  pitches on the CHORD between its wheel contacts (`wheelbase`: 50 LDU on the
  26021 base — the 24869 wheels measured at ±25 on 10303, and the same figure
  from `26021c01.dat` for 10261's composite chassis via `CHASSIS_WHEELBASE_LDU`,
  because a shortcut part exposes no wheel to measure). Adjacent-car pitch
  difference: 10303 worst 66 → 38°, median 7.3 → 2.1°; 10261 worst 55 → 39°,
  over 20° on 11.2 → 6.9 % of car-pair ticks. What is left is real: the loops
  (r ≈ 3.7 blocks; two cars 2.25 apart differ by 35° there) and the
  fragment-join jogs in the extracted polyline (10261 arc 79-81 climbs 1 block
  in 0.5 of run, 64° for one chord length) — those belong to
  `coaster-track.ts`, not to the runtime. Coupling needs no extra constraint:
  cars are already a fixed arc apart, so the chord fix is the coupling.
- **"Rotated wrong at the top of the elevator" was parallel transport.** The
  helical loops have torsion; the minimum-twist frame left the cars 61-84° on
  their side from the first loop onward and delivered them to the top deck
  rolled **−117°** (the sim's hand-off row: roll 0.0 → −117.2 on the delivery
  tick), unwinding only back down through the loops. `coasterTrackUps` twists
  each transported up toward the physical up — gravity's where the track is
  within 60° of upright (LEGO track is never banked), the smoothed curve
  normal when banked further inside a vertical curve tighter than 8 blocks
  with its centre on the car's up side (a loop, never a crest) — at most
  20°/block. 10303's upright twist is now ≤ 20° (in the loop exits) and the
  hand-off is 0.0/0.0; 10261 is unchanged at 0°. A first attempt that used the
  curve normal on ANY vertical bend rolled 10261's dips by 11° from the
  polyline's join noise — the 60° gate is what stops that.
- **The rider left the loop** because a Bedrock seat is a fixed offset in the
  entity's yaw-only frame: inverted, it put the player 1.55 blocks ABOVE the
  rails. The runtime now places the ENTITY where the rider's head belongs
  (seat and 1.25-block eye carried through the car's real pitch and roll, less
  the upright eye) and draws the body back onto the rails through three synced
  float properties `craftmatic:body_x/y/z` on the root `track_pitch` bone's
  `position` (model units, entity frame: X mirrored, −Z forward). Eye at both
  10303 apexes: **−1.57 blocks below the rails** (inside), 0.25 lateral, never
  higher than −0.50 through an inversion. On upright track all three offsets
  are exactly 0, so nothing device-proved moves; on a climb the entity (and
  its hit box) sits behind and below the bricks by the eye's tilt.
  **Not device-verified:** that Bedrock applies an animated root-bone
  `position` in the geometry's own axis convention (the derivation is in
  `coasterRuntime`); if the drawn body sits off the rails in a loop or on the
  vertical drop, that sign is the first suspect.
- **Two trains.** A route with the set's own cars runs `COASTER_TRAINS` = 2:
  the second waits at a block point one train length + 0.5 behind the
  platform (10303 arc 27.5, 10261 arc 211.8 — both inside the level station
  run) and departs once the first is half a lap ahead; a train returning to an
  occupied platform holds there. 10261's second train IS the siding's three
  cars (Track 2, 1.9 blocks from the circuit; they leave the shell). **10303
  has only three cars, so its second train is a second copy of them.** The
  hoist is one per placement (`hoists`, owner = the train on it), so the
  second train waits at the terminal while the platform returns. Host cycle:
  10303 T1 departs t100, T2 t725 (T1 at 50.0 %), then alternately every 741
  ticks; 10261 T2 departs at 50.0 %, then every 795 ticks; never both on the
  platform, never closer than the gap.

Unchanged and still device-proved by construction: riderless running, the
station brake and dwell, the boarding hold, the tap prompt, chunk holds,
refused-teleport holds, Undo retirement and the property ranges (three new
float properties, all clamped). Pre-existing and untouched: the roll bone
snaps where the track passes vertical (the yaw/pitch/roll decomposition has no
yaw there; 256°/block at 10303 arc 95 in both the old and new packs).

### The second-loop swivel and the crawl over the top (2026-09-24)

Device report: "first upside-down swivel fixed but still occurs during second
upside-down loop" (10303) and "all coasters are about 50 % too slow — you
creep to nearly stopped during upside-down loops". Both measured on the host
first, by running each pack's own `coaster.js` (and the new runtime over the
same CONFIG) tick by tick.

**Swivel — two causes, one per stage.** The runtime took the car's yaw from
its NOSE azimuth while "upright" (`up.y >= 0` and horizontal > 0.2) and held
it once inverted. A LEGO loop is a helix, and 10303's second loop enters with
the track also turning sideways, so as the nose steepened its azimuth swung
toward the lateral component: the yaw went 0 → 28 → 69 degrees in the last
ticks before the hold (up to 53 in one tick), was held at 69 through the
loop, and came back on the exit — a **101-degree** swivel of the rider, whose
camera turns with the entity's yaw. The first loop enters square, which is
why the 2026-09-23 hold fixed it and not this one.
- `coasterCarAttitude` (shared by the pack, serialized like
  `sampleCoasterPath`, and the add-on preview) now takes the yaw from the
  heading of the car's AXLE (`nose × up`), which is horizontal through any
  loop and turns only as the track really turns. No hold, no threshold on
  the nose, no memory of which loop it is. Fallback (a car on its side) is
  the script's own last yaw, not `getRotation()`.
- That exposed the second cause: `coasterTrackUps` aimed the up at gravity's
  up until 60 degrees of bank, and gravity projected off a steep, sideways-
  leaning tangent leans with it — 48 degrees off the loop's plane at pitches
  60-77 on the second loop, which still swung the axle yaw 43 degrees. Inside
  a loop-tight vertical curve the up now follows the loop normal from 37
  degrees of pitch (`LOOP_STEEP_LEVEL` 0.8; 0.5 left a 19-degree swing).

Yaw range over each inversion ±3 blocks (host, riderless, three cars):

| 10303 | before | after |
|---|---|---|
| loop 1 (arc 110 → 98) | 0 | 11.9-12.5 (the helix's own lean) |
| loop 2 (arc 74 → 63) | **89-105**, up to 53 in one tick | 8.7-10.0, ≤ 7.6 per tick |

Pinned by `bedrock-coaster.test.ts` ("turns over through BOTH loops…" on the
corpus 10303, a synthetic two-helix course, and the attitude unit test) and
`coaster-preview.test.ts`. The one residual blip is a 5-degree, one-tick jog
at loop 1's apex where the extracted polyline steps sideways at a fragment
join — track data, not the runtime.

**Speed — a ceiling, not gravity.** 10303's drop hit the old 16 blocks/s
ceiling, which discards energy for good, so the train reached its first loop
at 4.6 blocks/s and was carried over the top by the chain assist at 2.5
blocks/s (sqrt(g r) there is 6.2). Everything else was simply real-gravity
slow for toy radii (3.7-block loops). Three changes, `COASTER_PHYSICS`:
- `COASTER_RIDE_PACE` 1.6: every speed × 1.6, every acceleration × 2.56
  (gravity, rolling loss, chain accel, station brake), drag unchanged — the
  same ride, the same energy, played back faster. Dwell ticks unchanged.
  **Superseded 2026-09-25:** 1.6 rode "a touch TOO fast"; the pace is now √2
  (g = 2 g = 19.6) with `MAX_SPEED` = 20 × pace. The reason, the gravity audit
  of every physics model and the host numbers: `docs/physics-architecture.md`.
- `MAX_SPEED` 16 → 32.
- An inversion floor: through an inversion the train keeps
  `INVERSION_MARGIN` (1.3) × sqrt(g r) × sqrt(−up.y), zero at vertical so it
  never kicks. r is `coasterLoopRadius` (median radius over the inverted
  samples, 3.93 blocks on 10303), carried as `route.loopRadius`. On the four
  sets it never binds; it is the guarantee.

Host numbers (mean moving speed, laps include the 5 s station dwell):

| set | max b/s | mean moving b/s | lap s | min speed over a loop top |
|---|---|---|---|---|
| 10303 | 16.0 → 32.0 | 5.78 → 11.75 | 45.2 → 28.9 | 2.51 / 8.26 → 14.6 / 17.0 (sqrt(g r) 9.9) |
| 10261 | 13.1 → 20.9 | 4.39 → 7.08 | 80.3 → 50.4 | no inversion |
| 42703 | 9.6 → 15.3 | 2.98 → 4.84 | 33.5 → 22.1 | no inversion |
| 76417 | 10.1 → 16.2 | 3.40 → 5.56 | 43.6 → 30.9 (shuttle cycle) | no inversion |

**Not device-verified:** that the rider feels no swivel (the camera follows
entity yaw — the premise of the fix), that 32 blocks/s teleports read
smoothly on the Pixel, and that the faster hoist (4 blocks/s) carries a rider
visibly. Old packs keep their old physics: CONFIG carries it, so the change
needs a rebuilt pack.

### The rider's camera follows the track (2026-09-24, measured on the Pixel)

The current design, end to end, is in [coaster-loop-camera.md](coaster-loop-camera.md); this section keeps the measurement history.

User request: the rider's baseline view should be what a real rider sees,
following the track "including the upside down loops", while the player can
still look around. Until now a rider had their own first person, upright, with
the yaw turning with the car.

**What Bedrock offers (researched, then measured on Minecraft 26.51 / script
runtime `@minecraft/server` 2.10.0, world 924 with NO experiments):**

| API | Rotation it takes | Measured |
|---|---|---|
| `Camera.setCamera('minecraft:free', {location, rotation: {x, y}, easeOptions})` | `CameraSetRotOptions.rotation` is a `Vector2`: yaw and pitch, no roll | Pitch outside ±90 **throws** "Pitch (x rot) is outside accepted range of [-90, 90]" |
| `Camera.playAnimation(spline, {animation: {progressKeyFrames, rotationKeyFrames}})` (stable since 2.6.0 / 1.26.10) | `RotationKeyFrame.rotation` is a `Vector3`; **z is roll** | One held animation of `{x: 0, y: 0, z: 90}` turns the horizon vertical (ground on the LEFT: +z rolls the view left); z 180 draws the world upside down |
| same | keyframes | Refused unless more than 0.05 s apart ("Time between rotation frames must be greater than 0.05"); a two-point `LinearSpline` is refused ("Linear needs at least 2 control points") whether its points are 0.01 or 1 block apart — three points play |
| same, re-issued | chaining | A new animation issued while one is playing moves the camera but its rotation is **never drawn** (0.1 s every tick, 0.15 s and 0.12 s every 2 ticks: level horizon throughout). Back-to-back animations that each finish do roll, but the camera **reverts to the player's own view** in any gap and after the last one (flashes seen at 2-tick / 0.1 s spacing) |
| `Camera.attachToEntity` | follows an entity locator | not needed once `clamp` worked; not measured |

Sources: `@minecraft/server@2.9.0` and `@2.12.0-beta` typings from unpkg
(`CameraSetRotOptions`, `RotationKeyFrame`, `SplineAnimation`); Microsoft Learn
"Animating with the Free Camera Script API" and "1.26.10 Update Notes" (splines
and attach-to-entity released in 2.6.0); minecraft.wiki `/camera` history. No
source documents roll; the z meaning and every limit above are device facts.

**So a true upside-down view is possible in stable only as a single camera
animation, and cannot be sustained tick by tick.** A pre-computed animation
covering a whole inversion (the physics is deterministic) is the one untested
route to real roll; its unknowns are how spline progress maps to time and how
the camera leaves it without a flash. `# TODO` if the user wants roll badly
enough to spend a device round on it.

**What shipped first: `clamp` (superseded 2026-09-25 by `loop`, below).** Each tick
the runtime puts a free camera at the rider's eye in the seat (the seat and the
seated eye height carried through the car's real frame — the same point the
entity placement already computes) looking exactly along the car's nose (the
wheel chord, facing its authored heading), eased over 0.1 s. It pitches with
every climb and drop and follows every curve; through a loop the view pitches
up to vertical and, because the pitch cannot pass 90, the image turns over
(yaw +180) spread over ~4 ticks at 40°/tick instead of snapping. It cannot
draw the world upside down at the apex (the rider looks back along the track
with the sky up). Host numbers on 10303: exact along the nose on every tick but
13 per lap (the turn-overs), where it lags by up to 34° while the view is
41-83° from level.

**Look-around.** The player's own head turn, measured against the car, is a
clamped offset applied in the car's frame (±70 yaw, ±50 pitch;
`coasterRiderLook`). Three device facts shape it:
- `setRotation` cannot recentre the pitch (known), so the reference is where
  the head was when boarding, re-taken for the first **10 ticks**: Bedrock turns
  a new rider to the seat a few ticks after mounting (a 65° offset appeared
  without the settle).
- The yaw Bedrock reports for a rider is the CLIENT's, which turns the rider
  with its own interpolated view of the car: it trails the server's car yaw by
  **8.7 ticks on the Pixel and 7.1 on the Saga** (round 30zv, `native-debug`
  lines at 10303's crest; ~6 was read in 2026-09). Uncompensated, the look swung
  -37..+55° through the fast curve after the lift. The runtime fits each rider's
  lag from the per-tick TURNS (`fitReportLag`: a held head turn cancels, a
  change of the car's turn rate pins the lag, a drag is rejected), starting
  from `lookLag` 8.
- The view the player SEES is drawn on the DRAWN car (~`animLag` behind) plus
  the head turn, not at the reported yaw: an animation started on the reported
  yaw (4fed7295) began 35-45° behind the view on 10303's crest curve, a cut to
  the lift column at every drop on both phones (round 30zu). `native` starts and
  ends each animation on the drawn car's yaw plus the head turn; the simulator's
  client draws the own view the same way (`ClientView.ownPose`).
- A ratcheting reference turned those transients into a permanent drift (0 →
  49° over one lap), so the reference never moves (`ratchet` false).

Device evidence (`output/coaster-camera-0924/device/` in the main checkout,
with the recordings `clamp1.mp4`, `clamp2.mp4`, `roll3.mp4`, `seq*.mp4`): `clamp1-loops.jpg` (lift, crest, curve, vertical drop, both loops at
4 fps), `clamp-look.jpg` (drag right → camera 70° right of the car, clamped;
drag back), `clamp2-debug.jpg` (the on-screen per-tick readout with `lag 6`),
`ab.jpg`/`24-roll90.jpg`/`25-roll180.jpg` (the roll probe), `seq-sheet*.jpg`,
`seq2-sheet.jpg` (the chaining probes), `roll3-loops0.jpg` (roll mode riding:
level horizon, the chain never drawn).

Also: the camera draws the rider's own upright body around the eye, so a rider
is made invisible while the camera is theirs (as the pinball seat); camera and
invisibility are released on dismount and kept through a paused tick. A car
standing still uses the plain eased camera in every mode.

The measurements in this section came from a `/scriptevent
craftmatic:coaster_cam` tuning hook (`mode`, `ease`, `look`, `turn`, `lag`,
`alag`, `ratchet`, a `debug` action-bar readout, a `trace` log, and the probes
`rot`, `roll`, `seq`, `loopsim`, `attach`, `clear`). It was REMOVED on
2026-09-25 once the defaults had been ridden; every value, `animLag`
included, is now a field of `COASTER_RIDER_VIEW`. To measure again, restore
the hook from history (search the log of `bedrock-coaster.ts` for
`coaster_cam`). The walk preview rides with the same
functions (drag = head turn) and now honours a route's fixed direction and the
cars' authored heading, which it ignored before (it ran 10303 the wrong way).

#### Round 2 (2026-09-25): no turn on the drop, a real upside-down loop

User, after riding `clamp`: "the camera view works mostly except it turns
about 90 degrees upon descent and does a strange sideways turn for the upside
down loops". Both were `clamp`'s turn-over (reproduced offline on 10303 at
pace √2, `repro-*.tsv` in `output/coaster-camera-0924/`): past vertical it
re-derived the yaw from the nose and turned it round at 40° a tick — and
10303's drop OVERHANGS past vertical (car pitch 97-103°), so the drop turned
the view too. The rider's 6-tick look-lag correction was not involved.

**Per tick, `reflect`**: the yaw is the heading of the view's own right axis
(the car's axle; continuous through any loop), the pitch is fitted to the
view's direction and up and then folded back into ±90 past vertical (a
triangle wave: 100 → 80, ±180 → 0). The view never turns round: up a loop it
pitches to the zenith and back down to level over the top, world upright.
10303 host numbers: worst yaw step 16.7°/tick (a real curve at 18 blocks/s),
none on the drop or in the loops, where `clamp` stepped 40.

**Through an inversion, one animation (`loop`, the default until 2026-10-18)**: measured on the
Pixel, a camera animation re-issued every tick draws NO rotation (only the
last, uninterrupted one does; with or without the experiment), but a single
uninterrupted animation rolls: `loopsim` (a 5-block loop in front of the
player, 2-3 s) goes up, fully upside down (grass at the top of the screen),
down and back to level (`loopsim4-flip-zoom.jpg`). Keyframe facts: the rotation
is in the Z-MIRRORED frame - `x` is the NEGATED pitch (Microsoft's flyover sample
agrees: `x: -55` looks down) and `y` is 180 - the `setCamera` yaw (Pixel round
30zy, `output/device-round-2026-10-19zy/pixel-yaw/notes.md`: keyframe 0 faced
north, 45 north-west, 135 south-west, 180 south, -90 east; quirk
`camera-keyframe-yaw-mirrored`; yaw +-90 is its own mirror, so 10303's
x-aligned loops never showed it, while every drop off its crest curve cut
60-120 degrees in rounds 30zu-30zx) - `z = +90` rolls the view left,
keyframes more than 0.05 s apart. So when the
car climbs into a loop the runtime predicts the train (`planner`: the ride's
own `integrate`/`carPose`, same order, bit-exact), finds the first inverted
run (car up.y < -0.2, starting within 10 ticks) and its end (up.y > 0.3), and
sends it as one animation: eye positions resampled to equal arc steps (so
progress is the same whether the client reads alpha by arc or by point),
`roll`-mode views every 2 ticks. The per-tick camera stays silent while the
train is exactly where the plan put it and takes over, without an ease, at
the plan's end or the moment the ride leaves the plan (a held chunk, a
refused teleport). The plan stops where any brake could engage (the station,
the loading bay, the deck, the end of an open route): there the loop is
drawn by `reflect` alone. 10303: both loops, 30 and 24 ticks (1.5 s and
1.2 s), every animation played to its planned end on the host.

**The prediction is gated by cost (regression fixed 2026-09-25).** As first
shipped (`2b7e11bd`), every tick with the car pitched past 20 degrees ran an
80-tick prediction whether or not a loop existed. On 10261 (no inversions,
long steep drops) that was 117 ride substeps a tick on the drops against
2.4 on the flat (host, shipped pack `243f54b1`: 4.9 ms against 0.35 ms a
tick); on the phone the script tick overran, the ride slowed ("time slows")
and the per-tick camera stuttered. Now: `planner.near` predicts nothing
unless inverted track (a sample with up.y < 0) lies within reach of the
rider's car in 11 ticks at the fastest the train could go; a prediction
stops at tick 21 with no inversion begun, as soon as one is seen beyond tick
10, or 2 ticks after the found one ends; and a prediction that finds
nothing for `c` ticks skips the next `c − 10` ticks, which provably fail
the same way (the ride follows its own prediction or falls behind it). The
replay digests of 10261, 10303 and 42703 are bit-identical to the shipped
runtime (`bun scripts/_coaster_replay.ts <pack> --rebuild`): same camera
calls, same animations on the same ticks. Steep-tick substeps: 10261
117 → 2.4, 10303 77.5 → 7.8. Tests: "loop mode on steep track with no
inversion … predicts nothing" and "loop mode predicts only near an
inversion" count the ride's work through the `Math` the runtime sees.
Ridden on the Saga (2026-09-25, world 925, packs `37cdf61c`), with an A/B on
10261: on the shipped `243f54b1` pack the 9-second chain lift (host: 180
ticks at 3.5 blocks/s) took ~47 s of wall time, about 4 ticks a second, and
the action bar refreshed only every ~5 s; on `37cdf61c` it took 9 s. Station
dwells ran at full rate on both, so only the steep track lagged. 10303's
lift-top-to-lift-top cycle took 55 s against the host's 54, both loops still
roll, and `freezedetect` finds no frozen frame on the drop and loops. 42703's
departure cycle took 23-25 s against the host's 23. The content logs were
clean. Evidence: `output/coaster-lag-0925/device/` in the fix's worktree
(the ride videos, `*-bars*.png` action-bar strips, contact sheets).

**The "Experimental Creator Camera Features" experiment
(`experiments.experimental_creator_cameras`, set in `cmgametest` with
`scripts/_leveldat_experiments.py --creator-cameras`) changes none of this**:
`setCamera` still refuses a pitch past ±90 and per-tick animations still draw
no rotation (`c-rot.jpg`, `cmg-seq-sheet.jpg`, `cmg-seq2-sheet.jpg`). What it
adds (Microsoft Learn, minecraft.wiki "Experiments"): an over-the-shoulder
preset and `/camera play_spline` for splines written into a behaviour pack —
static paths, no use for a placed, moving ride. Nothing needs it, so the pack
does not probe for it. `attachToEntity` takes only a fixed attach point
(`EntityAttachPoint`: Eyes, Head, Body…), not a bone locator, and the car's
pitch and roll are client-side bone animations, so an attached camera cannot
inherit them; not built.

**Ridden on the Pixel (2026-09-25, pack `60565096`, world 924).** The drop
faces straight ahead (on-screen readout `cam y-90 p90 | car y-90 p90` down
the overhang), both loops roll the view (name tags at 120-150 degrees), the
per-tick camera resumes between and after them, and drag-look reaches the
±70 clamp and returns. One fix came from the ride: the client draws the
train INTERPOLATED behind the server, so an animation on the server's own
schedule ran ahead of the drawn car — at the first ride the camera sat
inside the rider of the car ahead. Keyframe k now shows the pose of tick
k − `animLag`; ridden at 1, 3 and 6 in one session, 3 matches the per-tick
view (the car ahead's rider bottom-centre), 1 is still inside that rider, 6
trails behind the train. Evidence `final-lap-lag3.jpg`, `loopride2-lag*.jpg`,
`loopride2.mp4` in `output/coaster-camera-0924/device/`.

#### Round 3 (2026-09-29): the loop spun, and a flash at its exit

User, after round 2026-09-28a: "still broken for upside-down loops". Ridden
on the Pixel (world 924, pack `ed25bf51`, `output/coaster-cam-0929/device/`
in the fix's worktree: `ride1.mp4`, `ride1-apex1-zoom-*.jpg`,
`ride1-loop2-zoom-*.jpg`): through each loop the view SPUN about its own
axis and swung in yaw — diagonal horizons, the car seen sideways — instead
of pitching over; loop 2 (helical) spun through its whole top half; and at
the end of each loop the player's own first person (inside the car's
cuboids, washed out) flashed for ~2 ticks before the per-tick camera
resumed.

**Root cause 1 — the keyframes' chart.** The animation was written in
`roll` mode: (yaw, pitch within ±90, roll), exact but with a chart flip at
the zenith. 10303's loop 1 keyframes went (yaw −90, pitch −81, roll 0) →
(78, −78, −180) across the top and (78, 71, −180) → (−90, 83, −357) at the
exit, 0.1 s apart, and the client interpolates the keyframes' Euler angles
LINEARLY: each flip was drawn as a 180-degree spin over two ticks. In a
helical loop the direction is near-vertical for several keyframes, so the
yaw swung (−86, −76, −42, 57) with the roll (0, −18, −51, −143) over half
the loop.

**Measured (the `camprobe` pack, `tools/camprobe/`; probes recorded in
`probe2.mp4`, `probe2-rotover-sheet*.jpg`):** a rotation keyframe `x` of
0 → 360 over 3 s renders one smooth pitch-over — sky, the horizon upside
down, the ground, level. The animation takes the CONTINUOUS pitch that
`setCamera` refuses. So the keyframes are now `over` views: the pitch runs
on past ±90 through the loop (11 → −81 → −182 → −317 on 10303's loop 1),
the yaw is the heading of the view's right axis (−90 throughout, ±12 for
the helix) and the roll is the small residual (≤ 11 degrees on loop 2).
One chart, nothing to flip. The price: an `over` view fits its yaw to the
right axis and its pitch to direction AND up, so on a leaning loop the
keyframe's direction is a few degrees off the nose (3 on the test course).
The add-on preview draws the same `over` views through an inversion.

**Root cause 2 — the gap.** The animation ended at the hand-back tick and
the per-tick `setCamera` landed a tick or two later, and in that gap the
camera reverts to the player. Measured with the probe's `cut` (
`probe3-cut36-sheet.jpg`, `probe3-cut30-sheet.jpg`): a `setCamera` issued
while an animation is still playing takes over on the next frame (no
flash), so each animation is now planned `animTail` (6) ticks past its
hand-back and the per-tick camera cuts it. Where the plan stops short
(10303's second loop exits straight into the station's braking distance)
the tail is carried on from the last planned pose at its own velocity —
never shown.

**Measured again — where the cameras sit.** With a marker running at 10
blocks/s under a camera looking straight down (`probe3.mp4`, `probe4.mp4`,
`probe*-pos-*.jpg`, `marker_offset.py`; 97 px per block on the 1600 px
frame, the marker under a still camera reads +12): the eased per-tick camera
on the server's own schedule sits **+163 px = 1.7 blocks AHEAD of the drawn
marker**. At a coaster's 23 blocks/s that is 4 blocks: the rider has been
viewing every ride since 2026-09-24 from inside the car ahead (its rider's
back "bottom-centre" was the normal view), and an animation at lag 2 put the
whole loop-1 apex inside that car's cuboids (`ride2-apex1-big-*.jpg`,
washed-out). The client draws entities interpolated behind the server, so
both cameras now show a PAST pose: the per-tick camera the pose of tick
k − `tickLag` (1.5: lag 2 read −62, 3 −162, 4 −210) and the animation the
pose of tick k − `animLag` (3.5: lag 1 +213, 2 +108, 3 +35, 4 −62, 6 −194),
fractions interpolated between two poses. Both sit over the drawn seat, so
the hand-back (placed at the eye the animation is showing) needs no jump.
The 2026-09-25 choice of 3 by eye was 0.5 tick off; 2 (this round's first
try) was 1.5 ticks ahead. Run-to-run variance is about a tick: two identical
`anim 3.5 … moving` runs (camera already running when the animation is
issued, as in the coaster; `probe5.mp4`) read −110 px and 0 px, and the
mixed cut (an un-eased `setCamera` at the animation's own eye, then eased)
held ≈0 px through the take-over with no jump.

**Ridden (`ride3.mp4`, pack `f131fe80`):** loop 1 pitches over — sky, the
world upside down, the ground, level — with no spin (`ride3-loop1-big-*.jpg`)
and hands back without a jump (`ride3-exit1-big-*.jpg`); loop 2 likewise
through its top, no own-view flash at either loop, but its EXIT cut from
looking down at the car to level ahead in one frame
(`ride3-exit2-big-1-8.jpg` frames 8 → 9): the hand-back took the animation's
EYE (tick k − 3.5) with the per-tick ROTATION of tick k − 1.5, and at a helix
exit those poses are ~40 degrees apart. The per-tick lag now runs from
`animLag` to `tickLag` over `handbackBlend` (4) ticks after a hand-back,
so eye and rotation both start where the animation left them. Ridden
(`ride4.mp4`, pack `ed273b4b`, `ride4-course*-sheet*.jpg` at 10 fps,
`ride4-exit*-big-*.jpg` at 30 fps): both loops pitch over with no spin,
both exits continuous, no own-view flash anywhere; content log 0 errors.

**Roll composes about the view axis** (`rot z30`, `rot z30x180`,
`probe4-z30*.jpg`): the same `z: 30` tilts the picture the same way at
`x: 0` and at `x: 180` (upside down), as `rollTo` assumes, so a helix's
residual roll is sent as it is.

**A viewer is released after two unseen ticks, not one.** The player's own
first person (held wand visible) showed for ~2 ticks just before loop 2 on
the Pixel (`ride2-loop2-big-17-24.jpg`) with no hand-back near it, and the
probes flash at neither cut pattern; a rider missing from one tick's
`getRiders()` would `camera.clear()` exactly so. Unconfirmed as the cause;
the grace costs 0.05 s on a real dismount.

**The player's own view between steep stretches (`native`, the default since
2026-10-18).** The user rode `loop` in their own world as "super laggy, with
stutter-jerks especially for seat 2 and 3, and a full camera blip reset during
one of the upside-down loops", with lag "when a player manually moves the
camera around", and asked for a smooth, fast ride with no hiccups. No camera
code had changed since the packs they rode (1f1fb9f7), so it was the shipped
design. Offline the per-tick camera is equally smooth in every car
(`output/coaster-cam-1018/`, `cam_stats.py`: the host runs a perfect 20 Hz);
what it cannot model is the device. A camera the server sets every tick (eased
0.1 s, the ease restarted by each call) is drawn on the server's schedule, the
cars on the client's interpolation: any unevenness in the script tick shows as
the camera jerking against the train, and the further back the seat, the more
train is in view - seats 2 and 3. The simulator's Saga profile (entity lag 4,
the ease not played) already put that camera 2.5 ticks AHEAD of the drawn car.
And the rider's look reaches the camera only through the server (the client's
rotation read, the camera sent back, eased): a drag can never be immediate.

So the ride now sets NO camera on near-level track: the player's own first
person rides the drawn seat at the client's frame rate (the entity is placed
so its upright seat IS the real seat, `carPose`, so that eye is the track
camera's eye) and turns with the finger at once; Bedrock turns it with the car.
Only a fast steep stretch - a drop, a loop, a hard bank (`steepTilt` 25 at
`steepSpeed` 5 blocks/s, or upside down at any speed) - is one planned
animation (`planSection`), because only an animation can roll or pitch the
view past what the player holds. It blends from the player's own view (the
car's yaw plus their head turn, their own pitch) into the track's over
`blendTicks` 6 and back out the same way, so it starts on exactly what the
player sees and its end - where the client returns the player's own view, the
"flash" `loop` had to avoid - is that same view; the chart is unwrapped so the
blend after a loop does not spin round. 10303's drop and both loops are ONE
animation a lap (~5.8 s): stretches within `sectionGap` 12 ticks join, the
plan runs through the station brake as the ride applies it (`throughBrake`:
the second loop exits straight into it), and `sectionHorizon` is 160 ticks. A
slow chain climb stays the player's own view to look round on. While an
animation plays the player cannot look round and nothing else touches the
camera, but a train that leaves the plan (held by a refused teleport, a bay or
the other train) hands back to the player's own view on that tick
(`anim.exact`: only where the plan is the ride's own arithmetic, short of a
brake).

**An animation must be ARMED** (Pixel round 30zr, quirk
`camera-animation-needs-camera`): a `playAnimation` sent while the player is on
their own view is never drawn - the camprobe's `nopre` and `own20 ride` runs
left the view untouched for the whole animation, 4 of 4, while one or two
ticks of an un-eased `setCamera` first played it from its first frame, 3 of 3.
Round 30zq's `native` showed it on both phones as a camera stopped at the top
of 10303's drop for ~1 s while the train fell away (why that animation played
at all, late, is not explained). So on the tick a stretch is planned the ride
sets one un-eased free camera at the animation's first view (the drawn seat's
eye, the player's own look), plans again on the next tick and plays, and
clears the camera where the animation ends.
The held wand shows in the player's own first person on level track, as on any
Bedrock mount. `loop` and the other modes remain for comparison (`mode`).
Device proof: TASKS "Start here" (round 30zq).

Host tools: `bun scripts/_coaster_cam_probe.ts <pack> [--rebuild]
[--camera='{"animTail":0}'] [--car=r0c1]` prints every camera call and every animation's
keyframes tick by tick for a rider whose head follows the car (the replay's
rider is fixed at yaw 0, which reads as a 70-degree head turn).

### The ramps' running line was on two datums (2026-09-22, `coaster-track.ts`)

The residue the chord fix left — 10261 arc 79-81 climbing a block in half a
block of run, 10303 arcs 37/39/89/91/115-132 — was track data, and it was
the 80564 fault again: controls on two datums. The four ramp moulds (26559,
26560, 26561, 34738) were built from sleeper origins in the interior and
hand-added connector controls at every end, all offset a vertical 32 LDU.
Ray-cast at the tread band on Studio's meshes (`scripts` in
`output/bedrock-entity-qa/coaster-track-datum-2026-09-22/` — rail top by
vertical ray at z 29-31), every straight mould has its rail top at -17.8 and
its running line at -32: the running datum is **14.2 LDU above the rail top**
(the `measureDatumAboveRailTop` 14). The ramps' level ends matched that to
.01 LDU; every SLOPED end put the running line 3.9 LDU **below** the rail
top instead of 18.6 above it (the .9-gradient clip planes are 36-44 LDU under
the rail, not 17.8), so the whole of 26561 rode 23 LDU inside its rails and
each transition into one jogged 14-31 LDU in a few LDU of run. The interior
sleepers sit 11.5-13.8 LDU under the rail on these moulds (not 17.8), so the
middle was 2-6 LDU high as well.

All four ramps are now one datum: a literal rail-top table at 5 LDU steps
(`RAMP_RAIL_TOP`, the x = -10 tip taken on the rail line because the mesh
carries a 5 LDU end relief there) offset 14.2 LDU along the local normal
(`COASTER_RUNNING_ABOVE_RAIL_TOP_LDU`). Nothing is smoothed: the
`jogs.ts`/`seams.ts` scans find **0** chord-pitch clusters over 40°/block and
**0** vertices over 25° on either set (10303 had 6 clusters and 10 vertices,
10261 10 and 20). 10261 keeps all 43 seams (≤ 1.14 LDU). 10303's three
26559s that stand rotated 90° (`26559:1429`, `1421`, `2153`, the drop's
pull-outs) are not clip-mated: with honest tips their rails run **7.66-7.80
LDU past their neighbours' along the travel direction**, laterally within
.08 LDU, at 7.6-8.9° kinks (the modelled rails are 40.6° and 42.0°, not 45).
The stitcher admits that as an overlap (`overlapToleranceLdu`,
`COASTER_TRACK_OVERLAP_TOLERANCE_LDU` 8) and the route builder drops the
doubly measured samples the way it already dropped a matched connector, so
the route never steps backwards. The kinks are the set's geometry and stay.

Measured with the runtime owner's `sim-ride.ts` on rebuilt packs
(`coaster-track-datum-2026-09-22/sim-summary.txt`): 10303 worst adjacent-car
pitch 38.4° → **36.0°** (now the loops: two cars 2.25 blocks apart on a
3.7-block radius), and none of the named arcs remains over 20°; 10261 worst
38.8° → **26.1°** (a real valley where a descending 26559 meets its mirror),
over 20° on 6.9 % → **1.8 %** of car-pair ticks, p99 33.4° → 21.3°. Routes
are 181.14 / 243.55 blocks (were 181.6 / 244.7), stations 20.38 / 217.78,
10303's upright twist ≤ 19.6°. Composite chassis: `CoasterCar.wheelbaseLdu`
is now measured (separate wheels: the spread of their origins along the
travel axis; a shortcut: its own wheel subfile placements read through the
shared text cache, `peekDatText`) — `26021c01` measures **50 LDU** (two
24869 at x ±25), the same as `CHASSIS_WHEELBASE_LDU` assumed, which can go.

## Close-up fidelity: the budget is spent per part, where it shows (2026-09-21)

The user's report was that the capacity work "tanked" the close-up. Measured,
the four capacity commits did not touch 10303's close-up at all: its shell was
13,872 cuboids at 8 LDU on 2026-09-18 11:13 (`output/addon-verify-2026-09-18/
10303/10303.json`, before `348d9069`, `b662f354`, `ae982fac`, `d3a66020`) and
13,936 at 8 LDU after all four. Box UV changed no colour (0 of 79,392 cubes),
the cull removed 126 never-visible cuboids, the decomposition choice only
changes counts. What the close-up had been since brick-accurate buildings
shipped (`9c9f0809`, 09-16) was the `LEGO_SHELL_QUALITY` table itself:

- `balanced` = **8 LDU with a 64-cuboid part cap**. The cap coarsens exactly
  the detailed parts: 10303's track moulds 25061 / 26559 / 26560 / 80564 are
  151 / 137 / 123 / 115 cuboids at 8 LDU, so they shipped at **16 LDU**
  (41 / 40 / 37 / 37 cuboids), the coarsest thing in the set.
- `high` asked for 4 LDU under a 32,768 cap; 10303 is 37-39k there, so the
  whole model fell back to 8 LDU (`modelCoarsened: 1`) and `high` bought
  4-facet studs and nothing else.
- Whole-model coarsening doubled EVERY part's cell when the model was over
  budget by any amount.

### Fidelity versus grain, measured (10303, 298 moulds, 3,495 placements)

Six-view silhouette IoU per part against its own triangles (the entity gate's
measure, part-local), weighted by placements × silhouette area, with prototype
cuboid sums before the cull and the merge (`scratchpad` scripts of the session;
the per-part table is reproducible with `planPartGrains` + `silhouetteIoU`):

| uniform grain | cuboids | area-weighted IoU | compile (all moulds) |
|---|---:|---:|---:|
| 8 LDU | 15,128 | 0.930 | 0.5 s |
| 4 LDU | 50,863 | 0.949 | 1-5 s |
| 2 LDU | 141,866 | 0.967 | 3.5-10 s |
| 1 LDU | 315,738 | 0.977 | 68 s |

The loss at 8 LDU is concentrated: the track moulds sit at 0.71-0.75 (0.82-0.86
at 4, 0.90-0.92 at 2), Technic pins at 0.69, 2x2 round bricks at 0.92 at both 8
and 4 (only 2 LDU rounds them). 1,860 of the placements are a single cuboid at
any grain (plates, bricks, tiles) and cost nothing to keep fine.

Two policies for fitting a budget, simulated on that table from a 2 LDU start
(box parts never move; a step is the next cell with fewer cuboids):

| body budget | uniform grain | largest spender first | least IoU loss per cuboid saved |
|---:|---|---:|---:|
| 48k | 4 LDU = 0.949 | 0.949 | **0.957**, track at 2-4 LDU |
| 64k | | 0.956 | **0.960** |
| 96k | | 0.962 | **0.964** |

### What shipped

- **`planPartGrains`** (`ldraw-part-prototype.ts`): every part starts at the
  preset's microcell; while `placements × prototype cuboids` (plus unresolved
  boxes) exceeds the budget, the one part whose next useful cell loses the
  least `placements × silhouetteArea × ΔIoU` per cuboid saved is coarsened,
  never past `PLANNER_COARSEST_LDU` = 8. The compiler
  (`compileLdrawEntityGeometry`) reserves the studs' share first from a draft
  instantiation, plans, instantiates, re-measures the exposed studs on the
  planned model (the count FALLS as holes close: 10303 exposes 2,616 studs at
  2 LDU and 1,302 after the plan) and re-plans with what they gave back, up
  to three passes. Everything is in `diagnostics.grainPlan` (budget, cuboids
  and fidelity before/after, parts and placements per cell) and one warning
  names what was coarsened; `heaviestParts` carries each mould's cell.
- **Silhouette scorer** (`silhouetteReference` / `silhouetteIoU`): the gate's
  six views at ≤256 px, 1.5 px/LDU; boxes are rect-filled in the five axis
  views and three faces in the isometric. ~0.4 s for all of 10303's moulds;
  the 2 LDU compile itself (3.5-10 s, best-of) is the planner's cost.
- **Presets retuned** so microcell and budget agree, against the device
  limits (~480k resident cuboids; ~50k drawn for 60 fps, ~100k for 30):
  shells `balanced` 2 LDU / 49,152, `high` 2 / 98,304, `ultra` 2 / 163,840;
  vehicles `balanced` 2 / 24,576, `high` 2 / 49,152, `ultra` 1 / 98,304.
  `maxPartCubes` is 4,096 everywhere: a guard, no longer the fidelity dial.
- **A vehicle carved out of a model takes its share of the SHELL's budget**
  (2026-11-15, audit A-03, `vehicleEntityQuality` in playable-addon.ts): the
  vehicle preset's 24,576 was half a shell's 49,152, so a whole-model vehicle
  shipped at about half the cuboids the same model cost as a building (42172
  2,454 of 2,883 placements coarsened, 0.862 silhouette fidelity). The budget is
  now `shell x vehicle placements / model placements`, never below the preset:
  42172 21.6k -> 44.9k cuboids (0.881), 10365 0.934 -> 0.951, 75397 0.922 ->
  0.941, 76286 0.960 -> 0.965, 10337 0.950 -> 0.953 (every part at 2 LDU) -
  each pack the cuboids it costs as a building. A scene car of a tenth of its
  scene keeps the preset. Riding frame rate at ~45-50k is unmeasured on a phone.
- **The seat planner reads its boxes through a grid index** (A-21,
  `opaquePointIndex`, cockpit-seat.ts): `forwardView` tested every box at each
  0.05-block ray step, and a guessed (`none`) seat's search over 42172 as a
  whole-model car at 100 % took 94 % of a 2,353 s export. Any new per-candidate
  scan over a vehicle's boxes multiplies the same way: query the index.
  Figures still clamp to `high` (2 LDU, unchanged).

### Measured result, 10303 (`scripts/_playable_ref.ts`, 2026-09-21)

| preset | shell cuboids (studs) | pack | device share | plan fidelity | placements at 2 / 4 / 8 LDU | pipeline |
|---|---:|---:|---:|---:|---|---:|
| before (balanced, 8 LDU, cap 64) | 13,936 (3,450 @3 facets) | 16,904 | 3.5 % | 0.930 (offline) | 0 / 0 / 3,495 (track at 16) | 9 s |
| **balanced** | 44,824 (5,208 @4) | 50,765 | 10.6 %, 9 packs | 0.918 of 0.938 at full 2 LDU (scorer scale) | 2,149 / 458 / 975 | 27-29 s |
| high | 93,968 (5,984 @4) | 99,908 | 20.8 %, 4 packs | 0.934 of 0.938 | 2,726 / 364 / 492 | 39 s |
| ultra | 151,663 (10,464 @4) | 157,654 | 32.8 %, 3 packs | 0.938 (nothing coarsened) | 3,582 / 0 / 0 | 28 s |

At balanced the track moulds are at 2-4 LDU (25059, 26021 at 2; 25061, 26559,
26560, 80564 at 4), Technic holes are open, and the 975 placements left at
8 LDU are tiles, pins and 2x2 round bricks whose silhouette does not move
between 4 and 8 (333 of them are a plain box at 8 anyway). The scorer's
absolute IoU runs ~0.03 under the 512-px offline table (coarser pixels on the
big moulds); the ordering is what the plan uses. 71043 (5,936 parts) fits
balanced at 46.2k with fidelity 0.957 of 0.967 - but its 8,720 exposed studs
fall to 1 facet under the 25 % stud cap (they were OMITTED before); a set that
size wants `high`. Golden vehicles at balanced: X-wing 12,316, McLaren 6,231,
DeLorean 41,600 (as a shell), all at 2 LDU with nothing coarsened.

### Not verified here

- No device run of the new packs. Meshes per entity rise (10303 balanced 63,
  high 113, ultra 169 geometries against the 82 of the 71043 castle that ran);
  the 480k resident ceiling was measured with box UV and holds, but a 150k
  ultra set fully in view is a ~30 fps scene by the drawn-cuboid curve.
- Compile time: the 2 LDU start costs 20-30 s per 3,800-part set in bun on
  this box under contention; the web Worker will be slower. `ultra` is the
  same grain and no slower than `balanced` (fewer planning passes).
- The stud facet ladder (4 → 3 → 1) and the 25 % stud cap are unchanged;
  a 2-facet step or a stud share tied to the plan would help 71043-class sets.

## Walk-through size recommendation, measured from geometry (2026-09-21)

The user asked for an auto size suggestion so that "doors can become real
doors and a player can walk through them", and for it to reach 150-400 % on
micro-scale Architecture/Icons sets. This is now a MEASUREMENT of the model,
not a reading of its name or theme, and it is DATA (`recommendAccessScale` in
`engine/bedrock-scene-actors.ts`): a recommended step plus the numbers in a
sentence. `planAddonScale`'s `auto` is untouched and no export changes size.

**The rule (since 2026-10-22).** A doorway or room a minifig uses is the
player's at 100 %: an opening must clear a minifig's envelope, 40 × 96 LDU
(0.75 × 1.8 blocks at 1×, `DOORWAY_PASS_*` in `engine/addon-scale.ts`, the
rule the doorway colliders are cut to, `passSizeFor`), and a room 96 LDU of
headroom (`JUMP_HEIGHT_BLOCKS` 1.25, `STEP_HEIGHT_BLOCKS` 0.6). Until then it
asked for a whole 1 × 2-block hole and 2 blocks of headroom (the whole-block
`PASSAGE_*`, which the reach walk still uses), and the wand recommended
150-300 % for minifig sets whose doors the player walks through at 100 % (the
user, 2026-10-22, SCALE-04). `measureSceneAccess(bricks, scene.meshes,
{ exclude: scene.figureBricks })` builds an occupancy grid of the whole model
at a 5 × 4 LDU cell aligned to world multiples (half-stud × half-plate, so an
axis-aligned opening measures exactly; a plate-sized cell under-read a 104 LDU
doorway by a cell and pushed it from 100 % to 150 %), part boxes for ordinary
parts and a three-axis ray-parity solid fill for moulds with a hole
(`Door|Window|Arch` descriptions), door LEAVES left out because they open.
It then measures:

1. **Openings.** Semantic door leaves by their own extent (a leaf wider than
   tall is a hatch - the Titanic's 44 1×3×1 hull doors - and never door
   evidence), and geometric APERTURES: every floor-level air run walled on both
   sides, under a lintel, at least 16 × 24 LDU, no wider than 2.5× its height
   (the gap under a car is not a doorway), that opens into a wider space or the
   outside within 100 LDU on BOTH faces. Each gets `requiredScale =
   max(40 LDU / width, 96 LDU / height)` (`passageRequiredScale`). Each is
   classified by where it leads (`connects`: entrance, interior, outside,
   blind); a door LEAF is blind only with solid wall all the way past it - any
   air behind a hung door, however small the space, is somewhere the player
   steps (10326's six doors had read blind and recommended 300 %).
2. **Headroom.** The median floor-to-ceiling over interior floor cells.
3. **The reach walk**, once per step (100/150/200/300/400 %): a breadth-first
   walk from the outside ring over cells that are a floor with player headroom
   and a player-wide clear run (foot, waist and head rows), moving to a
   neighbour at most one jump up. A LEGO brick riser is 0.45 blocks: a step at
   100 %, a jump at 200 %, a wall at 300 % - so a size that opens the doorways
   can lose the upper floors. The walk reports the highest floor reached per
   step against the model's top standing surface.

The recommendation: door leaves that are not blind decide when present
(entrance leaves first; their MEDIAN required scale) - an open-backed play
set's doors lead outside to outside and still speak for it over the slits
between its houses (76457) - else the entrances, else every aperture at the
25th percentile of required scale (the larger openings; small gaps between
furniture are the rest) - except that among ENTRANCES the easiest decides,
since each already leads from outside into a room (10303's station); rounded up to the first
step; raised to the headroom step when one exists - but never when door leaves
decide: the headroom is a median over every enclosed floor cell, counters and
crawl spaces included (60380 read 0.5 blocks and its 1.3 × 2.5 doors went to
400 %), and a door hung for a minifig opens onto a minifig's room; and if that step loses
more than a quarter of the reachable height against another step, the reason
says so and names that step ("the choice is between the doors and the
stairs") instead of choosing silently. No opening at any step, or a solid
model, is said plainly.

**Measured** (`bun scripts/_access_scale.ts <source>`; heights in blocks at 100 %; this table predates the
2026-10-22 minifig-envelope rule - the round's 26 sets under the new rule are in `output/access-1022/after.txt`):

| set | source | leaves | openings | pick at 100 % | headroom | reach 1×/1.5×/2×/3×/4× (top) | recommends |
|---|---|---|---|---|---|---|---|
| 10255 Assembly Square | IO | 13 | 274 | 1.3×2.5 | 3.8 | 0.7/1.0/0.4/0.4/0.2 (21.9) | **100 %**, 13/13 leaves clear |
| 10278 Police Station | IO | 8 | 61 | 1.3×2.5 | 2.9 | 11.6/2.6/1.9/1.4/1.6 (17.6) | **100 %**, 8/8 |
| 31141 Main Street sm01 | LDR | 5 | 86 | 1.3×2.5 | 2.3 | 0.5/0.5/0.5/0.2/0.2 (14.0) | **100 %**, 5/5 |
| 910004 Winter Chalet | IO | 3 | 43 | 1.3×2.5 | 2.1 | 5.3/5.6/5.6/4.1/0 (10.1) | **100 %**, 3/3 |
| 10303 Loop Coaster | IO | 0 | 149 | 1.7×1.5 | 2.5 | 5.4/2.0/1.7/1.5/0.2 (43.2) | **150 %** (cells coarsened to 7.5×6) |
| 71043 Hogwarts | IO | 0 | 323 | 0.6×2.3 | 1.7 | 0 at every step (31.8; the rock base is a cliff) | **200 %** |
| 76419 Hogwarts micro | DbixConvV3 | 0 | 49 | 0.8×0.9 | 3.5 | 1.5/0/0/0/0 (13.7) | **300 %** |
| 21060 Himeji | DbixConvV3 | 0 | 23 | 0.4×0.6 | 0.75 | 9.8/0.6/0.6/0/0 (9.8) | **400 %** opens 19/23 to 1.5×2.4, but the terraces are lost: "the choice is between the doors and the stairs" |
| 21034 London | IO | 0 | 12 | 0.4×5.1 | 1.2 | 5.0/3.1/1.5/1.5/0.8 (7.1) | **300 %**, same tension (21 % vs 70 % of the height) |
| 21058 Pyramid | IO | 0 | 13 | 0.4×0.9 | 0.9 | 9.5/9.5/9.5/2.4/2.4 (9.5) | **300 %**, same tension (25 % vs 100 %) |
| 21042 Statue of Liberty | IO | 0 | 81 | 0.7×0.9 | 1.4 | 0 at every step | **300 %** (the pedestal's arcade) |
| 21054 White House | IO | 0 | 0 | - | 1.4 | 0 | **none**: "No doorway found; interior floors are 1.4 blocks under the ceiling at 100 % (150 % gives standing room), but nothing leads into them" |
| 10242 Mini Cooper | IO | 0 | 9 | 0.3×0.6 | 0.7 | 1.1/0/0/0/0 (5.9) | 400 % (geometry only; `planAddonScale` says vehicle 0.38× - the UI should show the auto plan and offer this as "to walk inside") |
| 10294 Titanic | IO | 44 hatches | 373 | 1.1×0.9 | 1.9 | 1.2/1.2/0/0/0 (21.2) | 300 % |

The 21060 finding above stands: 400 % opens one-stud wall openings to
1.5 × 2.4 blocks geometrically; nothing here proves an interior door works in
game, and the walk shows the raised approach is lost at that size.

**Also in this round.** `SceneActors.groundLdu` (the model's underside) and
`sceneFloorPoint(frame, groundLdu, p)`: a figure's height must be measured up
from the pin plane the shell and colliders stand on, not from the voxel grid's
row-0 bottom, which the voxelizer's surface pass rounds up to half a cell above
a thin baseplate. The chalet's seven figures (DbixConvV3/910004.ldr, standing
on the ground beside the model, feet at LDraw y 8 = the underside) came out at
−0.15 blocks; `floorLdu` itself is exact (IO/910004.io: three figures' feet at
the tile/plate tops under them, to the LDU). Doors keep `sceneGridPoint`: they
are cut into the block grid and were device-verified.

The same distinction applies to rides: a slide's running line is fixed to its
rendered chute, so it uses `sceneGridPoint`; lifts, figures, and other actors
use `sceneFloorPoint`. Row-zero voxel rounding can put the model underside a
fraction of a block away from the shell grid, which is enough to make a slide
seat visibly float even though both mappings start from the same LDraw point.

**Not wired yet** (the pipeline, the pack diagnostics and the UI are other
agents' files): `schem-pipeline.ts` should call `measureSceneAccess` +
`recommendAccessScale` after `discoverSceneActors`, map figures and seats
through `sceneFloorPoint(frame, scene.groundLdu, …)`, and ship the
recommendation in the export result and `craftmatic-diagnostics.json`; the
settings popover's "Model scale" row and the wand's Size menu should show
`sizePct` + `reason` beside the auto plan. The measurement is ~0.1-4.6 s per
set in bun (48 M-cell budget; 71043 and 10303 coarsen to 7.5 × 6 LDU).

## The grid was a mirror; every LDraw → world frame is now the same rotation (2026-09-22, breaking)

The renderer's finding (LEGO rendering guide, "The LDraw → scene frame is a
ROTATION"): LDraw (Y down) was converted to three.js (Y up) by negating Y
alone — a reflection, det −1 — so every model rendered mirrored. The block
grid had the same reflection (`(x, −y, z)`), which is why this guide used to
say "the grid frame is a MIRROR of LDraw" and why the building shell needed
`SHELL_FRAME = −I`: a proper entity could only land on a mirrored grid through
a second reflection. The user accepted the breaking change; the whole tree
moved to the half turn about X, `(x, −y, −z)`, at once.

**What changed on the Bedrock side, and how each site now derives:**
- `sceneGridPoint` / `sceneGridVector`: `gz = −z / cellXZ` (was `+z`). Every
  actor position, route point, lift travel, screen anchor and door cell maps
  through them, so the whole scene moved to `length − z` in the grid.
- `yawForFacing`: world Z is LDraw −Z, so a figure facing LDraw −Z (the
  front) is yaw 0 (was 180) and +Z is 180; ±X keep ∓90. `componentLayout`'s
  `actorYaw` now calls it: a −Z-nosed vehicle stands at yaw 0, a +Z one at
  180, ±X unchanged. The grid-fallback geometry and the grid-derived seats
  are authored for the new yaw (the Z-axis branches swapped); the compiled
  entities need nothing, because a compiled −Z nose at yaw 0 IS the grid
  frame: world sees render `(−x, y, −z)`, render = `diag(−1,−1,1)·LDraw`,
  product `(x, −y, −z)`.
- `SHELL_FRAME` is `ldrawToRenderRotation('-z')` (det +1) — the −I
  compensation is deleted, and the shell, the lift platform and the
  counterweight (all compiled through it at yaw 0) land on the new grid.
- Door hinges: `SceneDoor.hingeAtMin` is measured in LDraw; along Z the
  grid runs the other way, so `applySceneDoors` and `runtimeDoorCandidates`
  read the hinge through `hingeAtGridMin`. Along X nothing changed.
- `block-shapes.ts` stairs: an LDraw +Z rise faces north (was south); the
  legacy `ldraw-voxelizer.ts` slope/wedge/corner/bracket masks read their Z
  direction against `gzMin`/`gzMax` the other way round; `bridgePartContacts`
  and the fallback AABB negate Z like Y.
- Java `display-entities.ts`: `cz = midZ − z` and the quaternion is the
  conjugation by `diag(1, −1, −1)` (a yaw about LDraw's down-pointing Y is the
  opposite yaw about Minecraft's up; a roll about X keeps its sign).
- `extraPlacement`, the entity JSON's X mirror, the car/figure compile frames
  (`ldrawToRenderRotation`), the canonical coaster car frame, the runtime's
  yaw/pitch/roll and `body_x/y/z` maths are all entity- or world-frame and
  did not move. Vehicles and figures keep their Pixel-proven chirality.
- Every Bedrock export's notes now open with `FRAME_CHANGE_NOTE`
  (`bedrock-export-notes.ts`) and `craftmatic-provenance.json` carries
  `frame: "x180"` (`pipeline-version.ts`); a pack without it is mirrored.

**Measured on the two coaster packs (`scripts/_playable_ref.ts`, the
published `IOModel2V2/*.ldr`, before → after):**
- 10303: route 181.1417 → **181.1417** blocks, station stop 20.3778 →
  **20.3778**, station length 26.6365 → 26.6365; shell 44,953 → **44,902**
  cuboids, lift 390 → 390, counterweight 2,351 → 2,346, vehicle cuboids
  6,719 → 6,714, pack 57,579 → 57,553. Station point z 9.34 → 10.66, lift
  parked z 6.14 → 13.86, counterweight z 12.39 → 7.61, lift travel z 0.005 →
  −0.005 (all `length − z`, the mirror undone).
- 10261: route 243.5521 → **243.5521**, station 217.7820 → **217.7820**,
  station length 26.0035 → 26.0035; shell 42,121 → **42,123**, vehicle
  cuboids 8,050 → 8,050, pack 56,293 → 56,286, colliders 5,268 → 5,268.
  Station point z 1.62 → 19.38.
- The route lengths and station arcs did NOT move, and that is the correct
  outcome, not a missed site: the track extraction and the assemblies work
  in LDraw and only the final `sceneGridPoint` changed, and the new grid is
  an isometry of the old one (a reflection of the polyline has the same arc
  lengths). The handful of cuboids that moved are the 2 LDU micro-cell
  planner sampling the un-mirrored geometry on the other side of each cell.

**Device-proven results this INVALIDATES (a Pixel round is needed; nothing
below can be re-verified from the workstation):**
- The shell standing on its own colliders (chalet, museum, 10303, 10261;
  rounds 2026-09-16..22): the shell frame and the grid both moved, the
  composition is proven only on paper (`test/ldraw-frame.test.ts` pins the
  algebra) and by the unchanged collider count.
- Figure and seat yaws in buildings (a figure now faces the way the source
  did instead of its mirror), the door hinge side on the Z-axis doors, and
  the wand's ghost/preview alignment with the structure (the ghost is
  grid→entity and unchanged; the grid under it is not).
- The coaster: the lift platform and counterweight at yaw 0 on the moved
  grid, the second train's loading-bay arc, the cars' `heading` on the
  un-mirrored track (heading is measured in LDraw and did not change sign;
  the track's turns did), and "the rider inside the loop" — the runtime maths
  is world-frame and unchanged, but the world it runs in is the other
  handedness.
- Java `block_display` exports were never device-verified and now differ
  in both position and rotation.
- One thing this change did NOT touch but that the same analysis makes
  suspicious: `bedrock-preview-entity.ts` and the grid-fallback `geometry()`
  author a world offset `(dx, dz)` as JSON `(−dx, −dz)`, while the compiler's
  Pixel-proven derivation (JSON x = −render x, world at yaw 0 = (−render x,
  y, −render z)) gives JSON x = +world dx. Symmetric ghosts hide an X mirror;
  an asymmetric grid-only component would show it. Not changed here — it is
  grid→entity, independent of the LDraw frame, and needs a device to settle.

## Invisible steps where scaling broke a climb (2026-09-22)

The decision (user): "Invisible geometry that unlocks interactivity and
enhances gameplay is almost always desirable. Invisible walls restrict rather
than unlock player movement and actions without any reason (sheer bug)." A
player stays player-sized at every wand size while a model's risers grow with
it (a brick riser is 0.45 blocks: a step at 100 %, a jump at 200 %, past the
1.25-block jump from 300 %), so `engine/bedrock-collider-scale.ts` plans
**treads** - `craftmatic:collider` blocks with partial `lo`/`hi` - that a
brick-shell pack ships per size step (150-400 %) and quarter turn, and the
wand's re-lay sets after the collider runs of each box (`placeColliders`).

- **The rule.** A run of treads is laid only for an edge from a surface the
  reach walk has reached to an adjacent standable surface whose rise at the
  chosen size exceeds the jump, whose rise in the 100 % grid is within it (a
  move the set's own figures make), and which the unassisted walk reaches by
  no route. The run is laid back over floor the walk already reaches (that
  level, then no higher: a lower step, the ground before a plinth), solid
  down to it, in half-block hops where the floor allows and the fewest
  jump-height hops otherwise, keeping the player's standing headroom and a
  jump's arc clear. A run may absorb the earlier run that arrived at its start
  (a one-block ledge between the ground and a higher surface needs one
  continuous staircase), but only when the merged staircase is gentle.
- **Never block.** The walk is re-run from scratch and compared with the bare
  walk: every surface reachable before stays reachable (a floor block that now
  carries a tread is reachable at the tread's height), every tread and every
  restored surface is reachable; a run that would break that is reverted.
  `test/bedrock-collider-treads.test.ts` checks the invariant independently by
  walking the emitted blocks, and that at 100 % the runs, tiles and wand
  commands are byte-identical with the feature on and off.
- **The walk** (`walkScaledColliders`) is the block-grid form of
  `measureSceneAccess`'s, with one addition: a rise above the 0.6 auto-step is
  a jump and needs its arc clear above the ORIGIN column (origin headroom >=
  rise + 1.8). `measureSceneAccess` does not yet apply this.
- **Measured** (`bun scripts/_collider_treads.ts <pack.mcaddon | source> [--turns]
  [--target=x,y,z:label] [--route] [--refused]`; highest surface a player reaches
  on foot from outside, blocks at 100 %, bare -> with treads, 0° turn):

  | set | 100 % | 150 % | 200 % | 300 % | 400 % | tread blocks 150/200/300/400 |
  |---|---|---|---|---|---|---|
  | 910004 chalet (shipped pack) | 2.0 | 0.25 -> 2.0 | 0.44 -> 2.0 | 0.25 -> 2.0 | 0.25 -> 2.0 | 12 / 20 / 69 / 182 |
  | 10303 coaster (shipped pack) | 5.56 | 0 -> 5.58 | 0.63 -> 5.56 | 0.38 -> 5.56 | 0.19 -> 5.56 | 228 / 312 / 1,302 / 3,268 |
  | 21060 Himeji (DbixConvV3) | 4.0 | 1.0 -> 4.0 | 0.19 -> 4.0 | 0.19 -> 4.0 | 0.19 -> 4.5 | 70 / 210 / 662 / 1,573 |
  | 76419 Hogwarts micro (DbixConvV3) | 0 | 0 -> 1.38 | 0 -> 2.0 | 0 -> 2.0 | 0 -> 2.0 | 4 / 8 / 18 / 30 |

  The coaster's station platform (`coaster.routes[0].station.point`, model
  `[24.66, 3.30, 9.26]`) is reached bare at 100 % by the walk (route printed by
  `--route`: two one-block jumps at x 36.5/35.5 along z 7.5, one at x 30.5),
  and with treads at 150/200/300/400 %. The device round of 2026-09-21 found
  no route on foot at 100 %; the walk's route is what to check there.
- **Pack.** `PlacementColliders.treads` (`plans[\`${pct}:${turn}\`]`, 7 chars
  per block; the coaster's 16 plans are 18,207 blocks, ~125 KB of plan text,
  1.3 s to plan at export), `craftmatic-treads.json`
  beside the diagnostics (counts, refused edges, walk before/after per plan),
  and the wand's Place confirmation and result name the count. `treads: false`
  on the spec ships the bare grid (the re-lay suites use it).
- **Shell cull box.** Bedrock draws an actor to `64 x max(1, |collision box
  diagonal|)` blocks (Pixel 8 Pro, 2026-09-21). `shellCollisionBox(extent)` is a
  0.1-wide needle tall enough for four times the model's largest dimension
  (10303: 176 blocks, a 5-block model: 64, 400 %: 704, 25 %: 64), standing above
  the roof; `playable-addon.ts` passes `sgeo.sizeBlocks`. Since round
  2026-09-26a the needle is known to buy nothing past ~72 blocks at 100 %, and
  the LOD plan uses that ceiling (see "On 26.51 / 26.52 no actor draws past
  ~72 blocks").

## Figures on the device (2026-09-24): faces, hair, big-figs, mini-dolls

The user's Pixel screenshots of 76417 and 42703 (`output/device-round-2026-09-24b/screenshots/`)
showed blank faces on every head, striped hair, mermaid tails as pink blobs
on the torso, Hagrid as floating hair and arms, and a stray skin-coloured hand
beside 42703's dolls. Five causes, none of them a rendering problem:

- **A quarter of Studio's unofficial parts were nameless.** 5,605 of the
  22,692 files in `UnOfficial/parts` start with `0 FILE <name>.dat` and carry
  the description on the SECOND line; `descriptionOf` read the first, so
  `37777` (Hagrid's `Torso Large`), `37779`/`37783` (`Arm Large with Pin`),
  `37784` (his hair-and-beard), `93230p04` (the goblins' ear-hair) and every
  mini-doll hair were `FILE …` to every classifier. The header is skipped now
  (`ldraw-part-geometry.ts`), as `gen-minidoll-slots.ts` always did.
- **Mini-dolls are rigged** (`minifig-rig.ts`, `FigureSystem = 'minidoll'`):
  head 33.2 above the torso, arms ±11, hips 29.4 below and 1.2 forward, the
  one-piece legs 47.4 below the hips and 2.7 further forward — the library's
  own numbers (`92456` places its arms at ±11; `92248` and `92251`/`16529`
  carry `!HELP` origin notes). The converted 42703 places the mermaid tail
  `16529` AT the hips (no LDD→LDraw row); the rig moves it to the legs joint.
  A doll walks stiff-legged (its legs ride the `hips` bone; the shared
  animation's `leg_*` bones do not exist on it) and holds items at ∓25.9,
  29.7, −4 (where both of 42703's microphones sit).
- **Big-figs are rigged** (`'bigfig'`): the body mould at the origin, arms on
  the shoulder pins at ±20, 9.5 (`37777`'s `peghole` primitives), the head or
  hair-with-beard on the neck at −24, minifig hands at the arms' ends, and
  short legs under the coat at 64 (feet at 88).
- **The frame is the body's consensus, not the torso's word.** Each part with
  an exact canonical offset votes for where the torso origin is; the largest
  cluster within 4 LDU wins, ties to the torso. 76417's `37777` has no
  alignment row, so the converter left it at its raw LDD origin, 10 / −70.5
  LDU from where its own head, arms and legs put the shoulders — anchored on
  it, Hagrid's body sat in the ground and his hair and arms in the air.
  `reanchoredLdu` reports the move; the scene floor (`bedrock-scene-actors.ts`)
  now stands a figure on the rig's `feetY`, not on the source body's bounds.
- **The repair is applied to the SOURCE, once, before anything reads it**
  (`repairFigureTorsos`, called at the top of the `.mcaddon` pipeline and in
  both compiler preparation paths). The regenerated 76417 (`d3a02437401c`,
  the finished-model page) seats Harry and Hagrid IN the vault cart, and the
  coaster detector takes a figure as a rider by where its TORSO is: Hagrid's
  raw torso was inside the chassis and the repaired one is 98 LDU above it —
  either way a rider, but only the repaired one is drawn whole. The
  cart-floor saucer `38799` the raw torso had pulled into his group goes back
  to the cart (9 parts, not 10).
- **A car keeps every posed rider.** `canonicalCoasterCar` took `seats[0]`
  alone: the second rider's bricks had left the shell as car members and were
  emitted nowhere — Hagrid vanished from the whole pack while the diagnostics
  said "1 posed rider aboard" (a count of CARS with riders). The first seat's
  rider is the player's variant (hidden while ridden); every other seat's
  rider is a passenger in the car body.
- **A head with legs but no torso is still a figure** (`figureAnchor`,
  `groupFigures`): the rig synthesises the torso (`92241` for a doll, `973`
  for a minifig) in the sleeve's colour, else the hips'. 42703's fifth doll
  arrived as head, hair, arm stump, hips and legs; its stump floated in the
  shell where the shoulder should be.
- **Faces.** Converted sources carry no head print — the LXFML holds the face
  as an LDD `decoration` the conversion drops — so every head is a plain
  `3626c`/`92198`. A plain head (every triangle colour 16) now gets a default
  face (`faceDecals`: two eyes at 40 % of the height, a mouth at 66 %, as thin
  cuboids proud of the front-most compiled cell, black on light skin and
  white on dark). Since the same day it is only the FALLBACK - see
  "Accurate faces" below: the converters now draw a decorated head as its
  printed LDraw part and the compiler draws a print as a texture.
- **Hair stripes.** Two mechanisms, both fixed in the figure compile: the 2×2×2
  majority downsample punctures a thin shell where it crosses the lattice
  diagonally (`preserveSurface` keeps any cell the surface touches; headwear
  compiles with it), and a head cell that shares space with its hair draws
  its coplanar face through the hair (the head carve: aligned head cuboids
  are clipped by the headwear's, `headCubesCarved` in the diagnostics).
- **Olive-green goblins are not in the source.** Every `3626` head and every
  `68498` ear-hair in the DBIX LXFML of 76417 carries material 283 (Light
  Nougat) — the ears as `materials="1:0,283:0"` etc. — and the `.io` agrees
  (all `3626c` at 78). Nothing in the pipeline drops 330; the LXFML never has
  it on a figure. If the set's goblins are olive, that is a correction to
  the SOURCE (clego's `reconvert_dbix.py` material→pattern table), not to
  the pipeline.

Offline evidence: `node scripts/_shoot_addon_walk.mjs <pack> <out.png> model
figures --url=http://localhost:<port> --figure=<n|label> --view=front
--distance=4.5` renders any figure face-on from any worktree's dev server;
`output/device-round-2026-09-24b/figures-*.png` holds the before/after set.
Tests: `test/figure-systems.test.ts`. Not verified on the device: the doll
and big-fig animations, and Bedrock's rendering of the 0.9 LDU face decals.

### Accurate faces: three routes, measured (2026-09-24)

The LXFML knows every face exactly: each head `<Brick>` carries its LEGO
ELEMENT id (`itemNos`, design + colour + print) and a DECORATION id
(`decorationBriefId` / `Part@decoration`, e.g. `1029859` for 76417's goblin,
element 6454427 = BrickLink `3626pb3484` = hp448's head). What was missing
was a join from those ids to something drawable. Three routes, measured over
the DBIX LXFML corpus (5,641 head placements, 604 undecorated; 5,037
decorated = 1,611 distinct decoration ids in 1,329 set files):

| population | decorated heads (distinct) | route 1: LDraw print | + route 2: BL photo art | no source |
|---|---|---|---|---|
| 76417 | 15 (14) | 2 (2) | 15 (14), 100 % | 0 |
| 42703 | 6 (6) | 3 (3) | 3 (3) | 3 new doll heads |
| 40 favourites (27 with decorated heads) | 232 (171) | 96 (62), 41 % | 202 (141), 87 % | 30 |
| whole corpus | 5,037 (1,611) | 1,755 (218), 35 % | 4,051 (1,009), 80 % | 986 (604) |

(Counted from the corpus extract with the shipped table; `n:` identity rows =
route 2. Sets fully faced: favourites 7 → 19 of 27, corpus 225 → 881 of 1,329.)

**Route 1 — the printed LDraw part (shipped, every surface).**
`scripts/gen-ldd-print-map.py` → `web/public/ldd-print-map.json`: element →
BrickLink item (Studio's `elementInfoList.json`, both editions), element →
Rebrickable part (clego `elements.csv`), then BL/RB id → LDraw file through
Studio's `StudioPartDefinition2.txt` BL column, a Studio BL copy's
`0 BL_Item_No` header and the official library's `0 !KEYWORDS BrickLink` /
`Rebrickable` lines. BrickLink numbers a head print ONCE across moulds
(`3626pb3484` = `3626cpb3484` = `3626bpb3484`), so ids are compared on that key.
A file is accepted only if the served library has it (Studio seed + upstream
official/unofficial; all 484 verified on prod's `/ldraw-parts/_batch`) AND it
bounds exactly like `3626c`/`92198` - the check rejected the 52 `92198pXXcYY`
whole-doll composites and three Studio `3626*pb*` copies 24 LDU off. The
converters swap only the FILE after the plain mould's alignment has placed
the head (`printedHeadFor` in `lxf-parser.ts`, clego `dbix_print_heads.py`).
Decoration-id rows are the fallback for an element no table knows (8
placements corpus-wide). The web viewer draws these prints natively.

**Route 2 — face art from the BrickLink catalogue photo (offline builds).**
For a head with no LDraw print the table gives its BrickLink print id
(3,197 `n:` rows, `3626pb<N>`). The head STAYS the plain mould and the id is
written on the line before it: `0 !CRAFTMATIC HEAD_PRINT 3626pb3484`
(`ldraw-directives.ts`; the parser attaches it to the next type-1 line as
`ParsedBrick.headPrint`, and `assembleMinifig` carries it onto the rigged
head). A first version wrote the id AS the part name (`3626cpb3484.dat`):
our renderer drew it through the alias ladder, but no library ships that
file, so clego's geograde counted it missing (76417: unknown part placements
18 -> 31) and so would any stock LDraw tool. Never put an invented name in a
source. `scripts/gen-face-art.py <dir> <model>...`
fetches `img.bricklink.com/ItemImage/PN/<colour>/3626pb<N>.png` (BL colour
from `elementInfoList`), takes the leftmost (front) head, crops to the body
(rows >= 80 % of the widest), keys the median skin out, drops the silhouette
rim, and keeps ink lighter than the skin only beside dark ink (the studio
highlight on the forehead goes, a goblin's teeth stay; on a dark head all
ink is kept). Photos existed for 12/12 of 76417's and 75/76 of the
favourites' identity heads; by eye about 68 of those 75 are clean and ~7 show
artefacts (a tiny or offset photo, a yellow head keyed into its own shading,
a cropped head). `bun scripts/_playable_ref.ts <model> <pack> --faces=<dir>`
seeds it. Nothing in the web app fetches photos and this repo does not
redistribute them - shipping route 2 to users is a licence decision.
LEGO's own CDN (`lego.com/cdn/product-assets/element.img.photoreal.192x192/
<element>.jpg`) had every one of 76417's and 42703's 21 elements, but as a 3/4
render - usable only with re-projection, not implemented.

**Route 3 — sources that already place printed heads.** LDraw-native sources
(10261's `.mpd`, IOModel2V2's 10303, ...) place `3626cp*`/`3626cpb*` directly.
Their colour triangles DID survive voxelisation (10261's sunglasses head
showed lenses and lips) but only as 2 LDU blocks - a smudge, not a face
(`output/faces-0924/shots/route3-10261-fig2-face.png`). They now go through the
same texture path as route 1.

**BrickLink-named prints are LDraw prints too (2026-11-15, audit A-10).** The
IOModel2V2 conversions and Studio `.io` files name a printed head by its
BrickLink item (`3626cpb2588.dat`). No library ships that file with a drawable
print (Studio has 56 such names, each the plain mould plus a `PE_TEX_INFO`
texture nothing here draws), so the alias ladder drew the plain `3626c`: all
eleven of 10303's heads were blank. LDraw prints many of them under its own
number and says so in its header (`3626cp0b`: `!KEYWORDS BrickLink 3626pb2588`).
`scripts/gen-head-print-ldraw.py` writes that join to
`web/src/engine/head-print-ldraw.ts` (463 rows, framed like the base mould,
the acceptance rule of `gen-ldd-print-map.py`); `printedHeadFor` in
`ldraw-part-aliases.ts` reads such a name as the LDraw print BEFORE the name
itself, in both resolvers. **Face art from `gen-face-art.py` is already keyed**
(skin transparent), so its commonest opaque colour is INK: the compiler's
photo-skin drop (`photoSkinColour`) punched 30-70 % out of every route-2 face
until it was limited to art at least 75 % opaque (`_face_art_skin_probe.ts`
prints what it drops per file). What every favourite head gets:
`CRAFTMATIC_LDRAW_MIRROR=off bun scripts/_face_census.ts [--faces=<dir>]
[--missing=<ids.txt>]`, and `gen-face-art.py <dir> --ids <ids.txt>` makes art
for the listed prints. Measured over the 319 head placements of the 40
favourites: 75 own faces before, 116 with the LDraw prints, 207 with the
reviewed art in `output/faces-art-1115`; 100 heads name no print at all.

**The face as a TEXTURE (`engine/head-face.ts`).** A head whose part carries
explicit-colour triangles is rasterised face-on from −Z at 4 texels per LDU
(z-buffered, 2x2 supersampled, so a dual-sided head's back print never shows;
colour 16 = transparent). The compiler re-colours the print's FRONT-half
cuboids to the head colour (a back print keeps its cuboids) and adds ONE
decal cube 0.6 LDU proud of the front-most cuboid, with PER-FACE UV naming
only the face it looks out of, into one alpha-tested atlas per entity
(`<entity>_faces.png`, material `entity_alphatest`). Box UV stays on every
other cube. Orientation: the Pixel-proven frame is `world = (−x, y, −z)` of
the render frame, a proper rotation, so a texture must read unmirrored from
outside in the render frame - image right = `(−n) × up`; through the JSON's
X mirror that is north u → +X, south u → −X, east u → −Z, west u → +Z,
v → −Y (a player skin's face on its head's `north` face agrees). A face
that looks up/down keeps its cuboid print. The Walk add-on reads the atlas
and per-face UVs back and draws them; 42703's `92198p27` lopsided smile has
the same handedness there as in the web viewer. The minifig creator opts
out (`faceTextures: false`; its slots carry print layers). Diagnostics:
`faceTextures: {printed, art, atlas}` per entity.

**Native east/west convention (Saga, 2026-10-06).** Blockbench's Bedrock
export mirrors a cube's X but KEEPS its face keys, so in the serialized JSON
`east` is the numeric minimum-X plane and `west` the maximum-X plane; per-face
UV runs north u -> +X, south u -> −X, east u -> −Z, west u -> +Z, and v -> −Y
on all four. Render/editor +X remains `east`, −X remains `west`. This follows Blockbench's
[cube face coordinates](https://github.com/JannisX11/blockbench/blob/master/js/outliner/types/cube.js)
and [Bedrock codec](https://github.com/JannisX11/blockbench/blob/master/js/formats/bedrock/bedrock.js):
`compileCube` mirrors `origin[0]` while preserving each UV key. Treating the
schema's cardinal direction prose as numeric serialized coordinates gave
10261's coaster riders a blank face. Changing only the original decal's
`west` key to `east` restored the face over the full head; padding its thin
axis and changing material did not (evidence: the fidelity-audit worktree's
`output/device-zero-plane-20261005/`, ignored local evidence, may be gone).
The original cutout decal rendered from both sides when the head was hidden,
so retain double-sided cutout behavior; the faulty surface was
occluded in the full model. The audit and Walker now share physical corner
and UV definitions (`BEDROCK_FACE_CORNERS`, `bedrockFaceUv`), rather than
separately implementing contradictory mappings. North/south stay unchanged.
A per-face decal cube's own rotation applies about its pivot BEFORE the bone
transform, as for a box-UV cube; the Walker's decal quads take their corners
from the shared `cubeCorners` (bedrock-geometry-faces.ts), which does this.

For native diagnostics, a screenshot filename is not a camera-pose check:
verify the car nose/limbs actually face the camera. Prove a changed resource
loaded with an unmistakable geometry control before interpreting a negative
result. Isolating a decal, then viewing it from both sides, separates missing
resources from wrong-surface occlusion.

**Found on the way:** a CLI build asked the local (2020) library's alias
ladder BEFORE the prod mirror for the exact name, so `3626cp1t` - upstream
unofficial only - silently became plain `3626c` offline. `ldraw-geometry.ts`
now asks the mirror for the exact name first (`e09a0fa9`).

**Publication:** clego `dbix_print_heads.py` (patch mode) went over 1,196
published DbixConvV3 files: 1,736 heads renamed to their printed part and
2,269 HEAD_PRINT lines inserted before unchanged plain heads (1,196 heads
paired by order where an older run wrote other numbers, 0 missed); 76417 was
regenerated by its recipe (`_lxfml_assemble.ts --root-step` +
`_lxfml_to_ldr.ts`). Checked against the shipped bytes: across all 1,197
files the only differences are 1,738 renames to a printed part that exists in
the served library and 2,282 inserted HEAD_PRINT lines. Geograde A/B with the
upstream library: see `output/faces-0924/PUBLISH2.md`. Files and sha256/12 in
the same file (`publish2/`; the first `publish/` set used identity part
names and is superseded).

**Open:** device check of the decal (orientation, alpha cut-out); 986
decorated placements with no source (505 mini-doll heads - BrickLink numbers
them bare, e.g. `101267`, and no identity row is written for them -
and 536 elements newer than Studio's Jul 2025 element table); UNdecorated
heads (statues) still get the default face because a converted `.ldr` cannot
tell them from an unresolved print.

### Unclosed faces: Bedrock floors a box-UV cube's size (2026-09-29)

User report after round 29b: "some of the last packs' minifigs still had
unclosed faces / surfaces". On the Pixel (10261 fig6, free camera 1-2 blocks
away, `output/fig-faces-0929/pixel/d13-front*.png`, `d14-torso*.png`) the
torso print showed the white body through it in horizontal stripes, the hair
had slits the sky showed through, black bars hung under the chin and yellow
flecks of the hand showed through the upper arm. None of it was in the
geometry: offline, the pack drew a closed figure.

**Cause (measured).** Bedrock floors a box-UV cube's DECLARED size before it
lays the UV cross out, and a face whose floored rectangle collapses is not
drawn. A test card written IN PLACE over the installed fig6 geometry (same
identifiers and bones, no new pack on the phone; restored afterwards, sha256
checked; `output/fig-faces-0929/probe/`, `pixel/d26-probe-crop.png`,
`d32-probe2-crop.png`) settled which faces go:

| cube (model units) | front face drawn? |
|---|---|
| 0.6 x 0.6 x 0.6 | no |
| 3 x 0.6 x 0.6 | no (only an edge line) |
| 0.6 x 3 x 0.6 | yes |
| 3 x 3 x 0.6 | yes |
| 1 x 1 x 1 | yes |
| 0.9 x 0.9 x 3 | no |
| the same eight declared size + 2 with `inflate: -1` | all yes, at their true size |

So a side face goes when its HEIGHT floors to 0, not its width; up/down faces
were not isolated (the fix does not depend on them). At 0.3 units per LDU a
figure's 2 LDU grain is 0.6 units: 84 % of the round's figure faces had a side
under one unit. Modelled offline as `UvFloorModel` `v`
(`web/src/engine/figure-holes.ts`), every one of the 92 NPC figures of the
round's 19 sources lost visible surface on the device (12.6-24.3 % of what
the six axis views see) and showed see-through holes in the rest, walk, sit
and look poses.

**Fix.** `boxUvSafeCube` (`ldraw-entity-compiler.ts`, the last step of the
emission, after the coplanar separation): a box-UV cube declared under one
unit on any axis is written as `origin - 1`, `size + 2`, `inflate: -1`. The
drawn box is identical and the cube count unchanged; the UV is laid out from a
size of at least 2. On by default for every entity (`boxUvFloorSafe`; the
creator's slots are figures too). Do not clamp the drawn thickness here:
this pass runs after coplanar separation, so enlarging even a thin nonzero
detail can recreate overlaps. The October 5 regression checks preserve
every emitted face corner with padding enabled versus disabled. Readers:
`addon-appearance.ts` reads an inflated cube
as the box it draws and keeps the declared size as `uvSize`; anything else that
reads `.geo.json` cubes must subtract the inflate (the creator's slot-bounds
test did not). `_mcaddon_check.py` fails a pack whose geometry declares
a box-UV cube under one unit and counts the rest.

**Exact-zero control (Saga, 2026-10-05).** Four solid-colour panels using
`inflate: -1`, declared Z sizes 2/2.01/2.25/3 (drawn 0/0.01/0.25/1), all
rendered from both sides. A zero plane therefore needs no artificial
thickness, and `boxUvSafeCube` must never change drawn extents (an Oct 2
0.25-unit "hair" for exact-zero cubes was reverted). Probe: the fidelity-audit
worktree's `output/device-zero-plane-20261005/build-probe.ts` (ignored local
evidence, may be gone). This is independent of whether a complete
model has missing source parts or cross-actor coplanar surfaces.

**Also found: the hidden-cube cull across bones.** `cullHiddenCuboids` let a
cuboid be hidden by cuboids of ANOTHER animated bone; 7140's pilot showed the
world through his hips at rest (the legs' sampled ring read as solid), and a
cuboid buried at rest is exposed once a limb swings. On a rig a cuboid is now
hidden only by its own bone group (a rotated part's `r<i>` bone belongs to the
rig bone it hangs from). The cull had only ever removed such cross-bone
cuboids on figures: +3 to +57 cubes per figure (+822 over the round's 85
built figure entities, +1.4 %; 42703's dolls +7-9 %).

**Measured after (round packs rebuilt from `f706452e`, deployed to world
924, `pixel/fig6-front-before-after.jpg`, `fig6-torso-before-after.jpg`,
`a-fig6-walk-crops.jpg`, `a-41732-fig2-pair.jpg`, `a-76417-fig10-pair.jpg`):**
the print, hair, chin and arms closed on the device, standing and walking.
Offline: visible surface the device drops 0.0 % for every figure; see-through
holes the real parts do not have, in any pose: 0 in 87 of 92 figures.

**Left (not fixed):** five figures keep a 1-2 LDU² slit where a head meets its
hair (10797, 11204, 42703 fig4, 76286 fig2, 10365 fig8; visible only along a
diagonal): the voxelised head and hair shell leave a sub-cell gap that the
head carve no longer plugs (without the carve the separation's grown hair
faces hid it, at 10x the z-fight).

**Every kind since 2026-10-01.** The user's round-30i shot of 42172 showed
the McLaren's body striped yellow and black with a wheel seen through it:
the same floor rule on a vehicle. On the shipped pack 19,443 of the car's
21,289 cubes declared a side under one unit and 22 % of its visible surface
was dropped under rule `v` (`bun scripts/_box_uv_loss.ts <packs>`, any
entity; `_pack_render.ts --uvfloor=v` draws what the device draws:
`output/user-shots-triage-0930/42172-before-device-side.png` reproduces the
shot). `boxUvFloorSafe` now defaults on for every kind, and every reader of
a shipped cube goes through `drawnCubeBox` (bedrock-geometry-faces.ts): the
LOD hull had read inflated cubes a unit too large; colliders and seats read
the compiler's render cuboids, never the JSON. `_mcaddon_check.py` gates
every entity geometry.

**Tools.** `bun scripts/_figure_compile_holes.ts <source> [--plain]
[--uvfloor=v]` compiles every NPC figure in-process and reports, per figure,
cubes, lost surface under the device model and see-through holes the source
triangles do not have (`figureReferenceSurfaces`), in every animation pose;
`--shot=<pose>:<view>:<png>` draws one view with holes magenta.
`bun scripts/_figure_holes.ts <pack|dir> --uvfloor=v` does the same on a built
pack (without the source reference); `_figure_part_holes.ts` checks each
figure part's prototype against its mould. Tests: `test/figure-holes.test.ts`.

## Moving parts: doors, windows, hatches, levers, turnables (2026-09-24)

Every door leaf (at any angle to the grid), gate, trap door, opening window,
cupboard door, lever and turnable of a brick-accurate building is now its own
entity of the exact LEGO parts, hinged at the measured pivot and eased by one
float actor property; doorways are cut into the collider grid and their closed
cells are laid by `scripts/interactives.js`, which also persists the state.
The vanilla-door path (`applySceneDoors`, `runtimeDoorCandidates`, leaf actors)
now serves only the coloured-block export. Design, rules, the scale rule and
the offline proofs: [bedrock-interactivity.md](bedrock-interactivity.md).

## Pinball: plunger, tap targets on the flippers, drawn ball (2026-09-25)

`engine/bedrock-pinball.ts` (runtime + plan), `pinball-physics.ts` (sim),
`pinball-table.ts` (detection). The user's report on the 2026-09-24 pack
(`1e33902c`): an orange overlay near the right, a wrong right-flipper swing,
lag, a launch button instead of a plunger, and half-screen tap zones that
were unreliable and hard to find. Device evidence for everything below:
`output/pb0924f/device/` in the pinball worktree (world 924, Pixel 8 Pro,
Minecraft 26.51).

- **The orange things in the seated view.** Two, both set parts
  (`bun scripts/_pinball_parts_near.ts <ldr> --colors=25,182,191 [--u=a..b --w=a..b]`):
  (1) the orange capsule floating left of the cabinet front is 96874 **Brick
  Separator** (#2254), the set's loose accessory lying beside the two spare
  balls. It now leaves the shell (`PinballTable.looseBricks`, any part
  described "Brick Separator"). (2) The orange ball in a gold ring near the
  right wall above the right flipper is the set's own **planet**: 32474
  Technic Ball Joint (orange) on a trans-clear 6019 clip, ringed by pearl-gold
  35485 (#1918, #1819, #2235, u 784 w 1303, 57 LDU above the playfield). It is
  model geometry and stays; it stands above the ball's band, so the ball
  passes under it. With the camera moved onto the head, the lifted yellow
  seat pad also filled the bottom third of the view; the pad now shrinks to
  nothing while ridden (`consoleHideAnimation`, `q.has_rider`).
- **Right flipper.** The half-turn was the ±180° seam (`71c98317`): 11374's
  right flipper rests at 162.5° and raises to −162.5°, so the unwrapped swing
  read 325° and was clamped to 180. On the Pixel both flippers now swing 35°
  in opposite senses: GameTest `maxMove` [35, 0] / [0, 35] per hotbar slot and
  per flipper target (right reads −35.04, not 180), and the recordings show
  each flipper raise on its own tap (`65-right-flipper-up.jpg`).
- **Plunger.** `PinballTable.plungerBricks`: Technic rod parts (no bricks,
  plates, tiles) within 1.2 ball radii of the lane's line behind the serve,
  down to 4 radii under the playfield. On 11374 these are the 13 parts of the
  tow-ball tip, 1 x 15 liftarm rod, axles, cam knob and rubber pin. They ship
  as one entity on a single `pb_move` bone; `craftmatic:pull` (0..1) moves it
  `plungerStroke` (40 LDU) toward the player. The sim fires at
  `launchMax x pull` (a spring), so a pull under ~0.63 does not climb 11374's
  lane and rolls back onto the plunger (`return`). Touch: tap the plunger's
  yellow target to take hold (it draws back over 1.2 s), tap again to let go.
  If a finger's events repeat while it is held, the plunger fires when they
  stop. Stick: pulled back = drawn that far (rate-limited to half a second
  from rest to full). Device: the knob draws back out of the cabinet front
  and the ball follows it (`64-plunger-strip.jpg`); release fires and scores.
- **Tap targets: what the phone's tap ray actually is.** Probe targets along
  the screen's centre column (`{"probe":[[0,-20],...,[0,80]],"d":1.6}`) were
  hit at pitch 0 / 10 / 20 / 40 for taps at y 250 / 450 / 640 / 850 of 1008.
  The tap ray follows the **player's own view** (reported pitch 18°, not the
  free camera's ~50°), mapped through the tapped screen position. Boxes on
  the camera's line of sight to each flipper were drawn on the flippers but
  never hit (taps 0/0/0). So every target is **two entities**: an OUTLINE on
  the camera ray (alpha-blended frame on its top face, what the player sees
  on the part) and an invisible PICK box on the level-view ray for the same
  screen spot, following the rider's reported pitch (`fitPinballZone` models
  `camera` / `level`). Both count as the target. Pick boxes 1.2 blocks from
  the head, sized for pitches 0-50 (`PICK_PITCHES`) and capped so neighbours
  never overlap. Device: left, right, left, right, plunger, plunger
  registered in that order (readout 1/1/0 → 2/3/2) and the ball launched.
  Offline check of the outlines: `bun scripts/_pinball_zone_report.ts <BP dir>
  --svg=<file>` projects the playfield, both flippers, the waiting ball and
  the targets through the seated camera.
- **The ball is drawn from properties.** The ball entity stays on the serve
  point; each tick it changes, the runtime writes its plane offset and
  velocity (`craftmatic:bu/bw/bvu/bvw`) and bumps `craftmatic:seq`. The
  client's pre-animation times `v.dt` since the last bump, and the `move`
  animation draws offset + velocity x dt. All four variables must be declared
  in `initialize`: Bedrock does not default an unset variable, and one GameTest
  run logged 11,969 "unknown variable" errors before that (0 after, both 924
  sessions). **Animated bone positions keep the render frame's X and negate
  its Z** (`PINBALL_AXIS_SIGNS` = +1/−1): with the geometry writer's −1/+1 the
  ball flew off the cabinet. `{"axes":[sx,sz]}` overrides them live.
- **Lag, measured.** `{"perf":1}` logs `[pinball-perf]` lines to the content
  log. With the old per-tick world scan, fixed 12 substeps and teleported
  ball (`{"cache":0,"fixed":1,"ball":"teleport"}`), the script took 3.39 ms per
  tick on average (10 windows of 100 ticks, 2.83-4.01). The new defaults took
  1.71 ms (52 windows, 1.23-2.01). The server tick gap was 50.5 ms either way,
  so the old runtime did not slow the server. Both ball modes reach the
  frame rate: `scripts/_video_motion_rate.py` counts 26-29 new pictures per
  0.5 s in the upper playfield during a shot, teleported or drawn. The client
  interpolates a teleported entity, so the 20 Hz teleport was not jerky. What
  the drawn ball removes is the client's interpolation delay (it
  extrapolates from the latest update instead of easing toward it). That
  delay was not measured separately, and we do not know which part of the
  "lag" the user felt it accounts for.
- **Still open.** The final build's pinball GameTest could not run: another
  agent's 21360 test variant was bound in `cmgametest` at the same time, and
  its placement hook answered the pinball request (`actorsFound 0`). The
  previous build of the same runtime (`7234854a`) passed there: flipper
  targets 2/2, plunger pull 0 → 0.79 in 20 ticks, ball offset −665 LDU up the
  lane. Rerun `pinball_arcade_11374` with only that variant bound.

## Figure life: scripted strolls over the real colliders (2026-09-25)

Figures no longer use vanilla `random_stroll` / `minecraft:home`. On the
Pixel the mob path-finder, which plans in whole block cells, never found a
path over the partial-height `craftmatic:collider` floors (Winter Chalet:
0 of 7 roamed). Figures standing on plain ground strolled off the model under
the 12-block home radius. `scripts/figures.js` (`engine/bedrock-figure-life.ts`)
now plans over the collision spans themselves: a collider's `[lo, hi]`
sixteenths, any other block as a cube, plants and carpets excluded. It moves
the figure by velocity (`applyImpulse` to a target speed each tick). The
engine's own collision, gravity and step-up then carry that out. This was
measured to work on mobs on the Pixel. The vanilla behaviour that stays is
`look_at_player` (probability 0.08) and `random_look_around` for the head.

- **Home record.** At spawn, the placement runtime writes the dynamic property
  `craftmatic:fig`: `{home, area, ground, f, mode}`. `area` is the placement's
  world box, `ground` the pin plane, `f` the size factor, and `mode` is
  `seated` for a `rideOf` figure. The record survives a reload, so the runtime
  re-adopts figures after one. A figure summoned with a spawn egg takes its
  current position as home. Only the pack's own figure types are driven.
- **Planner rules** (`FIGURE_TUNING`). A stroll ends 2-6 cells away. It stays
  in the footprint, within 7 blocks of home (× the size, capped at 14) and
  within 1.2 blocks (× size) of the home floor. Steps rise and drop at most
  0.6 blocks: no jumps and no falls, so a figure keeps to its floor. A
  diagonal step needs both of its corner cells to be free. A figure turns on
  the spot when its heading is more than 60° off, walks at 1.2 blocks/s, and
  pauses 3-9 s between strolls, with a 20 % chance of a 15-25 s pause. After
  2-12 minutes it may borrow a free seat of its pack for 20-40 s, and it
  gets up when a player comes within 2.5 blocks. It never stops within 1.25
  blocks of a door or window leaf. If it is pushed out of its area it plans
  back in, and after 10 s it is put home. A source-seated figure stays on its
  seat and is re-seated if it is knocked off. A figure with fewer than 4
  reachable cells (a plinth or a loft) stays and looks about.
- **Wedged figures.** A LEGO figure stands a hair from a cupboard, and its
  1-block collider column often holds that part at head height. The figure
  first walks one cell out into the free column. With no free neighbour, it
  is set down once on the standable column within 3 cells whose floor is
  largest. The first version searched 2 cells for the nearest one, and the
  chalet's figure 7 picked a cell behind the house wall.
- **Where a figure spawns is decided at export** (`resolveFigureSpawn`,
  called from `playable-addon.ts` over the collider grid the pack ships; no
  collider is added for it). The 2026-09-25 census found 16 figures in 5
  favourites that fell at placement (7 in 21360, 4 in 42639, 3 in 43267,
  1 in 77092, and 10261's one was a census artefact: a SEATED figure counted
  at its lifted spawn). `bun scripts/_figure_support_audit.ts <source>` lists
  the parts under every source figure's feet and whose they are: all 15 real
  cases stand on NO part. They are LEGO's box-art line-up of figures on the
  table beside the model, at the level of the model's base, and the model's
  underside is lower than that table (a few parts hang below the base, so the
  pin plane is 2-5 blocks under the line-up). No plate, tile, fence or thin
  floor was missing from the grid. A second class came out of the same data:
  every figure the placement's spawn lift raised more than a step (71040,
  31141, 42639, 77092, 43267, 910049; 1.2-2.6 blocks) stood INSIDE a 1-block
  collider column (a wall, a counter, the base it stood against) and was put
  on the roof above it, with 2-6 cells to walk; 71040's two figures "never
  moved" for that reason. The export now keeps a figure its own column
  carries (a step up, a hair down, snapped to the collider top), sets a figure
  that stands on nothing down on the surface below it in its own column, and
  moves one standing inside a column to the roomiest standable column within
  2 cells (cost = distance + 1.5 x drop + 3 x rise; at least `minRoamCells` of
  room preferred). The pack's warnings list each figure it grounded or moved.
  Census over the same packs: dropped 16 -> 0, lifted onto a roof 0, 71040
  2/2 move, 31141 4/6, 910049 7/8; collider runs byte-identical and
  `_ix_passability` identical on the 8 affected sets. The runtime's re-home
  (a home nothing supports becomes the floor it landed on) stays as the
  backstop for other sizes.
- **Colliders and figures are in two different frames** (found while pinning
  the resolver). The shell and its colliders are laid with `sceneGridPoint`
  (the voxel grid's frame), figures with `sceneFloorPoint` (up from the
  model's underside). Where the underside is off a cell boundary the two
  differ by up to half a cell: `test/schem-pipeline.test.ts`'s baseplate is
  drawn from -0.15 to 0 (under the pin plane, so the collider grid clips it
  out) while its figure was placed 0.15 up, above the drawn plate. The
  resolver snaps every supported figure onto the collider top it stands on,
  which is also the drawn surface; the sunk baseplate itself is untouched.
  # TODO(shell owner): lay the shell and colliders from the underside too,
  so a baseplate is not drawn into the terrain and dropped from the colliders.
- **Seats on another storey.** On the Pixel (76269, 3-minute watch) three
  figures sat down and got up again, but two took a seat on another floor
  (6 blocks down, 6.7 up): the "already beside the seat" test measured only
  horizontal distance. It now also needs the seat within 1.2 blocks of the
  figure's height (`test/bedrock-figure-life.test.ts`, red before the fix).
- **Minifig Creator figures walk too.** The creator's figure type is in
  `scripts/figures.js` (`draftTypes`); its npc group has no `random_stroll`.
  While the wand holds it as a draft (`craftmatic:draft`) the runtime leaves
  it alone; the wand clears its home record on release, so it is re-adopted
  with a home where it now stands. Device (GameTest `creator_<id>`): held
  still as a draft (0 blocks), walked 13-14 blocks once released, stayed
  within 4.9-6.2 blocks of the release point, home record written. That run
  also found the creator figure had NEVER had its properties on the device:
  Bedrock refused `craftmatic:family` and single-entry slots' `[0, 0]` int
  ranges ("range max is less than range min") and with them the whole
  property component, so every `q.property` errored and the wand's
  `setProperty` threw. Ranges are now at least `[0, 1]` and
  `scripts/_mcaddon_check.py` fails any range not wider than one value.
- **Mini-dolls** hinge their one-piece legs (`92251`, `16529`) on their own
  `legs` bone at the hips joint (29.4, -1.2 below the torso: the moulds'
  `!HELP` hip rotation point). `MINIDOLL_CLIENT_ANIMATIONS`: the walk rocks
  the legs 5 degrees side to side per step (one moulded piece cannot scissor)
  with the arms swinging, and the sit bends the legs 90 degrees at the hinge,
  as the toy's do. Not yet seen on the device.
- **Gait, measured.** The walk phase rate comes from the leg: 0.525 blocks
  from hip to sole and a ±35° swing give a 1.2045-block cycle. The GameTest
  gait probe (`--gait-probe`: a server-side animation controller on one
  figure reports every whole unit of `query.modified_distance_moved` and the
  bucket of `query.modified_move_speed`, while the figure is pushed exactly
  as the walker pushes it, about 25 blocks per speed) measured on the Pixel:
  **3.88 units per block** at 0.021 and 0.042 blocks/tick (96 and 97 units),
  3.76 at 0.083, and `modified_move_speed` = 3.9 x blocks/tick. The rate
  (`MINIFIG_GAIT.degPerUnit`) is now 77.03 degrees per unit (was 74.72 from
  a guessed 4). The larger error was the swing AMOUNT: `modified_move_speed
  x 4` was 0.65 at the walker's real speed, so the legs swung 23 of 35
  degrees and the feet covered 68 % of the ground (33 % at 50 % size). The
  swing is now full from 0.01 blocks/tick (`GAIT_FULL_SWING_SPEED` 0.04) and
  only fades at a start and a stop. The same probe showed the walker's real
  ground speed: asking 0.06 blocks/tick by impulse gives **0.0415** (0.83
  blocks/s; 0.03 gives 0.0207, 0.12 gives 0.0833). The feel was left alone;
  the animation is locked to distance, so the speed does not change the
  sliding. Not yet checked by eye on a recording after the fix.
  # TODO: a figure below 100 % has shorter legs in the world, so its phase
  should turn 1/size faster; the client has no measured size query yet.

**Measured on the Pixel** (GameTest `figures_<id>`, 60 s, 100 %, in the
`cmgametest` arena; logs in the figures worktree's `output/figure-ai/device/`):

| set | vanilla AI (before) | scripted (after, `0711e753`) |
|---|---|---|
| 910004 Winter Chalet | 4 roamers: 2 moved (about 40 blocks each), both **left the model** (17-23 of 61 samples) and **fell off the arena** to -2; figure 7 ended **inside a cupboard's collider**; 3 seated stayed | 2/4 moved (mean 4.7 blocks), **0 left, 0 fell, 0 in a wall**; 3/3 seated stayed; the loft figure (2 cells) and figure 7 (set down beside the cupboard, under 4 cells) stay |
| 41732 Downtown | 7/7 moved (mean 31.1), **6/7 left the model, 4 fell below the floor** | 6/7 moved (mean 17.8), **0 left, 0 fell, 0 in a wall**; figure 3 stays on its 0.94-block perch |
| 76457 Hogsmeade | 12/12 moved (mean 30.4), **3/12 left the model** | 11/12 moved (mean 17.0), **0 left, 0 fell**; figure 9 stays on its 1-block perch |

The doors tests in the same runs still match the offline walk (910004 3/3,
41732 6/6). No figure sat down in the 60 s watches, so seat borrowing is
proved only by the host simulation.

**Offline:** `bun scripts/_figure_roam_census.ts <pack.mcaddon>...` runs the
shipped `figures.js` on the headless simulator (`sim/adapters/craftmatic/figure-life.ts`):
the pack's collider grid as its real blocks, the figures under the simulator's
mob physics (a stand-in collision before 2026-09-30; the counts below are from
that). The census
prints each figure's spawn lift, headroom, reachable cells and simulated
path. For 41732 and 76457 its "moved" counts matched the device: 6/7 and
11/12. For 910004 it gives 3/4 against 2/4 on the device. Over all 40
favourites (`0711e753` packs plus the re-home fix) it simulates 60 s for 236
figures. 4 are source-seated and stay seated. Of 232 roamers, 177 moved and
0 left their area. 83 start with fewer than 4 reachable cells, and 16 fell
from an unsupported spawn. With the export-time spawn (packs from the
figures worktree's `output/fig-close/sweep40/`, current runtime): of the same
232 roamers **216 moved**, **14** start with fewer than 4 cells, **0 fell**,
0 left their area, and 5 borrowed a seat within the 60 s.

**Round 2 on the Pixel** (2026-09-25 afternoon, `figures`-only GameTest
variants in `cmgametest`, packs from `1e18ef68`; logs in the figures
worktree's `output/fig-close/device/`):

| set | before | after |
|---|---|---|
| 71040 Disney Castle | none moved, one ended in a wall | 2/2 moved (12.7, 13.9 blocks), 0 in a wall, 0 left |
| 31141 Main Street | 2/6 moved | 4/6 moved; figures 1 and 5 stay in upper rooms the 1-block collider grid leaves 4 cells of |
| 910049 Transylvania (3 min) | one figure ended in a wall | 7/8 moved, 0 in a wall; figure 1 sat on its floor's bench for 31 s and got up; figure 7 stays (2 cells) |
| 21360 Willy Wonka | 7 of the line-up fell at placement | 0 fell (`fellAtSpawn` empty), 9/9 moved, 0 left |
| 76269 Avengers Tower (3 min) | no figure had sat on the device | first run: 3 sat and stood up (27, 36, 22 samples), two of them on a seat on another storey; after the fix (`1e18ef68`): figure 16 sat 40 samples on its own floor (1.4 against 1.6) and stood up, no seat taken across a floor, 17/20 moved, 0 left, 0 in a wall |
| creator probe (`_minifig_ref.ts --creator=starter`) | vanilla `random_stroll` | the `creator_<id>` test passed: a draft holds still, a released figure walks |

### Round 3 (2026-09-25, after the user played): cabinet buttons, pull plunger, held item, latency

User: "tap the flipper buttons (with enlarged area), ensure any held item is
not displayed, use a pulling mechanism instead of tap…tap, more responsive".
Evidence: `output/pb0924f/device/r3-*` in the pinball worktree.

- **Cabinet buttons.** `PinballTable.buttons`: round parts outside each side
  wall level with the flippers. 11374: per side a trans-clear 79850 4 x 4
  dome, a white 14769 round cap and two white 4032b round plates (#1986,
  #1608, #1987, #1988 left at u 878 w 779; #1685, #2131, #1683, #1684 right
  at w 1461), 70 LDU below the playfield. Each side ships as its own entity,
  pressed 8 LDU inward (`craftmatic:press`) while its flipper is up. The tap
  targets now sit on the buttons: outline on the camera ray, pick box on the
  level-view ray, enlarged to 4 ball radii outward / 1 inward and 6.5 along.
  The on-flipper outlines and the plunger target are gone. Device: button
  taps registered every time (8 / 8 in `r3-play`, 41 in the tap maps), also
  after the pitch had drifted to 64. The press animation is small from the
  seat and the action bar covers most of the button; GameTest proves the
  property (each target hit presses exactly its own button: [0,1] / [1,0]).
- **Held item.** Invisibility does not hide a held item. The hotbar now parks
  on the free slot nearest the middle; with a full hotbar, the middle item
  moves to a free inventory slot and is moved back on leaving (recorded on the
  player, restored after a reload too; never dropped). Device: a stick in slot
  5, seated → parked on slot 4, nothing drawn (`r3-31-holding` / `r3-32-seated`).
  GameTest: `heldBefore` stick, `heldSeated` none.
- **What the phone reports for a held or dragged finger** (measured):
  - a press held on a target: ONE `playerInteractWithEntity` (long press)
    about 0.5 s in, nothing repeated, nothing on release;
  - a drag with head turning unlocked: the player's pitch every tick
    (200 px → 18° → 61°, ~0.21°/px); the free camera stays put;
  - the stick at the ready screen: analogue, 0 → −0.88 as the finger slides
    down, 0 on release (contrary to the 2026-09-24 note that it only reports
    in play).
  So the plunger is a **pull**: while a ball waits, head turning is unlocked;
  the pull is the pitch change since the drag began over 30° and it fires
  once the pitch stops changing for 5 ticks (no release event exists). The
  stick pull fires on its exact release. `setRotation`'s pitch still does
  not take, so after a pull the pitch stays (64 in `r3-drag1`); a drag in
  either direction pulls. Device: pull 18 → 64°, "drag release at pull
  1.00", ball launched, head turning locked again.
- **Latency** (`scripts/_video_tap_latency.py`, Android pointer location on,
  60 fps recording): a quick tap reaches a visibly raised flipper in about
  100 ms (84-101 ms over six taps) — two server ticks for the hit to arrive
  and the property to come back. A press held 90 ms: 282-362 ms (the hit
  fires at release). Raising the flipper inside the hit event (`flipNow`)
  instead of on the next tick made no measurable difference (median 312 vs
  331 ms held; ~100 ms tapped): the round trip, not the script, is the delay,
  and a script cannot animate on the client from a touch.
- **GameTest** `pinball_arcade_11374` on `d57ea3c2`, only its pack bound in
  `cmgametest` (bindings saved and restored around it): PASS — held item
  hidden, slots, both button targets (only their own flipper and button),
  the drag pull (pull 0.13 → 1.0 over 8 ticks, ball −665 LDU up the lane).
  An `attackEntity` hit is delivered after the call returns, so the same
  tick reads the old angle (`sameTick` [0,0]); the next tick has it.

### Round 4 (2026-09-25): tuning hooks out, a readable press, no launch jump

- **Tuning hooks removed.** `/scriptevent craftmatic:pinball` (offsets,
  reach, pick model, camera, view, ball mode, axes, perf/log, cache/fixed,
  camlock/predict/dragpull) and its probe targets are gone; the runtime
  hard-codes the measured defaults (level-view pick boxes at the rider's
  pitch, camera on the head, free camera, cached scan, adaptive substeps,
  in-event flip, head turning unlocked only while a ball waits). The ball's
  `teleport` mode survives only as `PinballRuntimeConfig.ballMode` (tests).
- **The press is readable.** A cabinet button is drawn pressed
  `PINBALL_BUTTON_TRAVEL` (2.5) times its measured 8 LDU stroke, and it and
  its tap target's outline flash warm yellow while the flipper is up: the
  render controller's `overlay_color` reads `craftmatic:press`
  (`pressFlashOverlay`; the outline zone now declares that property and ships
  its own controller). The action bar is at most 26 visible characters in
  every phase (`<< Ball 2/3 12,340 >>`, `Ball 1/3 - drag to launch`, the pull
  bar), so the centred line no longer reaches the buttons; the final score
  moved to the title. Pixel, world 924: with the stick held left the left
  outline turned yellow and the white dome became a yellow sliver pushed
  mostly into the cabinet wall; the bar ends clear of both buttons
  (`output/polish-0925/device/s14-leftheld.jpg` in the polish worktree).
  2.5x may be more travel than needed: the dome nearly disappears.
- **No launch jump.** The sim fires from the serve point while the client
  last drew the ball on the pulled-back plunger tip (a full stroke, ~0.75
  block, behind it). The launch tick's update now starts the drawn ball where
  it was drawn, with the velocity that reaches the next update's position in
  one tick (host test: the drawn path meets the next update within 1.5 LDU;
  before, the ball jumped the whole 40 LDU stroke in one frame).

## Brick-built creatures walk on their own rig (FIG-09, 2026-12-18)

11389 Project Hail Mary's Rocky (the Eridian: a small steering wheel for a body, a dish on it, five dark tan limbs
clipped round the wheel's rim) has no minifig torso, so until FIG-09 the loose-part pass left him out as a stray
piece. `engine/creature-rig.ts` is the creature's own rig; the minifig, mini-doll and big-fig rigs are untouched.

- **The canon confirms, a general rule decides.** `set-canon.ts` names the creature and a point on its body
  (`creatures: [{ name: 'Rocky', at }]`, in its own clearly marked block). `creatureMembers` takes the box-connected
  cluster of small parts there (a base plate under its feet is never one), and `classifyCreature` must accept it:
  the BODY is what stands on the cluster's vertical axis (the median of the part centres) plus what touches it
  without reaching out; a LIMB is a part that touches the body (sampled surfaces within 4 LDU) and reaches at least
  8 LDU past it; what hangs on a limb (a held item, a lower segment) is its chain; the HIP is the centre of the
  limb's contact with the body; an ELBOW is where two placements of one limb meet. A single bent moulding (`93609`)
  is one rigid piece and gets no elbow. Fewer than three limbs is not a creature, and the parts stay in the model,
  said in the export's warnings. Nothing in an unnamed set is ever taken for an animal: a corpus census would have
  to come before turning the rule on without canon (`TODO(creature-census)`).
- **Source corrections run first.** `CreatureCorrection` rows move a placement the canon proves misplaced
  (`applyCreatureCorrections`, before the stray pass). Rocky's two `93609` arm skeletons are off his wheel rim in
  `DbixConvV3` (one 75 LDU away, which the loose-part pass dropped); the set's LXFML (`DbixConvV2`, mirrored in Z)
  clips four limbs at one radius and height in a regular pentagon with the slot at bearing 90 empty and the fifth
  limb lying 35 LDU out along it. The evidence and the derivation are in `set-canon.ts` beside `ROCKY`. A trans-clear
  tile V3 moved with the far limb is NOT moved back: nothing shows Rocky holds it.
- **Planted and turned.** `assembleCreature` turns every limb about its lift axis until its lowest point stands on
  the ground the source stood him on (Rocky's claw, held level in the set, is lowered 74 degrees; Rocky walks on all
  five limbs, as an Eridian does in the film), then turns the whole creature so it walks where no leg points along
  the walk: a rigid limb turned about a fixed hip moves its foot on a sphere, level only across its own plan line.
- **Bones.** `body`, then per limb two hinge chains at the hip (`hinge-rig.ts`, the tilt -> spin -> untilt chain the
  doors and the pinball flipper prove on the device): `leg<k>` swings the foot along the walk (axis r x d), its child
  `leg<k>_lift` raises it (horizontal, square to the leg), and `leg<k>_knee` bends a lower segment. The compiler builds
  the creature in its own frame with its origin on the ground under the body's axis (`originLdu: [0, 0, 0]`).
- **The gait** (`planCreatureGait`, `creatureGaitPose`, `creatureClientAnimations`): a wave gait, leg k's phase
  offset k/N in bearing order, duty factor 0.75 (each foot planted three quarters of a cycle; with offsets 1/5 apart
  at most two of five feet are up, so at least three are down at every moment). The cycle is the longest stride
  every leg can take within 22 degrees of swing and within 1.5 LDU of the ground at its stride ends
  (`STANCE_DRIFT_MAX_LDU`): Rocky's is 0.44 blocks, so 1.9 steps of each leg a second at the walker's realised
  0.84 blocks/s (2.7 at the 1.2 it asks for). In stance each foot's swing is solved, to first order, so the foot
  travels back at exactly the body's speed and the lift hinge holds it level; the phase is the distance walked
  (`query.modified_distance_moved` / 3.88, the Pixel-measured units per block), so the feet hold still on the
  ground at any speed. A turn on the spot adds the arc the feet would sweep (`v.cr_turn`), so a turning creature
  shuffles. The body dips 0.6 LDU at each footfall and sways 1.5 degrees once a cycle; standing still, the amount
  fades and every foot settles on the ground.
- **Walking.** The figure walker (`scripts/figures.js`) drives a creature like any figure, with its type's own
  tuning (`typeTuning`, `creatureFigureTuning`): a step up or down of at most 0.8 of its hip height (Rocky: 0.47
  blocks against a minifig's 0.6) and no chairs. The behaviour carries the family `craftmatic_creature`.
- **Checked offline.** `test/creature-rig.test.ts` (the rule, the plant, the schedule, a planted foot's slip under
  5 percent of the stance through the bones' own composition, the Molang against the TypeScript pose, the canon
  correction, the walker's step limit) and `test/creature-11389.test.ts` (corpus: the exported pack's five limb bones,
  the shipped walk posed through `boneTransforms`, and the simulator's `figuresLive` with the `creature-walks` and
  `creature-grounded` invariants: Rocky walked 115 blocks in 5 minutes on pack 1f76bacc, never in a solid or over a drop).
- **Not proven:** how the device draws it. The hinge chains and `query.modified_distance_moved` are device-proven
  elsewhere; Rocky's walk, its cadence, the turn shuffle (`query.body_y_rotation`, `query.delta_time` in
  `pre_animation`) and the planted claw have never been seen on a phone. At wand sizes under 100 % the gait slips in
  proportion, as the minifig's does (the walk is planned at the compiled scale; `TODO(creature-size-gait)`).

## Rail vehicles on the coaster engine (2026-09-25)

A train is the coaster with a driver. There is ONE ride engine:
`rideSubstep` (`engine/bedrock-coaster.ts`) is the per-substep speed step
that the pack runtime (`coasterRuntime`, which receives it as an argument
because it is serialised by `.toString()`) and the walk preview
(`coaster-preview.ts`) both call. Track routing, car attitude
(`coasterCarAttitude`), boarding, the rider camera and the placement are
the coaster's, unchanged. What differs is data:

- A railway route carries `physics: RAIL_TRAIN_PHYSICS`, whose `DRIVER`
  block switches the step from gravity-only to driven: the rider's stick
  (`inputInfo.getMovementVector().y`, read against the train's FIXED nose,
  never its motion) accelerates at 3 blocks/s² to a 12 blocks/s top speed,
  brakes at 6 against the motion, and reverses only from rest. Nobody at the
  controls: a 6 blocks/s² park brake. No chain, no inversion floor, no
  minimum speed, no station dwell. An open end is a buffer stop that holds
  the whole end car on the line (`cars.endInset`), not the coaster's shuttle
  reversal. Its cars prompt "Drive the train".
- Without `DRIVER` the step is the shipped coaster formula in the same
  floating-point order: bit-identical over 20,000 sampled states
  (`test/rail-track.test.ts`), and the SHIPPED 10303/10261 runtimes replayed
  through the refactored `coasterScript` give the same digest over 4,000
  ticks (10303 `c3b205e9…`, 10261 `0b2f11a5…`;
  `bun scripts/_coaster_replay.ts <pack> --rebuild`).

### Track: railway moulds on the rail-top centreline

`coaster-track.ts` routes railway moulds as a second profile family
(`CoasterTrackProfile.family = 'train'`), measured on the library meshes:
53401 / 2865 / 74746 straights (rail heads z ±50, top y −16, ends x ±160),
53400 / 2867 / 74747 curves (both heads are circles about (0, −800): the
centreline is R 800 over 22.5°), 85976 (R 480 over 45°, gauge 60), and loose
4.5V/12V rails (3228a/b/c) paired one gauge apart (100; 60 for mine-cart
track). Checks: 16 synthetic 53400s close one circle; 4559 closes a
26-mould circuit, 4558/10001 a 20-mould one. Not routed: points, crossings,
12V curves, the 53834/85977 ramps and the monorail — they break a line into
open routes, and the audit names them.

### Cars: a connected body over its running gear

`detectCoasterAssemblies` runs a railway branch only where a railway route
exists (a coaster set is detected exactly as before): running gear is every
`Train Wheel …`, self-wheeled or plain wheel part; everything that is track
(moulds, sleepers, points, loose rails) and every brick whose top is at or
under the rail heads within 200 LDU of the line (a display's track bed) is
scenery. The rest is clustered by contact with the gear and the couplers
(magnets, buffer beams) left out, so coupled cars separate; a body with two
gear units at least 20 LDU apart under it is a car, its widest brick the
chassis frame, and it must stand square over the line (≤ 30 LDU lateral,
≤ 120 LDU above the rail top). The pipeline keeps a train on its own track
off the free-vehicle path (10277 is titled "Locomotive"), keeps it at
minifig scale (`planAddonScale`: railway gauge is the minifig railway's),
never puts the fabricated coaster cart on railway track, and leaves a train
that fills its display line in the build.

### Audit (`bun scripts/_rail_audit.ts [--all]`)

None of the 40 favourites has railway track: 10261, 10303, 10341, 60380 and
76417 carry coaster track only, the rest no rail. Over the whole index
(10,169 sets read), 45 sets stand a train on its own railway track, 179
have a train with no track in the source (it stays a wheeled vehicle or
the build), 45 have track and no running gear, 19 track and train apart.

| set | source | line | train found | what it does (replay host, 60 s) |
|---|---|---|---|---|
| 4559 Cargo Railway | IOModel2V2 | 9V circuit, 26 moulds, 8,225 LDU | 2 cars (2972 bases), 2 riders | laps at 12 blocks/s on full stick; brakes and reverses on the stick |
| 910044 Wild West Train | IOModel2V2 | open, 8 × 53401, 2,560 LDU | loco, tender, car; driver and guard | runs 22 blocks between its buffers |
| 10277 Crocodile Locomotive | OMR | open, 4 paired 3228c, 1,280 LDU | 1 car of 1,050 parts (the articulated loco as one body) | 2.25 blocks of play: the loco fills its display track |
| 60052 Cargo Train | EurobricksTopic | open, 7 moulds | 4 cars | stays in the build: the 2,320-LDU train fills its 2,240-LDU line |
| 21344 Orient Express | IOModel2V2 | open, 9 paired 3228c | 1 body of 2,138 parts | the whole train is one connected body (no coupler parts to split at) |
| 4204 The Mine | IOModel2V2 | open, 4 paired 3228c (gauge 60) | 1 cart joined to a rock | cart welded to scenery by contact |
| 4558 Metroliner | LDR | 12V circuit, 20 moulds | none | its 12V axles-with-wheels leave no body over two gear units |
| 60198, 60197, 4512, 7938, 10254, 71044, 60098, 60051 … | Mecabricks / Eurobricks / some LDR | none | — | **source defect**: see below |

**Mecabricks and LXF-converted sources place railway track 90° off the
LDraw part.** Adjacent 53401/2865 straights 320 LDU apart step along the
part's LOCAL Z in 12 of 13 MecabricksLDR and 6 of 6 EurobricksLDR sources
with straights; the library part runs along local X (authentic LDR/OMR/
IOModel2V2: 11 of 12 along X). So those sets' track is drawn as a ladder of
crossways pieces in the viewer too, and nothing routes. This is a converter
alignment row for 53400/53401 (clego), not something the router should
guess around; `output/rail-0925/frame.ts` is the tally.

**On the device (GameTest `train_<id>_<n>`, Pixel, 2026-09-25, packs at
`260accca`):** 4559's circuit and 910044's open line both PASS. A simulated
player boarded the lead car (`interactWithEntity`), the stick hook drove it:
forward 2 s 5.23 blocks at 5.2 blocks/s (the rail's 3 blocks/s²), stick back
brought it to rest after 18 ticks and then drove it the other way (4559 27.7
blocks up to 12 blocks/s; 910044 12.5), and 910044 ran to its buffer and
stopped there on the line (tick 84 of 400). Parked with nobody driving, it
did not creep. Evidence: the vehicle worktree's
`output/vehicle-0925b/device/gt-4559/`, `gt-910044/`.

Open: a REAL rider's stick on a train is still unmeasured (the GameTest
drives through the hook; placing a railway set in world 924 needs the
wand's form); seat for a train car with no posed rider is the compiler's
mid-height default (inside a loco body); an articulated loco or a train with
no coupler parts is one rigid body (fine on the straight display lines
above, wrong on curves).

## Spaceship controls, never stuck, free look (2026-09-30)

The user's words, for the five-year-old on a touch phone: "Flight u/x and
controls needs to be more like spaceship less like flight simulator - it's
too easy to get fully stuck in place by hills / blocks and there should be
a way to go straight up or backwards for milano and x wing and other ships -
and all vehicles should allow you to move the camera around instead of
locking you in place. If you stop moving camera it should semi gradually
automatically turn to point in the direction of travel (forward) while
moving." Code: `web/src/engine/bedrock-vehicle.ts` (`flightStep`,
`resolveMove`, the runtime), `web/src/engine/vehicle-free-look.ts`, the
camera runtime in `playable-addon.ts`; numbers and reasons in
`docs/physics-architecture.md` §4.6 and §9.

### The controls a child uses

| vehicle | stick forward / back | stick left / right | Jump | other |
|---|---|---|---|---|
| ship (every scripted aircraft: 7140, 76286, ...) | fly forward / straight BACKWARDS | turn, at rest too | straight UP | back + Jump, or a Jump pressed while the view looks down (25 degrees), straight DOWN; hands off it stops and hovers; got out of in the air, it floats down and parks |
| car, hover craft | drive / brake, reverse | steer; stopped, turn on the spot | boost | slides along walls, steps round trees, scrambles up to 2.15 blocks (two-block kerbs and pits) |
| boat | throttle / astern | rudder | boost | deflects round posts, slides along piers |
| every scripted vehicle | | | | DRAG the screen to look around; let go and while moving the view swings back behind the nose after 1 s (95 % in ~1.8 s more); at rest it stays; hotbar slot 9 is the view from the seat, a camera at the driver's eye that looks round and swings back to the front (yaw and pitch) the same way; either view starts on the nose |
| rotorcraft, Nimbus (native) | forward / back along the BODY's heading (quirk `hover-stick-body-frame`, Saga 30m) | strafe (since 2026-10-07; it turned under `player_relative`) | climb | a DRAG steers: the driver script turns the body by the drag every tick and the chase camera looks along that heading (`craftmatic:native_heading`, 2026-10-11), so the view IS the direction of travel; the rider is held in the default control scheme, where a drag turns the look the driver reads, so "look down + Jump" dives (HUD `DRAG: STEER`); back + Jump descends too. Left to Bedrock's controller the body chased a look the seat carried round with it and spun for ever (Saga 30l); left unturned it flew 94 degrees off the view (Saga 30m) |

Sneak stays the dismount on every vehicle, so "down" had to be a
combination: the Nimbus's own back + Jump and look down + Jump, so one rule
holds on every flying thing in a pack. The HUD hint (first 5 s aboard) now
says `STICK: FLY + TURN · JUMP: UP · BACK + JUMP: DOWN · DRAG: LOOK`; a
ship's HUD word is `FLY`, with `[UP]` / `[DOWN]` / `[LIFTING OVER]`; a car
shows `[CLIMBING]` while it scrambles and `[BLOCKED: TURN OR BACK UP]` only
where nothing gets it through. The old ship's explosion sound on a crash is
gone (a child bumps into things all the time): a soft thud.

### What changed under it

- **`flightStep`** is no longer a flight model (throttle, elevator, stall,
  take-off run, landing roll): thrust along the heading, a turn rate, a
  vertical speed. The old model's numbers are in git history at `90b6c0b0`.
- **`resolveMove`**: a move the swept footprint blocks is retried as a
  climb (ships first), a sidestep when only one half of the footprint meets
  the block, a slide along one world axis, a rise in place; only then
  blocked (keeping a clear turn or vertical move). A car's sweep band is now
  LEVEL (a nose-up car on a kerb's edge let its body through the edge); a
  ship's still tilts.
- **Free look**: scripted seats `lock_rider_rotation` 181 (was 0); the chase
  camera orbits by offsets `freeLookStep` keeps from the rider's look
  changes, net of the vehicle's own turn whether the device carries the
  rider's yaw round or not. Nothing moves the player in the chase view, so
  the ease cannot fight the client. The camera writes the view's pitch to the
  vehicle (`craftmatic:look_pitch`) for the ship's look-down + Jump.

### The cockpit view is a camera; native seats look round (2026-10-07)

Saga 30j (`output/device-round-2026-10-07j/saga/`): the chase free look
passed on 42172, 7140, the 10797 car and 60221, but the cockpit view (hotbar
slot 9) never came back to the front - the McLaren stayed 56 degrees off its
nose, the X-wing 17, and the X-wing opened looking up at its canopy - and
back on slot 1 the chase camera resumed where the drag had left it. CMCAM
shows why: `riderYaw` held 11.9 through every `recentring` sample while the
McLaren drove at 19 blocks/s. `setRotation` on a rider of a lock-181 seat
does nothing on 26.52, and the runtime then read its own expected turn as an
opposite drag. The cockpit view is now a free camera at the driver's eye
(`cockpitCamera`, vehicle-free-look.ts): the vehicle's pose
`COCKPIT_TICK_LAG` ticks back (the coaster's measured client lag), eased
0.1 s, turned by the same offsets as the chase camera, so a drag looks round
and the view eases back to the front in yaw and pitch; the rider is invisible
while it is theirs; a switch of view restarts the free look on the nose. The
eye is the seat plan's (`VehicleCameraConfig.eye`), so the cockpit view and
`_cockpit_view.ts` show the same point.

The chase camera no longer ends behind a wall (Saga 30j `s68`: a ship parked
tail-first by a wall, the wall's texture filling the view): the line from the
vehicle's pivot to the camera is marched every 0.25 block and the first solid
block pulls the camera in to 0.3 short of it, plants, the headlight's light
block, rails, carpets and the like seen through (`CHASE_PASSABLE_BLOCKS`).
The pull is eased like every chase move (0.15 s).

The Nimbus (a native hover mount) ignored drags while ridden, so its HUD's
"LOOK DOWN + JUMP: DIVE" could not be done: its seat held the rider at
`lock_rider_rotation` 0. Every vehicle seat is 181 now (quirk
`native-mount-locked-look`); back + Jump still descends. Its HUD's ALT read
the world y (`ALT -59` on the ground); it is the height over the first solid
or liquid block under it now (`DRIVER_ALT_SCAN_BLOCKS`, `--` past 64 or over
an unloaded block), as a ship's. CMVT for a native mount logs `riderPitch`
and `descending`, so the next round can see a drag reach the dive.

### The cockpit eye, the first mount and the Nimbus's drag (Saga 30k, 2026-10-07)

Round 30k (`output/device-round-2026-10-07k/saga/notes.md` items 4-6) found
three camera faults; the code fixes are offline-tested, not yet ridden.

- **The cockpit eye ran ahead of the drawn seat at speed.** At the coaster's
  1.5-tick lag the McLaren's eye sat over the front of its hood at 43 mph
  (2.3-3.0 blocks ahead, `r19-cmp.jpg`) and the X-wing's 2-3 blocks up its
  nose at 40 mph (`r20-strip.jpg`); at rest both were on the seat. The lead
  grows with speed, so it is a lag: lead = speed x missing lag
  (`cockpitEyeLead`), and the readings put the lag that cancels it at
  3.9-4.6 and 3.7-4.9 ticks (`cockpitLagFromLead`). `COCKPIT_TICK_LAG` is 4
  (quirk `cockpit-draw-lag`). `bun scripts/sim.ts <packs> --scenario=vehicles`
  drives every scripted vehicle at full stick in the cockpit view and fails
  `cockpit-eye-on-seat` when the camera's target is more than half a block
  off the eye on the pose 4 ticks back. The coaster's own per-tick camera
  keeps its 1.5 (a different camera; not re-measured).
- **The first mount opened the chase camera where the player had been
  looking** (both ships showed the rider's face, `s32`, `s50`), until a slot
  switch. CMCAM shows the device turning a mounting rider's yaw onto the
  vehicle's within ~4-12 ticks (`riderYaw` 0 -> -180 on a ship at -180), and
  the free look read that turn as a drag of up to 180 degrees (quirk
  `mount-snaps-rider-yaw`). A mount now settles (`MOUNT_SETTLE_TICKS`): the
  look is re-read until the rider sits on the heading for two ticks, at most
  a second. The vehicle course boards a child looking at the vehicle's face
  and fails `free-look` if the camera opens off the nose.
- **The Nimbus ignored drags at seat lock 181 as at 0.** The cause was the
  control scheme: the camera runtime held a native mount's rider in
  `player_relative`, under which a touch drag rotates the CAMERA only
  (Microsoft Learn, "Control Schemes"), and our script camera ignores it - so
  `riderYaw`/`riderPitch` never moved, and "look down + Jump" climbed. The
  X-wing and McLaren riders, in the default scheme, read the same drags.
  Every rider is in the default scheme now (`RIDER_SCHEME = 'clear'`): a drag
  turns the look the Nimbus flies along, the stick's left/right strafes, and
  the HUD says `DRAG: STEER · JUMP: CLIMB · LOOK DOWN + JUMP: DIVE` (the hint
  line: "Drag to steer, Jump climbs, look down + Jump dives, sneak gets
  off"). The simulator's core invariant `rider-drag-reaches-look` fails any
  rider held in `player_relative` or `camera_relative`.

### The Nimbus's spin, the cockpit lag re-bracketed, the boom scaled (Saga 30l, 2026-10-08)

Round 30l (`output/device-round-2026-10-07l/saga/notes.md` items 2, 4, 6)
rode the 30k fixes. The first mount, the slot-9 recentre, the chase free
look, the hop and the Nimbus's dive and strafe passed; three faults are
fixed offline here, not yet ridden.

- **One swipe spun the Nimbus for ever.** The drag now reaches the look
  (riderPitch -36 -> 52, Jump dived), and a 400-px swipe at rest set the
  cloud turning at 6.5 degrees a tick (130 degrees/s; 10.6 at 200 %) for
  40 s with no input, `riderYaw` a constant 45 degrees AHEAD of the cloud,
  until a swipe the other way stopped it (CMVT 22:01:28-22:02:02,
  `frames/nim200-spin-sheet.jpg`). Two device facts make the loop: Bedrock's
  hover controller turns the mount toward the rider's reported look by
  0.144 of the offset a tick (quirk `hover-turn-chase`), and the device
  turns a lock-181 rider's look round WITH the mount, ~6 ticks late (the
  carry, quirk `rider-yaw-lag` - the X-wing's rider followed four
  script-teleported turns the same way, 33 degrees behind at 4 degrees a
  tick). So the offset a swipe opens is a constant of motion: the 84-degree
  swipe less six ticks of carry at 6.5 is the 45 the log shows, to the
  degree. No turn of the mount can close it; only the finger can. The view
  and the flight are the look (the chase camera follows it, the controller
  flies along it); the body's heading is only what is drawn. The driver
  script (`vehicle-driver.js`) therefore owns that heading and writes it to
  the mount every tick (`nativeSteerStep`, vehicle-free-look.ts), which
  undoes the controller's chase each tick: a swipe turns the view by the
  swipe and the turning stops with the finger. The body does NOT follow the
  swipe - under the carry any turn of the body turns the view with it, so
  following a 90-degree swipe would turn the view 180. Whether a script-set
  turn carries the look like the native turn and the teleport do is the one
  open question, so once per mount, after the seat's settle and half a
  second of still finger, the script probes: it turns the body 12 degrees,
  reads 0.8 s later whether the look followed (the carry: the body stays
  put from then on) or stayed (free, read twice before it is believed: the
  body then follows every swipe at 9 degrees a tick, so the drawn cloud
  faces where it flies), and takes the turn back either way; a finger
  moving in the wait makes it try again the other way, at most four times.
  CMVT carries `steer: { heading, off, verdict, tries, probing, budget }`.
  The simulator models the chase and the carry (`physics/systems.ts`) and
  reproduces the spin on the 30l pack: `bun scripts/sim.ts <packs>
  --scenario=regressions --new=<dir>` case `nimbus-spin-30l` (old:
  `mount-steer-stops`; new: the view turned 84, the body 0, stopped).
  Device: summon `dragonball_cloud`, `/ride`, wait 3 s (the probe: a
  12-degree nudge of the view and back under the carry), one 400-px swipe:
  the view turns ~80-90 degrees and the cloud STOPS; CMVT `steer.verdict`
  reads `carried` (the measured expectation) or `free` (then the body
  follows the swipe too and a drawn-cloud check is due). An `unknown` after
  four tries means the finger never rested long enough.
- **The cockpit eye now trailed the seat.** At lag 4 the McLaren's eye at
  36-43 mph sat behind the cabin (the view framed by grey pillars, the hood
  through the gap, `frames/r17-mcl-ck-sheet.jpg` f007-f011) and the X-wing's
  inside its fuselage (flat grey faces, `r18-xw-ck-sheet.jpg` f007-f014);
  at 1.5 (30k) both had run ahead. Each frame was matched against the
  offline cockpit picture at half-block eye shifts
  (`bun scripts/_cockpit_view.ts <pack> --out=<dir> --shift=0,0,<z>`): the
  30l frames are the eye ~1 block behind the seat (McLaren -0.7..-1.3,
  X-wing -0.95..-1.55), the 30k frames +1.5..+2.5 and +1.5..+2 ahead (the
  30k notes' 2.3-3.0 was high: at +2.5 the picture is sky alone). Lead =
  speed x missing lag, so the cancelling lag is 3.1-4.1 / 2.65-3.3 (McLaren
  30k / 30l) and 3.05-3.85 / 2.3-2.95 (X-wing): the two rounds' brackets
  touch rather than overlap, and 3 is inside or within a read's slack
  (+-0.3 block, +-0.35 tick) of all four; `COCKPIT_TICK_LAG` is 3 (quirk
  `cockpit-draw-lag`). Device: at 43 mph the McLaren's slot-9 view is the
  dashboard with the hood beyond (the picture at shift 0), the X-wing's the
  canopy pair and the nose; a residual of up to half a block either way is
  inside the brackets.
- **The chase boom did not scale.** `chase()` used the 100 % `chaseRadius`
  at every size: the 50 % Milano was a toy, the 200 % had its wings off
  screen, at 400 % the camera stood on the hull (`r04-mil400-strip.jpg`).
  The boom, its height and the pivot are now times the vehicle's
  `minecraft:scale` (read as the seat code reads it), the boom capped at
  `CHASE_BOOM_MAX_BLOCKS` 48 - under the ~70 blocks past which no actor
  draws; the Nimbus has the same script camera (its seat's declared
  `third_person_camera_radius` 5/10/20 showed no effect on the Saga and
  nothing relies on it, quirk `seat-camera-radius-unobserved`). Device: the
  Milano's wingspan on screen the same width at 50, 100 and 200 % and a whole
  ship at 400 %.

Round 30m (Saga, 2026-10-08) found both fixes above short; fixed offline
2026-10-11 (`output/fix-flight-1011/`, regression cases now normal guards):

- **The Nimbus could not be steered (FIG-08, `nimbus-steer-30m`).** After a
  swipe turned the view, holding forward flew along the BODY, 94 degrees
  off the view (CMVT 01:17:51: look 107, body 0, forward 13 degrees off the
  body): the hover controller moves the mount by the stick in its own frame
  (quirk `hover-stick-body-frame`), and with the probe's verdict `carried`
  the driver never turned the body. Under the carry the look's offset from
  the body is every drag ever made, so the rider's own look can never be
  the flight direction; the heading can. The body now follows every drag
  (9 degrees a tick, any verdict), the driver writes the heading to the
  mount's `craftmatic:native_heading` (`NATIVE_HEADING_PROPERTY`), and the
  chase camera looks along it with the rider's pitch (look down + Jump
  still dives). The drag reading tries carry lags 6..8
  (`RIDER_YAW_LAG_SLACK_TICKS`): read at 6 alone, a carry landing later
  feeds a following body into a slow endless spin. Sim on the new pack:
  one 400-px swipe turns the view and the body 94 degrees and stops; 3 s of
  forward flies 14 degrees off the view (the controller's chase of the
  carried look before the heading is written back - the device's 13-14,
  `TODO(nimbus-chase-residual)`). The cockpit view (slot 9) of a native
  mount is still the rider's own first person, i.e. the carried look
  (`TODO(nimbus-cockpit)`). Device: summon, `/ride`, wait 3 s, one swipe:
  the view and the drawn cloud turn together and stop; forward flies where
  the view looks; CMVT `steer.heading` follows the swipe.
- **The 400 % Milano's chase camera showed the LOD hull (VEH-06,
  `milano-chase-400-30m`).** The 48-block boom with its height stood 58
  blocks from the root, past the ship's 54-block LOD switch
  (camera-to-ROOT, quirk `lod-switch-camera-root`): the coarse hull filled
  56 % of the view. Every chase camera now stands within `maxRootBlocks` of
  its root (`chaseMaxRootBlocks`: the planned switch, or the 70-block draw
  ceiling with no hull, less `CHASE_LOD_MARGIN_BLOCKS` 4), the boom and its
  height shortened together. Sim (Saga client): 400 % at 50 from the root,
  the ship drawn in full, 28 % of the picture; 200 % 50.7 -> 50; 50/100 %
  unchanged. The 400 % ship (72 across) no longer fits the frame from 50
  blocks (screen x -2.49..2.49, the camera 18.6 over its tail;
  `TODO(chase-400)`: a tighter framing or the cockpit view by default at
  300/400 %). Device: 400 % chase shows the full-detail ship, no cuboid
  hull.

### Native evidence and remaining assumptions (quirk `rider-free-look`)

Saga's Milano chase-view test on a lock-181 seat records horizontal drag:
`yawOff` changes 32.2 to -66.4 degrees while vehicle yaw stays 150.8.
The released offset holds at rest; moving then enables `recentring` and
reduces the offset toward zero (content log + recording in the fidelity-audit
worktree's `output/device-zero-plane-20261005/`, ignored local evidence, may
be gone). This settles orbit/hold/recenter and the
stationary vehicle heading for that class/view only. Pitch drag, turning
rider-yaw lag, other vehicle classes and cockpit `setRotation` remain
unmeasured; pinball's lock-0 yaw result is not a lock-181 cockpit test.

The simulator cannot supply touch-input proof (a simulated player's look is
not a drag). Use a native recording plus telemetry for the remaining cases:
`/scriptevent craftmatic:vehicle_telemetry fast` (`CMCAM` lines: `riderYaw`,
`yawOff`, `pitchOff`, `dragging`, `recentring`; `CMVT` lines: the vehicle's
`yaw`, `how` = the collision response).

### The GameTest course

`vehicle_<id>_<n>` for a ship now runs `up` (Jump 2 s), `hover`, `forward`,
`stop`, `backward`, `turn_in_place`, `down` (back + Jump 6 s) and checks
`goesStraightUp`, `hovers`, `forwardMoves`, `stopsHandsOff`,
`reverseMoves`, `turnsInPlace`, `goesStraightDown`. The post check is
`clearsPost` for every class: the vehicle stops at the post, or passes it
stepped clear to one side, or (a ship) over its top - never through it
(`stopsAtPost` until 2026-09-30, when the collision response began stepping
round posts).

## Vehicle operation: cars, boats, planes, measured (2026-09-25)

Code: `web/src/engine/bedrock-vehicle.ts` (flight and boat models, the drive
animation, the scripted-vehicle runtime), `playable-addon.ts`
(`behaviorEntity`, the car/rotor driver and the camera), the compiler's
`vehicleRig` (`ldraw-entity-compiler.ts`). Constants, units and the DRY map:
`docs/physics-architecture.md` §4.6 and §9. Evidence:
`output/vehicle-audit-0925/` in the vehicle worktree (GameTest logs
`gt-base/`, `gt-v2/`, `gt-v3/`; real drives `real-v2/`, `real-v3/`).

### How each class is measured now

- **GameTest vehicle course** (`vehicle_<id>_<n>`,
  `bun scripts/_gametest_pack.ts <pack> --only=vehicles`): a 64 × 64 arena
  (land, a pool a block lower, a half slab and a full step on lane B). The
  vehicle is spawned, a simulated player boards it (`interactWithEntity`)
  and it runs phases sampled every 2 ticks: settle, forward/ahead, coast,
  reverse/astern, a held turn, the class's Jump, steps (car), take-off,
  climb, turn, approach and roll-out (plane), rudder, boost, shore and back
  off (boat), a second rider where there is a seat. One `CMGT VEHICLE_PHASE`
  line per phase and a `CMGT VEHICLE` verdict.
- **A simulated player's stick never reaches `inputInfo`** (every sample read
  0, 0 while it drove, 2026-09-25), and neither `lookAtLocation` nor
  `setRotation` aims a riding one (the camel car always drove across the
  course, off the arena). A native mount is driven by the simulated player
  itself; a scripted one through the runtime's hook
  `/scriptevent craftmatic:flight_input {"x":0,"y":1,"jump":false,"ticks":40}`.
- **Simulated speeds are not a real rider's.** GameTest drove the car at
  43.6 blocks/s; a real rider reads the HUD. Real drives therefore log
  telemetry: `/scriptevent craftmatic:vehicle_telemetry on` writes one
  `CMVT {json}` content-log line per second per vehicle (position, yaw,
  speed, the stick and Jump as the script sees them).

### Before → after, per class

| class | before (measured, Pixel) | after (measured, Pixel) |
|---|---|---|
| **Car** (was the native camel controller) | movement 1.05: a real rider at HALF stick read 44.8-65.8 mph (20-29 blocks/s), GameTest 43.6 blocks/s at full; **on a straight stick the car drove circles**: under `player_relative` the rider's yaw turned by itself ~36 degrees per 4 ticks (car yaw 69 → -125 → -36 in 2 s) in every camera mode, cockpit view included; under the game's default and `player_relative_strafe` schemes it drove straight but the stick's left/right slid it SIDEWAYS without turning it; it stopped dead on release (2.3 blocks from 43 blocks/s); no wheel motion | scripted `carStep`: 19 blocks/s (42 mph) at full stick, brake then 5 blocks/s reverse, coasts down at 2.5 blocks/s² hands off, steering that bites with speed (full lock by 5 blocks/s, fading to ~43 degrees/s at the top), Jump boost to 26 for 1.5 s, eases up one-block steps, stops at a wall, falls off an edge, crawls through water; slope pitch, body roll out of a turn, spinning and steering wheels; a passenger seat behind the driver on any car 3.5 blocks or longer. Device: see "The scripted car on the device" below |
| **Boat** (was the camel over `minecraft:buoyant`) | floated (dy 0) but crawled at **1.6-1.8 blocks/s** on water whatever its movement; `simulate_fluid_physics` rejected by the 1.26.30 schema (a `[Json][error]` at every pack load); 60221's yacht sailed SIDEWAYS (nose voted across the deck) | scripted `boatStep`: **8.0 blocks/s** ahead, 12 on the Jump boost (3 s, then 4 s cool-down), 2.5 astern, coasts down on the water's drag (13.7 blocks from 8 blocks/s), rudder 119 degrees in 3 s at speed and a little at rest, stops at a shore (GameTest `beaches`, a real rider stopped at the pool's edge with the stick held) and backs off it; draft 12 % of its height; swell drawn as heave, roll and pitch. GameTest 9/9 checks on 60221 and 10365; a real rider's Jump boosted and did NOT dismount |
| **Fixed wing** (was the Happy Ghast hover controller) | GameTest: a simulated Jump never climbed (0 blocks); it flew where the camera looked, hovered with no take-off speed, stall or landing | scripted `flightStep`: Jump is the throttle (cruise power by itself aloft), take-off at 10 blocks/s after about 15 blocks of run, stick back climbs (39 blocks in 3 s at full stick on the Milano), forward dives, left/right banks and turns (162 degrees in 3 s), stall below 7 blocks/s, landing and brakes to a stop. GameTest 5/5 on 76286 and 7140. A real rider: Jump held 4 s took off (speed 0 → 19.3 blocks/s, ALT 5) without dismounting, cruise 23.2 blocks/s, stick back pitched to 39 degrees, stick right turned right |
| **Rotorcraft** | unchanged: the Happy Ghast hover (a title naming a helicopter, copter, drone...) | unchanged, plus the drive animation (nose dips with speed, banks into a turn) |

### Controls (phone, keyboard, controller)

The joystick is the movement stick (WASD / left stick); Jump is the touch
Jump button (Space / A); Dismount is the touch Dismount button (Shift / the
controller's sneak) - on every vehicle, because each keeps a controlling
component that makes Jump an input (a plain rideable dismounts on Jump,
pinball 2026-09-24).

- **Car**: stick forward/back drives, brakes and reverses, left/right
  steers; Jump boosts. The 10300 time machine is a scripted car too (since
  the second round, 2026-09-25): its time circuits set its top speed just
  past the armed jump speed and show the circuit on the HUD.
- **Hover craft** (a title in `HOVER_WORDS`: 75397's sail barge, a
  speeder): driven like a car, floating a block over land and water alike.
- **Boat**: stick forward/back is throttle and astern, left/right the rudder;
  Jump boosts.
- **Plane / ship** (since 2026-09-30, "Spaceship controls" above): stick
  forward flies forward, back flies straight backwards, left/right turns
  (at rest too); Jump straight up; back + Jump, or a Jump pressed while the
  view looks down, straight down; hands off it hovers. The flight model
  this replaced (Jump throttle, elevator, stall) is described in the table
  above as it was measured on 2026-09-25.
- **Helicopter**: stick to fly and turn, Jump climbs, stick back + Jump
  descends, and so does look down (past 25 degrees) + Jump.
- **Stick sign, measured**: pushing the stick RIGHT reads
  `getMovementVector().x` = -0.44 to -0.78 on the Pixel (Minecraft's +x
  strafe is LEFT). `FLIGHT.STICK_X_RIGHT` / `BOAT.STICK_X_RIGHT` = -1.
- **Camera**: every rider gets the script's chase camera; hotbar **slot 9**
  swaps it for the cockpit view (the rider's own first person), any other
  slot brings it back. Since 2026-09-30 a drag orbits it (free look) and it
  eases back behind the nose a second after the last drag while moving
  ("Spaceship controls, never stuck, free look" above). A scripted vehicle's boom follows the VEHICLE's
  heading and trails along its nose in 3D (a climbing aircraft stayed under
  the frame's edge with a level boom), and the rider keeps the game's
  default control scheme so the stick's left/right reaches the script as
  input. The camel car's tuning hooks (`craftmatic:vehicle_scheme`,
  `vehicle_camera`) were removed with the camel; only a rotorcraft still
  rides natively (held in `player_relative` until 2026-10-07; in the default
  scheme since, so a drag steers it: "The cockpit eye, the first mount and
  the Nimbus's drag").
- **Lights**: at night a light block runs ahead of the nose of any driven
  car, hover craft or boat (no more night vision); the HUD shows `[LIGHTS]`.
- **HUD** is ASCII: the Pixel's HUD font drew the vehicle emoji and U+FE0F
  as empty boxes.

### Wheels, seats, facing

- **Road wheels** (`vehicleWheelAssemblies`): wheel and tyre placements
  whose boxes share at least half the smaller one's volume are one wheel (a
  rim set in along its axle still joins its tyre; twin rear wheels stay two);
  the axle is the box's thinnest side and must be horizontal and across the
  travel axis. 10337 `.io`: 12 placements → 6 wheels (its IOModel2V2 first pick: 10, see the traps); 42172: 8 → 4.
- **Seats**: the model's free seat moulds (not the driver's, none a figure
  sits on) become passenger seats; with none, a car or boat at least 3.5
  blocks long gets passengers behind the driver (one on a car, up to three
  on a ship, a block or two apart).
- **Facing**: a car or boat with a decisively long footprint (≥ 1.3×) keeps
  its nose on the long axis; the votes only choose the end.

### The scripted car on the device (42172, `f06405e7`)

- **GameTest** (`gt-v5/42172/device/`): 8/8 checks. Ahead 30.7 blocks in
  3 s with 0 sideways (top 19.0 blocks/s); coasts 33.6 blocks after release
  (15.6 blocks/s after 2 s; it rolled off the arena's edge and dropped 4.5
  blocks, which the fall handled); reverse 5.0 blocks/s; a held right turn
  155 degrees in 3 s; the boost to 20.8 (40 ticks from rest); lane B's slab
  and step climbed (dy +1); a second rider seated.
- **A real rider** (`real-v5/car-cmvt.txt`): straight stick (y 0.33 → 0.75,
  x ≈ 0): yaw held at exactly 0 while speed rose 1.05 → 14.3 blocks/s;
  released, it coasted 14 → 6 blocks/s over 3 s (the camel stopped dead);
  forward-right (x -0.30 → -0.49): yaw 0 → 10 → 36 → 68, a right turn;
  back (y -0.53): -2.6 → -3.6 blocks/s astern. Against the camel's same
  straight drag (yaw 69 → -125 → -36), the four-scheme A/B that proved no
  scheme could steer it is in `real-v4/scheme-ab-cmvt.txt`.

### Recordings (world 924, 2026-09-25, `recordings/`)

- `cm-car-0925b.mp4` (42172, scripted): 19-33 mph ahead with the chase
  camera straight behind, 18-27 through a forward-right turn, a coast from
  22 to 14 mph, `[REV]` at 6-7 mph, then `[BOOST]` to 45-47 mph.
- `cm-boat-0925b.mp4` / `cm-boatlong-0925b.mp4` (60221, scripted): up to 13
  mph sitting at the waterline, a visible lean in the turn, a stop at the
  bank with `[SHORE AHEAD]`; a boost down the 60-block pool at 22 mph that
  stopped at the far wall.
- `cm-plane-0925b.mp4` (76286, scripted): take-off run to 43 mph and ALT 2
  in about 4 s, a climb to ALT 36 by 11 s, a clear right bank of about 25
  degrees, gentle forward pulses down to ALT 13; the 3D boom kept the ship
  centred through the climb and the bank (the level boom of the earlier
  `cm-plane-0925.mp4` lost it to the frame's edge).
- A touch stick pushed to its rim reads 0.816, not 1 (a full-stick car held
  15.5 of 19 blocks/s): every model now counts 0.8 as full (`STICK_FULL`).
  Jump and the stick together cannot be sent over adb (one pointer), so the
  boost-while-driving in the recordings was a stick press, a lift, a Jump
  tap and a press again.

### Vehicle audit: the 40 favourites and 21 vehicle sets

`bun scripts/_vehicle_audit.ts --md --mirror=http://localhost:4000/ldraw-parts`
(the index's first pick for each set, labelled as the LEGO tab labels it;
`audit.json` beside the packs). Controller: `scripted` = moved by
`scripts/vehicles.js`, `hover` = the Happy Ghast rotorcraft, `camel` = the
native ground controller (only the 10300 time machine and grid-only cars
now). Seats count the driver. Wheels: wheel/tyre placements / spinning
wheel bones. The favourites were audited at `49dfc36d` and every vehicle
row re-run at `f06405e7`; detection is the same code in both.

| set | detected (controller) | nose (source, agreement) | seats | wheels / spinning | size w×h×l blocks | scale | a player would expect |
|---|---|---|---|---|---|---|---|
| 10261 Roller Coaster | static | | | | | 1 | coaster (its own engine) |
| 10303 Loop Coaster | car (scripted, in the scene) | +x (inferred, 100%) | 1 | 3 / 3 | 1.88×3.42×3.55 | 1 | coaster (its own engine); the balloon seller's tricycle rides |
| 10326 Natural History Museum | static | | | | | 1 | building or scenery (static) |
| 10337 Lamborghini Countach 5000 Quattrovalvole | car (scripted) | +x (inferred, 73%) | 2 | 12 / 10 | 2.39×1.38×4.7 | 0.28 | car |
| 10341 NASA Artemis Space Launch System | static | | | | | 1 | static launch tower and rocket |
| 10354 The Lord of the Rings: The Shire | static | | | | | 1 | building or scenery (static) |
| 10365 Captain Jack Sparrow's Pirate Ship | boat (scripted) | +z (inferred, 100%) | 3 | 0 / 0 | 15.63×29.27×28.88 | 1 | ship |
| 11371 Shopping Street | static | | | | | 1 | building or scenery (static) |
| 11374 Arcade Pinball Machine | static | | | | | 1 | building or scenery (static) |
| 21061 Notre-Dame de Paris | static | | | | | 1 | building or scenery (static) |
| 21063 Neuschwanstein Castle | static | | | | | 1 | building or scenery (static) |
| 21318 Tree House | static | | | | | 1 | building or scenery (static) |
| 21360 Willy Wonka & the Chocolate Factory | static | | | | | 1 | building or scenery (static) |
| 31141 Main Street | static | | | | | 1 | building or scenery (static) |
| 41395 Friendship Bus | car (scripted) | -z (inferred, 100%) | 2 | 8 / 4 | 1.96×2.77×3.9 | 0.29 | bus |
| 41703 Friendship Tree House | static | | | | | 1 | building or scenery (static) |
| 41732 Downtown Flower and Design Stores | static | | | | | 1 | building or scenery (static) |
| 42172 McLaren P1 | car (scripted) | -x (inferred, 100%) | 2 | 8 / 4 | 4.48×2.13×6.97 | 0.25 | car |
| 42639 Andrea's Modern Mansion | car (scripted, in the scene) | -z (inferred, 67%) | 2 | 8 / 4 | 3.94×1.96×5.7 | 1 | mansion; its car drives |
| 42652 Friendship Tree House Hangout | static | | | | | 1 | building or scenery (static) |
| 42663 Friendship Camper Van Adventure | car (scripted) | -x (inferred, 97%) | 1 | 10 / 6 | 1.73×1.71×3.06 | 0.25 | camper van |
| 42670 Heartlake City Apartments and Stores | static | | | | | 1 | building or scenery (static) |
| 43267 Princess Castle & Royal Pets | static | | | | | 1 | building or scenery (static) |
| 60380 Downtown | car (scripted, in the scene) | -z (inferred, 94%) | 2 | 4 / 4 | 3.26×2.68×3.94 | 1 | town; its food truck drives |
| 60446 Modular Galactic Spaceship | plane (scripted) | +x (inferred, 80%) | 1 | 1 / 0 | 16.62×7.52×14.24 | 1 | spaceship |
| 71040 Disney Castle | static | | | | | 1 | building or scenery (static) |
| 71043 Hogwarts Castle | static | | | | | 1 | building or scenery (static) |
| 75397 Jabba's Sail Barge | hover (scripted) | +x (inferred, 100%) | 4 | 0 / 0 | 13.56×13.47×36.67 | 1 | hover barge (flies in the film) |
| 76269 Avengers Tower | static | | | | | 1 | building or scenery (static) |
| 76286 The Milano Spaceship | plane (scripted) | -z (inferred, 73%) | 1 | 0 / 0 | 30×8.83×16.04 | 1 | spaceship |
| 76417 Gringotts Wizarding Bank – Collectors' E | static | | | | | 1 | bank with a coaster |
| 76419 Hogwarts Castle and Grounds | static | | | | | 1 | building or scenery (static) |
| 76435 Hogwarts Castle: The Great Hall | static | | | | | 1 | building or scenery (static) |
| 76457 Hogsmeade Village – Collectors' Edition | static | | | | | 1 | building or scenery (static) |
| 77092 Great Deku Tree 2-in-1 | static | | | | | 1 | building or scenery (static) |
| 80049 Dragon of the East Palace | static | | | | | 1 | building or scenery (static) |
| 910004 Winter Chalet | static | | | | | 1 | building or scenery (static) |
| 910032 Parisian Street | static | | | | | 1 | building or scenery (static) |
| 910047 Medieval Seaside Market | boat (scripted, in the scene) +1 car | -x (convention, 0%) | 4 | 0 / 0 | 2.7×2.62×6.83 | 1 | market; its rowing boat sails, its cart drives |
| 910049 Adventure in Transylvania | static | | | | | 1 | building or scenery (static) |
| 10295 Porsche 911 Turbo & 911 Targa | car (scripted) | -z (inferred, 100%) | 2 | 10 / 4 | 2.03×1.38×4.5 | 0.27 | car (two in the set) |
| 42143 Ferrari Daytona SP3 | car (scripted) | +z (inferred, 100%) | 1 | 13 / 7 | 3.48×2.5×7.6 | 0.25 | car |
| 76139 1989 Batmobile | car (scripted) | -z (inferred, 100%) | 2 | 9 / 4 | 3.62×1.74×7.2 | 0.25 | car |
| 10242 MINI Cooper | car (scripted) | -z (inferred, 99%) | 2 | 10 / 4 | 3.41×2.28×4.39 | 0.38 | car |
| 75892 McLaren Senna | car (scripted) | -z (inferred, 100%) | 2 | 12 / 4 | 2.7×2.01×7.12 | 1 | car |
| 42128 Heavy Duty Tow Truck | car (scripted) +1 car | -z (inferred, 69%: clear headlights at -z) | 2 | 36 / 6 | 2.16×2.71×7.54 | 0.25 | tow truck |
| 60253 Ice-cream Truck | car (scripted) | -x (inferred, 93%) | 2 | 8 / 6 | 4.74×4.67×8.03 | 1 | van |
| 10277 Crocodile Locomotive | static | | | | | 1 | locomotive (rail engine: fills its display track) |
| 60198 Cargo Train | car (scripted, in the scene) +1 car | +x (inferred, 100%) | 2 | 8 / 4 | 3.28×3.22×7.29 | 1 | train (converted track 90 degrees off); its truck and forklift drive |
| 31109 Pirate Ship | boat (scripted) | -z (inferred, 81%) | 4 | 0 / 0 | 15.46×17.5×21.65 | 1 | ship |
| 60266 Ocean Exploration Ship | boat (scripted) | +x (inferred, 60%) | 4 | 0 / 0 | 8.91×8.25×29.95 | 1 | ship with small boats |
| 60221 Diving Yacht | boat (scripted) | -z (inferred, 36%) | 2 | 0 / 0 | 5.17×3.16×10.65 | 1 | yacht |
| 6286 Skull's Eye Schooner | boat (scripted) | -z (inferred, 37%) | 4 | 0 / 0 | 10.5×22.67×33.88 | 1 | ship |
| 70618 Destiny's Bounty | plane (scripted; craft word, wings) | -x (inferred, 97%) | 1 | 0 / 0 | 9.86×21.17×27.15 | 1 | flying ship |
| 60367 Passenger Airplane | plane (scripted) +6 car | -x (inferred, 100%) | 4 | 4 / 4 | 24.75×8.32×21 | 1 | airliner and airport vehicles |
| 42066 Air Race Jet | plane (scripted) | -z (inferred, 100%) | 1 | 9 / 4 | 7.53×4.7×12.11 | 0.43 | jet |
| 7140 X-wing Fighter | plane (scripted) | -z (inferred, 100%) | 1 | 0 / 0 | 11.63×2.96×12.71 | 1 | starfighter |
| 75301 Luke Skywalker's X-Wing Fighter | plane (scripted) | -z (inferred, 67%) | 1 | 20 / 4 | 14.25×4.84×15.76 | 1 | starfighter |
| 42092 Rescue Helicopter | plane (hover) | -z (inferred, 100%) | 1 | 2 / 0 | 11.77×5.37×12.15 | 0.9 | helicopter |
| 60405 Emergency Rescue Helicopter | plane (hover) | -z (inferred, 60%) | 1 | 0 / 0 | 15.91×5.12×15.34 | 1 | helicopter |
| 10497 Galaxy Explorer | plane (scripted; craft word, wings) | -z (inferred, 100%) | 1 | 12 / 4 | 15.04×6.39×24.9 | 1 | spaceship |
| 10300 Back to the Future Time Machine | car (scripted) | -x (inferred, 100%) | 2 | 8 / 4 | 1.99×3.12×4.69 | 0.26 | time machine |
| 4559 Cargo Railway | car (scripted, in the scene) + driven train | +z (inferred, 100%) | 2 | 12 / 6 | 2.64×3.5×5.1 | 1 | train on its circuit; its truck drives |
| 910044 Wild West Train | static + driven train | | | | | 1 | train on its line |

What the table says (re-run 2026-09-25 evening at `7eb68d47` over 64 sets,
`output/vehicle-0925b/audit-all/` in the vehicle worktree; the first round's
four gaps are closed, see "Second round" below):
- 30 of the 64 sets are static, every one as a player would expect:
  buildings, scenery, 10341's launch tower, the two coasters (their own
  engine) and 10277 (its loco fills its display track). 910044's train and
  4559's train run on their own track as driven trains (not in this table:
  they are coaster types, not `craftmatic_vehicle`).
- Vehicles now found INSIDE scenes: 60380's food truck, 910047's rowing boat
  and hand cart, 42639's car, 60198's truck and forklift, 4559's truck and
  10303's balloon-seller tricycle. No favourite building gained a false one
  (the finder's verdict on every object it judged is in the export warnings,
  `Scene vehicles: …`).
- 70618 and 10497 are planes: a craft word in the title, wings in the parts.
  75397 is a hover craft. 42128's nose is inferred (-z, 69 %) from its clear
  headlights; every other nose in the table is unchanged from the first round.
- 910047's rowing boat has no nose evidence (`convention`): it is nearly
  symmetric end to end.
- Two helicopters keep the native hover controller; every car (the time
  machine included), hover craft, boat and fixed wing is scripted.

### Where the player sits (2026-09-26)

Code: `web/src/engine/cockpit-seat.ts` (the seated body, the fit, the seat
search, the clear eye), `findCockpit` in `ldraw-entity-compiler.ts` (the
evidence), `behaviorEntity` in `playable-addon.ts` (the rideable seats),
`vehicle-camera.js` (hiding a rider). Tests: `test/cockpit-seat.test.ts`.
Census: `bun scripts/_vehicle_audit.ts <sets> --seats` (evidence
`output/vehicle-seat-0926/` in the vehicle-seat worktree: `before/`,
`final3/`, `shots/`).

**What was wrong, measured on the Saga (26.52):**
- **Every compiled vehicle's seat was mirrored along its length.** The
  compiler measures seats in its render frame (nose toward -Z); a
  `minecraft:rideable` seat's +Z is the way the entity faces. The X-wing's
  pilot seat (render z +1.71, behind the middle) sat the player in the air
  over its NOSE at 150 %, and 42172's rider telemetry read its eye 1.64
  blocks ahead of the car's origin for a seat meant 1.64 behind. Seat z now
  flips on the way into the rideable. (x was left alone here on the reading
  that the JSON X mirror and the entity's half turn cancel; they do not - x
  flips too, see "The driver's eye sees the road ahead" below.)
- **The "kart" rule sat 16 of 43 rideables ON the roof.** A model under 2.4
  blocks tall or 2.2 wide (every display car shrunk to its real length, and
  the 1x Senna) put the hips at `roofAtSeat - 0.55`: outside the car, the
  first-person view looking down on its roof. Removed.
- **A riding player's eye is 1.12 above its seat, not 1.25.** Telemetry
  (`riderAt` in `CMVT`): head 0.82 and feet -0.70 over the vehicle for a
  seat at -0.30. Every seat reads `SEATED_EYE_HEIGHT_BLOCKS` (1.12,
  lego-scale.ts): vehicles, passengers and the coaster (since 2026-09-27).
- **A clear engine cylinder is not glass.** 42172's largest translucent
  parts were its "Technic Engine Cylinder Head" pistons, so the driver sat in
  the engine bay and the cockpit view was the inside of the engine.
  `NOT_GLASS` (engine, lamp, lens, gem, flame, balloon, ...) now keeps such
  parts out of the translucent-canopy rule.
- **`size_100` took the rideable away.** It only removed the other size
  groups, and removing a group removes its components even where the base
  declares them: the X-wing sized 150 % then 100 % answered "The selected
  entity is not rideable." 100 % is a group like every other step.

**The rule now, per vehicle** (general, from the parts):
1. The driver's eye comes from the source (`findCockpit`: a seated figure,
   a seat mould, a steering wheel, a canopy mould, glass, else a default
   cabin). The seat is that eye less 1.12.
2. A canopy, glass or default-cabin seat is a VOLUME: the search moves it up
   to 0.9 back and 0.2-0.4 up or down, toward the centre line, to where the
   body fits at the smallest size, staying under the evidence's roof,
   between its sides, on something, and off the last 6 % of the model. A
   steering-wheel seat may rise half a block (a helm is steered standing). A
   seated figure or seat mould is the seat and never moves.
3. At every wand size the rider's EYE stays on the scaled driver's eye
   (`seatPositionAt`), because the model scales and the player does not.
4. At each size the seated body (head 0.47 cube; torso and arms 0.9 wide,
   0.55 tall above the pelvis) is measured against the model: it FITS when
   at most 8 % of the head and 20 % of the torso lie inside, and the pelvis
   is not under the floor. The rider is drawn at the sizes it fits
   (`riderVisibleSizes`) and made invisible at every other size by
   vehicle-camera.js, so no body sticks through a roof or a flank.
5. A hidden rider is only its eye: if the eye is inside the model or cannot
   see ahead through air or glass, it moves to the nearest point that can,
   never out through a roof it started under.
6. (2026-09-30) Every eye, whatever its evidence, sees the horizon ahead
   (`AHEAD`), rising or set back until it does; the seat is written turned
   half round, x and z (`renderSeatToEntity`). See "The driver's eye sees
   the road ahead" below.

**Census** (43 rideables in 34 sets; `final3/seats.md`): the rider is drawn
in the driver's seat at 100 % in 22 (minifig-scale vehicles whose figure,
seat or cabin the player fits: 10365, 31109, 6286, 60266, 75397, 10497,
60198's two, 60380's truck, 60367 and four of its airport vehicles,
910047's boat and cart, 60405, the 10303 tricycle, 75892; two shrunk
display cars, 42172 and 10242; and 60221, whose helm is wrong, below);
hidden at 100 % and drawn from 150-400 % in 19 (the other display cars
10300, 10337, 10295, 42143, 76139, 42128 and its tow dolly, 41395, 42663;
the X-wings 7140 and 75301; 70618, 60446, 42066, 42639's car, 60253, 4559
and two airport vehicles); hidden at every size in 2 (76286, 42092).
Before: 16 on the roof or clamped above the cockpit, and every seat mirrored
along the length.

**On the device (Saga, world 925, packs `0a563bbc`):** 42172 at 100 %: the
player's head shows in the cabin through the side window, facing the nose,
and the cockpit view looks out through the windscreen (`shots/saga-91`,
`-92`). 7140 at 150 %: the player sits in the cockpit (`saga-82`, `-83`)
and the cockpit view is through the canopy frame over the nose (`saga-81`);
at 100 % the rider is hidden and the view is from the cockpit over the nose
(`saga-84`, `-85`). 10365: the rider sits where the source's seated figure
sat, but that figure is at the BOW (`saga-a2`; see below). 60221: the helm's
steering wheel is the set's small underwater scooter's, and the rider sits
under the yacht on the ground (`saga-95`; see below).

**Round 2 (2026-09-27, the seat census):** every place a figure sits is
now counted from the source and judged against the pack
(`engine/seat-census.ts`, `bun scripts/_seat_audit.ts`; the export report's
`seats`). Rules added:
- **The driver sits where the vehicle is steered from.** A ship's wheel
  (`4790`, `52395`) steers like a car's wheel (`steering-parts.ts`); the
  helmsman stands aft of it (`HELM_EYE_LDU`). With a wheel, only a figure
  within `DRIVER_REACH_LDU` (80) of it drives; a wheel nobody is at is the
  driver's place. A bust (10365's figurehead) never drives. With no wheel, a
  figure the source sat down wins over one standing, at the driving end: a
  boat's STERN, a car's or aircraft's front.
- **Never under the hull:** a boat's evidence below its largest part's bottom
  is ignored (60221's stowed scooter wheel: the rider now sits on deck, 0.99
  up, not 0.14 under the yacht).
- **Boats face bow-first:** a ship's wheel votes the nose away from it, the
  pointed end votes as the bow, and clear lamps on a boat with a helm are
  stern lanterns. 10365 sailed stern-first; it now faces -z, rider at the helm.
- **Glass is a shell** in the fit test: 76286's pilot fits the Milano from
  100 % (was never).
- **A source-seated figure gives its seat to a player** who comes within 2.5
  blocks and takes it back after (bedrock-figure-life.ts), and a figure the
  source SAT DOWN (every leg bent) on no seat mould proves a seat at its hips.

**Not solved:**
- 42092: the default cabin never fits (head 46 %, torso 27 % at 100 %); the
  rider stays hidden, eye only.
- A passenger FIGURE in a vehicle stays in its geometry and its seat is not
  offered (60446, `TODO(seat-passenger-figures)`).
- 75397's steering wheel (`30663`) is 6 blocks from the seat mould that
  drives; the wheel's own spot is solid, so the seat keeps it.
- An invisible rider still shows what it holds (the invisibility effect); the
  chase camera then shows the vehicle without a driver.
- None of round 2 is seen on a device yet.

### A seat is declared unscaled: Bedrock scales it with the entity (2026-10-07, SEAT-01)

Saga round 30k (`output/device-round-2026-10-07k/saga/notes.md` item 8): the
Milano 76286 at 100 % seats the player in the front cabin looking out of the
nose (`r27-strip.jpg`, rider eye (0, 5.7, 3.6) = the shipped seat (0, 4.58,
3.6) + 1.12). At 200 % - by `/summon` + `craftmatic:size_200`, and again by
the wand (`s105-strip.jpg`, `r29-grid.jpg`) - the player floated ~6 blocks
over the hull and 14 ahead of it (`r28-mil200-side-zoom.jpg`): eye (0, 21.68,
14.4), feet (0, 20.16, 14.4). The pack's `size_200` group declared its seat
at (0, 10.28, 7.2) - the 100 % seat ALREADY scaled (`5.7 x 2 - 1.12`) - under
`minecraft:scale` 2, and 21.68 = 2 x 10.28 + 1.12: **the device multiplies a
declared seat position by the entity's `minecraft:scale`, and does not scale
the rider's 1.12 eye offset over it.** The 25-150 % groups had never been
ridden on a device (the X-wing at 150 % "sat in the cockpit" with its seat
1.3 blocks further back than meant, which a long canopy hides), so the
2026-09-17 assumption that scale does not move a seat survived three weeks.
Microsoft's `minecraft:scale` page says only "the scale multiplier for visual
size"; nothing documents the seat.

The rule now (`rideableAtSize`, bedrock-placement-pack.ts; quirk
`seat-scales-with-entity`): a size group declares every seat in the entity's
unscaled frame - the world offset the device realises is `declared x scale`.
A plain seat (a coaster car's measured seat, the scenery seat's -0.3 under
the pan, the pinball pad, a companion seat) is therefore the SAME authored
position in every group; a compiled vehicle's eye-anchored seat
(`seatPositionAt`, which is and always was the wanted WORLD offset: the
scaled driver's eye less the unscaled 1.12) is divided by the group's scale
on the way into the JSON, so 76286's 200 % group now declares (0, 5.14, 3.6)
and the device realises (0, 10.28, 7.2): eye (0, 11.4, 7.2), the 100 % eye
scaled. Player-sized entities (scale capped at 1) keep their authored seat
too. The camera radius is still written scaled and clamped - whether the
device scales it as well is unmeasured (`TODO(seat-camera-radius)`; the
rounds ride the script chase camera).

Offline, every size (`web/src/sim/adapters/craftmatic/seat-scale.ts`):
`bun scripts/_seat_scale_check.ts <packs>` judges every rideable's realised
seat (declared x scale) twice. At 100 % it must be IN or ON what the vehicle
draws (`seatOnDrawn`: within the drawn footprint and no more than 0.75 over
the drawn surface under it; the hidden body may hang under a small car's
floor below 100 %, the eye may not) - the 100 % seats are the ones the device
rounds verified. At every other size it must sit where the 100 % seat sits
SCALED ONCE (`seatScaleDrift`: x and z the 100 % seat's times the scale, y
anywhere between the plain-scaled seat and the eye-anchored one, 0.3 of
slack) - a judgement that does not depend on the hull, because the model
scales and the player does not: an open deck's rider sits (f - 1) x 1.12
higher over the deck at size f by the eye-anchor's design, and a coaster
tub's rider f x its 100 % height over the rim. The place against the
geometry at that scale is reported beside it. `bun scripts/sim.ts <packs>`
runs the same as the `seats-every-size` scenario plus a `seat-on-vehicle`
check on every mounted driver; regression case `milano-seat-200-30k`. On the
round's packs (78e06246) every 100 % row is in or on its vehicle and the
150-400 % rows of every vehicle, coaster car, ship, Gabby car and the Nimbus
cloud drift by (f - 1) x their whole offset - the same fault in every
rideable kind, found on one.

**The collision box is scaled by the device too** (Saga round 30l,
2026-10-07, `output/device-round-2026-10-07l/saga/notes.md` item 3; quirk
`collision-box-scales-with-entity`). The packs up to 77a9f172 still wrote
each size group's box pre-scaled: the 200 % Milano declared 7 x 5 and
one-block `execute ... if entity @e[dx=0,dy=0,dz=0]` volume tests hit at
x +6.9 / -7.8, z +6.9, y +9.4 and missed at x +7.5, z +7.5, y +10.6 - a
14 x 10 box. Every size group now declares the 100 % box (`withSizeGroups`)
and the device realises it times the scale (`collisionWorldBox`). The box
is every entity's touch / interact target, its `getAABB` (the hop's
reach), a native mount's block collision and its cull (64 x the realised
diagonal, under the ~70-block ceiling); a scripted vehicle's block collision
is its own swept footprint and does not read it. One emitter covers every
sized kind - vehicles, coaster cars, the pinball's actors, figures, scenery
and ride seats, props, companions, the preview ghost, shells and shell
chunks (the LOD hull is the shell actor). The interactives (doors, windows,
hatches) are NOT affected: they carry no `minecraft:scale` (their rig
scales from its root bone, `ix_size`), so their per-size boxes and tap
boxes are written in world blocks and mean what they say. The tap target is
smaller than the old packs' at every size but 100 % - the 200 % Milano's
box is 7 x 5 (was 14 x 10), the same share of the hull as 3.5 x 2.5 at
100 %, where the long press mounts from beside the box. Offline:
`bun scripts/_seat_scale_check.ts <packs>` prints every sized entity's box
per step and exits 1 on one scaled twice (`collisionScaleAudit`); the
simulator realises the box the same way, regression `milano-box-200-30l`.

**The touch / interact target is a hit-test box over the drawn hull, not
the collision box** (VEH-17, 2026-10-11; quirk `custom-hit-test-pick`). The
box above is clamped to 3.5 x 2.5 so a hull can pass terrain, and as the
only pick target it left the 200 % Milano with no Mount prompt at its nose
15.5 blocks out - the prompt came ~3 blocks from the hull centre (Pixel 30m;
regression `milano-mount-reach-200-30m`). Every rideable - vehicles
(`behaviorEntity`), compiled coaster cars and the fabricated cart - now
declares `minecraft:custom_hit_test`: ONE square footprint of the hull's
longest horizontal reach either way, as tall as the hull, over its bottom
(`hullHitBox`; `sizeHitBox` from a compiled model's `sizeBlocks`,
`geometryHitBox` from a shipped `.geo.json`). A square because Bedrock keeps a
hit-test box world-aligned (the interactives spawn at yaw 0 for that reason)
and a driven hull turns; the cost is reach past the shorter side (the
Milano: 7 blocks of air fore and aft at 100 %), where a tap picks the ship
over whatever stands there - `TODO(hit-test-footprint)`. The box is written
at each size group's REALISED size (`withSizeGroups` `hitTest`,
`hitTestAtSize`): unlike a seat and the collision box, a hit-test box is NOT
multiplied by `minecraft:scale` - Mojang's own hoglin.json declares its baby
group's collision box "0.85/0.5" (pre-divided by the 0.5 scale) and its hit
test at the baby's own 1.0 x 0.85, half the adult's 2.0 x 1.75. That the
interact (the Mount prompt) picks through the hit test is the 1.21.60
changelog ("entities with no collision box but with the
minecraft:custom_hit_test component are no longer sometimes unable to be
interacted with"). Unmeasured on a phone: the no-scaling rule (a 200 %
vehicle picked at its wingtip, or 2 x too far out, decides it), the
world-alignment, and which box wins where both are declared (ours contains
the collision box, so either way picks the hull). The simulator picks through
the declared box unturned and unscaled (`input/ray.ts` `pickBoxes`);
`scripts/_mcaddon_check.py` gates every box's shape.

**A coaster car's seat was declared in the render frame** (COAST-06,
2026-10-11). `buildCoasterRideAssets` measures a compiled car's seat in the
runtime's frame (+X right, +Y up, +Z back - what `carPose` carries through an
inversion) and wrote it to `minecraft:rideable` as it was, where +Z is the
nose; the entity is placed so that the seat Bedrock realises from the
DECLARED position lands on the rider's head (`flat` = `renderSeatToEntity`
of the runtime seat), so the device seated the player 2 x seat z ahead of
the drawn rider (10261: declared z +0.338 against the posed rider's hips at
-0.338 along the nose) while the track camera stayed on the drawn seat -
0.56 behind the eye on the Pixel client, 0.5 ahead on the Saga (the
2026-10-08 engine run, `--scenario=coaster-camera`). The declared seat is
now `renderSeatToEntity(seat)`, the runtime keeps the render-frame seat, and
the camprobe-measured lags (`tickLag` 1.5, `animLag` 3.5) are untouched -
they were measured on a marker, not a seat. Guards:
`test/bedrock-coaster.test.ts :: the camera eye sits on the seat Bedrock
realises` and the 10303 corpus assets test; offline the coaster-camera
scenario's worst seat lead (`output/fix-seat-1011/{baseline,after}/`): on
the Pixel client 10261 -0.7 -> 0.1, 76417 0.86 -> 0.14 (both pass), 42703
0.15 -> 0.15 (its seats sit at z 0: the control), 10303 -0.84 -> -0.68 (its
residual is at 12 blocks/s through the loop animations, not the seat). The
Saga client keeps a speed-proportional lead on every coaster, 42703
included (1.61 before and after), so that lead is the lag model's (entity
lag 4, no ease) and not the seat frame - note the old reading measured the
camera against a player eye 0.676 AHEAD of the drawn seat, so its Saga
numbers were flattered by that much.

### Getting off a vehicle lands beside it (SEAT-05, 2026-10-08)

Pixel round 30l (`output/device-round-2026-10-07l/pixel/notes.md` item 5,
`62b`): sneaking off the 200 % Milano parked on the ground dropped the
player ~9 blocks, from 8636,-51 to -60. Bedrock sets a dismounted rider
down about its SEAT (quirk `dismount-near-seat`), and a big hull's seat is
high and inside it; the scenery seats' egress check never covered vehicles.
`scripts/vehicles.js` now notices a rider gone since the last tick and
sets them down itself (`vehicleEgress`, bedrock-vehicle.ts; the physics
spec's §4.6 "Getting off"): on the vehicle's own ground, on a ring just
outside its footprint, the spot nearest the seat first, with room and a
walking exit by the shared collider body probe; walled in, the probe's
escape; afloat with no shore, beside the hull at the waterline; in the air,
beside the hull at the seat's height under slow falling. Bedrock's own
set-down is kept when it is already outside the hull and walkable. Native
mounts (rotorcraft, the Nimbus) keep Bedrock's set-down (the flyer has its
own float). Offline: the simulator's `vehicles` scenarios end with
`dismountEverySize` (100/200/400 %), regression `milano-dismount-200-30l`.
Not yet on a device.

Round 30m (Saga, 2026-10-08, item 5) found two faults, fixed 2026-10-11:
the 42172 McLaren parked between two walls set its rider down BEYOND the
west wall (the nearest ring spot; no check that the seat could reach it),
and the 7140 X-wing left at altitude came down with its drawn engines on
the floating child (set down only `MARGIN` 0.5 off the footprint, which the
empty ship then sinks onto). Every set-down, Bedrock's own included, is now
reached from under the seat in a straight line at body height through no
solid (`lineClear`); the rings widen outward (`RINGS`), so a boat reaches a
bank a block or two off its hull (`SHORE_ABOVE`: a pool's bank is 1.11 over
the water's surface - every boat used to set its rider down swimming beside
one); an air set-down floats `FLOAT_MARGIN` 1.5 clear of the footprint.
Regressions `mclaren-walls-30m`, `xwing-air-park-30m`. Not yet on a device.

### The cockpit at speed behind the car, and the car's own tick (Saga 19a, 2026-11-19)

Round 19a (`output/device-round-2026-11-19a/saga/notes.md` E, Minecraft 1.26.62.1) rode 42172's slot-9 view at
100 %: right at rest, then from ~13 mph the view showed the car's tail lights and rear deck from behind, changing
frame to frame (the 30 fps recording; at 3 fps it read as a 0.3 s alternation). The free-look offset was 0
throughout (CMCAM `yawOff`), so the earlier drag played no part. What differed from round 30m, which passed the
same ride on 26.52: the car's runtime took 8-9 ms a tick at rest with its driver and 19-27 ms driving (CMVT
`msPerTick`; 30m 1-2 ms), the server ran ~16 ticks a second during the drive, the screen drew 40 fps (30m 90), and
the HUD position (the drawn rider) moved in bursts. The cockpit camera rides the vehicle's pose
`COCKPIT_TICK_LAG` TICKS back, which matches the drawn car only while ticks are steady: when they bunch, the drawn
car catches up with the newest pose and the camera stays the whole lag behind - about the tail-light distance at
19 blocks/s. The runtime's cost was A-12's footprint support rows (2026-11-15) re-reading every cell every tick:
111 `getBlock` a tick at rest, 127 cruising in the simulator. A cell read is now kept for
`FOOTPRINT.CELL_KEEP_TICKS` (10, a block changed under a vehicle is seen at most half a second late): 0 and 15.
Every scripted vehicle of every pack runs the same runtime. The simulator's `--cost` line now also prints each
script's block reads with a Saga floor of 0.054 ms a read (`SAGA_MS_PER_BLOCK_READ`): the sweep-check line had
predicted 2.9 ms for the tick the Saga measured at 19-27. Whether the overrun was the whole cause, or 1.26.62 also
moved the Saga's draw lag, is the next ride's question (TODO(cockpit-stall)).

### The cockpit at speed on 1.26.62: behind the seat, facing the nose (Saga 19c, 2026-11-19)

With the car's tick cheap again (round 19c: 3.6-5.1 ms driving, 20 ticks a second, the HUD position smooth) the
slot-9 view still left the cabin from ~5 mph and held on the car's rear deck at 43 mph. Grey parts close on both
sides suggested the camera might face backward. `_cockpit_view.ts` pictures settled it: facing the nose with the eye
shifted 2-2.5 blocks toward the tail (`--shift=0,0,-2` / `-2.5`) match `saga-19c/shots/e3-speed-full.jpg` (the red
lamp bar between grey struts, a grey hub cover either side); facing backward (`--yaw=180`) matches no frame
(`output/gen-cockpit2-1119/cands/`). So the eye trailed the drawn seat by about 2.2 ticks of travel: on
Minecraft 1.26.62.1 the Saga needs a pose lag of 0.40-0.93, where its 26.52 rounds (30k, 30l) needed 3. The lag
is now 0.5 for every client the table does not name, the Pixel's own entry, so both phones ride one number. No
script API reports the client's version, so a phone still on 26.52 now rides ~2.4 blocks ahead
(TODO(cockpit-lag-version)). With telemetry on, the cockpit camera logs `CMCKP` once a second: the lag it took,
the graphics mode and render distance the client reports, and where the camera was SENT in the vehicle's frame
(`camNose`, `camUp`, `camRight`, `camYaw`). Round 19c could not read the eye from the log.

### The driver's eye sees the road ahead (2026-09-30, `output/cockpit-0930/`)

Pixel round 30f: 42639's car in the cockpit view (hotbar 9) was two thirds
its own teal body, the road a strip at the right, parked or driving
(`device-round-2026-09-30f/pixel/47b-47e`). The simulator's picture of the
same seat over the drawn geometry (`bun scripts/_cockpit_view.ts <packs>
--out=<dir>`, the hotbar-9 view rendered offline) matched it; measured
there, three faults, all general:

- **The rideable seat was mirrored in x.** The geometry is drawn at (-x, y,
  -z) of the compiler's render frame - its JSON x is the render x negated,
  and the world draws JSON x as x (`drawnBoxes`, `worldFaces`) - so the seat
  must turn half round with it, both axes; only z was turned. Every seat off
  the centre line sat mirrored across it: 60380's drawn steering wheel is at
  x -0.51 and its seat was at +0.51, so the driver sat OUTSIDE its cab wall
  (the device's 49/49b: the cab to one side, open road to the other).
  `renderSeatToEntity` (cockpit-seat.ts) turns both, for the driver and
  every passenger seat.
- **A car's wheel eye was read along the mould's own axes.** The eye was 30
  LDU along the wheel's local +Z - behind a 3829 stand set square, but
  42639's `16091` (a reinforced 2L wheel) is turned so its local +Z runs
  across the car, and the driver sat 30 LDU to one side, off the wheel's
  line. The eye is now aft along the VEHICLE (`CAR_WHEEL_EYE_LDU`: 30 behind,
  20 over), as a ship's helm already was. A wheel, a seat mould or a seated
  figure is no longer snapped to x 0 either: x 0 is the middle of everything
  the entity carries (42639's has a door raised at one side), not the car's
  centre line.
- **No view rule for a seat with evidence.** Only a guessed seat was judged
  by what its eye saw (`VIEW`, 90 % of 15 rays), and that fan fails a real
  bonnet (42172: 6 of 15, device-good). Every seat now passes one rule,
  `AHEAD`: the rays at the level and 5 degrees over it, straight ahead and
  15 degrees either side, leave the vehicle through air or glass. When they
  do not, the eye rises or sets back to the nearest point where they do
  (`AHEAD_SEARCH`: up to 0.6 up, 0.6 back), in air, under the roof it sat
  under, keeping a drawn body drawn (`SeatPlan.ahead` in the export report).
  The simulator's `driver-sees-ahead` judges the same rule.

Before/after, drawn geometry (horizon rays / the wider fan; `output/cockpit-0930/`,
packs `packs-40fd7d54`, pictures `cockpit-before-after.jpg`):

| car | before (round 30f pack) | after |
|---|---|---|
| 42639 | 0/6, 2/15: eye 0.49 off the wheel's line, 0.23 behind the raised door | 6/6, 5/15: on the wheel's line behind it, the wheel's rim just under the horizon |
| 60380 | 6/6, 11/15 - from OUTSIDE the cab wall | 6/6, 9/15: in the cab, 0.2 over the wheel's rim |
| 42172 | 6/6, 6/15 | unchanged |
| 10797 | 6/6, 15/15 | unchanged |

Vehicle audit over the favourites and the vehicle extras (61 sets, 41
rideables, `audit-base-f35cd5c5/` vs `audit-40fd7d54/`): the drawn horizon
is not all clear for 23 before and 14 after; after the x fix the compiler's
own horizon score equals the simulator's on 40 of 41 (with the mirrored
seat it could not: 60446's plan saw 0/6 where its mirrored rider saw 6/6 of
open sky OUTSIDE the craft). One seat newly fails, 60446: now at its
pilot's place, whose torso faces 35 degrees off the inferred nose, at a
side window. The 14 are closed or display cockpits (an opaque part ahead
of a canopy or cabin eye, no clear point within `AHEAD_SEARCH`) and boat
seats looking into a cabin; the tracker lists them.
- **A boat's steering wheel under the keel is stowed** (60221's scooter,
  5.6 LDU under the hull's bottom): the keel test reads the wheel itself,
  not only its eye, which the aft rule had lifted over the keel.

#### The view to either side, and when no eye in the cabin sees ahead (2026-09-30, `output/cockpit-fallback-0930/`)

Saga round 30g: 76286's cockpit view was the inside of its hull (its canopy
evidence is the REAR window, so the eye sat at the tail looking down the
fuselage; `saga/s74-76286-cockpit`), and 42639's showed the road with its
raised door filling the left ~35 % (`s70-42639-cockpit`). The hotbar-9 view
is the rider's own first person (vehicle-camera.js clears the chase camera),
so the camera IS the seat's eye: moving the eye moves the seat.

- **One judgement, `driverSeesOut`** (cockpit-seat.ts), used by `planSeat`
  and by the simulator's `driver-sees-ahead` (`driverViewWorld`, drawn.ts):
  every `AHEAD` ray clear, and at least 90 % of each side's `SIDES` rays -
  yaw 20-50, pitch -5..10, blocked only by an opaque part within `near` (1
  block). Distance is what separates a panel at the face from the car's body:
  a first rule counting any hit (half of each side clear) raised 42639 a
  quarter block and its door's top still stood on the horizon; per-ray
  patterns (`probe/rays.*`) show 42172's sills and a ship's rigging a block
  or more away, 42639's door at 0.4. Every device-good cockpit (42172, 60380,
  7140, 60221, 10797) is clear on all 28 rays of each side and did not move.
- The cabin search (`AHEAD_SEARCH`, under the roof it sat under) prefers a
  point that sees out; the sides never move an eye that already sees ahead
  when no such point exists.
- **`AHEAD_CABIN`** (2026-10-07): before the eye leaves, the rest of the
  vehicle's INSIDE is searched for a cockpit that sees out - an eye in air on
  the seat's line or the centre line, anywhere along the length but the
  ends, within 1.2 blocks up or down of the evidence's eye (its deck), with
  something over it (roof or glass, within 2), a wall level with the eye on
  both sides (within 2.5), the model beside the torso and a floor under the
  hips; of those that see out, the widest `VIEW` wins, then the nearest. The
  Saga 30j finding it answers: 76286's only glass is a rear window, its
  cabin looks forward at the two brick-built pilot seats, and the eye left
  the hull 3.1 blocks up onto the spine (7.6 of 8.48 up, body hidden; "sit IN
  the cockpit, not on top"). Now the eye is in the front cabin under its
  roof, looking out of the open nose: seat frame (0, 7.6, -3.66) -> (0, 5.7,
  +3.6) (+z the nose; `_cockpit_view.ts`: ahead 6/6, sides 26/28 each, `VIEW`
  11/15 against 5/15 on the spine), body drawn from 200 %. The deck limit is
  what keeps the eye off the spine: there a fin 0.4 over it "covers" it and
  the part boxes of the swept wing roots stand beside it (the drawn cuboids
  alone would tell them apart - nothing level with the eye on the spine,
  walls 1.2 either side in the front cabin - but a slanted part's box is its
  whole bounds). `_cockpit_view.ts --yaw=<deg>` turns the picture (to look
  back or round from a candidate eye) without changing the judged rays.
- **`AHEAD_FALLBACK`**: when no eye in the cabin sees ahead, the eye leaves
  it - the nearest point up (to the model's top + 1.4) or back (2 blocks, not
  past the tail) that does, in air, on the seat's own line, preferring one
  that also sees the sides within 0.5 block further. On a NATIVE mount the
  eye is the rider's own first person, so the seat goes with it and the body
  is hidden at every size (`SeatPlan.ahead.fallback`, all `fits` false), since
  a body drawn over a roof is the kart rule removed on 2026-09-26. On a
  SCRIPTED vehicle (every car, boat, ship, hover craft and fixed wing) the
  hotbar-9 view is already a script camera at the plan's eye
  (`cockpitCamera`), so since 2026-11-07 only that camera leaves: the rider
  stays at the helm the eye left, drawn where the body fits there
  (`helmSeatPlan`, `SeatPlan.ahead.helm` / `lookout`), and the chase camera
  clears the drawn rider's head, not the lookout. Census class 4: 31109's
  helmsman sat hidden 6.1 blocks over its deck among the sails; 75397's
  driver 2.8 over its deck (its passengers now sit on the deck too), 60446's
  pilot 1.1 up, 10337's driver 0.5 up. The sim and `_cockpit_view.ts` judge
  and draw the view from that camera (`driverLookFrom`).

Results (audit of 61 sets / 41 rideables, `audit-base-40fd7d54` vs
`audit-8aa1425c`, `audit-diff-*.txt`; views `*/views/`): drawn horizon not
all clear 14 -> 1 (76139, whose plan says 6/6 and the drawn 4/6 - rotated-cube
bounds, as before); the full rule 22 -> 5 (10295, 60367 sub3 and sub6 have
side pillars and cabins no in-cabin point clears; 60266's fallback eye sees
ahead with a panel at its right; 76139). Eyes that left their cabin: 76286
+3.1, 10337 +0.5, 42143 +0.9, 10242 +0.6, 42128 +0.5, 60446 +1.1, 60367 sub1
+1.1 and sub4 +0.8, 42092 +1.6/0.3 back, 60266 +4.1, 6286 +5.7, 75397 +6.3/1
back, 31109 +10.2 (over its mast tops: its sails fill every lower eye's
horizon; the picture is sky and the ship's top). Moved by the sides only:
42639 +0.4 (body still drawn), 41395 +0.2, 60198 car 2 and 60367 sub2 set
back 0.1/0.25, 10497 +0.1. Pictures: `cockpit-before-after-8aa1425c.jpg`
(76286, 42639 before/after; 60380, 42172 unchanged), `fallback-sheet-8aa1425c.jpg`.

The drawn captain no longer disappears when a scripted vehicle's eye leaves
the cabin (above, 2026-11-07); a native mount's still does. Device-unproven:
the lookout view and the drawn helmsman together (TODO(cockpit-camera)).

**Device-only still:** cockpit lighting, near-plane and look behavior (the
offline picture has no ground). At this historical cockpit-fallback round
the compiled seat used `lock_rider_rotation: 0` and look was fixed to the car.
Current scripted seats use 181 with free-look handling; Milano chase is
measured above, but that does not close native cockpit acceptance.

### Traps found this round

- **The prod part mirror throttles parallel exports.** Six `_playable_ref.ts`
  runs at once got HTTP 429 for over an hour: 10337 lost 5093/5095 to AABB
  boxes and four 10303 corpus tests failed. Build packs one at a time and
  point every process at a dev server when prod throttles
  (`CRAFTMATIC_LDRAW_MIRROR=http://localhost:4000/ldraw-parts`, or
  `_playable_ref.ts --mirror=`); the 10303 tests then pass (112/112).
- **10337's first pick (IOModel2V2) has its four 5650 rims 38 LDU off their
  15413 tyres** (the `.io` has them seated), so the rig finds 10 wheels there
  and 6 in the `.io`: the rims spin on their own axles, off-centre. A source
  defect, left to the source repair.
- **Teleporting a scripted boat into water** logs six `[Molang][error]
  unable to find member variable .x/.y/.z` lines (the engine's splash; seen
  only on test teleports).
- **The favourites sweep never exercised vehicles**: it labels each pack
  with the bare set number, which no vehicle word matches.
  `bun scripts/_vehicle_audit.ts` labels exports `Name (set-1)` as the LEGO
  tab does. (Since the second round the sweep DOES reach the scene-vehicle
  finder: a bare number is not a vehicle title, so 60380 and 910047 export
  their vehicles in the sweep too.)

### Second round (2026-09-25 evening): the open items closed

Code at `260accca`..`7eb68d47`. Evidence under the vehicle worktree's
`output/vehicle-0925b/` (packs `packs/`, the 64-set audit `audit-all/`,
GameTest variants `gt/`, device logs and recordings `device/`, scene-vehicle
silhouettes `sil/`).

**Classification.**
- *Craft words.* A title with "explorer", "bounty", "voyager", "lander" or
  "orbiter" (not "bounty hunter") names a vehicle whose KIND the parts
  decide (`vehicleKindFromParts`: wings → plane, a hull/oars → boat, road
  wheels → car). Over the index's 10,169 titles the two words that matter
  here occur in 52 titles, every one a vehicle bar the bounty-hunter figure
  packs. 70618: 30 wing placements, 2 boat → plane, nose -x (97 %). 10497:
  35 wing, 12 wheel placements → plane, nose -z (100 %). A craft title whose
  parts say nothing stays static with a warning naming the counts.
- *Hover.* `HOVER_WORDS` (hover…, sail barge, (land)speeder, podracer,
  repulsor, air cushion) makes a vehicle a hover craft whatever its kind;
  75397 keeps its boat geometry (the hull, four seats) and floats.
- *Vehicles inside scenes* (`engine/scene-vehicles.ts`, run only when the
  title names no vehicle): the lowest layer's flat parts are set aside as
  ground, the rest split into separate objects on the compiler's own contact
  rule, a flat floor patch that lies inside ONE small object's footprint is
  glued back to it (a boat's keel plates), an object claims the wheels and
  parts lying wholly inside its box, and it is a car when it stands on ≥ 3
  wheel positions (or 2 with a steering wheel or seat), a boat with ≥ 2 oars
  or a hull/rudder/sail part; ≥ 6 studs long, ≤ 25 % of the scene, no track
  or ride-car part. A car keeps nothing that reaches below its wheels (60380's
  brick separator lay against its side). Measured over the 32 static
  favourites + 4559/60198/910044: 60380 food truck (53 placements), 910047
  rowing boat (76 + 3 aboard) and hand cart (90), 42639 car (131), 10303
  balloon tricycle (48), 4559 truck (91), 60198 truck and forklift; no false
  find in a building (a 4-stud barrow in 41703 is rejected as too small, a
  coaster car as the rail engine's). Silhouettes: `sil/`.
- *The kind from the geometry* (VEH-20 census class 1, 2026-11-16, `flightOf` and `geometryVehicles` in
  `engine/scene-vehicles.ts`): an object FLIES when it has a flat rotor or propeller on top (a fifth of its
  length across, nothing more than 40 LDU over it: its own blades and hub cap are stacked on it) - a native
  rotorcraft - or two or more wing parts reaching past BOTH sides of the body across either horizontal principal
  axis (1.5x the body), with a canopy, seat, steering wheel or propeller to fly it from; either way no taller than
  long. Wings or a rotor beat the wheels it stands on (7345, 31060's stunt plane). A plane may be 75 % of a scene
  (6863's Batwing), a car or boat still 25 %. A bike frame or handlebars make 2-3 wheels a car (wheels within 40
  LDU of each other's bottoms: 6866's bike). A whole model with NO track drives its train wheels as a car (the
  rail engine needs a line). Over what a scene's aircraft leave, the model can still be a whole car (31060's
  truck); a whole-model aircraft is kept beside a scene's car (6866). False finds refused: a tower with wing
  parts, a car's spoiler, a fan under a roof, 76269's Leviathan (wing fins, no cockpit). Not found: a posed,
  tilted helicopter taller than long (6863's Joker). Probe without building:
  `bun scripts/_geometry_vehicle_census.ts <sets> [--base=<older scene-vehicles.ts>]`.
- *42128's nose:* a new facing vote, `headlights`: clear round lamps in the
  outer quarter of one end (a clear lens stacked on a coloured one is part of
  that lamp). 42128: four at -z, none at +z → -z, 69 % with its tail lights
  (+z) against the wheel-count vote. Its radiator grille (six `2412` tiles at
  z −639) and the tow boom at +z agree. No other nose in the 64-set audit
  changed.

**Collision (the swept footprint).** See `docs/physics-architecture.md`
§4.6. Host proof on the serialised runtime (`test/bedrock-vehicle.test.ts`):
a 7-block car driving past a trunk 1.5 blocks off its centre line stops
with its nose at the trunk's face (the same car with a zero half width, i.e.
the old centre-line probe, drives through to x > 14); a taxiing aircraft
stops on a post at its wingtip; a car rests ON a collider plate floor at
2/16 of a block, not a block above it. The device course's new `post`
phase is the same test in Bedrock (results below).

**Hover craft.** `carStep` on `HOVER`; host: off the land and over water it
rides `RIDE_HEIGHT` above the surface and never sinks. GameTest adds an
`over_water` phase.

**Headlights.** One light block ahead of the nose at night (host: placed,
moved cell by cell, removed on dismount; none by day). Cost is measured on
the device by the `msPerTick` field of the telemetry (below).

**Time machine.** A scripted car; its circuits set the top speed through
`VEHICLE_DYNAMIC.topSpeed` (88 mph × 1.03 → 40.5 blocks/s; 150 mph armed →
69 blocks/s) and the HUD line; the jump fires once when the measured speed
along its heading reaches the armed speed (host test with the real script).
The camel components, `CAR_MOVEMENT`, `DASH_ACTION` and the
`vehicle_scheme` / `vehicle_camera` hooks are gone; `vehicle-driver.js` now
ships only with a rotorcraft.

**Trains in GameTest.** The rail runtime takes the same stick hook
(`CoasterRuntimeConfig.inputEvent` = `FLIGHT_INPUT_EVENT`; host test: parked
without it, driven by it for one car id or every train, park-braked after).
`train_<id>_<n>` places the model, boards the lead car and drives it; both
trains pass on the Pixel ("Rail vehicles on the coaster engine" above).

**On the device (Pixel 8 Pro, 2026-09-25).** GameTest, one variant bound in
`cmgametest` at a time (`device/gt-<set>/`, packs at `260accca`):

| set | verdict | the new checks |
|---|---|---|
| 42172 McLaren P1 | PASS 9/9 | post 1.89 off the centre line: stopped at along 4.46 (its nose at the post: 4.52) |
| 4559 truck (in the scene) | PASS 9/9 | post 0.97 off: 4.41 / 4.45 |
| 10300 time machine | PASS 9/9 | post 0.65 off: 4.60 / 4.66; 18 Molang errors from its spark particle (removed at `b470d467`) |
| 75397 sail barge (hover) | PASS 9/9 | post 5.76 off: 4.66 / 4.67; `over_water` 34.65 blocks off the land and over the pool, lowest −1.12 (the pool is a block under the land), never sunk |
| 60221 yacht | PASS 11/11 | post 2.2 off: 4.18 / 4.18 |
| 76286 Milano | FAIL at `260accca`, PASS 7/7 at `1939e916` | the post held (4.98 / 4.98) but it never took off: its 16-block body tilted about its centre at the 12-degree rotation put the tail band into the runway, and every take-off roll stopped. Fixed at `301a579d` (the band tilts about its low end; host test); the reruns are below |
| 4559 / 910044 trains | PASS | see the rail section |

Real rides in world 924 (`device/recordings/`, `cmvt-summary-924.txt`):
- **Headlights** (42172 and 10300 at night): `[LIGHTS]` on the HUD and a
  light block on the ground ahead of the nose, moving with the car. The
  runtime's own time (`msPerTick` in the telemetry) was 2.4-5.4 ms a tick
  driving and 1.0-2.9 idle for the McLaren with its light, 3.5-5.8 for the
  time machine: the light costs one block write per cell crossed.
- **Collision** (10300 at night into a 1 x 1 log post off its centre line):
  it stopped at the post's face with `[BLOCKED: BACK UP]` (hit at the post)
  and reversed away. The McLaren run could not test this: world 924 still
  binds an OLDER McLaren pack (`243f54b1`, built under the label "McLaren
  P1 42172", so it is a different pack uuid), whose script drives the same
  entity type without the footprint; the log shows two CMVT lines a tick.
  Left bound (924's bindings are kept).
- **Colliders count**: the barge's first attempt stopped against another
  placed model's invisible `craftmatic:collider` blocks - the shell's walls
  now stop a vehicle, as they stop a player.
- **Hover**: the barge held y −59 over the grass and over a pond and back,
  never sinking, HUD `HOVER`. Its cost at `260accca` was the finding of the
  round: 13.7-28.7 ms a tick driving (456-912 footprint checks: the whole
  100-block perimeter at four heights, twice or more per tick when turning).
  `301a579d` probes only the leading boundary; the rerun is below.
- **Time machine**: a scripted car at 91 mph (its 40.5 blocks/s top speed)
  with `[TIME CIRCUIT OFF]`, steering with the stick. Its rider sat 3
  blocks above the car: the "present" model carries a 600-LDU pole of
  Technic axles and a whip at its tail, and a model shrunk below player
  size seated its rider on the model's TOP. Fixed at `71312684`: the rider
  sits on the roof over the seat (`roofAtSeatBlocks`; 10300's seat 2.57 →
  0.30 blocks).

Second device session, packs at `b470d467` (`device/gt3-*`, `clip5-75397/`,
`clip6-10300/`):
- **The barge's cost** with only the leading boundary probed (`301a579d`):
  driving straight 68 footprint checks and 2.4-7.0 ms a tick (median 5.2;
  was 456 checks and 13.7-28.7 ms); turning 472 checks, 6.1-15.7 ms (median
  14: a turn swings half of a 100-block perimeter); idle ~2.2 ms. The time
  machine driving straight: 12-36 checks, 1.7-4.5 ms (median 2.9, was
  3.6-8.7). # TODO: a turning barge still costs ~14 ms a tick; if that
  shows as lag on the phone, probe a turn at 1-block spacing along the
  rotation only where the swept arc exceeds a block.
- **75397 GameTest PASS** again (over_water 34.65 blocks, lowest −1.14);
  **10300 PASS** with 0 Molang errors (the spark particle is gone); in 924 it
  held over 60 mph for 16 s with no error line of any kind.
- **76286 Milano**: the tail fix worked - the take-off roll left the ground
  (up 8.2 blocks, 27 blocks/s) - but flown straight it was 110 blocks out by
  its climb, stopped being readable ("Entity being invalid", outside the
  simulated area) and the test threw before its verdict. The course now
  ends the roll once airborne and circles right (`1939e916`); a vehicle
  that stops being readable ends the course with `staysInReach` false.
- **An empty car coasted off**: the time machine, got out of at 91 mph,
  coasted ~200 blocks, ran into terrain that was not loaded and fell 250
  blocks through it. Now an empty car brakes (`CAR.BRAKE`), and no scripted
  vehicle moves where the block under it or at its nose is unloaded
  (`1939e916`, host tests).

Third device session, packs at `1939e916` (`device/gt4-76286/`,
`clip7-10300/`, `recordings/cmv-clip7-10300.mp4`):
- **76286 Milano PASS 7/7** on the circling course: off the ground after a
  27.8-block roll (18.7 blocks/s), +16 blocks in the 1.5 s climb, a 162-degree
  right turn, a descending circle to a landing, then the post (4.98 / 4.98);
  `staysInReach` true, no script error.
- **10300**: the rider now sits ON the car (only the head shows over the roof
  from behind; before, the whole body floated 3 blocks up). Got out of at 91
  mph, the empty car braked at ~14 blocks/s² and stopped ~59 blocks on, on
  the grass at y −60 (session 2: ~200 blocks and a fall to −317).
  2.4-3.7 ms a tick driving, 0 Molang errors. (The telemetry rows after the
  dismount reached only the on-screen log, not the file.)
  tab does.

## Render faults from the 2026-09-25 device report, measured offline

The user reported, on the 14-pack round `243f54b1`: tearing and strobing on
every model, missing legs and arms, floating hair and figures, mangled faces,
no detail, and Gringotts' upper level translucent. Evidence and tools:
`output/render-faults-0925/` in the fixing worktree (agent a79aac62); Saga
screenshots in its `saga/` folder.

### Offline tools

- `bun scripts/_render_fault_audit.ts <pack|dir> [--explain=N] [--eps=U]`:
  every pair of drawn faces with the same outward normal on one plane
  (within `--eps` model units, default 0.02), overlapping by a positive area,
  in different colours, per actor and between actors drawn together. A face
  pressed flat against another cube's opposite face is buried and not counted
  (`buriedFaceTest`). Coaster cars are all recorded on the station point, so
  car-against-car pairs are skipped.
- `bun scripts/_pack_render.ts <pack> --out=<png> [--eye --at | --frame=<type re>]
  [--far] [--geo-from=<older pack>]`: a z-buffered software render of a
  pack's own geometry, swatches and face atlases, in the WORLD frame. `--far`
  draws the LOD hull; `--geo-from` draws an older pack's geometry under this
  pack's controllers (two packs with the same ids stacked in one world).
- `bun scripts/_figure_parts_census.ts <source>`: every NPC figure's parts with
  their rig slot and what the rig synthesised, and the figure parts left in
  the scenery.

### One rotation convention, and the world is the JSON frame mirrored in Z

The compiler writes a render-frame turn `M = Rz(c)·Ry(b)·Rx(a)` as JSON
`(−a, −b, c)` with every X coordinate mirrored. In the JSON's own coordinates
that turn is **`Rz(−rz)·Ry(ry)·Rx(−rx)`** of the JSON angles
(`pivotRotation`, `engine/bedrock-geometry-faces.ts`), and the game's world is
those coordinates **mirrored in Z** (then the actor's yaw, then its
position). Two consumers had other conventions: the Walk add-on preview
applied `Euler(rx, −ry, −rz)` to unmirrored JSON coordinates (every part turned
about X or Y stood out of 76417's walls at the wrong angle, and every door,
figure and seat sat mirrored across its actor's origin, a door two blocks in
front of its doorway), and the LOD hull applied `Rz(rz)·Ry(ry)·Rx(rx)`. Both
now call `pivotRotation`; the preview holder scales Z by −1. Verified by
rendering 76417 (roofs flush, doors in their doorways) and by host tests; the
preview itself was not re-opened in a browser.

### 1-2. Hatching, tearing, strobing: coplanar faces of two colours

Two parts the source sinks into each other or lays flush on one plane leave
faces of different colours on one plane; the depth test cannot order them.
Measured on the round's packs (visible pairs / block faces of overlap):
76417 4,766 / 46.5, 76457 3,920 / 17.4, 10365 2,278 / 33.3, 42703 5,216 /
33.6, 11374 7,712 / 27.4. **Not a regression**: the same geometry measures the
same in round `1e33902c` and in the 2026-09-22 sweep; 76417 doubled on
2026-09-24 when its source became the assembled LXFML.

Fix: `separateCoplanarFaces` runs on every compiled entity before chunking.
Each pair's WINNING face is pushed out by `COPLANAR_SEPARATION_UNITS` (0.15
units, 1/107 block): the smaller face (the tile or print sunk into a surface),
then the smaller cube, then opaque over translucent; a face decal never moves
and whatever shares its plane goes in front; buried pairs are left alone.
Diagnostics: `coplanar {pairsFound, areaFound, facesGrown, pairsLeft}` per
entity. After (`b6c1c882`): 76417 264 / 1.0, 76457 214 / 0.98, 10365 121 /
1.0, 42703 42 / 0.32, 11374 571 / 1.78.

**What survived it (A-17, 2026-11-15)**, 8,509 pairs / 30.5 block faces over
the 40 favourites: 56 % were pairs INSIDE one shell left by the three-pass
cap (a push lands the winner on a third face's plane, a chain; re-separating
the shipped shells settled every one within 7 more passes), and 43 % were
pairs BETWEEN entities, which a per-entity pass cannot see: a door leaf,
window or turntable flush with the shell, a figure's foot on a plate, a
pinball button in its cabinet. The pass now runs to convergence (cap
`COPLANAR_SEPARATION_MAX_PASSES` 10), and once every entity is placed
`separateEntitiesFromNeighbours` (cross-entity-coplanar.ts) pushes each
placed entity's face out in front of the shell chunks and of the entities
handled before it, rewriting only that entity's geometry. A moving actor is
separated where it RESTS, never at its record (every car of a train is
recorded at the station point): a coaster car where the runtime parks a newly
placed train (`coasterParkedCarPoses`, the runtime's first-tick arithmetic
restated; `test/bedrock-coaster.test.ts` runs the real runtime against it),
when that pose is level within 0.25 degrees; a lift car at each of its stops
(`liftCarRestingPoses`); a lift platform and counterweight at their records
(the hoist's parked pose). `_render_fault_audit.ts` and `_pack_render.ts
--parked` place them the same way (`scripts/pack-resting-poses.ts`). Still
skipped: source-seated figures (how Bedrock places a non-player rider over a
seat and the sitting pose are unmeasured, `TODO(a17-moving)`), funfair and
orbit cars, and the fabricated grey cart (no compiled geometry).

Two measuring faults hid the rest (same day). `coplanarFaces` bucketed faces by
their normal rounded to 1e-3 and by plane offset `d`: two Euler spellings of
one tilt (76269's turned floor: `[-0.01, 46.71, 1.47]` and
`[-179.97, 43.29, -178.48]`) are 0.026 degrees apart, so their normals rounded
into neighbouring buckets, and their offsets - measured at the frame's origin
- differed by 0.04 units at the compile's origin and by 0.007 at the model's
placement. The compile measured nothing there and the audit counted 133 pairs
in one chunk. Candidates now come from the 26 neighbouring normal buckets too,
cut into runs along the normal's dominant axis, and each pair's distance is
measured over its OVERLAP (`CoplanarHit.lead` / `leadBack`), which the
separation pushes against. The audit is position-independent since, so counts
before 2026-11-15 under-read near-parallel pairs; compare builds only under one
version of the tool. `buriedFaceTest` had the same fault (contacts indexed by plane offset) and
reads contacts over the overlap since. One pass now settles a plane's layers
(each pair is a constraint `disp(w) >= disp(l) + offset - lead`, relaxed), a
pass after a push measures only near the moved faces, and the cap is 16.

Result (`_render_fault_audit.ts` at the final tool, packs built with face art
like the favourites gate `favgate-e7da6e47`, pairs / block faces before ->
after): 11374 710 / 2.25 -> 0 / 0.00, 76269 678 / 2.79 -> 5 / 0.01, 75397
152 / 0.81 -> 0, 41395 22 / 0.06 -> 0, 42663 32 / 0.08 -> 0, 10303 575 /
1.83 -> 322 / 1.03, 10261 198 / 1.30 -> 70 / 0.89. What is left on the two
coasters is their cars (and 10303's counterweight) measured at the station
record point, where every car of a train is recorded; the ride spaces them
along the track. Over the 40 favourites the baseline at
this tool is 10,627 pairs / 40.43 block faces (sweep `4da29033`). Measured at
the parked poses (2026-11-19) those leftovers were 0.28 (10303) and 0.13
(10261) block faces, most of the record-point figure being cars overlapping
the shell where no car stands; after separating at the parked poses 0.00 and
0.04 (the seated kiosk figure), 10788's lift car 0.57 -> 0.00 over its three
stops, 42703 0.43 -> 0.00.

**The push is sized under the entity's grain (2026-11-19).** Every face of a
compiled part lies on a plane of its grain, and an entity compiled small has
those planes closer together than the full 0.15-unit push: 10337's car is drawn
at 0.084 units per LDU, so its 2-LDU grain is 0.168 units and each pushed face
landed 0.02 from the next grain plane, on whatever face stood there. Every pass
settled ~5,500 pairs and made as many; the 16-pass cap shipped 5,543, the
compile spent ~11 of its 12 minutes in the separation (718 s; 47 s after), and the runaway pushes
visibly mangled the wheels (`output/lambo/wheel-old.png` in the gen-lambo
worktree). The push is now `coplanarSeparationOffset(finest shipped grain,
units per LDU)` = min(0.15, a quarter of one grain step), so every full-size
entity keeps 0.15 and a model compiled below minifig scale pushes less (a
model drawn at a quarter of the size is seen at a quarter of the distance for
the same picture). 10337 2,697 / 3.84 -> 4 / 0.00;
42172 80 / 0.07 -> 41 / 0.03; non-favourites 6753 (0.25x) 3,309 pairs left ->
0, 669 s -> 61 s; 8289 46 -> 0, 188 s -> 66 s. `buriedFaceTest` now rejects a
neighbour by area and box before clipping (4 ms -> 0.3 ms a query on the car's
wheels). The cross-entity pass (`separateEntitiesFromNeighbours`) pushes a
placed entity against its neighbours by the same push, read from its compile
record (`diagnostics.coplanar.offset`; a geometry without one, a rail chunk,
keeps 0.15): only the rewritten entity's faces move, so only its grain bounds
the step (gen-xoffset 2026-11-19: 42172's car moved 12 cubes, nothing else
changed in 10337, 6753, 8289, 10303 or 31060).

**What it does not fix**: the horizontal striping under 42703's arches and
on round columns (Saga, `saga/after-42703-arch-b6c1c882.jpg`) is the stair-step
of a curved part at the 2 LDU grain, drawn with face shading. It is geometry,
it is in the offline render too, and the audit does not count it.

### 3. Missing legs and arms

The figures themselves are complete in 76457 (legs, hips, arms, hands). What
is missing is in the SOURCE: 41732 has three mini-dolls with hips and no legs
(the leg element has no LDraw mapping) and the rig synthesised legs only for a
minifig. `assembleMinifig` now gives a doll without legs `92251` in its hips'
colour, and a doll with NO arm the two plain arms (`MINIDOLL_DEFAULT_PARTS`); a
doll with one arm (42703's stump) is left as built. Goblins' short legs are
`41879` on the hips bone: correct, not missing.

### 4. Floating hair

BrickLink names hair `MINI WIG, NO. 366` (its `bl_` copies) and `MINI WIG
NO. 13` (official files). Neither matched a hair pattern, so a doll carried its
hair in its HAND (41732 x3, 42703) - hair floating beside the figure. It is now
hair on both rigs. Still open: loose accessories the source leaves in the
air (76417's display scatter: 84 figure parts outside any NPC, 22 Viking
helmets and 7 fezzes among them) stay in the shell where the source put them
(Saga, `saga/after-76417-figures-b6c1c882.jpg`: a hat and a hair piece in
mid-air beside the line-up).

### 5. Faces

Photo face art (`--faces`, BrickLink cut-outs) kept the photo's own lit and
shaded skin over the head's swatch, through a ragged mask: a mottle of two
skins around the features. `faceArtImage` now drops texels within
`PHOTO_SKIN_TOLERANCE` (56) of the photo's dominant skin (`photoSkinColour`),
so the head's own colour shows and only ink is drawn. Art that is not a face
on skin (under 64 texels, or no single colour a quarter of it) is kept whole.
Face art has shipped since round `8346fb29` (2026-09-24).

### 6. Detail, and the texture-pack question

There is no texture pack to install and none to remove for detail: every pack
ships ONE flat 16x16 swatch per LEGO colour (plus 16x16 MER and normal maps for
PBR), and printed heads are its only images. The owl, printed tiles and
stickers are their moulds' shapes in flat colour. The resource pack's manifest
used to say "HD LEGO textures", which is why the question came up; it now says
what it ships.

An OLDER pack can override a newer one: rounds before `243f54b1` labelled
76417 `Gringotts` and 76457 `Hogsmeade`, so their packs carry different uuids
(`6fd3b8ff…`/`6afa018a…` for 76417) but the SAME entity and geometry ids
(`craftmatic:gringotts_76417_shell`, `geometry.craftmatic.gringotts_76417_shell_mesh_N`).
If both are active in one world, the one higher in the stack wins per id, and a
mix (older geometry under newer controllers) is possible. Remove the older
versions from the world's Behavior and Resource Packs; a pack merely installed
and not active in the world changes nothing.

### 7. Floating figures

Two causes, both measured. (a) A figure's geometry stood on its lowest cube,
and 76457 places a second wand at every figure's feet, grouped into the figure
and hung from its hand: the whole figure stood 2.73 units (0.17 block) above
the floor. A loose accessory now joins a figure only from hand height
(`HELD_BELOW_LDU` 48, torso frame), and a rigged entity's floor is its body's
lowest cube, not what it holds. (b) The 243f54b1 packs lifted a figure standing
inside a collider column onto its top at spawn (76417 figures 9-11: 1.2-1.5
blocks); round 2 of the figures work (`4872d616`, merged after that round)
decides the spawn at export. Saga, `b6c1c882`: the 76417 line-up stands on the
ground.

### 8. The translucent upper level

At a distance the LOD hull draws 76417, and its glass cells showed the hull's
hollow inside through the skylight (`--far` render: a translucent sheet over
the upper floor with loose blocks visible through it, as in the user's
screenshot). The hull now never lets a translucent colour take a cell with
anything opaque in it, and draws every hull colour opaque (`ad90f46d`). Not
seen on a device yet.

### Device check (Saga, world 925, `b6c1c882`)

Deployed with `_pixel_dev_deploy.py --serial 192.168.1.243:5555 --exclusive`
(14/14 bound, 0 content-log errors). 42703's arch before/after and 76417's bank
level: no diagonal hatching; the arch's stair-step striping remains (above).
Typing into the Saga's chat over adb drops and reorders characters and the
first character lands at the END of the field: type one character at a time,
then move the `/` to the front (`scripts/_saga_chat.sh`; check the field in a
screenshot before sending, it is still not always right).

## Gabby's Dollhouse: slides, a lift, a ship beside its spa (2026-09-26)

The five Gabby's Dollhouse sets (10796 Kitty Care Ear, 10797 Party Room, 10788
Dollhouse, 10786 Ship & Spa, 11204 Aquarium Adventure; LEGO 4+) were the first
mini-doll sets through the pipeline. What they needed, all general rules:

- **A mini-doll is minifig-scale evidence** (`addon-scale.ts`
  `MINIDOLL_BODY_PARTS`: 92198 head and its prints, 92248 hips, the torsos).
  Every one read "no minifig" before; 10786's title word "Ship" then shrank the
  whole set to a 0.49x display boat. All five now export at 1x.
- **A title that joins a vehicle to a place is a scene** (`playable-components.ts`
  `isVehicleAndPlaceLabel`: "Ship & Spa", "Car and Garage" - `&`/`and` plus a
  place word). 10786's ship is found in the scene by its hull
  (`scene-vehicles.ts`), rides as the scripted boat, and the spa stays in the
  shell. A scene vehicle keeps the loose props on its deck
  (`attachLooseProps`): before, a detached prop was exported nowhere.
- **Slides and lifts ride** (`engine/bedrock-rides.ts`, `scripts/rides.js`;
  physics spec section 4.7). Every part described `Slide ...` is a slide: its
  running line is read from the chute's BED - the part's top surface (4-LDU
  cells) less its rims (a cell with a cell 12 LDU lower within 8 LDU is the
  top of a side wall) - banded by height; an invisible ride seat stands at the
  top, and sitting on it carries the player down (2 -> 8 blocks/s) and off at
  a 24-LDU run-out; the seat then returns. A lift is the set's own ELEVATOR
  PLATFORM (a mould its description names so, 3863) running in a column of
  frames or guides stacked over its footprint; the car is the platform and
  what stands on it, the rider stands on its most common top surface, and a
  stop is every room floor (flat parts by AREA, merged per 72 LDU) at which
  the whole car stays in the column. The car is its own entity of its exact
  bricks; tapping it (or its seat) carries car and rider to the next floor (up
  to the top, then down, 1.5 blocks/s) and sets the rider on that floor
  beside the shaft, on a part whose top is the floor, with a player's standing
  room. The placement writes each ride's path and exits in WORLD points
  (`PlacementActor.ride*`), so the runtime only follows points. Found: a
  slide in all five sets; 10788's lift (3863 in four grooved door frames,
  3 floors). 10788's rooms above the ground floor are not reachable on foot
  at any size (clearance report: 2 of 23 rooms at 100 %); the lift is the way
  up. See "The user's report" below for what the first version got wrong.
- **A playground swing is a seat** (`isSwingSeat`: Studio names 67075
  `Friends Swing 2 x 6 x 5 1/3`); its pan is the seat under the bar, not the
  bar (`seatPanLocalY(mesh, hanging)`).
- **A canopy on its handle bar opens like a lid** (18990, 11204's bubble dome).

Sources: the DbixConvV3 file is each set's pick (10788 verified; the others are
staged captures laid out in a row, not exploded). Published this round (clego
`5efac7c4`, `698cd61a`): 10786's hull (`28925c01` in its top colour, a purple
hull under a grey deck -> `28925c06` in white, as on the box) and life jacket
(`24184.dat`, which no library ships -> `bl_24184.dat`), and LEGOID colours for
10788/10797/11204 (coral seaweed, satin trans-pink domes, a seahorse drew as
colour 16).

Not in any library, so not in any pack (report, do not invent): the cats'
micro-doll bodies (65213 MerCat, 102297 Pandy Paws, 5690-5692 kittens and
cupcakes) and Pandy's head 3862; MerCat's head 4040 is drawn but stands alone.
Gabby's legs (LDD 35641/35613/35621) were dropped by the converter until the
mini-doll round (clego `f0b0d857`) republished all five with whole dolls.

**On the devices** (`output/gabby-0926/{pixel,saga}/REPORT.md` in the round's
worktree; content log 0 errors / 0 overridden in every session): all five
place; 10788's lift carried the rider up, up and down with clean dismounts
(Saga) and moved up and down (Pixel); slides ran on 10796, 10797 and 10788;
10786's boat boards and reports AGROUND on grass. With the seat on 10788's
solid car floor the rider saw only wall colour for the whole ride; the seat now
rises so the eye clears the car's top (`ebb20563`), and the Pixel then saw the
room. Boarding a ride from chat is `/ride @s start_riding @e[type=<pack>_ride,c=1]`
(`c=1` takes the NEAREST ride seat: 10788's slide and lift share the type).
Not seen working: 11204's dome and chest lids (no tap found their hit boxes),
the swing, the carts, 10797's turntable and stool, the drawers.

### The user's report and the play round (2026-09-29, Saga, `output/gabby-play-0929/`)

"The gabby cars obstructed driver view when mounted, the slide in the
dollhouse was misaligned and the elevator didn't seem functional." Played at
100 % on the Saga (world 925) before and after; what was wrong and why:

- **A doll car's guessed seat put the eye in its bodywork.** With no figure,
  seat, wheel or glass (`default-cabin`) the seat is a guess, and on 10797's
  cat bus its eye saw 0 of 15 forward rays out. A guessed seat is now judged
  by its view (`forwardView`, `VIEW` in `cockpit-seat.ts`): below 90 % clear
  it moves to the nearest model surface whose eye sees out (10797: its rear
  deck; 10796: onto each cart). Only at minifig scale: a display car shrunk
  to its real length has a real cabin whose bonnet fills the low rays (42172
  scored 0.4 and moved onto its roof in a first try; its windscreen view is
  device-checked good). Vehicle audit (`_vehicle_audit.ts --seats`, 41
  default rideables + 4 Gabby): the three Gabby cars and 60367's sub5
  airport vehicle change (its rider, hidden at 100 %, now sits drawn on top
  with a clear view); every other seat is identical.
- **A scripted car fell through the world under an overhang.** The ground
  scan read a collider's top 2 blocks over a 1-block car as a wall under its
  centre, then "no ground", and 10797's car fell to y -104. The scan now skips
  a span whose underside is over the car's base, and a wall under the centre
  holds the car's height (`bedrock-vehicle.ts`, host tests).
- **The slide ran on its rails.** 27976's side walls stand 30 LDU over its
  bed and the top-surface map read them; rim cells are now dropped.
- **The lift's car was the wrong assembly.** "A car standing on two
  supports" found only the cap of the shaft's back wall (bricks on three
  `Support 2 x 2 x 13`), which then flew over the roof; the real car, the pink
  3863 elevator platform in four grooved door frames, never moved. Lifts are
  now found from the platform (`isLiftCarDescription`), stops are the room
  floors (2629 2/3 bricks, by area; the rim tiles under them had been counted
  and the car stopped a third of a block low), and a tap on the car boards it.
- The controls hint in a car's action bar now shows for 5 s only: it sat over
  the car in the chase view on a phone.

### The slide's seat could not be boarded by a tap (Pixel round 29c, 2026-09-29)

At 100 % 10788's slide seat idles at 5577.88,-50.08,5607.75 (model
9.878,9.918,3.749: the chute's top band), inside `collider_w6[0,16]` at
(9,9,3) - the west wall's band, x 9.75..10 - with the chute's own full
collider beside it. Three taps from 2.6 and 0.8 blocks boarded nobody;
`/ride` on the same seat ran the chute (2.4 blocks). The lift boarded, by a
tap on its CAR. Why, and what changed (`output/gabby-fix-0929/`):

- **The colliders were not in the way.** Every collider block ships
  `selection_box: false`, so a tap's ray passes through them (that is how a
  tap reaches a door in its wall, docs/bedrock-interactivity.md "Taps through
  walls"); `playerInteractWithBlock` can never fire for one, so a block
  handler was no fix. Four of the six slide sets idle their seat inside a
  collider (41395 in a full block, 41703 `w12`, 10796 `collider[4,14]`, 11204
  `w1`; 42652's two do not): the seat sits ON the chute's bed and the chute's
  cell is a collider. The idle points are unchanged (`seat-idle-points-*.txt`):
  the bed between the rims is where a child aims; a seat lifted over the
  colliders would float over the rims.
- **A touch tap is a HIT.** The phone sends `entityHitEntity` for a tap and
  `playerInteractWithEntity` only for a press held ~0.5 s (the pinball
  measurements); a vanilla rideable mounts on the interact alone. `rides.js`
  boarded a tapped lift CAR (`addRider`) and ignored a hit on the seat itself
  - the only target a slide has. `board()` now seats the tapping player on
  the seat too (slide or lift; never an orbit's), a second tap or the held
  press adds nobody twice; `test/bedrock-rides.test.ts` pins the Pixel's
  seat point inside its `w6` cell and the tap. Replay of HEAD `335e4cc8`
  against the fix: 0 -> 1 riders (`tap-replay-before-after.txt`).
- **The seat's pick box is the chute's width.** With no collision the box is
  only what a tap picks; 0.5 x 0.5 covered the middle third of a 1.5-block
  chute. `RIDE_SEAT_TAP_BOX` (1.0 x 0.6, the bed's width and the rims'
  height) is the new box for both ride kinds; the size groups scale it.
- **Floor 3's west room DOES hold the player.** The round's teleports to
  y -52 (model 8.0) were 0.19 block UNDER the 2629 slab's top (8.1875,
  `collider[lo=3,hi=8]` at every x 11..14, z 2..3, untrimmed) and, at z 4.0,
  inside the front wall's band (z 4..4.25), and x 5575-5576 (model 7-8) is
  OUTSIDE the west wall (9.75) where the slide hangs; the east probe stood on
  the front wall's top at exactly 8.0. The per-tick player replays all five
  probes to the block (fall to 4.938 = the device's -55.06, two to the
  ground, two held) and, dropped from over the furniture, rests on floor 3 at
  50 of 50 west-room and 55 of 55 east-room points; `_walk_line.ts --y=9.6`
  crosses the room without a fall (`floor3-west-room-diagnosis.txt`). Not a
  trim; nothing changed.

Device-unproven: that the Pixel's pick meets the widened box on the
chute's top, and the tap boarding itself (the fixed runtime has only run on
the host).

## Minifig Creator wand on the phones (2026-09-26)

The creator's properties first loaded on the device on 2026-09-25, so this
was the first round in which the wand's forms could be used by hand (Saga,
world 925, `bun scripts/_minifig_ref.ts --creator=starter --label="Minifig
Creator"`; evidence `output/minifig-wand-0926/` in the wand worktree:
`saga/` = the committed build before any fix, `saga2..4/` = the fixes).

What was wrong on the device, each fixed at the root with a host test that
fails without it:

- **The draft spawned at the player's feet**, inside the camera: the preview
  of every edit was invisible. It now stands 3.2 ahead / 3.2 to the right of
  the view (45 degrees: a phone form covers about 35 degrees either side of
  centre), facing the player, and comes back there when the wand opens.
- **Every part drew with `entity_alphablend`.** The torso's neck showed
  through the face, the torso print through the back, and a figure's body
  dropped out of the picture a few blocks off. The client entity now has
  `entity` for opaque colours and `entity_alphablend` only for the
  translucent ones, chosen per colour index (`Array.mat`).
- **The library's placeholder compile colour leaked**: every head carried a
  red top stud (a stud took the PLACEMENT colour, so it became a fixed-colour
  "print" layer) and a plain head's drawn face was WHITE ink (chosen against
  a red skin). Studs now inherit colour 16 under `inheritMaterialId`
  (`ldraw-entity-compiler.ts`), and each slot's parts compile in that slot's
  default colour.
- **`armor_offset.default_neck`**: Bedrock derives that locator from a
  geometry's `head` bone. The bones-only empty geometry (index 0 of an
  optional slot, and every unchosen print layer) had its bones at the
  origin, so every head and hair geometry logged "model already has a locator
  … that doesn't exactly match". The empty geometry now repeats the compiled
  pivots; the Saga content log for a load of the pack has no error at all.
- **Colours read "Colour 0 … Colour 378"**: now the LDraw names
  (`ldraw-color-names.json`) with the swatch PNG as the button icon.
- **A 15-button main menu** that needed scrolling for everything but the
  head: now Parts and colours / Pose / Place / My figures first (the four a
  Saga shows unscrolled), then Undo, Name and figure code, Discard.
- **The screen after a choice read the old part** ("Now: Plain torso" after
  choosing the printed one): `setProperty` lands at the END of the tick, so
  the next screen waits one tick.
- **Using the wand on a placed figure silently deleted the unsaved draft**;
  it now asks ("Edit this figure?" / "Keep my draft").
- **A draft left in the world survived a reload**: the start-up sweep ran
  before the chunk round the player loaded. Drafts are also swept on
  `entityLoad`, sparing any online player's current draft or edit.
- **A failed place closed the wand** with only a chat line; it now returns to
  the Place screen. A place's chat note no longer repeats on the next screen.
- **"Sit on the seat I look at" never found a seat**: a set's seat is a thin
  invisible box and a touch screen has no crosshair, so the exact view ray
  missed. The nearest free seat within 25 degrees of the view and 8 blocks is
  taken when the ray misses; on the Saga the figure then sat on a 76457 seat.
- **The rig's `look` animation turned the creator head 60-90 degrees off the
  body** (face on the side, torso print square on) for a draft with no look
  target. It is dropped from the creator entity. The pack's reference NPC
  (`minifig_fig1`, the ordinary set-figure path) showed the same turned head
  on the Saga: `TODO(figures)` - measure the look animation's sign against the
  Z-mirrored geometry frame; every set figure uses it.

New functions (the wand had none of these): **poses** (`craftmatic:pose`,
Standing / Waving / Pointing / Arms up / Holding out / Sitting, client
animations gated on the property; Sitting never walks), **place to walk or
to stand still** (a still figure gets the walker's `seated` home, so
`scripts/figures.js` never walks it), **sit on a seat**, **pick up / move /
remove a placed figure**, and **Undo** for every edit, place, removal and
saved-figure deletion (20 steps, this session). The operations are plain
functions published on `globalThis.craftmaticMinifigWand`; the forms call
them, and so does the GameTest `creator_wand_<id>` (a simulated player cannot
answer a form).

Device results, Saga (world 925, build `6a77244b`): open from the hotbar and
by long-press use; draft beside the view; head, torso, colour, name edits
land and show; poses draw (Arms up); place to stand still holds 15 s;
place-at-aim; sit on a seat; sneak-use places a walking copy; pick up a
placed figure (edit title and Done); remove with confirmation; Undo brings the
removed figure back; save, reload the world, load (saved list and placed
figures survive the reload); delete a saved figure; content log clean.
Not proved on a device: a released figure walking after a place (the
`creator_<id>` GameTest proved it on the Pixel on 2026-09-25, before this
round), the `creator_wand_<id>` GameTest itself (the Pixel was locked by
another agent), the Pixel's own screen, and a figure code pasted by hand.

## Mini-doll faces and whole bodies (2026-09-26)

The user's ask was "all princess faces and whole bodies": every mini-doll
(Friends, Disney Princess, Gabby's Dollhouse) with its own face and a complete
body. Population: the doll favourites 41395 41703 41732 42639 42652 42663 42670
43267, plus 42703 and the Gabby sets 10796 10797 10788 10786 11204 - 52 doll
placements, 45 distinct dolls. Evidence root `output/dolls-0926/`.

### Census (`bun scripts/_figure_parts_census.ts <sources> --dolls --faces=<dir> --json=<out>`)

Per doll: head part and print id, which face the pack draws
(`ldraw-print`, `art`, `default:*`), and every body slot as `source`,
`synthesized` or `missing`; loose doll parts with their nearest anchor; totals
per placement AND per distinct doll. Before -> after, per DISTINCT doll (42 before, 45 after:
the restored heads and colours tell apart dolls that read as one before;
51 -> 52 placements, the extra one 42639's male doll, whose head was dropped):

| slot | before | after |
|---|---|---|
| face | 18 LDraw print, 20 plain head with no print id, 4 no head | 19 print, 24 art (local builds) / default doll face, 2 synthesised head (default face) |
| legs | 20 synthesised (the source had none) | 2 synthesised (41395's Mecabricks source) |
| arms | 1 missing, 1 synthesised | all source |
| torso | 2 synthesised | all source |
| head | 4 missing | 2 synthesised (41395) |
| hair | 8 missing | 7 missing (hair moulds with no LDraw part, see open items) |

Most of the gap was in the SOURCES, not the rig: the DBIX conversions dropped
the doll moulds LDD numbers anew (`output/dolls-0926/doll-unresolved-designs.json`):
the male head 28649 (52 sets), the back-pocket trousers 35582/35641 (37 + 26
sets), the girl torso and arms 35678-35680 (38 sets; 42703's stump doll had no
torso), skirts, shorts. And the 2023 thin-hinge legs 1015151 were dropped
SILENTLY: an unresolved design id of a million or more is counted as a sticker.

### Sources (clego `c246a71d`, published `f0b0d857`)

- `reconvert_dbix.DOLL_ROWS` maps each dropped mould to the LDraw sub-part the
  LDraw composite of the same Rebrickable number uses (`16925` = `92253` legs +
  `92248` hips; `100811` = `1006030` + `2758` stump + `92245`); identity rows,
  because a doll part takes `dbix_figure_align`'s SLOT correction. Four
  NEAREST rows (109803, 1013035, 105316, 65224) take the closest mould.
- `dbix_align.FIGURE_TURN`: Studio's `5828` doll hair is modelled facing
  backwards (bounds z -29..18.6); its curls hung over 42703's and Gabby's faces.
- `dbix_doll_patch.py` carries only doll lines into published files: aligned
  by part SEQUENCE (a polished file's parked dolls are followed), missing doll
  placements inserted, colour-16 doll placements recoloured (41732's arms and
  heads rendered grey), HEAD_PRINT lines added, the 5828 turn applied. Every
  changed line was checked to be a doll line.
- Gate v2 rejected 7 of 13: each added doll part reads as a new unconnected
  component (dolls have no stud connections); figure defects fell to 0 in 9.
  Published on the eye check of before/after doll line-ups
  (`scripts/_doll_lineup_ab.py`, `output/dolls-0926/src-r2/lineups/`).

### Faces

- Print ids: a doll head no library prints carries Rebrickable's id
  (`0 !CRAFTMATIC HEAD_PRINT 92198pr0147`; BrickLink numbers doll prints as
  unrelated items). `gen-ldd-print-map.py` writes 449 such `n:` rows.
- Art (local builds, `--faces=`): `scripts/doll_face_art.py` fits the LDraw
  head mesh to LEGO's three-quarter element render (Rebrickable serves it by
  element id; silhouette IoU 0.94-0.97, yaw 39-48, pitch 28-40), reads the face
  off the fitted surface, fits a quadratic SHADED skin and keeps only the print,
  mirrors the far half from the near eye where the photo saw it at a grazing
  angle, and cleans speckle. Sheet: `output/dolls-0926/face-measure/doll-art-sheet.png`.
  Stated limits: the far eye is reconstructed by mirroring (an asymmetric print
  comes out symmetric there), 41732's 2023 renders fit worst (IoU 0.94-0.96)
  and their faces are the weakest, and gold on nougat skin is lost.
- The DEFAULT doll face (no print, no art) is a texture drawn where 38 LDraw
  doll prints put their features (`_doll_face_measure.ts`: eyes 0.22 of the
  width off centre at 0.48 of the height, mouth at 0.82), reported as
  `faceTextures.default`, never as the doll's own face.
- Doll art spans the head's whole FRONT (`faceArtRect`): the 80 %-width body
  rectangle a minifig uses stops above a doll's mouth. A doll head's art skips
  the photo-skin pass (it is already cut; the pass punched out the irises).
- A doll's face decal is TILED over its round front (2 LDU columns, split where
  the head's compiled front steps), each tile proud of the cuboids under it.

### Bodies (`minifig-rig.ts`)

- Measured on the library (`scripts/_doll_proportions.ts`): the woman/girl/boy
  canon holds; the MAN (`92242`/`1011355` torso) has his head at 36.2, arms at
  +-12.5, hips 27.9, legs 75.3 (`92240c01`); thin-hinge hips (`1015152`) carry
  their legs 46.4 below them, not 47.4. `minidollCanon` picks the canon by
  torso and hips; `minidollBones` puts the pivots there.
- A doll missing an arm gets it in its other arm's colour (a `2758` stump is
  kept as the limb difference LEGO moulds); a doll that lost its head gets the
  plain doll head (the man's for a man) in its arms' skin tone.
- BrickLink `MINI WIG` copies group with their doll (`isFigurePart`); a SEATED
  doll's legs (soles 48 LDU forward) stay with her (`SEATED_DOLL_LEGS_REACH`).
- The head turns at the NECK (-19.2 / -19.8), not at the head mould's origin,
  which is the top of the crown: `look` swung the chin across the torso.

### On the Saga (2026-09-26, world 925, `packs-c0737b89`)

Deployed in place over round 26c; content log clean. The pink-haired
mermaid of 42703 (`92198pr0147`, no LDraw print) went from a blank face to
her own (photo art); 41732's dolls lost their grey (colour-16) heads and arms;
all five 43267 princesses and mermaid Gabby have faces, hair and tails. A doll
walked with its head on its body; `/ride` seated one. Not captured: the seated
bend from the side, an arm swing mid-stride, the Pixel. Evidence
`output/dolls-0926/saga/` (pairs are matched by DOLL: figure numbers moved
when the stump doll gained its torso).

## Flyer mounts and companions: 11390's Flying Nimbus (2026-09-29)

Code: `web/src/engine/set-canon.ts` (the per-set canon table),
`web/src/engine/bedrock-flyer.ts` (the mount detector, the orbit path, the
summon-and-fade runtime `scripts/flyer.js`), `bedrock-rides.ts` (ride kind
`orbit`), `bedrock-vehicle.ts` (`VehicleMotion` `flyer`, `FLYER_BOB`),
`playable-addon.ts` (the flyer entity, the companion seat and cloud, the
README paragraph), `schem-pipeline.ts` (the mount stage). Constants and
their reasons: `docs/physics-architecture.md` §4.6, §4.7, §9. Tests:
`test/set-canon.test.ts`, `test/bedrock-flyer.test.ts`,
`test/nimbus-fixture.test.ts`, `test/vehicle-driver.test.ts`; device test
`flyer_<id>` (docs/testing-guide.md). Built for LEGO 11390 (Dragon Ball:
Shenron & Goku, 1,764 pieces, released 2026-11-01) BEFORE its model file
existed, against `test/fixtures/nimbus-fixture.ldr`
(`scripts/_nimbus_fixture_gen.ts`): a rock-and-dragon pillar on a black base
and a minifig on a 26-part golden cloud joined to the rock by a trans-clear
bar. Nothing is keyed on the set's part ids.

**Saga round, 2026-09-29** (`output/nimbus-saga-0929/`, the fixture pack on
26.52): the orbit runs at 3.0 blocks/s and 0.79 of the pillar's height; a tap
summons with the puff and mounts at once; the player sits on top; forward is
the look direction; Jump climbs ~20 blocks/s; hands off holds altitude; back
+ Jump descends; an empty cloud fades at 58-61 s; the cap holds 8; undo is
clean; the content log has 0 errors. Five defects, fixed the same day
(`output/nimbus-fix-0929/`), none of the fixes device-proven yet:

1. *Look down did not dive.* The native hover controller does not turn the
   look pitch into descent; only the `craftmatic:descending` group does. The
   driver (`vehicleDriverRuntime`) now reads `rider.getRotation().x` and puts
   the group in past `FLYER.DIVE_PITCH_DEG` (25), out again when the look
   levels; back + Jump is unchanged. So the dive is look down AND hold Jump,
   and the HUD says `LOOK DOWN + JUMP: DIVE` (`test/vehicle-driver.test.ts`).
2. *Sneak at altitude dropped the rider 229 blocks* (from ALT 169). No
   Script API dismount event exists (@minecraft/server 2.9.0), so `flyer.js`
   polls who is aboard a summoned cloud every 10 ticks; a player no longer
   aboard with no solid block within `FLYER.DISMOUNT_DROP_BLOCKS` (2) under
   their feet gets `slow_falling` for `FLYER.DISMOUNT_SLOW_FALL_TICKS` (600,
   no particles) and the action bar `Floating down`. The fade's eject and the
   cap count as leaving too (`test/bedrock-flyer.test.ts`).
3. *The summon hint vanished within 4 ticks* under the driver HUD. The one-shot
   is gone; the driver shows `NIMBUS! Jump climbs, look down + Jump dives,
   sneak gets off` for the first `FLYER.RIDE_HINT_TICKS` (60) of every ride
   (a new rider restarts it), then the speed line.
4. *The HUD read 99 mph at ~10 blocks/s* (`flight-hud-strip.jpg`: 0 / 24.9 /
   60.2 / 99.0). A native mount is client-authoritative and its server
   position moves in bursts, so one 2-tick delta is several ticks of motion.
   `riddenVelocity` now keeps the positions at which the mount MOVED over
   `DRIVER_SPEED_WINDOW_TICKS` (20) and reads the mean between the first and
   the last: exact for any burst cadence up to a second; no move for a second
   is 0; a step over `DRIVER_TELEPORT_BLOCKS` (5) is a teleport. The rotor
   shares the path.
5. *3,101 content-log lines* `[Sound][verbose] No sound found for block type
   'normal' and event type 'fly'` (~10/min idle, 240/min flying). The source
   is ANY entity moved through the air, not only a hovering one: with only
   Goku's orbit placed - a ride car, its seat and a figure, none with
   `can_fly` / `movement.hover` - the Saga logged 45-72/min. The line names
   the block-MATERIAL table (`normal` is air's material), resolved the way an
   entity's `step` / `jump` / `land` / `fall` over a block are: through
   `interactive_sounds.block_sounds.<material>.events`. Vanilla defines `fly`
   there for no material, so the line is vanilla's own for every flying mob.
   **Measured (Saga A/B, 2026-09-29/30, `output/fly-sound-ab-0929/`):** the RP
   `sounds.json` `interactive_sounds.block_sounds.normal` holding vanilla's
   interactive `normal` events verbatim plus `"fly": ""` read **0 lines in
   every window** (orbit idle 3 min, standing by the orbit, 60 s of flight,
   3 min mounted idle) against 355 in the baseline's 60 s flight. Per-entity
   entries do NOTHING: the parrot-style `entity_sounds.<id>.events.fly: ""`
   (711 lines with it, Pixel), the per-entity
   `interactive_sounds.entity_sounds.<id>.events.fly: { default: "" }` (Pixel
   and Saga), and a real silent `.ogg` sound definition named per entity in
   both tables (404 lines in 60 s of flight). `flySoundEvents` now writes the
   block entry into every pack whose behaviour pack declares an entity
   (vanilla's events are the typed constant
   `VANILLA_INTERACTIVE_NORMAL_BLOCK_SOUNDS`, bedrock-samples format 1.26.50,
   fetched 2026-09-29), and `scripts/_mcaddon_check.py` fails a pack with an
   entity that lacks `fly: ""` or any of vanilla's `default` / `fall` /
   `jump` / `land` / `step`. Still unknown (`TODO(fly-sound)`): whether a
   pack's `normal` REPLACES vanilla's or MERGES into it. Carrying vanilla's
   events verbatim means a replace loses nothing today, but it would silently
   undo a later vanilla change to `normal` while the pack is active; re-copy
   the constant when bedrock-samples changes it. Quirk
   `fly-sound-block-normal`.

**What the child gets.** Goku sits on his Nimbus and flies a slow lap round
the dragon on his own, rising and falling a little. Tap Goku (or his cloud)
and a cloud of your own puffs into being beside you with you on it: push the
joystick to fly where you look, Jump climbs, back + Jump or look down + Jump
descends, let go and it hovers where it is. Sneak gets you off; in the air
you float down; the cloud waits there; an empty cloud fades after a minute;
twenty taps make at most eight clouds (the oldest fade). Goku's own cloud
never fades and never leaves its lap. HUD word `NIMBUS`.

**The canon entry** (`SET_CANON['11390']`), the whole hint:

```ts
'11390': { setNumber: '11390', name: 'Dragon Ball: Shenron & Goku',
  mounts: [{ style: 'cloud', motion: 'flyer', companion: 'orbit', label: 'Nimbus', hud: 'NIMBUS' }] },
```

`style` picks the colour family the detector wants (`MOUNT_STYLE_COLOURS`:
a cloud is the yellows, light oranges, white, tan, trans yellow and clear,
plus a hue rule for a source's own `!COLOUR`), `motion` how it flies
(`flyer` is the rotor's native Happy Ghast controller - device-proven -
without the rotor's sound, flame and nose dip), `companion` what its figure
does (`orbit`), `label`/`hud` the words. The set number is read from the
label's trailing `(11390-1)` (the LEGO tab's and the CLI `--label`'s form),
the provenance's `setNum`, or the stem, and only a number the table names
matches - a title with a stray number (`Ecto-1 (10274)`) never does. There
are no other per-set tables: everything else stays inferred from parts and
titles (the 76252 / 10300 special cases predate this one). A future hint (a
seat, a facing, a scale) is a new optional field of `SetCanon`, applied where
the pipeline reads `canonFor`.

**What the detector needs** (`findMounts`): an upright figure the scene
found, standing (soles within `MOUNT_FOOT_REACH_LDU` = 16 of a part's top,
over its footprint) on a CONNECTED cluster of `MOUNT_MIN_PARTS`..`MOUNT_MAX_PARTS`
(6..80) opaque parts, at least `MOUNT_COLOUR_SHARE` (60 %) of them in the
style's colours, that is not the model's largest cluster. Translucent parts
(a clear bar, a stand) are left out of the clustering, so a cloud hung off
the rock by a trans-clear bar - the finished-model page's likely shape - is
its own object; an OPAQUE bar joins them and the cloud becomes the model
(reported as "over 80" or "largest"). One figure per mount; the figure's
bricks and the mount's leave the shell. A canon mount none is found for is
`mounts.missing` in the export report (`craftmatic-diagnostics.json`,
`SchemPipelineResult.mcpack.mounts`) with the nearest candidate's reason,
and a warning; the export succeeds without it.

**What is built.** The mount's bricks compile TWICE: as `<stem>_<style>`,
a `flyer` vehicle (kind `plane`, family `flyer`, the figure's facing as its
nose, seat on the geometry's top surface, player-sized and scaled with the
wand's size steps, chase camera like any aircraft, drive animation with the
bob), which the placement never spawns - `scripts/flyer.js` summons it; and
as `<stem>_<style>_ride_car`, the companion's own cloud (a no-gravity,
no-collision prop with a tappable box) carried beside the companion seat
`<stem>_<style>_ride` (figures only: a player who taps it gets a cloud of
their own, never this seat) by `scripts/rides.js` kind `orbit`. The figure
is `figure <n>` with `rideOf` the seat (mode `seated`: figure life leaves
it alone while it rides; the ride runtime puts it back if it is knocked
off), never a walker. The loop starts at the point nearest the mount's
source position and both seat and cloud are placed there, so the runtime's
car offset is the cloud's origin under its top. `main.js` imports
`rides.js` and `flyer.js`; the lang has `action.hint.exit.` for the flyer
and the seat; the README gets the Nimbus paragraph.

**Constants** (all in §9 with reasons): `EMPTY_DESPAWN_TICKS` 1200 (60 s),
`CLOUD_CAP` 8, `TAP_COOLDOWN_TICKS` 20, `SPAWN_AHEAD_BLOCKS` 1.5,
`DIVE_PITCH_DEG` 25, `RIDE_HINT_TICKS` 60, `DISMOUNT_DROP_BLOCKS` 2,
`DISMOUNT_SLOW_FALL_TICKS` 600, `DRIVER_SPEED_WINDOW_TICKS` 20,
`DRIVER_TELEPORT_BLOCKS` 5,
`RIDE.ORBIT_SPEED` 3 blocks/s at 100 %, `ORBIT_MARGIN_LDU` 160 (3 blocks
outside half the footprint diagonal), `ORBIT_HEIGHT_FRACTION` 0.8,
`ORBIT_BOB_LDU` 32 x `ORBIT_BOB_PERIODS` 2 per lap, `ORBIT_POINTS` 64,
`FLYER_BOB` 1 unit at 120 degrees/s.

**Pixel re-check, 2026-09-29** (`output/nimbus-pixel-0929/`, index
`_notes.txt`; pack `nimbus-main2-0929`, 26.51): ride hint PASS (2.75 s);
HUD speed PASS (85.7 mph HUD against 85.9 true over 8.5 s; CMVT fast: the
server position moves every 4 ticks, 38.3 blocks/s steady); look down +
Jump dive PASS (~4 blocks/s down, ~22 up); float-down PASS (89 blocks in
11 s, no damage); the `entity_sounds` `fly: ""` FAIL (711 lines: 9-11/min
from the orbit alone, 272/min flying); tap while riding, orbit after 47
min and undo PASS. Four follow-ups, fixed the same day (`nimbus-fix2-0929`):
1. 38 blocks/s (85 mph) is far too fast for a child round a ten-block
   model, and the physics spec's "~5 blocks/s" was stale. A flyer is now
   written with `FLYER.FLYING_SPEED` 0.0725 (~11 blocks/s: 0.09 measured 13.1
   on the Pixel, so v ≈ 120·fs + 2.3, not a proportion; the
   rotor keeps `ROTOR_FLYING_SPEED` 0.3); the same at every wand size, as
   the rotor's is (the size groups carry scale, box and seats only).
2. The same player back on the SAME cloud got no hint: the driver's loop
   `continue`d on an empty seat before the rider compare, so `riderId` was
   never cleared. It is cleared when nobody is aboard
   (`test/vehicle-driver.test.ts`).
3. "figure 1 could not take its seat; it stands instead" at placement,
   although the orbit runtime seated it seconds later: `addRider` can refuse
   in the spawn tick. The placement retries it twice, 2 ticks apart (the
   summon's own retry), reports only after that with the reason and count,
   and says nothing for a seat that carries a ride - the orbit runtime
   re-seats its figure (`test/placement-seating.test.ts`).
4. The `fly` sound entry, above.

**Device-unproven, in order of doubt**: the slower cruise (a speed to
re-measure with CMVT), the interactive `fly` entry, the remount hint, the
seat retry; the puff particle's name
(`minecraft:water_evaporation_actor_emitter`; a wrong name costs the puff
only - `spawnParticle` is wrapped); the bob and the chord yaw as drawn;
`random.pop` / `random.fizz`.

**The one-line canon edit to expect** once the 11390 file lands: none if
the Nimbus is yellow or bright light orange with white (both in the family).
If the real cloud is a colour the family does not name (say Flame Yellowish
Orange 191 is fine, but a pearl gold 297 is not), add its code to
`MOUNT_STYLE_COLOURS.cloud.codes` in `set-canon.ts`; if the cloud is more
than 80 parts, raise `FLYER.MOUNT_MAX_PARTS` (and its §9 row).

## Hop: fly or drive into another mount and ride it (2026-09-30)

The user asked for it for their five-year-old: "If you fly or drive into
another mountable object like a roller coaster car or chair or slide or
vehicle (not already fully occupied by player(s)) you should be auto mounted
to the new entity ... fly a plane into an in-motion roller coaster car and be
auto-mounted in the first available seat closest to the front. The plane can
hover where you dismounted ... If you park a car at the bottom of a slide you
should be able to slide into it."

Code: `web/src/engine/bedrock-ride-hop.ts` (the contact test, the kit, the
runtime `scripts/hop.js`), wired in `playable-addon.ts` (`hopSourceOf`,
`scriptedHopSource`; `hop.js` ships with every pack that has a scripted or
native driveable), `bedrock-vehicle.ts` (`VEHICLE_DYNAMIC.hold`: a scripted
aircraft left by a hop hovers), `bedrock-coaster.ts` (every car carries its
train and its rank from the front, `HOP_TAGS`), `bedrock-rides.ts` (a slide's
set-down boards a mountable parked at its foot), `bedrock-flyer.ts` (no
float-down for a rider who hopped onto another mount) and `vehicle-camera.js`
(no second camera clear over the new mount's camera). Constants and their
reasons: `docs/physics-architecture.md` §4.8, §9.

**What the child sees.** Riding any of the pack's vehicles - car, boat, hover
craft, plane, helicopter, a summoned cloud - they steer into something they
could sit in that has a seat no player holds: a chair or bench, a coaster car
(standing or running), a slide's seat, a lift, another vehicle. They are on it
at once, with a chime; on a coaster train, in the FRONT-most car with a free
seat, whichever car they touched. The vehicle they left waits: a plane hovers
in the air where it was (and flies on at the speed it had when they get back
in), a car, boat or hover craft stops, a helicopter or a cloud hovers (a cloud
still fades after its minute alone). A slide whose run-out ends at a parked
car (or any mountable) with a free seat drops the rider into it.

**Guards.** No hop in the first second aboard anything (boarding a car parked
beside a chair does not throw the child into the chair); never straight back
into the vehicle just left (5 s); a slow drift past (under 0.5 blocks/s
relative) never hops, so a car parked by a chair stays a car; a seat a player
holds is never taken, a seat a figure holds is (the figure stands up, as it
does for a player walking up); a seat that refuses the rider puts them back
where they were, never mid-air. Only the pack that owns the vehicle being
ridden acts, whatever other packs are active; the target may be any
craftmatic pack's.

**Seats.** `addRider` cannot choose a seat: Bedrock gives the next one in the
definition's order (quirk `rider-seat-order`, assumed). The front-most seat
is chosen across the train's cars; inside one vehicle the driver's seat is
listed first by the compiler, so an empty car is driven by whoever hops in.

**Proved offline** (`test/bedrock-ride-hop.test.ts`; the simulator's `hop`
scenarios, docs/sim-engine.md "Hop"): a scripted ship that lifts off and
catches a three-car train from behind sits in the front car and then hovers
unmoved for 3 s, and flies on when re-boarded; an empty ship nobody hopped
off still sinks to the ground and parks; a train full of players is flown through; a figure
yields its chair; two packs owning the same plane hop once; the back-hop
cooldown holds for 5 s and then allows it; the Nimbus flown into 10261's train
running at 17.6 blocks/s meets its second car and seats the child in the
first, the coaster's camera takes the view the next tick, the cloud stays put;
42639's car parked at 10788's slide foot takes the rider (it cannot then move:
that slide ends on an upper floor), and 10797's own car parked at its slide's
foot takes the rider, who drives off 11 blocks. Across the ordinary child play
of 11 packs (10261, 10303, 10326, 10788, 10797, 42172, 42639, 60380, 76457,
910004, the Nimbus) no hop happened that the child did not aim for
(`output/hop-0930/hop-census-196360e2.txt`).

**Device-unproven** (the tracker's "Hop" section): which seat `addRider`
gives on a multi-seat vehicle, an `addRider` in the tick after an
`ejectRider`, the box `getAABB` reports for a scaled or seated entity
(quirks `rider-seat-order`, `add-rider-after-eject`, `aabb-is-collision-box`);
whether the coaster's camera takes over without a flash when the chase camera
is handed back mid-run; the chime (`note.chime`). The flyer GameTest
(`flyer_<id>`) now sweeps a second cloud through the first and records `hop`.

### The rider's own head after a hop (2026-10-07)

Saga 30j: after the X-wing (7140, its rider hidden at 100 %) was flown into
10261's train, the player's own see-through head filled the coaster's view
for ~6 s (`saga/s272-276.jpg`, `rec/r30j-hop-10261.mp4` 5-12 s).
Invisibility is one effect per player shared by every pack: the coaster
hides a new rider once, for an hour (its camera stands at the eye), and the
plane pack's camera script - which runs BEFORE hop.js in a tick (main.js
import order) - removed the invisibility it had given the rider a tick after
the hop, wiping the coaster's. Now hop.js lifts the camera's invisibility as
it boards (the camera marks a rider it hid with `HOP_TAGS.hidden`), before
the new mount sees the rider, and the camera script leaves a hopped rider's
effect alone. Test: `test/bedrock-ride-hop.test.ts` "the rider the plane's
camera hid stays hidden by the coaster after the hop, whichever pack runs
first" (fails on the old runtimes in the shipped order). Why the head then
faded after ~6 s on the device is not explained (quirk
`hop-invisibility-handoff`).


## Coaster rails: entity chunks or blocks (WP-C03, BIZ-13, 2026-11-09)

Rails and ties for a GENERATED coaster (`coaster-design.ts`) are our own geometry, built by `web/src/engine/coaster-track-mesh.ts`
(`buildTrackMesh`). No LEGO track mould is used. Offline only; nothing here has been on a phone.

**What ships.** Per rail, two crossed square bars (3.5 units, one rolled 45 degrees: an octagon-ish round bar), a 2.8-block tie
of 3 units thickness every block of arc, and one 3-unit stud at each tie end. Rails are cut into pieces of up to 1.5 blocks
(shorter on a curve: no sample may stray 0.04 block from its piece's chord), each cube turned by `cubeRotationFor` (solved to
`pivotRotation`'s `Rz(-rz) Ry(ry) Rx(-rx)`; tested against `pivotRotation` itself, including the gimbal pole of a rail banked 90
degrees). Joints are extended by the half-turn wedge so a bend leaves no gap (test: every sampled joint lies inside >= 4 rail
cubes). Zone ties are coloured (lift orange, launch yellow, brake red).

**Chunking.** Entities are drawn only while their ROOT is within ~70 blocks of the camera (round 2026-09-26a), so the course is cut on
the shell's fixed lattice (`shellCellOf`/`shellCellRoot`, 13-block cells, root at the cell centre): at the largest wand size (400 %)
every cube stays within `STATIC_SHELL_RADIUS_LIMIT_BLOCKS` (54) of its root. Measured on the 3x sketch: worst reach 12.07 blocks
at 100 % (48.3 at 400 %). The test re-reads every shipped cube through `cubeCorners` and measures from the root, independent of
the module's own figure. Chunk ids name the lattice cell (`coaster_track_c<ix>_<iy>_<iz>`), so a design edit renames nothing
elsewhere.

**3x sketch measurements** (`bun scripts/_coaster_track_render.ts`, 1,872-block circuit):

| | Entity chunks (default profile) | Lean profile (`roundRails: false, studs: false`) |
|---|---|---|
| Cubes | 11,276 (5,660 rail, 1,872 tie, 3,744 stud) | 4,702 (2,830 rail pieces x 1 bar, 1,872 tie) |
| Chunks | 222, at most 132 cubes each | same lattice, fewer cubes |
| Geometry JSON | 1.70 MB | about 0.7 MB (scales with cubes) |

Resident cost on a phone is the open item: CLAUDE.md measured 1-3 kB per cuboid on a Pixel 8 Pro, so 11,276 cubes is 11-34 MB
and 4,702 is 5-14 MB. Not measured for this geometry. The shell tier budgets (M06) must decide which profile each tier takes.

**What a rider has in reach** (riders every 4 blocks along the circuit, 70-block reach, 100 %): the median rider has 11.7 % of
the chunks (12.0 % of the rail cubes) in reach, the minimum 5.4 % / 6.8 %. That is the entity route's limit, shared with every
shell: at the crest a rider sees only the track within ~70 blocks, and the rest of the course is not drawn (`output/c03/crest-reach.png`,
`rider-<k>-reach.png` against `-nocull.png`).

**The block alternative, measured offline** (`compareRailRepresentations`): rasterise each rail's centreline into 1-block cells
and count DISTINCT cell contents (where each rail enters and leaves the cell, the up vector to 1/8, per quantum):

| Position quantum | Cells touched | Distinct permutations | Worst edge error |
|---|---|---|---|
| 1 block (16 u) | 4,531 | 1,779 | 0.5 block |
| 1/2 block (8 u) | 4,531 | 2,144 | 0.25 block |
| 1/4 block (4 u) | 4,531 | 2,548 | 0.125 block |
| 1/8 block (2 u) | 4,531 | 2,878 | 0.063 block |
| 1/16 block (1 u) | 4,531 | 3,398 | 0.031 block |

The per-world cap (65,536 permutations, see "The 65,536 cap" above) is not the blocker: 2.5k-3.4k is well inside it, though each is
a distinct geometry in the resource pack. What the count does not show, and why this is NOT the default:
- a block's geometry is bounded by its own 16-unit cell, so a rail crossing a cell corner on a slope is clipped and the quantised
  crossing leaves a step of up to the error above at every cell edge (a loop's inside would show them);
- blocks must be SET in the world (4,531 setBlock calls into loaded chunks, the "an unloaded block is not air" trap, no wand size:
  an entity's `minecraft:scale` scales a placed course, a block does not), while the entity route places once like every other model;
- the draw distance of a custom block's geometry (render distance) is DOCUMENTED, not measured, and is the one real advantage
  (a rider would see the whole circuit). TODO(C03): a device round with a 200-block straight of rail blocks would settle it.

**Decision (offline, pending that round): entity chunks.** They are continuous, scale with the wand, reuse the shell lattice and
its tests, and carry the zone colours. The cost to carry forward is the 70-block reach (a coaster hides its far track) and the cube
budget (choose the lean profile on a low tier). Reopen if the device shows block rails drawn at render distance and the 4.5k
permutation budget is acceptable.

**Frames (for C02).** Output is in the route's frame; pass `mirror: 'x' | 'z'` if the placement maps the route into the JSON frame
by a mirror (never mirror finished geometry: a mirror conjugates every cube rotation). `railTopOffsetB` sets the rail top above the
route sample (default 0: the sample is the rail top); the car's datum above it is C02's.

## A generated coaster in a pack (WP-C02, BIZ-13, 2026-11-09)

A `CoasterDesign` becomes a playable coaster: `bun scripts/_coaster_design_pack.ts test/fixtures/coaster/3x-sketch.json <new-dir>`
(`coaster-design-pack.ts`). Offline only; nothing here has been on a phone.

- **What ships.** The design's route (5,591 samples, 1,872.4 blocks) with its explicit ups, zones and station in `coaster.js`'s
  CONFIG; the rail chunks of `coaster-track-mesh.ts` as static entities (234 chunks, 11,272 cuboids at the default profile); our own car
  (`test/fixtures/coaster/own-car.ldr`: 4600/4624/3641/3795/2456/3032/3009/3004, official parts only, 80 LDU wheelbase, 56 LDU gauge)
  in two six-car trains; the cable lift as the runtime's chain; a one-block stone-brick platform. Pack 1.2 MB.
- **Settled by test.** Handedness: no mirror, a positive design turn is a left turn (yaw -90 -> -180). Rails: mesh `mirror: 'z'`,
  actor at `(root.x, root.y, -root.z)`. Datum: car origin = wheel contact plane, `railTopOffsetB` 0, gauge = wheel spacing (1.05 blocks).
- **Simulator** (`bun scripts/sim.ts <pack> --scenario=scripts/_coaster_generated_scenarios.ts`): the circuit sits in ticking areas
  (`loadCircuit`), the child boards a train that stands still and rides it once round (2,111 blocks, 3,212 ticks = 161 s, peak 52.0
  blocks/s). Since C04 (2026-11-12) the zones act (launches to 52, the 8 blocks/s cable lift, block brake, trims; section 4.2d of
  `docs/physics-architecture.md`), so the C02 figures above (319 s, peak 28.3) are history; the sketch itself changed (a launch before
  the first zero-g roll, both rolls 100 blocks, both corkscrews 70) because its rolls turned the car frame 43-91 degrees per tick.
- **Findings.** (1) An unattended train stalls where the world is not loaded around the player (~96 blocks, quirk `simulation-distance`);
  with a launch it is frozen at 50 blocks/s, so a hold on the nearest car seats nobody. The sim scenarios use ticking areas and board
  a stopped train (`scripts/_coaster_zones_camera.ts`, `_coaster_generated_scenarios.ts`); a device pack needs the publisher's
  ticking-area policy (U17). (2) The `camera-continuous` frames of 49-106 degrees were the TRACK for the zero-g rolls (the car frame
  itself turned 25-118 degrees per tick there, over the camera's 40 cap: fixed in the design, `COASTER_DESIGN.MAX_FRAME_RATE_DEG_PER_TICK`)
  and the PLANNER for the corkscrews and the rolls' exits (the frame turned 5-18 degrees per tick, the `over` chart drew 41-57; fixed: a rolled
  stretch is drawn in the nose's chart, `planSection`, physics spec 4.2d). (3) One rider per car; the design's two per car is not modelled.

## Loose source pieces are left out of a pack (A-08, VIEW-02, 2026-11-15)

`withoutStrayFragments` (`engine/stray-fragments.ts`, run by `runSchemPipeline` for `mcaddon` before voxelizing)
drops a connected piece of fewer than 30 parts lying more than 8 studs from the main body (pieces of `max(200, 5 %)` parts), and names every dropped piece in one warning line ("Left out N loose parts in
M pieces ..."). Sub-builds of 30+ parts stay wherever they stand (75397's skiff, 10365's rigging piece), and so does
every figure (`groupFigures`): figures are left out of the clustering, so a line-up on the grass leaves as walking
figures and what only touched it (76457's wand sprues across its figure row) is judged as the loose piece it becomes.
A loose head or hair with no torso near it is debris (no figure would ever take it). Clearance is measured from the MAIN body only: measured
from everything kept, 77092's alternate-build field and 76457's wands chained piece to piece and nothing was dropped.
Not applied with creator hints (`byomHints`). The reviewed per-favourite list: `test/fixtures/favourites-stray-drops.json`.
