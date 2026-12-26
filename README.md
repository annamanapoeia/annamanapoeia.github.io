# Orion's Belt

A website for mapping how songs lead to other songs. Songs are linked by one-way paths, paths form a web, and webs can be merged, viewed in 3D, and shared as files.

It is plain HTML, CSS, and JavaScript. There is no build step, account, API key, or server to run, so anyone can host their own copy for free. This guide shows how.

## What you need

- A copy of these files. On this repository's page, select **Code > Download ZIP** and unzip it, or select **Fork**.
- Somewhere to host static files. The steps below use a free GitHub account.
- A text editor, if you want to change anything.

## 1. Try it on your computer

This step is optional and needs [Python](https://www.python.org/downloads/). In the folder that contains `index.html`, run:

```
python3 -m http.server 8000
```

On Windows, use `py` instead of `python3`. Then open http://localhost:8000.

## 2. Make it yours

Change these before publishing:

| What | Where |
| --- | --- |
| Site address | `index.html`: the `canonical`, `og:url`, and `og:image` lines near the top |
| Profile link in the navbar | `index.html`: the line with `class="nav-link"`. Change the address, the name, and the `aria-label`, or delete the line |
| Source code link | `index.html`: "View the source on GitHub", at the end of the Guide |
| Icon artwork | Replace `favicon.png` (64 × 64), `icon-192.png` (192 × 192), `icon-512.png`, and `icon-maskable.png` (both 512 × 512), keeping the file names. See [License](#license) |

Change these if you like:

| What | Where |
| --- | --- |
| Site name | Search for `Orion` in `index.html`, `manifest.webmanifest`, `app.js`, and `core.js`. One result is a song title in the starter web |
| Colors | `style.css`: the main values are at the top. The 3D view's colors are in `viz.js` |
| Songs new visitors start with | `core.js`: the list in `starterWeb()`. Change the matching list in the Guide in `index.html` too |
| Guide text | `index.html`: the section with `id="infoView"` |

All other links are relative, so the site works at any address, including inside a folder.

## 3. Publish on GitHub Pages

If you forked the repository, rename it under **Settings > General** using the naming rule in step 1, make your changes there, and continue from step 3.

1. Create a public repository. The name decides the address:
   - `YOUR-USERNAME.github.io` gives you `https://YOUR-USERNAME.github.io/`
   - Any other name, such as `songs`, gives you `https://YOUR-USERNAME.github.io/songs/`
2. Select **Add file > Upload files**, add everything in this folder, and commit. `index.html` must be at the top level, not inside another folder.
3. Open **Settings > Pages**. Under "Build and deployment", choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. Wait for the address to appear on that page, then open it. GitHub says changes [can take up to 10 minutes](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) to publish.

To use another static host, upload the same files there. Use an `https` address, because offline use and installation need it.

## 4. Check your copy

- The starter web loads, and search finds songs.
- The small gray text at the bottom left shows your address.
- The navbar and source links go to your pages.
- After one visit, the site still opens with your connection off.

If you changed `core.js` or the starter songs and have [Node.js](https://nodejs.org/) installed, run `node core.test.js`. It checks the rules and that both song lists match.

## Updating your copy

Edit or upload the changed files, and the site republishes itself. If you add or rename a file the site loads, add it to `FILES` in `sw.js` so it works offline, and change the `CACHE` name there.

## Files

- `index.html`, `style.css`: page, Guide, and design
- `core.js`: song matching, paths, deploy rules, import and export, merging, search ranking
- `app.js`: interface, storage, and MusicBrainz requests
- `viz.js`: 3D view, drawn on a canvas with no libraries
- `sw.js`, `manifest.webmanifest`: offline use and installation
- `core.test.js`: tests
- `PLAN.md`: product rules and known limits
- `*.woff2`, `*.png`: fonts and icons

## Good to know

- **Webs stay in each visitor's browser.** You can't see them, and clearing site data deletes them. Visitors can keep copies with "Back up all webs."
- **Two copies under one address share saved webs.** This happens with two copies in different folders of the same `github.io` address.
- **Song search uses the [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API).** It is free for non-commercial use and allows one request per second, a limit `app.js` already follows. If your site is commercial, contact MusicBrainz first. Search text is sent to MusicBrainz; webs are not.

## License

The code is under the [MIT License](LICENSE). You can use, change, and share it, but keep the `LICENSE` file and its copyright notice.

The [Hanken Grotesk](FONT-LICENSE-HANKEN-GROTESK.txt) and [Tilt Neon](FONT-LICENSE-TILT-NEON.txt) fonts are under the SIL Open Font License. Keep those files with the fonts. Tilt Neon is a reduced copy with Latin characters only.

The icon artwork was supplied by annamanapoeia and has no stated reuse terms, so use your own images or ask first.
