import type { VercelRequest, VercelResponse } from '@vercel/node';
import Stripe from 'stripe';
import { controlPlane } from '../_lib/db.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2024-06-20' });

async function readRawBody(req: any): Promise<Buffer> {
  return await new Promise((resolve, reject) => {
    const chunks: any[] = [];
    req.on('data', (c: any) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const sig = req.headers['stripe-signature'] as string;
  if (!sig) return res.status(400).send('Missing stripe-signature');

  let event: Stripe.Event;
  try {
    const raw = await readRawBody(req);
    event = stripe.webhooks.constructEvent(raw, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (e: any) {
    return res.status(400).send(`Webhook Error: ${e.message}`);
  }

  const cp = controlPlane();

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const s = event.data.object as Stripe.Checkout.Session;
        const org_id = s.metadata?.org_id as string | undefined;
        const customer = s.customer as string;
        const subId = s.subscription as string;
        if (org_id && customer && subId) {
          await cp.query(`
            insert into subscriptions(org_id, stripe_customer_id, stripe_subscription_id, plan, status, current_period_end)
            values ($1,$2,$3,'pro','active', to_timestamp($4))
            on conflict (org_id) do update set stripe_customer_id=$2, stripe_subscription_id=$3, plan='pro', status='active', current_period_end=to_timestamp($4)
          `, [org_id, customer, subId, Math.floor(Date.now()/1000) + 30*24*3600]);
          await cp.query(`update organizations set plan='pro' where id=$1`, [org_id]);
        }
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const status = sub.status;
        const periodEnd = sub.current_period_end;
        await cp.query(`
          update subscriptions
             set status=$1, current_period_end=to_timestamp($2)
           where stripe_subscription_id=$3
        `, [status, periodEnd, sub.id]);
        if (status !== 'active') {
          await cp.query(`
            update organizations set plan='free'
            where id in (select org_id from subscriptions where stripe_subscription_id=$1)
          `, [sub.id]);
        }
        break;
      }
    }
  } catch {}

  return res.json({ received: true });
}

export const config = { api: { bodyParser: false } } as any;
