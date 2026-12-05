# Capture session

Shell state does not persist between Bash calls, so every step starts with the preamble. Run the steps in order. If any step after 1 fails, jump to step 7 (restore), then step 8 (unlock), before reporting.

```bash
MAIN=$(git worktree list --porcelain | sed -n '1s/^worktree //p')   # main checkout: owns the shared vault
AGENT=$(git rev-parse --show-toplevel)                              # your worktree: owns scenarios + evidence
o() { timeout 60 obsidian vault=test-vault "$@"; }
```

## 1. Lock

Waiting can take minutes, so run this with a long Bash timeout (up to 30 minutes).

```bash
LOCK="$MAIN/.ui-evidence/vault.lock"; mkdir -p "$MAIN/.ui-evidence"
until mkdir "$LOCK" 2>/dev/null; do
  if [ $(( $(date +%s) - $(date -r "$LOCK" +%s) )) -gt 1800 ]; then
    echo "breaking stale lock held by: $(tr '\n' ' ' < "$LOCK/owner" 2>/dev/null)"; rm -rf "$LOCK"; continue
  fi
  echo "waiting for lock held by: $(tr '\n' ' ' < "$LOCK/owner" 2>/dev/null)"; sleep 20
done
printf 'worktree=%s\nbranch=%s\nstarted=%s\n' "$AGENT" "$(git -C "$AGENT" branch --show-current)" "$(date -u +%FT%TZ)" > "$LOCK/owner"
```

Tell the user if you broke a stale lock, and whose it was.

## 2. Build and sync

`SRC` is the tree to build: `$AGENT` for after images, `$AGENT/.ui-evidence/base` for before images (see "Base worktree" below). The scenario notes always come from `$AGENT`, so before and after render the same notes.

```bash
SRC="$AGENT"
(cd "$SRC/plugin" && VITE_OBSIDIAN_VAULT="$MAIN/test-vault" npm run dev:fixtures) || echo "BUILD FAILED"
rm -rf "$MAIN/test-vault/_evidence" && mkdir "$MAIN/test-vault/_evidence"
cp "$AGENT"/test-vault/scenarios/*.md "$MAIN/test-vault/_evidence/"
```

## 3. Verify, reload, fix the environment

If the vault check fails (Obsidian isn't running, or the vault isn't registered or open), stop. Do not try to fix the vault yourself; tell the user what was found.

```bash
[ "$(o eval code='app.vault.getName() + "|" + app.vault.adapter.basePath')" = "=> test-vault|$MAIN/test-vault" ] || echo "WRONG VAULT: stop"
o plugin:reload id=todoist-sync-plugin
o eval code='(require("@electron/remote").getCurrentWebContents().setBackgroundThrottling(false), "throttling off")'
o dev:cdp method=Emulation.setEmulatedMedia params='{"features":[{"name":"prefers-reduced-motion","value":"reduce"}]}'
o eval code='(document.getElementById("ui-evidence-style") ?? document.head.appendChild(Object.assign(document.createElement("style"), { id: "ui-evidence-style", textContent: ".status-bar { display: none !important; }" })), "status bar hidden")'
```

## 4. Capture scenarios

Set `NAMES` and `OUT` (e.g. `"$AGENT/.ui-evidence/<branch>/after"`). The loop writes dark images to `$OUT` and light images to `$OUT-light`. A scenario whose blocks don't settle within 10 seconds gets no PNG (any earlier one is deleted) and is reported. The other scenarios still run.

```bash
NAMES="scenario-a scenario-b"; OUT="$AGENT/.ui-evidence/<branch>/after"
for THEME in obsidian moonstone; do
  DIR="$OUT$([ "$THEME" = moonstone ] && echo -light)"; mkdir -p "$DIR"
  o eval code="app.changeTheme('$THEME')" >/dev/null
  for NAME in $NAMES; do
    o open path="_evidence/$NAME.md" >/dev/null
    o dev:cdp method=Emulation.setDeviceMetricsOverride params='{"width":1200,"height":900,"deviceScaleFactor":2,"mobile":false}' >/dev/null
    H=$(o eval code='(async () => { const view = app.workspace.getLeaf(false).view; if (view.getMode() !== "preview") await view.setMode(view.modes.preview); await new Promise((r) => setTimeout(r, 300)); const s = view.containerEl.querySelector(".markdown-reading-view .markdown-preview-view"); return String(Math.ceil(s.scrollHeight + innerHeight - s.clientHeight)); })()' | sed 's/^=> //')
    o dev:cdp method=Emulation.setDeviceMetricsOverride params="{\"width\":1200,\"height\":$H,\"deviceScaleFactor\":2,\"mobile\":false}" >/dev/null
    CLIP=$(o eval code='new Promise((resolve) => { const start = Date.now(); const check = async () => { const view = app.workspace.getLeaf(false).view.containerEl.querySelector(".markdown-reading-view .markdown-preview-view"); const blocks = [...view.querySelectorAll(".block-language-todoist")]; const pending = blocks.filter((b) => !b.querySelector(".todoist-task, .todoist-no-tasks, .todoist-query-error")); if (blocks.length > 0 && pending.length === 0) { await Promise.all(document.getAnimations().map((a) => a.finished)); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const r = view.getBoundingClientRect(); const last = [...view.querySelector(".markdown-preview-sizer").children].filter((c) => c.offsetHeight > 0).pop(); const bottom = Math.min(last.getBoundingClientRect().bottom + 48, innerHeight); resolve(JSON.stringify({ x: r.x, y: r.y, width: r.width, height: bottom - r.y, scale: 1 })); } else if (Date.now() - start > 10000) { resolve(`TIMEOUT: ${pending.length} of ${blocks.length} blocks unsettled`); } else { setTimeout(check, 100); } }; check(); })' | sed 's/^=> //')
    case "$CLIP" in
      \{*) o dev:cdp method=Page.captureScreenshot params="{\"format\":\"png\",\"clip\":$CLIP}" | jq -r .data | base64 -d > "$DIR/$NAME.png" && echo "captured $DIR/$NAME.png" ;;
      *) rm -f "$DIR/$NAME.png"; echo "FAILED $NAME ($THEME): $CLIP" ;;
    esac
  done
done
```

How the steps work:
- **Reading view** keeps editor chrome out of the image.
- **Viewport height:** growing it to the note's full height makes Obsidian render every block (it renders lazily on scroll), so one clip captures the whole note.
- **Settled:** a block counts as settled when it shows tasks, the empty state or an error. A block configured to hide when empty never settles, so don't use that option in scenarios.
- **Animations:** waiting on `document.getAnimations()` lets fades finish before the capture.

## 5. Interactive states (optional)

With the lock still held, drive the state with `references/interactions.md`. Then capture it with the step 4 loop body, under its own name.

## 6. Check what you captured

Read each PNG before using it as evidence.

## 7. Restore (always)

```bash
o dev:cdp method=Emulation.clearDeviceMetricsOverride >/dev/null
o dev:cdp method=Emulation.setEmulatedMedia params='{"features":[]}' >/dev/null
o eval code="app.changeTheme('$(git -C "$MAIN" show HEAD:test-vault/.obsidian/appearance.json | jq -r '.theme // "obsidian"')')" >/dev/null
o eval code='(document.getElementById("ui-evidence-style")?.remove(), require("@electron/remote").getCurrentWebContents().setBackgroundThrottling(true), app.workspace.getLeaf(false).detach(), "restored")'
rm -rf "$MAIN/test-vault/_evidence"
git -C "$MAIN" diff --quiet -- test-vault || git -C "$MAIN" checkout -- test-vault/.obsidian/appearance.json
```

The theme line restores the theme committed in the main checkout's `appearance.json`. If the file still differs afterwards, the last line checks it out again.

## 8. Unlock (always)

Only remove the lock if it is still yours:

```bash
LOCK="$MAIN/.ui-evidence/vault.lock"; grep -qx "worktree=$AGENT" "$LOCK/owner" && rm -rf "$LOCK" && echo unlocked
```

## Base worktree (for before images)

`.ui-evidence/base` is a detached worktree of the base ref, reused across sessions. `npm ci` runs only when the base's lockfile changes.

```bash
AGENT=$(git rev-parse --show-toplevel); BASE="$AGENT/.ui-evidence/base"; REF=$(git -C "$AGENT" merge-base HEAD master)
[ -d "$BASE" ] || git -C "$AGENT" worktree add --detach "$BASE" "$REF"
git -C "$BASE" checkout --detach -q "$REF"
SUM=$(shasum "$BASE/package-lock.json" | cut -d' ' -f1)
[ "$(cat "$AGENT/.ui-evidence/base.installed" 2>/dev/null)" = "$SUM" ] || { (cd "$BASE" && npm ci) && echo "$SUM" > "$AGENT/.ui-evidence/base.installed"; }
```

Then run a session with `SRC="$AGENT/.ui-evidence/base"` and `OUT=".../before"`. Doing it for a different ref only changes `REF`.
