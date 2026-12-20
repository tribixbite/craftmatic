# Testing and browser automation

Read before validating renderer, resolver, alignment, or exporter changes. PDF-specific test harness requirements are in [PDF reconstruction](pdf-pipeline-guide.md); device QA is in [Bedrock add-ons](bedrock-addon-guide.md).

[Project guide](../CLAUDE.md). Paths in code spans are relative to the repository root unless explicitly qualified.

- Build: `bun run build:web`. Tests: `bun run test` (Vitest; bare `bun test` invokes a different runner). LEGO unit tests are **offline + deterministic** — `test/ldraw-parser.test.ts` (transforms/steps/primitives), `test/io-zip.test.ts` (ZipCrypto + WinZip-AES decrypt, validated against Node's own crypto as an oracle — no large `.io` fixtures), `test/lego-colors.test.ts` (the don't-conflate-colour-systems invariant), and `test/ldraw-geometry.test.ts` (**geometry regression**: `resolvePartGeometry` triangle/edge/winding/transform signature, GPU-free via a mocked `fetch` serving synthetic `.dat` — the de-risked stand-in for visual regression), and `test/ldraw-frame.test.ts` (**the LDraw → scene/grid frame is a ROTATION**: `det = +scale³·det(R)` on the viewer's instance matrix, a printed-glyph winding check from the printed side, a baked STL's facets all outward, and the grid, `SHELL_FRAME`, `yawForFacing`, Java display entities and stair facings on the same half turn about X — the reflection that mirrored every model until 2026-09-22 cannot return silently). Export-side offline suites: `test/schem-pipeline.test.ts` (the shared export module's grid path — byte-identical to a direct encode, no re-voxelization), `test/schem-settings.test.ts` (resolution planning vs the legacy ladder as an oracle), `test/light-fill.test.ts` (sealed room lit / open porch untouched), `test/palette-lint.test.ts` (every emitted block id is a real Minecraft block), `test/schem-seeded-geometry.test.ts` (the seeded resolver short-circuits fetch and matches the networked bytes; per-part progress advances; geometry is independent of fetch timing). Prefer this pattern over the network-fetching `test/lego-pipeline.test.ts` (and the flaky live-API `test/import-*` tests). Two more from the 2026-09-08 audit: `test/part-cache-revision.test.ts` (persistent-cache identity + transitive geometry invalidation, over a fake IndexedDB that survives `vi.resetModules()` — the WARM-browser path, not an incognito one) and `test/schem-real-set.test.ts` (real set through the real export pipeline; skips without the local corpus).
## The tiers of evidence for a Bedrock pack (2026-09-30)

For spatial-shell/export changes, the focused source gate is
`bun run test test/bedrock-building-shell.test.ts test/playable-addon.test.ts test/bedrock-placement-size.test.ts test/bedrock-placement-undo-reload.test.ts test/sim-engine.test.ts test/ldraw-round-facets.test.ts`.
It checks cube/material/UV conservation, rotated/inflated local rebasing,
normal size/placement and persistent Undo/reload, actual actor scale in
snapshots, and conservative facet selection. Inspect the exported pack's
`spatialShell` diagnostics for actual IDs/counts/radii and compare its world
geometry against the baseline. These gates do not prove native culling or
lighting; those require a camera near geometry but beyond the old shell root's
draw range, station lighting/alignment, and complete native Undo.

Answer a question at the cheapest tier that can answer it:

1. **Validators** (seconds): `python scripts/_mcaddon_check.py <pack>`,
   `bun scripts/_ix_passability.ts`, `bun scripts/_render_fault_audit.ts`,
   `bun scripts/_physics_spec_check.ts` - is the pack well-formed, is the
   MODEL passable over its shipped colliders.
2. **The headless simulator** (seconds per pack, [sim engine](sim-engine.md)):
   `bun scripts/sim.ts <packs>` runs the pack's scripts unmodified, all
   together, against a `@minecraft/server` mock over the pack's own world, and
   plays a child's session (place at 100/150 percent and turns 0/90, tap every
   part, walk every doorway, ride, drive, fly, let figures live 5 minutes,
   Undo) with invariants every tick. `--scenario=regressions --new=<builds>`
   re-judges the device-bug regression set; `test/sim-engine.test.ts` runs it
   in `bun run test` where the round packs are on the machine. An `unknown`
   result means scripts reached API the mock does not model - never a pass.
   A vehicle course selecting zero scripted vehicles exits nonzero as
   `NOT TESTED`; selected regressions missing either pack do the same. Use
   `--only` for an intentional subset and report that subset. Render-fault
   audit output is a measurement of remaining overlaps, not a green gate.
   An old regression pack that does not reproduce its recorded symptom is
   also NOT TESTED, even when the new pack passes. Hop scenarios reject an
   empty selection and unmodelled execution just like child-play and courses.
   Unreadable packs and unmodelled/error scenarios also make the CLI fail,
   even when another pack in the same command passed.
   The runtime unit tests use the same engine: `test/_sim-host.ts`
   (`simHost`) loads one serialised runtime with its definitions as a pack
   and fails a test on a script error, an unmodelled member or a refused
   definition. Write a new runtime test on it, never on a hand-rolled fake of
   the API (the GameTest harness's fake is the one left, `TODO(sim-gametest)`).
   **The favourites gate is `bun scripts/_favourites_gate.ts --build --with-gabby`**
   (PROC-19, audit A-16): the sweep under LEGO-tab labels and regression stems,
   then child play at `--sizes=50,100,150,200,400` (`FAVOURITES_GATE_SIZES`),
   `--scenario=vehicles` and `--scenario=regressions --new=<dir>` over the same
   directory, one report at `<dir>/gate.md` (default dir
   `output/favgate-<head>`; without `--build` it judges the packs already
   there; named sets narrow it). Plain `sim.ts` places only 100 and 150
   percent, kept quick for development: over the 2026-11-15 sweep it passed
   240 of 240 while 27 of 320 scenarios at 50, 200 and 400 failed in 15 packs.
   A favourites claim is the gate's verdict, never the default sim's.
3. **GameTest** on the Pixel (below): the real engine, unattended.
4. **A short tap round** on the phones: only what a person must see
   (rendering, culling, form text, camera feel, sound).

## Two QA surfaces built 2026-09-22 — use them before the phone

Every semantic question in the September coaster rounds cost a 20-90 minute
device round: are the riders in the car, is the station walkable, did the
treads help, is the model drawn at 60 blocks. Most were answerable offline.
These two surfaces exist to answer them in seconds. Neither replaces the
device: neither can prove Bedrock's rendering, its per-actor render cull, form
text, ride physics, rider retention or memory.

The current Walker dismount restores the saved pre-boarding player state;
it does not exercise a scenery seat's native fallback or recovery watcher.
Use a headless real-pack direct mount → Sneak → simulated walking scenario
for that question. The 10796 regression in `test/bedrock-figure-life.test.ts` catches
a landing that fits the body but traps it in a small pocket; static overlap
checks and ordinary child-play alone missed it. An always-offline runtime
fixture also guards the recovery policy when the source pack is unavailable.
A Creative recording with uncaptured flight state proves collision escape,
not gravity (native physics checks: "Saga input" below).

### The operator console — `bun run console` (`tools/console/`)

http://127.0.0.1:4600. From a phone on the LAN: `bun run console --host 0.0.0.0`
and open `http://<this machine's LAN address>:4600` (verified 2026-10-08:
200 from the 192.168.x address). It spawns real scripts on this machine for
whoever reaches it, so open it only on a trusted network.
**`tools/console/inventory.ts` is the cheat sheet and the
single source of truth**: 43 operations, each with what it answers, its real
argv template with options read from that script's own argument parsing, how
its output is parsed, where its evidence lands and roughly how long it takes.
A further 15 script families are listed as deliberately NOT wired, with reasons,
so the omissions are legible. Add an operation there, not in the UI.

It SPAWNS the real entry points — nothing is reimplemented — and shows the
exact command line before running, so it teaches the CLI. A test enforces that:
every declared flag must appear in the target script's source and every entry
point must exist on disk.

Select one model or a batch: the model index filtered by set, name, free text,
year, part count, source type, `asm` state, severity and tier; a pasted or
uploaded CSV; or the packs under `output/`. The match count updates before
anything runs. Results export to CSV/JSON **carrying the filter that produced
them**, so a run is reproducible. Runs stream, survive a server restart, and
are cancellable.

Two guards worth keeping: batch dispatch pauses above 85 % CPU, sampled from
`os.cpus()` because `loadavg` reads 0 on Windows (a stray load generator cost
this project a day); and anything that publishes to R2, writes the index or
touches the device is separated, requires typing the operation id, and defaults
to `--dry-run`.

Known gaps: the index's `defects` strings never carry "window" (window defects
are report-only in geograde), so window filtering must go through the census
operation; `_pixel_perf.sh ref` takes no label; browser and device operations
are wired but unexercised.

### The walkable add-on preview (LEGO tab → "Walk add-on")

A first-person walk over a generated pack, borrowing the viewer's renderer.
**Since 2026-10-08 the world under the player is the headless simulator**
(`web/src/sim`, [sim engine](sim-engine.md)) running in a module Worker over
the same `.mcaddon` bytes: the pack's own `placement.js` lays the blocks with
its wand, `figures.js` walks the figures, `coaster.js`, `rides.js`,
`interactives.js`, `vehicles.js` and `pinball.js` run unmodified, and the core
invariants (`player-not-in-solid`, `no-unprotected-fall`, `no-script-error`,
`actionbar-not-stolen`...) run every tick. The page is a renderer and an
input device over it (`ui/addon-preview.ts`; the protocol is
`ui/addon-sim-client.ts`, the session `ui/addon-sim-worker.ts`). Its tick IS
the CLI's tick: `test/addon-walk.test.ts` "the walker's tick equals
scripts/sim.ts's tick" runs 10261 for 600 ticks both ways and compares the
whole timeline, every entity's pose and the player's (corpus-gated: it needs
the round-30m pack, `CRAFTMATIC_ROUND_PACKS` names another folder). The
walker therefore has NO second implementation of a ride, a door, a seat or a
camera any more; what it shows is what `bun scripts/sim.ts` reports, drawn.

Every entity is drawn at the simulator's pose through the pack's OWN client
animations: `addon-preview-data.ts` compiles the RP's Molang
(`compileMolang`: `query.property`, the queries the packs use - gait distance
and speed at the Pixel-measured 3.88 units/block and 3.9 per block/tick,
`body_y_rotation`, `life_time`, `delta_time`, `movement_direction` - `v.`
variables, `math.*`, ternaries) and drives each bone's Group by it, so a
figure's legs swing by `figures.js`'s motion, a coaster car pitches by
`track_pitch`, a door eases by its `pre_animation`, a flipper flips. Queries
the walker cannot answer read 0 and are listed per entity. Its material
preview reads the resource manifest's `pbr` capability and the texture-set
MER values with the viewer's studio reflections; this is browser lighting,
not a Vibrant Visuals reference image.

Controls. Desktop: click the view for pointer lock, WASD, Space, Shift sneak
(C latches it), left click TAPS (`entityHitEntity`), E or right click HOLDS
(the interact: mounts a seat or a vehicle, opens a screen), 1-9 the hotbar
(1 the wand, 9 a vehicle's cockpit view), Ctrl sprint, F free-fly (the
walker's own inspection mode), R respawn, `[` `]` size. Phone: the stick,
Jump, **Sneak as a toggle** (the phone's default: on until pressed again, the
rising edge dismounts), Hold, Sprint, a tap on the view, and Wand / Chase /
Cockpit hotbar buttons. The HUD shows the action bar, chat and titles the
scripts say, a form the scripts show (answered through the simulator's
chooser), the invariants' violations as they happen, an orange banner when
the scripts reached an UNMODELLED API member (unknown is never pass), and
which client-side modules it runs through: **"drag: scheme-routed"** (a
mouse's degrees or a finger's pixels are queued on the controls and
`sim/input/drag.ts` routes them by the control scheme and the seat: the
look, the pitch only, or a client camera orbit - the page predicts the look
and the next frame corrects it), **"tap: screen pick"** (a tap and a hold pick
along the ray from the camera the player SEES, `sim/input/screen.ts`: the
chase or cockpit camera when one is on, the crosshair with Split Controls as
the QA phones have it, the finger's point without), **"sneak: sim toggle"**
(the phone's button is latched by `ControlState.setSneakMode('toggle')`;
Shift on a keyboard is a hold, C presses the toggle), and **"camera: pixel
client"**: package B's `sim/client/camera.ts` `ClientView` draws the camera
and every entity as that phone's client does - the script camera eased
from where it was drawn, a camera animation with its roll, the rider's own
view from its seat on the LAGGED mount, every entity `entityLagTicks` behind
the server (the Pixel's 3.5 measured; **"as Saga"** reloads with the Saga's
derived 4 and no ease). The frame carries the drawn camera (`SimFrame.drawn`)
and each entity's drawn pose (`EntityPose.drawn`) beside the server's, and
`_shoot_addon_walk.mjs` writes both into its JSON. The reach BFS stays what it was - the pure
"can a player on foot reach this surface?" of `engine/addon-walk.ts`, off
thread in `addon-reach-worker.ts` over the shipped collider grid, drawn as
the green/red plates and the per-target verdicts - and below 100 % it
declines (the simulator still places and walks the real blocks).

Playing it from a phone on the LAN: `bun dev:web --host`, read vite's
Network line, open `http://<lan-ip>:4000/?tab=lego`, export or "Open
.mcaddon…", then "Walk add-on". The whole simulator runs in the phone's
browser (its tick rate on a phone is not measured yet: the HUD's ms/tick
readout is the number to record the first time).

What it proves and what it does not: everything the simulator models (the
quirk registry, CLAUDE.md) - the integrator over the wand's blocks, the
scripts, seats, dismounts, the camera the scripts ASK for. It does not prove
Bedrock's rendering, culling, form text, the client camera's easing and lag,
or the phone's own touch pick; a browser pass is not device evidence.

Shots and strips (`node scripts/_shoot_addon_walk.mjs <pack> <out.png> model
<mode> --url=http://localhost:<port>`, Node, against a dev server of the tree
under test; every shot is clipped to the walk and a moving mode writes a
sheet of tiles every `--strip=N` ticks, under 2000 px, with a JSON of what
the simulator measured):

| mode | what it does | reads |
|---|---|---|
| `flyout` | three-quarter establishing shot | - |
| `figures` | close-up on a figure (`--figure`, `--view`, `--kind`, `--isolate`) | drawn bounds |
| `figures-live --ticks=6000 --strip=600` | the figures live at full speed, framed on them | how far each walked, how many never moved |
| `ride --ride-wait=2500 --ticks=1200 --strip=60` | two static shots of a moving car, then the native HOLD on a car dwelling at the station, the rider camera drawn raw | moved distance, riding, the script camera |
| `drive --obstacle=kerb2 --strip=10` | the simulator's OWN course lane (`stuckCourse`) drawn while it runs; without `--obstacle`, a hold mounts the placed vehicle, W, then hotbar 9 | the course row (passed, rose, clips), the cockpit camera |
| `fly --sequence=up,hover,back,down --phase=60` | the spaceship controls pressed, then hotbar 9 | rise / run / turn per phase |
| `doors --door=<n> --sneak=on` | the closed leaf from the simulator's own tapping spot, the adapter's `doorwayLines` (the DOOR-01 check: tap from up to four spots, the pair, the device lines both sides, attributed), the open leaf, then a sneak walk from that spot | the lines' findings, props, crossed blocks, violations |
| `pinball` | a hold boards the console, the stick pulled back, the game | the ball per tile |

Walker HUD toggles rebuild their DOM. Do not capture a NodeList and click its
nodes repeatedly: after the first toggle, later nodes are detached and their
clicks silently miss the delegated listener. Capture kind strings, re-query a
live selector before each click, and assert the actual legend flags before
claiming a model-only screenshot. A yellow station beam is a route overlay,
not shipped geometry. The first spatial A/B captures had this harness error
(2026-10-06); only re-queried captures count.

The reach BFS has already earned itself twice. It settled that 10303's
station IS reachable on foot, bare, at 100 % — a device agent had concluded
otherwise and used `/tp`. And simulating a player over the grid the BFS
walks found a real bug in the BFS: it allowed a DROP into an adjacent column
without checking that column was passable, stepping through the column's own
floor into the underpass beneath. That walk decides what the walk-through
recommendation reports and where treads are laid, so it had been claiming
reachability no player had. Fixed; the two now agree on 12,112 surfaces at
400 %.

**Moving parts (2026-09-24, `docs/bedrock-interactivity.md`).** A tap on a
door, window, hatch, lever or turnable runs the pack's `interactives.js`
(double doors together, a too-small opening opened but still blocked, no
closing on the player, "behind a wall" refusals from the wrong spot); the
leaf eases by its own `pre_animation` and the doorway's closed cells are
drawn door-blue from the blocks the runtime laid. Whether a DOORWAY works is
not judged by eye: `bun scripts/_ix_passability.ts <pack…>` walks the 0.6 x 1.8
player through every doorway open and closed at each size and turn over the
shipped blocks (verdicts OK / SMALL / SEALED / STEP / NO-APPROACH / FAIL, exit 1
on FAIL), `bun scripts/_ix_sweep_report.ts <sweep dir> --md=…` does it for a
whole favourites sweep, `bun scripts/_ix_doorway_map.ts <pack> <i>` prints one
doorway's collider plan, and the walker's `doors` mode above runs the
simulator's doorway lines drawn. SEALED means the MODEL closes the approach
(solid behind the leaf, a drop, a false door) - look at it before calling it
a door fault; STEP means it passed at 100 % and a riser grew past the jump at
the bigger size.

**The corpus coaster tests read the PROD part mirror.** With `setLDrawRoot`
the CLI resolver asks `https://craftmatic.click/ldraw-parts` for any part the
2020 local library lacks, and a throttled mirror (HTTP 429) is treated as a
miss. 30 of 10303's 354 part references are not in the local library,
among them the rail mould `80566`; without it 10303 extracts TWO routes and
no platform lift, and four tests in
`test/bedrock-coaster.test.ts` / `test/coaster-assemblies.test.ts` fail with
nothing wrong in the code (2026-09-25, after a morning of scans). Before
reading such a failure, `curl -s -o /dev/null -w "%{http_code}"
https://craftmatic.click/ldraw-parts/parts/26021.dat`; on 429, wait and rerun.
# TODO: pin those parts locally so the corpus suite is offline-deterministic.

## Manual gates (Chrome + the local corpus — deliberately NOT in CI)

Run these after touching the renderer, the part resolver, the LXF/alignment
path or the exporters. Each drives the REAL app in headless Chrome against
`bun dev:web`, so none of them can run on a CI box. Output lands in
`output/visual-fixtures/<date>/`.
- **`node scripts/lego-visual-fixtures.mjs`** — 4 fixtures (10316 headgear
  close-up, 71043 foundation/tower close-ups, 10182 official-OMR control, 21309
  rotated/SNOT control), each pinning its index path AND sha256/12 `hash`, the
  camera, explode 0 and all layers, with targeted numeric assertions (headgear
  seated on its head; only the 3 documented unmodelled moulds missing; assembled
  matrices restored after 0→100→0; a pinned rotation-profile baseline). **A
  corpus change FAILS the fixture** — re-baseline it deliberately, don't widen
  the tolerance. Exit non-zero names what moved.
- **`node scripts/lego-perf-baseline.mjs`** — cold/warm load, request counts,
  draw calls/triangles, heap, forced-composite time. Numbers +
  what-is-not-claimed: `docs/lego-perf-baseline-2026-09-09.md`. Works against
  prod too (`DEV_URL=https://craftmatic.click`), minus the in-page stats — the
  `window.__ldrawViewer` hook is DEV-only.
- **`node scripts/lego-export-validate.mjs`** — OBJ/STL/GLB byte-identity
  across explode 0→100→0, plus the OBJ bbox against 8 mm/stud. Byte identity is
  a WITHIN-run statement only: dev part resolution is nondeterministic.
- **`bunx vitest run test/schem-real-set.test.ts`** — the Minecraft half. Real
  set, real pipeline, cellLDU 20/10/8, bridging on vs off. Skips silently
  without the local corpus.
- **Kill stray dev servers first.** Three `vite` processes were running at once
  (4000/4001/4002) and `/` took 264 s to answer; after killing the extras it was
  0.1 s. A load-time or "model never finished rendering" result taken on that
  box is about the box, not the code — check
  `Get-NetTCPConnection -State Listen` and the CPU before believing one.
- **`python scripts/_mcaddon_check.py <pack>.mcaddon …`** — the cheap offline gate
  for "would Minecraft load this at all". A pack can satisfy every component count
  and warning the exporter prints and still fail silently in game: a geometry an
  entity names but the pack never defines, a texture path with no file, a
  behaviour pack that does not depend on its resource pack, a script `entry` that
  is not in the archive. Those cost a whole device round to find. Run it on every
  pack before a device round; it exits non-zero on failure. Verified 2026-09-18
  over the seven named-set packs (71043, 76435, 910004, 10326, 31201, 76405):
  8/8 valid. It does NOT check content — a pack can be structurally perfect and
  still show a headless minifig.
- **`bun scripts/_entity_color_diff.ts <before>.mcaddon <after>.mcaddon`** — the
  offline colour gate. It resolves the RGBA every cube in a pack actually
  samples (geometry -> render controller -> texture binding -> decoded PNG
  texel, six-face UVs and box UV alike) and diffs the two packs cube by cube,
  keyed by entity + bone + origin + size + rotation + pivot. Use it on any
  change to how colour reaches the geometry; a colour regression that only
  shows in game is the expensive kind. It proved the box-UV rewrite left
  79,392 cubes over 71043/76286/76435 bit-identical in colour.

## Browser-automation testing caveats (claude-in-chrome — hard-won, saves hours)

- The automation tab runs **backgrounded → `requestAnimationFrame` is throttled/paused**. So **on-demand rendering means the canvas often has no fresh frame** and `Page.captureScreenshot` **times out — just retry it** (usually succeeds 2nd try). Continuous-render checks (live FPS) are unmeasurable here.
- **Enable the Stats checkbox to force continuous rendering** when you need reliable screenshots (it sets `animating=true`).
- **Editing `viewer.ts` triggers HMR which disposes the viewer → `window.__ldrawViewer` becomes null/stale.** After any viewer edit you MUST reload the page AND re-load the model before using the dev hook.
- **Synthetic pointer/wheel events don't reliably drive OrbitControls.** To move the camera, set it via the hook: `v.cameraAnim=null; v.controls.target.copy(...); v.camera.position...; v.controls.update(); v.composer.render()`. `v.setView('iso'|'front'|...)` works (it animates).
- **Verify the loaded model** (`window.__collect?.().length` or `viewer` brick count) — a 404'd `fetch('/inspect-X.io')` silently leaves the PRIOR model loaded (this mislabeled an audit once).
- Test models: copy `C:/git/clego/lego_sets/IO/<set>.io` → `web/public/inspect-*.io`, dispatch `change` on `#lego-mpd-input`, delete after (keep out of git). OMR `.mpd` fetch directly via `/ldraw-omr/<set>-1.mpd`.
- Dev-only `window.__ldrawViewer` is set in `viewer.ts` load() under `import.meta.env.DEV`.
- **A Playwright context MUST pass `serviceWorkers: 'block'` to load a set by SEARCH.** The PWA service worker installs on first load and then intercepts `/lego-models/*`; in a fresh automation context those fetches return `net::ERR_FAILED`, so the loader walks the entire source ladder and settles on *"No 3D model found — trying BL parts inventory"*. That reads exactly like a missing or broken index entry, and the same URL answers `200` to `curl`. `file:` mode hides it because the model never crosses the network. `scripts/_lego-probe.mjs` blocks them; any new script must too. Measured 2026-09-17, after two probe runs reported `{"error":"no viewer"}` against a set that loads fine.
- **`{"error":"no viewer","status":"1 set found"}` was a PRODUCTION STALL, not a
  broken set — root-caused and fixed 2026-09-18.** On `craftmatic.click` a cold
  set load never rendered: no failed request, no pending request, no console
  error, and **a second click on the same card always worked**. Measured:
  **7 of 18 sets** on the first pass (910047, 71043, 76435, 21063, 10341,
  76286, 31141), ~45 % of cold loads on a single-set harness, versus 1 of 18 on
  dev. It was never set-specific.

  Three separate defects wore that one signature. All three are fixed; the
  notes matter because each is a shape that will recur:
  1. **Duplicate models-index fetch → the selection cleared under the load.**
     `getModelsIndex()` memoised the RESULT, not the in-flight promise, so the
     user's search and the panel's own browse-all each downloaded the 3.8 MB
     index. The first rendered the cards, the user clicked, and the second
     finished a few hundred ms later and ran `selectedSet = null`. The load's
     `selectedSet !== set` guard then returned silently — and the source badge
     still reported the load as SUCCEEDED. Dev never saw it because the same
     file is a local read, so both "downloads" finish together. Fixed by
     sharing the in-flight promise, stamping the selection with the search
     generation (`selectionSeq`), and not firing browse-all once any search has
     started. Reproduce with `PROBE_SLOW_INDEX_MS=8000` (see below).
  2. **The geometry-repair pass re-probed throttled parts.** A part whose every
     candidate path 503s is deliberately left UNCACHED, so nothing memoised the
     failure and `repairIncompleteGeometry` — sequential, and reporting no
     progress — walked the whole candidate + alias ladder again for each one.
     That is the variant that freezes on `Loading geometry: N/N parts (100%)`
     with the badge stuck at `<src> · loading…`. Fixed by a per-load
     `transientMisses` memo in `parts.ts`; regression in
     `test/part-cache-revision.test.ts`.
  3. **`HEAD /ldraw-parts/parts/3001.dat` rejecting → silent voxel mode.**
     Chrome reports the discarded HEAD body as `net::ERR_ABORTED`; usually the
     promise still resolves, but one page load in 16 measured on prod REJECTED,
     the capability probe fell into its catch, and the whole tab rendered in
     voxel mode — no 3D viewer, and the viewer chunk never even fetched
     (`prodHookPatched: false` with no `index-*.js` in `routeEvents`). Fixed by
     probing with a GET, one retry, and saying so in the UI when it fails.

  So: never conclude "prod cannot render set X" from one probe run. Re-run with
  `bash scripts/_verify-sets-retry.sh <outDir> <rounds> <set>…`, which repeats
  only the sets that produced no positions dump.
- **Verified on production after the deploy (2026-09-18, build `f2f6e4b7`,
  entry chunk `index-DP71rJ7m.js`): 66 cold loads, 0 stalls.** 48 single-set
  cold runs over 8 sets plus the full 18-set review, every one a fresh browser
  context, every one reporting `indexRequests: 1`. Against the ~45 % baseline,
  0 of 66 is conclusive (0.55^66). The 18-set review matched
  `output/verify-prod-18` exactly on every tracked field — placements, meshes,
  missing parts, arm counts and ids, arm→torso LDU, isolated placements, status
  tail — and the source each set actually loaded (observed badge) equalled the
  source predicted from the index.
  - `indexRequests` is now reported on EVERY run, counted from the browser's
    own request stream, so the fix's direct signature is observable on
    production and not only under `PROBE_SLOW_INDEX_MS`.
  - Residual, not a stall: one 10303 run in six rendered 3,814 instances
    instead of 3,816 with an identical missing-parts list, on a load whose
    part fetches were 182 × 503. Two instances were lost on that throttled load.
    Offline fault injection now confirms one silent-loss mechanism: when every
    candidate path for a child subpart 503s, a parent with its own triangles is
    non-empty, so `repairIncompleteGeometry` intentionally does not re-probe it
    inside the same throttle window. The partial parent used to remain cached
    across the next load, preventing recovery, while the transient child was
    absent from the unresolved-subpart diagnostic. The next-load reset now
    invalidates the transient child's assembled ancestor closure, and the
    affected load reports the transient subpart gap. The focused regression is
    in `test/part-cache-revision.test.ts`. This does **not** prove those exact
    two 10303 instances used this mechanism—the production run did not capture
    the failed stems/dependency paths—so the historical attribution remains
    observational rather than causal.
- **The probe can inject production's timing on dev**, which is the only way to
  regression-test the class above without a deploy:
  - `PROBE_SLOW_INDEX_MS=8000` — holds every DUPLICATE `/lego-models-index.json`
    fetch until just after the set card is clicked (and delays the catalog and
    the model file, so the race has a window to land in). The result reports
    `indexFetches`: a build that shares one in-flight fetch records **1**.
  - `PROBE_FAULT_503=<pct>` — answers a deterministic slice of part stems with
    `503` on every candidate path, and drops them from the `_batch` answer, i.e.
    exactly what the worker does for an upstream-throttled part.
  - `PROBE_MODEL_MS` — the model-render ceiling (default 240 s). A stall hunt
    wants it short; a mega-set capture run wants it long.
  Every run now also reports `statusTimeline` (status/badge/stage transitions,
  timestamped) and, on a stall, a `stall` block with the viewer's internal load
  stage, its stale-bail count, and the requests still in flight.
- **A probe run that reports `no-card (cards=48)` was a HARNESS race, not an app
  failure.** The search button is created ENABLED, so waiting for "enabled"
  passes in the window before `ensureCatalog().then()` fires browse-all; the
  typed search then clicks a button browse-all disables microseconds later, and
  a click on a disabled button is a silent no-op. Browse-all paints its own 48
  cards and the probe blames the app. Measured 2026-09-18: 1 cold production run
  in 36. The probe now waits for evidence that the panel's own search EXISTS
  (button seen disabled, or cards on screen) before trusting "enabled", and a
  search-stage failure writes a `<set>-probe.json` with the status line, badge,
  card texts, index-fetch outcomes and in-flight requests instead of exiting
  bare — that run left nothing behind to diagnose.
- **Three benign artifacts appear on EVERY production page load.** All three
  were mis-read as the cause of the stall above; none of them is.
  `net::ERR_ADDRESS_INVALID` is Cloudflare's analytics beacon (the probe already
  filters it). `net::ERR_ABORTED …/ldraw-parts/parts/3001.dat` is the panel's own
  `HEAD` capability probe (`web/src/ui/lego.ts`): Chrome reports the discarded
  body as a request failure while `fetch()` still resolves `ok` — measured
  10/10 on prod AND 3/3 on dev, with direct-render enabled every time. The two
  `404`s are `/lego-thumbs/<set>-1.jpg`: those 23,711 thumbnails are 8.5 GB and
  git-ignored, so they exist in dev and never deploy; the `onerror` handler falls
  back to the Rebrickable CDN url.
- **`/ldraw-parts/*` behaves differently on prod and it is expected.** Printed and
  unofficial parts that are not in the R2 mirror are relayed to
  `library.ldraw.org`, which throttles a cold big-set load; the worker relays
  that as `503 no-store` so the client retries instead of caching a miss.
  Measured on a 10303 prod load: 91 of 200 individual part fetches returned 503
  and the model still rendered all 3,808 placements. Dev serves those from disk,
  so a dev run never sees them.

## Native device QA on the phones

Device ownership, current world state and the restore sources for an
unfinished round live in [the tracker](../TASKS-BEDROCK-ADDON.md) "Start
here"; read it before driving a device.

### Placing in a retained world retires the previous placement

Native placement can retire the player's previous placement even at a fresh
anchor, and old Undo records hold too few transforms to rebuild what it
removed. So before testing Place in a world that keeps fixtures:

1. Save & Quit and take a complete closed-world snapshot (database, level
   files and placement history), with a manifest of hashes. A pack/options
   backup alone cannot restore retired fixtures.
2. Test the candidate, exercising its Undo first.
3. With Minecraft closed, verify the snapshot against its manifest, then
   restore it. If the snapshot was taken AFTER binding the candidate, restore
   the original pack bindings separately from their own capture.
4. Verify the closed-world files against the snapshot (the binding JSONs
   against the original binding hashes) and save that report BEFORE
   relaunching: loading the world legitimately rewrites files.
5. Verify pack/options hashes and remove only individually identified
   test-created files. Never delete recursively.

### Saga input

- **Clearing the chat field.** On the Saga an injected Ctrl+A is ignored in an
  already-focused Minecraft field, and a bulk `input text` dropped or reordered
  characters (2026-10-05; the keyboard was recorded as Gboard but never read
  back). The keyboard on the Saga O1N1XT412200373 (.83) is CleverKeys
  (`tribixbite.cleverkeys/.CleverKeysService`, read back 2026-12-19); whether
  bulk input also breaks on it is unmeasured. Each `input text` is one commit,
  and Minecraft restarts input after every one, which redraws the keyboard. `scripts/_pixel_cmd.sh` (via `_saga_chat.sh`) sends MOVE_END
  plus 512 DEL in ONE `input keyevent` process, waits ~5 s for the key queue
  to drain (sooner, the first characters are lost: "function" became "on"),
  then types `/` as a key event and the body one character at a time. Test a
  change to it on an existing long, unsubmitted buffer: two commands in a row
  prove nothing, because Enter clears the field itself.
- **The world list.** A rotated `ActivityRecordInputSink` can swallow
  ordinary taps there. A root protocol-B tap on `/dev/input/event4` INCLUDING
  `BTN_TOUCH` loaded the world (2026-10-06, panel point 800,1950 on a
  2400 x 1080 layout, landscape `(x, y) -> (y, 2400 - x)`); a partial
  sequence without `BTN_TOUCH`, and plain taps, did not. Reconfirm the layout
  before reuse. A screenshot named "loaded" is not evidence of loading: read
  the in-world HUD, and confirm a pack function or entity resolves (the
  input once opened another world while 925's files were correct).
- **Record the input, not just the setup.** A foreground `screenrecord` can
  use up its whole window before the next tool call sends the tap (one
  20-second recording held nothing but the wait). Start it in the
  background (PowerShell `Start-Process -WindowStyle Hidden`), then send the
  input in the same sequence, and name extracted frames only after checking
  the HUD changed.
- **Judging player physics.** Clear test-only movement effects and free-camera
  overrides first. For gravity/floor acceptance set Survival explicitly and
  keep the health/hunger HUD in frame: the Saga shows its up/down arrows in
  Survival too, so their shape does not reveal Creative flight.

## In-game automated tests (GameTest)

**Verdict (2026-09-24): use it for everything the server can observe.** On
the Pixel 8 Pro (Minecraft 1.26.51), Bedrock's GameTest framework placed
41732 with the pack's own placement code, walked all six doorways closed and
open, sat a simulated player in 11374's pinball seat, and pulsed each flipper
from the hotbar, sampling the flipper angles every tick. Every verdict went
to the content log, which adb pulls. No taps were needed after the world was
created. This replaces tap-and-screenshot rounds for placement,
doors/passability, seats, flippers and other state changes. It does not
replace the phone for touch picking, rendering, culling, form text or the
camera.

### What each set's pack is tested for

`bun scripts/_gametest_pack.ts <pack>` builds the plan from the pack itself:

- `doors_<id>`: every doorway the offline walk (`interactive-walk.ts`) can
  approach, walked closed and open; the device outcome must match the
  offline prediction (OK: blocked closed, walkable open; SEALED: never
  walkable).
- `parts_<id>`: every other moving part (window, cupboard, lid, drawer,
  hatch, lever, turnable) is hit twice with `attackEntity` from a standing
  spot the offline tap audit accepted (`test/_ix-tap-audit.ts`: the runtime's
  line-of-sight test lets the tap through there): its angle property must read
  the open value then 0 (a turnable: two steps). Every seat (moulded, stool,
  bench, chair, bed) is mounted with `interactWithEntity` and must list the
  simulated player as its rider. A part no standing spot reaches is listed by
  the builder and not tested.
- `pinball_<id>` for a pinball machine.
- `figures_<id>`: every minifig NPC sampled every 20 ticks for
  `--figure-ticks` (default 1200): left the model, fell below the floor,
  ended in a wall, moved, `spawnDrop` (fell between spawning and the first
  sample; `fellAtSpawn` in the summary), and `satAndStood` (a roamer that
  borrowed a seat and got up again). `--only=figures` registers it alone,
  for a long watch.
- `creator_<id>`, when the pack has a Minifig Creator: a creator figure
  spawned as a wand draft must hold still for 100 ticks, then walk at least
  2 blocks once released and stay within 8 blocks of the release point.
- `creator_wand_<id>`, same packs: the wand's own operations (the functions
  its form buttons call, `globalThis.craftmaticMinifigWand`) for a simulated
  player: draft beside it and holding still, part/colour/pose/name edits, a
  figure code round trip, save/load/delete and Undo of the delete, Undo of an
  edit, place to stand still (must not move), Undo of that place, place to
  walk (must walk 2 blocks), pick up (must hold still), remove and Undo of the
  removal. One `CMGT CREATOR_WAND` row names every step's result. A form
  answer, a real seat and a world reload are not covered (host tests cover
  the reload sweep).
- `gait_<id>` with `--gait-probe`: the walk-cycle probe. One standing figure's
  BP entity gets two server-side animation controllers that report every
  whole unit of `query.modified_distance_moved` and the bucket of
  `query.modified_move_speed`; the figure is pushed by velocity at 0.03, 0.06
  and 0.12 blocks/tick for about 25 blocks each. `CMGT GAIT` rows give units
  per block, the realised speed and the move-speed histogram.
- `vehicle_<id>_<n>` for every rideable vehicle (`--only=vehicles` runs these
  and the trains alone): spawned in a 64 x 64 vehicle arena (land lanes, a
  step, a pool) and driven through the scripted-vehicle runtime's input hook
  (`FLIGHT_INPUT_EVENT`; a simulated player's stick never reaches
  `inputInfo`). Phases per class (car, hover craft, boat, plane), then the
  footprint check: a 6-block log post is set with `test.setBlockType` ahead
  of the vehicle, off its centre line by most of its half width, and the
  vehicle must never pass THROUGH it: it stops at it, steps clear round it,
  or (a ship) lifts over it (`clearsPost`; `stopsAtPost` until the collision
  response of 2026-09-30); the post is removed after (the pool refilled). A
  ship's phases are its spaceship controls (`goesStraightUp`, `hovers`,
  `reverseMoves`, `turnsInPlace`, `goesStraightDown`, ...). Offline, the
  simulator's vehicle course (`bun scripts/sim.ts <packs> --scenario=vehicles`,
  docs/sim-engine.md) drives every scripted vehicle into a step, a hill, a
  kerb, a wall, a tree, a slanted wall and two pits. A hover craft also runs off the land
  onto the pool (`floatsOverWater`).
- `train_<id>_<n>` for every driven railway route (`physics.DRIVER` in
  `scripts/coaster.js`): the model is placed, a simulated player boards the
  train's car, and the train is driven through the rail runtime's stick hook
  (the same `FLIGHT_INPUT_EVENT`, `id` = a car): parked (must not creep),
  forward 2 s (the other way if it was placed against the buffer ahead),
  brake to rest, reverse from rest, coast, and on an open line a run to the
  buffer (must stop on the line). Read off the cars' `craftmatic:coaster_*`
  dynamic properties every 2 ticks; `CMGT TRAIN_PHASE` / `CMGT TRAIN`.
- `flyer_<id>` for a set whose canon names a flyer mount with a companion
  (engine/set-canon.ts, engine/bedrock-flyer.ts; 11390's Nimbus, from
  `scripts/flyer.js`'s CONFIG): the model is placed; the companion's seat
  must be found orbiting with its figure aboard and its cloud alongside
  (`orbits`, `figureRidesSeat`, `cloudFollows`); a simulated player taps the
  figure (`interactWithEntity`, then `attackEntity` if that did not summon)
  and must be aboard a new cloud beside it (`summoned`), flies it forward
  (`flies`), holds Jump (the climb is RECORDED only - a simulated Jump never
  climbed the rotor either), must not sink hands off (`holdsAltitude`), gets
  off and the cloud must stay (`staysAfterDismount`), summons past the cap
  (`capHolds`), and after `EMPTY_DESPAWN_TICKS` + 60 every empty cloud must
  be gone while the companion keeps its own (`emptyFades`,
  `companionKeepsCloud`). One `CMGT FLYER` row. The cloud also runs the
  `vehicle_<id>_<n>` course as a native mount with a `holdsAltitude` check.
  Written 2026-09-29, not yet run on a device.

Each result is a `CMGT DOOR` / `PART` / `SEAT` line, and each test ends with a
`CMGT SUMMARY` / `PARTS_SUMMARY` line. `bun scripts/_ix_audit_table.ts <sweep
dir> --gametest=<dir of <set>.log>` folds them into the 40-set table
(docs/bedrock-interactivity.md).

### Commands

```bash
bun scripts/_gametest_pack.ts <pack.mcaddon> --out=output/gametest/<id> [--debugger=<pc-ip>:19144]
python -u scripts/_pixel_dev_deploy.py cmgametest output/gametest/<id>/<stem>-gametest.mcaddon --mode import
# bind ONE test variant at a time: each runs `gametest runset craftmatic_gt` on load
# open world "cmgametest" (Play list, 120 ms press); the tests start 10 s after spawn
MSYS_NO_PATHCONV=1 adb exec-out cat /sdcard/Android/data/com.mojang.minecraftpe/files/games/com.mojang/logs/<newest ContentLog> | grep -a 'CMGT '
```

Under Git Bash, `adb exec-out cat /sdcard/...` without `MSYS_NO_PATHCONV=1`
reads a path that MSYS has rewritten, so every read comes back empty. A `/`
typed through `adb shell input text /` turns into `C:/Program Files/Git/`
in the same way.

The world is **cmgametest** (folder `nRnt66NBH0Y=`, flat, Creative, Beta APIs
on). Never use world 924 or any world someone plays in: an experiment cannot
be turned off, and it disables achievements.

### Results on the Pixel (evidence in `output/gametest/`)

| run | what | result |
|---|---|---|
| `41732/` | world created in the UI with experiments off, then `level.dat` rewritten in place (`scripts/_leveldat_experiments.py`) | "Experimental" badge on the Play list; `gametest` + `commandsEnabled` survive the game's own saves (`41732-run2/device/level.dat.before-run2`). The UI created a Creative world with commands **off**. |
| `41732-run3/` | tests in a SEPARATE pack | a simulated player is `undefined` in the model pack's `getAllPlayers()` (`undefinedPlayers: 2`), even though that pack declared `server-gametest`. Door interactions from the simulated player never reached the model pack |
| `41732-run5/` | tests INSIDE the model pack | floor found at relative y 1; placement through the hook: 16/16 actors; **6/6 doorways as the offline walk predicts**. Doors 1, 2, 4, 5 and 6 are blocked closed and walkable open. Door 3 (SEALED): the open walk drops 3.25 blocks off the far side (`fell`) |
| `11374-run1/` | pinball seat + flippers | `interactWithEntity(seat)` **seats** the player (the engine's rideable, no script). The runtime tags the player and parks the hotbar on slot 4 immediately. Slot 3: left flipper at 35.0° for 6 ticks, then 15°, then 0°. Slot 5: right flipper 180° for 7 ticks. Tap-zone hit: right flipper 180° for 6 ticks. Slot re-parked to 4 each time. In chat: "All required tests passed" |
| pinball `7234854a` (2026-09-25, `output/pb0924f/device/gt-contentlog-1.txt` in the pinball worktree) | seat, flippers, flipper targets, plunger | Right flipper now reads **−35.04** (the ±180 seam fix, `71c98317`). Each flipper target moves only its own flipper (`targetHits` [[0,35],[35,0]]). The plunger target's pull rises 0.04 a tick to 0.79 over 20 ticks, and after the second hit the ball offset `craftmatic:bu` reaches −665 LDU (up the lane). PASS. The same log held 11,969 "unknown variable" Molang errors: the ball's variables were not declared in `initialize` (fixed in `af917a0f`). |
| figures worktree `output/fig-close/device/` (2026-09-25 afternoon) | `figures_<id>` (`--only=figures`), `creator_<id>`, `gait_<id>` | 71040 2/2 moved, 0 in a wall (was none, one in a wall); 31141 4/6 (was 2/6); 910049 7/8, 0 in a wall, one sat and stood; 21360 0 fell at spawn (was 7); 76269 (3 min) three figures sat and stood up. Creator: a draft holds still, released it walks 13-14 blocks. Gait: 3.88 units of `modified_distance_moved` per block, `modified_move_speed` = 3.9 x blocks/tick, the walker realises 0.0415 of its asked 0.06 blocks/tick. The first creator run found its properties refused on the device (`[0, 0]` int ranges) |
| `output/gametest-quirks-0930/run1..3/` (2026-09-30, `scripts/_gametest_quirks.ts`, a standalone probe pack; runner `output/gametest-quirks-0930/_run_quirks.py`) | the simulator's assumed rules: a player teleported into a block / slab / collider form, where `ejectRider` and `/ride stop_riding` set a rider down, the reach of `attack()` / `interact()`, where a collider form's band lies | teleported inside: falls through, pushed sideways 0.1/tick toward the nearer free side, never lifted (a mob IS lifted); dismount: floor one block to world -z, +z, then diagonals; reach: hit ~7 Creative / ~3 Survival, interact ~5; **custom block collision boxes are mirrored in x** (fixed in `collisionBox`). `isSneaking = true` does not dismount a simulated player. Quirk rows in `web/src/sim/quirks/registry.ts` |
| figures worktree `output/figure-ai/device/` (2026-09-25) | `figures_<id>`: place, then sample every figure every 20 ticks for 60 s | vanilla AI vs scripted `figures.js` on 910004 / 41732 / 76457: left the model 2 / 6 / 3 → 0 / 0 / 0; fell below the floor 2 / 4 / 0 → 0; ended in a wall 1 → 0; roamers moved 2/4, 7/7, 12/12 → 2/4, 6/7, 11/12 (the ones that stay have under 4 reachable cells). A doors and a figures test starting together had the second placement refused ("Another placement is running"); the test now retries. 76457 (77 wide) is wider than one structure, so only its figures test runs, and it lays the floor past the structure itself (`oversized`) |

Findings a device round would not have reached:

- **The tests must ship inside the model's own behaviour pack.** Only the
  pack that spawned a simulated player can see it. `scripts/_gametest_pack.ts`
  therefore emits one test variant of the model pack. It keeps the model's
  files and adds new uuids, a build-time version (so a rebuild re-imports),
  `@minecraft/server-gametest` 1.0.0-beta, a `craftmatic_gt:place` hook
  injected into `placement.js`, and `scripts/gametest.js` with its arena
  `.mcstructure`. The hook refuses to build if the runtime changed shape.
  Main's `.filter(Boolean)` on player loops (`197fc454`) stopped the crashes
  in every other pack.
- **A simulated player's `interactWithEntity` on a door raised no
  `playerInteractWithEntity` event** (0 events on every doorway). Its
  `attackEntity` raised `entityHitEntity` (1 per doorway), and that toggled
  every leaf. A real touch was not measured, so the open question in
  `docs/bedrock-interactivity.md` stays open for the interact route. The hit
  route works.
- **Double doors move together.** Opening Door 2 also opened Door 4, so each
  doorway is closed first before its own walk.
- **The right flipper's property read 180** during a pulse while the left
  read 35: the unwrapped swing crossed the ±180 seam and was clamped. Fixed
  in `71c98317`. The 2026-09-25 run reads −35 and shows the flip on screen.
- **Two test variants bound in one world break each other.** On 2026-09-25 a
  21360 figures variant and the 11374 pinball variant were bound together in
  `cmgametest`. Both placement hooks answered, and the pinball placement came
  back `actorsFound 0` (`seat: false`). Bind exactly one variant per run.
- A test's own pass/fail message goes to chat only, not to the content log.
  The runtime writes one `CMGT <TAG> {json}` line per result with
  `console.warn`, followed by about 18 KiB of padding so the block-buffered
  log flushes. The padding also scrolls through the on-screen log UI.
- `SimulatedPlayer.moveToLocation` takes **test-relative** coordinates; a
  world position sent the walker to origin + position. A structure's
  layer 0 lands at relative y 1.

### What GameTest can and cannot do for us

`@minecraft/server-gametest` 1.0.0-beta is the only version 1.26.5x ships.
Typings:
`https://unpkg.com/@minecraft/server-gametest@1.0.0-beta.1.26.51-stable/index.d.ts`.
It pairs with a stable `@minecraft/server`: its peer range accepts 2.x, and
Mojang's creator-tools pack pairs it with stable 2.7.0.

What it can do:

- Register tests: `register`/`registerAsync` with `.structureName`,
  `.maxTicks`, `.tag` and `.batch`.
- Run them: `/gametest runset <tag>`, `run`, `clearall`. `player.runCommand`
  works from a script.
- Each test needs a structure; we generate the arena with
  `mcstructure-encode.ts`. One structure is at most 64 blocks wide, so a
  model wider than 58 blocks (76457, 77092) is tested in x-windows over one
  arena (`arenaWindows`): each window's tests place the model shifted so
  that window lies over the arena floor. TODO: a model deeper than 58 in z.
- Drive simulated players: move with real collision, `interactWithEntity`
  (mounts rideables), `attackEntity`, `selectedSlotIndex`, `jump`, `useItem*`
  and `teleport`.

What it cannot prove, so keep screenshots for these:

- Touch picking.
- The camera, and pitch on the phone.
- `server-ui` forms: a simulated player cannot answer them, which is why the
  Brick Wand is bypassed.
- Anything drawn: culling, textures, LOD.
- Whether a real tap raises `playerInteractWithEntity`.

### Other creator tooling

- **Content log file + UI:** on; they carry the results above.
- **Script watchdog slow/spike warnings:** turn them ON in Settings → Creator.
  They write to the same log, and GameTest runs are the right moment to catch
  the per-tick `getEntities` loops.
- **`/script profiler`, `/script diagnostics`, `/script debugger connect`:**
  not usable from our scripts. Run from the dimension and as the real player,
  every one returned successCount 0 (`11374-run1/device/contentlog-run1.txt`),
  and a PC listener on 19144 received no connection. Typed in chat on the
  phone, `/script profiler start` / `stop` gave no chat output and left no
  `.cpuprofile` under `/sdcard/Android/data/com.mojang.minecraftpe/files`.
  Mojang's docs describe these for Windows and dedicated servers. Treat them
  as unavailable on the Pixel until a Creator toggle (script debugger /
  diagnostics) is tried.
- **VS Code debugger** (Mojang's "Minecraft Bedrock Edition Debugger", port
  19144): not reachable from the phone as above. Not worth pursuing for
  regression tests: GameTest plus `CMGT` log lines covers them.

### Next tests

- **Seats in a building:** mount via `interactWithEntity`, then assert the
  rider.
- **Coaster:** mount the car and assert the rider's position along the track
  over N ticks.
- **Pinball:** rerun `pinball_arcade_11374` on the current build (`2e249b7f`)
  with only its variant bound (the 2026-09-25 rerun collided with another
  variant).
- **Wand sizes:** the same doors test at 200 % (`size` in the place message).
- **Figures:** the same watch at 200 % (the size-group re-lay of colliders
  under figures, and the spawn resolver's decision at a size it was not made
  at).
