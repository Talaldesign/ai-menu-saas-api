import type { VercelRequest, VercelResponse } from '@vercel/node';
import { controlPlane } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const key = (req.query.rest as string[] || [])[0];
  if (!key) return res.status(400).json({ error: 'key required' });
  const { rows } = await controlPlane().query(
    'select org_slug, menu_slug from menu_short_index where menu_key=$1 limit 1',
    [key]
  );
  if (!rows.length) return res.status(404).json({ error: 'not found' });
  const r = rows[0];
  const url = `https://app.domain.com/p/${r.org_slug}/${r.menu_slug}`;
  res.status(302).setHeader('Location', url).end();
}
