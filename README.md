# Orion's Belt

Orion's Belt is a website for making and exploring Hypnosphere webs. Hypnosphere is the underlying protocol: the rules for songs, one-way paths, and webs, plus the JSON format used to share them.

Log playlists as one-way paths and explore the web of songs they form.

**Live site:** https://annamanapoeia.github.io

Everything runs in the browser. There is no build step, account, or server.

## Publish

1. Create a public repository named exactly `annamanapoeia.github.io`.
2. Upload every file in this folder to the top level of the repository.
3. Open Settings > Pages. Under "Build and deployment", choose "Deploy from a branch", then `main` and `/ (root)`.

GitHub says changes can take up to 10 minutes to appear.

To host a fork elsewhere, change the `annamanapoeia` addresses in `index.html` and this file. All other links are relative.

## Files

- `index.html`, `style.css`: page and design
- `core.js`: song identity, paths, deploy rules, import/export, merging webs, search ranking
- `app.js`: interface, storage, MusicBrainz requests
- `viz.js`: 3D view, drawn on a canvas with no libraries
- `sw.js`, `manifest.webmanifest`: offline support and installation
- `core.test.js`: rule tests, run with `node core.test.js`
- `PLAN.md`: product rules and roadmap

## Data

Webs are saved in each visitor's browser. Clearing site data deletes them, so export backups. Any other project hosted at `annamanapoeia.github.io` shares the same browser storage.

Song search uses the [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API), which is free for non-commercial use and limited to one request per second. Search text is sent to MusicBrainz; webs are not.

## License

The code is open source under the [MIT License](LICENSE). The [Hanken Grotesk](FONT-LICENSE-HANKEN-GROTESK.txt) and [Tilt Neon](FONT-LICENSE-TILT-NEON.txt) fonts are under the SIL Open Font License; Tilt Neon is a reduced copy with Latin characters only. The icon artwork was supplied by annamanapoeia.
