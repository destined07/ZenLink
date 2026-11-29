#!/usr/bin/env bash
# Linux-only: apply real packet-level impairment with tc netem.
# Requires root and the `iproute2` package. Not available on macOS.
#
#   sudo ./scripts/netem.sh apply eth0 --loss 1% --delay 20ms
#   sudo ./scripts/netem.sh clear eth0
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: netem.sh apply IFACE [options] | clear IFACE

Options (passed to `tc qdisc ... netem`):
  --loss PCT        random packet loss, e.g. 1% or 0.5%
  --delay MS        fixed one-way delay
  --jitter MS       delay variation (+/-)
  --reorder PCT     reorder a fraction of packets (requires --delay)
  --duplicate PCT   duplicate a fraction of packets
  --rate RATE       rate limit, e.g. 100mbit

Examples:
  sudo ./scripts/netem.sh apply lo --loss 1%
  sudo ./scripts/netem.sh apply lo --delay 20ms --jitter 3ms --reorder 2%
  sudo ./scripts/netem.sh clear lo
EOF
}

if [[ $# -lt 2 ]]; then
  usage
  exit 2
fi

action=$1
iface=$2
shift 2

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "netem.sh requires Linux (tc netem); use scripts/impair_proxy.py on macOS" >&2
  exit 2
fi
if [[ "$(id -u)" -ne 0 ]]; then
  echo "netem.sh requires root (run with sudo)" >&2
  exit 2
fi
if ! command -v tc >/dev/null 2>&1; then
  echo "tc not found; install iproute2" >&2
  exit 2
fi

opts=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --loss)      opts+=("loss" "$2"); shift 2 ;;
    --delay)     opts+=("delay" "$2"); shift 2 ;;
    --jitter)    opts+=("jitter" "$2"); shift 2 ;;
    --reorder)   opts+=("reorder" "$2"); shift 2 ;;
    --duplicate) opts+=("duplicate" "$2"); shift 2 ;;
    --rate)      opts+=("rate" "$2"); shift 2 ;;
    -h|--help)   usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage; exit 2 ;;
  esac
done

case "$action" in
  clear)
    tc qdisc del dev "$iface" root || true
    echo "cleared qdisc on $iface"
    ;;
  apply)
    if [[ ${#opts[@]} -eq 0 ]]; then
      echo "no impairment options given" >&2
      usage
      exit 2
    fi
    tc qdisc del dev "$iface" root 2>/dev/null || true
    tc qdisc add dev "$iface" root netem "${opts[@]}"
    echo "applied to $iface: ${opts[*]}"
    tc qdisc show dev "$iface"
    ;;
  *)
    usage
    exit 2
    ;;
esac
