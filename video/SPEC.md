# Fearless Ledger demo film: spec

GOAL:    a coach or analyst (and a judge) sees the board work end to end on a real pro series and trusts the numbers because every one shows its sample.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps, MP4. Public on YouTube. Under 3:00.
TIME:    168.1 s (voice is the clock: `timing.json`, built by `timing.py` from `assets/voice/*.wav`).
LOOK:    the app's own ledger medium (web/public/tokens.css). Ground #0e0f12 flat, no texture, no vignette, no glow.
         Ink #f4f2ee; muted #a3a7af; line #2b2d33; accent #ff6a1f only on what burns, what is left and the one number per shot.
         Display Anton 400 uppercase (52-200 px, tracking 0); text Barlow Condensed 500/600/700 (28-52 px); mono for real terminal/report lines (26-30 px).
         Structure is 2 px ink rules and outlined chips (2 px border: ink = our side, accent = theirs), square tallies. Nothing rounded.
OBJECTS: the real board (live captures at 2x, `capture/shots.mjs`); champion chips from the real series; real test and inspection output.
MOTION:  enter power3.out 0.45 s; camera power2.inOut 0.8 s; highlights draw left to right in 0.35 s (clip-path), hold, fade 0.3 s.
         One hero move per shot; the camera never moves while a line is being read.
SHOTS:   hook 0-13.9 (chips fill five game columns and burn; counter 0 -> 40) | intro 13.9-24.2 (wordmark, who it is for, "what do they have left?", wordmark lands in the app header)
         | scout 24.2-54.5 (select, key read + sample, pools + comfort count, opens with / saves for later)
         | planner 54.5-93.3 (Next game click, burned G1, comfort left, five bans, Reveal game 2 hits, steps to game 5, 0 of 4 left, bans move)
         | method 93.3-130.9 (569 series / 0 repeats, backtest table, bars 29.2 vs 39.0 and 66.6 vs 64.6 drawn to one scale, "small edge")
         | built 130.9-159.9 (pipeline ledger, Junie test run output, inspection before/after) | close 159.9-168.1 (190 px wordmark lockup, 60 px line "Draft the series, not just the game.", URL, Delvir).
SOUND:   narration only (Kokoro af_heart, on device). No music. Pixabay-licensed clicks on real clicks, whooshes on cuts, pops on number landings.
BANNED:  dark void with floating small type; glow; gradients; glass; three cards in a row; title over dimmed screenshot; logos of any third party
         (no game, league, team, data-provider or IDE logos); the access code; invented UI; numbers not on the Method screen or in the repo.
QA:      frames at 1, 5, 12, 20, 23.8, 24.4, 30, 38, 45, 52, 57, 62, 67, 70, 75, 80, 88, 91, 97, 105, 113, 120, 127, 135, 142, 152, 157, 163, 166.

## Rebuild
Screens and voice are gitignored (large, and the screens show licensed-data statistics). To rebuild:
1. `npm run build`, then `ACCESS_CODE=<any 16+ characters> npx vite preview` in one terminal and `CAPTURE_CODE=<the same> CHROME_PATH=<chrome-headless-shell> node video/capture/shots.mjs video/assets/screens` in another. It captures the eight film pages from the local build. Compare `boxes.json` with the highlight boxes in `compositions/`: if a page grew, move the boxes.
2. Voice: `hyperframes tts "<tts or text>" --voice af_heart --speed 1.06 --output video/assets/voice/<id>.wav` for each line of `narration.json`, then `python3 timing.py` and `python3 captions.py <transcript.json>`. The voice is deterministic: an unchanged line comes out byte for byte the same, so one line can be redone alone. If a line's length changes, update the start times in `index.html` from `timing.json`.
3. `hyperframes render -o out/<new name>.mp4 -q delivery`, then loudness-normalise the audio to -16 LUFS / -1.5 dBTP with ffmpeg `loudnorm` (two-pass, linear), video stream copied.
Hook chips are illustrative (the series' champion names, shuffled); the real series appears on the board itself.
