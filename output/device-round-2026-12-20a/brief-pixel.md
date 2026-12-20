# Pixel 8 Pro round 2026-12-20a - brief (FID-07: the new stud-group studs on 60380 Downtown and 11388 Venetian)

The user (2026-12-19): "yes proceed" (rebuild the favourites with the stud fix, one phone round to look at the studs).

## HARD RULES (binding, copy whole)
1. NEVER run a recursive delete (`rm -rf`, `rm -r`, `Remove-Item -Recurse`, `rmdir /s`, toybox `find -delete`), on
   the PC or the phone, including in temp dirs, via globs and via variables. Delete file by file (`rm <file>`, then
   `rmdir` of an emptied dir). Use a NEW directory name instead of clearing an old one.
2. NEVER reboot the phone or clear app data. Never reinstall or update Minecraft.
3. Lock screen or a phone call = STOP and report. Do not unlock. Another app in the foreground: you MAY press Home to
   leave it, but change nothing inside that app.
4. Touch ONLY the Pixel 8 Pro, serial 39141FDJG007G5 (last at `192.168.0.210:5555`; mDNS may list a
   `_adb-tls-connect._tcp` address). `timeout 60 adb connect 192.168.0.210:5555`; if it fails, try the tls address
   from `adb mdns services` ONLY if that line names 39141FDJG007G5; else STOP and report the exact error.
   Then `adb -s <address> shell getprop ro.serialno` MUST read 39141FDJG007G5 before anything else.
   Pin `export ANDROID_SERIAL=<that address>` for EVERY adb command. NEVER touch the Pixel 11 Pro 65230DLKX002WX
   (USB), any Saga, Samsung R5CXC2S7TSL / R52YA030S7P / RF8MB0R6HLR, the S25 Ultra (SM-S938U1), the daughter's
   tablet, or any other device. Never `adb connect` any other address.
5. CHECK OUT first: `bash ~/.claude/skills/android-test-devices/device-share.sh out -s <address> claude-453fb325@wills-pc 90 "FID-07 studs look"`.
   Exit 3 or 4 = held by someone else: STOP and report. CHECK IN at the end whatever happens
   (`device-share.sh in -s <address> claude-453fb325@wills-pc "<what was left>"`).
6. No passwords, no sign-ins, no purchases. A terms / privacy / consent screen that must be ACCEPTED: STOP and report.
   An OPTIONAL sign-in prompt's "Sign in later" / close is fine.
7. Screenshots below 2000 px on every side and below 4 MB (Pixel captures 2244x1008: downscale to 1600 wide).
8. Write ONLY under `C:/git/craftmatic/output/device-round-2026-12-20a/pixel/`. No git commits.
9. Leave no trace beyond what the round needs: the world STAYS. Delete our `/sdcard/Download/000-*.mcaddon` imports
   file by file at the end (list them first; only ones this round created). Undo every placement with its wand.
   Return to the home screen.
10. Wrap EVERY adb call in `timeout 60`, the deploy in `timeout 900`. Git Bash needs `MSYS_NO_PATHCONV=1` for adb
   pull/push/exec-out device paths.
Read `C:/Users/wills/.claude/skills/android-test-devices/SKILL.md` first (Pixel input: RAW landscape coordinates
2244x1008, buttons need `input swipe x y x y 120`; typing commands `ANDROID_SERIAL=<s> bash C:/git/craftmatic/scripts/_pixel_cmd.sh "/command"`;
a coordinate ending `.0` NPEs `input text`).

## Step 1: state
Record `getprop ro.build.version.release`, `dumpsys package com.mojang.minecraftpe | grep versionName` (last
1.26.71.1), the foreground app. Save the world's current bindings BEFORE deploying: world `cm-1218` (External
storage, folder `slrESFPW2wM=` under `/sdcard/Android/data/com.mojang.minecraftpe/files/games/com.mojang/minecraftWorlds/`;
check `levelname.txt` reads cm-1218): `exec-out cat` its `world_behavior_packs.json` and `world_resource_packs.json`
into `pixel/bindings-before/`.

## Step 2: deploy (import mode; the Pixel is not rooted)
Packs built from committed 58675b4e (verify sha256 first against `C:/git/craftmatic/output/device-round-2026-12-20a/packs.txt`):
`timeout 900 python -u C:/git/craftmatic/scripts/_pixel_dev_deploy.py cm-1218 C:/git/craftmatic/output/fav-all-58675b4e/60380-downtown.mcaddon C:/git/craftmatic/output/fav-all-58675b4e/11388-venetian-neighborhood.mcaddon --serial <address> --exclusive`
(log `pixel/deploy.log`). Enter `cm-1218`; confirm both packs are active. Wands: `/give @s craftmatic:<...>` - read
the item ids from each pack's `behavior_packs/*/items/` (unzip on the PC into a NEW folder under `pixel/`).
`/gamerule doDaylightCycle false`, `/time set noon`. Place each model at 100 %, rotation 0, on clear flat ground,
the two 80+ blocks apart.

## Check S: are the studs drawn (FID-07)
Until this build, every part whose studs are an LDraw "stud group" shipped with a FLAT top: the 1x4 and 1x3 bricks
(3010, 3622), the 6x6 plate 3958, the big baseplates (92438, 2629, 2628), and more. Now they carry studs.
Offline prediction: `C:/git/craftmatic/output/device-round-2026-12-20a/predict-60380-before-after.png` (left = old,
right = new): on 60380 the grey FLOOR PLATES inside the white building's storeys and the grey STREET baseplates
now show rows of studs; before they were flat.
1. 60380: fly to ~4-6 blocks from the white building, looking down ~30-40 degrees into an open storey (as in the
   prediction). Screenshot. Then the street baseplate between buildings from ~4 blocks, looking down. Screenshot.
   Judge each: studs visible as a regular grid on the grey floors / street? (yes / no / partly, where)
2. 11388: the top of a wall built from 1x4 bricks (3010; any parapet or ledge whose top is plain bricks) and its
   ground baseplate, each from ~3-5 blocks. Screenshot each. Studs on the brick tops and on the baseplate?
3. Faults to look for in every shot: studs floating above or sunk into the surface, studs in a wrong colour,
   flicker / z-fighting stripes where a stud meets the plate, holes (sky showing) in a plate top. Note it is the
   Pixel's Vibrant Visuals: vertical faces out of the sun draw BLUE-tinted; that is the lighting, not the pack.
4. Frame rate feel while flying round 11388 (smooth / stutter) - just a sentence.
Undo both placements with their wands; `testfor @e[family=craftmatic]` or the shell type ids = No targets.

## Step 3: restore
Leave the world, force-stop Minecraft, and rewrite the two binding files back to `pixel/bindings-before/` IN PLACE
(`adb exec-in 'cat > <file>'`, never `adb push`); verify with `exec-out cat` + `cmp`. The imported packs may stay
installed. Return to the home screen.

## Content log
Before the restore, leave and re-enter the world once, pull the newest `ContentLog*.txt` as `pixel/ContentLog-20a.txt`
(`exec-out cat`), grep for `[error]`, exceptions, Watchdog, `overridden`.

## Report back
Android version, Minecraft versionName, then per item PASS / FAIL / NOT TESTED (with reason) and the screenshot paths;
written also to `output/device-round-2026-12-20a/pixel/notes.md`. List every file created on the phone and whether
removed. Confirm bindings restored (cmp) and the phone checked in.
