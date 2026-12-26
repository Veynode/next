#!/bin/sh
# Installs Veynode on macOS or Linux where there is no npm:
#
#   curl -fsSL https://veynode.com/next/install.sh | sh
#
# It is the same program as `npm install -g @veynode/cli`, taken from npm's registry and checked against what npm says of
# @veynode/cli, and against the SHA-256 that this names for what it runs on. It goes to ~/.veynode/program/<version>, with a link to it at ~/.local/bin/vn.
# Nothing needs root. Then it starts Veynode, which from then on starts by itself when you log in. Where no browser can
# show its page, over SSH or without a desktop, it goes on with `vn login`, whose page opens on any device. Run it again
# to update.
#
# With `sh -s -- CODE` in place of that sh it goes on with `vn login CODE`, which starts Veynode and puts this computer
# into the account that the code is of. The web app shows this line, with a code, where you add a computer. The one it
# showed before had VEYNODE_LOGIN_CODE='CODE' before the sh, which is as good.
#
# VEYNODE_NO_START=1: only install it.
# VEYNODE_VERSION: another version than the latest. VEYNODE_REGISTRY: a mirror of npm's registry.
set -eu

fail() {
  echo "Veynode was not installed: $*" >&2
  exit 1
}

# Without --retry: with it the curl of macOS 27 (8.14.1) ends with 0 also when it has failed.
get() {
  curl -fL --connect-timeout 20 --speed-limit 1000 --speed-time 60 "$3" "$1" -o "$2" || fail "could not get $1"
}

sum_of() {
  if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1
}

# npm writes the SHA-512 of a package in base64.
is_as_npm_says() {
  its=$(sed -n 's/.*"integrity":"sha512-\([0-9A-Za-z+/=]*\)".*/\1/p' "$2" | base64 --decode | od -An -v -tx1 | tr -d ' \n')
  [ ${#its} = 128 ] || return 1
  if command -v sha512sum >/dev/null; then sha512sum "$1"; else shasum -a 512 "$1"; fi | grep -q "^$its "
}

# What `name` is in the "vn" of @veynode/cli's package.json: one flat object, for this script to read without jq.
said() {
  printf '%s' "$ABOUT" | sed -n 's/.*"'"$1"'":"\([0-9A-Za-z.+-]*\)".*/\1/p'
}

# Whoever sits here has no browser on this computer.
is_elsewhere() {
  [ -n "${SSH_CONNECTION:-}" ] || { [ "$system" = linux ] && [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; }
}

# All of it is read before any of it runs: a download that breaks off does nothing.
main() {
  if [ $# -gt 0 ]; then export VEYNODE_LOGIN_CODE="$*"; fi
  registry=${VEYNODE_REGISTRY:-https://registry.npmjs.org}
  registry=${registry%/}
  programs=${VEYNODE_HOME:-$HOME/.veynode}/program
  bin=$HOME/.local/bin

  case $(uname -s) in
    Darwin) system=darwin ;;
    Linux) system=linux ;;
    *) fail "there is none for $(uname -s) yet" ;;
  esac
  case $(uname -m) in
    arm64 | aarch64) kind=$system-arm64 ;;
    x86_64 | amd64) kind=$system-x64 ;;
    *) fail "there is none for a processor like $(uname -m)" ;;
  esac
  # A shell that runs under Rosetta, on a Mac with Apple silicon.
  if [ "$kind" = darwin-x64 ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = 1 ]; then kind=darwin-arm64; fi
  if [ "$system" = linux ] && ldd /bin/sh 2>/dev/null | grep -q musl; then fail "there is none for musl (Alpine) yet"; fi

  before=$(readlink "$bin/vn" 2>/dev/null || true)
  case $before in
    "$programs"/*) ;;
    *) if [ -e "$bin/vn" ] || [ -L "$bin/vn" ]; then fail "$bin/vn is there already, and is something else"; fi ;;
  esac

  work=$(mktemp -d)
  trap 'rm -rf "$work" "$programs/coming-$$"' EXIT
  trap 'exit 1' HUP INT TERM

  get "$registry/@veynode/cli/${VEYNODE_VERSION:-latest}" "$work/about" -sS
  ABOUT=$(tr -d ' \n\r\t' <"$work/about" | sed -n 's/.*"vn":{\([^}]*\)}.*/\1/p')
  version=$(said version)
  # From 0.2.2 on what it runs on is a package of its own, which stays the same over versions. Before, all was in one.
  runtime=$(said "runtime-$kind")
  sum=$(said "${runtime:+sum-}$kind")
  [ -n "$version" ] || fail "$registry names no version"
  [ ${#sum} = 64 ] || fail "there is none for $kind yet"

  if [ -x "$programs/$version/veynode" ]; then
    echo "Veynode $version is there already"
  else
    echo "Getting Veynode $version for $kind"
    # With its bar where somebody looks.
    if [ -t 2 ]; then shown=-#; else shown=-sS; fi
    get "$registry/@veynode/cli-$kind/-/cli-$kind-${runtime:-$version}.tgz" "$work/program.tgz" $shown
    [ "$(sum_of "$work/program.tgz")" = "$sum" ] || fail "what came is not what was published"
    mkdir -p "$programs/coming-$$"
    tar -xzf "$work/program.tgz" -C "$programs/coming-$$" --strip-components 1
    if [ -n "$runtime" ]; then
      get "$registry/@veynode/cli/-/cli-$version.tgz" "$work/code.tgz" -sS
      is_as_npm_says "$work/code.tgz" "$work/about" || fail "what came is not what was published"
      tar -xzf "$work/code.tgz" -C "$programs/coming-$$" --strip-components 1 package/code
    fi
    "$programs/coming-$$/veynode" version >/dev/null || fail "it does not run on this computer"
    rm -rf "${programs:?}/$version"
    mv "$programs/coming-$$" "$programs/$version"
  fi

  now=$programs/$version/veynode
  mkdir -p "$bin"
  ln -sf "$now" "$bin/vn"
  echo "Installed Veynode $version"
  vn=$bin/vn
  if [ "$(command -v vn)" = "$vn" ]; then
    vn=vn
  else
    echo "To type only vn later, put this into your shell's profile: export PATH=\"$bin:\$PATH\""
  fi
  is_running=
  if curl -s -o /dev/null --noproxy '*' --max-time 3 http://127.0.0.1:11421/; then
    is_running=1
    # One that runs starts its terminals and agents from its own folder, whichever that is.
    [ "$before" = "$now" ] || echo "Veynode is running. This version starts with: $vn restart (where it runs in a terminal: Ctrl+C there, then $vn)"
  else
    for old in "$programs"/*; do [ "$old/veynode" = "$now" ] || rm -rf "$old"; done
  fi
  # This script itself may be what comes in here. Nobody is asked where there is no terminal.
  # Not /dev/tty: on a Mac that gives the program nothing of what is typed. Nor its name: after `su` it is another's.
  if [ -t 2 ]; then exec 3<&2; else exec 3</dev/null; fi
  if [ -n "${VEYNODE_LOGIN_CODE:-}" ]; then
    "$bin/vn" login <&3 || {
      echo "Veynode is installed. To try again to sign in, paste the line once more" >&2
      exit 1
    }
  elif [ -n "$is_running" ]; then
    [ "$before" != "$now" ] || echo "Veynode is running already. Its page opens with: $vn open"
  elif [ -n "${VEYNODE_NO_START:-}" ]; then
    echo "Start it with: $vn"
  elif [ -t 1 ] && [ -t 2 ] && is_elsewhere; then
    echo "Next, put this computer into your account, to use it from your other devices"
    "$bin/vn" login <&3 || {
      echo "Veynode is installed. To put this computer into your account: $vn login" >&2
      exit 1
    }
  else
    "$bin/vn" start <&3 || {
      echo "Veynode is installed, but did not start. To try again: $vn" >&2
      exit 1
    }
  fi
}

main "$@"
