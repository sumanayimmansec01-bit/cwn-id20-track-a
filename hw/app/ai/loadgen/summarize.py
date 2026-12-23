#!/usr/bin/env python3
"""Recompute serving capacity and failover counts from loadgen_raw.jsonl."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

try:  # support both direct script execution and package imports in tests
    from .loadgen import capacity, in_window, percentile, parse_time
except ImportError:
    from loadgen import capacity, in_window, percentile, parse_time


def counted_level(rows: list[dict], config: str, n: int, run: int = 1) -> list[dict]:
    selected = [r for r in rows if r.get("config") == config and r.get("n") == n and r.get("run") == run]
    if not selected:
        return []
    origin = selected[0]["level_start"]
    # Track A measurement interval is [level start + 10s, +70s).
    return [r for r in selected if in_window(r["t_start"], 10, 70, origin)]


def summarize(raw_path: Path, output: Path, slo_ms: float = 1000.0,
              timeline_path: Path | None = None) -> dict:
    rows = [json.loads(line) for line in raw_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    result: dict = {"slo": {"p95_ms": slo_ms, "error_rate_pct_lt": 1.0}}
    for config in ("c1", "c2", "c3"):
        ns = sorted({int(r["n"]) for r in rows if r.get("config") == config and r.get("run") == 1})
        levels = []
        for n in ns:
            counted = counted_level(rows, config, n)
            successes = [r for r in counted if not r.get("error") and r.get("status") == 200]
            errors = len(counted) - len(successes)
            p95 = percentile([float(r["latency_ms"]) for r in successes], .95)
            rate = errors / len(counted) * 100 if counted else 0.0
            levels.append({"n": n, "run": 1, "requests": len(counted),
                           "error_rate_pct": round(rate, 4),
                           "throughput_rps": round(len(successes) / float(counted[0].get("measure_seconds", 60)), 4) if counted else 0.0,
                           "p95_ms": round(p95, 3) if p95 is not None else None,
                           "pass": p95 is not None and p95 <= slo_ms and rate < 1})
        result[config] = {"capacity": capacity(levels), "levels": levels}

    fail = [r for r in rows if r.get("config") == "failover" and r.get("run") == 1]
    if fail:
        if not timeline_path or not timeline_path.exists():
            raise ValueError("failover run 1 requires its failover timeline")
        timeline = json.loads(timeline_path.read_text(encoding="utf-8"))
        origin = fail[0]["level_start"]
        if any(row["level_start"] != origin for row in fail):
            raise ValueError("failover run 1 has inconsistent level_start timestamps")
        if timeline.get("t0_utc") != origin:
            raise ValueError("failover timeline t0_utc does not match run 1 level_start")
        stop_utc = timeline.get("stop_utc")
        if stop_utc is None:
            raise ValueError("failover timeline is missing stop_utc")
        fail_result = {"n_users": int(fail[0]["n"])}
        stop = parse_time(stop_utc)
        in_flight = [r for r in fail
                     if (parse_time(r["t_start"]) - parse_time(fail[0]["level_start"])).total_seconds() < 30
                     and parse_time(r["t_start"]) < stop
                     and (r.get("t_end") is None or parse_time(r["t_end"]) > stop)]
        for label, start, end in (("0_30", 0, 30), ("30_40", 30, 40), ("40_90", 40, 90)):
            section = [r for r in fail if in_window(r["t_start"], start, end, fail[0]["level_start"])]
            if label == "0_30":
                section = [r for r in section if r not in in_flight]
            elif label == "30_40":
                section.extend(in_flight)
            fail_result[f"errors_{label}"] = sum(bool(r.get("error")) or r.get("status") != 200 for r in section)
        fail_result["pass"] = fail_result["errors_40_90"] == 0
        result["failover"] = fail_result
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, default=Path("results/serving/loadgen_raw.jsonl"))
    parser.add_argument("--output", type=Path, default=Path("results/serving/summary.json"))
    parser.add_argument("--timeline", type=Path, default=Path("results/serving/failover_timeline.json"))
    parser.add_argument("--slo-ms", type=float, default=1000.0)
    args = parser.parse_args()
    print(json.dumps(summarize(args.raw, args.output, args.slo_ms, args.timeline), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
