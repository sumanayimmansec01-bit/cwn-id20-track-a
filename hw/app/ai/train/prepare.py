"""CoolerCheck · M1: soda-bottles v4 -> train 1547 / valid 486 + split.json + DATA-CARD.md

    ROBOFLOW_API_KEY=... python prepare.py            # ดาวน์โหลด (key อ่านจาก env ไม่พิมพ์)
    python prepare.py --local <โฟลเดอร์ที่มี train/ valid/ data.yaml>   # ใช้ตอนซ้อม

split `test` ไม่ถูกแตกไฟล์: ข้ามตั้งแต่อ่านรายชื่อใน zip จึงไม่มีบนดิสก์
"""
import argparse, hashlib, io, json, os, shutil, sys, urllib.request, zipfile
from collections import Counter
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "eval"))
from run_eval import CLASSES, KEYS, compute_status  # noqa: E402

API = "https://api.roboflow.com/roboflow-100/soda-bottles/4/yolov8?api_key="
NEED = {"train": 1547, "valid": 486}


def get(url):
    with urllib.request.urlopen(url, timeout=600) as r:
        return r.read()


def download(dst):
    key = os.environ.get("ROBOFLOW_API_KEY") or sys.exit("ต้องตั้ง ROBOFLOW_API_KEY ใน env")
    try:
        link = json.loads(get(API + key))["export"]["link"]
        blob = get(link)
    except Exception as e:                       # ข้อความของ urllib ไม่มี URL จึงไม่มี key
        sys.exit(f"ดาวน์โหลดไม่สำเร็จ: {type(e).__name__}")
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        keep = [n for n in z.namelist() if n.split("/")[0] in NEED or n == "data.yaml"]
        z.extractall(dst, keep)
    print(f"แตกไฟล์ {len(keep)} รายการ · ข้าม split test", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", type=Path, default=Path.home() / "datasets/soda-bottles")
    ap.add_argument("--out", type=Path, default=Path.home() / "hw/results/train")
    ap.add_argument("--local", type=Path)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    root = a.local or a.data_dir
    if not a.local and not (root / "train").is_dir():
        root.mkdir(parents=True, exist_ok=True)
        download(root)
    if (root / "test").exists():
        sys.exit("พบโฟลเดอร์ test ที่ห้ามใช้ หยุดทำงาน")
    names = yaml.safe_load((root / "data.yaml").read_text())["names"]
    split, stat = {}, {}
    for s, need in NEED.items():
        imgs = sorted(p for p in (root / s / "images").iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png"))
        if len(imgs) != need:
            sys.exit(f"{s}: พบ {len(imgs)} ภาพ ต้องเป็น {need}")
        split["val" if s == "valid" else s] = [
            {"id": p.stem, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in imgs]
        boxes, status, totals = Counter(), Counter(), []
        for p in imgs:
            c = dict.fromkeys(KEYS, 0)
            f = root / s / "labels" / f"{p.stem}.txt"
            for line in f.read_text().splitlines() if f.is_file() else []:
                if line.strip():
                    c[CLASSES[names[int(line.split()[0])]]] += 1
            boxes.update(c)
            status[compute_status(c)] += 1
            totals.append(sum(c.values()))
        stat[s] = (len(imgs), boxes, status, totals)
    dup = {e["sha256"] for e in split["train"]} & {e["sha256"] for e in split["val"]}
    (a.out / "split.json").write_text(json.dumps(split, indent=1))
    row = lambda label, f: f"| {label} | {f('train')} | {f('valid')} |"
    L = ["# DATA-CARD · CoolerCheck (Roboflow 100 soda-bottles v4 · CC BY 4.0)", "",
         "split `test` ไม่ถูกแตกไฟล์และไม่ถูกใช้", "", "| เรื่อง | train | valid |", "|---|---|---|",
         row("จำนวนภาพ", lambda s: stat[s][0])]
    L += [row(f"จำนวนขวด `{k}`", lambda s, k=k: stat[s][1][k]) for k in KEYS]
    L += [row("ขวดต่อภาพ (เฉลี่ย)", lambda s: f"{sum(stat[s][3]) / stat[s][0]:.1f}"),
          row("ขวดต่อภาพ (ต่ำสุด–สูงสุด)", lambda s: f"{min(stat[s][3])}–{max(stat[s][3])}")]
    L += [row(f"สถานะตามกติกา `{k}`", lambda s, k=k: stat[s][2][k]) for k in ("OK", "WARN", "ALERT", "INVALID")]
    L += ["", f"ภาพที่ sha256 ซ้ำกันระหว่าง train กับ valid: {len(dup)} ภาพ"]
    (a.out / "DATA-CARD.md").write_text("\n".join(L) + "\n")
    print("\n".join(L[4:]))


if __name__ == "__main__":
    main()
