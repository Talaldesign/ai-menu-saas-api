import type { VercelRequest, VercelResponse } from '@vercel/node';
import Stripe from 'stripe';
import { fetchOrgBySlug } from '../_lib/registry.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2024-06-20' });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const { org, success_url, cancel_url } = body;
  if (!org) return res.status(400).json({ error: 'org required' });

  const price = process.env.STRIPE_PRICE_PRO_MONTHLY;
  if (!price) return res.status(500).json({ error: 'Missing STRIPE_PRICE_PRO_MONTHLY' });

  const meta = await fetchOrgBySlug(org);

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    success_url: (success_url || `https://example.com/billing?success=1`),
    cancel_url: (cancel_url || `https://example.com/billing?canceled=1`),
    metadata: { org_id: meta.id, org_slug: meta.slug }
  });

  return res.status(200).json({ url: session.url });
}
