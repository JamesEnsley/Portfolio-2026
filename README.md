# James Ensley portfolio

Plain HTML, CSS and JavaScript. There is no build step: open `index.html` to preview, push to `main` to publish.

| To change | Edit |
| --- | --- |
| Any text, project or job | `index.html` (each item is an `<article>` under a comment such as `BATTERY`) |
| A project's More info window | the `<div class="more">` under its `MORE INFO window` comment in `index.html`. Swap `<div class="slot">Image</div>` for `<img src="img/name.webp" alt="What it shows" loading="lazy">` |
| Colours and fonts | the `:root` block at the top of `css/style.css` |
| The 3D models, animations, camera angles and labels | `js/models.js` (see `VIEWS`) |
| The cold plate gradient (assumptions are at the top) | `js/plate.js` |
| The heat pump cycle (data and assumptions are at the top) | `js/cycle.js` |
| Which scenes an item shows, their names, notes and seconds | that item's `data-scenes` in `index.html` |
| Scenes joined into one animation | `SEQ` in `js/models.js` |

To add a photo, copy an `<a><img></a>` line inside that item's `shots` block. The `alt` text is also the caption. Use `class="w"` for charts and CAD on a white background.

The 3D scene uses three.js (MIT License), bundled in `js/vendor`. Browsers without WebGL show the `img/model-*.png` stills instead.

Icons: Pixelarticons (MIT License).

Fonts: Pixelify Sans, Jersey 15 and Chakra Petch, all under the SIL Open Font License.
