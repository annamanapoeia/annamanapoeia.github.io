# Orion's Belt

A website for mapping how songs lead to other songs. Songs are linked by one-way paths, paths form a web, and webs can be merged, viewed in 3D, shared as files, or built together live.

It is plain HTML, CSS, and JavaScript. Song search and lyric previews use two free public APIs, and shared webs use public [Nostr](https://github.com/nostr-protocol/nips/blob/master/01.md) relays. There is no build step, account, API key, or server to run, so anyone can host their own copy for free. This guide shows how.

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

Open `index.html` in a text editor. Everything you would normally change is in one block near the top, between `SETTINGS` and `END SETTINGS`. Keep the quotes and commas as they are, and write an apostrophe inside single quotes as `’`.

**Change these before publishing**

| Setting | What it does |
| --- | --- |
| `canonical`, `og:url`, `og:image` | Your site's address, used by search engines and link previews. Keep `icon-512.png` at the end of the last one |
| `profile` | Link at the bottom right of every tab: its text (`label`), the site it's on (`on`), and its address (`url`). It's `null` by default, which shows no link |
| `source` | Link at the end of the Guide: its text and address. Use `null` for no link |

**Change these if you like**

| Setting | What it does |
| --- | --- |
| `<title>` | Site name, used in the browser tab, header, and Guide |
| `description` | Summary for search engines |
| `og:title`, `og:description` | Name and summary in link previews. Match them to the two above |
| `tagline` | First line of the Guide |
| `iconText` | Description of your icon for people using screen readers |
| `lyricLines` | How many lines a lyric preview shows. Use `0` to turn lyrics off |
| `online` | Shared webs: the public relays (`relays`) and the colors people can choose (`people`, up to 8). Use `[]` for `relays` to turn shared webs off. See [Shared webs](#shared-webs) |
| `online.directory` | The name your [public listings](#public-listings) are filed under. Use your own site's address to have your own list, or `''` for no Public tab. A fork that leaves this unchanged shows the original site's list |
| `online.blocked` | Web IDs to leave out of your site's Public tab, such as `['3f2a…']`. The ID is under Details on each listing |
| `colors` | Colors of the pages and the 3D view, as six-digit hex codes |
| `songs` | The starter web and the example list in the Guide: title, artist, album. A song can have a fourth value, which is how the Guide shows it. Use `[]` for no starter web |

**Two things have to stay in other files**

- **Installed app name:** `manifest.webmanifest`. Match `name`, `short_name`, `description`, `background_color`, and `theme_color` to your settings. Browsers read this file directly.
- **Icons:** replace `favicon.png` (64 × 64), `icon-192.png` (192 × 192), `icon-512.png`, and `icon-maskable.png` (both 512 × 512), keeping the file names. See [License](#license).

If you have [Node.js](https://nodejs.org/), run `node core.test.js` to check your settings. It reports a mismatched app name, a bad color or relay address, or a song without an artist.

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

- The starter web loads, search finds songs, and Lyrics shows a preview.
- The small gray text at the bottom left shows your address.
- The link at the bottom right and the source link in the Guide go to your pages, if you kept them.
- In Webs, start a shared web and open its link in a private window. Each window should show the other person.
- After one visit, the site still opens with your connection off.

## Updating your copy

Edit or upload the changed files, and the site republishes itself. When you take a newer `index.html` from the original, copy your settings block into it. Returning visitors keep their own webs, so a new starter web only appears for new visitors. If you add or rename a file the site loads, add it to `FILES` in `sw.js` so it works offline, and change the `CACHE` name there.

## Protocol version

This is version 1.1 of the **ob-hypnosphere** protocol, which any site or program can follow to exchange webs. The version is set once, as `PROTOCOL` in `core.js`. The Guide shows it, and exported web files carry it as `protocol`. Version 1.1 covers:

- **Rules:** songs, paths, and pushes, in `PLAN.md`
- **Files:** `orions-belt-web` files with `version` 1, including the [push log](#push-log)
- **Shared webs:** encrypted messages with `v` 1, and [their links](#shared-webs)
- **Identity:** [personal and web keys, codes, and proofs](#identity-keys)
- **Public listings:** [signed entries anyone can search](#public-listings), new in 1.1

Version 1.1 also stops listing a path when every step is already in earlier paths. Files, links, messages, and keys from 1.0 still work.

Forks can change the site's name, look, songs, and relays and still follow 1.1. If a fork changes the rules or formats, give its protocol another name or version so files and messages aren't confused. Files without `protocol` were made before 1.0 was named and still open.

## Files

- `index.html`: settings, page, and Guide
- `style.css`: design
- `core.js`: song matching, paths, push rules, import and export, merging, shared web views, search ranking, lyric matching
- `zip.js`: reads and writes .zip bundles, with no libraries
- `app.js`: interface, storage, and requests to MusicBrainz and LRCLIB
- `viz.js`: 3D view, with no libraries. Webs over 600 songs are drawn with WebGL2
- `layout.js`: arranges large webs in the background
- `net.js`: identity and shared web keys, encryption, checks, and relay connections
- `online.js`: shared web screens
- `secp256k1.js`: signatures, from [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1) 3.3.0
- `sw.js`, `manifest.webmanifest`: offline use and installation
- `core.test.js`: tests for the rules, settings, dates, push log, shared web rules, identity keys, and bundles
- `PLAN.md`: product rules and known limits
- `*.woff2`, `*.png`: fonts and icons

## Good to know

- **Webs stay in each visitor's browser.** You can't see them, and clearing site data deletes them. Visitors can keep copies with "Back up all webs."
- **Two copies under one address share saved webs.** This happens with two copies in different folders of the same `github.io` address.

- **Size limits.** The 3D view shows up to 50,000 songs and 150,000 steps, keeping the most connected songs when a web is larger. Browsers without WebGL2 show up to 4,000. Collections too big for the browser's basic storage, about 5 MB, move to its larger storage automatically. The file format is the same at every size.
- **Dates.** Songs have `addedAt` and paths have `createdAt`, both in UTC. Files from before `addedAt` existed still open, and use the date of the oldest path that contains the song.

- **Only expected connections.** `index.html` sets a content security policy from your settings. The browser then blocks scripts from other sites, and connections to anything except MusicBrainz, LRCLIB, and your relays. If you add another service, such as analytics, add its address there.

## Shared webs

You don't run or store anything for these. Visitors' browsers connect straight to the relays in your settings, and only when they open a link, go online in a web, or use the Public tab.

- **Links.** Each shared web has a reading key and an adding key. A view link holds the first, and an adding link holds both. Links can't be taken back.
- **Opening a link.** The web opens in Visualization at once, read only, with no name or key. The viewer isn't announced to anyone. **Join Web** asks for a name, color, and key, and with an adding link the viewer can then push. Someone who already joined on that device goes straight in as themselves.
- **What relays get.** Encrypted messages, the shared web's public ID, and each visitor's IP address and activity times. They can't read songs, names, or paths.
- **What people in a web get.** Each other's name, color, current song, and pushed paths, but not IP addresses. While someone has an unfinished branch, their current song stays the one it starts from, so the branch isn't revealed.
- **Messages.** Pushes and removals are event kind 8463, which relays store. Who's here is kind 28463, which relays pass along without storing. Contents use AES-256-GCM. Each message is signed by the person inside the encryption, and by the adding key (or a temporary key for who's here) outside it.
- **Limits.** 3,000 stored messages in a web and 200 people shown at once. The defaults were tested with small groups on public relays, and the list of people with simulated crowds on a local relay.
- **Choosing relays.** Use at least two or three that accept these kinds without an account or payment. The default relays are run by other people, who can change their rules, delete old messages, or shut down. Each visitor's device keeps a copy and resends what a relay is missing.
- **No moderation or accounts.** Names aren't verified unless people [check each other's keys](#identity-keys), and the site has no way to remove another person's push for everyone. Someone with an adding link and their own tools could ask relays to delete messages, but devices that have copies send them back.
- **Not audited.** The encryption uses the browser's built-in tools and a well-known signature library, but nobody outside the project has reviewed how this site combines them.

## Public listings

The Public tab lists shared webs anyone can join. The list isn't on a server of yours. Each listing is a signed entry on the relays in your settings, filed under `online.directory`, and the browser does the searching.

- **Entry.** Event kind 38463, with the web's public ID as `d` and `ob-hypnosphere:DIRECTORY` as `t`. A newer entry from the same key replaces the older one, and an empty one removes it.
- **Contents.** Unencrypted JSON: `v` 1, `name` (80 characters), `about` (300), `tags` (up to 8, 24 characters each), `link` (a view or adding link), and `proof`. Showing who listed it adds `by`, a personal or web key's ID, and `sig`.
- **Signing key.** SHA-256 of `orions-belt:listing-key:v1:DIRECTORY:WEB:SECRET`, where `SECRET` is the lister's key for that web. It can't be matched to their identity, and restoring that key restores control of the listing.
- **Proofs.** `proof` is the web's adding key signing SHA-256 of `orions-belt:listing:v1:DIRECTORY:WEB:LISTING-KEY`, so only someone who can push to a web can list it. `sig` is the shown key signing SHA-256 of `orions-belt:listed-by:v1:DIRECTORY:WEB:LISTING-KEY:ID`. Entries that fail are ignored.
- **Same web, several listings.** Each person who can push to a web can list it once, so a web can appear more than once.
- **Limits.** Browsers load up to 2,000 listings. Relays can delete old ones. A lister's device sends theirs again when they open the tab.
- **Moderation.** Nobody reviews listings. `online.blocked` hides webs on your site only, and visitors can hide listings on their own device.

## Identity keys

An identity is a random secp256k1 key and nothing else. There is no account, list, or authority. People or programs check each other directly, over any channel, and each device keeps its own list of keys it has checked.

| | Personal key | Web key |
| --- | --- | --- |
| Used in | Any web | One shared web |
| Public ID | `obp1_…` | `obw1_…` |
| Secret backup code | `OB-…` | `OBW-…` |

1. The checker makes a random code, `obc1_…`, and sends it.
2. The other side signs it with either kind of key and returns a proof, `obs1_…`.
3. The checker tests the proof against that exact code and gets the ID that signed it.

All formats include a checksum. The first four bytes of SHA-256 over the prefix and the data are added to the data, and the result is written as base64url after the prefix. An `obp1_` ID holds the 32-byte public key. An `obw1_` ID adds the first 8 bytes of SHA-256 of `orions-belt:web:` and the web's public ID. A proof is `obs1_ID.CODE.SIGNATURE`, a BIP-340 Schnorr signature of SHA-256 of `orions-belt:identity:v1:ID:CODE`. The signature covers the ID, so a web key's proof can't pass as a personal one.

Programs can use `net.js` in Node.js, with no relay or website:

```js
const Net = require('./net.js');
(async () => {
  await Net.ready();
  const key = Net.newKey();                          // Keep this secret
  const code = await Net.newCheck();                 // The checker sends this
  const proof = await Net.prove(key, null, code);    // For a web key, pass the web's public ID instead of null
  console.log(await Net.checkProof(proof, code));    // { id, kind, key, tag }, or null if it isn't valid
})();
```

`core.test.js` has fixed examples for testing other versions of this.

People manage their keys under **Webs > Keys**, and can have several of each kind. An `OBW-` code is the packed key and web ID, a dot, and the web's invite, so it opens that web on another device. Removing a key deletes it from that device only.

A proof shows control of a key, not a real name. Someone could forward a code to the real key holder and return their answer, so send codes where you already know the person. A starter's ID in an invite is a claim to check, and gives no extra powers. Use each code once.

## Push log

Exports have an optional `log` list. Each entry has a `song`, the song before it in the path (`after`, empty for the first), its place in the path (`step`, from 1), `how`, and the UTC time it was pushed (`at`).

- `searched`: the song was found by search or entered by hand. Every push counts, including repeats.
- `branch`: the song was chosen from the web, and the path left its existing steps there with a searched song or a new step.

Other explored songs, pasted playlists, and the starter web aren't logged. Clicking alone never logs anything. Entries only begin with this version, and files without a log still open. When copies of a web are combined, an identical entry counts once. In shared webs, a push message marks each song with `log`, and hiding or removing a push takes its entries with it.

## APIs

Visitors' browsers call both services directly. Neither needs a key, and webs are never sent to them. Both can see the visitor's IP address.

| | MusicBrainz | LRCLIB |
| --- | --- | --- |
| Used for | Song search | Lyric previews |
| Called | When someone types a search | When someone selects Lyrics |
| What is sent | The search text | The song's title and artist, plus your site's name and address |
| Limits | One request per second, which `app.js` follows | [About 45 to 90 requests a minute](https://lrclib.net/docs) for each visitor's IP address. `app.js` waits when LRCLIB asks it to |
| Terms | [Free for non-commercial use](https://musicbrainz.org/doc/MusicBrainz_API). Contact them first if your site is commercial | [Open to all users and applications](https://lrclib.net/docs) |

Lyrics are kept only until the page is closed. They are never saved, exported, or included in these files.

LRCLIB being open doesn't make the lyrics free to reuse. Most are owned by their songwriters or publishers, so previews are short and link to LRCLIB for the rest. Set `lyricLines` to `0` if you don't want lyrics on your copy.

## License

The code is under the [MIT License](LICENSE). You can use, change, and share it, but keep the `LICENSE` file and its copyright notice.

[noble-secp256k1](LICENSE-SECP256K1.txt) is also under the MIT License. Keep its license file.

The [Hanken Grotesk](FONT-LICENSE-HANKEN-GROTESK.txt) and [Tilt Neon](FONT-LICENSE-TILT-NEON.txt) fonts are under the SIL Open Font License. Keep those files with the fonts. Tilt Neon is a reduced copy with Latin characters only.

The icon artwork was supplied by annamanapoeia and has no stated reuse terms, so use your own images or ask first.
