#!/usr/bin/env bash
# Captures test-vault scenario notes to PNG through the obsidian CLI. See ../SKILL.md.
#
#   evidence.sh run [--base [--ref REF]] [--out DIR] [SCENARIO...]  lock, build, capture, restore, unlock
#   evidence.sh start [--base [--ref REF]]                          lock, build, sync, fix environment
#   evidence.sh capture [--out DIR] [SCENARIO...]                   capture while a session is open
#   evidence.sh capture --current [--selector CSS] [--out DIR] NAME capture the open view (or one element) as-is
#   evidence.sh open SCENARIO                                   open a scenario in reading view
#   evidence.sh js FILE                                         run FILE's JavaScript in Obsidian
#   evidence.sh close-modals                                    press Escape until no modal is open
#   evidence.sh finish                                          restore and unlock
#   evidence.sh status                                          show who holds the lock
#
# --base builds the merge-base with master (or --ref REF) from one shared worktree, <main checkout>/.ui-evidence/base.
# Scenarios default to every note in test-vault/scenarios/. --out defaults to .ui-evidence/<branch>/after,
# or /before when the session was built with --base. Light images go to <out>-light.
set -uo pipefail

MAIN=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
AGENT=$(git rev-parse --show-toplevel)
VAULT="$MAIN/test-vault"
LOCK="$MAIN/.ui-evidence/vault.lock"
# Shared by every agent worktree; only the lock holder touches it, so one checkout and one npm ci serve all.
BASE="$MAIN/.ui-evidence/base"
STALE_SECONDS=1800
SETTLE_TIMEOUT_MS=10000

die() { echo "evidence: $*" >&2; exit 1; }
note() { echo "evidence: $*" >&2; }

# vault= must precede the command: placed after it, the CLI silently targets the active vault.
o() { timeout 60 obsidian vault=test-vault "$@"; }
# The CLI exits 0 even when the JavaScript throws, so a leading "Error:" is the failure signal.
js() {
  local result; result=$(o eval code="$(printf '%s' "$1" | tr '\n' ' ')" | sed 's/^=> //')
  printf '%s\n' "$result"
  [[ "$result" != Error:* ]]
}

branch_dir() { echo "$AGENT/.ui-evidence/$(git -C "$AGENT" branch --show-current | tr '/' '-')"; }

holds_lock() { [ -f "$LOCK/owner" ] && grep -qx "worktree=$AGENT" "$LOCK/owner"; }

acquire_lock() {
  mkdir -p "$(dirname "$LOCK")"
  until mkdir "$LOCK" 2>/dev/null; do
    if holds_lock; then die "this worktree already holds the lock; run finish first"; fi
    local age=$(( $(date +%s) - $(date -r "$LOCK" +%s) ))
    local owner; owner=$(tr '\n' ' ' < "$LOCK/owner" 2>/dev/null)
    if [ "$age" -gt "$STALE_SECONDS" ]; then
      note "breaking stale lock (${age}s old) held by: $owner"; rm -rf "$LOCK"; continue
    fi
    note "waiting for lock held by: $owner"; sleep 15
  done
  printf 'worktree=%s\nbranch=%s\nstarted=%s\n' "$AGENT" "$(git -C "$AGENT" branch --show-current)" "$(date -u +%FT%TZ)" > "$LOCK/owner"
}

# Each command refreshes the lock's mtime so a long interactive session is not broken as stale.
require_lock() { holds_lock || die "this worktree does not hold the vault lock; run start first"; touch "$LOCK"; }
release_lock() { if holds_lock; then rm -rf "$LOCK"; fi; }

prepare_base() {
  local ref="$1"
  [ -d "$BASE" ] || git -C "$AGENT" worktree add --detach "$BASE" "$ref" >/dev/null || return 1
  git -C "$BASE" checkout --detach -q "$ref" || return 1
  local sum; sum=$(shasum "$BASE/package-lock.json" | cut -d' ' -f1)
  if [ "$(cat "$MAIN/.ui-evidence/base.installed" 2>/dev/null)" != "$sum" ]; then
    note "installing base dependencies"
    (cd "$BASE" && npm ci --silent) && echo "$sum" > "$MAIN/.ui-evidence/base.installed"
  fi
}

ensure_deps() {
  [ -d "$AGENT/node_modules" ] && return 0
  note "installing dependencies in $AGENT"
  (cd "$AGENT" && npm ci --silent)
}

press_key() {
  local type
  for type in keyDown keyUp; do
    o dev:cdp method=Input.dispatchKeyEvent params="{\"type\":\"$type\",\"key\":\"$1\",\"code\":\"$1\",\"windowsVirtualKeyCode\":$2}" >/dev/null
  done
}

# A modal left open by an earlier session or step would cover every later capture.
close_modals() {
  local i
  for i in 1 2 3; do
    [ "$(js 'String(document.querySelectorAll(".modal-container").length)')" = 0 ] && return 0
    press_key Escape 27; sleep 0.3
  done
  [ "$(js 'String(document.querySelectorAll(".modal-container").length)')" = 0 ] || { note "a modal is still open after pressing Escape"; return 1; }
}

build() {
  local src="$1" output
  if ! output=$(cd "$src/plugin" && VITE_OBSIDIAN_VAULT="$VAULT" npm run dev:fixtures 2>&1); then
    echo "$output" >&2; return 1
  fi
}

sync_scenarios() {
  compgen -G "$AGENT/test-vault/scenarios/*.md" >/dev/null || { note "no scenario notes in $AGENT/test-vault/scenarios"; return 1; }
  rm -rf "$VAULT/_evidence" && mkdir "$VAULT/_evidence" && cp "$AGENT"/test-vault/scenarios/*.md "$VAULT/_evidence/"
}

verify_vault() {
  local found; found=$(js 'app.vault.getName() + "|" + app.vault.adapter.basePath')
  [ "$found" = "test-vault|$VAULT" ] || { note "expected vault test-vault at $VAULT, found: ${found:-nothing (is Obsidian running?)}"; return 1; }
}

# Obsidian's window is reported hidden whenever it is covered; with background throttling on,
# requestAnimationFrame never fires and reading view never renders.
fix_environment() {
  o plugin:reload id=todoist-sync-plugin >/dev/null || return 1
  close_modals || return 1
  js '(require("@electron/remote").getCurrentWebContents().setBackgroundThrottling(false), "ok")' >/dev/null
  o dev:cdp method=Emulation.setEmulatedMedia params='{"features":[{"name":"prefers-reduced-motion","value":"reduce"}]}' >/dev/null
  js '(document.getElementById("ui-evidence-style") ?? document.head.appendChild(Object.assign(document.createElement("style"), { id: "ui-evidence-style", textContent: ".status-bar { display: none !important; }" })), "ok")' >/dev/null
}

set_viewport() {
  o dev:cdp method=Emulation.setDeviceMetricsOverride params="{\"width\":1200,\"height\":$1,\"deviceScaleFactor\":2,\"mobile\":false}" >/dev/null
}

open_scenario() {
  local name="$1"
  [ -f "$VAULT/_evidence/$name.md" ] || { note "no scenario named $name"; return 1; }
  o open path="_evidence/$name.md" >/dev/null || return 1
  set_viewport 900
  local height; height=$(js '(async () => { const view = app.workspace.getLeaf(false).view; if (view.getMode() !== "preview") await view.setMode(view.modes.preview); await new Promise((r) => setTimeout(r, 300)); const s = view.containerEl.querySelector(".markdown-reading-view .markdown-preview-view"); return String(Math.ceil(s.scrollHeight + innerHeight - s.clientHeight)); })()')
  [[ "$height" =~ ^[0-9]+$ ]] || { note "could not measure $name: $height"; return 1; }
  # Rendering is lazy on scroll; a viewport as tall as the note renders every block at once.
  set_viewport "$height"
}

read -r -d '' SETTLE_AND_MEASURE <<JS
new Promise((resolve) => {
  const start = Date.now();
  const check = async () => {
    const view = app.workspace.getLeaf(false).view.containerEl.querySelector(".markdown-reading-view .markdown-preview-view");
    const blocks = [...view.querySelectorAll(".block-language-todoist")];
    const pending = blocks.filter((b) => !b.querySelector(".todoist-task, .todoist-no-tasks, .todoist-query-error"));
    if (blocks.length > 0 && pending.length === 0) {
      await Promise.all(document.getAnimations().map((a) => a.finished));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const r = view.getBoundingClientRect();
      const last = [...view.querySelector(".markdown-preview-sizer").children].filter((c) => c.offsetHeight > 0).pop();
      const bottom = Math.min(last.getBoundingClientRect().bottom + 48, innerHeight);
      resolve(JSON.stringify({ x: r.x, y: r.y, width: r.width, height: bottom - r.y, scale: 1 }));
    } else if (Date.now() - start > $SETTLE_TIMEOUT_MS) {
      resolve("TIMEOUT: " + pending.length + " of " + blocks.length + " blocks unsettled");
    } else {
      setTimeout(check, 100);
    }
  };
  check();
})
JS

measure_selector() {
  js "(async () => { const el = document.querySelector($(jq -Rn --arg s "$1" '$s')); if (!el) throw new Error('nothing matches ' + $(jq -Rn --arg s "$1" '$s')); await Promise.all(document.getAnimations().map((a) => a.finished)); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const r = el.getBoundingClientRect(); return JSON.stringify({ x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }); })()"
}

capture_current() {
  local file="$1" clip
  if [ -n "$SELECTOR" ]; then clip=$(measure_selector "$SELECTOR"); else clip=$(js "$SETTLE_AND_MEASURE"); fi
  if [[ "$clip" != \{* ]]; then rm -f "$file"; note "FAILED $(basename "$file"): $clip"; return 1; fi
  o dev:cdp method=Page.captureScreenshot params="{\"format\":\"png\",\"clip\":$clip}" | jq -r .data | base64 -d > "$file" \
    && echo "$file" || { rm -f "$file"; note "FAILED $(basename "$file"): screenshot"; return 1; }
}

scenario_names() {
  if [ $# -gt 0 ]; then printf '%s\n' "$@"; return; fi
  for f in "$AGENT"/test-vault/scenarios/*.md; do basename "$f" .md; done
}

capture_all() {
  local out="$1"; shift
  local failures=0 theme dir name
  for theme in obsidian moonstone; do
    dir="$out"; [ "$theme" = moonstone ] && dir="$out-light"
    mkdir -p "$dir"
    js "(app.changeTheme(\"$theme\"), \"ok\")" >/dev/null
    # Names come in on fd 3: the obsidian CLI reads stdin and would swallow the rest of the list.
    while read -r name <&3; do
      touch "$LOCK"
      if $CURRENT; then
        capture_current "$dir/$name.png" || failures=$((failures + 1))
      else
        { close_modals && open_scenario "$name" && capture_current "$dir/$name.png"; } || failures=$((failures + 1))
      fi
    done 3< <(scenario_names "$@")
  done
  [ "$failures" -eq 0 ] || { note "$failures capture(s) failed"; return 1; }
}

restore() {
  local theme
  theme=$(git -C "$MAIN" show HEAD:test-vault/.obsidian/appearance.json 2>/dev/null | jq -r '.theme // "obsidian"' 2>/dev/null)
  close_modals
  o dev:cdp method=Emulation.clearDeviceMetricsOverride >/dev/null
  o dev:cdp method=Emulation.setEmulatedMedia params='{"features":[]}' >/dev/null
  js "(app.changeTheme(\"${theme:-obsidian}\"), \"ok\")" >/dev/null
  js '(document.getElementById("ui-evidence-style")?.remove(), require("@electron/remote").getCurrentWebContents().setBackgroundThrottling(true), app.workspace.getLeavesOfType("markdown").filter((l) => l.view.file?.path.startsWith("_evidence/")).forEach((l) => l.detach()), "ok")' >/dev/null
  rm -rf "$VAULT/_evidence"
  # changeTheme writes appearance.json asynchronously; wait for it before deciding it differs.
  local i
  for i in $(seq 1 20); do
    git -C "$MAIN" diff --quiet -- test-vault/.obsidian/appearance.json && return 0
    sleep 0.5
  done
  note "appearance.json still differs after restoring the theme; checking it out"
  git -C "$MAIN" checkout -- test-vault/.obsidian/appearance.json
}

parse_args() { # sets USE_BASE, BASE_REF, OUT, NAMES
  USE_BASE=false; BASE_REF=""; OUT=""; NAMES=(); CURRENT=false; SELECTOR=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --base) USE_BASE=true; shift ;;
      --ref) BASE_REF="${2:?--ref needs a git ref}"; USE_BASE=true; shift 2 ;;
      --out) OUT="${2:?--out needs a directory}"; shift 2 ;;
      --current) CURRENT=true; shift ;;
      --selector) SELECTOR="${2:?--selector needs a CSS selector}"; shift 2 ;;
      --*) die "unknown option $1" ;;
      *) NAMES+=("$1"); shift ;;
    esac
  done
  if $USE_BASE && [ -z "$BASE_REF" ]; then BASE_REF=$(git -C "$AGENT" merge-base HEAD master); fi
}

open_session() {
  acquire_lock
  trap 'restore; release_lock' EXIT
  local src="$AGENT"
  if $USE_BASE; then
    echo "built=base" >> "$LOCK/owner"
    prepare_base "$BASE_REF" || die "could not prepare base worktree at $BASE_REF"; src="$BASE"
  else
    echo "built=working-tree" >> "$LOCK/owner"
    ensure_deps || die "npm ci failed in $AGENT"
  fi
  build "$src" || die "build failed in $src"
  sync_scenarios || die "scenario sync failed"
  verify_vault || die "vault check failed"
  fix_environment || die "could not prepare Obsidian"
  note "session open (built from ${BASE_REF:-working tree})"
}

resolve_out() { # $1 = default set name
  local out=${OUT:-$(branch_dir)/$1}
  mkdir -p "$out" && (cd "$out" && pwd)
}

cmd_run() {
  parse_args "$@"
  local set=after; $USE_BASE && set=before
  open_session
  capture_all "$(resolve_out "$set")" ${NAMES[@]+"${NAMES[@]}"}
}

cmd_start() {
  parse_args "$@"
  open_session
  trap - EXIT
  note "run finish when done"
}

cmd_capture() {
  parse_args "$@"
  $USE_BASE && die "--base belongs to start/run"
  if $CURRENT && [ "${#NAMES[@]}" -ne 1 ]; then die "--current captures the open view under exactly one name"; fi
  if [ -n "$SELECTOR" ] && ! $CURRENT; then die "--selector only applies with --current"; fi
  require_lock
  # A session built with --base produces befores, so interactive states pair by name with the afters.
  local set=after; grep -qx "built=base" "$LOCK/owner" && set=before
  capture_all "$(resolve_out "$set")" ${NAMES[@]+"${NAMES[@]}"}
}

case "${1:-}" in
  run) shift; cmd_run "$@" ;;
  start) shift; cmd_start "$@" ;;
  capture) shift; cmd_capture "$@" ;;
  open) shift; require_lock; close_modals && open_scenario "${1:?scenario name}" ;;
  close-modals) require_lock; close_modals ;;
  js) shift; require_lock; js "$(cat "${1:?javascript file}")" ;;
  finish) holds_lock || die "this worktree does not hold the vault lock"; restore; release_lock; note "session closed" ;;
  status) if [ -d "$LOCK" ]; then cat "$LOCK/owner"; else echo "unlocked"; fi ;;
  *) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
