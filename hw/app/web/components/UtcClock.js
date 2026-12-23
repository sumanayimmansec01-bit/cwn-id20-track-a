'use client';
// เดินเวลาต่อจากเวลาของเซิร์ฟเวอร์ (ชดเชยนาฬิกาเครื่องผู้ใช้ที่ไม่ตรง)
import { useEffect, useState } from 'react';

const fmt = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

export default function UtcClock({ serverMs }) {
  const [now, setNow] = useState(serverMs);
  useEffect(() => {
    const offset = serverMs - Date.now();
    const t = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(t);
  }, [serverMs]);
  return <time suppressHydrationWarning>{fmt(now)}</time>;
}
