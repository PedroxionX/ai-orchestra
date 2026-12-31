#!/usr/bin/env bash
# Pushes what is committed and, if Cargo.toml has a new version, publishes it on GitHub with the installer for this system.
# On the other system, it adds its installer to the version that is already published.
# It asks once before pushing anything. If it stops halfway, run it again: it continues where it was.
set -Eeuo pipefail
cd "$(dirname "$0")"
trap 'echo "It stopped before finishing. Fix what it says above, if anything, and run it again." >&2' ERR

stop() { echo "$*" >&2; exit 1; }
# A connection that stops moving is cut and tried again. Every step it is used for can be repeated.
retry() { for wait in 2 5 0; do "$@" && return; [ "$wait" = 0 ] || sleep "$wait"; done; return 1; }
# GitHub over IPv6 hangs on some networks, so git always uses -4.
remote() { GIT_TERMINAL_PROMPT=0 retry git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=20 "$@"; }
clean() { [ -z "$(git status --porcelain --untracked-files=no)" ]; }

check() {
  echo "Running every test…"
  (cd ui && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; })
  cargo fmt --check
  cargo clippy -q --workspace --all-targets -- -D warnings
  cargo test -q --workspace
  (cd ui && npm run build && npm test)
  # On a Mac nothing else can handle the window, so the one of the tests does what it reads. The installer builds its own.
  local features=desktop/custom-protocol
  [ "$(uname -s)" != Darwin ] || features+=,desktop/driven
  cargo build -q --release -p cli -p desktop --features "$features"
  (cd ui && npm run test:isolation)
  target/release/ai-orchestra check
  clean || stop "The tests changed a file. Look at it with git diff, commit it and try again."
}

# What was done and nobody wrote down. It only says so: a person decides if it needs a row.
without_row() {
  local missing
  missing=$(git log --format=%h origin/main..HEAD -- . ':!BITACORA.md' | while read -r h; do grep -qF "\`$h" BITACORA.md || git log -1 --format='  %h %s' "$h"; done)
  [ -z "$missing" ] || printf 'Without a row in BITACORA.md:\n%s\n' "$missing"
}

[ "$(git branch --show-current)" = main ] || stop "Switch to main first."
clean || stop "There are changes without a commit. Commit them or put them away first."
gh auth status >/dev/null 2>&1 || stop "GitHub doesn't know who you are. Run: gh auth login"
remote fetch -4 -q --tags origin main || stop "Couldn't connect to GitHub. Nothing was pushed."
behind=$(git rev-list --count HEAD..origin/main)
[ "$behind" = 0 ] || stop "GitHub has $behind commits that aren't here. Run git pull, check that everything works and try again."
ahead=$(git rev-list --count origin/main..HEAD)

version=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
tag="v$version"
published=$(retry gh release list --limit 200 --json tagName,isDraft --jq '.[] | select(.isDraft | not) | .tagName') ||
  stop "Couldn't read the published versions. Nothing was pushed."

case $(uname -s) in
  Linux) here="ai-orchestra-$version-linux-$(uname -m).tar.gz" ;;
  Darwin) here="ai-orchestra-$version-macos-$(uname -m).dmg" ;;
  *) stop "Versions are published from Linux or from a Mac." ;;
esac

sums() { if [ "$(uname -s)" = Darwin ]; then shasum -a 256 "$@"; else sha256sum "$@"; fi; }

# How it is installed, for the page of the version.
steps() {
  if [ "$(uname -s)" = Darwin ]; then
    printf '\n**Mac con procesador %s:** `%s`. Pide macOS 14 o más nuevo. No lleva firma de Apple: la primera vez hay que autorizarla, con [estos pasos](https://github.com/PedroxionX/ai-orchestra/blob/main/docs/instalar.md#mac).\n' "$(uname -m)" "$here"
  else
    cat <<END

**Linux $(uname -m):** \`$here\`. Pide glibc 2.34 o más nueva y, para la ventana, WebKitGTK 4.1.

\`\`\`sh
tar -xzf $here
cd ${here%.tar.gz}/
./install.sh
\`\`\`

Si ya tienes la \`0.2.0\` o una más nueva, basta con \`ai-orchestra update\`.
END
  fi
}

# Builds the installer for this system and looks at the version it has inside.
pack() {
  local inside
  work=$(mktemp -d)
  mkdir "$work/to" "$work/back" "$work/open"
  # `rmdir` and not `rm`: what is inside may be the installer, still open as a disk.
  disk=$(mktemp -d)
  trap 'hdiutil detach -quiet -force "$disk" 2>/dev/null || true; rmdir "$disk" 2>/dev/null || true; rm -rf "$work"' EXIT
  if [ "$(uname -s)" = Darwin ]; then
    installer/mac/pack.sh
    cp "target/instalador/$here" "$work/to/"
    hdiutil attach -quiet -nobrowse -readonly -mountpoint "$disk" "$work/to/$here"
    inside=$("$disk/AI Orchestra.app/Contents/MacOS/ai-orchestra" --version) || true
    # It stays busy for a moment after what was inside runs.
    retry hdiutil detach -quiet "$disk"
  else
    installer/linux/pack.sh
    cp "target/instalador/$here" "$work/to/"
    tar -xzf "$work/to/$here" -C "$work/open"
    inside=$("$work/open/${here%.tar.gz}/ai-orchestra" --version) || true
  fi
  [ "$inside" = "ai-orchestra $version" ] || stop "The installer has another version inside. Nothing was uploaded."
}

# Leaves the installer in the page of the version. What the other system has there isn't touched.
upload() {
  local there
  there=$(retry gh release view "$tag" --json assets --jq '.assets[].name') || stop "Couldn't read what $tag has. Run this again."
  : >"$work/SHA256SUMS.txt"
  if grep -qxF SHA256SUMS.txt <<<"$there"; then
    retry gh release download "$tag" --dir "$work" --pattern SHA256SUMS.txt --clobber || stop "Couldn't read SHA256SUMS.txt from $tag. Run this again."
  fi
  { grep -vF " $here" "$work/SHA256SUMS.txt" || true; (cd "$work/to" && sums "$here"); } >"$work/to/SHA256SUMS.txt"
  # First the installer: a list that names something that isn't there yet would be worse.
  retry gh release upload "$tag" "$work/to/$here" --clobber
  retry gh release upload "$tag" "$work/to/SHA256SUMS.txt" --clobber
  retry gh release download "$tag" --dir "$work/back" --clobber
  (cd "$work/back" && sums --quiet -c SHA256SUMS.txt) || stop "What was uploaded isn't the same. Run this again."
}

# `install.sh` and `ai-orchestra update` take the latest one, and they need the installer for Linux:
# a version is the latest only when it has it.
latest() {
  if [ "$(uname -s)" = Linux ]; then echo --latest; else echo --latest=false; fi
}

# The installer for this system, in a version that was published from the other one.
add() {
  # It has to be the program of that version: only what packs it and what is read may be newer.
  local newer
  newer=$(git diff --name-only "$tag" HEAD -- . ':!installer' ':!docs' ':!*.md' ':!push-release.sh' ':!install.sh')
  [ -z "$newer" ] || stop "The program changed after $tag, so its installer would be another one. Raise the version. What changed:
$newer"
  check
  pack
  upload
  gh release view "$tag" --json body --jq .body >"$work/notes.md"
  grep -qF "$here" "$work/notes.md" || steps >>"$work/notes.md"
  # On a Mac it stays as it was: the latest one, or not.
  if [ "$(uname -s)" = Linux ]; then
    retry gh release edit "$tag" --latest --notes-file "$work/notes.md" >/dev/null
  else
    retry gh release edit "$tag" --notes-file "$work/notes.md" >/dev/null
  fi
  echo "Added: $here, in $(gh release view "$tag" --json url --jq .url)"
}

if grep -qxF "$tag" <<<"$published"; then
  there=$(retry gh release view "$tag" --json assets --jq '.assets[].name') || stop "Couldn't read what $tag has. Nothing was pushed."
  if ! grep -qxF "$here" <<<"$there"; then
    read -rp "$tag has no installer for this system ($(uname -sm)). Test, build and add it? [y/N] " answer || true
    [ "${answer:-}" != y ] || add
  fi
  [ "$ahead" != 0 ] || { echo "Nothing to do: everything is on GitHub and $tag is published."; exit; }
  echo "$tag is already published. Commits that aren't on GitHub: $ahead"
  git log --format='  %h %s' origin/main..HEAD
  without_row
  echo "a) Push them, without publishing a version"
  echo "b) Leave them here until there is a new version"
  read -rp "[a/b] " answer || true
  [ "${answer:-}" = a ] || { echo "Nothing was pushed."; exit; }
  check
  remote push -4 -q origin main || stop "The push didn't arrive. Run this again."
  echo "Pushed: main is at $(git rev-parse --short HEAD)."
  exit
fi

[ "$(printf '%s\n' "$tag" "$published" | sort -V | tail -1)" = "$tag" ] || stop "$tag is older than what is already published."
grep -qF "**Versión actual: $version**" VERSIONADO.md || stop "VERSIONADO.md doesn't say that the current version is $version."
notes=$(awk -v v="$version" '/^#/ { on = $1 == "###" && $2 == v; next } on' VERSIONADO.md)
[ -n "${notes//[[:space:]]/}" ] || stop "VERSIONADO.md doesn't say what changes in $version."
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
  [ "$(git rev-parse "$tag^{commit}")" = "$(git rev-parse HEAD)" ] || stop "$tag already exists on another commit. Raise the version."
fi

echo "$tag is new. This is what it says:"
echo "$notes"
echo
echo "Commits to push: $ahead"
git log --format='  %h %s' origin/main..HEAD
without_row
read -rp "Test, push and publish $tag? [y/N] " answer || true
[ "${answer:-}" = y ] || { echo "Nothing was pushed."; exit; }

check
pack
{ printf '%s\n\n## Instalar o actualizar\n' "$notes"; steps; } >"$work/notes.md"

git rev-parse -q --verify "refs/tags/$tag" >/dev/null || git tag -a "$tag" -m "Versión $version"
remote push -4 -q --atomic origin main "refs/tags/$tag" || stop "The push didn't arrive. Run this again."
# Nobody sees it until what was uploaded comes back the same.
gh release view "$tag" >/dev/null 2>&1 ||
  gh release create "$tag" --draft --verify-tag --title "AI Orchestra $version" --notes-file "$work/notes.md" >/dev/null
upload
retry gh release edit "$tag" --draft=false "$(latest)" --notes-file "$work/notes.md" >/dev/null
echo "Published: $(gh release view "$tag" --json url --jq .url)"
[ "$(uname -s)" = Linux ] || echo "It isn't the latest one yet: run this on Linux to add its installer. Until then, Linux keeps the previous version."
