#!/usr/bin/env python3
"""Closed-loop CoolerCheck serving load generator (Track A)."""
from __future__ import annotations

import argparse
import asyncio
import csv
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

LEVELS = {
    "c1": (1, 2, 4, 8, 16, 32, 48, 64, 96, 128, 192, 256),
    "c2": (1, 2, 4, 8, 16, 32, 48, 64, 96, 128, 192, 256),
    "c3": (1, 2, 4, 8, 16, 32, 48, 64, 96, 128, 192, 256),
}
WARMUP_SECONDS, MEASURE_SECONDS, TIMEOUT_SECONDS = 10, 60, 60


def percentile(values: list[float], q: float) -> float | None:
    """Nearest-rank percentile; an empty sample has no percentile."""
    if not 0 < q <= 1:
        raise ValueError("q must be in (0, 1]")
    if not values:
        return None
    ordered = sorted(values)
    return ordered[math.ceil(q * len(ordered)) - 1]


def parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def in_window(t_start: str, start: float, end: float, origin: str) -> bool:
    """Whether an ISO UTC timestamp falls in a half-open relative interval."""
    elapsed = (parse_time(t_start) - parse_time(origin)).total_seconds()
    return start <= elapsed < end


def capacity(levels: list[dict]) -> int:
    """Largest N that passed, or zero when no measured level passed."""
    return max((int(level["n"]) for level in levels if level.get("pass")), default=0)


def ordered_ids(manifest: Path, order_file: Path | None, nonce: str | None = None) -> list[str]:
    with manifest.open(newline="", encoding="utf-8") as f:
        ids = [row["id"] for row in csv.DictReader(f)]
    if not ids or len(set(ids)) != len(ids):
        raise ValueError(f"manifest must contain unique ids: {manifest}")
    if order_file:
        order = [line.strip() for line in order_file.read_text(encoding="utf-8").splitlines() if line.strip()]
        if set(order) != set(ids) or len(order) != len(ids):
            raise ValueError("order file must contain every manifest id exactly once")
        return order
    if not nonce:
        raise ValueError("set NONCE or pass --nonce (or --order-file)")
    return sorted(ids, key=lambda item_id: hashlib.sha256(f"{nonce}:{item_id}".encode()).hexdigest())


def resolve_images(ids: list[str], images: Path) -> dict[str, Path]:
    """Resolve id and id-with-extension files once; reject missing/ambiguous inputs."""
    found: dict[str, Path] = {}
    for item_id in ids:
        candidates = [images / item_id]
        if Path(item_id).suffix == "":
            candidates.extend(images / f"{item_id}{suffix}" for suffix in (".jpg", ".jpeg", ".png"))
        matches = [p for p in candidates if p.is_file()]
        if len(matches) != 1:
            reason = "missing" if not matches else "ambiguous"
            raise FileNotFoundError(f"{reason} image for manifest id {item_id!r} in {images}")
        suffix = matches[0].suffix.lower()
        if suffix not in (".jpg", ".jpeg", ".png"):
            raise ValueError(f"unsupported image extension for {matches[0]}")
        found[item_id] = matches[0]
    return found


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime) -> str:
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def append_jsonl(path: Path, record: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
        f.flush()


def post_image(url: str, image: Path, key: str, timeout: float) -> tuple[int, str | None, str | None, str | None, str | None]:
    request = Request(url, data=image.read_bytes(), method="POST", headers={
        "Authorization": f"Bearer {key}",
        "Content-Type": "image/png" if image.suffix.lower() == ".png" else "image/jpeg",
        "X-Item-Name": image.name,
    })
    try:
        with urlopen(request, timeout=timeout) as response:
            first = iso(utc_now())
            response.read()
            return response.status, response.headers.get("X-Request-Id"), response.headers.get("X-Upstream"), None, first
    except HTTPError as exc:
        first = iso(utc_now())
        exc.read()
        return exc.code, exc.headers.get("X-Request-Id"), exc.headers.get("X-Upstream"), f"http_{exc.code}", first
    except (TimeoutError, URLError, OSError) as exc:
        reason = getattr(exc, "reason", exc)
        return 0, None, None, "timeout" if isinstance(reason, TimeoutError) else type(reason).__name__, None


async def request_one(url: str, image: Path, key: str, executor: ThreadPoolExecutor):
    loop = asyncio.get_running_loop()
    try:
        return await asyncio.wait_for(
            loop.run_in_executor(executor, post_image, url, image, key, TIMEOUT_SECONDS),
            timeout=TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        return 0, None, None, "timeout", None


def next_run(raw_path: Path, config: str, n: int) -> int:
    if not raw_path.exists():
        return 1
    runs = []
    for line in raw_path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            row = json.loads(line)
            if row.get("config") == config and row.get("n") == n:
                runs.append(int(row.get("run", 0)))
    return max(runs, default=0) + 1


def same_path(left: Path, right: Path) -> bool:
    """Compare paths including home expansion and relative aliases."""
    return left.expanduser().resolve() == right.expanduser().resolve()


async def run_level(*, config: str, n: int, run: int, ids: list[str], images: Path | dict[str, Path],
                    url: str, key: str, tag: str, raw_path: Path,
                    warmup: float, measure: float, level_start_utc: datetime | None = None) -> dict:
    image_map = images if isinstance(images, dict) else resolve_images(ids, images)
    level_start = level_start_utc or utc_now()
    level_mono = time.monotonic()
    stop_at = level_mono + warmup + measure
    records: list[dict] = []
    executor = ThreadPoolExecutor(max_workers=n, thread_name_prefix="loadgen")

    async def user(uid: int) -> None:
        index = uid
        while time.monotonic() < stop_at:
            item_id = ids[index % len(ids)]
            index += 1
            image = image_map[item_id]
            start_wall = utc_now()
            try:
                status, request_id, upstream, error, first_text = await request_one(url, image, key, executor)
            except Exception as exc:
                status, request_id, upstream, error, first_text = 0, None, None, type(exc).__name__, None
            end_wall = utc_now()
            start_text, end_text = iso(start_wall), iso(end_wall)
            # Match the written timestamp precision, so latency is exactly t_end - t_start.
            latency = (parse_time(end_text) - parse_time(start_text)).total_seconds() * 1000
            record = {"tag": tag, "request_id": request_id, "x_upstream": upstream,
                      "status": status, "error": error, "config": config, "n": n,
                      "run": run, "user": uid, "item_id": item_id,
                      "level_start": iso(level_start), "t_start": start_text,
                      "t_first": first_text, "measure_seconds": measure, "t_end": end_text,
                      "latency_ms": round(latency, 3)}
            records.append(record)
            append_jsonl(raw_path, record)

    try:
        await asyncio.gather(*(user(uid) for uid in range(n)))
    finally:
        executor.shutdown(wait=False, cancel_futures=True)
    counted = [r for r in records if in_window(r["t_start"], warmup, warmup + measure, r["level_start"])]
    success = [r for r in counted if r["error"] is None and r["status"] == 200]
    errors = len(counted) - len(success)
    error_rate = errors / len(counted) * 100 if counted else 0.0
    p95 = percentile([float(r["latency_ms"]) for r in success], .95)
    passed = p95 is not None and p95 <= 1000 and error_rate < 1
    return {"n": n, "run": run, "requests": len(counted),
            "error_rate_pct": round(error_rate, 4), "throughput_rps": round(len(success) / measure, 4),
            "p95_ms": round(p95, 3) if p95 is not None else None, "pass": passed}


async def run(args: argparse.Namespace) -> int:
    key = os.environ.get(args.api_key_env)
    if not key:
        raise SystemExit(f"missing API key environment variable: {args.api_key_env}")
    nonce = args.nonce or os.environ.get("NONCE")
    ids = ordered_ids(args.manifest, args.order_file, nonce)
    images = resolve_images(ids, args.images)
    levels, consecutive_failures = [], 0
    for n in LEVELS[args.config]:
        run_number = next_run(args.raw, args.config, n)
        result = await run_level(config=args.config, n=n, run=run_number, ids=ids, images=images,
                                 url=args.url, key=key, tag=args.tag, raw_path=args.raw,
                                 warmup=WARMUP_SECONDS, measure=args.seconds)
        levels.append(result)
        print(json.dumps(result, ensure_ascii=False), flush=True)
        consecutive_failures = 0 if result["pass"] else consecutive_failures + 1
        if consecutive_failures >= 2:
            break
    print(json.dumps({"config": args.config, "capacity": capacity(levels), "levels": levels}, ensure_ascii=False))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", choices=tuple(LEVELS), required=True)
    parser.add_argument("--url", default="http://127.0.0.1:8080/v1/predict")
    parser.add_argument("--manifest", type=Path, default=Path("hidden_eval/manifest.csv"))
    parser.add_argument("--images", type=Path, default=Path("hidden_eval"))
    parser.add_argument("--nonce")
    parser.add_argument("--order-file", type=Path)
    parser.add_argument("--raw", type=Path, default=Path("results/serving/loadgen_raw.jsonl"))
    parser.add_argument("--tag", default=os.environ.get("STUDENT_TAG", ""))
    parser.add_argument("--api-key-env", default="AI_API_KEY")
    parser.add_argument("--seconds", type=float, default=MEASURE_SECONDS,
                        help="measured seconds per level (warm-up remains 10 seconds)")
    args = parser.parse_args()
    if args.seconds <= 0:
        parser.error("--seconds must be positive")
    if args.seconds != MEASURE_SECONDS and same_path(args.raw, Path("results/serving/loadgen_raw.jsonl")):
        parser.error("rehearsal --seconds requires a separate --raw path")
    return asyncio.run(run(args))


if __name__ == "__main__":
    raise SystemExit(main())
