#!/bin/sh
# The Trenches installer.
#
# Served at https://trenches.sh/install and meant to be piped to a shell:
#
#     curl -fsSL https://trenches.sh/install | sh
#
# It fetches a prebuilt binary from the public releases repo. That repo carries
# releases, a README and the issue tracker — the source lives elsewhere and
# stays private — so everything here works off the GitHub releases API and never
# assumes a checkout.
#
# Written for /bin/sh, not bash: this runs on whatever the machine has, and on a
# lot of Linux images that is dash.
set -eu

# ── Where the releases live. One line to change if the repo moves. ────────────
REPO="${TRENCHES_REPO:-asyncswap/trenches}"
# The release signing key — the public half, which is meant to be read. An
# unsigned release is refused outright now that this is set; where `minisign` is
# not installed the signature is fetched but cannot be checked, and that is said
# rather than glossed over.
MINISIGN_PUBKEY="RWT4IzhkR+s9ogBA7iYghVU2KONHSS2FPvRtGHzoRr6/dESB8D5U4lUU"
# Override to install a specific tag: TRENCHES_VERSION=v0.2.0 curl … | sh
VERSION="${TRENCHES_VERSION:-latest}"
# Where the binary lands. Chosen because it needs no sudo.
BIN_DIR="${TRENCHES_BIN_DIR:-$HOME/.local/bin}"
BIN="trenches"

say() { printf '%s\n' "$*"; }

# Colour, only where it will land.
#
# A terminal that is not a TTY is a pipe or a CI log, and escape codes there are
# noise in someone's build output. NO_COLOR is honoured because it is the one
# convention people actually set. Everything degrades to plain text.
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != "dumb" ]; then
  AMBER=$(printf '\033[38;5;215m')
  DIM=$(printf '\033[38;5;244m')
  OFF=$(printf '\033[0m')
else
  AMBER=""
  DIM=""
  OFF=""
fi

# A step, stamped.
#
# Installing a binary that will hold keys is not a moment to be vague about what
# happened when — if it hangs, the stamps say on which step, and a pasted log
# says it to us too. Prose keeps out of it: only the things that DID something
# are stamped, so the timestamps mark progress rather than decorate paragraphs.
step() { printf '  %s[%s]%s %s\n' "$DIM" "$(date +%H:%M:%S)" "$OFF" "$*"; }

# The mark from the favicon — two pixel bars, the same shape the app wears in
# its own header. Blocks rather than art: it is legible in any font that has
# U+2588, which is every font a terminal ships with.
banner() {
  printf '\n'
  printf '  %s█████%s\n' "$AMBER" "$OFF"
  printf '  %s█████%s      %sT R E N C H E S . S H%s\n' "$AMBER" "$OFF" "$AMBER" "$OFF"
  printf '       %s█████%s   %sa terminal bot for memecoins%s\n' "$AMBER" "$OFF" "$DIM" "$OFF"
  printf '       %s█████%s\n' "$AMBER" "$OFF"
  printf '\n'
}
die() {
  printf '\n  %s\n\n' "$*" >&2
  exit 1
}

command -v tar >/dev/null 2>&1 || die "This installer needs 'tar', which is not on your PATH."

# curl or wget, whichever is present — a minimal container often has only one.
if command -v curl >/dev/null 2>&1; then
  fetch() { curl -fsSL "$1"; }
  download() { curl -fsSL "$1" -o "$2"; }
elif command -v wget >/dev/null 2>&1; then
  fetch() { wget -qO- "$1"; }
  download() { wget -qO "$2" "$1"; }
else
  die "This installer needs curl or wget."
fi

# ── Which build ──────────────────────────────────────────────────────────────
# Rust target triples, so the asset names match what cargo produces.
os="$(uname -s)"
arch="$(uname -m)"

case "$os" in
  Darwin) os_part="apple-darwin" ;;
  Linux) os_part="unknown-linux-gnu" ;;
  MINGW* | MSYS* | CYGWIN*)
    die "On Windows, download the .zip from https://github.com/$REPO/releases and unzip it — this script needs a Unix shell."
    ;;
  *) die "No build for $os. Open an issue at https://github.com/$REPO/issues and say what you are running." ;;
esac

case "$arch" in
  x86_64 | amd64) arch_part="x86_64" ;;
  arm64 | aarch64) arch_part="aarch64" ;;
  *) die "No build for $arch. Open an issue at https://github.com/$REPO/issues and say what you are running." ;;
esac

target="${arch_part}-${os_part}"
asset="trenches-${target}.tar.gz"

# ── Find the release ─────────────────────────────────────────────────────────
if [ "$VERSION" = "latest" ]; then
  # The list, not /releases/latest. While Trenches is in beta its releases are
  # marked pre-release, and /releases/latest skips those — so the endpoint that
  # sounds right reports "no published release yet" for a release that exists
  # and has assets attached. The list is newest-first and includes them.
  api="https://api.github.com/repos/$REPO/releases?per_page=1"
else
  api="https://api.github.com/repos/$REPO/releases/tags/$VERSION"
fi

banner
step "Looking for $target"

# The tag, pulled out of the API response without jq: grepping a JSON field is
# crude, but jq is not on a fresh machine and requiring it would defeat the
# point of a one-line install.
tag="$(fetch "$api" 2>/dev/null | grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/')" || true

if [ -z "${tag:-}" ]; then
  say ""
  say "  No published release yet."
  say ""
  say "  Trenches is not out. When the first release lands this same command"
  say "  will install it; until then there is nothing to fetch."
  say ""
  say "  Watch https://github.com/$REPO/releases"
  say ""
  exit 0
fi

url="https://github.com/$REPO/releases/download/$tag/$asset"

tmp="$(mktemp -d 2>/dev/null || mktemp -d -t trenches)"
# Cleaned up whether this succeeds, fails, or is interrupted.
trap 'rm -rf "$tmp"' EXIT INT TERM

step "Downloading $tag"
download "$url" "$tmp/$asset" 2>/dev/null ||
  die "No $asset in $tag. Open an issue at https://github.com/$REPO/issues"

# ── The checksums, which everything below is about ─────────────────────────────
#
# Downloaded before either check, because both are checks OF this file. The
# signature step used to run first and verify a path that did not exist yet, so
# minisign failed and a perfectly good release was refused.
have_sums=no
if download "https://github.com/$REPO/releases/download/$tag/SHA256SUMS" "$tmp/SHA256SUMS" 2>/dev/null; then
  have_sums=yes
fi

# ── Verify who published it ──────────────────────────────────────────────────
#
# The checksums file lives in the same release as the files it describes, so
# anything able to replace one can replace both. The signature over it is what
# makes the release answer for itself.
#
# Needs `minisign`, which is not on most machines. Where it is missing this says
# so and continues on the checksum: refusing to install on a stock box would
# push people to `curl | sh` something worse. Where it IS present, a bad
# signature stops everything.
if [ -n "$MINISIGN_PUBKEY" ]; then
  if download "https://github.com/$REPO/releases/download/$tag/SHA256SUMS.minisig" "$tmp/SHA256SUMS.minisig" 2>/dev/null; then
    if command -v minisign >/dev/null 2>&1; then
      if minisign -V -q -P "$MINISIGN_PUBKEY" -x "$tmp/SHA256SUMS.minisig" -m "$tmp/SHA256SUMS" >/dev/null 2>&1; then
        step "Signature ok"
      else
        die "The signature on this release does not verify. Not installing. Please report this at https://github.com/$REPO/issues"
      fi
    else
      step "Signature present (install 'minisign' to check it)"
    fi
  else
    die "This release is not signed. Not installing. Please report this at https://github.com/$REPO/issues"
  fi
fi

# ── Verify, when the release ships checksums ─────────────────────────────────
# Absent checksums are not fatal — an early release may not have them — but a
# published file that does not match IS. This script downloads a binary over the
# network and marks it executable, which is precisely the step worth guarding.
if [ "$have_sums" = yes ]; then
  if command -v shasum >/dev/null 2>&1; then
    sum="$(shasum -a 256 "$tmp/$asset" | cut -d' ' -f1)"
  elif command -v sha256sum >/dev/null 2>&1; then
    sum="$(sha256sum "$tmp/$asset" | cut -d' ' -f1)"
  else
    sum=""
  fi
  if [ -n "$sum" ]; then
    want="$(grep " $asset\$" "$tmp/SHA256SUMS" | cut -d' ' -f1 || true)"
    if [ -n "$want" ] && [ "$sum" != "$want" ]; then
      die "Checksum mismatch for $asset. Not installing. Please report this at https://github.com/$REPO/issues"
    fi
    [ -n "$want" ] && step "Checksum ok"
  fi
fi

# ── Install ──────────────────────────────────────────────────────────────────
tar -xzf "$tmp/$asset" -C "$tmp" || die "Could not unpack $asset."
[ -f "$tmp/$BIN" ] || die "$asset did not contain '$BIN'."

mkdir -p "$BIN_DIR"
# Copied to a temp name and moved into place, so a half-written binary is never
# what someone runs — and so upgrading over a running copy does not tear.
cp "$tmp/$BIN" "$BIN_DIR/.$BIN.new"
chmod +x "$BIN_DIR/.$BIN.new"
mv "$BIN_DIR/.$BIN.new" "$BIN_DIR/$BIN"

say ""
step "Installed $tag to $BIN_DIR/$BIN"

# Write the config and state directories now, so a fresh machine has both before
# the app is first opened. The binary does it — the starter config has exactly
# one definition, and a copy of it in this script is a copy that drifts.
"$BIN_DIR/$BIN" --init 2>/dev/null || true

# Said, not done: editing someone's shell profile behind their back is not this
# script's business.
case ":$PATH:" in
  *":$BIN_DIR:"*) say "  Run: $BIN" ;;
  *)
    say ""
    say "  $BIN_DIR is not on your PATH. Add it:"
    say ""
    say "    export PATH=\"\$PATH:$BIN_DIR\""
    ;;
esac

say ""
say "  Docs: press D in the app.   Issues: https://github.com/$REPO/issues"
say "  RPC — one key, every chain, free and paid plans: https://rpc.trenches.sh"
say ""
