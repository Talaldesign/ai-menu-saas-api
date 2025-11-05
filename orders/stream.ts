import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fetchOrgBySlug } from '../_lib/registry.js';
import { getTenantPool } from '../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const org = (req.query.org as string) || '';
  let since = Number(req.query.since || 0);
  if (!org) return res.status(400).json({ error: 'org required' });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const meta = await fetchOrgBySlug(org);
  const pool = getTenantPool({
    host: meta.db_host, port: meta.db_port, db: meta.db_name,
    user: meta.db_user, password: meta.db_password, ssl: meta.db_ssl
  });

  const write = (event: string, data: any) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  write('hello', { ok: true });

  let alive = true;
  req.on('close', () => { alive = false; });

  async function tick() {
    const from = since || (Date.now() - 60_000);
    const q = `
      select id, table_code, items, total, status,
             extract(epoch from updated_at)*1000 as ts
      from orders
      where updated_at > to_timestamp($1/1000.0)
      order by updated_at asc
      limit 50
    `;
    const { rows } = await pool.query(q, [from]);
    for (const r of rows) {
      since = Math.max(since, Number(r.ts));
      write('order', r);
    }
  }

  const timer = setInterval(async () => {
    if (!alive) return clearInterval(timer);
    try { await tick(); } catch {}
  }, 2000);

  try { await tick(); } catch {}
}
