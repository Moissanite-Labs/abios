# GitHub Pages sources

Source for https://moissanite-labs.github.io/abios/, which is served from the root of the **`gh-pages`** branch.

| File | What it is |
|---|---|
| `*.template.html` | Page sources. Edit these. |
| `header.partial`, `footer.partial` | Shared top and bottom of every page. |
| `*.html` | Built pages. Don't edit these by hand. |
| `styles-abios.css`, `abios-site.js` | Styles and the interactive figures. No libraries. |
| `abios-data.js` | Generated data behind the figures: real encoder output and token counts. |
| `inject_version.py` | Builds the pages. Standard library only. |
| `build_data.py` | Generates `abios-data.js`. Needs `requirements-bench.txt`. |
| `plex-*.woff2`, `plex-LICENSE.txt` | IBM Plex fonts (SIL Open Font License), served from the site itself. |

## Build

```bash
python3 site/build_data.py       # only after an encoder, fixture or benchmark change
python3 site/inject_version.py   # after any change under site/, or to a page source below
```

The spec, paper and reproduce pages are rendered from `SPEC-ABIOS-3.md`, `paper/abios.md` and `docs/REPRODUCE.md`. Rebuild after editing those files. `tests/test_site_build.py` fails when a committed page is out of date.

`build_data.py` stops if a session does not decode back to its original messages, or if a total differs from `bench/results/abios-bench.json`.

## Preview

```bash
python3 -m http.server --directory site 8000
```

## Publish

Copy the built files to a checkout of `gh-pages`. The templates, partials and Python scripts stay behind.

```bash
cd site
cp $(ls *.html | grep -v '\.template\.html$') *.css *.js *.svg *.png *.woff2 plex-LICENSE.txt \
  /path/to/gh-pages-checkout/
```
