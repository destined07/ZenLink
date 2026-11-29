#!/usr/bin/env python3
"""Seeded userspace UDP impairment relay.

This is a real network path, not a simulation: datagrams are received on one
socket, possibly delayed/reordered/duplicated/dropped, and sent out another.
It exists because macOS has no unprivileged equivalent of Linux `tc netem`.

    impair_proxy.py --listen-port 19001 --target-port 19000 \
        --loss 0.02 --delay-ms 10 --duplicate 0.01 --seed 7

The relay exits on SIGTERM/SIGINT and writes its counters to --stats as JSON.
"""

import argparse
import heapq
import json
import random
import select
import signal
import socket
import sys
import time


class Relay:
    def __init__(self, args):
        self.args = args
        self.rng = random.Random(args.seed)
        self.front = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.front.bind(("127.0.0.1", args.listen_port))
        self.front.setblocking(False)

        self.back = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.back.connect((args.target_host, args.target_port))
        self.back.setblocking(False)

        self.sender_peer = None
        self.front_connected = False
        self.queue = []
        self.sequence = 0
        self.stop = False
        self.stats = {
            "from_sender": 0,
            "from_receiver": 0,
            "to_receiver": 0,
            "to_sender": 0,
            "dropped": 0,
            "duplicated": 0,
            "reordered": 0,
            "send_errors": 0,
        }
        self.started = time.monotonic()

    def request_stop(self, _signum=None, _frame=None):
        self.stop = True

    def uniform(self):
        return self.rng.random()

    def send_now(self, to_receiver, data):
        try:
            if to_receiver:
                self.back.send(data)
                self.stats["to_receiver"] += 1
            elif self.sender_peer is not None:
                # macOS rejects sendto() with an explicit address on a
                # connected UDP socket (EISCONN).
                if self.front_connected:
                    self.front.send(data)
                else:
                    self.front.sendto(data, self.sender_peer)
                self.stats["to_sender"] += 1
        except OSError:
            self.stats["send_errors"] += 1

    def forward(self, to_receiver, data):
        key = "from_sender" if to_receiver else "from_receiver"
        self.stats[key] += 1

        if self.uniform() < self.args.loss:
            self.stats["dropped"] += 1
            return

        delay = self.args.delay_ms / 1000.0
        if self.args.jitter_ms > 0:
            delay += self.rng.uniform(0, self.args.jitter_ms) / 1000.0
        if self.uniform() < self.args.reorder:
            delay += self.args.reorder_delay_ms / 1000.0
            self.stats["reordered"] += 1

        copies = 2 if self.uniform() < self.args.duplicate else 1
        if self.args.duplicate > 0 and copies == 2:
            self.stats["duplicated"] += 1

        now = time.monotonic()
        for copy in range(copies):
            due = now + delay + copy * 0.001
            if due <= now:
                self.send_now(to_receiver, data)
            else:
                heapq.heappush(
                    self.queue,
                    (due, self.sequence, to_receiver, data),
                )
                self.sequence += 1

    def run(self):
        signal.signal(signal.SIGTERM, self.request_stop)
        signal.signal(signal.SIGINT, self.request_stop)

        while not self.stop:
            if self.args.duration > 0 and time.monotonic() - self.started > self.args.duration:
                break

            now = time.monotonic()
            while self.queue and self.queue[0][0] <= now:
                _, _, to_receiver, data = heapq.heappop(self.queue)
                self.send_now(to_receiver, data)

            timeout = 0.01
            if self.queue:
                timeout = min(timeout, max(0, self.queue[0][0] - now))

            try:
                readable, _, _ = select.select(
                    [self.front, self.back], [], [], timeout
                )
            except (OSError, ValueError):
                if self.stop:
                    break
                raise

            for sock in readable:
                try:
                    data, peer = sock.recvfrom(65535)
                except BlockingIOError:
                    continue
                except OSError:
                    continue
                if not data:
                    continue
                if sock is self.front:
                    if self.sender_peer is None:
                        # Pin the front socket for the rest of the session.
                        try:
                            self.front.connect(peer)
                            self.front_connected = True
                        except OSError:
                            pass
                        self.sender_peer = peer
                    self.forward(True, data)
                else:
                    self.forward(False, data)

        self.write_stats()

    def write_stats(self):
        self.stats["duration_s"] = round(time.monotonic() - self.started, 3)
        if self.args.stats:
            with open(self.args.stats, "w", encoding="utf-8") as handle:
                json.dump(self.stats, handle, indent=2)
                handle.write("\n")


def parse_args(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--listen-port", type=int, required=True)
    parser.add_argument("--target-port", type=int, required=True)
    parser.add_argument("--target-host", default="127.0.0.1")
    parser.add_argument("--loss", type=float, default=0.0)
    parser.add_argument("--duplicate", type=float, default=0.0)
    parser.add_argument("--reorder", type=float, default=0.0)
    parser.add_argument("--reorder-delay-ms", type=float, default=10.0)
    parser.add_argument("--delay-ms", type=float, default=0.0)
    parser.add_argument("--jitter-ms", type=float, default=0.0)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--duration", type=float, default=0.0)
    parser.add_argument("--stats")
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    if not 0 <= args.loss <= 1 or not 0 <= args.duplicate <= 1 or not 0 <= args.reorder <= 1:
        print("loss, duplicate and reorder must be probabilities in [0, 1]", file=sys.stderr)
        return 2
    Relay(args).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
