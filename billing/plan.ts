import type { VercelRequest, VercelResponse } from '@vercel/node';
import { controlPlane } from '../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const org = (req.query.org as string) || '';
  if (!org) return res.status(400).json({ error: 'org required' });

  const q = `
    select o.id, o.slug, o.plan,
           coalesce(s.status, 'inactive') as status
      from organizations o
      left join subscriptions s on s.org_id = o.id
     where o.slug = $1
     limit 1
  `;
  try {
    const { rows } = await controlPlane().query(q, [org]);
    if (!rows.length) return res.status(404).json({ error: 'not found' });
    const r = rows[0];
    return res.status(200).json({ org_id: r.id, org_slug: r.slug, plan: r.plan, status: r.status });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'db error' });
  }
}
