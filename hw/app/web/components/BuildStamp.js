// build-stamp: STUDENT_TAG · AI_MODE · commit สั้น · เวลา UTC ของเซิร์ฟเวอร์ · instance id (โหมด GPU)
import fs from 'node:fs';
import path from 'node:path';
import UtcClock from './UtcClock';

const GIT_DIRS = [process.env.GIT_DIR, '/repo/.git', path.resolve(process.cwd(), '../../.git')].filter(Boolean);

function readCommit() {
  for (const dir of GIT_DIRS) {
    try {
      const head = fs.readFileSync(path.join(dir, 'HEAD'), 'utf8').trim();
      if (!head.startsWith('ref:')) return head.slice(0, 7); // detached HEAD
      const ref = head.slice(4).trim();
      try { return fs.readFileSync(path.join(dir, ref), 'utf8').trim().slice(0, 7); } catch {}
      const packed = fs.readFileSync(path.join(dir, 'packed-refs'), 'utf8');
      const line = packed.split('\n').find((l) => l.endsWith(' ' + ref));
      if (line) return line.slice(0, 7);
    } catch {}
  }
  return 'unknown';
}

export default function BuildStamp() {
  const mode = process.env.AI_MODE || 'mock';
  const instance = process.env.VAST_CONTAINERLABEL || process.env.INSTANCE_ID || '';
  const parts = [process.env.STUDENT_TAG || 'unknown', mode, readCommit()];
  if (mode !== 'mock' && instance) parts.push(instance);
  return (
    <div className="build-stamp" data-testid="build-stamp">
      {parts.join(' · ')} · <UtcClock serverMs={Date.now()} />
    </div>
  );
}
