import type { VercelRequest, VercelResponse } from '@vercel/node';
import Stripe from 'stripe';
import { controlPlane } from '../_lib/db.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2024-06-20' });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const { org, return_url } = body;
  if (!org) return res.status(400).json({ error: 'org required' });

  const q = `
    select o.id as org_id, o.slug as org_slug,
           s.stripe_customer_id as customer_id
      from organizations o
      left join subscriptions s on s.org_id = o.id
     where o.slug = $1
     limit 1
  `;
  const { rows } = await controlPlane().query(q, [org]);
  if (!rows.length) return res.status(404).json({ error: 'org not found' });
  const row = rows[0];
  const customer = row.customer_id;
  if (!customer) return res.status(400).json({ error: 'no customer for org' });

  const session = await stripe.billingPortal.sessions.create({
    customer,
    return_url: return_url || 'https://example.com/billing'
  });

  return res.status(200).json({ url: session.url });
}
