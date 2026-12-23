"""ทำขั้นท้ายของ train.py ต่อ เมื่อเทรนครบแล้วแต่ขั้นวาดกราฟล้ม (ไม่เทรนซ้ำ ไม่แตะไฟล์โมเดล)
อ่านค่าจริงจาก results.csv · train-log.csv · main.log แล้วเขียน curves.png · train-config.json · model-card.json"""
import csv, json, re, sys
from datetime import datetime, timezone
from pathlib import Path
import train as T
out, run, log = (Path(p) for p in sys.argv[1:4])
rows = [{k.strip(): v for k, v in r.items()} for r in csv.DictReader(open(run / "results.csv"))]
best = max(rows, key=lambda r: .1 * float(r["metrics/mAP50(B)"]) + .9 * float(r["metrics/mAP50-95(B)"]))
opt, lr = re.findall(r"(\w+)\(lr=([\d.e-]+), momentum", log.read_text(errors="ignore"))[-1]
cfg = json.loads((out / "train-config.json").read_text())
end = (run / "weights/best.pt").stat().st_mtime
secs = round(end - datetime.fromisoformat(cfg["started_utc"].replace("Z", "+00:00")).timestamp(), 1)
T.plot_curves(out)
cfg.update(epochs_completed=len(rows), learning_rate=float(lr), optimizer=opt, selected_checkpoint="best.pt",
           selected_by="highest Ultralytics fitness on validation (0.1*mAP50 + 0.9*mAP50-95)", best_epoch=int(best["epoch"]),
           stopped_by_time=False, train_seconds=secs, finished_utc=datetime.fromtimestamp(end, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"))
(out / "train-config.json").write_text(json.dumps(cfg, indent=2))
files = [{"name": p.name, "sha256": T.sha256(p), "bytes": p.stat().st_size} for p in (out / "weights/best.pt", out / "weights/baseline.pt")]
(out / "model-card.json").write_text(json.dumps({"tag": T.TAG, "base_model": T.BASE_MODEL, "train_seconds": secs, "best_epoch": cfg["best_epoch"], "files": files}, indent=2))
print(cfg["best_epoch"], opt, lr, secs, files)
