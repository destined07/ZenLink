#!/bin/sh
# ZenLink one-command installer.
#
#   curl -fsSL <host>/install.sh | sh
#
# Builds the C++ transport engine, installs the local FastAPI control plane in
# a private virtual environment, bundles the web app, and links `zenlink` into
# ~/.local/bin. Nothing is written outside $ZENLINK_HOME (default ~/.zenlink)
# and ~/.local/bin.
set -eu

ZENLINK_HOME="${ZENLINK_HOME:-$HOME/.zenlink}"
ZENLINK_REPO="${ZENLINK_REPO:-https://github.com/destined07/ZenLink}"
ZENLINK_REF="${ZENLINK_REF:-main}"
ZENLINK_BIN_DIR="${ZENLINK_BIN_DIR:-$HOME/.local/bin}"

say() { printf '  %s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
die() { printf '\nzenlink install: %s\n' "$*" >&2; exit 1; }

# Resolve the source tree: a local checkout when this script is run as a file
# from inside one, otherwise a fresh tarball download.
SRC=""
case "${0:-}" in
  sh|bash|dash|-sh|"") : ;;
  *)
    candidate=$(CDPATH= cd -- "$(dirname -- "$0")" 2>/dev/null && pwd || true)
    if [ -n "$candidate" ] && [ -f "$candidate/api/app.py" ] && [ -f "$candidate/bin/zenlink" ]; then
      SRC="$candidate"
    fi
    ;;
esac

step "ZenLink installer"
say "install dir: $ZENLINK_HOME"

# ── prerequisites ────────────────────────────────────────────────────────────
step "Checking prerequisites"
for tool in python3 cmake node npm tar; do
  command -v "$tool" >/dev/null 2>&1 || die "missing '$tool'. Install it and re-run this script."
done
if ! command -v curl >/dev/null 2>&1 && [ -z "$SRC" ] && [ ! -d "$ZENLINK_HOME/api" ]; then
  die "missing 'curl' (needed to download ZenLink)."
fi
if ! command -v c++ >/dev/null 2>&1 && ! command -v clang++ >/dev/null 2>&1 && ! command -v g++ >/dev/null 2>&1; then
  die "no C++ compiler found. Install Xcode command line tools (macOS) or build-essential (Linux)."
fi
say "python3 $(python3 --version 2>&1 | awk '{print $2}') · cmake $(cmake --version | head -n1 | awk '{print $3}') · node $(node --version)"

# ── fetch or reuse source ────────────────────────────────────────────────────
if [ -z "$SRC" ]; then
  if [ -f "$ZENLINK_HOME/api/app.py" ] && [ "${ZENLINK_FORCE:-0}" != "1" ]; then
    SRC="$ZENLINK_HOME"
    step "Using existing checkout at $ZENLINK_HOME"
  else
    step "Downloading ZenLink ($ZENLINK_REF)"
    tmp_tar=$(mktemp "${TMPDIR:-/tmp}/zenlink.XXXXXX.tar.gz")
    tmp_dir=$(mktemp -d "${TMPDIR:-/tmp}/zenlink.XXXXXX")
    trap 'rm -rf "$tmp_tar" "$tmp_dir"' EXIT INT TERM
    tarball_url="$ZENLINK_REPO/archive/refs/heads/$ZENLINK_REF.tar.gz"
    curl -fsSL --retry 3 "$tarball_url" -o "$tmp_tar" || die "could not download $tarball_url"
    tar -xzf "$tmp_tar" -C "$tmp_dir" --strip-components=1 || die "could not unpack the archive"
    mkdir -p "$ZENLINK_HOME"
    # Replace the managed tree atomically enough for a fresh install; runtime/
    # (uploads, received files) is under api/runtime and survives.
    for item in api bin docs frontend graphs include results scripts src tests web benchmarks CMakeLists.txt README.md STARTUP.md DEPLOYMENT.md install.sh; do
      if [ -e "$tmp_dir/$item" ]; then
        rm -rf "${ZENLINK_HOME:?}/$item"
        cp -R "$tmp_dir/$item" "$ZENLINK_HOME/$item"
      fi
    done
    SRC="$ZENLINK_HOME"
  fi
fi
say "source: $SRC"

[ -f "$SRC/api/app.py" ] || die "source tree at $SRC looks incomplete (api/app.py missing)"

# ── C++ engine ───────────────────────────────────────────────────────────────
step "Building the C++ engine"
JOBS=$(getconf _NPROCESSORS_ONLN 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)
if [ "$SRC" != "$ZENLINK_HOME" ]; then
  cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON >/dev/null
  cmake --build "$SRC/build" -j"$JOBS" >/dev/null
else
  cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON >/dev/null
  cmake --build "$SRC/build" -j"$JOBS" >/dev/null
fi
for binary in zenlink-send zenlink-recv zenlink-tcp-send zenlink-tcp-recv; do
  [ -x "$SRC/build/$binary" ] || die "engine binary missing after build: $binary"
done
say "engine binaries ready in build/"

# ── python environment ───────────────────────────────────────────────────────
step "Installing the local API"
if [ ! -x "$SRC/.venv/bin/python" ]; then
  python3 -m venv "$SRC/.venv"
fi
"$SRC/.venv/bin/python" -m pip install --quiet --disable-pip-version-check --upgrade pip >/dev/null
"$SRC/.venv/bin/python" -m pip install --quiet --disable-pip-version-check -r "$SRC/api/requirements.txt" >/dev/null
say "python deps installed in .venv"

# ── web build ────────────────────────────────────────────────────────────────
step "Building the web app"
(
  cd "$SRC/web"
  if [ -f package-lock.json ]; then
    npm ci --silent --no-audit --no-fund >/dev/null 2>&1 || npm install --silent --no-audit --no-fund >/dev/null
  else
    npm install --silent --no-audit --no-fund >/dev/null
  fi
  npm run build >/dev/null
)
[ -f "$SRC/web/dist/index.html" ] || die "web build did not produce web/dist/index.html"
say "web bundle built in web/dist"

# ── launcher ─────────────────────────────────────────────────────────────────
step "Linking the zenlink command"
chmod +x "$SRC/bin/zenlink"
mkdir -p "$ZENLINK_BIN_DIR"
ln -sf "$SRC/bin/zenlink" "$ZENLINK_BIN_DIR/zenlink"
say "linked $ZENLINK_BIN_DIR/zenlink -> $SRC/bin/zenlink"

# ── done ─────────────────────────────────────────────────────────────────────
case ":$PATH:" in
  *":$ZENLINK_BIN_DIR:"*) : ;;
  *)
    say "note: $ZENLINK_BIN_DIR is not on your PATH yet."
    say "      add this to your shell profile:"
    say "        export PATH=\"$ZENLINK_BIN_DIR:\$PATH\""
    ;;
esac

printf '\nZenLink is installed.\n\n'
printf '  Start it:   zenlink open\n'
printf '  Or run:     %s open\n\n' "$ZENLINK_BIN_DIR/zenlink"
