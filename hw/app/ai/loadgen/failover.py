#!/usr/bin/env python3
"""Run the 90-second c3 failover load and stop GPU 1 at second 30.

Pass the real service stop/start commands as argument lists, for example a
script plus its arguments. No command or credential is embedded in this file.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

try:
    from .loadgen import ordered_ids, resolve_images, run_level, iso, utc_now, next_run
except ImportError:
    from loadgen import ordered_ids, resolve_images, run_level, iso, utc_now, next_run


async def command(argv: list[str]) -> None:
    if not argv:
        raise ValueError("stop and restart command arguments are required")
    proc = await asyncio.create_subprocess_exec(*argv)
    code = await proc.wait()
    if code:
        raise RuntimeError(f"command failed with exit status {code}: {argv[0]}")


async def run(args: argparse.Namespace) -> dict:
    key = os.environ.get(args.api_key_env)
    if not key:
        raise SystemExit(f"missing API key environment variable: {args.api_key_env}")
    n = args.n_users
    if n is None:
        summary = json.loads(args.summary.read_text(encoding="utf-8"))
        n = max(1, int(summary.get("c3", {}).get("capacity", 0)) // 2)
    ids = ordered_ids(args.manifest, args.order_file, args.nonce or os.environ.get("NONCE"))
    images = resolve_images(ids, args.images)
    run_number = next_run(args.raw, "failover", n)
    if run_number > 1 and args.timeline.expanduser().resolve() == Path("results/serving/failover_timeline.json").resolve():
        raise SystemExit("a repeated failover run requires a separate --timeline path")
    t0 = utc_now()
    task = asyncio.create_task(run_level(config="failover", n=n, run=run_number, ids=ids, images=images,
                                         url=args.url, key=key, tag=args.tag, raw_path=args.raw,
                                         warmup=0, measure=args.seconds, level_start_utc=t0))
    await asyncio.sleep(max(0, (t0.timestamp() + args.stop_after) - datetime.now(timezone.utc).timestamp()))
    stopped = utc_now()
    await command(args.stop_command)
    await asyncio.sleep(max(0, (t0.timestamp() + args.seconds) - datetime.now(timezone.utc).timestamp()))
    restarted = utc_now()
    await command(args.restart_command)
    await task
    timeline = {"tag": args.tag, "t0_utc": iso(t0), "stop_utc": iso(stopped),
                "restart_utc": iso(restarted), "stopped_upstreams": args.stopped_upstream,
                "n_users": n}
    args.timeline.parent.mkdir(parents=True, exist_ok=True)
    args.timeline.write_text(json.dumps(timeline, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return timeline


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080/v1/predict")
    parser.add_argument("--manifest", type=Path, default=Path("hidden_eval/manifest.csv"))
    parser.add_argument("--images", type=Path, default=Path("hidden_eval"))
    parser.add_argument("--order-file", type=Path)
    parser.add_argument("--nonce")
    parser.add_argument("--raw", type=Path, default=Path("results/serving/loadgen_raw.jsonl"))
    parser.add_argument("--timeline", type=Path, default=Path("results/serving/failover_timeline.json"))
    parser.add_argument("--summary", type=Path, default=Path("results/serving/summary.json"))
    parser.add_argument("--n-users", type=int)
    parser.add_argument("--stopped-upstream", action="append", default=[])
    parser.add_argument("--seconds", type=float, default=90,
                        help="failover duration (use a short duration only for rehearsal)")
    parser.add_argument("--stop-after", type=float, default=30,
                        help="seconds after t0 to stop GPU 1 (use with short rehearsal)")
    parser.add_argument("--tag", default=os.environ.get("STUDENT_TAG", ""))
    parser.add_argument("--api-key-env", default="AI_API_KEY")
    parser.add_argument("--stop-command", nargs="+", required=True)
    parser.add_argument("--restart-command", nargs="+", required=True)
    args = parser.parse_args()
    if not args.stopped_upstream:
        parser.error("at least one --stopped-upstream is required")
    if any(not re.fullmatch(r"127\.0\.0\.1:82\d{2}", upstream) for upstream in args.stopped_upstream):
        parser.error("each --stopped-upstream must be a GPU 1 address such as 127.0.0.1:8200")
    if args.seconds <= 0 or not 0 <= args.stop_after < args.seconds:
        parser.error("require --seconds > 0 and 0 <= --stop-after < --seconds")
    if args.seconds != 90 and Path(args.timeline).expanduser().resolve() == Path("results/serving/failover_timeline.json").resolve():
        parser.error("short failover rehearsal requires a separate --timeline path")
    if args.seconds != 90 and args.raw.expanduser().resolve() == Path("results/serving/loadgen_raw.jsonl").resolve():
        parser.error("short failover rehearsal requires a separate --raw path")
    print(json.dumps(asyncio.run(run(args)), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
