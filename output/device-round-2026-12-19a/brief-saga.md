# Saga round 2026-12-19a - brief (delete our old staging dirs; Tumbler 76240 boost, VEH-23)

The user (2026-12-19) approved deleting our deploy staging dirs on the Saga ("You may delete them").

## HARD RULES (binding, copy whole)
1. NEVER run a recursive delete (`rm -rf`, `rm -r`, `Remove-Item -Recurse`, `rmdir /s`, toybox `find -delete`), on
   the PC or the phone, including in temp dirs, via globs and via variables. Delete file by file (`rm <file>`, then
   `rmdir` of an emptied dir). Use a NEW directory name instead of clearing an old one.
2. NEVER reboot the phone or clear app data. NEVER `stop`/`start`, `setprop ctl.restart zygote` or any framework
   restart on a Saga.
3. Lock screen, a phone call, or another app in the foreground that you did not open = STOP and report. Do not unlock.
4. Touch ONLY the rooted test Saga O1N1XT412200373 (last at 192.168.0.83:5555; try `timeout 60 adb connect
   192.168.0.83:5555` once; then `adb -s 192.168.0.83:5555 shell getprop ro.serialno` MUST read O1N1XT412200373; if
   either fails, STOP and report, do not scan for it). Pin `export ANDROID_SERIAL=192.168.0.83:5555` for EVERY adb
   command. NEVER touch the Pixel 11 Pro 65230DLKX002WX (USB), the Pixel 8 Pro, the Saga O1N1XT172300325, the S25
   Ultra (SM-S938U1), the daughter's tablet, Samsung R5CXC2S7TSL / R52YA030S7P / RF8MB0R6HLR, or any other device.
5. CHECK OUT first: `bash ~/.claude/skills/android-test-devices/device-share.sh out -s 192.168.0.83:5555 claude-453fb325@wills-pc 120 "staging cleanup + Tumbler boost"`
   (the adb address, not the serial, is what the script accepts). Exit 3 or 4 = held by someone else: STOP and report.
   CHECK IN at the end whatever happens (`device-share.sh in -s 192.168.0.83:5555 claude-453fb325@wills-pc "<what was left>"`).
6. Leave no trace: save world 925's original `world_behavior_packs.json` and `world_resource_packs.json` to
   `saga/bindings-before/` before the deploy, restore them byte-equal at the end (Minecraft force-stopped, in-place
   root `cat`, read back with `adb exec-out cat` and `cmp`), return the phone to the screen it started on. Undo every
   placement with its wand's Undo, remove every block you placed, `/camera @s clear`, restore gamemode/time/position.
7. Screenshots below 2000 px on every side and below 4 MB.
8. Write ONLY under `C:/git/craftmatic/output/device-round-2026-12-19a/saga/`. No git commits.
9. Saga input: plain `input tap` is ignored, use `input swipe x y x y 90`. Commands: type one character at a time
   (`scripts/_saga_chat.sh` in C:/git/craftmatic). Git Bash needs `MSYS_NO_PATHCONV=1` for adb pull/push/exec-out
   device paths. Wrap EVERY adb call in `timeout 60`, screenrecord in `timeout 200`, the deploy in `timeout 900`.
   Read `C:/Users/wills/.claude/skills/android-test-devices/SKILL.md` before any adb command.
10. May delete files OUR work created on the phone (our recordings, our staging dirs, entities we placed), file by
   file, listed before deleting, reported after. NEVER the user's worlds, settings, other apps, or app data, and NEVER
   anything under `/sdcard/Android/data/com.mojang.minecraftpe/` (the dev packs there stay).

## Step 1: state
Record `versionName` (`dumpsys package com.mojang.minecraftpe | grep versionName`; 18b read 1.26.70.3), the foreground
app, and `su -c 'ls -la /data/local/tmp'` (save to `saga/tmp-before.txt`).

## Step 2: delete our old staging dirs (approved by the user)
Targets: every `/data/local/tmp/craftmatic-deploy-*` directory and any other `/data/local/tmp/craftmatic-*` directory
(all are staging/backup dirs made by our `scripts/_pixel_dev_deploy.py` or earlier rounds; rounds 18a/18b left
`craftmatic-deploy-20261218-185949-272972` and `craftmatic-deploy-20261218-202901-249228`, older ones exist too).
Do NOT touch anything else in /data/local/tmp (other tools' files stay).
1. For each target dir D: `su -c "find D -type f"` -> save the list to `saga/staging-files-<name>.txt`, plus
   `su -c "find D -type d"` -> `saga/staging-dirs-<name>.txt`. Report the count and total size (`du -sk`).
2. Delete the files one at a time: a device-side loop that reads the saved list line by line and runs `rm -- "$f"` on
   each one (push the list to a NEW file `/data/local/tmp/cm-19a-list.txt`, run `su -c 'while IFS= read -r f; do rm -- "$f"; done < /data/local/tmp/cm-19a-list.txt'`).
   No `rm -r`, no `find -delete`, no globs in rm.
3. Then the directories deepest first: sort the dir list by depth descending and `rmdir -- "$d"` each (same loop
   shape). A `rmdir` that fails means a file was left: list it, report, do not force.
4. Remove `/data/local/tmp/cm-19a-list.txt` (and any other list file you pushed) with `rm` at the end.
5. `su -c 'ls -la /data/local/tmp'` -> `saga/tmp-after.txt`. Report what was removed and anything left.
Do step 2 BEFORE the deploy in step 3 (the deploy makes a new staging dir; that one is removed the same way at the end
of the round, file by file).

## Step 3: deploy the Tumbler
Pack built from committed f5086379 (verify sha256
bf562e9e0625a34a1699ac641f31c1f39247741c4a4ea17c944214739f699e9e first):
`C:/git/craftmatic/output/pixel-1218-f5086379/76240-batmobile-tumbler.mcaddon`
Save the bindings (rule 6), then
`timeout 900 python -u C:/git/craftmatic/scripts/_pixel_dev_deploy.py "<world 925's levelname>" <pack> --serial 192.168.0.83:5555 --exclusive --prune-stale`
(log `saga/deploy.log`). Round 18b's notes and tools are in `C:/git/craftmatic/output/device-round-2026-12-18b/saga/`
(`notes.md`, `tools/`: copy what you need into this round's `saga/tools/`; `stickjump.sh` is the two-finger
stick + Jump sendevent tool; `place*.sh`, `undo*.sh`, `cmd.sh`, `enter.sh` placed and drove the car in 18b).

## Check B: the boost (VEH-23)
Saga 18b: pressing Jump while driving showed "[BOOST]" then a cooldown "[BOOST 2.1s]", but the HUD read 43 mph in
every sample - samples were ~1 s+ apart, so a 1.5 s boost may have been missed, OR the boost does not raise the speed
on the device. Offline (the pack's own script in the simulator): at 43 mph (19 blocks/s) a Jump press sets the boost
for 1.5 s, the car accelerates at 14 blocks/s2 to 26 blocks/s = 58 mph within ~0.5 s, holds it to 1.5 s, then slows
back to 43 mph; the cooldown shows "[BOOST n s]" counting from 4.5.
1. In world 925, Creative, at a clear flat spot (e.g. around 8900,-60,8800 as 18b, nothing within 100 blocks in the
   driving direction), place 76240 at 100 %, rotation 0, with its wand. Mount with
   `/ride @s start_riding @e[type=craftmatic:batmobile_76240_car,c=1] teleport_rider`.
2. Turn on the vehicle log: `/scriptevent craftmatic:vehicle_telemetry on` (it writes one `CMVT {...}` line per second
   to the content log with `speed` in blocks/s, `input` and `event`).
3. Start `timeout 200 adb shell screenrecord --time-limit 20 /sdcard/s19a-b1.mp4` in the background, then at once run
   `stickjump.sh <forward dy> 14 7` (stick forward full for 14 s, Jump tapped at 7 s, when the car is at top speed).
   Pull the recording. Make a 10 fps contact sheet (under 2000 px) of the HUD line only (crop the HUD text) from 1 s
   before the Jump to 4 s after it, and read the "CAR <n> mph" number in every frame into `saga/boost-b1.csv`
   (frame time, mph, the hint text). Repeat once more (`s19a-b2.mp4`) after the cooldown ends.
4. `/scriptevent craftmatic:vehicle_telemetry off`. Leave and re-enter the world once (flushes the log), pull the
   newest `ContentLog*.txt` as `saga/ContentLog-19a.txt` (`exec-out cat`), and extract every `CMVT` line to
   `saga/cmvt.txt`. Report the `speed` values around the boost (the line with `"event":"boost"` and the next 3).
5. Verdict: PASS if the HUD shows > 43 mph (predicted up to 58) for about 1.5 s after the press and the CMVT speed
   exceeds 19.5; FAIL with the numbers otherwise. Also report whether the stick input (`input` in CMVT) stayed at full
   forward while the Jump finger was down (a second touch may change the stick reading).
6. Dismount, undo the placement with its wand; `testfor @e[type=craftmatic:batmobile_76240_car]` = No targets.

## Content log
grep the content log for `[error]`, exceptions, Watchdog, `overridden` and report each.

## End
Restore bindings (rule 6), remove this round's deploy staging dir file by file as in step 2, delete the
`/sdcard/s19a-*.mp4` recordings after pulling them, return to the starting screen, check in.

## Report back
versionName; per step PASS / FAIL / NOT TESTED (with reason) with numbers and paths; the staging dirs removed (names,
file counts, sizes) and anything left; every phone file created and whether removed; bindings restored (cmp result);
check-in confirmed. Write the same to `output/device-round-2026-12-19a/saga/notes.md`. Keep the reply short.
