"""Fine-tune YOLO11s on soda-bottles v4 (3 classes) and write every training artifact to ~/hw/results/train/.

On the rented GPU (after prepare.py, with `echo train > ~/hw/PHASE`):
    STUDENT_TAG=hw-20a-b03s6e python train.py
Quick check (1 epoch, 16 train + 8 val images, imgsz 320, writes to ~/hw/results/train_smoke/):
    python train.py --smoke

Outputs (all written while the run is going on):
    train-config.json  written at start, updated at the end with the real values
    train-log.csv      1 row per optimizer step: tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb
                       (train_loss = running mean of box+cls+dfl in this epoch, lr = param group 0)
    val-log.csv        1 row per epoch:          tag,ts_utc,epoch,step,val_loss,val_metric (mAP50)
    weights/baseline.pt  copy of the checkpoint saved at the end of epoch 3 (min(3, epochs) in --smoke)
    weights/best.pt      Ultralytics best.pt (highest validation fitness)
    curves.png · model-card.json   written at the end
The run stops itself before 50 minutes (measured from the start of this script).
Values come from decision.md of block B07.
"""
import argparse
import csv
import hashlib
import json
import os
import random
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
import yaml
from ultralytics import YOLO
from ultralytics.utils.torch_utils import strip_optimizer

SEED = 3075059775
TAG = os.environ.get("STUDENT_TAG", "hw-20a-b03s6e")
BASE_MODEL = "yolo11s.pt"
CONF_THRESHOLD = 0.25  # the one value used by serve and eval (DESIGN.md §5)
N_TRAIN, N_VAL = 1547, 486
# B07 decision.md. No `time=`: with it Ultralytics ignores `epochs`.
HYP = dict(imgsz=960, batch=16, epochs=35, mosaic=0.5, close_mosaic=5, hsv_h=0.01, hsv_s=0.5, hsv_v=0.4,
           fliplr=0.5, flipud=0.0, scale=0.5, translate=0.1, degrees=0.0, mixup=0.0, erasing=0.2,
           amp=True, workers=8, cache="ram")
SMOKE = dict(imgsz=320, batch=4, nbs=4, epochs=1, workers=0, cache=False)  # nbs=4: 1 optimizer step per batch
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
T0 = time.time()


def now_utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def seed_everything(seed):
    os.environ["PYTHONHASHSEED"] = str(seed)
    random.seed(seed)
    np.random.seed(seed)  # seed < 2**32
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def check_seed():
    nonce = os.environ.get("NONCE")
    if nonce and int(hashlib.sha256(nonce.encode()).hexdigest()[:8], 16) != SEED:
        raise SystemExit(f"NONCE does not give SEED {SEED}")


def images(folder):
    return sorted(p for p in folder.iterdir() if p.suffix.lower() in IMG_EXT)


def make_data_yaml(data_dir, run_dir, smoke):
    """Ultralytics data file with absolute paths: train/ and valid/ only (prepare.py deletes test/)."""
    names = yaml.safe_load((data_dir / "data.yaml").read_text())["names"]
    root = data_dir
    if smoke:  # small subset through symlinks
        root = run_dir / "smoke_data"
        shutil.rmtree(root, ignore_errors=True)
        for split, n in (("train", 16), ("valid", 8)):
            for sub in ("images", "labels"):
                (root / split / sub).mkdir(parents=True)
            for img in images(data_dir / split / "images")[:n]:
                (root / split / "images" / img.name).symlink_to(img)
                lbl = data_dir / split / "labels" / (img.stem + ".txt")
                if lbl.exists():
                    (root / split / "labels" / lbl.name).symlink_to(lbl)
    else:
        counts = (len(images(data_dir / "train" / "images")), len(images(data_dir / "valid" / "images")))
        if counts != (N_TRAIN, N_VAL):
            raise SystemExit(f"expected train/valid = {N_TRAIN}/{N_VAL} images, found {counts[0]}/{counts[1]}")
    out = run_dir / "data_abs.yaml"
    out.write_text(yaml.safe_dump({"path": str(root), "train": "train/images", "val": "valid/images",
                                   "names": names}, sort_keys=False))
    return out


def loss_sum(t):
    if t is None:
        return float("nan")
    return float(sum(float(v) for v in t.values())) if isinstance(t, dict) else float(torch.as_tensor(t).sum())


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


class Recorder:
    """Ultralytics callbacks: write the logs while training, copy baseline.pt, stop on the time budget."""

    def __init__(self, out, budget_s, baseline_epoch):
        self.out, self.budget_s, self.baseline_epoch = out, budget_s, baseline_epoch
        self.train_f = open(out / "train-log.csv", "w", newline="")
        self.val_f = open(out / "val-log.csv", "w", newline="")
        self.train_w, self.val_w = csv.writer(self.train_f), csv.writer(self.val_f)
        self.train_w.writerow(["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"])
        self.val_w.writerow(["tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"])
        self.train_f.flush(), self.val_f.flush()
        self.step, self.epochs_done = 0, 0
        self.best_fitness, self.best_epoch = None, None
        self.epoch_start, self.in_epoch = time.time(), False
        self.stopped_by_time = False
        self.lr0 = self.optimizer = None

    def attach(self, model):
        for event in ("on_train_start", "on_train_epoch_start", "on_train_batch_end",
                      "on_model_save", "on_fit_epoch_end"):
            model.add_callback(event, getattr(self, event))

    def on_train_start(self, trainer):
        # 1 row per optimizer step: wrap the trainer's step (with batch 16 Ultralytics accumulates 4 batches per step)
        step = trainer.optimizer_step

        def logged_step():
            step()
            self.log_step(trainer)

        trainer.optimizer_step = logged_step
        self.optimizer = type(trainer.optimizer).__name__
        self.lr0 = trainer.optimizer.param_groups[0].get("initial_lr", trainer.optimizer.param_groups[0]["lr"])

    def log_step(self, trainer):
        self.step += 1
        mem = torch.cuda.memory_reserved() / 2**20 if torch.cuda.is_available() else 0.0
        self.train_w.writerow([TAG, now_utc(), self.step, trainer.epoch + 1, f"{loss_sum(trainer.tloss):.5f}",
                               f"{trainer.optimizer.param_groups[0]['lr']:.8f}", f"{mem:.0f}"])
        self.train_f.flush()

    def on_train_epoch_start(self, trainer):
        self.epoch_start, self.in_epoch = time.time(), True

    def on_train_batch_end(self, trainer):
        # hard stop; Ultralytics 8.4 leaves the batch loop when trainer.stop is set here, then validates,
        # saves and runs final_eval. The epoch-end check below normally stops the run before this.
        if not trainer.stop and time.time() - T0 > self.budget_s:
            trainer.stop = self.stopped_by_time = True
            print(f"[train] time budget reached in epoch {trainer.epoch + 1}, stopping", flush=True)

    def on_model_save(self, trainer):
        # last.pt now holds the checkpoint of the epoch that just ended
        if trainer.epoch + 1 == self.baseline_epoch:
            dst = self.out / "weights" / "baseline.pt"
            shutil.copy2(trainer.last, dst)
            strip_optimizer(dst)  # same format as best.pt (EMA weights, no optimizer)
            print(f"[train] baseline.pt <- {trainer.last} (end of epoch {self.baseline_epoch})", flush=True)

    def on_fit_epoch_end(self, trainer):
        if not self.in_epoch:  # Ultralytics calls this again from final_eval (with epoch + 1): no row
            return
        self.in_epoch = False
        epoch = self.epochs_done = trainer.epoch + 1
        m = trainer.metrics
        val_loss = sum(float(v) for k, v in m.items() if k.startswith("val/"))
        self.val_w.writerow([TAG, now_utc(), epoch, self.step, f"{val_loss:.5f}",
                             f"{float(m.get('metrics/mAP50(B)', 0.0)):.5f}"])
        self.val_f.flush()
        if trainer.fitness is not None and (self.best_fitness is None or trainer.fitness > self.best_fitness):
            self.best_fitness, self.best_epoch = float(trainer.fitness), epoch
        # stop if one more epoch (+50% margin) would pass the budget; Ultralytics breaks after this callback
        if not trainer.stop and time.time() - T0 + 1.5 * (time.time() - self.epoch_start) > self.budget_s:
            trainer.stop = self.stopped_by_time = True
            print(f"[train] stopping after epoch {epoch}: time budget", flush=True)

    def close(self):
        self.train_f.close(), self.val_f.close()


def read_csv(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def plot_curves(out):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    tr, va = read_csv(out / "train-log.csv"), read_csv(out / "val-log.csv")
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5))
    ax1.plot([int(r["step"]) for r in tr], [float(r["train_loss"]) for r in tr], lw=1, label="train loss")
    ax1.plot([int(r["step"]) for r in va], [float(r["val_loss"]) for r in va], "o-", label="val loss")
    ax1.set(xlabel="optimizer step", ylabel="loss (box + cls + dfl)", title="Loss")
    ax1.legend()
    ax2.plot([int(r["epoch"]) for r in va], [float(r["val_metric"]) for r in va], "o-", color="tab:green")
    ax2.set(xlabel="epoch", ylabel="mAP50", title="Validation mAP50", ylim=(0, 1))
    for ax in (ax1, ax2):
        ax.grid(alpha=0.3)
    fig.suptitle(f"{TAG} · {BASE_MODEL} fine-tune")
    fig.tight_layout()
    fig.savefig(out / "curves.png", dpi=120)
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--smoke", action="store_true", help="1 epoch on a tiny subset")
    ap.add_argument("--data-dir", type=Path,
                    default=Path(os.environ.get("DATA_DIR", Path.home() / "datasets/soda-bottles")))
    ap.add_argument("--out", type=Path, help="default ~/hw/results/train (train_smoke with --smoke)")
    ap.add_argument("--runs", type=Path, default=Path.home() / "hw/runs", help="Ultralytics working folder")
    ap.add_argument("--epochs", type=int, help="override B07 value (e.g. 25 if an epoch takes > 50 s)")
    ap.add_argument("--batch", type=int, help="override B07 value (e.g. 8 on OOM)")
    ap.add_argument("--budget-min", type=float, default=50.0, help="stop before this many minutes")
    ap.add_argument("--device", default=None, help="e.g. 0 or cpu (default: Ultralytics picks)")
    args = ap.parse_args()
    args.data_dir, args.runs = args.data_dir.expanduser().resolve(), args.runs.expanduser().resolve()

    check_seed()
    seed_everything(SEED)
    hyp = {**HYP, **(SMOKE if args.smoke else {})}
    if args.epochs:
        hyp["epochs"] = args.epochs
    if args.batch:
        hyp["batch"] = args.batch
    if not args.smoke and hyp["epochs"] < 10:
        raise SystemExit("the problem requires >= 10 epochs")
    baseline_epoch = min(3, hyp["epochs"])  # 3 per the problem; --smoke (1 epoch) copies epoch 1
    out = args.out or Path.home() / "hw/results" / ("train_smoke" if args.smoke else "train")
    (out / "weights").mkdir(parents=True, exist_ok=True)
    for old in ("best.pt", "baseline.pt"):  # never keep weights from an earlier run
        (out / "weights" / old).unlink(missing_ok=True)
    name = "soda_smoke" if args.smoke else "soda_yolo11s"
    run_dir = args.runs / name
    shutil.rmtree(run_dir, ignore_errors=True)  # fresh run each time, no resume
    run_dir.mkdir(parents=True)
    data_yaml = make_data_yaml(args.data_dir, run_dir, args.smoke)

    config = {"tag": TAG, "base_model": BASE_MODEL, "method": "finetune", "seed": SEED,
              "epochs": hyp["epochs"], "batch_size": hyp["batch"], "learning_rate": None,
              "image_size": hyp["imgsz"], "gpus": 1, "conf_threshold": CONF_THRESHOLD,
              "selected_checkpoint": None, "baseline_checkpoint": f"baseline.pt (end of epoch {baseline_epoch})",
              "hyperparameters": hyp, "smoke": args.smoke, "started_utc": now_utc()}
    cfg_path = out / "train-config.json"
    cfg_path.write_text(json.dumps(config, indent=2))

    rec = Recorder(out, args.budget_min * 60, baseline_epoch)
    model = YOLO(BASE_MODEL)
    rec.attach(model)
    try:
        model.train(data=str(data_yaml), seed=SEED, deterministic=True, project=str(args.runs), name=name,
                    exist_ok=True, device=args.device, plots=False, **hyp)
    finally:
        rec.close()
    train_seconds = time.time() - T0

    wdir = run_dir / "weights"  # final_eval already stripped the optimizer from best.pt / last.pt
    best = out / "weights" / "best.pt"
    shutil.copy2(wdir / "best.pt" if (wdir / "best.pt").exists() else wdir / "last.pt", best)
    baseline = out / "weights" / "baseline.pt"
    if not baseline.exists():
        print(f"[train] WARNING: run ended before epoch {baseline_epoch}, no baseline.pt", flush=True)

    plot_curves(out)
    config.update(epochs_completed=rec.epochs_done, learning_rate=rec.lr0, optimizer=rec.optimizer,
                  selected_checkpoint="best.pt", selected_by="highest Ultralytics fitness on validation "
                  "(0.1*mAP50 + 0.9*mAP50-95)", best_epoch=rec.best_epoch, stopped_by_time=rec.stopped_by_time,
                  train_seconds=round(train_seconds, 1), finished_utc=now_utc())
    cfg_path.write_text(json.dumps(config, indent=2))
    files = [{"name": p.name, "sha256": sha256(p), "bytes": p.stat().st_size} for p in (best, baseline) if p.exists()]
    card = {"tag": TAG, "base_model": BASE_MODEL, "train_seconds": round(train_seconds, 1),
            "best_epoch": rec.best_epoch, "files": files}
    (out / "model-card.json").write_text(json.dumps(card, indent=2))
    print(f"[done] {rec.epochs_done} epochs, {rec.step} steps, {train_seconds / 60:.1f} min -> {out}", flush=True)


if __name__ == "__main__":
    main()
