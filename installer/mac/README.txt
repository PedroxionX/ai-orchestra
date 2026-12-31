AI Orchestra for Mac

Install:      drag AI Orchestra to Applications.
Update:       the same, with the new version.
Uninstall:    move AI Orchestra from Applications to the Trash.

It needs macOS 14 or newer, and no Node or Rust.

Apple hasn't checked who made it, so the first time macOS doesn't open it.
Open it once, close the warning, and go to System Settings > Privacy & Security >
Open Anyway.

The terminal command comes inside. To use it as `ai-orchestra`:

  mkdir -p ~/.local/bin
  ln -sf "/Applications/AI Orchestra.app/Contents/MacOS/ai-orchestra" ~/.local/bin/ai-orchestra

When you uninstall it, your prompts and pieces stay in ~/.local/share/ai-orchestra.

License: Apache 2.0. Its text and the ones of the libraries it includes are inside
the app, in Contents/Resources.
