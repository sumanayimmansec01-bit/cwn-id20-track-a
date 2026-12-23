import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';

const port = Number(process.env.PORT || 8000);
const delayMs = Math.max(0, Number(process.env.MOCK_DELAY_MS || 0));

function itemName(req) {
  const value = req.headers['x-item-name'] || '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// ชื่อไฟล์ขึ้นต้นด้วย a<cola>_f<fanta>_s<sprite> (มีข้อความต่อท้ายได้) · แบบอื่น = a8_f8_s8
function countsFrom(name) {
  const base = name.split(/[\\/]/).pop();
  const match = base.match(/^a(\d+)_f(\d+)_s(\d+)/i);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [8, 8, 8];
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, { status: 'ok' });
  }

  if (req.method !== 'POST' || req.url !== '/v1/predict') {
    return sendJson(res, 404, { error: 'not found' });
  }

  // Consume the image body so keep-alive connections remain usable.
  req.resume();
  const name = itemName(req);
  const attempt = Number(req.headers['x-attempt'] || 1);

  setTimeout(() => {
    if (name.toLowerCase().includes('poison') ||
        (name.toLowerCase().includes('fail2') && attempt <= 2)) {
      return sendJson(res, 500, { error: 'simulated failure' });
    }

    const classes = ['coca-cola', 'fanta', 'sprite'];
    const boxes = countsFrom(name).flatMap((count, index) =>
      Array.from({ length: count }, (_, boxIndex) => ({
        cls: classes[index],
        conf: Number((0.5 + randomInt(0, 451) / 1000).toFixed(3)),
        xyxy: [12 + boxIndex * 3, 40, 118 + boxIndex * 3, 96],
      }))
    );

    sendJson(res, 200, { boxes, conf_threshold: 0.25, imgsz: 960 });
  }, delayMs);
});

server.listen(port, '0.0.0.0', () => {
  console.log(`mock-ai listening on ${port}`);
});
