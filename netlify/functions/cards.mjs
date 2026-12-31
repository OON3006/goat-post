// ตู้จดหมายของ Goat Post: เก็บการ์ดใน Netlify Blobs (ใช้ได้เลย ไม่ต้องตั้งค่า)
import { getStore } from '@netlify/blobs';

const FIELDS = { from: 30, to: 30, fromKey: 40, toKey: 40, d: 60000 };
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const box = (kind, who) => `${kind}/${Buffer.from(who).toString('base64url')}/`;

function okCard(c) {
  return c && typeof c === 'object' && /^[a-z2-7]{18}$/.test(c.id)
    && Object.entries(FIELDS).every(([k, max]) => typeof c[k] === 'string' && c[k].length > 0 && c[k].length <= max);
}

export default async (req) => {
  const store = getStore({ name: 'cards', consistency: 'strong' });

  // อ่าน: ต้องรู้ชื่อเล่น ไม่มีทางขอรายชื่อทั้งหมด
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams, kind = q.get('box'), who = q.get('who') || '';
    if (!['in', 'out'].includes(kind) || !who || who.length > 40) return reply({ error: 'bad request' }, 400);
    const { blobs } = await store.list({ prefix: box(kind, who) });
    const cards = [];
    for (let i = 0; i < blobs.length; i += 25) {
      cards.push(...await Promise.all(blobs.slice(i, i + 25).map((b) => store.get(b.key, { type: 'json' }))));
    }
    return reply({ cards: cards.filter(Boolean) });
  }

  // ส่ง: เพิ่มใบใหม่ได้อย่างเดียว ใบเดิมไม่ถูกเขียนทับ
  if (req.method === 'POST') {
    const text = await req.text();
    if (text.length > 700000) return reply({ error: 'too large' }, 413);
    let cards;
    try { cards = JSON.parse(text).cards; } catch { return reply({ error: 'bad json' }, 400); }
    if (!Array.isArray(cards) || !cards.length || cards.length > 10 || !cards.every(okCard)) return reply({ error: 'bad card' }, 400);
    const at = Date.now();
    await Promise.all(cards.flatMap((c) => {
      const row = { id: c.id, at };
      for (const k of Object.keys(FIELDS)) row[k] = c[k];
      return [box('in', c.toKey), box('out', c.fromKey)].map((p) => store.setJSON(p + c.id, row, { onlyIfNew: true }));
    }));
    return reply({ ok: true });
  }
  return reply({ error: 'method not allowed' }, 405);
};

export const config = {
  path: '/api/cards',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
