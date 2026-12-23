"""CoolerCheck serving · 1 process = 1 โมเดลบน 1 GPU · POST /v1/predict (body = ไบต์ภาพ)

รวมคำขอที่รออยู่ใน 1 batch ไม่เกิน MAX_BATCH โดยรอเพิ่มไม่เกิน MAX_WAIT_MS · MAX_BATCH=1 คือทีละรูป
NGINX ตรวจ API key ก่อนแล้ว process นี้ตรวจซ้ำ
"""
import asyncio, hmac, os, queue, threading, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request

E = os.environ
MODEL_PATH, KEY = E["MODEL_PATH"], E["API_KEY"]
IMGSZ, CONF = int(E.get("IMGSZ", 960)), float(E["CONF_THRESHOLD"])
MAX_BATCH, MAX_WAIT = int(E.get("MAX_BATCH", 16)), float(E.get("MAX_WAIT_MS", 5)) / 1000
FLOOR = 0.10                                    # ส่งกลับทุกกรอบที่ conf >= 0.10
jobs: "queue.Queue" = queue.Queue()
state = {"ready": False, "error": None}
decoder = ThreadPoolExecutor(int(E.get("DECODE_THREADS", 4)))


def finish(fut, value, exc):
    if not fut.done():
        fut.set_exception(exc) if exc else fut.set_result(value)


def worker():
    try:
        import torch
        from ultralytics import YOLO
        dev = "cuda:0" if torch.cuda.is_available() else "cpu"
        kw = dict(imgsz=IMGSZ, conf=FLOOR, device=dev, half=dev != "cpu", verbose=False)
        model = YOLO(MODEL_PATH)
        dummy = np.zeros((IMGSZ, IMGSZ, 3), np.uint8)
        for n in sorted({1, 2, 4, 8, MAX_BATCH}):
            if n <= MAX_BATCH:
                model.predict([dummy] * n, **kw)
        state["ready"] = True
    except Exception as e:
        state["error"] = f"{type(e).__name__}: {e}"
        return
    while True:
        batch = [jobs.get()]
        end = time.perf_counter() + MAX_WAIT
        while len(batch) < MAX_BATCH:
            try:
                left = end - time.perf_counter()
                batch.append(jobs.get(timeout=left) if left > 0 else jobs.get_nowait())
            except queue.Empty:
                break
        try:
            outs = []
            for r in model.predict([b[0] for b in batch], **kw):
                d = r.boxes.data.cpu().numpy()  # x1 y1 x2 y2 conf cls ในพิกัดภาพต้นฉบับ
                outs.append({"boxes": [{"cls": r.names[int(b[5])], "conf": round(float(b[4]), 4),
                                        "xyxy": [round(float(v), 1) for v in b[:4]]} for b in d
                                       if round(float(b[4]), 4) >= FLOOR],
                             "conf_threshold": CONF, "imgsz": IMGSZ})
            for (_, loop, fut), o in zip(batch, outs):
                loop.call_soon_threadsafe(finish, fut, o, None)
        except Exception as e:
            for _, loop, fut in batch:
                loop.call_soon_threadsafe(finish, fut, None, e)


@asynccontextmanager
async def lifespan(_):
    threading.Thread(target=worker, daemon=True).start()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, openapi_url=None)


@app.get("/health")
def health():
    if state["error"]:
        raise HTTPException(500, state["error"])
    if not state["ready"]:
        raise HTTPException(503, "loading")
    return {"status": "ok"}


@app.post("/v1/predict")
async def predict(req: Request):
    if not hmac.compare_digest(req.headers.get("authorization", ""), f"Bearer {KEY}"):
        raise HTTPException(401, "unauthorized")
    data, loop = await req.body(), asyncio.get_running_loop()
    img = await loop.run_in_executor(decoder, lambda: cv2.imdecode(np.frombuffer(data, np.uint8), 1) if data else None)
    if img is None:
        raise HTTPException(400, "อ่านภาพไม่ได้")
    fut = loop.create_future()
    jobs.put((img, loop, fut))
    return await fut
