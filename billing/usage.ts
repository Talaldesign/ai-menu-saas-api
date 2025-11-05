import type { VercelRequest, VercelResponse } from '@vercel/node';
import { controlPlane } from '../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const org = (req.query.org as string) || '';
  if (!org) return res.status(400).json({ error: 'org required' });

  const q = `
    with org_row as (
      select o.id, o.slug, o.plan, coalesce(s.status,'inactive') as status,
             o.ai_quota_monthly, o.qr_limit_monthly
        from organizations o
        left join subscriptions s on s.org_id = o.id
       where o.slug = $1
       limit 1
    )
    select
      o.id as org_id, o.slug as org_slug, o.plan, o.status,
      o.ai_quota_monthly, o.qr_limit_monthly,
      coalesce(u.ai_ops_month, 0) as ai_ops_month,
      coalesce(u.qr_scans_month, 0) as qr_scans_month,
      coalesce(u.month_key, to_char(now(), 'YYYY-MM')) as month_key
    from org_row o
    left join usage_counters u on u.org_id = o.id
  `;

  try {
    const { rows } = await controlPlane().query(q, [org]);
    if (!rows.length) return res.status(404).json({ error: 'not found' });
    const r = rows[0];
    const resp = {
      org_id: r.org_id,
      org_slug: r.org_slug,
      plan: r.plan,
      status: r.status,
      limits: {
        ai_quota_monthly: Number(r.ai_quota_monthly || 0),
        qr_limit_monthly: Number(r.qr_limit_monthly || 0)
      },
      usage: {
        ai_ops_month: Number(r.ai_ops_month || 0),
        qr_scans_month: Number(r.qr_scans_month || 0),
        month_key: r.month_key,
        reset_hint: 'Resets at the start of each calendar month (00:00).'
      }
    };
    return res.status(200).json(resp);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'db error' });
  }
}
