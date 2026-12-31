#!/bin/sh
# Installs the latest published version of AI Orchestra in your user folder, without a password.
# It downloads it from GitHub, checks that it arrived whole and runs the installer that comes inside.
#   ./install.sh               installs or updates
#   ./install.sh --uninstall   removes the program; your prompts and pieces stay
set -eu

releases=https://github.com/PedroxionX/ai-orchestra/releases
stop() { echo "$*" >&2; exit 1; }
# Only over a safe connection. A download that stops moving is cut and tried again.
get() { curl --proto '=https' -fsSL --connect-timeout 10 --speed-limit 1000 --speed-time 30 --retry 3 "$@"; }

case ${1:-} in
  "") ;;
  --uninstall)
    [ "$(uname -s)" != Darwin ] || stop "On a Mac, move AI Orchestra from Applications to the Trash. Your prompts and pieces stay."
    exec sh "$(dirname "$0")/installer/linux/install.sh" --uninstall ;;
  *) echo "Unknown option: $1. Use ./install.sh or ./install.sh --uninstall" >&2; exit 2 ;;
esac
case $(uname -s) in
  Linux) ;;
  Darwin) stop "On a Mac it is installed from its .dmg, at $releases. The steps are in docs/instalar.md" ;;
  *) stop "There is no installer for $(uname -s) yet. It has to be compiled: see docs/instalar.md" ;;
esac
for tool in curl tar sha256sum; do
  command -v "$tool" >/dev/null || stop "This needs \`$tool\`, and it isn't installed."
done

# GitHub answers with the address of the latest version, which ends in its number.
page=$(get -o /dev/null -w '%{url_effective}' "$releases/latest") || stop "Couldn't connect to GitHub. Nothing was installed."
version=${page##*/tag/v}
case $version in
  "" | *[!0-9.]*) stop "GitHub didn't say which version is the latest. You can see it at $releases" ;;
esac
name=ai-orchestra-$version-linux-$(uname -m)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
echo "Downloading AI Orchestra $version…"
get -o "$work/sums" "$releases/download/v$version/SHA256SUMS.txt" || stop "Couldn't download it. Nothing was installed. Try again."
grep -F " $name.tar.gz" "$work/sums" >"$work/sum" || stop "$version has no installer for your computer ($(uname -m)). Nothing was installed."
get -o "$work/$name.tar.gz" "$releases/download/v$version/$name.tar.gz" || stop "Couldn't download it. Nothing was installed. Try again."
(cd "$work" && sha256sum --status -c sum) || stop "The download isn't the same as what was published. Nothing was installed. Try again."
tar -xzf "$work/$name.tar.gz" -C "$work"
sh "$work/$name/install.sh"
