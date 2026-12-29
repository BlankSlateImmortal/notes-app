# Story art (laptop side)

The phone app's ART tab shows the story's picture folders. This tool reads the `Using` and `Not using` folders (it never writes to
them), makes a small and a phone-size copy of each picture with ImageMagick, and sends what is new or changed to your private data
repo, on its own branch (`story-art`). It uses the repo and token already set up for the tracker (`tools/tracker/README.md`) and
refuses a public repo.

```sh
node tools/art/art.mjs folder "/path/to/the/story"      # once: the folder with Using and Not using in it (kept on this laptop only)
node tools/art/art.mjs sync --dry-run                   # how much would be sent; sends nothing
node tools/art/art.mjs sync                             # send it
node tools/art/art.mjs note "Using/Places/Harbour/pier.png" "Lanterns are lit now" --replaces "Not using/Places/Harbour/pier-old.png"
node tools/art/art.mjs progress "3 of 5 fine, 2 to fix" # the line on top, with a bar when it says "3 of 5"
node tools/art/art.mjs status
```

- `note` and `progress` wait on the laptop (`~/.local/state/vaults-art/`) and go out with the next `sync`. A picture can be noted
  before its first sync.
- Folders: `Using/<Characters | Places | Items | Monsters | Relics>/<group>/<picture>`, the same under `Not using`.
- Before / after is worked out without a note in two cases: a file that was overwritten, and `x-new` or `x-v2` in Using with `x` set aside
  in the same group. Use `--replaces` for anything else.
- An animated GIF is sent as its first frame.
- The first sync paces itself (GitHub allows about 80 writes a minute), so a few hundred files take several minutes. If it breaks off,
  run it again: what was sent stays sent.
- `STORY_ART_DIR` points one run at another folder.

Tests: `node --test tests/art.test.mjs`
