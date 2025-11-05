import type { VercelRequest, VercelResponse } from '@vercel/node';
import { controlPlane } from '../_lib/db.js';

function monthKeyNow() {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth()+1).padStart(2,'0');
  return `${y}-${m}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const org = body.org as string;
  const kind = (body.kind as string || '').toLowerCase(); // 'ai' | 'qr'
  const amount = Math.max(1, Math.min(1000, Number(body.amount || 1)));
  if (!org) return res.status(400).json({ error: 'org required' });
  if (!['ai','qr'].includes(kind)) return res.status(400).json({ error: 'kind must be ai or qr' });

  const monthKey = monthKeyNow();
  const client = await controlPlane().connect();
  try {
    await client.query('BEGIN');

    const o = await client.query(`
      select id, ai_quota_monthly, qr_limit_monthly from organizations where slug=$1 limit 1
    `, [org]);
    if (!o.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'org not found' });
    }
    const org_id = o.rows[0].id as string;
    const ai_limit = Number(o.rows[0].ai_quota_monthly || 0);
    qr_limit = Number(o.rows[0].qr_limit_monthly || 0)

    const u = await client.query(`
      select org_id, month_key, ai_ops_month, qr_scans_month
        from usage_counters
       where org_id = $1
       for update
    `, [org_id]);

    if (!u.rows.length) {
      await client.query(`
        insert into usage_counters(org_id, month_key, ai_ops_month, qr_scans_month)
        values ($1, $2, 0, 0)
      `, [org_id, monthKey]);
    } else {
      const currentMonth = u.rows[0].month_key as string;
      if (currentMonth !== monthKey) {
        await client.query(`
          update usage_counters set month_key=$2, ai_ops_month=0, qr_scans_month=0 where org_id=$1
        `, [org_id, monthKey]);
      }
    }

    const u2 = await client.query(`select ai_ops_month, qr_scans_month from usage_counters where org_id=$1 for update`, [org_id]);
    const ai_now = Number(u2.rows[0].ai_ops_month || 0);
    const qr_now = Number(u2.rows[0].qr_scans_month || 0);

    const limit = kind === 'ai' ? ai_limit : qr_limit;
    const used  = kind === 'ai' ? ai_now : qr_now;
    const remaining = Math.max(0, limit - used);
    const toAdd = limit > 0 ? Math.min(amount, remaining) : amount;

    if (limit > 0 && remaining <= 0) {
      await client.query('ROLLBACK');
      return res.status(429).json({ ok:false, reason:'limit_exceeded', used, limit, remaining:0 });
    }

    if (kind === 'ai') {
      await client.query(`update usage_counters set ai_ops_month = ai_ops_month + $2 where org_id=$1`, [org_id, toAdd]);
    } else {
      await client.query(`update usage_counters set qr_scans_month = qr_scans_month + $2 where org_id=$1`, [org_id, toAdd]);
    }

    await client.query('COMMIT');

    return res.status(200).json({
      ok: true,
      added: toAdd,
      limit: limit,
      used_after: (kind==='ai' ? ai_now + toAdd : qr_now + toAdd),
      remaining_after: limit>0 ? Math.max(0, limit - (kind==='ai'?ai_now+toAdd:qr_now+toAdd)) : null,
      month_key: monthKey
    });
  } catch (e:any) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ error: e?.message || 'db error' });
  } finally {
    client.release();
  }
}
