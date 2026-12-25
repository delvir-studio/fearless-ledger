# Opponent scout page: design reference

> **SUPERSEDED in part (2026-12-25).** This mockup, and the comparison screenshot
> `docs/design/shots/scout-vs-mockup-1440.png`, predate the first-pick correction of 2026-12-25.
> Their "First pick on blue" and "Opening picks on red" blocks assume blue side always has first
> pick, which is not true in 2026. The board now reads first pick from each game's draft
> ("First pick" and "Picking second"). Both files are kept as design history.

This is a design mockup created in a visual design tool, exported as a
standalone page. Treat it as a REFERENCE MOCKUP, not production code:
the markup and inline styles carry the design's precise values — colors,
font sizes, spacing, radii, shadows, layout — which an implementation
should replicate faithfully in its own components and styling system
rather than copy wholesale.

## Contents

- `OpponentScout.dc.html` — the artboard (a Design Component: an `<x-dc>`
  template + a small logic class). The values to replicate live in its
  inline `style="…"` attributes and the `<helmet><style>` block.
- `support.js`, `vendor/` — what the page needs to run in a browser; not part
  of the design.

## Google Fonts

Packed under `vendor/google-fonts/`, with their licenses in `LICENSES.txt` there: Anton, Barlow Condensed.

## Viewing

Extract the .zip, then double-click `OpponentScout.dc.html`. What it links on the web
loads only while online. Files ending in .jsx need a compiler from the web, so
parts of the page built from them work only while online.

Opened that way, the page shows the design as it was exported. If part of it
stays blank, it may load module scripts, a script over 2 MB, or files of its
own. To see those, or your own edits to these files, open it through a local
web server: for example, run `python3 -I -m http.server --bind localhost` in
this folder, open http://localhost:8000 and click `OpponentScout.dc.html`.
