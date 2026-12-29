# Orion's Belt plan

Orion's Belt is a site for making, exploring, and sharing webs of songs.

Protocol: ob-hypnosphere 1.1. See `README.md`.

## Purpose

Turn song associations into data quickly, connect them into webs, and share those webs, with everything stored on the user's device unless they choose to join a shared web.

## Rules

1. **Songs are unique.** Each song has one entry per web. Versions by the same artist count as one song; covers by other artists are separate.
2. **Paths are single units.** A pushed path is stored whole, in order, and one way.
3. **Only users create routes.** Steps exist only because a user pushed them. Nothing is suggested, inferred, or reversed.
4. **Browsing isn't data.** If every step already exists in that direction, Push adds no path. If any step is new, the whole path is saved. A path with no new steps is never listed, including in shared, combined, and uploaded webs.
5. **Paths can cross.** At a shared song, the branch list shows every pushed next step and its path name.
6. **Pushes are logged.** On Push, each searched song gets a dated log entry, including repeats, and so does the song a branch starts from. Exploring, pasting, and clicking without pushing aren't logged. Songs still have one entry and repeat paths aren't added.

## Two windows

- **Path:** the running playlist, new-step markers, remove last, clear, paste playlist, and Push.
- **Branch:** search, the pinned song, and the songs that directly follow it. Choosing a song pins it and adds it to the path.

## Data

A web contains `songs` (id, title, artist, album, MusicBrainz id, time first pushed) and `paths` (id, name, time pushed, ordered song ids). Branches are worked out from the paths and never stored separately, so they can't drift apart.

Each web exports to one JSON file. Uploaded webs stay separate. "Back up all webs" puts every web in one file. A bundle is a .zip with one JSON file per chosen web. The browser packs and unpacks it, and the user picks which webs to take out.

## Webs

The Webs tab lists every web, with a checkbox for each. Any number of files can be uploaded at once; uploaded webs are checked automatically, and exact copies are skipped. Explore shows all checked webs as one view: shared songs become one entry, duplicate routes appear once, and paths with the same name get their web's name added. Merging creates no new steps and never changes the webs.

Push checks for new steps across every checked web, then saves to the one chosen under "Save new paths to". "Export web" in Explore turns every checked web into one, either as a file or as a new web in the Webs tab. The new web starts unchecked, so the current session doesn't change. Each web in the list also has its own Download button.

## Visualization

A 3D view of the checked webs, using the same merged data as Explore. Each song is one node and each pushed step is one arrow. Spin, zoom, and tap to travel between songs. Selecting a song doesn't change the path; "Add to path" does.

Webs over 600 songs are drawn by the graphics chip and arranged in the background. The view shows up to 50,000 songs.

Choosing a star lists every song one step before or after it as a jump. A jump moves the map there and makes that star the start of a new branch in Explore. It isn't a step, so jumping backward doesn't break the one-way rule.

Anywhere else a pushed song appears, a star button or its underlined title moves the map to it without changing the path.

## Shared webs

A shared web is a group space where the messages are paths. The site starts offline unless it's opened with a link. Going online shows only the shared web in Explore and Visualization, and Push saves only there. A person's own webs never change. Visualization keeps its offline design until then.

- **Joining:** by link. A link opens the web in Visualization right away, read only, so it can be explored with no setup. Join Web then creates an identity (name and color, no account), with a short security explanation. After joining, view links explore and adding links push.
- **People here:** choosing someone in Visualization goes to the song they're on. Someone with an unfinished branch is shown at the star it starts from, and the branch stays private until pushed. Six people show in a row, and a searchable list has everyone. On the map, a group of more than three at one song shows as one name and a count.
- **Rules:** the same as any web. Songs are unique, paths are whole and one way, and nothing is generated. Duplicate routes show once. If the path that had a route first is removed, a later push of it is listed instead.
- **Removing:** only the person who pushed a path can remove it for everyone. Others can hide it on their own device.
- **Identity:** a random key, either personal or only for one web. A person can have several of each. Keys lists them, copies or removes them, and goes to the web each one leads to, after asking to go online. People or programs check each other with a code and a signed proof. There is no authority, and starting a web gives no extra powers.
- **Network:** encrypted messages through public Nostr relays, chosen over direct connections so people in a web never get each other's IP addresses. There is no server to run.

## Public webs

A list of shared webs that anyone can search by name, description, or tag, and join to view or push. Listings are kept on the relays under the site's `directory` name, so there's no server. Only someone who can push to a web can list it, and they can show a personal key, a web key, or neither. The tab connects only after the visitor asks. Moving people between separate networks of servers is left for later.

## Starter web

New visitors begin with "Starter web", one path of the songs in the settings at the top of `index.html`. The Guide tab shows the same list. It works like any other web and can be unchecked, edited, or deleted. Existing webs are never replaced.

## Search

The checked webs are searched first, then [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API) for title, artist, and album. No API key is needed. Songs can also be entered by hand. Searching by lyrics is left out.

The Lyrics button in Explore and Visualization shows a song's first few lines from [LRCLIB](https://lrclib.net/docs), an open lyrics database that needs no API key. Lyrics are requested only when someone asks for them, and are never saved in a web or an export.

## Stages

1. **Website (this version):** all of the above, hosted on GitHub Pages, installable, and usable offline apart from online search.
2. **Your testing:** real playlists, search matches, and the feel of the two windows.
3. **Android APK:** package these same files, adding Android file saving and sharing.
4. **Later options:** connection notes, Spotify import, and combining two entries for the same song.

## Known limits

- Songs whose titles differ by a subtitle, such as "Running Up That Hill" and "Running Up That Hill (A Deal With God)", count as different songs.
- Searching without an artist can favor covers and compilation albums.
- Pasted songs don't look up album names.
