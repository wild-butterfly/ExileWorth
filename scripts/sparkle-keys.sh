#!/bin/bash
#
# One-time setup for Mac updates: makes the EdDSA key Sparkle uses to sign
# each release and puts its public half in the app's Info.plist.
#
# The private key is created in, and stays in, your login Keychain (item
# "Private key for signing Sparkle updates"). It is never printed or written
# to the repository. Running this again reuses the existing key.
#
# Keep a backup somewhere safe and offline, such as a password manager: if
# the key is lost, installed copies can no longer verify updates, and
# everyone has to download the next version by hand. To back it up:
#
#   apps/macos/macos/Pods/Sparkle/bin/generate_keys -x ~/sparkle-private-key
#
# then move that file into your password manager and delete it.
#
# Usage: bash scripts/sparkle-keys.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SPARKLE_BIN="$REPO_ROOT/apps/macos/macos/Pods/Sparkle/bin"
INFO_PLIST="$REPO_ROOT/apps/macos/macos/Vaaluation-macOS/Info.plist"

if [ ! -x "$SPARKLE_BIN/generate_keys" ]; then
  echo "Installing pods to get Sparkle's tools…"
  (cd "$REPO_ROOT/apps/macos" && pod install --project-directory=macos)
fi

# Creates the key if the Keychain has none, then prints only the public key.
"$SPARKLE_BIN/generate_keys" >/dev/null
PUBLIC_KEY="$("$SPARKLE_BIN/generate_keys" -p)"
if [ "${#PUBLIC_KEY}" -ne 44 ]; then
  echo "error: could not read the public key from the Keychain." >&2
  exit 1
fi

/usr/libexec/PlistBuddy -c "Set :SUPublicEDKey $PUBLIC_KEY" "$INFO_PLIST"
echo "SUPublicEDKey set in apps/macos/macos/Vaaluation-macOS/Info.plist:"
echo "  $PUBLIC_KEY"
echo
echo "Commit Info.plist. The private key stays in your Keychain; back it up (see the top of this script)."
