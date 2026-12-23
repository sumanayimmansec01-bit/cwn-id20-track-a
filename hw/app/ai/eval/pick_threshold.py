"""เลือก conf_threshold ค่าเดียวจาก Validation Set เท่านั้น แล้วบันทึกใน train-config.json

เกณฑ์: status_agreement สูงสุด · เท่ากันเลือก wape_total ต่ำสุด · เท่ากันอีกเลือกค่าที่ใกล้ 0.25
ผลทุกค่าที่ลองอยู่ใน results/train/threshold-scan.csv
"""
import argparse, csv, json, sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_eval import CLASSES, KEYS, metrics  # noqa: E402

H = Path.home()
ap = argparse.ArgumentParser()
ap.add_argument("--weights", default=H / "hw/results/train/weights/best.pt")
ap.add_argument("--val-dir", type=Path, default=H / "datasets/soda-bottles/valid")
ap.add_argument("--config", type=Path, default=H / "hw/results/train/train-config.json")
ap.add_argument("--limit", type=int, default=0)
ap.add_argument("--device", default="0")
a = ap.parse_args()
from ultralytics import YOLO  # noqa: E402

cfg = json.loads(a.config.read_text())
names = yaml.safe_load((a.val_dir.parent / "data.yaml").read_text())["names"]
imgs = sorted((a.val_dir / "images").iterdir())[: a.limit or None]
model, items = YOLO(a.weights), []
for i in range(0, len(imgs), 16):
    chunk = imgs[i:i + 16]
    for p, r in zip(chunk, model.predict([str(x) for x in chunk], imgsz=cfg["image_size"], conf=0.10,
                                         device=a.device, verbose=False)):
        t = dict.fromkeys(KEYS, 0)
        for line in (a.val_dir / "labels" / f"{p.stem}.txt").read_text().splitlines():
            if line.strip():
                t[CLASSES[names[int(line.split()[0])]]] += 1
        items.append((t, [(CLASSES[r.names[int(c)]], round(float(s), 4)) for c, s in zip(r.boxes.cls, r.boxes.conf)]))
rows = []
for k in range(10, 91):
    th = k / 100
    pairs = []
    for t, boxes in items:
        c = dict.fromkeys(KEYS, 0)
        for cls, s in boxes:
            c[cls] += s >= th
        pairs.append((c, t))
    rows.append({"conf_threshold": th, **metrics(pairs)})
best = min(rows, key=lambda r: (-r["status_agreement"], r["wape_total"], abs(r["conf_threshold"] - 0.25)))
with open(a.config.parent / "threshold-scan.csv", "w", newline="") as f:
    w = csv.DictWriter(f, rows[0]); w.writeheader(); w.writerows(rows)
cfg.update(conf_threshold=best["conf_threshold"], conf_threshold_selected_by="validation status_agreement (trained)")
a.config.write_text(json.dumps(cfg, indent=2))
print("เลือก", json.dumps(best))
