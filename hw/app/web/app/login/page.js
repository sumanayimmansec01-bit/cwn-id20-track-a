'use client';
import { useState } from 'react';
import { errorText } from '../../components/api';

export default function LoginPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.get('username'), password: form.get('password') }),
      });
      if (!res.ok) {
        setError(res.status === 401 ? 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' : await errorText(res));
        return;
      }
      window.location.href = '/'; // หน้าแรกพาไปหน้าของบทบาท
    } catch (err) {
      setError(`เชื่อมต่อไม่ได้: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card narrow">
      <h1>เข้าสู่ระบบ</h1>
      <form onSubmit={onSubmit} className="stack">
        <label>ชื่อผู้ใช้
          <input name="username" data-testid="login-username" autoComplete="username" required />
        </label>
        <label>รหัสผ่าน
          <input name="password" type="password" data-testid="login-password" autoComplete="current-password" required />
        </label>
        <button type="submit" className="btn" data-testid="login-submit" disabled={busy}>
          {busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
        </button>
        {error && <p className="error" data-testid="login-error" role="alert">{error}</p>}
      </form>
    </section>
  );
}
