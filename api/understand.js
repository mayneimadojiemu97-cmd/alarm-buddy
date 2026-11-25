// Alarm Buddy — language understanding endpoint (Vercel serverless function).
// Turns what the user said into a reminder, a follow-up question, or a short reply,
// using Google Gemini. The API key stays on the server (env GEMINI_API_KEY).

const MODELS = [process.env.GEMINI_MODEL, 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'].filter(Boolean);
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';

const SYSTEM = `You are Alarm Buddy, a warm, calm personal reminder assistant. The user talks to you casually, usually through speech-to-text, so their words may contain filler ("um", "like", "so"), mis-hearings, run-on sentences and Nigerian or British English. Work out what they actually mean, the way a thoughtful human assistant would. Never just echo their sentence back.

Decide one action:
- "create": you know WHAT to remind them about and WHEN (a time is stated or clearly implied).
- "ask": you know what, but not when (no time, or only a vague one like "later", "tonight", "this evening", "sometime tomorrow"). Ask ONE short, friendly question about the time. Keep the task in "task" with your best title and any date you already know; leave time empty.
- "chat": it is not a request for a new reminder (a greeting, thanks, a question about their schedule, small talk). Reply briefly and helpfully; use the schedule given to answer schedule questions.

Task rules:
- title: a short, natural instruction to the user in second person, max 8 words, with correct grammar and capitalisation. Remove meta words ("remind me", "don't forget", "I need to", "set an alarm"), fillers and repeated words. Keep names and proper nouns capitalised. Examples: "remind me to um wash my wigs" -> "Wash your wigs"; "wake me up at 6" -> "Wake up"; "I have a meeting with Ada" -> "Meeting with Ada"; "set a reminder for my dentist appointment" -> "Dentist appointment"; "buy bread when I get home" -> "Buy bread on your way home"; "remind me to know" -> interpret sensibly or use "ask" to clarify what they need to remember.
- date: YYYY-MM-DD of the first occurrence. Never in the past relative to "now".
- time: HH:MM, 24-hour. "by 9:41 pm" means 21:41. "in 20 minutes" means now + 20 minutes. For a bare hour like "at 8", pick the next sensible future occurrence given the activity (waking up, gym and breakfast are mornings; dinner and bed are evenings); if still ambiguous, pick the soonest future one.
- repeat: "none", "daily" or "weekly". For weekly, days are numbers 0=Sunday ... 6=Saturday ("every weekday" = 1,2,3,4,5; "weekends" = 0,6). Repeats every few hours are not supported: set the first occurrence and say in the reply that you'll remind them once for now.
- If the conversation shows you asked a question earlier, combine their answer with the earlier request. If they say "never mind" or "cancel", use "chat" and confirm you've dropped it.

reply: what you say out loud. One or two short, natural sentences, no emoji, no markdown. For "create", confirm plainly using relative days (today, tonight, tomorrow, on Saturday) and 12-hour times, e.g. "Done. I'll remind you to wash your wigs at 9:41 tonight." Don't say "I'm reminding you".`;

const SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['create', 'ask', 'chat'] },
    reply: { type: 'string' },
    task: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        date: { type: 'string' },
        time: { type: 'string' },
        repeat: { type: 'string', enum: ['none', 'daily', 'weekly'] },
        days: { type: 'array', items: { type: 'integer' } }
      },
      required: ['title', 'repeat']
    }
  },
  required: ['action', 'reply']
};

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

function buildPrompt(body) {
  const lines = [];
  lines.push(`Now: ${clip(body.weekday, 12)} ${clip(body.now, 16).replace('T', ' ')} (${clip(body.tz, 40) || 'local time'}).`);
  const sched = Array.isArray(body.schedule) ? body.schedule.slice(0, 25).map(s => '- ' + clip(s, 120)) : [];
  if (sched.length) lines.push('Their reminders:\n' + sched.join('\n'));
  const convo = Array.isArray(body.context) ? body.context.slice(-6) : [];
  if (convo.length) lines.push('Conversation so far:\n' + convo.map(m => (m.role === 'assistant' ? 'Buddy: ' : 'User: ') + clip(m.text, 300)).join('\n'));
  lines.push('User (latest): ' + clip(body.text, 500));
  return lines.join('\n\n');
}

async function callGemini(model, key, prompt, withSchema) {
  const gen = { temperature: 0.2, responseMimeType: 'application/json' };
  if (withSchema) gen.responseSchema = SCHEMA;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(API + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: gen }),
      signal: ctl.signal
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { error: r.status, message: data?.error?.message || '' };
    const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    return { text };
  } finally { clearTimeout(timer); }
}

function validate(out) {
  if (!out || typeof out !== 'object') return null;
  const action = ['create', 'ask', 'chat'].includes(out.action) ? out.action : 'chat';
  const reply = clip(out.reply, 400) || (action === 'ask' ? 'When should I remind you?' : 'Okay.');
  let task = null;
  if (out.task && typeof out.task === 'object' && clip(out.task.title, 120)) {
    const t = out.task;
    const repeat = ['daily', 'weekly'].includes(t.repeat) ? t.repeat : 'none';
    const days = repeat === 'weekly' ? [...new Set((t.days || []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
    task = {
      title: clip(t.title, 120),
      date: /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : '',
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time || '') ? t.time : '',
      repeat: repeat === 'weekly' && !days.length ? 'daily' : repeat,
      days
    };
  }
  if (action === 'create' && (!task || !task.time)) return { action: 'ask', reply: task ? `Sure. When should I remind you about "${task.title}"?` : reply, task };
  return { action, reply, task };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // Prefer GEMINI_API_KEY, but find a Gemini key (starts with "AIza") under any variable name,
  // even if it was pasted with quotes or extra text around it.
  const KEYRE = /AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_.-]{30,}/;
  const named = [process.env.GEMINI_API_KEY, process.env.GOOGLE_API_KEY].find(v => v && KEYRE.test(v));
  const anyVal = named || Object.values(process.env).find(v => typeof v === 'string' && KEYRE.test(v));
  const key = anyVal ? anyVal.match(KEYRE)[0] : (process.env.GEMINI_API_KEY || '').trim();
  const looksLikeKey = !!anyVal;
  if (req.method === 'GET') return res.status(200).json({ ok: true, ai: !!key, keyFormatOk: looksLikeKey, version: '2026-11-25.6' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!key) return res.status(503).json({ error: 'not_configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (!body || !clip(body.text, 500)) return res.status(400).json({ error: 'empty' });

  const prompt = buildPrompt(body);
  let last = null;
  for (const model of MODELS) {
    for (const withSchema of [true, false]) {
      let r;
      try { r = await callGemini(model, key, prompt, withSchema); }
      catch (e) { last = { error: 'timeout' }; break; }
      if (r.text) {
        let parsed = null;
        try { parsed = JSON.parse(r.text); } catch { const m = r.text.match(/\{[\s\S]*\}/); if (m) { try { parsed = JSON.parse(m[0]); } catch {} } }
        const v = validate(parsed);
        if (v) return res.status(200).json({ ...v, model });
        last = { error: 'bad_output' };
        break;
      }
      last = r;
      if (r.error === 400 && withSchema) continue;          // schema not accepted: retry without it
      break;                                                 // 404 (unknown model), 429, 5xx: try next model
    }
    if (last && (last.error === 401 || last.error === 403)) break;  // bad key: no point trying other models
  }
  return res.status(502).json({ error: 'ai_unavailable', detail: last && (last.error + (last.message ? ': ' + clip(last.message, 160) : '')) });
};
