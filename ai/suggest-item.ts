import type { VercelRequest, VercelResponse } from '@vercel/node';

async function getAvgPrice(country: string, cat: string) {
  const map: any = { OM: { main: 2.800, drink: 1.000, dessert: 1.500, side: 0.800 } };
  return map[country]?.[cat] ?? 2.500;
}

async function generateCopyWithOpenAI({ hint, lang, imageUrl }: { hint?: string; lang: 'ar'|'en'; imageUrl?: string }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const sys = lang === 'ar'
    ? 'اكتب اسمًا جذابًا جدًا لطبق طعام ووصفًا موجزًا (سطرين) بالعربية.'
    : 'Write a catchy dish name and a concise two-line description in English.';

  const messages: any[] = [{ role: 'system', content: sys }];
  const content: any[] = [];
  if (hint) content.push({ type: 'text', text: hint });
  if (imageUrl) content.push({ type: 'input_image', image_url: imageUrl });
  if (content.length) messages.push({ role: 'user', content });

  const r = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-4o-mini', messages, temperature: 0.7 })
  });
  if (!r.ok) {
    const text = await r.text();
    throw new Error(`OpenAI error ${r.status}: ${text}`);
  }
  const j: any = await r.json();
  const text: string = j?.output_text || j?.choices?.[0]?.message?.content?.map?.((p:any)=>p.text).join(' ') || '';
  const lines = text.split('\n').map((s:string)=>s.trim()).filter(Boolean);
  const title = lines[0] || (lang === 'ar' ? 'طبق مقترح' : 'Suggested Dish');
  const description = lines.slice(1).join(' ') || (lang === 'ar' ? 'وصف جذاب موجز يعتمد على نوع الطبق.' : 'A concise, appealing description based on the dish.');
  return { title, description };
}

async function generateCopyFallback({ hint, lang }: { hint?: string; lang: 'ar'|'en' }) {
  const title = lang === 'ar' ? 'طبق مقترح' : 'Suggested Dish';
  const description = lang === 'ar'
    ? 'وصف جذاب موجز يعتمد على نوع الطبق.'
    : 'A concise, appealing description based on the dish.';
  return { title, description };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const { country_code = 'OM', category = 'main', base_lang = 'ar', hint, imageUrl } = body;

  try {
    const avg = await getAvgPrice(country_code, category);
    let copy = await generateCopyWithOpenAI({ hint, lang: base_lang, imageUrl });
    if (!copy) copy = await generateCopyFallback({ hint, lang: base_lang });
    return res.status(200).json({ suggested_price: +avg.toFixed(3), ...copy });
  } catch (e: any) {
    const avg = await getAvgPrice(country_code, category);
    const fallback = await generateCopyFallback({ hint, lang: base_lang });
    return res.status(200).json({ suggested_price: +avg.toFixed(3), ...fallback, openai_error: e?.message });
  }
}
