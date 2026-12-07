#!/bin/sh
set -eu
cd "$(dirname "$0")"
cargo build --release
mkdir -p "$HOME/.trenches/bin"
cp target/release/trenches-signer "$HOME/.trenches/bin/trenches-signer"
if [ "$(uname)" = "Darwin" ]; then codesign --force -s - -o runtime "$HOME/.trenches/bin/trenches-signer"; fi
echo "Installed $HOME/.trenches/bin/trenches-signer"
