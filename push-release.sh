#!/usr/bin/env bash
# Pushes what is committed and, if Cargo.toml has a new version, publishes it on GitHub with its Linux installer.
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
  cargo build -q --release -p cli -p desktop --features desktop/custom-protocol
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

if grep -qxF "$tag" <<<"$published"; then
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

[ "$(uname -s)" = Linux ] || stop "$tag is new, and versions are published from Linux."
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
installer/linux/pack.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name="ai-orchestra-$version-linux-$(uname -m)"
mkdir "$work/to" "$work/back"
cp "target/instalador/$name.tar.gz" "$work/to/"
tar -xzf "$work/to/$name.tar.gz" -C "$work"
[ "$("$work/$name/ai-orchestra" --version)" = "ai-orchestra $version" ] || stop "The installer has another version inside. Nothing was pushed."
(cd "$work/to" && sha256sum "$name.tar.gz" >SHA256SUMS.txt)
cat >"$work/notes.md" <<END
$notes

## Instalar o actualizar

\`\`\`sh
tar -xzf $name.tar.gz
cd $name/
./install.sh
\`\`\`

Si ya tienes la \`0.2.0\` o una más nueva, basta con \`ai-orchestra update\`.

Para Linux $(uname -m). Pide glibc 2.34 o más nueva y, para la ventana, WebKitGTK 4.1.
END

git rev-parse -q --verify "refs/tags/$tag" >/dev/null || git tag -a "$tag" -m "Versión $version"
remote push -4 -q --atomic origin main "refs/tags/$tag" || stop "The push didn't arrive. Run this again."
# Nobody sees it until what was uploaded comes back the same.
gh release view "$tag" >/dev/null 2>&1 ||
  gh release create "$tag" --draft --verify-tag --title "AI Orchestra $version" --notes-file "$work/notes.md" >/dev/null
retry gh release upload "$tag" "$work/to/"* --clobber
retry gh release download "$tag" --dir "$work/back" --clobber
(cd "$work/back" && sha256sum --quiet -c SHA256SUMS.txt) || stop "What was uploaded isn't the same. $tag is still a draft: run this again."
retry gh release edit "$tag" --draft=false --latest --notes-file "$work/notes.md" >/dev/null
echo "Published: $(gh release view "$tag" --json url --jq .url)"
