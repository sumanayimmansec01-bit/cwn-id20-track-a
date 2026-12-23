#!/usr/bin/env bash
# start.sh c1|c2|c3 baseline|trained · เปิดชุด serving แล้วรอพร้อม · log เดียวต่อเนื่อง
set -Eeuo pipefail
[[ ${1:-} =~ ^(c[123]|gpu1)$ && ${2:-} =~ ^(baseline|trained)$ ]] || { echo "usage: $0 c1|c2|c3|gpu1 baseline|trained" >&2; exit 2; }
D=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd); HW=${HW:-/root/hw}; R=$HW/results; mkdir -p "$R/serving" "$HW/run"
W=$R/train/weights/$([[ $2 == baseline ]] && echo baseline.pt || echo best.pt); [[ -r $W ]] || { echo "ไม่พบ $W" >&2; exit 1; }
set -a; . "$HW/secrets/api_key.env"; set +a; export API_KEY=$AI_API_KEY MODEL_PATH=$W
read -r IMGSZ CONF_THRESHOLD < <(python3 -c "import json;c=json.load(open('$R/train/train-config.json'));print(c['image_size'],c['conf_threshold'])"); export IMGSZ CONF_THRESHOLD
[[ $1 == gpu1 ]] || bash "$D/stop.sh"
case $1 in
  c1) P="8101"; C=nginx_c1.conf; export MAX_BATCH=1 ;;
  c2) P="8101"; C=nginx_c2.conf; export MAX_BATCH=${MB:-16} ;;
  c3) P="8101 8102 8103 8104 8201 8202 8203 8204"; C=nginx.conf; export MAX_BATCH=${MB:-16} ;;
  gpu1) P="8201 8202 8203 8204"; C=; export MAX_BATCH=${MB:-16} ;;   # เปิดกลุ่ม GPU 1 กลับหลัง Failover
esac
cd "$D"
for p in $P; do
  CUDA_VISIBLE_DEVICES=$(( p >= 8200 )) SERVER_ID=$p setsid nohup python3 -m uvicorn server:app --host 127.0.0.1 --port "$p" \
    --backlog 4096 --no-access-log --log-level warning >> "$HW/run/server.log" 2>&1 < /dev/null &
  echo $! > "$HW/run/$p.pid"
done
for p in $P; do
  for i in $(seq 180); do curl -fsS -m 2 "http://127.0.0.1:$p/health" >/dev/null 2>&1 && break
    kill -0 "$(cat "$HW/run/$p.pid")" 2>/dev/null && (( i < 180 )) || { echo "พอร์ต $p ไม่พร้อม" >&2; tail -20 "$HW/run/server.log" >&2; exit 1; }; sleep 1; done
done
[[ -n $C ]] || { echo "เปิดกลุ่ม GPU 1 กลับแล้ว"; exit 0; }
cp "$D/$C" "$R/serving/$C"
nginx -t -q -c "$R/serving/$C"
nginx -c "$R/serving/$C"
curl -fsS --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:8080/lb/health >/dev/null
echo "พร้อม $1 $2 · conf $CONF_THRESHOLD · imgsz $IMGSZ · $P"
