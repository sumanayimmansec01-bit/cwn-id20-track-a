import json
import csv
import hashlib
import asyncio
import os
import sys
import tempfile
import threading
import unittest
from argparse import Namespace
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from ai.loadgen.loadgen import (capacity, in_window, iso, percentile,
                                ordered_ids, resolve_images, next_run, same_path)
from ai.loadgen.summarize import summarize
from ai.loadgen.failover import run as run_failover


class LoadgenRulesTests(unittest.TestCase):
    def test_nearest_rank_percentiles(self):
        values = list(range(1, 21))
        self.assertEqual(percentile(values, .95), 19)
        self.assertEqual(percentile(values, .05), 1)
        self.assertIsNone(percentile([], .95))

    def test_half_open_measurement_window(self):
        origin = iso(datetime(2026, 1, 1, tzinfo=timezone.utc))
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.assertFalse(in_window(iso(base + timedelta(seconds=9.999)), 10, 70, origin))
        self.assertTrue(in_window(iso(base + timedelta(seconds=10)), 10, 70, origin))
        self.assertTrue(in_window(iso(base + timedelta(seconds=69.999)), 10, 70, origin))
        self.assertFalse(in_window(iso(base + timedelta(seconds=70)), 10, 70, origin))

    def test_capacity_is_highest_passed_level(self):
        levels = [{"n": 1, "pass": True}, {"n": 2, "pass": True}, {"n": 4, "pass": False}]
        self.assertEqual(capacity(levels), 2)
        self.assertEqual(capacity([]), 0)

    def test_failover_windows_are_half_open_and_count_errors(self):
        origin = iso(datetime(2026, 1, 1, tzinfo=timezone.utc))
        rows = []
        for sec, error in ((29.999, True), (30, True), (39.999, False), (40, False), (89.999, False), (90, True)):
            rows.append({"config": "failover", "n": 2, "run": 1,
                         "level_start": origin,
                         "t_start": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=sec)),
                         "t_end": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=sec + 0.001)),
                         "status": 500 if error else 200, "error": "http_500" if error else None,
                         "latency_ms": 20, "measure_seconds": 90})
        # Started before the stop, but was still in flight when the upstream stopped.
        rows.append({"config": "failover", "n": 2, "run": 1, "level_start": origin,
                     "t_start": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=29.5)),
                     "t_end": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=31)),
                     "status": None, "error": "connection_reset", "latency_ms": 1500,
                     "measure_seconds": 90})
        # This one is already in [30, 40), even though it is in flight at stop.
        rows.append({"config": "failover", "n": 2, "run": 1, "level_start": origin,
                     "t_start": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=30.001)),
                     "t_end": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=31)),
                     "status": 0, "error": "connection_reset", "latency_ms": 999,
                     "measure_seconds": 90})
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "raw.jsonl"
            out = Path(tmp) / "summary.json"
            timeline = Path(tmp) / "timeline.json"
            timeline.write_text(json.dumps({"t0_utc": origin,
                                            "stop_utc": iso(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=30.004))}))
            # A later run must not contribute to the official failover window counts.
            later = dict(rows[1], run=2, status=500, error="http_500")
            rows.append(later)
            raw.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
            result = summarize(raw, out, timeline_path=timeline)
            self.assertEqual(result["failover"]["errors_0_30"], 1)
            self.assertEqual(result["failover"]["errors_30_40"], 3)
            self.assertEqual(result["failover"]["errors_40_90"], 0)
            self.assertTrue(result["failover"]["pass"])

    def test_failover_timeline_must_match_run_one(self):
        origin = iso(datetime(2026, 1, 1, tzinfo=timezone.utc))
        row = {"config": "failover", "n": 1, "run": 1, "level_start": origin,
               "t_start": origin, "t_end": origin, "status": 200, "error": None}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            raw, out, timeline = root / "raw.jsonl", root / "summary.json", root / "timeline.json"
            raw.write_text(json.dumps(row) + "\n", encoding="utf-8")
            timeline.write_text(json.dumps({"t0_utc": iso(datetime(2026, 1, 2, tzinfo=timezone.utc)),
                                            "stop_utc": origin}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "does not match"):
                summarize(raw, out, timeline_path=timeline)

    def test_nonce_order_and_image_extension_lookup(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = root / "manifest.csv"
            manifest.write_text("id\nb\na\n", encoding="utf-8")
            nonce = "sample-nonce"
            expected = sorted(["a", "b"], key=lambda x: hashlib.sha256(f"{nonce}:{x}".encode()).hexdigest())
            self.assertEqual(ordered_ids(manifest, None, nonce), expected)
            images = root / "images"
            images.mkdir()
            (images / "a.jpg").write_bytes(b"a")
            (images / "b.png").write_bytes(b"b")
            resolved = resolve_images(["a", "b"], images)
            self.assertEqual(resolved["a"].name, "a.jpg")
            self.assertEqual(resolved["b"].name, "b.png")

    def test_run_number_increments_for_same_level(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "raw.jsonl"
            raw.write_text('{"config":"c1","n":4,"run":1}\n{"config":"c1","n":4,"run":3}\n', encoding="utf-8")
            self.assertEqual(next_run(raw, "c1", 4), 4)
            self.assertEqual(next_run(raw, "c2", 4), 1)

    def test_same_path_resolves_absolute_and_relative_aliases(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            self.assertTrue(same_path(root / "raw.jsonl", root / "sub" / ".." / "raw.jsonl"))

    def test_failover_path_against_short_mock_server(self):
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                if self.path == "/admin/stop":
                    self.server.stopped = True
                    self.send_response(200)
                    self.end_headers()
                    return
                if self.path == "/admin/start":
                    self.server.stopped = False
                    self.send_response(200)
                    self.end_headers()
                    return
                self.rfile.read(int(self.headers.get("Content-Length", "0")))
                status = 502 if self.server.stopped else 200
                self.send_response(status)
                self.send_header("X-Request-Id", "mock-request")
                self.send_header("X-Upstream", "127.0.0.1:8200")
                self.end_headers()
                self.wfile.write(b"upstream unavailable" if status == 502 else b"ok")

            def log_message(self, *_args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.stopped = False
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        old_key = os.environ.get("MOCK_API_KEY")
        os.environ["MOCK_API_KEY"] = "mock-only"
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                manifest = root / "manifest.csv"
                manifest.write_text("id\nitem\n", encoding="utf-8")
                images = root / "images"
                images.mkdir()
                (images / "item.png").write_bytes(b"image")
                raw, timeline = root / "raw.jsonl", root / "timeline.json"
                control = f"http://127.0.0.1:{server.server_port}"
                stop_command = [sys.executable, "-c",
                                f"from urllib.request import Request,urlopen; urlopen(Request('{control}/admin/stop', data=b'', method='POST')).read()"]
                restart_command = [sys.executable, "-c",
                                   f"from urllib.request import Request,urlopen; urlopen(Request('{control}/admin/start', data=b'', method='POST')).read()"]
                args = Namespace(
                    api_key_env="MOCK_API_KEY", n_users=1, summary=root / "missing-summary.json",
                    manifest=manifest, order_file=None, nonce="n", images=images,
                    raw=raw, url=f"http://127.0.0.1:{server.server_port}/predict", tag="mock",
                    seconds=0.9, stop_after=0.3, stop_command=stop_command,
                    restart_command=restart_command, timeline=timeline,
                    stopped_upstream=["127.0.0.1:8200"],
                )
                result = asyncio.run(run_failover(args))
                rows = [json.loads(line) for line in raw.read_text(encoding="utf-8").splitlines()]
                self.assertGreater(len(rows), 0)
                self.assertTrue(any(row["status"] == 502 for row in rows), "mock upstream should fail while stopped")
                self.assertTrue(any(row["status"] == 200 for row in rows), "mock upstream should recover after restart")
                self.assertEqual(result["stopped_upstreams"], ["127.0.0.1:8200"])
                self.assertTrue(timeline.exists())
                self.assertTrue(all(row["status"] in (200, 502) and row["t_first"] for row in rows))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)
            if old_key is None:
                os.environ.pop("MOCK_API_KEY", None)
            else:
                os.environ["MOCK_API_KEY"] = old_key


if __name__ == "__main__":
    unittest.main()
