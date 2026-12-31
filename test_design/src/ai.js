import { db } from './db.js';

export async function generateMarketingPlan({ platform = 'Facebook', language = 'Burmese + English', goal = 'Increase weekly sales' }) {
  if (!navigator.onLine) {
    throw new Error('AI Marketing Studio requires an internet connection. Your POS & Inventory continue working offline.');
  }

  const provider = await db.getSetting('aiProvider', 'gemini');
  const apiKey = await db.getSetting('aiApiKey', '');
  const shopName = await db.getSetting('shopName', 'My Shop');

  if (!apiKey || !apiKey.trim()) {
    throw new Error('Please add your AI API Key in "Backup & API Keys" settings first.');
  }

  const analytics = await db.getSalesAnalytics(30);
  const prompt = `You are a practical Digital Marketing Strategist for a small retail shop named "${shopName}".
Analyze the shop's real local POS data from the last 30 days and create an actionable 7-day digital marketing & content plan.

Sales Data Summary:
- Total Orders: ${analytics.orderCount}
- Total Revenue: ${analytics.totalRevenue.toLocaleString()} MMK
- Top Sellers: ${analytics.topSellers.length ? analytics.topSellers.map(t => `${t.name} (${t.qty} sold)`).join(', ') : 'No sales recorded yet (suggest launch promo)'}
- Slow-Moving Stock: ${analytics.slowMovers.length ? analytics.slowMovers.map(s => `${s.name} (${s.stock} in stock, ${s.sold} sold)`).join(', ') : 'None'}

Target Platform: ${platform}
Goal: ${goal}
Output Language: ${language}

Provide:
1. Quick Sales Insight (2-3 bullet points)
2. 3 Campaign Ideas (including bundle ideas for slow-moving stock)
3. A 7-Day Content Calendar (Day, Post Format, Hook, Caption/CTA).
Keep it concise, practical for a small shop owner, and formatted in clean markdown.`;

  let text = '';

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Gemini API request failed');
    text = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
  } else if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey.trim()}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }]
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'OpenAI API request failed');
    text = data.choices?.[0]?.message?.content || 'No response generated.';
  } else if (provider === 'claude') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Claude API request failed');
    text = data.content?.[0]?.text || 'No response generated.';
  }

  const plan = {
    title: `${platform} · ${goal}`,
    platform,
    provider,
    content: text,
    createdAt: new Date().toISOString()
  };
  await db.add('aiPlans', plan);
  return plan;
}
