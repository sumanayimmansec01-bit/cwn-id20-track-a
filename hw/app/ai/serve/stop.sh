#!/usr/bin/env bash
# stop.sh        ปิด NGINX และทุก process
# stop.sh gpu1   ปิดเฉพาะกลุ่ม GPU 1 (พอร์ต 82xx) สำหรับ Failover
set -u
HW=${HW:-/root/hw}
if [[ ${1:-} == gpu1 ]]; then G="$HW/run/82*.pid"; else
  [[ -s /run/nginx.pid ]] && kill -QUIT "$(cat /run/nginx.pid)" 2>/dev/null
  for i in $(seq 20); do [[ -s /run/nginx.pid ]] || break; sleep 0.5; done; G="$HW/run/8*.pid"; fi
L=(); for f in $G; do [[ -s $f ]] && L+=("$(cat "$f")") && rm -f "$f"; done
(( ${#L[@]} )) || exit 0
kill -9 "${L[@]}" 2>/dev/null
[[ ${1:-} == gpu1 ]] || for i in $(seq 30); do kill -0 "${L[@]}" 2>/dev/null || break; sleep 0.5; done
exit 0
