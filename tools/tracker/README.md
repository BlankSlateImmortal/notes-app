# Vaults tracker (laptop helper)

Records work without you logging it (docs/plans/life-vault.md, Phase 3). It runs in the background on the laptop and writes
**sessions** to your private data repo; the app reads them on its next sync and shows them in Life → Action.

## What it tracks

- **YouTube folder work.** It watches `~/YouTube`. One subfolder per video: files changing in a subfolder (saves, exports, new
  recordings) make a session tagged with that subfolder's name. A session is a run of file changes with no gap longer than 10 minutes;
  it is counted from the first change to the last plus 2 minutes. A single stray change is not a session, and nothing under a minute
  counts. Hidden files, temp and swap files and cache folders are ignored. Files loose in `~/YouTube` itself are tagged `(unsorted)`.
- **Blender.** Time with the Blender window focused **and** you active: the cursor moving, or the window title changing (saving).
  Time away, or with another window focused, is not counted; an idle stretch longer than 3 minutes is not counted; a short alt-tab does
  not split a session. A scene inside `~/YouTube/<video>` is tagged with that video; others are `(outside YouTube)`, unsaved ones `(unsaved)`.
  *Limit:* typing with a perfectly still mouse looks idle. There is no Resolve tracking (it does not open on this laptop).

Scripting time is not here: it comes from the in-app YouTube vault.

## Install

```sh
node tools/tracker/tracker.mjs setup     # repo (owner/name) and the same token the app uses; typing the token is hidden
tools/tracker/install.sh                 # starts it now and at every login
journalctl --user -u vaults-tracker -f   # what it is doing
node tools/tracker/tracker.mjs status    # configured? how many sessions are known?
```

No keyboard in the terminal you are using (for example a tool that cannot answer prompts)? Copy the token, then:
`wl-paste | node tools/tracker/tracker.mjs setup owner/name` (the token comes from the clipboard and is never typed or shown).

The token is kept in `~/.config/vaults-tracker/config.json` (only you can read it), **never in the repo**. The tracker refuses a public
repo. It writes exactly one file, `tracker/<hostname>.json`, in the data repo, so it cannot overwrite anything the app writes.
Sessions it has not managed to send (offline) wait in `~/.local/state/vaults-tracker/state.json` and go when it can.

## Settings

Optional keys in `config.json`: `folder` (default `~/YouTube`), `host`, `gapMin` (10), `tailMin` (2), `minMin` (1), `blenderClass`
(`blender`, the window class Hyprland reports), `blenderGapMin` (5), `idleMin` (3). Restart after changing: `systemctl --user restart vaults-tracker`.

## Uninstall

```sh
tools/tracker/uninstall.sh
rm -r ~/.config/vaults-tracker ~/.local/state/vaults-tracker   # optional: also forget the token and remembered sessions
```

## Tests

`node --test tests/tracker.test.mjs` (the rules and the sending, with made-up clocks and a fake repo).
