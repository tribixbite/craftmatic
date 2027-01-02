# LEGO model → Bedrock add-on — tracker

Open work and the evidence a decision still needs. **Prune, don't append**:
delete what is done; history lives in `git log` and the guides
(`docs/bedrock-addon-guide.md`, `docs/bedrock-interactivity.md`,
`docs/physics-architecture.md`, `docs/lego-sources-guide.md`,
`docs/testing-guide.md`). Spec: `docs/bedrock-entity-spec-2026-09-14.md`.
Parallel agents append ONE section each at the end of this file.

## Start here

### 2026-12-27: the user's own-phone test (7 shots) -> FID-08..11, FIG-12..14, VEH-24 in REQUIREMENTS.md
- **FID-08 DONE-DEVICE (2026-12-30)**: the user's own phone (Vibrant Visuals), 91a252e6 21063 pack, walls
  143,159,203 = the Pixel's x0.80 reading (`output/fid08-user-1230/`). Pixel at 192.168.0.31 (mDNS).
- **2026-12-30 share at 8a2e3fcc SENT** `output/share-2026-12-30b-8a2e3fcc/` (2 parts, PACKS.md, SHA256SUMS
  unzip-verified; supersedes the fac2f4f5 share): 45 favourites (sweep 45/45) + official 11390
  (`output/new-11390-8a2e3fcc/`). Sim 299/0 failed, 11390 7/0, regressions 56/0 (27 not tested = fixtures), faces 242.
  In it, all DONE-OFFLINE: FIG-15 (Gondor helmet 7875 -> 10054 stand-in `TODO(7875-ldraw)`), Goku torso 973pzf
  (`TODO(torso-prints)` for the rest of the corpus), FIG-16 (figure home area = collider footprint +1,
  `TODO(figure-vehicle-keepout)`), FID-12 curved/warped slope skins + skins inside the 49,152 cap, PERF-06 tread walk
  (goldens keep `colliderTreads: false`, `TODO(tread-cost-runs)`). Evidence `output/open-1230b/<row>/`.
- **Round 30a DONE on the Pixel 2027-01-02** (attempt 2, 1.26.71.1 VV, packs 8a2e3fcc, `output/device-round-2026-12-30a/pixel/notes.md`,
  bindings restored cmp-equal, checked in): FID-10, FID-09, FIG-12 -> DONE-DEVICE (21063 no stripes; 21065 tips on
  their towers; Goku on the cloud with hair, face, torso print). Roof 70,76,91 beside black_concrete 78,78,85 in the
  same light: the roofs read as dark as a vanilla black block under VV; the box art's 32,32,32 is not reachable there.
  Follow-up Pixel 30b DONE (`pixel-30b/notes.md`): FID-11 -> DONE-DEVICE (dome on the rotunda). FIG-13: 3-4 figures
  at the FOOT of 11377's outer wall (tan base ring, inside footprint +1), none on open grass: the user's call whether
  that is fine. FIG-14: fishbowl heads plain from 3 sides, front not framed. VEH-24 UNPROVEN: `/ride` onto
  `modular_60446_plane` held <1 s, then the rider sat in a chair ("Sneak to stand up" = `modular_60446_seat` /
  `manual_seat`). ROOT CAUSE: hop.js flew the ship "into" a module stool under its wing (touch mounts too). FIXED
  4fc69aff (`hopRuntime` boards only a mountable first seen clear of the footprint; regression
  `ship-rider-to-stool-60446-30b`). Pixel 30c (`pixel-30c/notes.md`): touch hold boards, flies 26 mph ALT 24, base
  stays -> VEH-24 DONE-DEVICE. ASK the user: a square pod beside the right wing flies with the ship (`60446-flying.jpg`)
  - part of the ship, or a module to leave behind? hop.js ships in every rideable pack: the next favourites sweep
  carries the fix to all (only `output/fav-60446-4fc69aff/` has it now).
  Sagas: 373 (.83) did not answer; O1N1XT172300325 (mDNS .202:42175) refused the connect: both need the user to turn
  wireless debugging on and give the address (and a pairing code if new); `brief-saga.md` / `brief-saga-202.md` ready.
  A Galaxy S8+ (SM-G955U, 98891a38584f334851) is on USB: unidentified, never touch.
- Still open: cones/domes/round-brick sides stepped, printed/translucent slopes (`TODO(printed-slope)`,
  `TODO(translucent-slope)`, `TODO(coarse-outline-trim)`), Goku leg print (no LDraw part), `973pzf` missing from
  clego `ldraw_ref/` (refresh unofficial), 10316 white blotches (VV, unproven), roofs slate blue vs box-art black.
  Box art `output/fid08-user-1230/boxart/`; 12-27 shots `output/user-shots-1227/`.
- Saga 25a (1.26.70.3, 10316 at 10c92561 sha 66630773, `output/device-round-2026-12-25a/saga/notes.md`, world 925
  restored byte-equal): fig 1's cape HANGS down his back (`shots/C-fig1-back-b.jpg`, `C-fig1-side.jpg`) -> FIG-10
  DONE-DEVICE. Faces now judged: 1, 12 match their sheets; 7, 8, 13 drawn (3/4 view); 4, 5, 15 covered by hair/beard/hat
  from every side tried; shell statue face drawn (glancing). Fig 10 BLANK: the Mecabricks source turns its head a half
  turn under torso-facing hair, the rig straightened the head and turned the hair round over the face (offline
  `output/device-round-2026-12-25a/fig10-cmp/card.jpg`; its cape is correctly on the torso's back). Fixed ceb3296b
  (FIG-11, `facingTurnDeg` in `assembleMinifig`). Camera trick for walking figures: `execute as <fig> at @s run camera
  @p set minecraft:free pos ^ ^1.1 ^1.6 facing @s` (a `~` in `facing` is the PLAYER's), or a world-fixed `rotated`.
- Round 22a (Pixel, 2026-12-22, `output/device-round-2026-12-22a/`): lone 3010 studs PASS; stud groups cost no fps
  (11388 runs 20 fps on the Pixel either way; the empty world is 60).
- 10316 at ceb3296b: `output/fig11-ceb3296b/` (sha 8f05ec15, sim 7/7); offline fig 10 now faces forward with its print,
  cape on its back (`output/device-round-2026-12-25a/fig10-cmp/card-fix.jpg`).
- Saga 25b (`output/device-round-2026-12-25b/saga/notes.md`): fig 10's face DRAWN, cape on its back -> FIG-11
  DONE-DEVICE. World 925 time restored to 8553, bindings byte-equal. No phone check pending for 10316.
- Favourites REBUILT at c67d4c76 (2026-12-26, 13.5 h, 45/45, pack names stamp ceb3296b), share READY, NOT SENT (needs
  the user's go): `output/share-2026-12-26-c67d4c76/craftmatic-favourites-c67d4c76-part{1,2}of2.zip` (PACKS.md,
  SHA256SUMS of 46 packs incl. official 11390 built at d6f6f856, split.py, reports; unzip-verified 46/46). Sim 298 / 0
  failed, 11390 7 / 0; regressions 56 / 0 failed / 27 not tested; faces 242 -> 242 per pack; sizes -0.3..+0.5 %.
  Picks up FIG-10 formed cloth (20 parts), comma-less `Minifigure ` (7 worn parts no longer dropped), FIG-11.
- FIG-11 survey (`bun scripts/_fig11_turned_heads.ts <set>`, ONE set per process; result
  `output/fig11-turned-heads-survey-v2.txt`): 19 headwear pieces in 11 favourites sit on heads the source turned
  170-180 deg from the torso (10261, 10303, 21360, 76269, 76417, 76435, 76457, 910004, 910047, 910049, 10316): all the
  case FIG-11 fixes, all in the c67d4c76 rebuild. 42670 fig 4 and 11388 figs 14/17 wear headwear backwards on an
  UNturned head: the rule changes nothing there. 76269 fig 4's goggles end 40 deg off the torso (tipped up): fine.
  `TODO(seed-dat-leak)` (low): one process over all 45 sets lost 10316's two heads; no favourite embeds a part
  named like 10316's figure parts, and 10316 after EITHER half of the list keeps them (`output/seed-leak-bisect.txt`),
  so it is cumulative (cache/memory?), not one name clash. Packs are safe (one process per set) and the viewer
  evicts model inlines between loads (`clearMpdInlines`); multi-set CLI scripts should still run one set per process.
- VEH-22 sounds still need the user's ear.

### 2026-12-14: 34 new official sets; 11390 from its official file; round 14a (Saga) in flight
- Harvest: clego `discovery/refresh_local.py --run` took 34 new DBIX sets (11390, 21373 Downton Abbey, 75457
  Executor, 72306 PlayStation, 76788 Nevermore, ...; list in clego `discovery/dbix_refresh_report.json`), plus
  71052. The index publish gate refused on 414 never-uploaded older rows (Eurobricks LDRs and similar the index
  already listed, 404 on prod): uploaded them all (`sync_models_r2.py`, 414/414), status now 21222/21222 certified.
  Live: craftmatic.click draws 11390 (`output/new-11390-1214b/live-11390.png`).
- 11390 official: Goku stands apart (x -500) and his Kintoun (17 bright-light-yellow parts) sits on a grey bracket
  on the dragon's coil (`output/new-11390-1214b/clusters.png`), so no Nimbus was found. Fixed: canon `at` point
  (705d26af, 62e8c071), seat on the drawn top (`flyerSeatTop`), and the companion's orbit swoops to the ground
  once a lap so a child can tap Goku (e240eb30; sim's child waits up to 2 min). Pack
  `output/new-11390-1214e/11390.mcaddon`: sim 7/7, the four Nimbus regressions OK on it
  (`output/regr-11390-official/`).
- 11388 / 21065 rebuilt at 3a11c20d (`output/fav2-3a11c20d/`): sim 13/13.
- Round 14a DONE (Saga O1N1XT412200373, Minecraft 1.26.70.3, world 925 restored; `output/device-round-2026-12-14a/saga/notes.md`):
  - 42172 slot-8 shift PASS in Survival: +20 exactly along the heading, `[SHIFTED]`, hotbar back on slot 1, a second
    touch 0.3 s later ignored, 3 s later shifted again, 10/10 hearts (`shift1a.jpg`), the cliff refusal line on a
    40-high wall (`refuse1.jpg`). Not seen: the drop itself, the unloaded refusal. Sounds NOT TESTED (no audio capture):
    VEH-22 still needs the user's ear.
  - 11390 PASS: dragon grounded, Goku laps and swoops to the base once a lap; a tap summons the Nimbus and seats the
    rider on it; Jump climbs; sneak floats down. The Survival tap failed here (Goku passed too fast) -> FIXED 5fd6db89
    (a swooping lap HOLDS 3 s at its low point, `RIDE.ORBIT_DWELL_TICKS`) and PASSED on device in round 16a (below).
  - 11388 PASS: grounded on all four sides, 17 figures walk. The black arched gate tapped is NOT a hinged part: the
    pack's leaves (`_drawn_floor.ts <pack> door --world`) are Doors 1-3 = three 5032 fence doors in a row on the upper
    gallery 4.7-7.2 blocks up, Doors 4/6 (80683) and 5 (60616a) at street level 1.4 up, Door 7 and Gate 1 (60621) higher;
    `_ix_tap_probe.ts --reach=3` opens and closes all 22 moving parts; Doors 4/6 from the street PASSED in round 18a.
  - 21065 at 400 %: whole building at 30 and 40 blocks from its near edge, only the lower part at 50-65, nothing at
    80 (`d_up2_sheet.jpg`): the device's ~70-block actor draw ceiling measured from each chunk's root (CLAUDE.md
    culling gotcha) - expected, not new. The place dialog said the walk-through size is 200 %.

### 2026-12-19: 11389 + Tumbler closed on devices (IX-06, FIG-09, VEH-23 DONE-DEVICE), SIM-06 incr 11 merged, stud groups merged + on the Pixel, favourites share SENT 2026-12-20
- 11389: `engine/bedrock-mechanism.ts` crank train (canon `SET_MECHANISMS['11389']`, report
  `bun scripts/_mechanism_report.ts <ldr> --label=`), forward coast `coastStep` (Pixel 18d PASS); Rocky
  `engine/creature-rig.ts` - FIG-09 accepted by the user 2026-12-19 ("Rocky looks good"; foot planting never
  measured on a device).
- VEH-23 (Tumbler) DONE-DEVICE: Saga 19a boost 43 -> 58 mph, held ~1 s, back by ~2.1 s
  (`output/device-round-2026-12-19a/saga/boost-b1.csv`); boarding = reach (Pixel 18d); cockpit = the hood. The 27 deg
  2-high wall slide is the designed slide-before-climb (`TODO(car-oblique-kerb)`, open design choice).
- SIM-06 increment 11 merged (82bf1f98): `sim/adapters/craftmatic/piece-snap.ts` (D19 snap judge, lift / carry /
  cancel on a build site, `creationMpd`), connector rule shared in `viewer/ldraw/connector-match.ts`; lift cost
  `bun scripts/_piece_group_lift_cost.ts`. Increment 12 (2026-12-21): the per-chunk lift `engine/shell-lift.ts`
  (pinned plan + cache + frame, no whole-shell coplanar pass, only chunks that DRAW differently re-made): 10261 one
  track piece or the coaster end 8.7 s (was 49-58 s), `output/piece-group-lift-2026-12-21d/`.
  2026-12-27 lift speed: the coplanar separation reads each face once and re-reads only the cubes a pass pushed
  (neighbours keyed and indexed once), and `splitStaticShell` no longer walks every cube per chunk: 10261 lifts
  5.8 / 6.8 s (were 8.0 / 9.0), the separated whole shell 54 -> 43 s, every output byte-identical (hashes of the whole
  shell, its chunks and both lifts' re-made chunks, before and after). Timings: `bun scripts/_piece_group_lift_cost.ts`.
  Next: `TODO(sim-piece-groups-carry)` (lift / snap intents on the game protocol, re-draw the re-made chunks on the
  clients), `TODO(sim-lift-speed)` (left: each re-made chunk separated from scratch 2.8-5.0 s; split + signatures
  read every chunk 0.9-1.5 s), `TODO(sim-piece-groups-lift-after-snap)`.
- FID-07 merged (7ab544cc + 4957028c): top stud-group primitives (`stug-*`) are drawn studs now; 79,616 studs the
  favourites lacked (3010 / 3622 bricks, 3958, baseplates; table `output/stud-groups-2026-12-19/impact.md` in the
  agent worktree). Measured on 60380 / 76269 / 21065 / 11377: no budget crossed; sets at their budget pay in detail
  (studs 4 -> 3 facets, +75-183 coarsened placements). `_marketplace_budget.ts` FAILs every favourite (re-read
  2026-12-20): that gate is the STORE tier and these are dev packs. Permutations 14,080 / 10,000 are the dev profile's
  `lo`/`hi` collider states, kept on purpose (respelling invalidates placed colliders in the user's worlds; the store
  profile `release/prepare.ts` ships `compactColliderStates`, 7,920, NOT device-proven); resident cuboids are over the
  store's 60,000 on big sets generally (76269 66,908, 10261 92,533). Not a defect of a replica pack. Not yet:
  `TODO(stud-variants)` (Duplo, Scala, stud26, electric), 10303 / 11388 not rebuilt, no phone look. The brickgen
  budget estimate now costs a slope / arch at its measured compiled body (`vocab/body-cost.ts`): it had read 4x low.
- SENT 2026-12-20 (replaces the 12-15 share): all 45 favourites (11389 now in) at 58675b4e with face art + the
  official 11390, `output/share-2026-12-20-58675b4e/craftmatic-favourites-58675b4e-part{1,2}of2.zip` (PACKS.md,
  SHA256SUMS of 46 packs, split.py, reports; unzip-verified 46/46). Pack names stamp 42a1b79f. Sim 298 scenarios 0
  failed, 11390 7/0; regressions 56 / 0 failed / 27 not tested; faces 242 -> 242; sizes -1.5..+2.1 %.
  Pixel round 20a (`output/device-round-2026-12-20a/pixel/notes.md`): FID-07 studs drawn on 60380 + 11388 -> DONE-DEVICE;
  lone 3010 + frame rate closed in round 22a (above). The first pass collided with a CleverKeys kb-bench agent
  (log-only hold, STATUS left FREE): `device-share.sh out` now also refuses an open log OUT (~/.claude 50d436f).
  Share recipe: sweep -> `new-set.ts 11390` -> `sim.ts <dir> --md=`, `--scenario=regressions --new=<dir>` (exits 1
  on not-tested), faces = count of `*_faces.png` per pack vs the last share, `split.py` in the share folder.
- Open from earlier shares: VEH-22 vehicle sounds never judged by ear (10316 faces: round 22a above).
  Face census 2026-12-07 (`bun scripts/_face_census.ts --faces=output/faces-art-1115 --missing=...`): still default
  52 DBIX heads (decoration in no print table), 17 Mecabricks heads (print lost in conversion), 14 generated arts
  REJECTED by eye (`output/rejected-face-art-1207/README.txt`, `TODO(face-art-skin)`), 2658's photo 404.
- Saga .83's keyboard is CleverKeys, not Gboard (a CleverKeys session read it back 2026-12-19; docs fixed 58675b4e).
  That session runs keyboard resize tests there: never change keyboard settings on .83.
- COAST-06 on 1.26.70 (Saga 18a/18b, re-read 2026-12-20): NO regression. Draw lag 3.05 = 1.26.62's; 18a's "body of the car ahead fills the view" is the posed-rider hide (783e1cc4), the same picture as Pixel 20e's PASS.
  Still open: `TODO(body-lag-2662)` (unmeasured, nothing on a device points at it now) and the user's own ride verdict.
- `TODO(slow-31141)`: the 31141 re-lay test's export is 438 of 450 s (re-lays 11 s); limit 20 min.
- Suite at 4957028c: 335 files passed; the exit 1 is vitest's "Timeout calling onTaskUpdate"
  (CLAUDE.md), not a test.
- Pixel 8 Pro (Android 17, Minecraft 1.26.71.1, Vibrant Visuals): world `cm-1218` (External storage, folder
  `slrESFPW2wM=`) with 11389 + 76240 (f5086379) bound; a duplicate `cm-1218` in Application storage (adb cannot reach
  it); Minecraft storage switched to External by the 18d agent (left so). Reach: `adb connect 192.168.0.210:5555`;
  `device-share.sh -s 192.168.0.210:5555`.
- Saga O1N1XT412200373 (192.168.0.83:5555, Minecraft 1.26.70.3): ALL 84 old `/data/local/tmp/craftmatic-*` staging
  dirs deleted file by file 2026-12-19 (user-approved; 493,694 files, ~15 GB; lists in
  `output/device-round-2026-12-19a/saga/staging-before/`). Dev packs 76240 + camprobe + 11389 stay; world 925 bindings
  restored to the pre-round file, which names old uuids (redeploy before the next round there). Deleting per file by
  a device loop runs ~46 files/s: use `xargs -n 200 rm -f --` over the saved list.

### 2026-12-18: round 18a - Saga done (coaster camera as designed on 1.26.70, re-read 12-20), Pixel blocked (locked, no Minecraft)
Briefs `output/device-round-2026-12-18a/brief-{saga,pixel}.md`.
- Saga O1N1XT412200373 (Minecraft 1.26.70.3, world 925 bindings restored byte-equal, checked in; `saga/notes.md`):
  - Nimbus left by 16a removed (1 killed; `execute as @e[type=craftmatic:dragonball_11390_cloud_ride_car,r=100] run kill @s`).
  - COAST-06: 10303 car 2, both laps - through the drop and loops the car ahead's BODY in view with its rider hidden
    (~5 s). The round called it a regression against 19e; 19e predates the property hide (783e1cc4) and Pixel 20e
    shows the same picture as its PASS, so it is the design (re-read 2026-12-20; draw lag 3.05 in 18b).
  - 11388 Doors 4 and 6 PASS in Survival from the street (walk up the steps 1.12 high, tap opens, tap closes;
    shots/door-*.jpg, d6-*.jpg). Door 5 not tested (teleport landed inside).
  - The world binds the OLD pack uuids again (restored bindings): redeploy before the next 925 round. Slot 2 holds a
    re-created 11390 wand.
- Pixel 8 Pro 39141FDJG007G5: Android 17 (CP4A.261205.008.B2), Minecraft NOT installed, phone on its LOCK SCREEN ->
  stopped at step 1, nothing changed. Rerun `brief-pixel.md` once the user unlocks it (Play reinstall, world `cm-1218`,
  smoke 11390 / 42172 / 10303).

### 2026-12-16: Saga round 16a - 11390 Survival tap at the swoop hold PASS (FIG-08 DONE-DEVICE)
Saga O1N1XT412200373, Minecraft 1.26.70.3, world 925 bindings restored byte-equal, phone checked in
(`output/device-round-2026-12-16a/saga/notes.md`, brief beside it). Pack `output/new-11390-5cd7264e/11390.mcaddon`
(stamp 5fd6db89). Goku holds still ~3 s at the low point (measured 2.2-3.9 s; lap 29.5 s; hold point about 4 blocks up
inside the footprint); from 1.6 blocks away in Survival the 2nd tap on his body summoned the Nimbus (`lap3/hit_2.jpg`).
A tap on the cloud's tail (lap 1) did nothing - the pick is Goku's own box. VEH-22 sounds still need the user's ear.

### 2026-12-14: McLaren report - dimensional shift (VEH-21) and car sounds (VEH-22), offline only
The user rode the McLaren (42172): no cockpit view ("ok"), "weird sound effects", and asked for a button that jumps a
ground vehicle 20 blocks ahead and drops it from a few blocks up (stuck in a chasm or forest). Sounds: every mode
shared the boat table - a car's boost SPLASHED, each landing off a one-block step rang the experience orb, a wall
clanged an anvil; now `VEHICLE_SOUNDS` per mode. Shift: hotbar slot 8 on a car / hover craft (`DIMENSIONAL_SHIFT`).
Both guarded in `test/bedrock-vehicle.test.ts`; NOT in a built pack or on a phone yet. Device check, next round
(Saga, Survival, a fresh placement): drive 42172 into a pit, touch slot 8 - it lands 20 ahead, the hotbar returns to
its slot, `[SHIFTED]` in the bar; a second touch inside 1 s does nothing; hear the boost (firework whoosh) and roll
off a kerb (silent). Unmeasured: fall damage to the seated rider on a 3-block drop.
Pack built and sent: `output/mclaren-7c70ad4d/42172-mclaren-p1.mcaddon` (sim 6/6 pass, vehicle course 7/9 as before,
regressions 0 failed / 53 not tested).
Simulator next gen: `docs/sim-next-gen.md` (Fable, 2026-12-14; the user's answers in §8 and REQUIREMENTS SIM-05..07).
Increments 1-6 DONE (section 7 of the doc): `worldDigest`, the layer gate, `saveWorld`/`restoreWorld`, the tick journal
(`core/journal.ts`, 2026-12-16) and the P2 first cut (`net/`, `runtime/server.ts`, `runtime/client.ts`: a replica
moved only by journals, equal digest every tick at 0/2/5 ticks delay and 10 % loss, `test/sim-net.test.ts`).
Increments 6-8 DONE: own-player prediction; the walker plays as a `GameClient`; the Bun world server
(`bun scripts/world-server.ts <pack> --port=7070 --digests`, two socket clients proved in `test/sim-ws.test.ts`; doc
section 7). Increments 9-12 DONE too (join a server with interpolation, the piece-group index, the snap judge, the
per-chunk lift); next `TODO(sim-piece-groups-carry)` (the lift / snap intents on the game protocol).

### 2026-11-24/25: four new favourites (PROC-20) - four Pixel rounds done, sim misses being fixed
The user (2026-11-24): add 21065, 11388, 11377 and 6167 (corrected to 10316 Rivendell on 2026-11-25) to the favourites, audit, upgrade their exports, simulate,
test in game, record every issue, teach the simulator to catch each, fix, retest in game. Evidence: `output/fav4-1124/`.
- DONE: in `FAVOURITES` (580b4017); 21065/11388 onboarded from DBIX. Round 24a (Pixel, `output/device-round-2026-11-24a/
  pixel-24a/notes.md`) found 11377/11388 hanging on flex parts drawn straight down, 21065's Place form hiding "Place
  now", 21065 at 400 % gone from 50 blocks, 6167 a pile. Fixed: clego 37679 legs, flex parts along their bones, 14395
  arch row (republished 11+10 sources); rig keeps short legs/skirts; a line-up below the base is raised onto it; the
  wand menu/Place bodies are short, advice in "About this build"; 11388 Door 7 floor plate (c9ff57df); 10365's
  vehicle line-up grounded in a widened grid (veh-lineup). Sim: `model-grounded`, `form-button-visible`, walk-away
  `model-vanishes` (30 blocks), the gate's named-set mode. Gate fav4-1124/gate-f: 6 packs, 72 scenarios, 0 failed.
- Round 24b (Pixel retest, `output/device-round-2026-11-24b/pixel-24b/notes.md`, packs 23b4fc26): FIXED forms (Place
  visible in every menu/Place form), 11388 hang (plate ~1 block over the grass left), bridge rails arch, 11377 pole
  gone (west plate edge ~1.5 blocks over the grass on short legs), 10354 hobbits OK. NOT FIXED: 11388 Doors 4/6 now 2
  blocks up but the plate face is too tall to jump; 21065 at 400 % gone from 50 blocks (the actor cull, expected).
  NEW: 42652 hangs ~4 blocks on one 30987 post converted 240 LDU low (a Studio row applied in the wrong direction).
- DONE 2026-11-25: clego table of 99 wrong-direction Studio rows (1769c18c/44f89afd), 9 favourites republished
  (fa65bed1, craftmatic index baf638f7). Gate `output/fav4-1124/gate-g` (9 packs): 43267, 10365, 11377, 41732 now
  grounded; still hanging at 100 %: 42652 1 block, 80049 1.75, and three held up by ONE misplaced source part each: 11388 by a 6565 wedge 48 LDU low (its row's 24 LDU
  applied backwards), 41703 by a 60800b shutter 145 LDU low (row 72.5 backwards) and a row-less 50015, 10354 by six
  row-less upside-down 5649 (its authentic `lego_sets/IO/10354-1.io` places no 5649).
- Round 24c (Pixel, `output/device-round-2026-11-24c/pixel-24c/notes.md`, gate-g packs): `model-grounded` matched the
  phone on all six - 43267 ON the ground; GAPS 42652 ~1.5-2 (on two 3662 windows drawn 72 LDU under the base top),
  41703 ~2 (the 60800b shutter), 80049 ~1.75-2 (on one 35274 1x2x5 brick, 112 under), 10354 ~1 (5649s), 11388 ~1
  (6565). Class: an LDD design placed by name with NO Studio row lands at its raw LDD origin; clego's `ld_bbox`
  misses alias files (3662, 35274), `bun scripts/_lowest_parts.ts <ldr>` does not. A favourites scan adds 11377
  (6565, 3662), 11371 (85941), 77092 (41751); non-DBIX 71040 (87601), 910047 (90981). Minor: the wand menu reopened
  on the Place form for four sets and on the main page for 10354; the HUD stayed hidden after a chat command until
  one Android Back (10354-um1.jpg) - not reproduced, not ours as far as known.
- DONE 2026-11-25: clego 6865df6d/49ee9496 (dropped wrong learned rows 6565/50015/35312, 60800 row inverse, 5649
  from the authentic .io, `ALIAS_LEARNED`: a pure alias takes its target's learned row, under the floor 243 -> 0);
  12 favourites republished, craftmatic index 4fa9c7ea (CI + Deploy green). Gate `output/fav4-1124/gate-h` (12 packs,
  144 scenarios): 42652 80049 41703 10354 11388 11377 43267 10365 42663 42670 grounded at every size; FAIL 76457
  (2 blocks, 0 % on the ground: two 7102 doors - an upstream alias of 5466 - 117 LDU under the floor) and 21360
  (1.75 blocks: one 62360 windscreen 118 LDU under the base plate). 10354/11377/11388/76457 were published
  WITHOUT the alias fix (their 3662s stay low; 11377 still grounds - its other parts reach the floor).
- DONE 2026-11-25: clego cd73e489/b3626f68 (7102 door row +136 LDU, 35298 learned row dropped), 76457/21360
  republished, index ba60c5ad, stray-drop fixture 981c6ad7 (CI + Deploy green); gate `output/fav4-1124/gate-i`
  (76457 21360): 24 scenarios, 0 failed. 21360's display minifig legs stay 32 LDU under its floor (gate passes).
- Round 25d (Pixel 1.26.62.1, `output/device-round-2026-11-25d/pixel-25d/notes.md`, gate-h packs): ON THE GROUND
  42652 41703 10354 11388 (plate), 80049 (body; a tilted tan wing plate on its west flank, `80049-wedge-S.jpg`,
  also in 24c). SIM MISSED: 11377 floats ~1-1.5 blocks on short frame legs (`11377-under-W.jpg`; the source still
  has 6565/3662 32-56 LDU under its base, published without `ALIAS_LEARNED`); 11388 Doors 4/6 cannot be reached on
  foot - the walk from the grass stops ~4.4 blocks short at the pillars/blue steps (`11388-d4-w4.jpg`), the door
  opens from the sill. Content log clean.
- DONE 2026-11-25 (10316 Rivendell replaces 6167): source = `MecabricksLDR/10316.ldr` (the only assembly: `IO/10316-1.io`
  is a 6,173-part grid at identity, the pdf_recon has 1,254 duplicates). It is the set's Council display: Frodo/Bilbo
  sit on headlamp bricks, Elrond/Gandalf on bracket+plate+slope, the real 16709 legs / 36036 robes in a row beside
  the model. clego 6d1d67aa `geograde/seated_alt_swap.py` swaps them back (+ Bilbo's head 15 -> 78), republished,
  index 23a1a2e5; the rig wears 37365/37366 medium legs (Gimli, Gloin) (e0bcc1c1). Gate `output/fav4-1124/gate-j10316`:
  12 scenarios 0 failed (grounded 0.00 blocks at 50-400 %, 15 figures live, 7 seats), 0 unresolved/substituted, 58,185
  cuboids (12 % of budget), shell 36 % coarsened. Pack `gate-j10316/10316-lord-of-the-rings-rivendell.mcaddon` sha256
  33f89777... Open: 12 of 15 figures default faces (the Mecabricks file names 3 head prints, `TODO(10316-faces)`); no
  doorway found (8 x 40066 arches static); not yet on a device.
- DONE 2026-11-25 (round-25d misses): sim `model-grounded` hangs from 0.5 block (11377 read 0.75) and new
  `door-approach-on-foot` (flood + straight lanes from 6 blocks out, up to 100 %; 759f4544, 9da11f37): both FAIL on the
  25d packs. Root causes: 11377 (and 11388/10354) published without clego ALIAS_LEARNED - 3662 frames 32-40 LDU under
  the base (clego 47950cf9, R2 + index b4fd8c5f); 11388 Doors 4/6 - rule 4 kept the stair column's 1/16 sliver as a
  full sheet under the arcade ceiling, new clearance exception `approachSliver`. Gate `output/fav4-1124/gate-j`
  (11377 11388 10354, 36 scenarios) PASS; packs + SHA256SUMS in `gate-j/packs/` (stamp 759f4544+dirty: the other
  agent's uncommitted minifig-rig.ts, since e0bcc1c1).
- DONE 2026-11-25 (after round 25e; packs rebuilt at 74984840 in `output/fav4-1124/k-base/`, sim logs `sim100*.log`):
  (1) 21360's float was the SOURCE: Brick 37364's medium legs 37365/37366 had a manual alias to 3816/3817 at their raw
  LDD bone, 32 LDU under the hips, feet 24 under the base (`_lowest_parts.ts`: 32.0). clego e1b7a29b/d5450bf6 rows onto
  LDraw 37365/37366 (corpus survey: 117 LXFMLs, 173 bricks, one offset in the hips' frame), 21360 republished (R2 +
  index, read back by sha; index hash f234005d570e): lowest part now the base plates at 8, sim grounded 0.00.
  `TODO(medium-legs-republish)`: the other 116 sets keep low medium legs until reconverted. (2) Sim, not colliders
  (the device walked what the sim stopped): `door-approach-on-foot` lanes push within `LANE_HEADING_DEG` 1 degree and
  slide off a face (0.5-0.7 reproduce the 25e end on 11388's centre lane; no heading reaches the 25d sill); a drawn
  route that clears the model by less than `COLLIDER_SLACK` is the model's squeeze (42670 Garage door 1, 0.03 past a
  planter); lanes are judged only where the model's own flood reaches the side (42670 Door 3, 76457 Door 6 inner side).
  25d 11388 pack still FAILS Doors 4/6 (device-confirmed); k-base 11388 42670 76457 21360 pass at 100 %.
  `_walk_line.ts --yaw=`. Above 100 % not judged: `TODO(door-on-foot-sizes)` has the reason.
- Round 25e (Pixel, `output/device-round-2026-11-25e/pixel-25e/notes.md`, gate-j + gate-j10316 + gate-i packs):
  ON THE GROUND 11377 11388 10354 10316 76457; 11388 Doors 4/6 walked onto the sill on BOTH lanes (z +7.2 and the
  centre +6.6) and opened - the sim's centre-lane stop is a sim false positive; 76457 Gate 1 / Door 6 reached and
  opened (sim `door-approach-on-foot` false positive); 21360 floats ~1-1.3 blocks (confirmed). Not done: 10316 seat
  boarding (taps from 6+ blocks in Creative boarded nothing) and its moving parts. Transient lime-green shapes in the
  sky on one world reopen (`reopen-in.jpg`), gone on the next; cause unknown.
- GATE-K (ca7dfc65, clean stamp; `output/fav4-1124/gate-k/gate.md`): sweep 58/58 OK (309 min), vehicles PASS,
  regressions 55 / 0 failed; child play FAIL 74 of 732 scenarios in 11 of 61 packs, none in 11388 21360 42670 76457
  11377 10354 10316. `model-grounded` (the 0.5-block rule of 759f4544, first full run) at 100 %: 11371 0.8, 5582 1.5,
  71040 1.0, 76417 0.8, 76435 1.0, 77092 2.0, 910047 1.0, 6243 (two sizes) - the known sunk parts (11371 85941, 77092
  41751, 71040 87601, 910047 90981) plus 76417/76435/5582/6243 to trace with `_lowest_parts.ts`
  (`TODO(grounded-favourites)`). `door-approach-on-foot` at 100 %: 6194 Door 1, 76269 Door 3, 910032 Door 4 - TRIAGED
  2026-11-26 (sim only, packs unchanged): all three the MODEL's squeeze. 76269 Door 3 (+): every lane passes 0.08 under
  hanging glass and 0.01 beside a glass stand; 6194 Door 1 (-, a diagonal door at a corner): every lane arrives only
  sliding along the facade, caught in a 0.25 collider pocket (Door 3's closed-leaf block 0.19 behind the drawn face, the
  wall end's corner square at it); 910032 Door 4 (-): the drawn route steps 0.025 past a bench's end into the dining
  nook and climbs the bench (the door opens from its + side, 25/25 lanes). New rules: lanes keep `COLLIDER_SLACK`
  across / `LANE_HEADROOM` 2/16 overhead from what they cannot climb (`LaneOptions`, squeezed lanes never fail a side,
  count when the colliders pass them), and a flood break inside the slack is tight (`routeSqueezedAt`). Rerun of all 61
  gate-k packs at 100 % (scratch `all-after`): 0 door-approach fails, 14 model-grounded (unchanged); 25d 11388 still
  FAILS Doors 4/6 (3 lanes with room); k-base 11388 42670 76457 21360 pass. Refused: stopping `slackDrawn` at cell
  faces (read the 25d sheet fixture as tight), a quarter-block headroom (all 15 25d lanes squeezed), and "every landing
  spot raised" (6194's column-normal spot is a table top). Open: `TODO(slack-phantom-footing)`. SCALE-06 lines on
  gate-k = favgate-41e9850b: 76419 x 8.5/9.5 REACHED 17.94; 21063 x 20.5/20.3 13.30 highest 8.13; 76419 300 % 6.44
  (the tracker's 7.25 predates 41e9850b).
- MERGED 2026-11-25 (cull-400, 11e9e21c/90d371d6, merge 2fee3805; the user: only for models meant for 400 %): 9-block
  lattice for `landmark` sets (21061 21063 21065, brickgen landmark levels). Clean rebuild `output/fav4-1124/landmarks-2fee3805`
  (gate 36 scenarios 0 failed). Suite 4736 passed, CI green.
- Round 25f (Pixel, `output/device-round-2026-11-25f/pixel-25f/notes.md`, verified against its montages): the
  landmark lattice draws 21061/21063/21065 at 400 % whole or most from 10-40 blocks off every edge (more than the
  sim predicted); nothing but the plate at 50 W (21061, 21065) and 40 E of 21061; 21360 on the ground. 10316 seats
  NOT boarded: the tester tapped from the grass below the raised terraces (the seats sit on drawn chairs, checked
  with `output/device-round-2026-09-30i/saga/tools/drawn_at.ts`); a wand in hand turns a tap into the wand menu,
  so board with an empty slot. Five imported pack folders stay on the Pixel (deleting them would be recursive).
- OPEN: 11377's great gate is not a door (`TODO(stud-pivot)`);
  at 400 % ten non-landmark favourites draw nothing from 20 blocks off their grid's corner (`TODO(cull-400)`; the
  user 2026-11-25 wants the finer lattice only for landmarks; the walk measures from the GRID's corner, which for 43267
  is ~16 blocks (64 at 400 %) of non-shell grid away from its shell); 10365's whole-model vehicle sits at
  the grid centre, 11.5 blocks off its source origin (kept, grid widened); still sunk by a part under the base,
  untouched: 11371 (85941), 77092 (41751), non-DBIX 71040 (87601), 910047 (90981); kept back from the republish
  (a metric got worse): 11371 11374 42639 76269 21065 10786 10796 10797 60380 76435 77092_sm01.
- DONE 2026-11-26 (`TODO(grounded-favourites)`, worktree branch `worktree-agent-a7ea570a1c52e1720`, evidence
  `C:/git/craftmatic/.claude/worktrees/agent-a7ea570a1c52e1720/output/grounded-a7/`): all four were SOURCE faults - 5582 (ReconV3) a second 60623 door at line 405's doorway
  98 LDU lower, through the base brick; 6243 (ReconV3) 14 masts/hoses/pillars hung from their origins (hull 6 blocks
  up at EVERY size: the sim passed 100-400 % only because their drawn share was 3.8 % > 2 %, at 50 % 1.5 %); 76417 the
  pitchfork 95345 at its raw LDD origin (Studio row identity; clego's learned row t=(0,-44,-40) fixes it); 76435 stale
  30987 rows + a parked bigfig cluster 44 LDU under the base. Corrected copies `output/grounded-a7/src/*.ldr`, exact
  edits `src/EDITS.txt` (`tools/fix_sources.py`): NOT applied to clego - apply there and republish. Rebuilt: 6243 76417
  76435 42652 pass model-grounded at 50-400 % (76417 + 5582 + 6243 regressions 5/0 failed). Pipeline: the export warns
  `Ground: the source holds the model up on thin parts` naming the parts (`engine/model-grounding.ts`, the sim's own rule;
  4ceeaddc, 6398bf9a) - screened over gate-k it names 5582 6243 76417 11371 71040 910047 and no grounded set;
  77092 (missed: its windscreens' boxes read 2.34 percent on the ground) is named since acd6d2b6, which reads the low
  parts by their drawn surface (`output/grounded-warning-aabb/after/`: the four 41751, 80-120 LDU under the base); a line-up figure is raised by its lowest SOURCE part (22e3a126: 76435's
  short legs 24 LDU under their hips kept the shell a cell up). 5582's 0.5 block was the grid's half-cell rounding, FIXED 2026-11-28 (below); 6243's masts are stood up from the recon's points,
  a guess (`TODO(6243-rigging)`, render `output/grounded-a7/render-6243.png`).
- MERGED 2026-11-26: the three gate-k doorways (6194 Door 1, 76269 Door 3, 910032 Door 4) were sim false positives
  - the model's own squeezes (812d0210, merge b2c6f246); 910032's - side is reached in the model only over a bench.
- PUBLISHED 2026-11-26: EDITS.txt applied in clego `lego_sets/` (untracked data; old lines in EDITS.txt, index before
  in the session scratchpad) and republished `--only` ReconV3/5582 ReconV3/6243 DbixConvV3/76417 DbixConvV3/76435 + the
  index (hashes 49602059da25 677627b53495 0087716a3c06 da2f493866a8; clego a1a1bce0, local, not pushed). Merged 54409368.
  Rebuilt from c7bb2181 (`output/fav4-1124/grounded-c7bb2181/`, sim.txt): 6243 76417 76435 pass all 6 scenarios.
- DONE 2026-11-28 (merged): the grid half-cell. The voxelizer's
  row 0 is the integer cell holding the lowest geometry, so the shell (and all laid with it) stood in [-0.5, +0.5) of
  the pin. `groundedSceneFrame` (bedrock-scene-actors.ts, 008a6b38) grounds the entity frame on the underside; the
  sim's `model-sunk` (828e09c5) fails a base > a plate under the pin. Rebuilt 9 sets from 008a6b38
  (`output/fav4-1124/floor-008a6b38/`, evidence `floor-008a6b38-sim1/`): shell floor 0.00 in all 9; child play 54
  scenarios, 4 fail = 77092 hanging 2.3 (2.0 on its favgate pack: a source fault); regressions 11/0 (1
  known-unreproduced); the three SCALE-06 lines identical; `_ix_passability` HOLEs 5582 3->0, 42670 3->0.
  OPEN: (a) 42670 Garage door 1 at 100 % OK -> SEALED in `_ix_passability` (`pass-*-42670-*.txt`; its low-z border
  margin, bought by the 0.48 float, is gone; the sim notes the + side "no room to stand" as the model's) - check
  offline/on a device; 42670 Door 3 SEALED -> OK; (b) border/access margins changed (42670 4 sides -> low x, 21318
  all -> none, 5482 none -> access 1/2 + border), so device spots on those sets shift by the margin; (c) a device
  round on 5582 5482 77092 42670 21318.
- 2026-11-28 MERGED:
  `TODO(cull-400-sim)` DONE (merged): the sim walk-away reports the VISIBLE share and culls on the HORIZONTAL root
  distance; all 51 25f spots match (3 only within the 69-73.5 spread); 21061 E-40 = its apse/crossing/spire column's roots
  sit 69.6-70.1 blocks off, at the ceiling. `TODO(cull-spread)`: probed in Pixel 06a/06b (below).
- Round 28a (Pixel 1.26.66.1, `output/device-round-2026-11-28a/pixel-28a/notes.md`, shots checked): 10316 seats - a TAP boards
  none (bench, figure seat: Mount prompt only; a 0.7 s hold boards); chair 3 and stool 1 take neither (chair only via the
  Mount button; seated view inside geometry, collider headroom 0.32-0.38). Moving parts: nothing confirmed (no prompt
  for lid_1/turnable_1; 2/3 unclear).
- SEAT-04 seat tap FIXED OFFLINE 2026-11-28 (merged, device-unproved). Two causes, both reproduced: (1) nothing answered a hit on a furniture seat - figures.js
  `seatTap` now boards it (occupied / behind a collider wall: action-bar refusal; a tap on a seated figure is its seat's,
  one on a figure standing in front goes on to the seat); (2) the seat's only pick box (0.5 collision box ON the seat
  point) floated over the drawn seat - 10316's shell is drawn 0.48 under the actors' frame (`TODO(grid-floor-half-cell)`),
  so a tap on the cushion picked nothing (28a `seat1-low.jpg`); now `SEAT_HIT_BOX` 0.75 x 1 centred on the seat point.
  Sim: `tap-seats-100` (child play, invariant `tap-boards-seat`: tap where the seat is DRAWN from a Survival spot within
  2.75) and regression `seat-tap-10316-28a`. Before (28a pack) 0/7 boarded, every one "picked nothing" at the drawn seat
  and "picked the seat, boarded nothing" at its own box; after (`output/seat-tap-aa03c45b/`, built at aa03c45b) 10316
  7/7, 910004 7/7 (before 0/7), 76435 7/7 (before 0/7), 43267 5/5 (before 0/5, one bench tap took turnable_1), child
  play 7/7 scenarios on all four, regressions `--sets=10316,910004,76435,43267` 4 OK. The favgate-41e9850b packs with
  this tree's runtimes (`--runtime=tree`, old entity JSON): every remaining miss is a seat drawn 0.09-0.52 under its old
  box (10797, 21360, 43267, 60380, 71040, 76269, 910047), fixed by a rebuild. DEVICE ROUND (Pixel, Survival, empty hand, 10316 at
  100 % pinned 12600 -60 6000 from a pack built at af8bebc1 or later): from the 28a stand spots - stool `/tp @s 12618.5
  -59.06 6002.5`, chair `12631.5 -59.25 6011.5`, figure seat `12610 -57.5 6010.5`, bench `12628 -55.19 6012.5` - TAP once
  on the drawn cushion (not the air over it), then once more at the seat point: each must seat the player within a second
  (HUD Position changes, dismount icon); a seated figure must say "Someone is sitting here - step right up ..." on the
  action bar; also one HOLD each (must still seat), and record whether a chair tap seated the chair beside it (the chairs
  stand 0.75 apart). The wand's manual seat taps and sets down safely in every shell pack (2026-11-30, offline). Open: figure seats 0.43 over anything drawn
  (`SEAT_BELOW_TORSO_LDU`), 10316's chairs under a drawn part at seated-eye height (the model's).
  Cleanup: 23 `/sdcard/Download/000-*.mcaddon` deleted; pack folders NOT deletable by adb (Permission denied): 2137 of
  ours unbound (`delete-list.txt`, 300k files), 64 ours bound (`kept-ours.txt`), 11 not ours. Settings -> Storage has only
  Select all over 81 pages; left for a decision (Select all + deselect 75 by tap, or leave).
- 2026-11-28 merge 6a5b597f (e4c95c3d, ed1ed960): the grounded frame stood 10316 on two spare hairs lying 27 LDU
  under its plates (sim `model-grounded` 0.5 on the 75faa8ae packs; device 25e had it on the ground). The frame now
  grounds on the model's own underside (`groundLdu`, never the lowest voxel) and `settleLooseAccessories` lifts an
  untouched piece sunk under it. Packs `output/device-round-2026-11-28b/packs-ed1ed960/` (6 sets): sim 39 scenarios,
  only 77092's known 2.3 hang fails; regressions 0 failed. Shell floors 0.00 (10316 -0.08). `packs/` = superseded.
- Pixel round 28b DONE (`output/device-round-2026-11-28b/pixel-28b/notes.md`, ed1ed960, 1.26.66.1): SEAT-04 one tap
  boarded 7/7 10316 seats (DONE-DEVICE); floors 5582 5482 21318 on the grass, 42670 feet on the grass (slab on them as
  built), 77092 lowest parts on the grass, none sunk; 42670 Garage door 1 PASSES out->in and in->out open, blocked
  closed. Re-read 2026-11-30: out->in reached only z 6104 in 3 s (`garage-walk-1b.jpg`), the one-block alcove the
  harness calls SEALED (column (17, 4) has no onward move) - the harness agrees with the device; no fix.
  Side findings: `/testfor <set>_shell` finds nothing (shells are `_shell_c<ix>_<iy>_<iz>` chunks: use a chunk id in
  briefs); 77092's first "Place now" placed nothing (retry worked, cause unknown); 12 new pack folders left on the
  phone (import-only, adb cannot delete). Moving parts of 10316 still unconfirmed.
- Stale worktrees `.worktrees/sweep-97e78d54`, `sweep-a6b29f54` left (removal is recursive: ask).
- Saga round 02a DONE (`output/device-round-2026-12-02a/saga-373/notes.md`, O1N1XT412200373 1.26.66.1, 133505b1 packs, shots
  checked): 10316 seats 1/2/3/6 one tap each; manual seat: marked on the PLACED model it had no entity until a re-place and
  was read against the wand's live pin (12 blocks off) - FIXED offline 2026-12-06 (`placedFrame` in the Undo record, the
  mark read against the placement stood in and spawned at once). Saga 06c (`output/device-round-2026-12-06c/saga/notes.md`,
  pack `output/seat-95f7981f/`, shots checked): PASS - found at once at the mark with the pin moved off, one tap boards,
  safe set-down, Undo removes, re-place brings it back once. Found: "Remove seat 1" left the live seat until Undo (the
  placement's state copy kept the new ids) - FIXED offline (test `removes the live seat entity when its marker is
  removed`); Saga 06d (`output/device-round-2026-12-06d/saga/notes.md`, pack `output/seat-d3b80d59/`): Remove PASS on a
  fresh placement and after a re-place - SEAT-04 DONE-DEVICE. Open, minor: after Undo the wand keeps its last pin (re-pin
  before re-placing); the wand form re-opens after Remove; content logs on the Saga came back empty in 06c. Once spawned it boarded on a tap and set the rider down safely. 60380 ON GROUND; 11371 GAP ~0.7-0.8
  (known source fault 85941). 11371 Door 2/3: walk-only stops at Origin z+13 on all three lines (= sim
  `door-approach-on-foot`, still open), one manual jump reaches the door; the door opened only from ~1.3 blocks. 42670 Garage
  door 1 as Pixel 28b (open PASS both ways, closed blocks ~1 block into the panel). Side notes: a tap on a seat WITH the wand
  in hand boards the seat (the menu opens on a hold); content log flushed only its first 4 KB.
- 11371 FIXED at the source 2026-12-06 (clego 6d559907, `output/fix-11371-85941/EDITS.txt`): its one 85941 half-cylinder
  still sat 52 LDU under the base on the dropped learned row; moved by Studio's 35312 row, republished (R2 + both index
  copies, readback sha 5bd99515). Rebuilt pack `output/fix-11371-85941/packs/` (cfdb70c9): sim 7/7 - grounded at 100/150 %
  and Doors 2/3 reached on foot (both were the same part: the 0.8 hang made the plaza step 1.2). Saga 06e
  (`output/device-round-2026-12-06e/saga/notes.md`, shots checked): ON GROUND (`floor-1-crop.jpg`), all three street lines
  walk onto the plaza to the shop door plane with NO jump (`w19-positions.jpg` z 6217 -> 6208; 02a stopped at 6213), and
  after Undo the wand reopens at the undone pin 12700 -60 6200 (`c-m5.jpg`) and Place puts it back (wand cfdb70c9; Remove
  seat closes the menu). Remaining "known source fault" hangs in the favourites (`TODO(grounded-favourites)`), traced
  2026-12-06 with `_lowest_parts.ts`, NOT repaired - each needs a placement reference (the set images in
  `clego/lego_sets/Images/` are 320 px; `IO/71040-1.io` is a part grid at identity, no assembly):
  71040 (MecabricksLDR): two 87601 stockade doors, one upright at y -251, one turned Rz 180 at y -45 stacked under it and
  57.8 LDU under the base (lines 577-578); 77092_sm01 (DbixConvV3): four of five 41751 curved windscreens (olive, lying
  on their sides, Studio row Ry -90 + (-2, -0.96, -0.4)) reach 92-132 LDU under the base (lines 1111, 1240, 1275, 1675);
  2026-12-09: clego's OTHER 77092 sources disagree with V3 - `IO/77092-1.io` (assembled), `LDR/77092_sm01.ldr` and
  `DbixConvV2/77092_sm01.ldr` all give 41751 the rotation [0 +-1 0; -0.9996 0 0.0274; ...] and stand nothing under the
  base (V2's lowest parts are loose layout, the .io's are wall bricks), while V3 turns each windscreen about another
  axis: a 41751 ROW fault in the V3 converter (as 35298's was), not a placement to hand-edit. A rigid V2/.io -> V3 frame
  fit failed (5 / 1 inliers: V2's conversion differs nearly everywhere, the .io is the whole 2-in-1), so the fix is in
  clego: measure 41751 over every DBIX LXFML placing it (as cd73e489 did for 7102/35298), fix the row, regenerate 77092
  and A/B grade (`output/fix-77092-41751/` has the probes).
  MEASURED 2026-12-09 (`output/fix-77092-41751/`, ab_convert.py / ab_measure.ts / ab_io.py / derive_row.py): over the 20
  DBIX LXFMLs placing 41751 (53 windscreens), the current row (Studio ldraw.xml, forward) puts 15 under their model's floor,
  the same row flipped 1, no row 3 (contacts 1645 / 910 / 1216, a noisy measure for an 8 x 6 box). Against the AUTHENTIC
  77092 .io, by each windscreen's 12 nearest parts in its own frame: V2's conversion matches 51/60, every V3 variant 0/60,
  and deriving the row from the .io gives a different row per windscreen - V3 disagrees with the .io around the
  windscreens, not only on them. So 77092 is a SOURCE CHOICE (V2 or the .io against V3, a geograde A/B over the whole
  model), not a one-row fix; flipping 41751 alone would clear the floor in 14 files but is unproven for placement.
  FIXED 2026-12-09 (clego 341b9722): geograde settled it - V3 is by far the best 77092 source (floating 13 vs V2 281 /
  .io 89), and over the 20 files the INVERSE 41751 row is no worse on any metric (sunk 15 -> 2, floating 452 -> 450,
  overlap 38 -> 34). The row went inverse in dbix_align; 77092's 10 windscreen lines were moved by it (a fresh regen lost
  later polish), graded shipped -> patched: sunk 4/5 -> 0, all else unchanged; republished. Rebuilt pack
  `output/fix-77092-41751/packs/`: sim 7/7 (model-grounded passes). The other 13 files placing 41751 keep the old row
  until regenerated.
  910047 FIXED 2026-12-09 (clego): the IOModel2V2 ORIGIN_FIX had moved the 90981 web among unrelated parts, 72 LDU into
  the ground; IOModel2V2 stays (geograde float 2 vs V3 14 / LDR 115) and the web takes DbixConvV3's pose (same frame, 1,703
  parts within 1 LDU): Studio lib sunk 1 -> 0, floating 2 -> 1; upstream lib floating 1 -> 2 (accepted, recorded).
  Rebuilt pack `output/fix-910047-90981/packs/`: sim 7/7, no ground warning.
  71040 FIXED 2026-12-09 (clego): the two 87601 stockade doors are a mirrored gate pair (x -49 / +49); the second stood
  upside down (Rz 180) under the first, 57.8 LDU through the base. Now Ry 180 at the first's height: geograde sunk 1 -> 0
  under both libraries, all else unchanged; sim 7/7 (`output/fix-71040-87601/packs/`). ALL THREE source hangs closed:
  no favourite is held off the ground by a misplaced part (until the next sim says otherwise).
  910047 (IOModel2V2): a 90981 spider's web 72 LDU under the base. Recipe once placed: edit the line, EDITS.txt,
  `sync_models_r2.py --only <rel> --no-index`, readback sha, patch the hash in both index copies, upload the index,
  rebuild, sim.
- `TODO(cull-spread)` probes, Pixel 1.26.66.1 render distance 6 (shots checked): 06a (21061 spire, `output/device-round-2026-12-06a/
  pixel/notes.md`, `stations.log`) gone at 67.999 E / 72 N / 73 S of its root; 06b (21065 spire, `output/device-round-2026-12-06b/
  pixel/notes.md`) gone at 70 E / 73 N (S hidden). Cut-off ~72 round a point OFF the root; the root's world-chunk centre fits
  06a + all nine 25f per-chunk readings but not 06b north; (chunk-centre x, root z) fits 06a/06b but not 25f (gone at 71.4,
  drawn at 73.1). Unexplained: sim keeps the root rule, band widened to 67.5-73.5 (guard `keeps a ceiling spread that holds
  every cut-off`). Draft chunk-centre sim kept as `output/device-round-2026-12-06b/chunk-cull-draft.patch` (+ walk-away
  `corner` pin). Next if pursued: probe a chunk whose root sits far off its chunk centre in BOTH x and z, from 8 bearings,
  and one SMALL non-shell actor (armor stand) for the same rule. `TODO(cull-chunk-plan)`: the export plans reach from the
  root at 70 while a chunk can go at 68.

### 2026-11-16: replica-set polish (PROC-19) - audit fixed, packs sent; NEXT generality
The user (2026-11-15) asked for a Fable audit of the favourites' add-on generation, every finding fixed and tested,
all favourite packs sent, then "modularization - making any set as high quality and functional as the individually
tested" favourites. The favourites list is 40 sets (memory `user-favorite-sets`).
- DONE: audit `output/audit-1115/AUDIT.md` (22 findings, scorecard, "does not generalise" section 4). Fixed in
  waves 1-3 (branches `audit-*`, all merged into main by `530b6d3f`; history in `git log --merges --grep=audit-`).
- GATE `41e9850b` (2026-11-20, after the door-line tread pass 81bdd85b and the 11371 corner squares): `bun scripts/_favourites_gate.ts
  --build --with-gabby --faces=C:/git/craftmatic/output/faces-art-1115 --out=output/favgate-41e9850b`: PASS - 57/57 packs
  built (337 min), child play 684/684 at 50-400 %, vehicles PASS, regressions 55 selected / 0 failed / 0 not tested
  (530b6d3f's two not-tested 76417 cases now judged). 10337's car body 4 coplanar pairs, 0.00 block faces (fixed by
  a486b95d; the 3.84 reading was the 530b6d3f build). Report `output/favgate-41e9850b/gate.md`.
- SENT 2026-11-16: `output/share-2026-11-16-530b6d3f/craftmatic-favourites-530b6d3f-part{1,2}of2.zip` (40 packs,
  `PACKS.md` with hashes; one 40.8 MiB zip exceeds the 30 MiB upload limit). Not yet on a device.
- OPEN (offline):
  - 910032 Door 4 SEALED, re-diagnosed 2026-11-19 (gen-clear, merged into main 1219a190): not the landing guard; its - side's only
    approach is a bench top reached by a jump under the lintel, which the COLUMN walk refuses
    (`TODO(clearance-tight-910032)`, an interactive-walk.ts question; scripts/favourite-sets.ts has the cells). 11371
    Doors 2/4: corner-square forms (gen-clear MERGED 1219a190, suite rc=0; new block ids `_w/_f/_c15..18`, device-unproven) fixed the door-frame
    corner gap (grid (20,1..3,5) = world origin + that offset, inside the shop behind Door 2; NOT a lamp post); the sim walk now stops at the next cell, a part box the drawn route cuts (turn 0) and a plate over the
    ground at turn 90 (`TODO(walk-attribution)`). 42670 Door 3 tread across the ground route.
  - Brick-built doors (10354, 42639, 910049): traced 2026-11-19 (gen-brickdoor), none hangs on a joint the geometry
    shows - 10354's round leaf is built into the wall's courses, 42639's garage door hangs from nothing (its pins
    miss the pegholes; a linkage, `TODO(garage-linkage)`), 910049's gate is the moulded 60621 already shipped.
    `holds` lines name their chain now. Set aside, measured, no door to prove them: `TODO(stud-pivot)`.
    docs/bedrock-interactivity.md "Brick-built doors".
  - Coplanar pairs on moving actors: parked coaster cars and lift cars are separated where they rest since 2026-11-19
    (10303 0.00, 10261 0.04, 10788 0.00 block faces at parked poses). Left: source-seated figures on their seats
    (`TODO(a17-moving)`, 10261 fig2 0.04), the fabricated grey cart (10341 0.40).
  - Boxed parts on `test/fixtures/favourites-aabb-allowlist.json` (76417 1004705 wand sprue, 3469/68503/104814 no mould,
    43267 28705 bl_ frame unmeasured); flexible strings/tubes/chains (`TODO(mb-flexible-other)`).
  - Faces: 100-ish heads with no print in any source; the web app ships LDraw prints only (route-2 art is local,
    licence decision is the user's).
  - IOModel2V2 regeneration: A/B on 70 files mixed (`output/audit-content2/io2-ab/`), publish only gate accepts.
  - clego branch `audit-content2` NOT merged into clego master: another session holds uncommitted
    `mecabricks_align.json` there (272 lines); its corpus files are already in place and published.
  - 42172 still coarse (30 % at 2 LDU); vehicle `flyer` parts fixed (`TODO(vehicle-interactives)`).
- DEVICE ROUND 19a (2026-11-19, test Saga O1N1XT412200373 now at `192.168.0.82:5555` (adb connect; its TLS mDNS port
  refused), Minecraft 1.26.62.1, packs `output/device-round-2026-11-19a/packs-d622026b/`, brief `brief-saga-19a.md`,
  notes `saga/notes.md`): A fresh-car tap PASS at 100 % and 200 % (50 % not run); D chase ease PASS; E cockpit at
  speed REGRESSED (camera behind the drawn car; branch `gen-cockpit`: the car script read ~124 blocks a tick since
  A-12, the Saga server fell to ~16 ticks/s; fix caches cells 10 ticks, pack `output/gen-cockpit-1119/saga-6e57f9bd/`).
  Round 19b (`saga-19b/notes.md`): B PASS - 8097 hatches tap open/shut via the lifted board columns at 150/200 %; a
  touch tap acts at the SCREEN CENTRE, not the finger (quirk `touch-screen-pick`); F as predicted - 10261 400 % draws only chunks
  within ~70 blocks; G partial. Round 19c (`saga-19c/notes.md`): A at 50 % PASS 4/4 (VEH-17 now proven 50/100/200);
  C 41395 side section eases open/shut in ~0.35 s (door not hit, drive-shut not seen); G printed faces on 31141
  fig1-4, 10303 fig2/4, none blank; E STILL FAILS with the gen-cockpit fix merged (20 ticks/s, 3.6-5.1 ms/tick): from
  ~5 mph the view holds on the car's rear - branch `gen-cockpit2` (camera trailing vs a facing flip, decided by
  `_cockpit_view.ts` frame matching). Round 19d (`saga-19d/notes.md`, gen-cockpit2 pack 32b0bb79): E PASS (dash and
  horizon ahead at 43 mph, CMCKP lag 0.5, 20 ticks/s); B 8097 hatch at 100 % PASS; C bus door eased ~0.4 s PASS;
  K 10303 car 2 grazed car 3's rider (the car BEHIND) plus a 1-2 frame hand-back sky flash. Round 19e
  (`saga-19e/notes.md`, packs `output/coast62-main-0d2fddc9/` from main 0d2fddc9, animLag 3): 10303 cars 2 and 3
  (two laps each) and 10261 car 2 PASS - no pass-through, no washes, no sky frame at any hand-back; in 10303's loops
  car 2 still sees car 1's rider large (~0.7 x its level distance by eye), close but never inside. World 925's
  restored bindings name the OLD 10303/10261 uuids, whose dev folders the 19e deploy replaced: redeploy both packs
  in the next round. NEXT Saga round: bus drive-shut, G 10303 riders, cars-1 spacing with a CMVT/coaster telemetry
  line if one exists. Foreground app is Bambu Handy: return to it after a round. 19d left the McLaren
  wand at 90 / 100 %.
- SAGA ROUND 20a (2026-11-20, `output/device-round-2026-11-20a/saga/notes.md`, packs `packs-20cfc567/`, world 925 bindings restored byte-identical, Bambu Handy back in front): C2 bus drive-shut PASS (~0.5 s eased from the first motion); G2 10303 riders 1, 2 and car_1_fig1 printed on the front, rider 3 not framed; K4 10303 car 2 PASS with no car in view (car-1 spacing still unmeasured: NEXT needs car 1 to lead car 2), 10261 car 2 PASS; X 11371 INCONCLUSIVE - street walk and Door 2 open/closed fine, no collider log error, but there is no lamp post: grid (20,1..3,5) is a glazed door-frame corner inside the shop (mapping world = origin + grid is right, checked on both door roots); the NEXT round's walk to judge the corner square (teleport in, it is not reached from Door 2) and the Door 2/4 standing points are in `output/device-round-2026-11-20a/x-locate/where.md` and Door 4 not judged. Left on the phone: dev pack folders + `/data/local/tmp/craftmatic-deploy-20261120-072429-166352`. The agent hung 4 h on a final cleanup command (no adb timeout): give every adb call `timeout 60` in briefs.
- PIXEL 1.26.62.1 COASTER (COAST-06), MERGED from gen-pix62 2026-11-23: Pixel animLag 3 (b0aa30aa) and the train's
  posed riders hidden by script property while any of its riders is on a set camera (`trainOnSetCamera`, 783e1cc4).
  Pixel round 20e (`output/device-round-2026-11-19a/pixel-20e/notes.md`, pack `pix62-packs-783e1cc4-debug`, camprobe
  E mean 3.49) PASS: 10303 middle car, 3 laps - the front rider gone during every animation (91.5-97.6 s etc.) and back
  on level track (<= 1.29 x at the return), drawn at the station; tail car the same. Round 20d (same lag, Molang
  camera-distance hide only) had drawn it at 2.2-2.9 x. OPEN: (1) WHY the animated eye reaches the car ahead with the
  lag matched - the sim reproduces it only with the unridden cars' property lead at 0 (`--other-prop-lead=0`,
  `output/pix62g/sim-opl/` in the gen-pix62 worktree), `TODO(body-lag-2662)`; (2) the Molang camera-distance hide is REMOVED
  (gen-hide2; it never fired under the animated camera and hid a parked car's rider from a player beside it); (3) the front rider reads up to 1.36 x on level track just after a return (own view);
  (4) 10261 with the property hide not ridden (20d's 10261 ride was steady without it). Bind only the round's packs on
  the Pixel (all 26 + the round OOM-crash at load).
- GENERALITY 2026-11-16: census gate over 60 non-favourite sets (`bun scripts/_generality_sample.ts --n=60
  --out=output/gen-1116-sample.txt`, then `bun scripts/_favourites_gate.ts $(cat output/gen-1116-sample.txt) --build
  --out=output/gengate-6fa0afa6`): 60/60 built, child play 710/720 (fails: 5482 windows out of reach + doorway holes
  at 200/400 %, 6164 a tread across Door 1 at 400 %, 6243 boat driver's right view), 17 vehicles pass the course.
  Content (no local face art): 14 of 69 figures with a real face, 11 boxed placements in 6 sets, 836 loose parts
  within 8 studs in 16 sets. RUNNING (worktrees `.worktrees/<x>` from `2d19dd6e`, same brief): `gen-door` (5482,
  6164 classes + regression cases), `gen-veh2` (6243 view; planes on wheels, trains without track, 2/3-wheelers,
  planes inside scenes), `gen-face` (print lookup for any set, face transfer, a CONTENT section in the gate).
  MERGED: gen-face, gen-veh2, gen-door (`cda5f7b9`, CI green). gen-face's gate content section was never called:
  wired in `f134493e` (`--content-only` keeps the step rows).
- SECOND CENSUS 2026-11-16 (60 other sets, `output/gen-1116-sample2.txt`, gate `output/gengate2-cda5f7b9`):
  child play 700/712 (fails: 5582 Door 2 holes 150-400 %, 2504 tread across Door 2 at 150 % + door under ground at
  400 %, 6194 an unprotected 6.5-block fall, 6753 truck driver sees 9 of 28 rays per side), 27 vehicles pass the
  course. Content: real faces 30 of 138 heads, 52 boxed placements (8097 `ls11` x40), 270 floating parts.
  MERGED: gen-mix3, gen-mbname, gen-mbface, gen-door2 (main `9f5bdf2e`). gen-hatch MERGED (`ae27f5be`): a vehicle part too high for a
  board column on the base gets a lifted one (8097's hatches; Saga 19b PASS at 150/200 %; open: a high part INSIDE the
  hull box's footprint, `TODO(vehicle-part-tap-scaled)`).
- CENSUS RE-RUN on `d622026b` (2026-11-19; `output/gengate-d622026b/`, `output/gengate2-d622026b/`, `gate.md` each):
  sample 1 child play 710/720 - every 11-16 failure gone (5482, 6164, 6243) but NEW: 3600 Window 8 "behind a wall"
  (100 %) and 60086's helicopter (levers untappable 100/150 %, hold with a part open does not mount at 400 %, seat
  0.92 over the drawn top) - branch `gen-regr3` on it; vehicles PASS; real faces 35 of 95 heads (was 14 of 69),
  boxed 8 in 3 packs (was 11 in 6), floating 863 (was 836). Sample 2 child play 712/712 (was 700/712), vehicles PASS,
  boxed 12 in 2 packs (was 52), real faces 36 of 138 (was 30), floating 252 (was 270). Regressions 0 failed in both
  (the step's exit 1 = cases whose packs are not in the sample). Re-run recipe: `bun scripts/_favourites_gate.ts
  $(cat output/gen-1116-sample.txt) --build --out=output/gengate-<sha>` (~2.5 h), same with sample2 (~1.3 h); new dirs.

### IN FLIGHT 2026-11-06: Generality census (IX-05, VEH-20) - does it work for ANY set?
The user asked: "can we generalize to make sure slides, doors, chairs etc work for any set? and do all vehicles
fly/drive/etc? with proper POV and camera movement?". Detection is part-based, but every check so far ran on the
40 favourites, the 21 vehicle sets and Gabby only. Business research runs alongside: `TASKS-BUSINESS.md`.
- RESULT 2026-11-06, census (200 sets, `output/generality-1106/census-sim.md`): 26 of 200 sets fail at least one
  sim scenario (1,158/1,200 scenarios pass). Baseline favourites at `4da29033` (`output/favsweep-4da29033-sim.md`):
  1 of 40 fails (910047 seat drift at 75 %), down from the 10-12 sweep's 11. So the checks DO NOT generalise yet.
  The vehicle audit found a rideable in 57 sets; 143 shipped static.
  Miss classes, by DISTINCT sets:
  1. **Whole-model vehicle with no vehicle word in its title** (VEH-20). Probe `bun scripts/_untitled_vehicle_probe.ts
     output/generality-1106/census` -> `untitled-probe.tsv`. The title regex alone decides, and the scene finder caps
     a vehicle at a quarter of the scene. FIX on branch `gen-veh-1106` (worktree `.worktrees/gen-veh-1106`,
     `findWholeModelVehicles` + `isSceneryLabel`, `motorbike`/`batwing` title words): 11 static sets become cars
     (2263, 31060, 3366, 3648, 42075, 6753, 7345, 7476, 76915, 8898, 8969); favourites unchanged. Guards: over a quarter
     of the model, >= 4 wheels spread over half its length, not taller than long, no scenery title.
     **Kinds from the geometry: branch `gen-veh2` (2026-11-16, NOT merged)** - `flightOf` / `geometryVehicles`
     (scene-vehicles.ts): wings past the body (1.5x, with a cockpit part) fly, a flat main rotor on top is a native
     rotorcraft, a bike frame/handlebars make 2-3 wheels a car, a model with no track drives its train wheels as a car,
     a plane may be 75 % of a scene. Census probe (no build): `bun scripts/_geometry_vehicle_census.ts
     --list=output/generality-1106/sample.txt --base=<old scene-vehicles.ts> --tsv=<out>` (worktree
     `output/veh2-census/`): 16 of 200 sets change (45201, a jumbled recon read as a plane at 1.42x, dropped by the 1.5x rule): 7345 car -> helicopter,
     31060 + stunt plane, 6866 + helicopter + bike, 6863 + Batwing, 60086/5886/8969 + helicopter, 3661 + motorbike,
     6231 bike, 5893 4x4 (a bike part widened its wheel slack), 20200 two ships, 6745/3063/4895/6194 aircraft, 5972
     (jet-engined villain craft, kind unverified). Favourite changed: 76269 (Quinjet now flies; its Leviathan's wing
     fins are refused for want of a cockpit part); the probe also flags 41703's three-wheeler, but the pipeline's
     repaired bricks keep it static (rebuilt pack identical to favgate-530b6d3f apart from face art). Wing parts must
     MIRROR (`mirroredWings`): the first census read 21318, 10354 and 71043 (leaves, roofs) as planes. Rebuilt packs `.worktrees/gen-veh2/output/veh2-b/`: sim child play
     at 50-400 % and vehicles pass. OPEN: 6863's Joker helicopter (posed tilted, taller than long), 4841's source is
     a jumbled recon (no train to find), the device has never flown an untitled aircraft. Earlier: Rebuilt on the branch
     (`.worktrees/gen-veh-1106/output/gen-veh-1106-sim.md`): 12 of the 13 now ride, and 6 pass every scenario. The rest
     fail known classes: seat drift below 100 % (3648, 76915, 8898, 8969), seats beside the hull (7345), and the
     driver view (31060).
  2. **The driver sees out** (`driver-sees-ahead`): 10 sets plus 8638's third jet. Branch `gen-view-1106`
     (worktree `.worktrees/gen-view-1106`, NOT merged) has these fixes:
     - `2e736edf` (the sim read a turned cube by its corner box; this cleared 9396);
     - `d9a37549` (a seat that saw out on the planned cuboids but not on the cubes the pack ships after
       `separateCoplanarFaces` is planned again on the shipped cubes; this cleared 4768, 7344, 8487 and 8638).

     Rebuilt with them (`.worktrees/gen-view-1106/output/view-after-sim.md`), all 5 sets see out, and none of the
     favourite seat plans changed.

     6243 FIXED on `gen-veh2` (`7394a07b`): its lookout eye saw ahead with a mast 5 of 28 rays to its right; the
     fallback now also searches up to `AHEAD_FALLBACK.forward` toward the nose for an eye that sees out both sides
     (right 28/28 on the rebuilt pack; regression `lookout-sides-6243`).
     Side-view policy: the user said yes (2026-11-09) and asked for screenshots and the trade-offs first. Branch
     `gen-side-1109` (worktree `.worktrees/gen-side-1109`, `5c48d918` WIP, NOT merged; 4 unit tests in
     `test/cockpit-seat.test.ts` fail, because their cabins have solid walls beside the eye) makes the sides
     required in `planSeat`. Rebuilt 40 vehicle sets before (main checkout, `output/generality-1106/side-before*`)
     and after (`.worktrees/gen-side-1109/output/side-after*`). Before/after picture sheets are in
     `output/generality-1106/side-sheets/`. Result: only 8495 cars 4 and 6 move. Their camera rises 0.5 onto the
     roof and the sides go from 21/28 to 28/28 clear. 43114, 44014, 6243 and 60266 have no clear point within the
     search, so they are unchanged. 4997 (ahead 4/6) and 8153 (ahead 0/6, the eye inside the red body) are a
     DIFFERENT gap: the planner thinks they see ahead, but the shipped cubes say they do not. That is the `TODO`
     of giving the planner the sim's shape-aware ray test on shipped cubes. Waiting on the user: merge or not,
     after seeing the sheets.
  3. FIXED on `gen-view-1106` (full suite 3,601 passed on `a9e6f6eb`): **seat drifts below 100 %**, 12 sets
     (3222, 3648, 41681, 42229, 4997, 5489, 5887, 7213, 76915, 8898, 8969, the favourite 910047). Two causes:
     - in 10 sets the sim was too strict: `seatOnTop` judged the body's air over a whole map cell beyond the body
       (`b4c5e7d0`);
     - in 8969 and 910047 the compiler sat the rider on air, about 1.05 above the drawn top. 910047 took a cell the
       footprint barely touches (`9a2cd8f7`: only cells whose centre is under the body hold a rider). 8969 read turned
       cubes by their corner boxes (`a9e6f6eb`: `BoxBlocks.solid`, clipped per cell).

     After a rebuild (`.worktrees/gen-view-1106/output/drift-after2-sim.md`) there are 0 drift rows, and 3 failing
     scenarios remain from other classes: 41681 seat 3 (class 4), 3222's fall, and 4997's view (class 2).

     The favourites moved:
     - 19 of 320 rows changed, all below 100 %, all passing (before `.worktrees/gen-view-base/output/fav-seat-before/`,
       after `.worktrees/gen-view-1106/output/fav-seat-after2/`);
     - 4 of them are 910047's, which now pass;
     - the large moves (10303 75 % s1, 10365 50 % s0 and 75 % s1, 42172 75 % s1, 42639 75 %, 76286 25/75 %, 75397 25 %)
       went from the roof into the seat itself, because the freed cabin air now holds the unscaled body;
     - the device-proven positions are unchanged: 42172 at 25/50 %, and 76286 at 50 % stays on its canopy, 0.05 lower.

     Accepted as the VEH-18 rule's intent: the lowest surface with room for the body, read under the body's own
     footprint. The moved rows are not device-proven; check 10365 and 42639 at 50-75 % in the next phone round.
     Leftovers: build-only branch `gen-view-veh` (unsigned merge commits, never merge it), and partial sweep dirs
     `output/favsweep-9a2cd8f7` and `output/favsweep-a9e6f6eb` in the branch worktree.
  4. FIXED, merged from `gen-seat4-1106`: **extra seats beside the hull or over the drawn top**, 6 sets.
     - 5 sets (31109, 41681, 4768, 5585, 6243): fallback passengers (no seat mould) copied the driver's height and side
       offset, and sat over water, over nothing, or 6-9 blocks over 31109's deck. Now `passengerSurface` sits them on
       what the model draws under the body; a place with nothing under it gets no seat (41681: 4 -> 3); a passenger
       the model already holds stays put (`passengerHeld`).
     - 7345: a loose canopy 4.5 blocks off the chopper was read as its windscreen (`LOOSE_GLASS_GROUP`).

     Rebuilt (`.worktrees/gen-seat4-veh/output/seat4-after5-sim.md`): 3 of 36 scenarios fail, none of them a passenger.
     Favourites: only 75397 moved (3 passengers that were 2.4-3.75 over the top at 100 % now sit on its deck).
     FIXED and merged (`gen-lift-1107`): when no cabin eye sees ahead, a SCRIPTED vehicle's rider now stays drawn
     at the helm and only the hotbar-9 camera rises (`helmSeatPlan`, sim `driverLookFrom`). This fixed 31109 (4 seat
     failures to 0) and 75397's 100 % driver (2.84 over the top before, now on its deck), and cleared 3222, 42229,
     5489 and 6243's seat failures. Favourites moved: 75397 (all onto the deck), 60446 (pilot 1.1 lower, drawn at
     200 % and up), 10337. QUESTIONABLE: 10337's passenger at 100 % rose 0.28 -> 0.93 onto its drawn top while
     hidden; add a guard if a device round dislikes it. None of these moves is device-proven.
  5. FIXED, a SIM harness gap and not a pack bug: the second aircraft of 3222, 3368, 3658 and 8638 was "missing"
     because driving the first one took the player out of loading range. `driveVehicle` now walks back to the model
     (`unloadedMatches`, runner.ts). 3658 and 3368 now pass; 8638's third jet fails `driver-sees-ahead` (class 2).
  6. **Windows no tap reaches** (merged `gen-ix-1107`, sim-only, no pack change):
     - 3600 FIXED: the sim's retry after a "behind a wall" refusal now also tries 0.6 and 0.9 out
       (`IN_FRONT_RINGS`).
     - 5482 and 5508 are bad sources: recon_v3 stacks 9-11 windows in one column over no floor. The sim now notes a
       part no drawn floor reaches as the MODEL's (`outOfReachByModel`); violations fell 40 -> 10 and 48 -> 18.
     - OPEN sim gap: the rest are windows whose only tap spot has a walking figure in front of it. The runtime
       passes a tap on a figure through to the part behind it; the sim's spot search does not.
  7. **Doorway lines**: FIXED on branch `gen-door2` (see the 2026-11-16 gen-door2 entry below).

  Seat audit (`census/audit.md`): 271 seat places; the player can sit at 224; 47 have no use. Regressions at
  `4da29033`: 38 NOT TESTED. The regression set looks for round-named packs
  (`10788-gabbys-dollhouse.mcaddon`) that the sweep does not write, so run it against a round's pack dir.
- Step 3 NEXT (`gen-veh-1106` and `gen-view-1106` are MERGED into main, full suite green; the favourites seat audit
  `output/generality-1106/fav-named/audit.md`: 161 places, 159 the player can sit at, the 2 others by design):
  - `gen-ix-1107` and `gen-lift-1107` MERGED 2026-11-09 (suite green: 225 files). Next: class 7's stair rule
    (2504), the sim's figure-in-front tap gap;
  - class 2's side-view policy: branch `gen-side-1109` built and shown to the user, waits on merge or no;
  - re-run the census (`output/generality-1106/run-census.sh`, into a NEW output dir).
- 2026-11-16/18 branch `gen-door2` MERGED 2026-11-18 (`9f5bdf2e`, suite 4662 passed), second census gate
  `output/gengate2-cda5f7b9/` (700/712): four PACK faults fixed, docs/bedrock-interactivity.md "The second census's
  door findings were the pack's". (1) Stacked door leaves in one doorway: the one leading furthest opens, the others are
  held shut (`doorStacks`, `chooseStackedDoors`, `fixed`; 5582, 5482, 3600). (2) A moving part's root under the ground
  moves up onto it (`groundedAnchors`; 2504, 71040 Door 1). (3) The scaled tread planner keeps runs off other
  doorways' approaches where a tread is a wall the 100 % model never had (`DoorApproach`, `newWallAt`, 45-degree corner
  cells), unless the run's chain reaches anything else unreached (`approachPass`). (4) Off a hovering native rotorcraft:
  slow falling (`dismountFloat`, 6194). Gate `bun scripts/_favourites_gate.ts 5582 5482 2504 6194 --build
  --out=output/gen2gate-v4` (worktree): child play 48/48, regressions `gen2-*` 4/4. Favourites vs a base build of
  f134493e (`output/gd2/base-packs2/`), tread-plan surfaces over 16 plans: 10326 25,792 -> 26,135, 42670 52,846 ->
  52,950, 910004 and 21318 equal, 41732 61,010 -> 60,939; every plan's highest point equal or higher. OPEN: per-plan
  dips with the highest unchanged - 41732 400 % turns 0/90 -34 each, 300 % turn 90 -7; 42670 300 % turn 270 -27 and
  turn 90 -8; 10326 300 % turn 270 -1 (runs re-planned in a different order; 42670's turn 270 has a refused edge whose
  foot no plan reaches any more). 5482 at 300/400 % reaches less than the census pack whose four doors cut each
  other's floors. 76419 and 21063 identical to base apart from stamps; SCALE-06 lines identical.
- 2026-11-19 branch `gen-reach` (NOT merged; worktree `.worktrees/gen-reach`, commits 901ec58c..): the dips above were
  the tread planner's run ORDER and one lost run (docs/bedrock-interactivity.md "The per-plan dips after it"). Tool:
  `CRAFTMATIC_TREAD_INPUTS=<f>.json` on any export records the planner's inputs; `bun scripts/_tread_replay.ts <f>.json
  [--sizes= --turns= --against=<pack>]` replays plans in seconds (inputs of 10 sets: `output/gr/dump/`). Packs
  `output/gr/after3/` (6b493fb4, clean stamp). Tread-plan surfaces over 16 plans, base build f134493e
  (`.worktrees/gen-door2/output/gd2/base-packs2/`) / gen-door2 (`output/gr/d<set>/`) -> now: 10326 25,792 / 26,135 ->
  28,556 (400 % turn 270 3318 vs 3319, one surface, the only favourite plan under base); 42670 52,846 / 52,950 ->
  53,711; 41732 61,010 / 60,939 -> 61,511; 21318 73,496 -> 75,172; 910004 20,069 -> 20,977; 76419 29,923 -> 32,042;
  21063 23,537 -> 25,551; every plan's highest equal or higher. Census vs gen-door2: 5582 36,992 -> 38,908; 5482
  30,436 -> 34,171 (300 % = the old planner on today's inputs, 1,909: the gap to the census pack is the held-shut
  stacked doors); 2504 35,574 -> 35,696 (400 % turn 0 4,758 vs 4,764, above the base planner's 4,754).
  Walks (`output/gr/eval.sh`; `eval-base.txt` vs `eval-after3.txt`): the three SCALE-06 route lines identical blocked
  and auto-jump, 21063 300 % flank lanes 30.5 / 31.5 identical. Fan lanes, lane by lane vs the base build
  (`output/gr/fan/base-*` vs `after3-*`, scratch tool fan.ts = fan_walk.ts): 76419 200 % and 21063 200 % identical;
  76419 300 % S 49.5 9.56 -> 7.20 (1 gain); 76419 400 % 8 lower (S 43.5 5.14 -> 4.00, S 61.5 5.88 -> 3.19, W 18.5/19.5
  3.38 -> 2.50, W 36.5/37.5 4.75 -> 4.56/4.25, W 58.5 1.25 -> 0.94), 10 higher (S 26.5 1.25 -> 7.0 with a new 5.63
  fall off what it reaches); 21063 300 % 4 lower (E 5.5 9.19 -> 7.88, S 10.5 3.88 -> 3.50, W 66.5 4.26 -> 2.19,
  W 67.5 3.81 -> 2.88), 3 higher (S 2.5 2.19 -> 10.95); 21063 400 % S 36.5-38.5 back to base, no new fall, 4 lower
  (E 91.5 2.06 -> 1.25, W 19.5 3.20 -> 2.50, W 89.5 4.25 -> 2.20, W 92.5 1.63 -> 1.25), 5 higher (N 2.5/3.5 2.5 ->
  7.25/6.0). What each costs (same inputs, one mechanism off): without the run-order fix NONE of those lanes is lower,
  and 76419 300 % reaches 2,241 surfaces / top 5.55 blocks instead of 2,292 / 5.83, 400 % 3,654 / 5.48 instead of
  4,164 / 7.44, 21063 300 % 1,735 / 5.88 instead of 2,078 / 8.13, 21063 400 % 2,676 instead of 2,740, and the
  favourite dips (41732 400 % 7,746) return; without the swap pass 76419 300 % S 49.5, 400 % W 18.5/19.5 and 21063
  300 % E 5.5 / S 10.5 / W 67.5 are back but 76419 300 % loses 17 surfaces and 0.35 of top, 400 % 219 surfaces and
  0.67 of top, 21063 300 % 3 surfaces, and 10326 150 % turn 180 its level (3.58 -> 2.62). Sim and regressions:
  140 scenarios 0 failed (`output/gr/sim-after3.txt`), 0 failed / 11 tested (`regr-after3.txt`). Planning time (42670's 16 plans, replay): 149 s at gen-door2, 273 s
  without the second plan, ~320 s with it (`TODO(tread-swap-cost)`: the second plan won 2 of 72 plans). NOT done:
  42670 Door 3's 100 % threshold stair across the ground route (not the scaled planner); a device round on the
  changed fan lanes.
- Step 4: a per-vehicle drive check for every census vehicle: the sim's vehicles scenario (move 20 blocks, turn,
  camera follows, dismount gives the camera back, never inside a wall), plus `_cockpit_view.ts` renders
  (`driverSeesOut`). Then BDS 1.26.63.1 (`C:/git/bds/`) beside the sim for API fidelity, then one Pixel round.

### IN FLIGHT 2026-10-20: the user's camera / lag reports (COAST-06, VEH-19, PIN-02) + Pixel memory

The user (their own world, every round pack bound, plays on a SAGA): the 10303 ride "super laggy, stutter-jerks
especially for seat 2 and 3, a full camera blip reset in an upside-down loop", lag when moving the camera by hand;
dismounting vehicles leaves the camera "locked in one location - big bug"; pinball "the same client server lag".
- STATE (2026-10-21 00:15): the drop cut is FIXED on both phones (round 30zz: keyframe yaw mirrored, 180 - y). THE LOOPS'
  LAP BAR is FIXED on both phones (round 2026-10-20c, pack c306884d, `output/device-round-2026-10-20c/{saga,pixel}/
  notes.md`): the car's parts that rise to the rider's chest, centred ahead of the eye (10303/10261: 35654, plus a tile
  on 10261's), go on a `view` bone hidden while `craftmatic:occupied` (`riderViewBricks`); no bar in 12 laps, still drawn
  for others. Timing (`COASTER_RIDER_VIEW`): Saga (default) animLag 5.7 / bodyLag 4.1; Pixel 3.5 / 3.3 - as 30zz.
  Both phones run 1.26.52.3. Rejected on the device: a fitted bodyLag 6 / 5.3 (round 20b), the Pixel planned at its
  1.26.52 camprobe lag 5.5 and every car of a train drawn for its rider's client (20c: the Pixel's camera inside the car
  ahead's rider in every loop 1). The Pixel's probe (5.3) and ride (3.5) disagree: TODO(pixel-ride-lag).
  Rotation/position keyframes share one clock (Saga camprobe v9 `step`); `rotationLead` exists, unset.
- COAST-06 on Minecraft 1.26.62.1 (2026-11-19, branch gen-coast62, OFFLINE): round 19d K's "grazing" on the Saga
  (car 2, three 0.2-0.7 s episodes a lap through 10303's drop and loops) was the eye ~2.7 ticks BEHIND the drawn seat,
  in car 3's grey-haired rider, because 1.26.62.1 draws entities at ~3 ticks where 26.52 drew 5.7 and the pack planned
  5.7. Derived from the ride's frames (sim `--entity-lag=` sweep, `docs/coaster-loop-camera.md` section 5); default
  `animLag` 3, `native` animations planned `animTail` past the clear (the 2-4 sky frames at the hand-back). Sim numbers
  and packs: `output/coast62/` in the gen-coast62 worktree (packs `output/coast62-packs/`, `output/coast62-packs-10261/`,
  stamp cba70d02). Sim, coaster-camera, `saga-26.62`: device packs (8ac40e70) 10303 car 2 one lap 74 frames within
  0.3 block of car 3, a 2.1-block hand-back cut; 10261 car 2 one lap 39 frames, 4 violations. Rebuilt, 3 laps:
  10303 cars 2 and 3 and 10261 car 2 pass, 0 frames within 0.3, worst eye jump <= 0.19, seat lead >= -0.2; the
  Pixel profile (3.5, unchanged) passes the same rides. Child play `--sizes=50,100,150,200,400`: 12/12 each. NEXT SAGA RIDE (test Saga O1N1XT412200373, record
  `versionName`): deploy the rebuilt 10303 + 10261 with `--exclusive --prune-stale`; place 10303 at 100 %, rotation 0;
  before boarding `tp @s ~ ~ ~ 0 0` (boarding keeps the player's pitch, ride 1 of 19d started at -70); ride car 2 for
  two laps, then car 3 for two, screen-recorded at 30 fps+; pull the content log. Pass: through the drop and both loops
  the view sits in car 2's seat, car 1's pink-haired rider ~2.25 blocks ahead and never closer than ~1.5, NO grey-haired
  rider at a block, no translucent washes; the hand-back after loop 2 shows no sky frame and no forward jump. If it
  still grazes, name WHOSE rider fills the view: car 1's pink hair = the lag is now too LOW (eye ahead), car 3's grey
  hair = still too HIGH; the head's width over the frame height then gives the lag (the sweep's 0.16 / 0.27 / 0.85 at
  1.5 / 2.5 / 3.5). Then ride the Pixel (1.26.60.4) car 2 the same way: its 3.5 is a 26.52 reading.
- OPEN (COAST-06): the camera grazes the car ahead - Saga car 2 0.1-0.3 s translucent washes at loop entries a lap
  (20c); Pixel on the 30zz timing (round 2026-10-20d, `output/device-round-2026-10-20d/pixel/notes.md`): loop 1 clear,
  car 2's loop 2 inside the rider ahead 0.4 / 1.0 / 1.3 s (as 30zz), car 3 clean, a 1-frame pale panel at 3 of 6
  hand-backs. 10303's cars are 2.25 blocks apart and the eye rides 1.12 over the seat: in a loop the car ahead's rider
  sits ~1 block from it (only the FRONT car has a posed figure: it is car 2 meeting car 1's). SIM 2026-11-06
  (`output/coast06-eye-1106/*.txt`, 10303 smooth pack 4f0b9557, `--runtime=tree`, which now swaps the coaster too): the
  ride step reports the eye's clearance to the car ahead / behind. Car 2 Pixel at property lead 3.3 (measured), 1.5, 5,
  6.6: never within 0.5 of car 1; car 3 likewise. Lead 0: within 0.2 (18 frames), as the phone, but the own body covers
  the view (93 frames, the 30zs fault the phone no longer shows). So the sim does NOT reproduce the grazing at one lead.
  Split leads (`--other-prop-lead=N`: entities no player rides; the ridden car 3.3), `olb*-c{2,3}.txt`: other 2 = as
  3.3 (0 frames within 0.3); other 1: car 2 9 frames within 0.3 (ride ticks 334-335, 402 a lap) + 27 covered frames,
  car 3 0 within 0.3 but 72 covered; other 0: car 2 54 / 93, car 3 33 / 138. The phone: car 2 loop 2 inside car 1's
  rider, loop 1 clear, car 3 clean bar a ~0.2 s pass of car 2's bodywork at loop 1's entry - so no split lead matches
  car 3 either (UNPROVEN model, not a fit). Ride ticks of a lap (`frames-olb1-c2/*-frames.json`, continuous pitch):
  drop 330-345, loop 1 ~357-392 (~10 deg/tick), loop 2 ~400-425 (~15 deg/tick, the faster). Other-lead 0, car 2: close
  at 335-336 (drop), 356-357 + 369 (loop 1, a few), 400-409 + 422-424 (loop 2, most) - the phone's shape (loop 1 close
  but solid, loop 2 inside 0.4-1.3 s); car 3 at other-lead 0 grazes empty car 2 in loop 2 (402-407), which the phone
  does not show. NEXT: measure, not fit - a Pixel probe of the drawn lead of a car AHEAD while riding the one behind
  (proplag v8 rows on two entities, one ridden; round 30zt's method), then re-run `olb*` at the measured pair and only
  then judge `animEyeBack`/`animEyeDown`. `animEyeBack` / `animEyeDown` (camera config, off by default;
  guard `test/bedrock-coaster.test.ts :: native mode animEyeDown`) shift the animation eye weighted by the blend; sim on
  lead 3.3: back 0.3 / down 0.3 / 0.5 / both 0.3 pass, back 0.5 fails `camera-on-own-seat` (-0.54). Override for a run:
  `CRAFTMATIC_SIM_COASTER_CAMERA='{"animEyeDown":0.3}' bun scripts/sim.ts <pack> --scenario=coaster-camera
  --runtime=tree --cars=2 --client=pixel [--prop-lead=N]` (~19 min a ride; 6 run in parallel fine). RULED OUT: Bedrock's near-camera
  "Player and mob dithering" (1.21.120, Mojira MCPE-227625) - a custom `entity` panel is solid at 0.35-8 blocks with the
  toggle on or off (Pixel 1.26.60.4, `output/coast06-dither-1031/pixel-v2/notes.md`), so the sim needs no fade rule.
  The panel's (and 28d's 10303 close-ups') sky-blue colour is Vibrant Visuals LIGHTING, not a pack fault (round
  2026-11-05a, `output/device-round-2026-11-05a/pixel/notes.md` "B", `metrics.txt`): the Pixel runs Vibrant Visuals
  (the Saga Fancy); a white concrete block beside the panel reads the same blue on faces out of the sun (B/R 1.51 vs
  the panel's 1.44, panel/concrete 1.06-1.17 every channel) and the panel's east face turns warm in the morning sun.
  Unexplained, minor: the turned panel's west face is 12-20 % brighter relative to the concrete. Not measured: a
  vanilla mob closer than 2.7 blocks. The probe v2 agent may have nudged an Accessibility slider (after: chat 70 %,
  text 60 %, action bar 60 %, glint 50 %; before unrecorded).
- FID-02 SMOOTH TRACK (the user 2026-10-27: "set up the pipeline to be able to yield both ldu values and create the
  smoother variant and test and send to me"): DONE OFFLINE + Pixel memory; DEFAULT ON since 2026-10-28 (the user: "Default to smooth";
  `addonSmoothTrack: true`, `_playable_ref.ts` builds at 2 LDU unless `--track-grain=0`). `trackGrainLdu` /
  `--track-grain=2` / LEGO tab "Smooth coaster track" pins every routed track mould (`isTrackPart`) at 2 LDU AFTER the
  budget plan (`planPartGrains` `pinned`; every other part as before; `pinnedExtraCuboids` in the shell's grainPlan).
  Two defects found on the way, both fixed with guards: the pin's extra cuboids took the studs' allowance (10303 lost all
  1,290 studs; 0ddec4a6) and the fine-lattice guard (6M cells) silently compiled 80566/80564 at 4 LDU while every plan
  listed them at 2 (now 12M, 4f0b9557; default packs unchanged in cuboids). A/B build `output/device-round-2026-10-27a/`
  (`packs-4f0b9557` default, `-track2` smooth, `cuboids-ab.json`, `render/compare-loop.png`): 10303 61,230 -> 87,890
  (+26,660), 10261 56,690 -> 88,949 (+32,259), 76417 58,869 -> 68,712 (+9,843), 42703 +0 (already 2 LDU). Pixel census
  (`pixel/notes.md`, two alternating pairs, 1.26.52.3): 10303 smooth +92 MB native heap / +96 MB PSS (pairs +111/+73), so
  2.7-4.2 MB per 1000 cuboids, not the bare-cube probe's 2.0-2.5; 10303 default alone +275 MB native over no packs.
  Simulator regressions: same verdicts both builds (8 tested, 0 failed). Pixel round 2026-10-28a (`output/device-round-2026-10-28a/pixel/`,
  4 alternating runs, only 10303 bound): fps with the model placed 18-21 for BOTH builds at every view, smooth - default
  -1.7..+0.3, inside run-to-run spread (no fps cost resolvable); `look-close.jpg`: the rail's outline steps a little
  less on the smooth build, otherwise identical. The phone ends bound to SMOOTH. Loop views for later rounds:
  `/tp @s 12024.5 -45 6017 facing 12024.5 -45 6011` (placed at 12000 -60 6000, 0 deg). A browser that saved settings while the box was off keeps `false` (explicit) - tick the box once.
- FID-03 (2026-10-22, FIXED d6645cdb + 880c702f): no voxel hull on lattice chunks / door leaves; remaining hulls switch at
  400 % (`LOD_LARGEST_SIZE_FACTOR`), only small vehicles keep one. Far views draw full cuboids (Pixel 28a: 10303 from
  45 blocks 19.6 fps, the same as from 6-14). Disappearance unaffected (`output/blocky-1022/loop/10303-102{1,2}-s200.txt`).
- PERF-04 DONE-DEVICE (round 28d, `output/device-round-2026-10-28d/pixel/notes.md`): frustum boxes are the 100 % box
  + 1.5 (`minecraft:scale` scales them). 10303 behind 19.6 -> 49.4 fps, sky 19.5 -> 33.2; no pop-out at 25/100/400 %.
  Left open: looking AT a model stays ~20 fps (fewer cuboids or packs only; PERF-01 keeps detail). The loose black
  cubes beside 76417's spiral rail (`shots/m2-in-c.jpg`) are the PACK's geometry, not a draw fault: `_pack_render.ts`
  draws them at 100 % and 400 % and in the 4 LDU build too (`output/cubes-76417-1029/`); the export's census reports
  40 source parts in 17 pieces floating >1 stud clear. The census now NAMES them (`orphans.floaters`, the warning lists
  the worst 5; `output/cubes-76417-1029/76417-diag.log`): all 17 are at the model's front (z -428..-850 LDU: 16x 2343,
  1004705/36752a, 67095, 79511, 87991, 1011115 - display accessories), NONE by the rail. The rail cubes escape the
  census because it joins parts by AABB and each 80566 quarter-spiral's box (274 x 98 x 274 LDU at x 380, z 38,
  y -152..-584) encloses them; geograde cannot see them either (it does not resolve 80566). FOUND 2026-10-31
  (`output/cubes-76417-1031/`, `drawn-islands.ts` = a census of the DRAWN cuboids): they are the CART's four
  wheel stacks (38799 saucer, 85861, hub cap 1011124 = LEGO 72210b, element 6336204) hung 52 LDU out on side
  brackets of a 40-wide 26021, past the car footprint, so they stayed in the shell at the cart's source pose.
  FIXED offline: `coaster-assemblies.ts` side-hung pass (CAR_SIDE_REACH_LDU 24, CAR_HUNG_GAP_LDU 8, loose minifig
  accessories allowed); A/B `members-base.txt` vs `members-new3.txt`: 76417 car 25 -> 36 members, else only two
  inert stray cars change; rebuilt pack (`build-dirty/`, a dirty-tree build, not for phones) `islands-100-fixed.txt`:
  every rail-side island gone; 5 ground-level display plates + 1 piece (r4400) remain. Committed build
  `output/device-round-2026-11-05a/packs-3128d08d/` (sha in SHA256SUMS.txt, `islands-100.txt` = the dirty build's,
  sim 0 failed, regressions 3 tested 0 failed). PIXEL ROUND 05a CONFIRMS (`output/device-round-2026-11-05a/pixel/`):
  black wheels on both sides of the cart, travelling with it (`shots/a-cart2-*.jpg`), and 28d's nine 400 % inside views
  no longer show the floating cubes (`cmp/m2in-sheet.jpg`, left 28d, right new). The cart cycles the track by itself,
  so a fixed /tp view of it misses: aim with `/execute as @e[type=<cart>,c=1] at @s run tp @p ~dx ~dy ~dz facing ~ ~ ~`.
  Round 05a's 400 % Undo was cut short by a force-stop ~1 min later: its colliders stayed in world 924 (unknown
  blocks with 76417 unbound) and were `/fill`ed to air for y -60..-29; the sweep of y -28..91 over the same 224 x 224
  found 22 more in the origin's cube (y -28..3) and 0 in the other 195, re-run 0 (`pixel-sweep/shots/fill/c24_y0.png`,
  `fill-index.txt`): world 924 is clean. Wait for a 400 % Undo to finish (top-down view clear) before leaving.
  TODO(ldd-hubcap-alias): only 1004705 (36752 wand sprue, frame unknown) is left of 76417's LDD-only ids;
  1011124 / 1011115 are 72210a / 72210b (Mecabricks-mesh frame fit), 79511 is 34316, 49972 is bl_49972. `C:/git/clego/lego_sets/IO/76417.io` is NOT authentic (our converter; no 80566). Pixel trap: `_pixel_cmd.sh` with a coordinate ending `.0`
  NPEs in `input text` and pauses the game; write `-45`. Pixel leftovers (ours, delete file by file if needed):
  `LoopCoaste(62)`/`(63)`, `GringottsW(40)`/`(41)`, `GringottsW(42)` (05a), probe `Craftmatic(21)`/`(22)` BP + `(10)`/`(11)` RP pack folders,
  `/sdcard/Download/000-*.mcaddon`.
- SCALE-04 (the user 2026-10-22: "still seeing 200% recommendation text in the placement wand ui for models
  that ship with minifig-scaled models"): the walk-through recommendation measured openings against a whole 1 x 2-block
  hole and its door leaves were `blind` whenever the space past them was smaller than a (2n)^2 room or another
  opening's passage. Now: openings and headroom against a minifig's envelope (`passageRequiredScale`, 0.75 x 1.8 at
  100 %, the doorway colliders' rule), door leaves that open onto anything first, a leaf blind only with solid wall
  behind it, the easiest entrance (not the 25th percentile) among entrance apertures, and the whole-model headroom
  median (furniture included: 60380 read 0.5 blocks) no longer raises a door-leaf step. Per-set results before the last
  two rules: `output/access-1022/after.txt` (76457 / 10326 / 41732 / 10261 now 100 %); the rebuilt packs' logs carry
  the final ones. Before: each pack's log in device-round-2026-10-22a.
- REFACTOR QUEUE (the user 2026-10-27: "identify areas for modularization / DRY / reusability").
  DONE: `compileStaticProp` + `recordCompiled` (playable-addon.ts, 1b49b2fc); pack readers in addon-preview-data.ts
  (f6f8f7e0); `compileRideProp` for coaster cars/platforms/counterweights (629f3baa; 10303/10261 rebuilt in
  `output/coaster-refactor-ab-629f3baa/` equal to `packs-4f0b9557-track2` but for the stamp; neither has a platform lift,
  that path is covered by test/bedrock-coaster only); `scriptConfig()` in sim/pack/script-config.ts
  replaces every script's CONFIG regex (21fca2c5, outputs equal to the old scripts); `ui/schem-settings-map.ts`
  `sanitizeSchemSettings` + `addonPipelineFields` (c94d4607, test-first: test/schem-settings-map.test.ts); one
  (setting, control) table drives the popover (a6ce659e, checked in Chrome); `addonSettingsFromInput` +
  `packProvenanceFields` in schem-pipeline.ts replace the one-line addon options call (985ac53e; 10303/10261 rebuilt in
  `output/pipeline-refactor-ab-985ac53e/` equal to the 629f3baa A/B but for stamp, times and `clearance.millis`). DROPPED: the `x instanceof Error ? x.message
  : String(x)` idiom (60 inline copies, 25 files) - a one-line expression, a helper would only add imports and touch the
  pipeline stamp; the ~30 `r2`/`r3` rounders differ (-0, floor) and pack bytes depend on them - not worth the risk.
  `.worktrees/refactor-compile` is merged; left in place (removing it is a recursive delete: the user's call).
- SHARED 2026-10-28: `output/craftmatic-smooth-track-2026-10-28-4f0b9557.zip` (sha256 3d98a0bf...6ee03c5; folder
  `output/share-2026-10-28-4f0b9557-track/`, PACKS.md): both builds of 10303/10261/76417/42703, same labels (install one).
  The other 22 packs: `output/craftmatic-packs-2026-10-23-880c702f.zip` (sha256 718a003b...684c73b; build
  `output/device-round-2026-10-23a/`, recommendations: minifig buildings 100 %, 10788 200, 10796 300, 10797 200, 21063
  150, 76419 200, 21061 200). OPEN: a device check that the wand shows those numbers.
- Loop camera architecture: `docs/coaster-loop-camera.md` (keep it current with any COAST-06 change).
- Wand Undo (30zx "left 10303's entities"): NOT reproduced - Undo removed everything in 30zy and 30zz on both phones;
  30zx's shot (`output/device-round-2026-10-19zx/saga/shots/u1-menu.jpg`) shows "Lighting / night vision" highlighted
  and no "Undo complete" toast: a mis-tap. Briefs now confirm the toast after every Undo.
- Still open: from car 3 a posed rider's pink hair fills the lower right (30zu Pixel); Pixel 30zz car 3 lap 2 a 2-frame
  grey slab (106.71/106.77).
- PIN-02: Saga busy median 8.6 ms with all 26 bound (30zs 8.8); `Entity::isValid` at roster.js:29 is the top self
  (14.4 %). Pinball on the Pixel: taps on the drawn zone outlines did not flip; taps lower (cabinet buttons, table
  edge) did, 0.14-0.37 s (`output/device-round-2026-10-19zu/pixel/notes.md`); pick boxes follow the reported pitch
  only (`zoneAt`). Open: probe where the Pixel's tap ray goes. Saga taps flip (0.30 s).
- VEH-19 not reproduced again (Saga 30zu: tag gone 2.6 s after dismount, view follows the player).
- PIXEL MEMORY (round 30zu, `output/device-round-2026-10-19zu/pixel/memory-census.md`): Minecraft PSS at world load,
  nothing placed: none 1.59 GB (native 0.79), 10303 1.84, three packs 2.08, 76417 1.91, all 26 4.34 GB (native 3.69,
  MemAvailable 0.98 GB, HUD 96 s). ~3.3-4.6 KB of native heap per entity CUBE (880k cubes over 26 packs; 10303 62k, 44k
  of it the shell lattice). 30zs crashed out of RAM with all 26; Saga PSS 5.0-5.15 GB, 16 Watchdog lines. Hidden faces
  are only 7.5-13.5 % (`output/device-round-2026-10-19zv/memprobe/hidden_faces.py`). Geometry probe RUN (Pixel,
  `output/device-round-2026-10-19zv/pixel/memprobe/census.md`): box-UV cubes cost 2.0-2.5 MB native heap per 1000,
  linear; 1000 small geometries +14 % over 100 big; unreferenced geometry still ~35 %; per-face UV with all six faces
  +32 %, with three -14 % - the shells hide only 0.5-0.8 faces a cube, so per-face UV would COST memory. No free cut:
  memory follows the bound packs' cube count. USER DECIDED 2026-10-20: keep today's detail (no per-pack cube
  budget); a phone short of memory binds fewer packs per world. The lossless cuts already ship (`mergeAlignedCuboids`,
  the buried-cuboid cull). Say so in every share's PACKS.md (measured: Pixel PSS 2.08 GB with three packs, out of RAM with all 26; Saga all 26 at 5.2 GB).

### Handoff (2026-10-12, main `304a0df6`+, CI green)

**Read [REQUIREMENTS.md](REQUIREMENTS.md) first**: every user request with
status, guards and device evidence (`bun scripts/requirements-ledger.ts --open`).
Rounds 30j-30m and the GPT-6 audit review are history (`git log`, the
`output/device-round-2026-10-0*/{saga,pixel}/notes.md` evidence).

**Engine upgrade MERGED (2026-10-08; plan and package briefs:
[docs/sim-engine-roadmap.md](docs/sim-engine-roadmap.md)).** What the offline
tools now check, and how:
- A - the walker (LEGO tab "Walk add-on") runs the headless simulator in a
  Worker: the pack's own scripts, touch drive/fly/ride, RP animations,
  figures live. `test/addon-walk.test.ts` "the walker's tick equals
  scripts/sim.ts's tick" pins it to the CLI.
- B - `web/src/sim/client/`: the phone's CLIENT (entity draw lag 3.5 Pixel /
  4 Saga, the camera ease, animations with roll) plus render rules (box-UV
  floor, coplanar hatching, LOD under the cull). The walker DRAWS through it
  ("camera: pixel client", button "as Saga"). `--scenario=coaster-camera`,
  `--scenario=walk-away`, `--uvfloor/--hatch/--lod`.
- C - `web/src/sim/input/`: drags routed by control scheme and seat, the
  screen-space tap pick, the Sneak TOGGLE, `--device-script` replays an adb
  round's tools, `--cost` predicts ms/tick per phone.
- D - water and boats (four boat lanes, water egress), bodies that push /
  collide, vanilla door shapes, `@minecraft/server-gametest` offline
  (`bun scripts/sim-gametest.ts <pack>`; `--replay=<device log>`),
  `--walk` (taps walk the child there), `--sizes=` (child play at any size),
  per-pack dynamic properties, real enum values.
- Post-merge fix: the auto-step now also tries the raise clipped over the box
  stretched along the move (Java's two candidates); D's head-row fix had made
  a 3/16 riser under a 1.81 ceiling a wall. The walker/reach-walk parity class
  `jump-arc-headroom` is a jump the reach walk allows but the body cannot fit
  (Bedrock's own verdict unmeasured).

**Combined run on the round-30m packs** (`output/engine-combined-1008/`,
`run.sh` there; packs `output/device-round-2026-10-08m/packs-6a8c7121/`):
- regressions 26 selected, 0 failed, 1 KNOWN-UNREPRODUCED (10797 overhang).
- vehicle course: ships 9/9; cars 4-7/9 (wall3 escaped / pit3 trapped are
  course policy); 10303 car and both 10796 cars STOP at tree + angled (also
  on 467205df, before the engine work); boats 60221/10786 CLIP through the
  pier post met at 19 deg (32/22 ticks inside); boat egress always lands in
  the water even beside a bank.
- client model: Milano chase eye jumps 2-3 blocks in one frame during
  recentre / ship controls while the script target barely moves
  (`camera-continuous`); cockpit drawn 2.25 behind the seat at 18 b/s.
- coaster camera: 10261 drawn camera 0.56 BEHIND the seat eye (Pixel) and
  0.5 AHEAD (Saga): the coaster seat frame (`bedrock-coaster.ts` `carPose`
  builds the seat +Z back; the rideable reads +Z as the nose; 0.676 = 2 x
  seat z). NEW defect, not on the device list yet.
- cost (predicted): Milano Pixel p50 10.1 / p95 19.1 ms (device cruise
  14.56); every vehicle p95 under 25 ms.
- input: 26 pass, 1 fail (41732 Door 3's tap picks Door 6).
- child play `--sizes=100,200,400 --walk`: 159 pass, 17 fail - 42639 Door 1
  and 910004 Door 3 doorway lines stopped by colliders with nothing drawn
  (200/400 %); at 400 % no reachable spot picks 41732 Door 2, 76417 Door 2,
  60380 Turnable 1; taps picking a figure (76417 Door 3 -> fig 5 at 100 %,
  910004 Drawer 1 -> fig 7); 10261 at 200 % FIGURE_RETAKE_NO_SEAT fig 2.
  Unreachable-on-foot list: `childplay.md` section `tap-target-unreachable-on-foot`.

**Round 30n (2026-10-12, `output/device-round-2026-10-12n/`, packs
`packs-53e3caf3/` stamp `5c5084e5`; notes `pixel/notes.md`, `saga/notes.md`).**
The round-30m fixes on the phones:
- PASS: Nimbus steers (Saga: forward 14 deg off the view, was 94; no double
  spin); 400 % Milano chase draws the full ship (Pixel); McLaren between walls
  lands in the gap, 60221 beside a bank lands on the grass, X-wing air
  dismount parks 0.8-1.3 from the player (Saga); boat steers round pier posts
  (Saga); 10261 200 % top east edge holds, 400 % shell drawn from 40 west
  (Pixel); 76417 Door 3 tap through figures, 42639 Door 1 walk-through at
  200 % (Pixel). Content logs: 0 errors on both.
- **FAIL - VEH-17 (Pixel):** the hold mounts the 200 % Milano only within
  12 blocks of its root (was ~3), never at the nose (16) / wingtips (36); the
  400 % one also only within 12. The hit box lifted the limit to 12, no
  further; the sim still says the nose picks (`milano-mount-reach-200-30m`
  reads OK offline - WRONG against the device; model the 12 before trusting
  it). Cause unmeasured (interact range from the root? no pick from an eye
  inside the box?). The on-screen Mount button never showed at 200 %.
- NOT MEASURED: coaster eye vs drawn seat (COAST-06) - needs a marker or the
  camera rows; on 10303's drop the seated figure's head overlaps the eye.
- Deploy lesson: the Saga's first deploy CRASHED Minecraft loading world 925
  (SIGSEGV, then SIGABRT) with the old-lattice shell folders still installed;
  `--prune-stale` fixed it. Always deploy dev mode with `--prune-stale`.

**Next (priority order):**
1. Vehicles at size (state 2026-10-15, last round 30ze `output/device-round-2026-10-15ze/`,
   packs-c9768dbf, both phones, content logs 0 errors):
   - VEH-17 boarding DONE-DEVICE: board columns (one TYPE per size,
     `<pack>_board_<pct>`), Survival reach ~3 eye-to-hit-BOX, and a sized
     rideable nudged 0.01 after its size event (`settleSized`, quirk
     `size-event-pick-needs-move`: a fresh 50 % car took 0/34 presses in
     30zd, the first tap seated 7/7 in 30ze). A door's `ixh_` group box IS
     picked at 200 % (Saga 30zd 12/12). Open: a hold as the FIRST press on a
     fresh car; fresh 75/150/300/400 %; why 30u's eye inside a 16-wide box
     was refused. Count a pack's columns with
     `bun output/device-round-2026-10-14x/tools/milano_points.ts <pack>`.
   - VEH-18 / SCALE-06 ride-on-top DONE-DEVICE (30zd: McLaren 50/25 %,
     Milano 50 %, rider drawn on the roof, hotbar 9 from the head; 100 %
     unchanged). Chase camera below 100 % DONE-DEVICE (30zf, both phones:
     car and rider framed at 25/50 % parked and at 43 mph; boom >=
     `ON_TOP_CHASE_BOOM_BLOCKS` 6 facing the rider's eye; sim
     `mclaren-chase-25-30ze`; the sim's client lag is pessimistic at short
     booms). Cosmetic, open: at speed the car sits low, its rear behind the
     hotbar. A Pixel 25 % dismount logged "native" (1.0 from the root): by
     design - `vehicleEgress` keeps the game's own set-down when it is
     already outside the (0.9-long) hull on walkable ground.
   - SCALE-06 (the user 2026-10-14: scaling is for microscale sets; REQUIREMENTS
     row has the evidence). Round 30zi on both phones (packs 885bdaad,
     `output/device-round-2026-10-15zi/{pixel,saga}/notes.md`): 21063 at 200 %
     ground -> east plate strip -> east flank -> road -> lawn ON FOOT (Pixel,
     ~12 legs, trees on the road block twice); 300 % only 10.3 up, road 0/9;
     courtyard 0/14 both sizes (drawn doors). 21061: wand text "No entrance at
     any size", 300 % plate 6/6 sides stepped up, 200 % south plaza 2/2.
     76419: 300 % north edge 2/2, shore climb 5.6 (200 %) / 10 (300 %) blocks,
     200 % entrances 0/4 (the wand's "1/3 clear it" one not found), 300 %
     15 fps under the viaduct (30zg 25; memory near full), west half drawn as
     hull at 22-35 blocks. REGRESSION found: 76419's boathouse slip at 200 %
     walled 3 blocks high by the SIDE of a fine tread run along the south plate
     row (fine runs, 863361f7). FIXED offline (`git log --grep="cross pass"`): the CROSS PASS
     (`crossPass`, after the lane pass) reverts a fine run whose side shortens a
     straight walk in from the ground, unless the form-grid walk loses a surface
     without it; guard test/bedrock-collider-treads.test.ts "a fine run along a
     plate row". Offline: `bun scripts/_walk_line.ts <76419 pack> --x=7.5,8.5,9.5
     --from=35.5 --to=18 --size=200` reaches the shore (885bdaad pack: stops at
     28.3); grid reach unchanged on 76419/21063/21061 (scratch
     `reach_shipped.ts`, packs `output/scale06-1015/boathouse/pack-cross8/`).
     The first cross pass (d70923aa, round 30zj packs `output/device-round-2026-10-15zj/`
     - SUPERSEDED, never deployed) also took 21063's east-flank run at 200 % (the
     30zi lawn route stopped 3.7 blocks up instead of 8.1); the GATEWAY rule keeps
     a run that is the first way to >= 3 surfaces per tread (flank 115, kept;
     boathouse 8, reverted). Offline check of any change here, all three must hold:
     `bun scripts/_walk_line.ts <76419> --x=7.5,8.5,9.5 --from=35.5 --to=18 --size=200`
     (x 8.5/9.5 REACHED 17.9), `<21063> --x=20.9,20.5,20.3 --from=30.45 --to=13
     --y=0.62 --size=200` (20.5/20.3 reach 13.3, highest 8.13), `<76419> --x=31.5
     --from=60 --to=20 --size=300` (highest 7.25). ROUND 30zk PASSED on both phones (2026-10-16:
     Saga boathouse 4/4, no regressions; Pixel lawn route 1/2 on foot, 300 % unchanged;
     `output/device-round-2026-10-15zk/{saga,pixel}/notes.md`, recorded in REQUIREMENTS).
     PER-SIZE CARVE, MERGED into main (3641d43c, 59cf0d37; branch `scale06-carve` f1a3a130;
     `web/src/engine/collider-carve.ts`, test/collider-carve.test.ts): at 300/400 % only (`CARVE_SIZES`; at
     200 % it re-planned every device route away) every laid block is cut to the drawn part boxes (never
     adds; planner-laid cells and ground plates kept), planned under the treads and applied by the runtime.
     SAGA ROUND 30zl PASSED (`output/device-round-2026-10-16zl/saga/notes.md`): 76419 300 % x 9992.5/9993.5
     14.88/12.88 up (30zk 6.69), 21061 300 % N/S 9.06/8.00 (30zk 2.75/2.33), the predicted losses (invisible
     floors over nothing drawn) as predicted, 200 % boathouse 2/2 = 30zk; placement 300 % ~11 s, 400 % ~17.7 s;
     fps 90.7 at 300 %, 31-34 at the 400 % south edge; 0 errors. NEW in 30zl: one `[Scripting][warning]-
     [Watchdog] High memory usage detected` per world load (scripts 7.8 -> 37 MB over 25 packs, every turn
     shipped whole). FIX f1a3a130 (`sizeCarveAt` / `encodeTurnedCarve`): turn 0 ships whole, turns 90/180/270
     as edits against turn 0 turned (`CARVE_UNSET` = turn 0 carves the block, this turn does not); packs built
     before read as shipped. Round 30zm packs (`output/device-round-2026-10-16zm/packs-f1a3a130`) decode
     IDENTICALLY to 30zl at every size and turn (`bun output/scale06-1016/carve2/tools/carve_equal.ts <30zl
     packs> <30zm packs>` from `.worktrees/carve`: ALL EQUAL, 25/25, `output/device-round-2026-10-16zm/carve_equal.txt`), colliders JSON 2-3.5x
     smaller, all 25 packs' scripts 40.3 -> 19.0 MB (still above 30zk's, so the warning may persist). Sim 150/0, regressions 38/0 (2
     known-unreproduced, = 30zl; `sim.txt`, `regr.txt` there). SAGA 30zm PASSED (`output/device-round-2026-10-16zm/saga/notes.md`): 0 watchdog lines over
     three loads (30zl: 1 per load), 0 errors; 76419 300 % r0 2068 steps ~11 s, x 9992.5 14.88 up (= 30zl),
     r90 (first device decode of turned edits) 1766 steps ~11.3 s, model whole, walkable onto the plate;
     400 % 3463 steps ~17.5 s; 21061 300 % 1312 steps ~12.0 s, 9.06 up (= 30zl); PSS 5.17-5.23 GB (= 30zl).
     PIXEL 30zm (`output/device-round-2026-10-16zm/pixel/notes.md`; walks on AUTO-JUMP only, adb cannot hold
     Forward + Jump): 21063 200 % lawn route 1/1 (= 30zk); 300 % lane 31.5 9.38, north 10.50, east 4.75, SW 0.94,
     400 % lane 31.5 0 up (stops at the south edge, z 95.30) - each within 0.4 of `_walk_line.ts --jump=auto`
     (`pixel/offline-auto.txt`; the brief's numbers were `--jump=blocked`: east 9.0, 400 % 3.76); lane 30.5 6.25
     (auto 7.5 then a fall, 1.25 under). Placement 300 % ~10 s, 400 % ~16 s, 400 % fps 60, 0 errors; the watchdog
     'High memory usage' line came 3 times DURING the 300/400 % placements (none at load; Saga 30zm: none).
     PIXEL 30zn PASSED the fix (packs 1f1fb9f7 from main, `output/device-round-2026-10-17zn/pixel/notes.md`; the
     auto-jump tread hops, `git log --grep="hops auto-jump climbs"`): 21063 400 % lane 31.5 now climbs onto the south
     edge, 0 -> 4 up (HUD log `shots/_h1-hud.jpg`: y -60 -> -56 over z 6097-6092, 2/2), 300 % lanes 9.38 / 6.25 / 10.50
     = 30zm, 0 errors, fps 60, placement 300 % ~10 s / 400 % ~15.5 s, 3 watchdog lines during placement (= 30zm).
     OPEN (sim quirk): past the edge the device drops to 1.25 and STOPS at z 6090.30 (2/2); offline auto-jump climbs on
     to 3.06 at z 88.3. Geometry at x 31-32 (`output/figsweep-1017/column_at.ts <pack> 31 86 92 400`): z 90 floor 1.25;
     z 89 a box 1.25-2.0 over z 89.0-89.5 and a slab 2.0-2.125 over the whole cell. The sim's Java `autoJumpWanted`
     (probe at feet + 0.51) meets the 1.25-2.0 box half a block on and jumps; the device's first contact is the
     chest-height slab and it does not jump. Recorded in quirk `auto-jump` (evidence + gap; NOT modelled: one point does
     not say which rule Bedrock applies). PROBE: `bun scripts/_autojump_course.ts` prints a 9-lane course of
     collider forms (overhang depth 0-1, lip height 0.5-0.75, a 30zn replica) as chat commands plus the sim's verdict
     per lane. PIXEL 30zo (`output/device-round-2026-10-18zo/pixel/notes.md`, 2/2 per lane): Java's rule matched 6/9;
     Bedrock's lookahead is from the FEET, not past the move: 9/9, MERGED 2026-10-18 (88e51ab5, CI green; course + device verdicts `web/src/sim/quirks/autojump-course.ts`, guard
     `test/auto-jump.test.ts :: the Pixel 30zo course`). `_walk_line --jump=auto` with it: 300 % lane 30.5 = the
     device (6.25 at z 33.30, was a 3-block fall); 400 % lane 31.5 ends z 89.30 at 2.13 (device z 90.30 at 1.25:
     a walk-off landing one column short, not auto-jump; `output/scale06-1018/autojump-variant-lines.txt`). The lane
     pass (`bedrock-placement-pack.ts` lane walk) walks with this rule, so packs change: the 24-set rebuild vs 30zn
     (`output/scale06-1018/aj-all.txt`) changed treads + placement.js in 17 sets (10261 lane-pass runs 774 -> 741 at
     300 %, 918 -> 877 at 400 %), yet every device-proven SCALE-06 line walks IDENTICALLY on old and new packs
     (`aj-lines.txt`); full suite 3331/0 (`fulltest-aj.txt`); sim 144/0, regressions 38/0 (2 known-unreproduced =
     30zn; `aj-sim.txt` / `aj-regr.txt`, the nimbus fixture built into `aj-all` too). 10261 at 200 % lost 6 lane-pass
     treads (`_tread_run_diff.py`), one ON the lift lane (x 36, z 5 -> 6, 8.25 up). Offline lift lane z+4.6 climbs to
     43.5 and holds at the edge, but lane z+5.0 stops at x 17.7 (4.6 up) on BOTH aj-all and 30zn packs, where Pixel
     30m climbed it. PIXEL 30zp (aj-all packs, `output/device-round-2026-10-18zp/pixel/notes.md`) = offline on all
     three: lane z+4.6 climbs to 43.5 and holds at x+79.7; top south-east holds 2/2; lane z+5.0 stops at x+17.7 ~4 up
     2/2 (HUD log `shots/_liftB1-hud.jpg`); placement ~30 s, 0 errors, 0 watchdog lines. OPEN (minor): lane z+5.0 was
     lost between 30m and 30zn (NOT by this change: the 30zn pack stops there offline too); find which pack with
     `_tread_run_diff.py` on the round packs if a second lift lane matters. NOTE the pack's 1-block z0 margin: at 200 %
     the model corner is pin + (0, 0, 2), so 30m's pin-relative spots move +2 in z. Then decide whether the planner should avoid such an overhang over a tread's approach.
     The probe's walls turned the grass under them to dirt; the tester restored it (`fill ... grass_block replace dirt`).
     TODO: no unit test for the cross-pass swap itself (the flank case); `output/scale06-1017/soft-kept/` is its check.
     OPEN: the watchdog line at 300/400 % placement on the Pixel (memory during re-laying).
     OPEN (test time): test/interactive-passability.test.ts '76417: every doorway' times out at 600 s on
     main, alone, quiet machine (skipped on CI: needs the corpus). Profile (`output/figsweep-1017/prof/`,
     scratch `time76417.ts`): export 1065 of 1074 s; tread planning ~90 %: guardPass `settle`/`fine` 333 s
     (batch-then-halves re-walks), crossPass ~350 s, `walkScaledColliders` 31 % total with native Set.has
     12.8 % and `surfaces`/`column` 22 %. Ideas: a reused typed visited bitmap; fewer settle re-walks.
     Not only the machine: on 2026-10-17 evening (21063 built in 85 s, normal) it still failed at 608 s inside
     the full suite (`output/scale06-1017/branch-test.log`); the same day's slow morning build took 946 s
     against 639 s in round 30zm. The test needs a longer limit or a faster planner. EXPORT TIME grew 3-10x over
     SCALE-06 (round build logs: 76417 ~60 s before round 30zh -> 212 (fine runs) -> 612-743 (cross pass, 30zj/k);
     10261 ~500 -> 1211 s (carve, 30zl); 10303 ~160 -> 590). MERGED 2026-10-18 (branch `scale06-walk-perf`: a bitmap
     visited set + allocation-free walk steps, grids over the same cells share their column builds (`SharedColumn`;
     `planSizeCarve` hands its grid a carve snapshot), dense column array). All 24 sets ship BP scripts/data
     byte-identical to round 30zn bar diagnostics (`output/scale06-1017/ab-all.txt`, `perf-ab.sh`,
     `pack_json_equal.py`). Build s, 30zn log -> merged: 76417 1087 -> 816, 10326 254 -> 202, 76457 212 -> 173,
     42639 211 -> 172, 21063 105 -> 91, 10303 835 -> 836 (untouched: its time is elsewhere), 10261 1852 (no 30zn
     figure). 10303 PROFILED (`output/scale06-1018/prof10303/`, walk counts `stats10303/run.log`): verify
     walks 4798 / 133 s (the last required key is found at 96 % of a walk, so early exit on success is useless),
     guardPass `settle` `fine()` 2 x 3342 walks / ~182 s, crossPass + latePass tens of s each. TRIED, NOT MERGED
     (branch `scale06-perf2`, 0531bbc2): stopping a guard `fine()` walk once it stands on a laid guard top gives the
     same packs but no gain - 10303 quiet, back to back: main 802 s, perf2 803 s (`output/scale06-1018/time10303/
     times.txt`); the settle walks that cost are the ones that pass. Don't retry. Further: fewer rebuild+walk rounds in `crossPass` (`withEveryRun` after each
     revert), fewer slow-path verifies. `.worktrees/carve` holds TEMPORARY uncommitted walk-count instrumentation
     (`CM_WALK_STATS`): never commit it. A clego Claude session's pwsh
     held one core the whole time (not this repo's; left alone).
     Evaluation tools: `output/scale06-1016/carve2/tools/` (`eval.sh <packs>`, `pack_diff.py`, `carve_stats.ts`).
     Also: 21061 run 4 climbs a 0.6x0.5 tree part; the jump-rule
     runs are not cross-judged (TODO cross-pass-main);
     design question: interiors whose doors are only drawn (21061 nave, 21063
     Palas). SEAT-05: coaster air dismount floats on the Pixel (lift top, loop:
     no damage); one float applied to a player standing on 10303's run-out.
   - Phones, 30zi: the Pixel runs Minecraft 26.52 and world 924 now asks "Load
     experimental world?" (choose Load anyway; cause unchecked). The Saga's
     Play list shows the Pixel's LAN world 924 FIRST while a Pixel round runs:
     open 925 by its own tile, never "the first tile" (the Saga agent's
     flushlog.sh joined the Pixel's world for ~50 s, 20:41).
   - Device-tool lesson (Saga 30ze): the old two-finger `stickjump.sh` never
     delivers Jump (telemetry `jump:false`); use
     `output/device-round-2026-10-15ze/saga/tools/jumpstick.sh` (Jump first,
     then the stick). The Milano at 50 % DOES descend on Back + Jump.
   - 10261 "Ride the coaster" shows only with the crosshair ON a car; after a
     dismount it came back every ~30 s (Pixel 30zd) - 30t not reproduced.
   - Re-placing a set does NOT remove its earlier placement: undo with the wand.
   - Source rows (user report 2026-10-13, repaired 10-14, clego pushed):
     120 files held (no-improvement/unsure) and 22 forward rows that tested
     mixed (92280: 271 better / 60 worse) need a frozen-baseline rerun
     (`output/dbix-rows-1013/ab-forward/`); 42670 dolls sunk 36/20 LDU;
     42639's white stair bits float left (pre-existing); 76417's 0.23-0.8
     block gap over the grass is set by figures or the display line at y 0
     (unmeasured which); 95345 pitchfork row kept (forks poke through floors).
   - Also open: 10797's blue cluster + brown oval on the grass N of its wall
     (Saga 30t e06, unchecked vs source); device leftovers
     `/data/local/tmp/craftmatic-deploy-*` (Saga, two folders) and the 30r
     pack backups. User shots:
     `C:/Users/wills/Downloads/*-{slide,floating,tree,lolipop}*.png`.
   - Round recipe: copy `output/device-round-2026-10-15zf/build.sh` into a
     new round dir (sed the dir name + line 2), commit first, ~23 min; then
     `bun scripts/sim.ts <packs>`, `--scenario=regressions --new=<packs>`,
     `bun scripts/_seat_scale_check.ts <packs> --all`; briefs as in 30ze
     (adb through subagents, Survival, fresh placements).
2. COAST-06: 10261 eye MEASURED on the seat (Pixel 30n, -0.09..+0.14); 10303 and the Saga lag still unmeasured (marker on the seat,
   `camprobe` recipe) on a 10261 ride.
3. Offline leftovers: `TODO(car-oblique-kerb)`, Milano chase ease jump,
   910004 figure 7 stands up from a borrowed seat into a 0.5-block gap (offline figures GameTest; 76417's
   6/11 were the test reading 1/16 floor forms as cubes, fixed 2026-10-17; sweep `output/figsweep-1017/all2/`), `TODO(nimbus-chase-residual)`,
   `TODO(nimbus-cockpit)`, `TODO(hit-test-footprint)`, `TODO(sweep-wide-spacing)`,
   `TODO(passage-geometry)` (910004 Doors 3/5).

**Phones.** Deploy with
`python -u scripts/_pixel_dev_deploy.py <world> <packs> --exclusive --prune-stale` (Saga
world 925, Pixel world 924; since 2026-10-11 the LAN is 192.168.0.x: Pixel
`192.168.0.216:5555` (world 924 = `k4zNj8w+V6w=`, not rooted). TWO Sagas
answer: `192.168.0.202` is serial O1N1XT172300325, NOT rooted, NO Minecraft -
not the test phone. The test Saga is serial O1N1XT412200373 at
`192.168.0.86` (rooted, world 925 = `q-TUD3f7W6M=`), reachable over its mDNS
serial `adb-O1N1XT412200373-SAllXE._adb-tls-connect._tcp` (no :5555 listener,
2026-10-11 preflight). Never stop/start it.

**Still open from earlier:**
- # TODO(cull): the 300/400 % draw ceiling is unmeasured.
- # TODO(sim-regression): the 10797 overhang route does not reproduce the
  old fall offline (KNOWN-UNREPRODUCED); do not tune the cadence to force it.
- # TODO(facet-integration): not justified (10303 saves 4 of 156,242 cubes).
- # TODO(handback-ease): the coaster hand-back blend draws the camera ~1.3
  ticks behind the seat for ~6 frames (package B).
- 11 hull-leaving cockpit eyes not re-audited for `AHEAD_CABIN`.
- Seat exits at 300-400 % can land up to 12 blocks out; native set-down at
  those sizes unmeasured.
- Shell migration is automatic for whole-model placements; a model whose
  SOURCE changed between packs lands its chunks off its old colliders.
- Leftover worktree checkouts (`scratchpad/base-467205df`, `.claude/worktrees/agent-*`)
  are recursive deletes: the user removes them.


| surface | command | URL |
|---|---|---|
| Web app (LEGO tab, viewer, **Walk add-on**) | `bun dev:web --host` | http://localhost:4000 |
| Operator console (every runnable operation) | `bun run console` | http://localhost:4600 |

A killed background server does NOT free its port (children re-parent):
PowerShell: `netstat -ano | Select-String ':(4000|4600)'`, kill only an owned PID
before restarting. Neither surface proves Bedrock rendering, culling, form
text or ride physics — those stay on the device.

Gates before any pack round: `bun run typecheck`, `bun run typecheck:web`,
`bun run test`, `python scripts/_mcaddon_check.py <pack>`,
`bun scripts/_favorites_export_sweep.ts --out output/<new dir>`,
`bun scripts/_ix_passability.ts <dir>/*.mcaddon --sizes=100,150,200,300,400 --rotations=0,90`
(0 FAIL). Build packs ONE AT A TIME from a COMMITTED tree with the round's
labels (the uuid follows the label; recipe `output/device-round-2026-09-26d/build.sh`
in the main checkout, 19 sets; the 14 round labels are in
`output/device-round-2026-09-26b/new-manifests.txt`, the Gabby five use `Name (set-1)`;
the creator pack is `bun scripts/_minifig_ref.ts <out> --creator=starter "--label=Minifig Creator"`).

## Spaceship controls, never stuck, free look (2026-09-30, worktree `agent-aa3c86aa63d783781`)

User: "Flight u/x and controls needs to be more like spaceship less like
flight simulator - it's too easy to get fully stuck in place by hills /
blocks and there should be a way to go straight up or backwards for milano
and x wing and other ships - and all vehicles should allow you to move the
camera around instead of locking you in place. If you stop moving camera it
should semi gradually automatically turn to point in the direction of travel
(forward) while moving." Design and numbers: physics spec §4.6 ("Ship",
"Never stuck", "Free look") and §9; add-on guide "Spaceship controls, never
stuck, free look"; sim doc "The vehicle course".

Clean packs `354cb7b2` now exercise the course and simulated controls for
42172, 7140 and 76286, with zero clipping violations. Both ships clear 8/8
obstacles; the car clears 6/8, stops and escapes the tall wall, and remains
trapped in the three-block pit (the existing course policy allows that).
The device checklist below remains separate evidence; simulation does not
settle touch input, native free look or actual device cost.

### Device checklist (one round, Pixel or Saga; world with the round's packs bound `--exclusive`)

Turn telemetry on first: `/scriptevent craftmatic:vehicle_telemetry fast`
(content log: `CMVT` = vehicle state with `how` = the collision response,
`CMCAM` = free look). Record the screen.

1. **7140 X-wing, at rest on the ground**: hold Jump - it goes STRAIGHT UP,
   no roll forward (HUD `FLY ... [UP]`); let go - it hovers, no sinking.
2. Stick forward - flies forward level; let go - stops within ~1.5 s and
   hovers; stick back - flies straight BACKWARDS (`[BACK]`).
3. Stick right with nothing else - turns on the spot (the right way).
4. Pull the stick back AND hold Jump - straight DOWN to the ground.
5. Drag the screen down (look at the ground) then tap/hold Jump - DOWN;
   drag back level, Jump - UP. (Assumed: the drag reaches the script.)
6. Fly at a hill or a building wall with the stick forward only - it lifts
   itself over (`[LIFTING OVER]`), never stops dead, never goes inside.
7. Fly with a wingtip into a tree - it steps round it.
8. Sneak off in the air - the ship floats down and parks on the ground;
   the player gets slow falling only from the Nimbus (not changed here).
9. **76286 Milano**: 1-4 again (the long, wide ship).
10. **42172 car**: drive into a two-block kerb / out of a two-block hole -
    it scrambles up (`[CLIMBING]`); drive into a tall wall - it stops
    (`[BLOCKED: TURN OR BACK UP]`); stopped, stick left/right - it turns on
    the spot; brush a wall at a shallow angle - it slides along.
11. **Free look, every vehicle (42172, 7140, 10797's car, 60221's yacht)**:
    at rest drag the screen sideways - the camera orbits the vehicle; let
    go - it STAYS. Drive - about a second later it swings back behind the
    nose (~2 s). Drag while driving - it follows the finger, no fight.
    **Watch the vehicle itself while dragging at rest: it must not twitch or
    turn** (CMVT `yaw` constant). If it does, note it: the engine turns a
    zero-speed vehicle toward the rider's look (quirk `rider-free-look`,
    point 2 of the add-on guide's "Assumed") - fallback: seat lock back to 0.
12. Hotbar slot 9 (cockpit view): drag to look round, drive - the view's
    yaw eases back to the front; slot 1 - the chase camera is behind the
    nose again.
13. **Regression**: Nimbus summon / fly / back + Jump / look down + Jump
    unchanged; 10261 coaster camera unchanged; hop a ship into 10261's train
    (the ship hovers where left).

Record per point: pass/fail, the CMVT/CMCAM lines around it, a clip.

### Open after this round
- # TODO(free-look): the three assumed facts (quirk `rider-free-look`); the
  checklist's 5, 11, 12 settle them.
- # TODO(colliders): the scripted runtime reads only the base collider's
  `lo`/`hi`; the 42 trimmed forms read as full blocks (physics spec §11).
- # TODO(sim-boat-course): a water lane for boats in the vehicle course.
- Ship speeds (`FLIGHT.MAX_SPEED` 18, climb 8) are a judgement for a child;
  tune on the device.

## Phones

- **Check-out rule (the user, 2026-12-02):** every Saga, the Pixel 8 Pro and the Note 10 5G may be `adb connect`ed and
  used by any agent while it holds the phone's check-out in `/sdcard/agent-sharing.md` ON the phone:
  `bash ~/.claude/skills/android-test-devices/device-share.sh status|out|in -s <serial> ...` (3 = held by another
  agent: stop; 4 = stale: ask the user). Check in whatever happens. The local `.phone-lock`/`.saga-lock` stay too.
  Saga O1N1XT172301887 answered at `192.168.0.144:5555` (the user's connect, 2026-12-02).
- **Distilled for any project (2026-11-06):** global skills `android-test-devices` (who may be touched, hard
  rules, adb recipes) and `bedrock-addon-modding` (engine facts, test ladder, `quirks-reference.md` generated
  from `web/src/sim/quirks/registry.ts` - regenerate after adding quirks:
  `bun ~/.claude/skills/bedrock-addon-modding/dump-quirks.ts ~/.claude/skills/bedrock-addon-modding/quirks-reference.md`).
- **This PC tests too:** Bedrock Dedicated Server 1.26.63.1 at `C:/git/bds/1.26.63.1/` (port 19150, world
  `cmtest`, Beta APIs on, content log to console; a probe proved script warns/exceptions with file:line and entity
  property errors print there). Real engine for everything server-side - the natural check of the sim's API
  fidelity (run a round pack on BDS beside `sim.ts`). Minecraft for Windows 1.26.62 is the USER's (they play here):
  never close it or touch their worlds.
- **Pixel 8 Pro** (`adb devices -l`; mDNS serial `adb-39141FDJG007G5-XqgZN1._adb-tls-connect._tcp`,
  lock `C:/git/craftmatic/output/.phone-lock`), Minecraft 1.26.60.4 (Vibrant Visuals), not rooted:
  world **924** (QA, import mode), **cmgametest** (GameTest; runner
  `output/gametest-0926/_gt_device_run.py <set>…` in the polish worktree).
- **Test Saga** `O1N1XT412200373` (rooted, lock `C:/git/craftmatic/output/.saga-lock`; NOT attached 2026-11-06,
  was `192.168.1.243:5555` on the old network), Minecraft 1.26.52.3: world **925** (root dev mode). The user's own
  Saga `O1N1XT172300325` / `192.168.0.202`: never touch. Unknown Saga `O1N1XT172301887` / `192.168.0.144`: ask first. **NEVER `stop`/`start`,
  `setprop ctl.restart` or any framework restart; no reboot; no clearing app
  data** (either phone). Taps: 90 ms swipes `input swipe x y x y 90` worked
  for every button and the crosshair (2026-09-29; 300 ms also works). Chat:
  `scripts/_saga_chat.sh` (clear and per-character typing; testing guide
  "Saga input"). Two-finger input (Back+Jump) via root `sendevent` on
  `/dev/input/event4` (protocol B; ROTATION_270: panel x = landscape y,
  panel y = 2400 − landscape x). The wand's second use may not open its
  menu: switch hotbar slot away and back. Place shows a confirm form (green
  button at raw 1197,960). No flight in 925: a `/tp` into the air falls; use
  a glass platform for top-down shots. The content log gets ~10 verbose
  `No sound found ... 'fly'` lines/min per hovering flyer (defect 5 above).
  `/tp @s ~ ~ ~` DISMOUNTS (probe position after dismounting). `tp ...
  facing` computes from the FEET: aim the crosshair at height h with
  `facing ~ ~(h-1.62) ~` after `execute at` the entity. The wand's "Place
  now" button is green only while hovered and its y follows the form text
  (raw 504/707/960): find the first button under the text
  (`29c/saga/tools/findbtn.py`). `input keyevent 4` after Enter opens the
  pause menu. The touch "Mount" button moves; `/ride @s start_riding
  <entity> teleport_rider` is the reliable mount. toybox `find` has no
  `-delete`: `find <dir> -type f -exec rm {} \;` then `-depth -type d -exec
  rmdir {} \;`; deploy backup dirs are root-owned (`su -c`).
- Deploy: `python -u scripts/_pixel_dev_deploy.py <world> <packs…> [--serial S]
  [--exclusive] [--prune-stale]`. `--exclusive` only with the FULL round
  list. `--prune-stale` (dev mode, i.e. the Saga) lists the files a replaced
  dev folder holds that the new build does not ship into the backup dir, then
  `rm`s each one and `rmdir`s emptied dirs — never recursive.
- Content log: it is written in 4 KB blocks, so the LAST world load's tail is
  still in the game's buffer when you read it at the Play screen (both phones'
  logs ended mid-line at 73,728 bytes, 2026-09-26). Open and close the world
  once more, then read: the load before is then complete on disk.
- Phone clean-up history: `output/phone-cleanup-0926/` in the polish worktree.
  Left on purpose: the Pixel's `screen-2026*.mp4` (may be the user's), web-app
  downloads, `Download/craftmatic-pack-backup-0924/`, older imported pack
  folders under `behavior_packs` (adb cannot delete there without root).
  Round 26d deleted its own 20 `000-*.mcaddon` imports on the Pixel and its
  own Saga staging dir (10,317 files, file by file). 9 other
  `/data/local/tmp/craftmatic-deploy-2026092[6]-17*..19*` dirs from the
  wand, dolls, vehicle-seat and Gabby agents remain on the Saga.
- Saga world 925 still holds three 42703 interactive entities (lid 1, doors
  1-2) from an earlier session (not touched in 26d). The creator-wand draft:
  `/kill @e[type=craftmatic:minifig_minifig]` and `…minifig_preview` found
  no target once the creator pack was bound again (its load sweep removes
  drafts), so it is gone or in an unloaded chunk.

## Sources round (2026-09-27)

New releases and missing parts are DONE and published (clego `6e075c84`,
`c636ea03`, `b82659bb`; craftmatic `fe46a79e`): 8 new sets indexed (40900 DBIX;
30730 30733 30736 40777 6565181 910061 952502 Mecabricks fan files), 14
DbixConvV3 doll/City files repaired (53117 fire-helmet hair -> Studio
`bl_53117pb02`, 69938 beekeeper hat printed `p01`/`p02`, doll headgear seated
on the stud, dropped parts carried). R2 + prod read back by sha256, index
`be4a63123f87`. Reports: clego `discovery/new_releases_2026-09-27.md`,
`discovery/missing_parts_2026-09-27.md`. Open from them:
- [ ] 208 sourceless 2026 sets have no digital model on any channel checked
  (promos, magazine gifts, polybags, books, Duplo...); re-run
  `python discovery/refresh_local.py --check` weekly. clego `sets.csv` is 220
  rows behind Rebrickable (not refreshed).
- [ ] `MecabricksLDR/71052-3.ldr` (BIONICLE Cosplayer, Series 29) is on disk
  but NOT indexed: the index keys a set by the stem before `-`, so it would
  stand for the whole series. Needs a per-figure key scheme.
- [ ] Mecabricks downloads use `POST /api/workshop/model/load`, which their
  robots.txt disallows (same endpoint as every earlier harvest). Decide.
- [ ] Still no geometry (no mould found after Studio release + early-access,
  `ldraw_ref`, today's `ldrawunf.zip`, library.ldraw.org, Mecabricks CDN,
  Rebrickable, Brickset): Gabby cats 65213, 102297, 3862, 5690-5692, 7415,
  107527; doll hair 79989 (alt design 106161), 35620 (12 sets); 65224
  (stand-in 69969); 102722/5607 (Ursula), 7872/7842 (doll neckwear), 6330
  (plush pillow, 10 sets). Torso prints not surveyed this round.
- [ ] Corpus-wide: 182 ids (>=1,576 placements, 380 sets) dropped by published
  DBIX files now resolve: `dbix_doll_patch.py --carry` or regenerate. 28 ids
  (269 placements) have a Studio identity row to an existing `bl_*` file
  (49663, 69971, 5990, 5326...) - each needs a frame check before mapping.
- [ ] In-app `.lxf` path has no headgear-seating or beekeeper-colour rule
  (`TODO(doll-headgear)` in `gen-ldd-part-map.py`; `lxf-parser.ts`).

## Round 2026-09-30i (`fd91cf23`) - door tap from inside a collider, tilted colliders

**Sent** (zip, not deployed yet): `output/device-round-2026-09-30i/craftmatic-packs-fd91cf23.zip`
(sha256 c45d6b95787b25b9701949b9fa085683ef5f5cc8aef090d195b1b388f46d2a47;
23 packs, labels as 30h; `check.txt` 23/23 OK, uuids = 30h, parts = 30h).
Sim: regressions all OK + gabby-car-overhang not reproduced; hop passes.
Saga round DONE 2026-09-30 21:41-22:47 (`output/device-round-2026-09-30i/saga/_notes.txt`;
content log 0 errors / 0 FIGURE_RETAKE / 0 fly / 0 overridden): 10326 corridor
head clear to z 5382.30 (x 5385.0) / 5382.05 (x 5385.6) as predicted (30h
5383.05); Door 3 taps open from 2.0 and 1.5 blocks, walk in/out by stick;
76417 Doors 2/3 walk through, no invisible walls.
- [ ] 76417 Gate 1 (invisible floor over a 17-block drop, shell bone `r321`):
  FIXED OFFLINE (`f164960e` yaw rule + `5ee3a3d6` drop guards + `93b8a099` sim
  tap fix; docs/bedrock-interactivity.md "Yaw-turned parts" and "A doorway over
  a drop"). The gate is a barred gate in the bank's outer wall with NOTHING
  drawn outside it at any height, so it now opens onto an invisible guard
  (1.5 blocks) and leads nowhere (harness: Gate 1 SEALED at 100 %, an alcove
  at 200 %). Sim regression `gate1-invisible-floor-76417`: old REPRODUCED, new
  OK (14 OK + overhang not reproduced). Packs (round sources + labels, 9/9
  `_mcaddon_check` OK): `.claude/worktrees/agent-aade32afa991bc8e0/output/yaw-colliders-0930/packs-93b8a099/`
  (76417 sha256 9d3d79ee29b07def...). Device-only: open Gate 1 and walk at
  it by stick - expect to stop in the doorway, no fall; does a child read
  it as broken? Doors 2/3 and the new Door 1 (SEALED -> OK) walked through.
- [ ] 10261 at 200 %: a climb route DOES exist offline (round pack, and the
  new pack): from the west ground onto the base at corner + (6, 1-2, 24),
  east to x 14, south along x 14.1 from z 22 to z 8 (top 1.5 -> 4.0), then
  east UP THE LIFT HILL along z 5.6 from x 15.6 (4.0) to x 53.5 (32.6 at
  200 %; corner 5380,-60,5380 -> world 5395.6..5433.5, y -56..-27.4,
  z 5385.6). The device tried the front edge at x 5430-5448, not the foot.
  Before `1a21dd38` the same route went on to the top (68.9, 42.0, 6.1); the
  exact tilted track now has ONE riser of 1.375 at x 53.5 -> 54.0 (0.69 at
  100 %, z 4.5-6.5) that the scaled tread planner leaves unrestored
  (`no-run`). `TODO(tilted-colliders)`: restore it (100 % and 150 % reach the
  top). Probe: `output/yaw-colliders-0930/reach-levels.ts <pack> --size=200`,
  `reach-path.ts <pack> --to=51,5,32 --size=200`.
- Saga incident: after Save & Quit the screen froze on "Loading..." > 5 min
  (world saved); `am force-stop` + relaunch recovered it, bindings intact.
- World 925 holds a marked 10261 seat ("Add seat here (1/12)") from an
  earlier session.

## Round 2026-09-30h (`59fb347c`) - museum back doors, cockpit fallback

**Sent** (zip, not deployed yet): `output/device-round-2026-09-30h/craftmatic-packs-59fb347c.zip`
(sha256 6c90f4f32c47d63f6f4b639fe701549af2f28d98f0923df52fe353adcb3c8088;
23 packs, labels as 30g; `check.txt` 23/23 OK, uuids = 30g; parts = 30g
except 10326 (doors 1-3 drop the pediment parts they had absorbed, shell +6,
door 6 +1 - the 60616a fix)). Sim: regressions 13 OK + gabby-car-overhang
not reproduced; hop passes.
Saga round DONE 2026-09-30 (`output/device-round-2026-09-30h/saga/_notes.txt`;
content log 0 errors / 0 FIGURE_RETAKE / 0 fly / 0 overridden): 10326 Door 1
at the ground in its arch, no stair, tap opens, stick walk in/out, knobs on
the leaves; 76286 cockpit FIXED (eye over the hull, horizon across the middle;
a dark fin covers the top ~20 %); 42639 FIXED (door top under the horizon, at
31 mph too); 60380 / 42172 / 7140 / 60221 unchanged; 10365 helm eye OK. Only
76286 took the high fallback in this round (no ship did).
- [ ] 10326 Door 3 tap: FIXED OFFLINE (`99f5090d`, docs/bedrock-interactivity.md
  "Door 3's tap and Door 2's pockets"; sim regression `door3-tap-10326` OK).
  The device spot is INSIDE an invisible collider band (`collider_w10`, the
  bounding box of a handrail tilted 42.7 deg over the corridor); the runtime
  now skips a form the player's own box stands in. Packs at `99f5090d`:
  `.claude/worktrees/agent-aa7e8ea0c704eedba/output/door-tap-0930/packs-99f5090d/`
  (10326 with the round's source + label; 8/8 `_mcaddon_check` OK).
  Device-only: the same tap (feet 5384.6,-59.8,5382.4 by /tp, look at
  5386.5,-58.8,5382.35) opens; and walk the corridor by stick to see where
  the head meets the band (expect z ~5383.05).
- [ ] Tilted-part colliders: FIXED OFFLINE (`1a21dd38`, docs/bedrock-interactivity.md
  "Tilted parts are laid from their own box"): a TILTED cuboid is laid from its
  oriented box, a yaw-turned one keeps its AABB (exact-for-all measured and
  rejected: 76435 reach 415.9 -> 303.2). Favourites: reach @100 20,081 -> 20,819,
  rooms 648 -> 708, 3 SEALED -> OK + 2 SEALED -> STEP, 0 OK regressed, sim
  child play 0/200 fail (base 5/200 under the exact drawn reading). Packs
  (round sources + labels, 8/8 `_mcaddon_check` OK; regressions 13 OK +
  overhang not reproduced): `.claude/worktrees/agent-acc3de06ad386c5b6/output/tilted-colliders-0930/packs-1a21dd38/`
  (10326 sha256 5a2a6441...). Device-only: walk the corridor to Door 3 by
  stick - expect the head clear under the handrail to z ~5382.3 (x 5384.3-5385.8),
  where round 30h stopped at ~5383.05; Door 3 tap from there.
- [ ] Follow-ups: `TODO(tilted-colliders)` the sim's `heightOverDrawn` still
  reads a turned cube's corner box (10788 slide limit); `TODO(yaw-colliders)`
  11371 Doors 5/6 at 150 % turn 90 lose a narrow yaw ledge in the re-lay (A's
  one sim failure; B's guard stands there); OK rows the yaw rule regressed:
  11371 Door 5 OK -> STEP at 300/400 %, 21318 Door 1 OK -> SEALED at 150 %;
  still SEALED that "exact for all" opened: 21318 Doors 1-2 at 100 %, 42670's garage door;
  `TODO(drop-guards)` a door at the grid's edge over a drop is not guarded
  (910004 Doors 3/5, 910032 Door 5).
- Tap widening ACCEPTED under the standing rule (prefer interactivity):
  from CLIPPED spots 4,955 pairs flipped refused -> accepted (4,680 inside
  drawn geometry); free standing spots identical (3,697 before and after).
- [ ] 10326 Door 2 pocket: now flagged offline as SHORT-APPROACH (east side,
  room 1.98 < 2.25; `_ix_passability` at 100 % only, verdicts unchanged).
  Favourites with it (at `482a1fbe`): 10326 D2, 11371 D7, 31141 D5, 42639 D2,
  42670 D1, 60380 D1, 71040 D2, 76435 Gate 1, 910032 D3 (only 10326's
  device-seen). Favourites export at `482a1fbe`:
  `.claude/worktrees/agent-aa7e8ea0c704eedba/output/door-tap-0930/fav40-482a1fbe/`.
  The pocket is the model's display cases; no pack fix planned.
- Doors 2 and 3 are INSIDE (turned 90 deg), not on the back wall; Door 1 is the
  back face's only doorway.
- Pixel still needs a hand (see 30g below).

## Round 2026-09-30g (`c73c545a`) - access stairs, cockpit seats, sim fold

**Sent** (zip, not deployed yet): `output/device-round-2026-09-30g/craftmatic-packs-c73c545a.zip`
(sha256 c38344709432b514f8c9b8f48ac117ede3766d38746ad7daab30466528b6b409;
23 packs, same set list and labels as 30f; `check.txt` 23/23 OK, uuids =
30f). Sim on these packs: regressions 11 OK (incl. `door1-10326` now
walks in by the stair, `cockpit-occluded-42639`) + gabby-car-overhang not
reproduced as before; `--scenario=hop` passes.
Device round 2026-09-30 (Saga complete; Pixel lost adb at 15:13 after item 1;
evidence `output/device-round-2026-09-30g/{pixel,saga}/_notes.txt`): 10326 Door 1
stair PASSES on both (y -60..-57 by stick only, in and out; door exactly 6.0
further from the corner = the margin); hop PASSES on the Saga (front car in 3/3,
no flash, cloud hovers then fades); 60380 / 42172 / 7140 / 60221 cockpit OK;
Saga content log 0 errors / 0 FIGURE_RETAKE / 0 fly.
- [ ] 76286 cockpit in the hull and 42639's side panel: FIXED OFFLINE
  (`8b765dbd`, `8aa1425c`; section "Cockpit fallback" at the end). Device
  check of the next round's packs still open.
- [ ] 10326 back doors: FIXED offline (`74209454` + `b5fbebde`, docs/bedrock-interactivity.md
  "The museum's back doors"). Plain `60616` read Studio's foot-origin stub, so
  Doors 1-3 hung a door height over their own ground-floor frames; now read as
  `60616a`: Door 1 stands in the white-arched frame, no access stair or margin,
  Door 2 ONE-WAY -> OK; the handle studs no longer float 0.9 block off the leaf.
  Round packs at `3dc93bca` (same labels/uuids, 22/22 `_mcaddon_check` OK):
  `.claude/worktrees/agent-a83a9ff783672ba04/output/museum-entrance-0930/round-3dc93bca/`;
  sim regressions 10 OK + gabby-car-overhang not reproduced; 10326 child play 5/5.
  Device-only: tap/swing/walk in at the ground door (both phones), Door 2 both
  ways, the knob/stud on the leaf, the museum placed WITHOUT the 6-block margin
  (it sits 6 nearer the pinned corner than in 30g).
- [ ] 10303 (Saga, 6 laps): first-drop one-frame jump 6/6; loop-1 exit swing
  5/7 (30f: 1/5). Camera work, device-measured.
- [ ] Hop: 0.5-0.9 s of vanilla "Sneak to get off" before the coaster HUD.
- [ ] PIXEL NEEDS A HAND: wireless debugging off/rotated (re-enable + re-pair);
  left in world 924 unsaved at 5490,-60,5480 with the wand, coordinates ON
  (was off), 10326 undone; `/sdcard/r30g-stairup.mp4`, `/sdcard/r30g-stairdown.mp4`
  and 23 `/sdcard/Download/000-*.mcaddon` to delete one by one; then delete
  `output/.phone-lock` (kept with a note). Saga: 9 older deploy staging dirs
  in `/data/local/tmp/craftmatic-deploy-*` (file by file only).
- Phones rule learned: LAN games from other devices list FIRST in the worlds
  screen - never tap the first tile; pick world 924/925 by NAME (30g's Saga
  flush may have joined "stonecraft party" for ~55 s).

## Round 2026-09-30f (`dc699e3e`) - hop, collision x-mirror fix, 42639 + 60380

**Sent** (zip, not deployed yet): `output/device-round-2026-09-30f/craftmatic-packs-dc699e3e.zip`
(sha256 cb71547462e6dfe4799eae618289b8d790c832a1b237e8a2b9ed6e5a2bd8bc91;
23 packs = 30e's 21 + 42639 `Andrea's Modern Mansion (42639-1)` + 60380
`Downtown (60380-1)`; `check.txt` 23/23 OK, uuids = 30e, parts = 30e).
Build: `bash output/device-round-2026-09-30f/build.sh`, check:
`python output/device-round-2026-09-30f/check.py <packs> <creator>`. The first
30f build (`stale-premirror-*`, 09e2e8a4) predates the x-mirror fix: never ship it.
Sim on these packs: regressions 10 OK / 1 not reproduced (gabby-car-overhang,
as before); `--scenario=hop` (10261 + Nimbus, 10788 + 42639) all pass.
Device round DONE 2026-09-30 (Pixel + Saga, 23/23 bound, content logs 0
errors / 0 FIGURE_RETAKE / 0 fly lines; evidence `output/device-round-2026-09-30f/{pixel,saga}/_notes.txt`):
hop works (cloud onto 10261's lift-hill train and a 18.9 b/s train into a
hovering cloud both seat the front car; empty cloud hovers; no flash, 1-2
frames through the painted riders' heads; 10797 slide into its parked car ->
driver seat, drove 50 blocks); 60380 driver view OK; clearance after the
x-mirror fix: no invisible walls / pass-throughs (10326 D1, 41732 D3, 76457
D3); 10261 kiosk seated, no retake line; Nimbus 10.55 b/s at 0.0725.
- [ ] 42639 COCKPIT view: fixed offline (section "Cockpit view" at the end);
  device check of the next round's pack still open.
- [ ] 10303: a one-frame jump at the bottom of the first drop EVERY lap (the
  loop-1 ENTRY handover, under the car -> behind it); the loop-1 exit swing
  1/5 (0.17 s to the car's side). Saga.
- [ ] Hop device gaps: a full train (needs a second player), which seat a
  rider takes when seat 0 is held, 10788 + 42639 slide foot; the Saga not run.
- [ ] Cars coast ~2.5 b/s per s after the stick is released (16 b/s -> 70
  blocks to stop, `pixel/car-coast-cmvt.txt`): judge for a 5-year-old.
- [ ] Leftover on the Saga: deploy staging dir
  `/data/local/tmp/craftmatic-deploy-20260930-111450-114536` (delete file by
  file only, never recursively).
- Next round carries the access steps (`a806594b`, not device-proved).

## Round 2026-09-29c (`e2c21112`) - faces closed, Gabby play, kiosk retake, Nimbus

**Sent**: `output/device-round-2026-09-29c/craftmatic-packs-e2c21112.zip`
(sha256 cc9919f74d517725da7d9a22e87a02bdec4e423ab987f3fa15d525d5a3b15728;
19 round packs + `nimbus-fixture.mcaddon` + creator, `pack-hashes.tsv`
inside). Built one at a time from clean main (stamp `6ebcce855fd2`), faces
`output/faces-art-0926`. `check.txt`: 21/21 `_mcaddon_check` OK, every
uuid = 29b's (`uuid-proof.tsv`), parts = 29b's except 10788 (the lift car is
now the 1-part platform 3863; the old 12-part cap is back in the shell - the
intended change). Render faults <= 1.9 block faces (11374 worst, as before);
passability 100 %/rot 0: 22 OK, 6 SEALED, 0 FAIL.
- [x] Pixel (`pixel/`, `_notes.txt` indexes 171 files): deployed
  `--exclusive`, 21/21 bound, content log 0 errors / 0 overridden. Figures
  CLOSED: 10261 fig6 front/side/chin at 1.7-2.2 blocks, walking, 76417
  fig10, 41732 fig2, seated (kiosk fig2, coaster riders), idle head turn -
  no gap on any figure looked at. Kiosk fig2 RETAKES its own seat (yielded at
  2.2 blocks, player sat, walked 4.6 away, seated again at the seat's own
  position after 10 s; the success path logs no FIGURE_RETAKE line). Nimbus:
  orbit, tap-train summon, fly 13.7 mph, climb, dismount (descend not
  testable by adb). 10788 lift: tap boards, floors 2, 3, back down. Undo
  left nothing.
- [x] 10788 slide seat not tappable: FIXED and merged `16d4bc82` (a touch
  tap is a hit; `board()` seats a tapped ride seat; pick box 1.0 x 0.6) -
  details under "User report 2026-09-29". Floor 3's west room holds (the
  probes were under the slab / in a wall band). Device tap unproven.
- [x] Round 29d BUILT from `3abc14f7` (every merge of the day):
  `output/device-round-2026-09-29d/craftmatic-packs-3abc14f7.zip` (sha256 in
  the `.sha256` beside it; `pack-hashes.tsv` inside; `check.txt` 21/21 OK,
  uuids = 29c's, parts = 29c's).
- [x] Pixel 29d (`29d/pixel/`, `_notes.txt`; content log 0/0): 10788 SLIDE
  BY TAP boards from inside the top room and from outside the west wall
  (the chute is 2.4 blocks / 1.26 down by construction); lift tap boards;
  Nimbus: no "could not take its seat" line, remount hint ~3.0 s, cruise
  MEASURED 13.1 blocks/s at 0.09 (not 11.5: v ≈ 120·fs + 2.3, so
  `FLYER.FLYING_SPEED` is now 0.0725 for ~11, to confirm); figures closed
  (fig6 front/side/chin, seated fig2). The `fly` log lines were solved
  by the Saga A/B (below) and shipped in `7591ccc1`. Pixel wand
  recipe: a crosshair tap never fires itemUse; re-select the wand (hotbar
  2 then 1) to open the menu; screenshot before every menu row tap.
- [x] Nimbus fixes re-checked on the Pixel (`output/nimbus-pixel-0929/`,
  `_notes.txt`; pack from `a754a7de`, content log 0/0): hint shown 2.75 s;
  HUD 85.7 mph vs 85.9 true (CMVT cadence 4 ticks, server 38.3 blocks/s at
  `flying_speed` 0.3 - no bursts on 26.51); look down + Jump dives ~4
  blocks/s (climb ~22); float-down 89 blocks in 11 s, "Floating down",
  unharmed (was a 229-block drop); tap while riding ignored; orbit still
  running after 47 min; Undo clean. Look pitch cannot be dragged by adb -
  the agent mounted a parked cloud after `tp ... 90 45`.
- [x] Nimbus follow-ups MERGED `3abc14f7` (2,827 tests): `FLYER.FLYING_SPEED`
  0.09 (~11.5 b/s by proportion, to be re-measured; rotor keeps 0.3), the
  remount hint (`riderId` cleared when empty), seat `addRider` retried twice
  before any message (orbit seats silent), the `fly` sound entry moved to
  `interactive_sounds.entity_sounds.entities.<id>.events.fly.default: ""`
  (the `entity_sounds` one measured useless; `TODO(fly-sound)` lists the
  next A/Bs). Device items: the section "Nimbus follow-ups after the Pixel
  re-check" at the end of this file (29d Pixel round covers them).
- [x] Saga 29c (`saga/`, 419 MB; `tools/` has place.sh + findbtn.py):
  deployed `--exclusive`, 21+21 bound, content log 0 errors / 0 overridden.
  Faces CLOSED (10261 fig6 front/side/back/chin height, walking; 76457
  fig1/5/8/10 diagonal; fig10's sweater shows grain shading bands, not
  holes). Kiosk fig2 yields and RETAKES (`RETAKEN` probe). Gabby: lift
  1→2→3→2→1 with side exits (tap boards at floor 1 only - see below);
  slide "Wheee!" 2.4 blocks; 10797 cockpit sees ahead, no fall-through in 4
  drives (but `[BLOCKED: BACK UP]` at the room edge from 3 sides - approach
  or base plates, not investigated); 10796 cockpit sees ahead; 11204 slide;
  10786 boat aground as expected. 10303 loops pitch over; the 29b exit cut
  NOT reproduced (n=1 lap). Undo left nothing, incl. ridden cars.
- [x] Saga 29c doorway defects MERGED `c4c34b1c` (2,842 tests; details in
  the doors section at the end of this file): (A) 10326 Door 1's drop is the
  MODEL's - the door sits 2.6 blocks above the base plate with nothing drawn
  in front; the harness had passed it on a tread laid on a wall rim, now
  removed, and walks each leaf column printing HOLE. (B) 910004 Door 3 is the
  model's too: 1.25-1.75 blocks of headroom inside (a platform under the
  upper floor); the harness now says SEALED. (D) a `craftmatic:fig_seating`
  mark stops the retake runtime while the placement is still seating.
  Only verdict change in 116 rows: 910004 Door 3 OK/STEP -> SEALED.
  - [x] Decided 2026-09-30 (user): KEEP 10326's invisible 1-block ledge.
    Standing rule: prefer the option that unlocks exploration/interactivity.
  - [ ] Device: 10326 Door 1 walk-out onto that ledge; 41732 Door 3 both
    ways; a 10261 placement with no FIGURE_RETAKE line.
- [x] Saga 29d (`29d/saga/`; content logs 0/0 in all 12): 10788 slide by
  TAP from inside the top room and from outside; lift boards by tap on
  floors 1, 2 AND 3 (29c's floor 2/3 failures gone; from inside floor 2's
  room the platform is behind colliders - not reachable, by design?);
  Nimbus: no false seat line, remount hint 3.0 s, dive, float-down (also in
  survival: all hearts), cruise 12.5 blocks/s at 0.09 (Pixel 13.1; HUD
  matches true); 10261 fig6 closed; no FIGURE_RETAKE line.
- [ ] 10303 loop-1 exit swing on the Saga is INTERMITTENT: 4 of 6 laps
  (29b 3/3, 29c 0/1): behind -> side -> FRONT -> side -> behind in 3-4
  frames at y -47/-48. Suspect the hand-back's first `setCamera` yaw vs the
  `over` chart's end (`bedrock-coaster.ts` `COASTER_RIDER_VIEW`); measure
  with camprobe before changing. Device-only (the sim does not model the
  camera).
- [x] Fly-sound A/B on the Saga (`output/fly-sound-ab-0929/saga/`): variant A
  (`interactive_sounds.block_sounds.normal` = vanilla's events + `fly: ""`)
  and C give 0 lines in every window; B (a silent sound definition) 404/min
  flying, no better than baseline. Content log flushes on HOME, not on Save
  & Quit. -> shipped in `7591ccc1`.
- [ ] The user's own look at the rebuilt figures and the Gabby sets.

## Rounds 2026-09-29a/b (`d95b7f5e`, `f37227ad`)

**Sent**: `output/device-round-2026-09-29a/craftmatic-packs-d95b7f5e.zip`
(sha256 f3a4036ed521a05d02db690af3380397a26f04fdfe460606b757affd7b168aff;
19 set packs + creator + PACKS.md, uuids = 28a's, parts = 28a's). Deployed
`--exclusive` on both phones (camprobe unbound on the Pixel); content logs
0 errors / 0 overridden. Evidence in the round folder (`saga/`, `pixel/`).
29b: `output/device-round-2026-09-29b/craftmatic-packs-f37227ad.zip` (sha256
c9c523f18bcf0da0f419904ae53efa173f5c9b79950c863c2ee2232b8c086137), same
uuids and parts, content logs 0/0 on both, deployed `--exclusive`.
- [x] Wand: first use no menu, the ghost follows the aim; second use shows
  the menu with Place first; place + Undo (both phones).
- [x] Doors at 100 %: 10326 Door 1 walked in and out, closed/reopened from
  inside (Pixel; the Saga's walk-out stopped once at 0.6, not repeated);
  910004 Door 3 opened and walked out (both), walking back in stopped at the
  threshold once on the Pixel.
- [ ] 10303 loops pitch over on both phones; Pixel exits continuous. **Saga:
  a one-frame cut to the car's other side + 0.1-0.15 s swing back at loop 1's
  exit on EVERY lap in round 29b (3 of 3; 29a saw it on lap 1 only); loop 2's
  exit is continuous.** Evidence `output/device-round-2026-09-29b/saga/rec/`
  (`lap*-exit1-30fps-big-1-8.jpg`, `lap*-framediff.tsv`). Open: Saga-only,
  so likely frame timing at the hand-back (26.52 vs the Pixel's 26.51).
- [x] 10365 (round 29b, draft 5.23, 7-deep pool): floats 5.3 below the
  surface on both phones, waterline above the hull's bottom edge, lower hull
  and posts under water, drives 43 blocks level. A 3-deep pool grounds it.
  `TODO(boats)` 2-block cap stays a judgement until the user sees it.
- [ ] 10261 kiosk figure: still no retake in round 29b, and the log said why -
  `FIGURE_RETAKE_NO_SEAT craftmatic:roller_10261_fig2 near 4584,-57,4592` (both
  phones): its home is ~2 blocks above the seat entity, outside the 1.5-block
  search. Since: the figure remembers its seat's id and searches 4 blocks
  (host test with the seat 2 below fails at 1.5). Device-unproven.
- [ ] 910004 Door 3 from inside: the tap button named Window 6 (tap
  occlusion, below); tapping the leaf worked.
- [x] "Place…" drew in a smaller grey font on both phones: now "Place".

## User report 2026-09-29 (after round 29b) - make it great for a 5-year-old

User: "Some of the last packs minifigs still had unclosed faces / surfaces and
the gabby cars obstructed driver view when mounted also the slide in the
dollhouse was misaligned and elevator didn't seem functional. Make it awesome
for my 5yo to explore and play with."
- [ ] Device round after the faces merge (both phones, same labels as 29b so
  every uuid holds): the faces fix, the kiosk retake `46e855f1`, the Gabby
  play fixes, and the Nimbus fixture; send ONE zip.
- [x] Gabby cars' view, the 10788 slide and lift: fixed in `377850a5`, MERGED
  to main `e8cb009b` (gates green, 2,761 tests), device-checked on the Saga, world 925, packs
  `output/gabby-play-0929/packs-377850a5/` (uuids unchanged; content log 0 errors / 0 overridden).
  Evidence `output/gabby-play-0929/saga/` (`s*` = before, `v*` = after) and `output/gabby-play-0929/rec/`.
  - Cars: 10797's cat car put the eye inside its bodywork (default-cabin, view
    0 of 15 rays clear); now the seat is on its rear deck and first person
    sees ahead (`v27`, `rec/v_car10797_cockpit`); 10796's carts see ahead too
    (`v34`, `v36`). 10797's car also FELL THROUGH THE WORLD under an overhang
    (Saga: y -104, `s43`-`s46`); the ground scan now passes under it (host test).
  - 10788 slide: the rider ran on the chute's side rails, 30 LDU over the bed;
    now in the chute (`rec/v_slide10788-big-*`, `rec/v_slide10796-big-*`).
  - 10788 lift: the "car" was the shaft's back-wall cap (it flew over the
    roof, `rec/lift10788_a-big-1-8.jpg`); now the pink platform (3863) rides
    its frames and stops at the three room floors, tap it to board
    (`v09`-`v19`, `rec/v_lift_*`).
  Gates at `34eb8363`: typecheck (root, web), `bun run test` 2,739 passed,
  physics spec current, favourites sweep 40/40 (`output/gabby-play-0929/sweep/`),
  `_mcaddon_check` 0 fails (sweep + 5 Gabby), `_ix_passability` 100/150 % rot 0:
  0 FAIL, 41 SEALED = the `merge-0929` baseline's 41 (none new). The device
  packs are `377850a5`; `34eb8363` changes no Gabby seat (vehicle audit).
- [x] 29c Pixel: the 10788 slide seat could not be boarded by a TAP (three
  taps, `/ride` ran it): a touch tap is a hit and `rides.js` boarded only a
  lift's car on one; `board()` now seats a tapped ride seat too, and the
  seat's pick box is the chute's width (`RIDE_SEAT_TAP_BOX` 1.0 x 0.6).
  Host test pins the Pixel's seat point inside its `collider_w6` cell.
  Colliders were never in the way (`selection_box: false`); idle points
  unchanged in all six slide sets. Floor 3's west room HOLDS the player:
  the probes were 0.19 block under the slab's top / in the front wall band /
  outside the west wall; 105/105 offline drops rest on the floor.
  Evidence + rebuilt pack (label unchanged, uuid holds): `output/gabby-fix-0929/`
  (`_notes.txt`; `10788-gabbys-dollhouse.mcaddon` sha256 b7d86ce4b6f1…5efba at
  `4ced924f`; guide "The slide's seat could not be boarded"). Regression: the
  8-set sweep before/after identical in rides, validity and passability.
  - [ ] Device: tap the top of 10788's slide from inside its top room (stand
    at model 12.5,9.25,4 = the round's 5580.5,-50.75,5608) and from outside;
    the pick on the widened box and the tap boarding are host-only so far.
- [ ] Gabby, still open from the play round:
  - Undo leaves a car the player rode behind (10796 car 1, 10797's car,
    `v41-kill`, `s53`): killed by hand; not investigated.
  - Chase camera: the rider's head still sits at the middle of a doll car's
    chase view (`v33b`, `v35b`); the boom now rises over it only when the
    rider is drawn. The cockpit (slot 9) view is clear.
  - The 10788 attic has no lift stop (the platform's runner block would leave
    the top frame); its rooms 2-3 are reached by the lift only.
  - Not re-checked this round: 10786's boat, 11204's slide after the bed fix
    (both moved < 0.5 block in the offline path), the turntable, swing, stool,
    drawers and lids. 10797's turntable showed no tap target at 2.5 blocks (`s50`).
  - Lift exit onto the 2nd/3rd floors lands beside the shaft on the room's
    floor (`v17`); the step off is a teleport, not a walk.

## Headless Bedrock simulator (2026-09-29, user-approved)

- [x] Walk preview at 90/180/270 drew every actor facing the wrong way since
  4ceb3c42 (`QuarterTurn` is degrees; the preview multiplied it by 90 again).
  Fixed `ad751582`, browser-proved on 10788 + 10326 at all four turns
  (coverage 1.000, 30/30 holder yaws; `output/walk-preview-yaw-0930/fixed/`).
  Unchecked: the sitting camera's sign and a `door` leaf's swing direction.
- [ ] `TODO(sim-gametest)`: the one `@minecraft/server` mock left is
  `test/gametest-pack.test.ts`'s fake `@minecraft/server-gametest`. The
  simulator needs that module (registerAsync + builder, `Test`, a
  `SimulatedPlayer` with steering for `moveToLocation`) so a GameTest pack
  and the sim run the SAME scenario definitions; the member list and counts
  are in docs/sim-engine.md "The GameTest and the simulator".
- [ ] `TODO(walk-pack-blocks)`: `WalkWorld` (addon-walk.ts) reads the CURRENT
  collider kit's block JSON; a pack built before the x-mirror fix ships other
  definitions. Read the pack's own `blocks/*.json` when walking an old pack.
- [ ] `_ix_tap_probe` on 10326: "closes" fell for Doors 2-6 (e.g. 14 -> 12)
  once the probe's player became a real occupant; inferred (the runtime's
  "someone in the doorway" check refuses the spot the player stands in), not
  traced per spot. No test asserts "closes".

Goal: catch most bugs in minutes without an adb round; long term it grows
into a standalone web game engine (user: "Keep it modular and DRY"). Of 14
device-found defects on 09-29, ~9 were our logic and simulator-catchable.
A worktree agent is building `web/src/sim/` (world, entity components from
the pack JSON, physics from `addon-walk.ts`, one mock `@minecraft/server`
running ALL pack scripts together, measured touch input: tap = ray + hit,
quirk registry with evidence, scenario DSL + invariants, craftmatic
child-play adapter, `scripts/sim.ts`, `docs/sim-engine.md`).
- [ ] Acceptance: the regression set reproduces on the OLD packs and passes
  on new builds - 29b Gabby slide on rails / lift car / 10797 fall-through /
  eye in bodywork; 29c slide tap; Nimbus sneak drop + hint overwrite; 29d
  10326 threshold + 910004 approach wall (still failing on main until the
  doorway agent merges); the spurious 10261 retake line.
- [ ] Then: the unmodelled-API ranking (the roadmap). The test hosts,
  interactive-walk's world and figure-life-sim are folded onto the simulator
  (2026-09-30, docs/sim-engine.md "The older hosts, folded").
- Regression gate on `output/device-round-2026-09-30f/packs-dc699e3e`:
  `door1-10326` reads FAIL (reproduced, the model's) because those packs
  predate the access stairs (`373445c7`), which the case now expects; the
  same verdict at `a806594b`. The other nine as before.

## Quirk probe on the Pixel (2026-09-30, worktree `agent-adebef11c6236a71d`)

`bun scripts/_gametest_quirks.ts --out=<dir> [--tests=quirk_tp,quirk_dismount,quirk_dismount2,quirk_bands,quirk_reach]`
builds a standalone GameTest pack (not a model pack); run it with
`QUIRK_TESTS=<n> python -u output/gametest-quirks-0930/_run_quirks.py <probe.mcaddon> <run> output/bedrock-entity-qa/device-backups/20260930-095611`
(the last argument holds cmgametest's ORIGINAL bindings, `c2e08f53` /
`2193775f`, restored after the run). Evidence `output/gametest-quirks-0930/run1..3/`
(`_summarise.py <run>` tabulates). Quirk rows: `teleport-into-floor`,
`dismount-free-spot`, `tap-is-hit`, `hold-is-interact`, new `block-collision-x-mirrored`.
- [ ] **Every pack built before `0605e0a3` has its x-banded clearance forms
  on the wrong half of the block** (Bedrock mirrors a block collision box's
  x; device-proved, and the fix device-proved in run 3). Rebuild and
  redeploy the round's packs before the next device round; walls that
  "leaked" or doorways that stopped a player 0.5 early in x may be this.
  Re-run `_ix_passability.ts` / favourites sweep on fresh builds (the
  offline tools read the kit, so their verdicts do not change; the
  device's do).
- [ ] Dismount order past (0,-1), (0,+1), (+1,-1), (+1,+1), (-1,+1) and the
  exact floor window: `TODO(dismount-order)` / `TODO(dismount-floor)` in
  `web/src/sim/physics/systems.ts`; a MOB rider's spot is unmeasured.
- [ ] A phone player's own touch pick reach and a real sneak cannot be
  produced by GameTest (simulated `isSneaking = true` does not dismount);
  both stay assumed (tap pick 5, sneak = stop_riding's spot).
- Left on the Pixel: the probe's imported BP/RP folders under
  `behavior_packs/Craftmatic(8)` and `resource_packs/Craftmatic` (adb cannot
  delete there without root), unbound from every world.

## New-set onboarding + 11390 (2026-09-29)

Infra is in (sources guide "Onboarding ONE announced set"): clego
`python discovery/new_set.py <sku> --run` (ladder + harvest/grade/lift/publish,
exit 0/3/1; lift proved on 40900: entry byte-equal to live, nothing else
moved, ~5 min), craftmatic `bun scripts/new-set.ts <sku> --commit --browser`
(live index + models, index commit, Chrome deep-link render via
`_live_set_check.mjs`, pack + gates + zip), `scripts/new-set-watch.ps1 <sku>`
for `schtasks` (hourly; lock + DONE; one run for 11390 exited 3 as designed).
No other new set to test on (2026-09-30): DBIX skulist 1,961 = held 1,961
(`dbix_refresh.py --check`: NEW 0), and a direct probe of the 160 unheld
2025-26 sets of 150+ parts in Rebrickable (clego
`python discovery/probe_recent_unheld.py`, `3cfc590d`; method checked on
40900 = 5 served) found 0 served. Re-run both weekly until 11390 lands.
App: `mergeIndexSets` (catalog topped up from the index) and `?tab=lego&set=N`
- PROD-proved on 40900 (`f03497b9`: drawn in 11 s,
`output/new-set-40900-prod/live-40900.png`; pack + gates + zip in
`output/new-set-40900-pack2/`). 11390 today: `announced` (lego.com knows it:
1,764 pieces, 0 PDFs; DBIX 204; not in Rebrickable).
- [ ] The user registers the task: `schtasks /create /tn "craftmatic-new-set-11390"
  /sc hourly /st 06:05 /tr "powershell -NoProfile -ExecutionPolicy Bypass -File
  C:\git\craftmatic\scripts\new-set-watch.ps1 11390"` (release 2026-11-01).
- [ ] Untested until a set actually appears: `new_set.py --run` from
  `3d-available` end to end (each step is proven alone: harvest via
  `dbix_refresh --set` on 40900 in the 09-27 round, lift on 40900 today,
  publish = refresh_local's) and `new-set.ts --commit` (git add/commit/push
  of the index copy).
- [x] Nimbus rig MERGED `fa7a0a11` (gates green, 2,799 tests, physics spec
  current): `flyer` motion (native rotor controller, cloud-styled, bob),
  `engine/set-canon.ts` (11390: cloud mount, companion orbit; THE per-set
  hint table), `engine/bedrock-flyer.ts` (mount detector, orbit path, summon
  runtime `scripts/flyer.js`: tap Goku → your own cloud 1.5 blocks ahead,
  mounted at once; empty clouds fade after 1,200 ticks; cap 8), orbit ride
  kind in `bedrock-rides.ts`, fixture `test/fixtures/nimbus-fixture.ldr`
  (298 real parts), GameTest `flyer_<id>`, guide "Flyer mounts and
  companions". Sweep of 8 sets unchanged. Pack from main:
  `output/nimbus-main-0929/nimbus-fixture.mcaddon` ("Nimbus found, 26 parts,
  100 percent cloud colours").
- [x] Nimbus on the Saga (`output/nimbus-saga-0929/`, pack from `fa7a0a11`,
  world 925, 100 %): orbit closed at 3.0 blocks/s (13.3 s lap) and 0.79 of
  the pillar, figure seated for 15+ laps, no jitter; tap → white puff, cloud
  1.5 ahead, mounted at once, seated ON TOP (1st + 3rd person); forward =
  look, Jump climbs ~20 blocks/s, hands-off holds, Back+Jump descends; empty
  cloud fades at 58-61 s; cap 8 holds (8 born in one tick + a tap → 8);
  tapping Goku never mounts his cloud; Undo leaves nothing; content log 0
  errors. Sounds unverified (no audio capture).
- [x] The five Nimbus defects FIXED and merged (`a754a7de`, 2,821 tests):
  (1) look down + Jump dives (`FLYER.DIVE_PITCH_DEG` 25; the descend group
  only acts on Jump, so a pitch-only dive is not possible on a native mount;
  HUD/README say so); (2) a player who leaves a flyer more than 2 blocks up
  gets `slow_falling` 30 s + "Floating down" (10-tick poll; no dismount event
  in @minecraft/server 2.9); (3) ride hint "NIMBUS! Jump climbs, look down +
  Jump dives, sneak gets off" for the first 60 ticks of every ride; (4) HUD
  speed = mean over a 20-tick window of MOVED positions (client mounts move
  in bursts), teleports > 5 blocks ignored; (5) RP `sounds.json` with
  `fly: ""` for every hovering entity (rotor, flyer, scripted vehicles),
  gated by `_mcaddon_check.py`.
- [x] Nimbus fixes re-checked on the Pixel (`output/nimbus-pixel-0929/`):
  dive, float-down, hint and HUD speed measured good; the `fly` line was
  not silenced (details under "Round 2026-09-29c"). Follow-ups merged
  `3abc14f7`; round 29d carries everything. Still to do: the Pixel GameTest
  `flyer_<id>` and the cruise re-measure at 0.09.
- [ ] When the 11390 file lands: `new-set.ts 11390`; if the export warns
  `Mounts ... NOT found: <reason>`, the reason names the threshold (colour
  code → `MOUNT_STYLE_COLOURS.cloud.codes`; parts → `FLYER.MOUNT_MAX_PARTS`).
  If two figures stand on small builds, add a `figure` hint to the canon.
- [x] Minifigs with unclosed faces: Bedrock does not draw a box-UV side face
  whose DECLARED height floors to 0 (Pixel probe); every figure's 0.6-unit
  grain lost 13-24 % of its visible surface. Fixed (`f706452e`,
  `boxUvSafeCube` size + 2 / inflate -1, cube count unchanged; cull kept within
  a rig bone: +822 cubes over 85 figure entities). Rebuilt round packs
  `output/fig-faces-0929/packs-f706452e/` (worktree `agent-a173ac725…`) are
  bound in world 924; before/after on the Pixel in `output/fig-faces-0929/pixel/`
  (`fig6-*-before-after.jpg`). Guide: "Unclosed faces: Bedrock floors a box-UV
  cube's size". Open: (a) shells/vehicles/props box-UV safe since `6980474e`
  (user-shots triage 2026-10-01): a device look at a shell is still owed; (b) 1-2 LDU² head/hair slits on 5 figures (10797,
  11204, 42703 fig4, 76286 fig2, 10365 fig8), diagonal views only; (c) the user's
  own look at the rebuilt figures. MERGED to main after the Gabby and Nimbus
  merges (gates re-run on main).

## Open — interactivity

- [ ] **Doorways not OK at 100 %: 26 of 83** (was 40; 150 %: 22, was 32; 0
  FAIL at every size; docs/bedrock-interactivity.md "Doors a minifig uses, at
  100 %", sweeps `output/doors-0929/{before-g,after}` in worktree
  `agent-a8832fe8…`). `bun scripts/_ix_sealed_causes.ts <packs> <geometry>
  --drawn` names each cause. Left: 23 are the model's own geometry for a
  0.6 x 1.8 player walking straight through (furniture, a wall or a railing
  a stud from the leaf - a minifig is 1 stud deep, the player 0.6; stairs or
  a turn in the corridor; 71043's microscale doors, 48 x 80 LDU over a
  3-block drop) - report, do not hack. 3 are colliders: 42639 Door 1 and
  910032 Door 4 (a thin post covered by a whole-length quarter band - a
  box-shaped form would be needed; eighth bands buy almost nothing,
  `--kit8`), 11371 Door 1 (trims refused near a leak). Next: a GameTest walk
  of the newly passable ones (80049 Doors 1-2, 42670 Door 1, 10326 Doors 1-2,
  11371 Doors 2-4 and 7, 21318 Door 1, 31141 Door 4, 41732 Door 3, 910004
  Door 3, 910049 Gate 1) - none is device-proven.
- [ ] **GameTest tap spots on ledges**: 31141 Window 2's tester fell 2.88
  blocks off its spot before hitting (see round 26c): the harness, not the
  runtime's line of sight. Next: `_gametest_pack.ts` prefers spots with
  standable neighbours at the same height; then re-run 31141 and 80049
  (80049 needs the runner to find `cmgametest` by name).
- [ ] 910047 Door 1/2 (plank gate) walked as predicted in round 26c after
  failing on 26b's run: the simulated walk is flaky on its 1-block ledge; one
  more pass decides.
- [ ] **Tap occlusion**: 910004 Door 4 tapped from the front toggled Window 3
  (Window 3's box first on the ray; no refusal, so no forwarding). Next: the
  tap audit could flag boxes that occlude another part's box from its
  approach spots.
- [ ] **Seat precision**: ~11 non-furniture "chairs/stools/beds" from the
  brick-built furniture rules (10261 1, 31141 1, 41703 1, 42639 2, 60380 2,
  76457 1, 77092 1, 80049 2; crops `output/ix-seats/shots/r*.png`/`t*.png` in
  worktree `agent-a16b2371…` do not mark the seat). Next: re-render each find
  with the seat marked, then a rule (candidate: standing room in front of the
  seat at its floor).
- [ ] Brick-built hinges still missed: 10354's round door, 42639's garage
  gate, 910049's iron gate (`_ix_hinges.ts --all`); mechanisms on pins/axles
  have no rule. STEP at big sizes (a doorstep past the jump at 200-400 %).
- [ ] Device-unproven: `custom_hit_test` by a real finger, slide direction of
  drawers/roller doors, root-bone scale off 100 %, occupant step-out, the
  100 % turned-form pass, tap forwarding (docs/bedrock-interactivity.md "Not
  verified on a device").

## Open — figures

- [ ] Display scatter (`settleLooseAccessories`) and figure separation
  (`separateFigureSpawns`) are host-tested only. 76417: 84 loose figure parts,
  20 touching nothing are set down (`_figure_parts_census.ts <src> --support`).
  76435 is not in the device round.
- [ ] Look at a walking figure after the gait fix (one straight-walk
  recording); mini-doll walk/sit on a device (42663 or 41395). Mini-doll rig
  code is owned by the mini-doll agent.
- [ ] Figures that stay (31141 1 and 5, 910049 7, 76269 3/6/7): 1-4 reachable
  cells; the planner is block-granular and reads a clearance form as its full
  block (`blockSpan` TODO).
- [ ] Colliders are laid in the grid frame, figures in the underside frame:
  a baseplate off a cell boundary is drawn into the terrain.
- [ ] Figure walk phase below 100 % (shorter legs, same rate).
- [ ] 42703's mermaid display dolls hover (stand parts 35678/35680/6330 have
  no LDraw part); goblins at 76417's teller desks only by an explicit rule.

## Open — vehicles, coasters, pinball

- [ ] Turning 36-block barge ~14 ms/tick (472 footprint checks). TODO in the
  guide: probe a turn only where the swept arc exceeds a block.
- [ ] McLaren corner test in 924 was void (two bound McLaren packs): redo.
- [ ] A real rider's stick on a driven train; the scripted car on the phone:
  steering at top speed (43 deg/s), slope pitch, a wall stop felt by a rider.
- [ ] 910047's rowing boat facing is a convention guess; converted railway
  track (Mecabricks, Eurobricks LXF) is placed 90 degrees off the LDraw part
  (a clego converter row).
- [ ] Coasters: pace √2 verdict on the Pixel (record in
  docs/physics-architecture.md §10-11); ceiling/drag not Froude-scaled above
  100 %; loop-1 apex one-tick 5-degree twitch; two 64.6-degree zigzags at the
  mirrored 26559 joins; lift docks snapped (1,884.9 vs 1,857.8 LDU);
  counterweight detection is a heuristic; lap bars for 42703 need an LDraw
  part for 77083.
- [ ] Rider camera through loops (2026-09-29, worktree
  `agent-a4896775dd698fb20`, evidence `output/coaster-cam-0929/`): the
  spin at every loop's zenith and exit was the `roll`-mode chart flip
  interpolated linearly by the client; keyframes are now `over` views
  (continuous pitch past ±90, which `playAnimation` takes; ridden clean
  through loop 1, `ride2-apex1-big-*.jpg`), the animation outlives its
  hand-back by `animTail` 6, and both cameras ride the DRAWN seat
  (`tickLag` 1.5, `animLag` 3.5, marker-measured: the old per-tick camera
  sat 1.7 blocks ahead of the drawn car at 10 blocks/s — in the car ahead at
  speed). Ridden (`f131fe80`, `device/ride3*.jpg`): (a) no spin over either
  top, (b) no own-view flash at either loop, (c) loop 1's hand-back smooth,
  loop 2's cut ~40 degrees in one frame → the lag now blends from `animLag`
  to `tickLag` over `handbackBlend` 4 ticks. Ridden again (`ed273b4b`,
  `device/ride4*.jpg`, content log 0 errors): both loops pitch over with no
  spin, both exits continuous, no flash. Not verified by eye: (d) the view
  is from the own seat (the marker measurement says so). Open: `over`'s
  keyframe direction is off the nose by up to ~3 degrees on a leaning loop;
  the eased camera's ±30 px frame jitter; the camprobe pack (`5c0c9d3e…`,
  `Craftmatic(7)`) is still bound in world 924 — harmless, unbind with the
  next `--exclusive` round. The user's own verdict is the gate.
- [ ] Pinball: cabinet button's 1.5x inward travel and launch-tick smoothing
  not seen on a device; drag release inferred (5 still ticks); tap-to-flipper
  ~100 ms is the server round trip.
- [ ] Minifig creator wand: `bedrock-minifig-wand.ts` has the same held-wand
  logic the pinball stand-up fix changed in the placement wand (a seated
  player clears `held`): creator agent's file.

## Open — rendering and export

- [ ] **Far-side slivers folded** (2026-09-28, `foldFarSlivers` in
  `ldraw-part-prototype.ts`): a part whose bounds end a float hair past a
  grid plane (8.0005 on 2 LDU) used to emit its last lattice row as a
  0.0002-0.03 LDU cuboid. Folded into the row before: favourites' thin cubes
  7,002 -> 902 (10261 550 -> 5), extents unchanged, no hole (a sliver with an
  empty neighbour is kept). Side effect: fewer cubes re-plan every pack's
  grains, so z-fight moves both ways (7 packs up, 4 down, 29 same; total
  8,028 -> 8,122 pairs, 30.04 -> 30.17 block faces; 42172 +0.08, 77092 +0.11).
  NOT shown to be visible on a device either way: a sliver is back-face culled
  and mostly shares its neighbour's colour. Evidence `output/fold-0928/`
  (`sweep2/`, `ix.log`), probe `scripts/_planar_cuboid_probe.ts`.
- Correction: the Oct 2 change `f1850431` (a centred 0.25-unit drawn "hair"
  on exact-zero cubes in `boxUvSafeCube`) is NOT in effect; `880a7195`
  reverted it. `boxUvSafeCube` never changes drawn extents (it runs after
  coplanar separation), and the Saga zero-plane probe drew 0, 0.01, 0.25 and
  1-unit-thick `inflate: -1` panels from both sides, so no thickening is
  needed. `_render_fault_audit.ts` reports overlaps; it is not a pass gate.
  The clean canonical 10261 `880a7195` pack reports 175 pairs / 1.62 block
  faces, mostly cross-actor station/car contacts; four audit packs have 0%
  UV-floor surface loss and pass structural validation.
- [x] 10261: cross-actor coplanar pairs where the parked cars' grey floor
  (26021) lies in the station track's red top plane: separated at the parked
  poses since 2026-11-19 (`coasterParkedCarPoses`); 0.04 block faces left, all
  the seated kiosk figure.

- [ ] Stair-step striping on curved parts (42703 arches, round columns) at 2
  LDU: geometry; only a finer grain or merged steps change it.
- [ ] Close-up fidelity: rotated-cuboid facets for round parts are measured
  and half-built (`ldraw-round-facets.ts`, `_round_facet_yield.ts`), not
  emitted (constraints in `ldraw-entity-compiler.ts`: `worldBoxes` and
  `renderCuboids` are parallel; facets must not be `aligned`). Budget `high`
  was measured and not taken (2x memory).
- [ ] Native draw limits: old 200-percent coaster root-distance bracket measured
  visible at 50.34 / absent at 75.82 blocks. Native acceptance of the
  spatial (local-root) shell was never finished (Start here, DEVICE
  WARNING); 300/400 percent remains unmeasured. Geometry bounds do not override the native draw cap.
- [ ] Walk preview: `world.simulated()`/`compareReach` not on the HUD; second
  train renders parked; car bank not animated; `three` chunk cost re-measure.
  The Z-mirror/rotation fix is verified in Chrome (2026-09-26: 76457 Door 1
  in its frame, closed and swung open, walked through; 11374 pinball ball
  launched 680 LDU; `output/polish-0926/walk-*.png`).
- [ ] 8 of 38 favourites ship as side-by-side sub-builds (60446, 10354, 77092,
  42652, 76269, 42639, 42663; `_source_connectivity.ts`); contact-maximising
  assembly failed (`_assembly_mate.ts`) — needs stud/anti-stud geometry.
- [ ] "Loose in the SOURCE" warning fires on 39 of 40 favourites (4 LDU AABB
  tolerance vs geograde's); decide by looking at one in game.
- [ ] Faces on the device: decal orientation and alpha cut unverified; route 2
  face art is offline-only (licence question for the user); 986 decorated
  heads have no source.

## Open — sources and corpus (clego)

- [ ] Deploy the app change first: prod ignores the index's `pick` until
  `lego-sources.ts` step 4 ships (60052 and 75398 wrong on prod). Check with
  `bun scripts/_index_picks.ts web/public/lego-models-index.json`.
- [ ] Gate v2: 14 Eurobricks regens eye-rejected; no track-end table for
  12V/4.5V/9V points/32087; scores cover multi-file sets only (re-score recipe
  in clego `GEOGRADE.md` "Pick policy"); 7751's pick unclear.
- [ ] RELEARN `dbix_part_align.json` with the embedded-origin correction; clego
  commits `80c14ba8` `bee8e945` `14e00945` `818cc7a8` `17d40022` `1858beba`
  `69b5cc54` unpushed; 75 IOModel2V2 sets the flattener refuses.
- [ ] Alignment rows: 258 of 263 added rows unvalidated (connectivity A/B
  neutral); 11512 pothos/step regressions unexplained; 478 lxfv56 rows on the
  measured table undecided; 233 other `bl_*` rows need frame measurement
  (`_coaster_frame_measure.ts`); 30 placements in 76417 without a row.
- [ ] Converter gaps (none is a reader bug): prints (`Part@decoration`, 3,874
  sets), stickers (1,757), flex paths (847), second shell colour (~10k
  placements), `MLCAD HIDE` (deliberately skipped).
- [ ] 697 embedded-part (`<set> - <mould>.dat`) sources: sweep for silent
  losses (export one, diff its entity list against the `.ldr` pick).
- [ ] uuid-schema explodes are display poses: do NOT apply. Partial apply
  (figures only) for rejects like 76269; 424 `convert_lxf.py` picks deserve a
  regen + A/B; DbixConvV2/DbixLDR not regenerated.
- [ ] Corpus backlog: HuntArchiveLDR figure residue, decorated Mecabricks
  torsos, windows on hand-authored EurobricksLDR, override hygiene (71425,
  71441, 71481, 72035, 80117, 72045), `io_part_count` inflation, class-B 108
  stems, four rotation abstentions, missing-torso placement (gated),
  compact-layout flag, candidate index review, publication plan review.
  Evidence `output/corpus-improvements-2026-09-20/`.
- [ ] The world-block mirror removal (`diag(1,-1,-1)` everywhere) is a
  breaking change the user decided on 2026-09-22; not started.

## Backlog, lower priority (each still open)

- [ ] Crowded LOD A/B with identical actors and camera (`--lod=hull
  --lod-distance=1024` vs `=1`); the earlier near/far numbers mixed screen
  coverage into the comparison.
- [ ] 76435 detached roofline objects at 400 %: source extras vs parked parts
  (no IOModel2V2 replacement); device visuals for the 71043/76435 repairs.
- [ ] Human-only input gates: look-down dive under the chase camera, joystick
  steering, X-wing walk cycle and cockpit, sitting thigh sign, doors/lights
  omitted at 200 %, figure home restraint.
- [ ] Creator pack release gates: emitted geometry/print checks and phone
  save/load/edit/reload by hand (`docs/minifig-creator-wand.md`).
- [ ] Console: window filtering must go through the census op; browser and
  device operations never exercised; `_pixel_perf.sh ref` takes no label.
- [ ] 76419's microfigure auto-scales 2x but its torso group is not an NPC;
  grader false positives (wheel/tyre, hand/weapon, axle/hole overlaps).
- [ ] Door sizing/straddled-cell duplication and <3/4-scale leaf height;
  910047 sparse fill 17 %; repeated-part budget (76240 70695 x184); Tumbler
  32-LDU grain 14.5 wide vs 11.5; unused `_chase`/`_boom` presets.
- [ ] Try `%%` in one form string on a device (if it renders, only
  `bedrockInGameText()` changes). `mainVehicleOnly` exports get no walk
  measurement (deliberate).
- [ ] Keep rollback snapshots until trusted (clego
  `geograde/_window_round/before_bytes/`, 41 MB).

## Closed routes — do not reopen without new evidence

Entity-per-part instancing and a resident master part library are NO-GO
(31-48 kB per actor, no instance transforms). `MLCAD SKIP_BEGIN` is the hose;
`MLCAD HIDE` parts are alternates; `BUFEXCHG RETRIEVE` restores a snapshot.
split0 union repair makes false positives on authentic `.io`. Device
guardrails: resident ceiling 487,856 cuboids (budget 480k), ~50-100k visible
for 60 fps; every actor stops drawing at ~72 blocks on 26.51/26.52.

## Hard rules and entry points

1. No whole-model voxelization or poly_mesh on the entity path.
2. getPartDims only as an explicit, diagnosed AABB fallback.
3. No Minecraft block colours on the entity path.
4. Diagnose every part/print/transparency/pose/cluster/figure/door degradation.
5. Do not change world blocks, rideability, DeLorean behaviour, or BlockGrid
   fallback to fix entity rendering.
6. Compile each unique part once; instance it; preserve exact source transforms.

Chain: lego.ts → schem-export.ts → schem-pipeline worker →
playable-components / bedrock-scene-actors → playable-addon → placement
assets/colliders. CLI: `bun scripts/_playable_ref.ts <model> [out] --label=…
[--quality=…] [--faces=<dir>]`.

## Minifig wand (2026-09-26)

Wand worktree `agent-a548028d7bb28a5d5`, commits `1d001960`, `f2a86ea5`,
`6a77244b` (+ the docs commit). Device evidence `output/minifig-wand-0926/`
there (Saga world 925; `saga/` before, `saga2..4/` after). Findings and fixes:
add-on guide "Minifig Creator wand on the phones". The wand works by hand on the
Saga end to end; open items:
- [ ] Run GameTest `creator_wand_<id>` on the Pixel (`cmgametest`): variant
  built at `output/minifig-wand-0926/gametest-6a77244b/minifig-creator-gametest.mcaddon`
  (bind it ALONE: the polish round's 31141 GameTest variant is bound there now). Not run: the Pixel lock was held.
- [ ] Pixel by hand: a figure code pasted into the Name/code form (open, draft
  beside the view, pose, place standing, Undo, Discard seen on the Pixel in
  round 26d, `output/device-round-2026-09-26d/pixel/p33-37`).
- [ ] A released (walk) creator figure walking after the new place flow on a
  device (walk was device-proved by `creator_<id>` on 2026-09-25 only).
- [ ] `look` animation turns set-figure heads off their bodies (seen on the
  Saga on `minifig_fig1`); dropped for the creator only. `TODO(figures)`.
- Creator pack `027c2c03…` is bound again in Saga 925 and Pixel 924 (round
  26d ships it beside the set packs).

## Mini-doll faces and bodies (2026-09-26)

Dolls worktree `agent-a04a934e6ea2fce73`; craftmatic `3a1b1f45`, `d272ef5b`,
`b038d2f0`, `04308020` (+ docs); clego `c246a71d` (converter + patch tool),
`f0b0d857` (13 sources published, R2 + prod read back). Account: add-on guide
"Mini-doll faces and whole bodies". Evidence `output/dolls-0926/`: census
`census-before.*` / `census-after.*`, source line-ups `src-r2/lineups/`,
doll art sheet `face-measure/doll-art-sheet.png`, packs `packs-<commit>/`,
face art dir `output/faces-art-0926/` (minifig art of 0924b + 28 doll heads).
Rebuild the art: `python -u scripts/gen-face-art.py output/faces-art-0926 <sources…>`.
Open:
- [x] Saga (world 925, 18:13-18:43, lock taken and released): the four packs
  of `packs-c0737b89` (41732, 42703 in place over round 26c's; 43267, 11204
  new) deployed without `--exclusive`; content log 0 errors / 0 overridden.
  Evidence `output/dolls-0926/saga/`. Figure NUMBERS changed between the old
  and new packs (the stump doll now anchors first), so a true pair is matched
  by doll: `pair_42703_pink-pr0147_before-after.jpg` (blank face -> her own
  face, stars and lips), `pair_41732_fig2_before-after.jpg`. All five
  princesses of 43267 and mermaid Gabby have faces, hair, tails
  (`after_43267_*`, `after_11204_fig1.jpg`); 41732 fig1 and 43267 fig5 are
  bald (no LDraw hair mould, below). Walk: a doll walked off with its head on
  (`walk_*`). Sit: `/ride` seated `princess_43267_fig5` (`sit_1.jpg`, legs
  forward seen from the front). Everything summoned was killed; Play screen.
- [ ] Device, not captured: a side view of a seated doll's 90-degree hip bend,
  a mid-stride arm swing (faces, hair, legs seen on the Pixel in round 26d). The deploy's staging dir
  `/data/local/tmp/craftmatic-deploy-20260926-182514-46336` stays on the Saga
  (the script keeps it; removing it is file by file).
- [ ] Hair with no LDraw mould, so 7 distinct dolls are bald: `79989` (hair
  and hat, 41732), `53117` (hair and fire helmet, 42670), `35620` (long wavy
  hair with side braid, 41703); 41703's boy's `36060` hair is placed ~750 LDU
  away by the LXFML itself; 41703's beekeeper hat `69938` IS an LDraw part but
  the doll patch carries doll moulds only (extend it to headwear at a doll
  head). 41395 (Mecabricks) has no heads, two dolls no legs, hair 71 LDU off.
- [ ] Microdolls (41732's two children, `69969`/`65224`) and babies (42670)
  stay geometry: a head 68 LDU above a `doll_body` is outside the grouping
  reach and the rig has no micro-doll canon. Gabby's MerCat (`4040` head,
  `65213` microdoll mermaid body: no LDraw part) likewise.
- [ ] Torso PRINTS (the most visible gap): 39 of the 43 doll torsos in these
  13 sets have no printed LDraw file (Rebrickable keyword match), so the dolls
  wear bare skin-coloured torsos. Options: torso art from LEGO's element renders
  (the head route, on the torso front), or the garment's colour. Leg prints:
  LDraw has some (`100937p04` = 41732's `101347c01pr0179`); the converter
  prints heads only.
- [ ] Two dolls spawned overlapping in 41732 (fig2/fig3: +34 coplanar pairs
  between the two NPCs, from the SOURCE now giving both their legs - the old
  code on the new sources shows the same 178) and 43267 (fig1/fig5). Main's
  `separateFigureSpawns` (`6a82f8d0`) did NOT separate 41732's pair: the
  round 26d rebuild on `9b6118c5` still has fig2 x fig3 at 34 pairs
  (`output/device-round-2026-09-26d/render-audit.txt`). Next: why the pair is
  not seen as one figure inside another.
- [ ] Doll art: the far half is mirrored from the near eye (asymmetric prints
  come out symmetric there) and a seam or a shading patch remains on about a
  third of the 28 heads (`face-measure/doll-art-sheet.png`); 28649pr0016 fits
  at pitch -20 and reads wrong. Gold on nougat skin is lost.
- [ ] In-app `.lxf` path: `FIGURE_TURN` (the 5828 hair) is converter-only.

## Seating (2026-09-27, merged `worktree-agent-a123ff9c…`)

Every place a figure sits is in the export report's seat census
(`engine/seat-census.ts`); guide: docs/bedrock-addon-guide.md "Where the
player sits". 45 sets (40 favourites + 5 Gabby): places the player can sit
153/170 -> **160/162** (raw parts 153/176 -> 170/172). Evidence in the
worktree `output/seat-audit-0927/` (`final/audit.md`, `veh-final.log`,
`sweep/` 40/40, `ix.log` 0 FAIL). Rules: a ship's wheel steers, the driver
sits at the wheel, a source-seated figure proves a seat and yields it to a
player within 2.5 blocks, one measured eye height 1.12 (coaster included),
boats face bow-first, a boat's driver is never under its hull (60221 on
deck), 76286's pilot fits from 100 %.
- [x] Round 2026-09-28a (`ed25bf51`, both phones, content log 0/0; zip
  `output/device-round-2026-09-28a/craftmatic-packs-ed25bf51.zip`, sha256
  1801142e...; evidence `saga/`, `pixel/` there): 10365 rider at the helm by
  the stern lanterns, drives bow-first; 76286 pilot drawn in the cockpit at
  100 %; a seated 10261 kiosk figure stands up when the player comes within
  2.5 blocks and the player sits; 10261 close-up at 2-5 blocks shows no
  stripes or missing faces.
- [ ] 10365 floated ~3 blocks over the water (Saga probe 2026-09-28,
  `output/probe-0928-float/`: CMVT y -61.3 = surface -60.1 - draft 1.2, but
  the lowest DRAWN point was +2.86 over the origin). Fixed offline, not yet
  on a device: (1) an entity's vertical bounds and floor read where a rotated
  bone's cuboid is DRAWN, not its stored unrotated box (10365's drawn bottom
  0.00 over the origin, was 2.86; `scripts/_drawn_floor.ts`); (2) a boat's
  draft is its keel (the largest part's bottom, `keelBlocks`) plus the
  immersion, so its stand posts go under and the hull sits 1.2 deep; (3) the
  runtime's water scan follows the waterline (origin + draft), not the
  origin, or a deep draft read each lower water block as the top (host test).
  Across (x, z) the stored boxes still set the centre (drawn boxes moved 51
  figures 0.26-0.55 blocks off their feet); `TODO(bounds)` for vehicle
  footprints. Favourites: 452 of 452 yaw-0 actors keep their world span
  (`--world`), driver seats keep their source, 40/40 export, 0 doorway FAIL.
  Next device round: 10365 on a /fill pool, hull in the water.
- [ ] 76286's pilot sits at a REAR window: the Saga probe (2026-09-28,
  `output/probe-0928-float/`) measured its pointed nose at world +z and the
  chase camera behind the engine rings, so its facing (-z, inferred) is RIGHT.
  The seat comes from `canopy-parts`, i.e. 84954, a windscreen mould set as a
  rear window aft of the engines (source z 371 of -203..554); first person
  looks forward down the cabin to the two real pilot seats (riderAt eye
  0, 4.5, -3.66). A facing "fix" (b733c029) turned it round and was undone.
  Tried and dropped (2026-09-28): glass aft of centre is a rear window
  (75301's canopy is aft of its long nose too), glass behind the glow
  centroid, behind every glow part (the Milano has a small dish aft of its
  window), behind the area-weighted glow (75301 still lost its canopy). No
  glow rule separates the two. Next: the seat from its brick-built front
  seats, or a recorded seat with this evidence.
- [ ] 60221 rider is at deck height but at the hull's side edge (seat x 1.09);
  looking down from the eye shows water. Tried 2026-09-29: glass-derived eyes on
  the vehicle's centreline - 60221's centre is solid cabin (rider then hidden
  to 400 %, torso 34 % inside) and 60405's bbox centre is off its body; dropped.
- [ ] 10261 kiosk figure retake: the runtime retakes a seat only with no player
  within 2.5 blocks of it; re-check on a device standing well away (the probe
  may have stayed beside it). Host sim covers the retake.
- [ ] Not checked on a device: a coaster ride at eye 1.12; a 76457 NPC.
- [ ] Left: 60446's second figure stays in the vehicle geometry (no
  passenger seat, `TODO(seat-passenger-figures)`); 75397's second steering
  spot is not a seat. 42092 (Technic, 0.9 scale) keeps the eye in the hull
  at every size - not a minifig cabin.
- [ ] GameTest drive on the Pixel (`bun scripts/_gametest_pack.ts <pack>
  --only=vehicles`, world `cmgametest`) to confirm seating did not change
  driving.

## Gabby sets (2026-09-26)

10796 Kitty Care Ear, 10797 Party Room, 10788 Dollhouse, 10786 Ship & Spa, 11204
Aquarium Adventure. Worktree `agent-afae0705` (branch `worktree-agent-afae0705e4b49f559`);
evidence `output/gabby-0926/` there. Guide: docs/bedrock-addon-guide.md "Gabby's Dollhouse".

- [x] Sources: DbixConvV3 is every set's pick (renders `sheets/`, box art `boxart/`).
  Published (clego `5efac7c4` converter, `698cd61a` index; R2 + prod sha readback
  `src-fix/readback.json`): 10786 hull 28925c06 white/purple + life jacket bl_24184,
  LEGOID colours for 10788/10797/11204. The mini-doll round (`f0b0d857`) then
  republished all five with whole dolls on top; the worktree index is clego's copy.
- [x] Code (`8c14c181`, `c345c0de`, `ebb20563`): mini-doll scale cue; "Ship & Spa"
  is a scene; scene vehicles keep deck props; slides and lifts ride
  (`bedrock-rides.ts`, `scripts/rides.js`); swings are seats; a canopy on its
  handle is a lid. Favourites sweep vs `28a5baf0` (`sweep-base/`,
  `sweep-after2/`): 40/40 OK; changes: slides in 41395, 41703, 42652 (2);
  10261's 18990 canopy is a lid; 910047's boat and car keep 3 props they
  dropped; two false lifts (10303, 10341) fixed in `c345c0de` (re-swept
  `sweep-after3/`: no lift).
- [x] Packs `output/gabby-0926/packs-ebb20563/` + `gabby-packs-5d58c67e.zip`
  (sha256 5d58c67ea02475fcad293049151842d4e36a37a6d3a972ae6a2a62b328201a88).
  `_mcaddon_check` 5/5; render audit <= 0.35 block faces; no substituted,
  unresolved or bbox parts; no coarsening.
- [x] Device, content log 0 errors / 0 overridden in every session. Pixel 924
  (`pixel/REPORT.md`): all five placed; 10796 slide ran to the foot; 10788 lift
  moved up and down (r2); on ebb20563 the view during the lift ride is no longer a
  solid wall colour (r3), but that ride set the rider only 0.7 blocks higher. Saga 925 (`saga/REPORT.md`, packs 18837c0c): 10788 lift up, up, down with
  clean dismounts; 10797 slide; 10786 boat boards (aground on grass, as expected).
  Saga r2 (ebb20563): deployed, content log 0/0; its `/ride ... c=1` took the
  nearest ride seat, which was 10788's slide ("Wheee!"), and it ran.
- [ ] Not seen working on a device: 11204's chest, the swing seat, the carts,
  10797's turntable and stool, the drawers. (11204's dome opens and closes by a
  tap from ~3 blocks on both phones, round 26d.) Pixel r3: re-boarding the lift from the
  same spot re-seated the parked car without a trip (host sim
  `lift_sim.ts` cycles every ride; not explained).
- [ ] The cats have no LDraw bodies (65213, 102297, 5690-5692, 3862): MerCat's head
  4040 stands alone; do not invent geometry.
- [ ] 10796/10797/10786/11204 are staged captures: builds stand in a row.
- [ ] Prod serves the old index until craftmatic deploys; the five files are live.
- [ ] clego `dbix_reconvert_summary.json` carries uncommitted entries from this
  round's trial reconversions (shared file, left as is).

## Nimbus follow-ups after the Pixel re-check (worktree agent-a666ee99b, 2026-09-29)

The Pixel re-check (`output/nimbus-pixel-0929/_notes.txt`) passed the hint,
the HUD speed, the dive and the float-down; four follow-ups are fixed here,
tests first (`test/vehicle-driver.test.ts`, `test/placement-seating.test.ts`,
`test/nimbus-fixture.test.ts`, `test/playable-addon.test.ts`), evidence
`output/nimbus-fix2-0929/`. Add-on guide, "Flyer mounts and companions",
"Pixel re-check"; physics spec §4.6 and §9.
- [x] Device (Pixel + Saga 29d): cruise 13.1 / 12.5 blocks/s at 0.09 -> now
  0.0725 (re-measure next round); remount hint and no false seat line PASS.
- [x] `fly` lines: SOLVED - `interactive_sounds.block_sounds.normal` =
  vanilla's events + `fly: ""` (Saga A/B: 0 in every window), shipped in
  `7591ccc1` for every pack with an entity; per-entity entries removed.
  Unknown: whether the key replaces or merges vanilla's (`TODO(fly-sound)`).

## Doors fix after Saga round 29c (worktree `agent-a9d41e0a221ddc20b`, 2026-09-29/30)

Commits `cb8e851a` (the first agent's WIP) + `db994f40`, `448fc3db`,
`df580c19`. Findings: `docs/bedrock-interactivity.md`, "The doorway's floor,
a floor's top, and the device's line". Evidence: the worktree's
`output/doors-fix-0929/` (probes in `tools/`) and `output/doors-fix-0929b/`
(`packs-448fc3db/` = the 29d round rebuilt, `verdicts/*.json` + `verdict_diff.py`,
`trace_door.ts`, `trace_line.ts`, `sweep/`). Gates at `df580c19`: both
typechecks, `bun run test` 2822 passed / 31 skipped, physics spec current,
passability 0 FAIL (4 rows changed, all 910004 Door 3 -> SEALED), sweep 6/6
with `_mcaddon_check` valid.
- (A) 10326 Door 1: the device's fall is the model's (door 2.6 over the base
  plate at the model's front edge, no steps in the source; the threshold is
  intact in every pack). Fixed: the phantom tread the walk stood on.
- (B) 910004 Door 3: the model's (platform under a 1.56-1.75 ceiling); SEALED.
- (D) FIGURE_RETAKE_NO_SEAT: `craftmatic:fig_seating` mark from spawn to the
  placement's seating pass. Probably also the "figure 4 could not take its
  seat" line (the runtime's retake seating fig4 before the placement's pass
  did): not proved, the reason text was not captured.
- [ ] Device: 10326 Door 1 walk-out at x 10.67 (expect the new invisible
  1-block ledge at the doorway's level, then the model's edge), 41732 Door 3
  both ways (stoop kept), 10261 placement: no FIGURE_RETAKE_NO_SEAT in the
  content log, the kiosk figure seated.
- [ ] 10022 Door 1 reads OK at 150/200 % via a ledge on the car's side
  (main: ONE-WAY); not judged against the model.

## Headless Bedrock simulator (2026-09-30, worktree `agent-ab277014785c1263d`)

`web/src/sim` + `bun scripts/sim.ts`, guide `docs/sim-engine.md` (tiers:
validators -> simulator -> GameTest -> short tap round). Loads a built pack as
shipped, runs ALL its scripts unmodified against a `@minecraft/server` mock
(unmodelled API recorded, never passed), plays a child's session with
invariants. Commits `22cf0417`..`19a91eae`; gates at `19a91eae`: both
typechecks, physics spec current; `bun run test` 2845 passed / 31 skipped at
`a641f6a4` (sim suite `test/sim-engine.test.ts` 23 + the placement host's 287
re-run after the last fixes). Evidence `output/sim-regress-449abd0e/`
(regression packs built from `449abd0e`, `regressions.md|json`) and
`output/sim-favourites-449abd0e/` (40 favourites, `child-play.md|json|log`,
`child-play-summary.txt`).
- Regression set (`bun scripts/sim.ts --scenario=regressions --new=<dir>`):
  9 of 10 reproduce on the packs the device ran and pass (or, for the two
  doors, reproduce attributed to the MODEL) on current builds. Not
  reproduced: 10797's car under an overhang (the Saga's overhang is not
  recorded; neither the model's overhangs nor a fixture of the host test's
  geometry made the old ground scan fail).
- Favourites child play triaged (2026-09-30, worktree `agent-a92b1e56f92bc2094`,
  commits `e7355bff`..HEAD; evidence `output/sim-triage-0930/` in that tree:
  `base-sim-on-base-packs.json` = before, `final-child-play.json|md` = after,
  `probes/` the scripts). Before 144 pass / 56 fail, after 197 / 3 (packs
  built from `4db40e56`, the three ride packs from `72c8c619`; `_ix_passability` 0 FAIL, 40/40
  `_mcaddon_check` OK). Classes and fixes in docs/sim-engine.md "Doorway
  attribution" and the commit messages. Open:
  - [ ] 29d set rebuilt (`packs-29d-rebuild2`): 10797 slide set-down still
    0.18 inside `collider_f9`; 11204 slide 0.443 over the drawn chute (not
    the run-out: check its frame like 42652's); 10796 slide 0.206 (limit 0.2,
    `TODO(sim-slide)`); 10796 car_2 driven ~100 blocks off stays after Undo
    (Undo sees loaded entities only); 10796 cars 13/15 and 10/15 views.
  - [ ] Device-only: `teleport-into-floor` (29d Pixel read y -56, not the slab
    top: a GameTest teleporting 0.2-0.4 into a slab settles it) and
    `dismount-free-spot` (assumed).

## Hop (2026-09-30, worktree `agent-a67a945e8cc86f24a`)

Fly or drive into another mountable and ride it (user request for the
5-year-old). One runtime, `web/src/engine/bedrock-ride-hop.ts` ->
`BP/scripts/hop.js` in every pack with a driveable; slide set-downs in
`rides.js`; coaster cars carry train/rank tags; a scripted plane left by a
hop hovers (`VEHICLE_DYNAMIC.hold`). Design: physics spec §4.8, add-on guide
"Hop", sim-engine "Hop". Commits `c7c20023`, `d16ef785`, `196360e2`.
Evidence `output/hop-0930/` in that worktree: packs `packs-196360e2/`
(11 sets, one at a time, clean stamp), `mcaddon-check-196360e2.txt` (11 OK),
`hop-196360e2.log|json|md` + `hop-10797-196360e2.*` (4/4 pass),
`regressions-196360e2.*`, `childplay-196360e2.*`, `hop-census-196360e2.txt`,
`gametest-nimbus-196360e2/` (flyer GameTest with the hop phase), `tools/`.
- Offline: `test/bedrock-ride-hop.test.ts` 11 pass; Nimbus into 10261's
  train at 17.6 blocks/s met car rank 1, seated in rank 0, coaster camera
  next tick, cloud moved 0; full train flown through; 10788 + 42639 and 10797
  slide into a parked car; 0 unintended hops in 11 packs' child play.
- Regressions on the hop packs: every case OK, `door1-10326` now expects
  `pass` (ledge kept by the user 2026-09-30).
- [ ] Device: Nimbus (or a plane) into 10261's moving train: which car
  seats the child, whether the coaster camera takes over without a flash,
  the cloud hovering where left; a car at 10797's slide foot. Quirks
  assumed: `rider-seat-order`, `add-rider-after-eject`, `aabb-is-collision-box`.
- [ ] GameTest `flyer_<id>` now records `hop` (second cloud swept through
  the first); run it on the Pixel (`cmgametest`).
- [ ] 10788 + 42639: the car parked at the slide foot cannot drive out (the
  slide ends on an upper floor); a model question, not the hop's.

## Access steps (2026-09-30, worktree `agent-a44a9ee098a094474`)

Invisible half-block stairs up to doors hung more than a jump over the
ground, straight out or turning along the facade, with the grid widened past
the model's edge where a raised door faces out (at most 7 blocks, dropped
again when no stair uses it). Design and numbers: docs/bedrock-interactivity.md
"Access steps". Commits `373445c7`, `0de83c83`, `7f7723fa` (+ docs). Evidence
`output/access-steps-0930/` in that worktree: `sweep-base2/` (base `dc699e3e`,
built from an archive of the base tree in `base-src/`; `sweep-before/` is
CONTAMINATED - mixed builds, ignore) vs `sweep-after3/` (`7f7723fa`),
`pass-base.json` / `pass-after3.json` + `verdict-diff3.txt`, `stairs-after3.txt`,
`unreached-100.txt`, `sim-base.*` / `sim-after3.*`, regression packs
`packs-7f7723fa/` (6 packs, round labels, `_mcaddon_check` 6/6, `regressions.md`:
every case OK, `door1-10326` now `pass`), probes in `tools/`.
- Passability (40 favourites, 100-400 %, turns 0/90): OK rows +2/+2/+2/+3/+4,
  ONE-WAY 2->0 at 100 and 150 %, STEP 13->10 and 14->10 at 300/400 %, 0 FAIL,
  no OK row worse. 41395 Door 1 ONE-WAY/STEP -> OK at every size.
  Child play 198/200 before and after (same two driver-view fails).
- [ ] Device: walk up 10326 Door 1's stair on the round's pack
  (`packs-7f7723fa/10326-natural-history-museum.mcaddon`: 6 treads straight
  out of each leaf column, the model 6 blocks in from the pinned corner) and
  41395 Door 1's (margin 3 at low x); a turning stair (42663 Door 1, 31141
  Door 2's back); a scaled threshold climb at 150-200 % (31141 Door 2 front).
  Half-block invisible risers and turning on one are unproven on both phones.
- [ ] Figures may now roam down a stair into the margin (their area is the
  widened footprint): watch a 10326 placement for figures outside the model.
- [ ] `TODO(access-steps)`: no stair for a door whose INSIDE floor is out of
  reach (the outside-only flood refuses it); the margin is decided from the
  scene's door leaves only (a brick-built door is never widened for).
- 26 doorways stay not OK at 100 %/0 (`unreached-100.txt`): the model's
  geometry either side, diagonal leaves (off-axis), 42663's van, 910004 Door
  3's headroom, 71043's microscale doors - the 2026-09-29 causes; report,
  do not hack.

## Cockpit view (2026-09-30, worktree `agent-a3760e662cc5224f1`)

42639's cockpit view (Pixel 30f, two thirds its own teal body). Root causes
and the rule: add-on guide "The driver's eye sees the road ahead". Commits
`f35cd5c5` (registry quote escape, same as main's `1a119917`), `9759f0bf`
(seat x turned with the geometry, wheel eye aft along the vehicle, `AHEAD`
for every seat, sim guard on the same rule), `c3f77f69` (regression
`cockpit-occluded-42639`, console entry, docs), `40fd7d54` (a boat's wheel
under the keel is stowed). Evidence `output/cockpit-0930/` in this worktree:
`packs-40fd7d54/` (42639, 60380, 42172, 10797; round labels + faces, one at a
time, clean stamp), `mcaddon-check-40fd7d54.txt` (4/4 OK),
`views-40fd7d54/` (offline hotbar-9 pictures), `cockpit-before-after.jpg`
(round 30f pack left, fix right), `childplay-40fd7d54.*` (19/20: the 10797
slide set-down in `collider_f9`, the same on the 30f pack),
`regressions-40fd7d54.*` (the car cases OK; the other cases' packs were not
built), `audit-base-f35cd5c5/` vs `audit-40fd7d54/` (vehicle audit, 61 sets,
41 rideables, + `views/`), `audit-diff-f35cd5c5-40fd7d54.txt`,
`plan-vs-drawn-40fd7d54.txt`.
- Drawn horizon (`AHEAD` over the drawn geometry, `_cockpit_view.ts`): not
  all clear 23/41 rideables -> 14/41. Fixed: 42639 0/6->6/6, 41395 0->6,
  10365 2->6, 10497 0->6, 60198 car_2 0->6, 60253 3->6, 60367 4->6, 70618
  5->6, 75892 0->6, 60221 5->6; 42172 and 10797 unchanged (6/6). After the x
  fix the compiler's own horizon score equals the simulator's on 40/41
  (76139: 6 vs 4, rotated-cube bounds).
- [ ] Device: the cockpit view (hotbar 9) of 42639 (eye on the wheel's line,
  the rim just under the horizon, the raised door at the left) and 60380
  (in the cab now, not outside its wall); any off-centre seat moved to the
  other side (22 rideables changed: `audit-diff-*.txt`).
- [ ] 60446 now FAILS the horizon (0/6): its seat is the source's pilot's,
  inside the craft, whose torso faces ~35 degrees off the inferred nose (+x)
  at a side window; before, the mirrored seat floated the rider outside the
  craft (6/6 of sky). Facing or pilot-direction question, not the seat.
- Still flagged: superseded by "Cockpit fallback" below (13 of those 14 now
  see the horizon).
- Not changed: every compiled seat's `lock_rider_rotation: 0` (the device's
  "look drags do not move" the cockpit view).

## Cockpit fallback (2026-09-30, worktree `agent-a46e1a84740d559db`)

Commits `8b765dbd` (`driverSeesOut` = AHEAD + SIDES, `AHEAD_FALLBACK`, sim
invariant on the same rule, regressions `cockpit-side-panel-42639` and
`cockpit-in-hull-76286`), `8aa1425c` (SIDES counts only a panel within 1
block). Design + numbers: add-on guide "The view to either side, and when
no eye in the cabin sees ahead". Evidence `output/cockpit-fallback-0930/`
in that worktree: `packs-8aa1425c/` (76286, 42639, 60380, 42172, 10797,
7140, 60221; 30g labels + faces, one at a time, stamp clean),
`mcaddon-check-8aa1425c.txt` (7/7 OK), `views-30g/` vs `views-8aa1425c/`,
`cockpit-before-after-8aa1425c.jpg`, `regressions-8aa1425c.log` (car
cases OK; FAIL lines are only packs not built this round), the audit
`audit-base-40fd7d54/` vs `audit-8aa1425c/` + `audit-diff-*.txt`,
`fallback-sheet-8aa1425c.jpg`. Rebuild: `bash output/cockpit-fallback-0930/build.sh`.
- [ ] Device: hotbar 9 on 76286 (eye 3.1 over the rear-window seat, the
  ship's back and horizon ahead, rider hidden), 42639 (eye 0.4 higher, the
  door's top under the horizon, body still drawn); 60380 / 42172 / 7140 /
  60221 / 10797 are unchanged by construction (same eyes, all 28 side rays
  clear).
- [ ] 31109's fallback eye is 10.2 blocks up (over the mast tops; any lower
  eye's horizon is in its sails): judge on the device whether a child
  prefers that to the helm. 6286 +5.7, 75397 +6.3, 60266 +4.1 likewise.
- [ ] Ships and boats that took the fallback lose their drawn captain in the
  chase view (body hidden at every size). `TODO(cockpit-camera)`: a camera
  offset from the seat instead of moving it - needs a device probe of a
  client-side offset camera (a free camera lags ~3.5 ticks).
- [ ] Not seeing out after the fix (5/41): 76139 (plan 6/6, drawn 4/6,
  rotated-cube bounds), 10295 and 60367 sub3/sub6 (pillars/cabin walls
  within a block no in-cabin point clears), 60266 (fallback eye sees ahead,
  a panel at its right).

## User shots triage (2026-10-01, worktree `agent-ae8894e29e46f765f`)

Four phone shots (`output/user-shots-0930/1-4.jpg`, round 30f-30i packs); evidence
`output/user-shots-triage-0930/` (main checkout), packs `packs-03ede33b/` (4) and
`round-f320f3ca/` (full round list, labels as 30i, uuids unchanged).
- FIXED `6980474e` 42172 body striped / wheel seen through: box-UV floor on a
  vehicle (22 % of the car's surface dropped; every kind now box-UV safe,
  `drawnCubeBox`; `42172-device-before-after.png`).
- FIXED `20cd821a` 10788's orange piece on the grass = the brick separator
  (96874) DBIX places beside the model; dropped from every export.
- FIXED `03ede33b` the huge name tag (every placed entity had nameTag = label)
  and the label's double space (display only; uuid unchanged).
- MODEL, not a bug: 10788's slide sits inside the playroom against its side
  window as in the real set (`10788-slide-vs-reference.png`); 76417's street plate
  is flat (y 17.06, perspective), its "floating black stack" is shell geometry
  connected to the street in the source (no figure part; the street lamp
  island 4740/37776/18041/3062b next to it touches nothing in the source).
- [ ] 76457 figures + wands/broom/tray on the grass = the DBIX display LINE-UP
  (12 figures in a row past the last building on no part, display wands lying
  at y 0 in front of each, `76457-lineup.png`); Harry's "chest wand" is one of
  those. Follow-up design: relocate a line-up (>= 3 figures on no part, in a
  row) onto the model's reachable floors and give or drop its display props;
  blocker: fig2/9/12 robes are not taken by the rig (legs synthesised, robe left
  in the shell) - fix that first or the robes stay on the grass.
- [ ] 42172 "sunk in sand": the car spawns at the pin's floor; the pit is the
  wand clearing the footprint box. Consider not clearing terrain for a
  vehicle-only pack (vehicle runtime owner).
- Before, round 30i (`box-uv-before-30i.txt`, worst entity per pack): 1.4-34.8 %
  of visible surface dropped (60380 34.8, 10797 30.6, 42172 22.0, 10303 20.0).
  After: `round-f320f3ca/` 22/22 + creator pass `_mcaddon_check` (which now fails
  ANY sub-unit box-UV cube); sim regressions all OK, same verdicts as 30i
  (`sim-regressions.log`). Not deployed.
- [ ] Device look at a shell/vehicle with box-UV-safe cubes (offline 0.0 % lost;
  only figures were device-proved). Ship `round-f320f3ca/` as the next round.

## Audit 2026-11-15 door findings, second wave (A-04, A-06, A-11, A-20) - branch `audit-doors2`, NOT merged
Worktree `.worktrees/audit-doors2` (from e7da6e47, first wave merged). Evidence: its `output/doors2/` (fail-first and
pass logs, sims), packs `output/base3/` (e7da6e47, built from `output/base-tree-e7da/`, an archive of the base) and
`output/fix4/` (branch head) for 910004 76419 21063 10326 11371 42670 71040 41732 80049 21318 910032.
- DONE: clearance proposes a floor + wall form for a floor plate under sparse furniture: under a gap no player fits
  (rule 1's low-gap exception, wall raised to the block top) and under open sky unless it is a doorway's landing
  (rule 4's furniture exception, `furnitureTops`); the per-size carve reads such a raised form as a trim
  (`colliderCarveSource`). 910004 Door 5 at 200 % passes (regression `doorway-clear-910004-200-door5` no longer
  open); 42670 Garage door 1 is OK at 100 % (row removed from `FAVOURITE_DOORWAYS_NOT_OK_AT_100`).
- Measured base3 -> fix4: sim 50-400 % 132 scenarios 1 -> 0 failed; `_clearance_report --sizes=100,200` reach at
  100 % 3,188.5 -> 3,253 blocks², rooms reached 157 -> 168, doorways OK 33 -> 34 / SEALED 12 -> 11; at 200 % reach
  4,445 -> 4,457, rooms 341 -> 345 (21318 at 200 % 13 -> 10 and 910032 25 -> 24 rooms reached: phantom tops trimmed,
  not checked one by one); the three SCALE-06 `_walk_line.ts` lines identical; regressions 9 tested, 0 failed.
- DONE: `sim --walk` names where a pack-kept route leaves the colliders' walk (`TapReach.blame`); the model route
  reads closed doorway leaves as drawn (10326 Door 4 was the sim's: ceiling 0). The sim child answers the wand's
  held-player prompt (A-06); 77092 / 42670 / 910032 at 50 % turned 90 already passed at e7da6e47.
- OPEN `TODO(clearance-tight-910032)`: 910032 Door 4 SEALED. 2026-11-19 (gen-clear): the doorway rescue
  (`DoorwayRescue`, judge refused walkable-top trims near a not-OK doorway by its own walk) was built for it and does
  not open it - all refused trims together leave it SEALED; the landing cells (2,0,5)/(2,0,6) are on the + side the
  walk already passes. The - side is a dining nook; its only spot past SIDE_CLEARANCE is the bench top (1.125),
  reached from the doorway column under the lintel (cell (3,2,4)); the column walk needs 1.8 headroom there. With
  the lintel removed (scratch probe) it reads OK. Next: decide in interactive-walk.ts whether a jump that ends
  clear of a lintel may start under it - and check on a device whether a player gets onto the bench at all. The
  rescue opened 6194's Door 1 (a non-favourite regression pack) and no favourite.
- OPEN `TODO(walk-attribution)` (ceilings in `FAVOURITE_DOOR_ROUTES_PACK_AT_100`): 11371 Doors 2/4 - the corner
  post's band is fixed (corner-square forms, gen-clear 2026-11-19); the walked route now leaves the colliders at
  (26.5,-1.5)->(25.7,-1.3) at turn 0 (grid (19, 2..3, 5): a part's layer box x 0..13, z 0..12 the drawn route stands
  inside) and at a plate 1.25 over the ground at turn 90 (world 13,-59,0);
  42670 Door 3 - a threshold stair's treads across the ground route along the facade; 71040 Door 1 - an overhang's
  layer box 0.1 inside the drawn route.
- TRACED 2026-11-19 (gen-brickdoor): 10354 / 42639 / 910049 brick-built doors have no provable hinge line (see
  "Start here"); 43267's 40066 are one-piece moulded doors (static is right).
- Pre-existing at e7da6e47, not this branch: `test/favourites-aabb.test.ts` and `test/favourites-floaters.test.ts`
  fail on this machine's corpus (75397's four boxed ids now resolve; same failure in the e7da6e47 archive).
- OPEN (first wave, device): `_ix_passability` at 200 % shows 2 informational HOLE rows that START under the floor
  (41703 Door 1 5.5, 42670 Garage door 1 2.63) since the 200 % doorway carve removed invisible slabs over nothing
  drawn past a ledge; check on a device whether a player walking out there should get a rail.
