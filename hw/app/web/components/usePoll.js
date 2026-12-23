'use client';
// ดึง JSON ซ้ำทุก ms มิลลิวินาที · 401/403 → พากลับ /login
import { useEffect, useState } from 'react';

export default function usePoll(url, ms = 1000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer;
    async function load() {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res.status === 401 || res.status === 403) { window.location.href = '/login'; return; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (alive) { setData(json); setError(''); }
      } catch (e) {
        if (alive) setError(`โหลดข้อมูลไม่สำเร็จ: ${e.message}`);
      }
      if (alive) timer = setTimeout(load, ms);
    }
    load();
    return () => { alive = false; clearTimeout(timer); };
  }, [url, ms, tick]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}
