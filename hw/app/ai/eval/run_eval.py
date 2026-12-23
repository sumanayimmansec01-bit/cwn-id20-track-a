#!/usr/bin/env python3
"""CoolerCheck · วัดคุณภาพผ่าน NGINX (ขั้น M3 และ C2) · ใช้แค่ Python standard library

  NONCE=... AI_API_KEY=... python run_eval.py --set val    --model baseline   # -> results/train/val_predictions.jsonl
  NONCE=... AI_API_KEY=... python run_eval.py --set val    --model trained    #    (2 โมเดลรวมไฟล์เดียว)
  NONCE=... AI_API_KEY=... python run_eval.py --set hidden --model baseline   # -> results/quality/baseline_predictions.jsonl
  NONCE=... AI_API_KEY=... python run_eval.py --set hidden --model trained    # -> results/quality/predictions.jsonl
  python run_eval.py --selftest                                               # ตรวจสูตรกับตัวอย่างคำนวณด้วยมือ

- ส่ง 1 คำขอต่อ 1 รายการไป POST {AI_BASE_URL}/v1/predict ตามลำดับ ORDER พร้อมกัน 4 คำขอ ไม่ลองซ้ำ
- เขียน 1 บรรทัดทันทีที่ได้คำตอบ (flush ทุกบรรทัด) · ล้มเหลว = answer null + error · ห้ามตัดทิ้ง
- รันซ้ำได้: id ที่มีบรรทัดของโมเดลนั้นแล้ว (รวมบรรทัด error) จะถูกข้าม ไม่ส่งซ้ำ
- `--model` เป็นแค่ป้าย: ต้องเปิด serve ด้วย weights ที่ตรงกับป้ายก่อนรัน
"""
import argparse
import csv
import hashlib
import json
import math
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from fractions import Fraction
from pathlib import Path

CLASSES = {"coca-cola": "cola", "fanta": "fanta", "sprite": "sprite"}  # ชื่อคลาสในเฉลยดิบ -> ช่องของ answer
KEYS = ("cola", "fanta", "sprite")
CONCURRENCY, TIMEOUT_S = 4, 60


# ---------- สูตรของโจทย์ (PROBLEM.md §5 §6) ----------
def compute_status(a):
    """R1-R4 + G7 จาก answer · None นับเป็นจำนวน 0 ทุกคลาส"""
    a = a or {}
    c = [int(a.get(k, 0)) for k in KEYS]
    t, n = sum(c), min(c)
    if t == 0 or t > 45:
        return "INVALID"
    if n == 0 or t < 10:
        return "ALERT"
    if t <= 19 or n <= 2:
        return "WARN"
    return "OK"


def pct1(num, den):
    """num ÷ den × 100 ปัดครึ่งขึ้นทศนิยม 1 ตำแหน่ง ด้วยเลขเศษส่วน (ไม่พลาดจาก float) · den 0 -> None"""
    if den == 0:
        return None
    return math.floor(Fraction(num * 1000, den) + Fraction(1, 2)) / 10


def metrics(rows):
    """rows = [(answer|None, truth)] -> status_agreement · wape_* ตาม PROBLEM.md §6"""
    zero = dict.fromkeys(KEYS, 0)
    pairs = [(a or zero, t) for a, t in rows]
    out = {"M": len(rows),
           "status_agreement": pct1(sum(a is not None and compute_status(a) == compute_status(t)
                                        for a, t in rows), len(rows))}
    for k in KEYS:
        out[f"wape_{k}"] = pct1(sum(abs(a[k] - t[k]) for a, t in pairs), sum(t[k] for _, t in pairs))
    tot = lambda d: sum(d[k] for k in KEYS)
    out["wape_total"] = pct1(sum(abs(tot(a) - tot(t)) for a, t in pairs), sum(tot(t) for _, t in pairs))
    return out


def answer_from_raw(raw):
    """นับกรอบที่ conf ≥ conf_threshold ต่อคลาส · เทียบเป็นจำนวนเต็มหน่วย 1e-4 (conf มี 4 ตำแหน่ง)"""
    thr = round(float(raw["conf_threshold"]) * 10000)
    ans = dict.fromkeys(KEYS, 0)
    for b in raw["boxes"]:
        if b["cls"] not in CLASSES:
            raise ValueError(f"unknown cls {b['cls']!r}")
        if round(float(b["conf"]) * 10000) >= thr:
            ans[CLASSES[b["cls"]]] += 1
    return ans


def selftest():
    """ตัวอย่างคำนวณด้วยมือ 4 ภาพใน PROBLEM.md §6 + ตารางค่าขอบ"""
    mk = lambda c, f, s: {"cola": c, "fanta": f, "sprite": s}
    rows = [(mk(8, 6, 5), mk(8, 6, 6)), (mk(12, 11, 0), mk(12, 12, 0)),
            (mk(3, 3, 4), mk(3, 3, 3)), (mk(10, 9, 8), mk(10, 9, 8))]
    m = metrics(rows)
    assert m["status_agreement"] == 50.0 and m["wape_sprite"] == 11.8 and m["wape_total"] == 3.8, m
    edges = {(7, 6, 6): "WARN", (8, 6, 6): "OK", (3, 3, 3): "ALERT", (4, 3, 3): "WARN", (12, 12, 0): "ALERT",
             (12, 12, 1): "WARN", (12, 12, 3): "OK", (20, 19, 6): "OK", (20, 20, 6): "INVALID",
             (0, 0, 0): "INVALID", (1, 0, 0): "ALERT", (30, 15, 1): "INVALID"}
    for c, want in edges.items():
        assert compute_status(mk(*c)) == want, (c, want)
    assert metrics([(None, mk(8, 6, 6))])["status_agreement"] == 0.0   # null = สถานะไม่ตรง
    assert pct1(1, 80) == 1.3                                         # 1.25 ปัดขึ้น
    raw = {"conf_threshold": 0.25, "imgsz": 960, "boxes": [{"cls": "coca-cola", "conf": 0.25, "xyxy": [0, 0, 1, 1]},
           {"cls": "sprite", "conf": 0.2499, "xyxy": [0, 0, 1, 1]}]}
    assert answer_from_raw(raw) == mk(1, 0, 0)
    print("selftest OK", m)


# ---------- ชุดข้อมูล ----------
def make_order(ids, nonce):
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode()).hexdigest())


def find_image(folder, item_id):
    p = folder / item_id
    if p.is_file():
        return p
    hits = sorted(q for q in folder.glob(f"{item_id}.*") if q.suffix.lower() in (".jpg", ".jpeg", ".png"))
    if not hits:
        raise FileNotFoundError(f"ไม่พบภาพของ id {item_id} ใน {folder}")
    return hits[0]


def class_names(data_yaml):
    """อ่าน names จาก data.yaml (ยึดชื่อคลาส ไม่ยึดเลข) · ไม่มีไฟล์ใช้ตารางของโจทย์"""
    if not data_yaml.is_file():
        return list(CLASSES)
    try:
        import yaml
        names = yaml.safe_load(data_yaml.read_text())["names"]
    except ImportError:
        line = next(l for l in data_yaml.read_text().splitlines() if l.startswith("names:"))
        names = json.loads(line.split(":", 1)[1].strip().replace("'", '"'))
    return [names[i] for i in sorted(names)] if isinstance(names, dict) else list(names)


def load_items(args):
    """-> [(id, path, truth|None)] ตามลำดับ ORDER"""
    if args.set == "hidden":
        d = Path(args.hidden_dir)
        with open(d / "manifest.csv", newline="") as fh:
            ids = [r["id"] for r in csv.DictReader(fh)]
        items = {i: (find_image(d, i), None) for i in ids}
    else:
        root = Path(args.val_dir)
        names = class_names(Path(args.data_yaml) if args.data_yaml else root.parent / "data.yaml")
        ids = [e["id"] for e in json.loads(Path(args.split).read_text())["val"]]
        items = {}
        for i in ids:
            img = find_image(root / "images", i)
            truth = dict.fromkeys(KEYS, 0)
            lbl = root / "labels" / f"{img.stem}.txt"
            for line in (lbl.read_text().splitlines() if lbl.is_file() else []):
                if line.strip():
                    truth[CLASSES[names[int(line.split()[0])]]] += 1
            items[i] = (img, truth)
    if len(items) != len(ids):
        sys.exit("มี id ซ้ำในรายการ")
    return [(i, *items[i]) for i in make_order(ids, args.nonce)]


# ---------- ส่งคำขอ ----------
def utc_ms():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def predict(base_url, key, path):
    """1 คำขอ ไม่ลองซ้ำ -> ช่องของบรรทัดผล (ยกเว้น tag id model truth)"""
    data = path.read_bytes()
    req = urllib.request.Request(f"{base_url}/v1/predict", data=data, method="POST", headers={
        "Authorization": f"Bearer {key}",
        "Content-Type": "image/png" if data[:4] == b"\x89PNG" else "image/jpeg",
        "X-Item-Name": urllib.parse.quote(path.name), "X-Attempt": "1"})
    rec = {"request_id": None, "x_upstream": None, "t_send": utc_ms(), "t_recv": None,
           "status": 0, "raw": {}, "answer": None, "error": None}
    body, headers = b"", None
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
            rec["status"], headers, body = r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        rec["status"], headers, body = e.code, e.headers, e.read()
    except Exception as e:                      # เชื่อมต่อไม่ได้ / timeout -> status 0
        rec["error"] = f"{type(e).__name__}: {e}"
    rec["t_recv"] = utc_ms()
    if headers is not None:
        rec["request_id"], rec["x_upstream"] = headers.get("X-Request-Id"), headers.get("X-Upstream")
    if rec["error"] is None:
        try:
            raw = json.loads(body)
            rec["raw"] = raw if isinstance(raw, dict) else {"body": raw}
        except ValueError:
            rec["raw"] = {"body": body[:500].decode("utf-8", "replace")}
        if rec["status"] != 200:
            rec["error"] = f"HTTP {rec['status']}"
        else:
            try:
                rec["answer"] = answer_from_raw(rec["raw"])
            except (KeyError, TypeError, ValueError) as e:
                rec["error"] = f"bad response: {type(e).__name__}: {e}"
    return rec


def done_ids(out, model):
    if not out.is_file():
        return set()
    with open(out) as fh:
        return {r["id"] for r in map(json.loads, filter(str.strip, fh)) if r.get("model") == model}


def summarize(out):
    with open(out) as fh:
        rows = [json.loads(l) for l in fh if l.strip()]
    for model in ("baseline", "trained"):
        sel = [r for r in rows if r["model"] == model]
        if sel:
            print(model, json.dumps(metrics([(r["answer"], r["truth"]) for r in sel])))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--set", choices=["val", "hidden"])
    p.add_argument("--model", choices=["baseline", "trained"])
    p.add_argument("--selftest", action="store_true")
    p.add_argument("--results", default=os.environ.get("HW_RESULTS", str(Path.home() / "hw/results")))
    p.add_argument("--hidden-dir", default=os.environ.get("HIDDEN_DIR", str(Path.home() / "hw/hidden_eval")))
    p.add_argument("--val-dir", default=os.environ.get("VAL_DIR", str(Path.home() / "datasets/soda-bottles/valid")),
                   help="โฟลเดอร์ที่มี images/ และ labels/ ของ Validation Set")
    p.add_argument("--data-yaml", default=os.environ.get("DATA_YAML"), help="ค่าตั้งต้น <val-dir>/../data.yaml")
    p.add_argument("--split", help="ค่าตั้งต้น <results>/train/split.json")
    p.add_argument("--base-url", default=os.environ.get("AI_BASE_URL", "http://127.0.0.1:8080"))
    p.add_argument("--nonce", default=os.environ.get("NONCE"))
    p.add_argument("--tag", default=os.environ.get("STUDENT_TAG", "hw-20a-b03s6e"))
    args = p.parse_args()
    if args.selftest:
        return selftest()
    if not (args.set and args.model and args.nonce):
        p.error("ต้องมี --set --model และ NONCE")
    key = os.environ.get("AI_API_KEY") or p.error("ต้องตั้ง AI_API_KEY ใน env (ห้ามใส่ในไฟล์)")
    res = Path(args.results)
    args.split = args.split or str(res / "train/split.json")
    out = (res / "train/val_predictions.jsonl" if args.set == "val" else
           res / "quality" / ("baseline_predictions.jsonl" if args.model == "baseline" else "predictions.jsonl"))
    out.parent.mkdir(parents=True, exist_ok=True)

    items = load_items(args)
    skip = done_ids(out, args.model)
    todo = [it for it in items if it[0] not in skip]
    print(f"{args.set}/{args.model}: {len(items)} รายการ · ทำแล้ว {len(items) - len(todo)} · จะส่ง {len(todo)} -> {out}",
          flush=True)
    lock, n_done, n_err = threading.Lock(), 0, 0
    with open(out, "a") as fh, ThreadPoolExecutor(CONCURRENCY) as pool:
        # คิวของ pool เป็น FIFO: คำขอเริ่มตามลำดับ ORDER และวิ่งพร้อมกันไม่เกิน 4
        futs = {pool.submit(predict, args.base_url.rstrip("/"), key, path): (i, truth) for i, path, truth in todo}
        for f in as_completed(futs):
            i, truth = futs[f]
            rec = {"tag": args.tag, "id": i, "model": args.model, **f.result()}
            if truth is not None:
                rec["truth"] = truth
            rec = {k: rec[k] for k in ("tag", "id", "model", "request_id", "x_upstream", "t_send", "t_recv",
                                       "status", "raw", "answer", "truth", "error") if k in rec}
            with lock:
                fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
                fh.flush()
                n_done += 1
                n_err += rec["error"] is not None
            if n_done % 20 == 0 or n_done == len(todo):
                print(f"  {n_done}/{len(todo)} · error {n_err}", flush=True)
    if args.set == "val":
        summarize(out)


if __name__ == "__main__":
    main()
