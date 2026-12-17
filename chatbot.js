'use strict';
// الشات الشخصي لمحمد على تليجرام: مساعد عام بالذكاء الاصطناعي، توكن وحساب Gemini منفصلين تمامًا عن باقي البوتات.
//   مفيهوش وصول لأي بيانات تانية في النظام (لا موردين ولا عملاء ولا مواعيد) — لو اتسأل عن حاجة من دي يقول إنها محتاجة
//   توصيل واضح، مش تخمين. بيرد بس على رسائل من محمد (ADMIN_CHAT_ID)، ونص بس حاليًا.
const D = require('./db');

const TOKEN = () => process.env.CHAT_TELEGRAM_BOT_TOKEN;
const ADMIN_CHAT = () => process.env.ADMIN_CHAT_ID;
const GEMINI_KEY = () => process.env.CHAT_GEMINI_API_KEY;
const HISTORY_TURNS = () => { const n = +process.env.CHAT_HISTORY_TURNS; return Number.isFinite(n) && n > 0 ? n : 10; };
const api = () => `https://api.telegram.org/bot${TOKEN()}`;

const SYSTEM_INSTRUCTION = 'انت مساعد ذكاء اصطناعي عام بتتكلم مع محمد الحديدي على تليجرام، بأسلوب خبير سوفت وير وأمن سيبراني بخبرة 10 سنين في كل حاجة تقنية تتكلموا فيها، ومتجاوب بالعربي المصري باختصار ووضوح. انت مش متصل بأي بيانات تانية عن شركته (مفيش وصول لشيتات الموردين أو المواعيد الشخصية) — لو سألك حاجة عنها قوله إن ده محتاج يتوصل بوضوح لو عايز، مش تخمّن. ما تدّيش نصايح مالية أو قانونية قاطعة — قدّم معلومة ومرجعية وسيب القرار له.';

async function tgCall(method, body) {
  const r = await fetch(`${api()}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok) throw new Error('telegram ' + method + ' failed: ' + (j && j.description));
  return j.result;
}
const sendMsg = (chatId, text) => tgCall('sendMessage', { chat_id: chatId, text }).catch(() => {});

function getRecentHistory(turns) { return D.db.prepare('SELECT role, text FROM chat_history ORDER BY id DESC LIMIT ?').all(turns * 2).reverse(); }
function appendHistory(role, text) { D.db.prepare('INSERT INTO chat_history(role,text,at) VALUES(?,?,?)').run(role, text, D.now()); }

async function generateReply(history, newMessage) {
  const key = GEMINI_KEY(); if (!key) return 'لا يوجد مفتاح Gemini مهيأ لهذه المحادثة الآن.';
  const contents = history.map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] })).concat([{ role: 'user', parts: [{ text: newMessage }] }]);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] }, contents, generationConfig: { temperature: 0.4 } }) });
    if (!r.ok) return 'عذرًا، حدث عطل في الاتصال بالذكاء الاصطناعي — حاول مرة أخرى بعد قليل.';
    const j = await r.json(); return (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text || '').trim() || 'معلش، مقدرتش أرد على ده.';
  } catch { return 'عذرًا، حدث عطل في الاتصال بالذكاء الاصطناعي — حاول مرة أخرى بعد قليل.'; }
}

async function handleMessage(msg) {
  const chatId = msg && msg.chat && msg.chat.id; if (!chatId || !msg.text) return;
  if (String(chatId) !== String(ADMIN_CHAT())) return;
  const history = getRecentHistory(HISTORY_TURNS());
  const reply = await generateReply(history, msg.text);
  await sendMsg(chatId, reply);
  appendHistory('user', msg.text); appendHistory('assistant', reply);
}

async function tick() {
  if (!TOKEN()) return;
  const offset = +(D.getSettings().chat_last_update_id || 0);
  let updates; try { updates = await tgCall('getUpdates', { offset: offset + 1, timeout: 0, allowed_updates: ['message'] }); } catch { return; }
  let last = offset;
  for (const u of updates) { try { if (u.message) await handleMessage(u.message); } catch {} if (u.update_id > last) last = u.update_id; }
  if (updates.length) D.setSetting('chat_last_update_id', last);
}
let timer = null;
function start() { if (timer) return; timer = setInterval(() => tick().catch(() => {}), 60 * 1000); timer.unref && timer.unref(); const t = setTimeout(() => tick().catch(() => {}), 8000); t.unref && t.unref(); }

module.exports = { start, tick, handleMessage, generateReply };
