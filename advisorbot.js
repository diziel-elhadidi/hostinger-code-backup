'use strict';
// المستشار الشخصي لمحمد على تليجرام: بوت منفصل (توكنه الخاص) بيعمل حاجتين بس:
//   1) يراجع "مواعيد ومتابعات شخصية" (advisor_deadlines) كل دقيقة وينبّه لو موعد قرّب أو فات.
//   2) أي رسالة (نص / صورة / صوت) يبعثها محمد لهذا البوت، تُسجَّل سطرًا جديدًا بحالة «محتاج مراجعة» —
//      النص المسجّل هو المستخرج الحرفي بس (قراءة الصورة بالذكاء الاصطناعي أو تفريغ الصوت)، من غير أي
//      تفسير أو تلخيص أو تخمين. محمد نفسه يراجع ويغيّر الحالة والتاريخ من شاشة "مواعيد ومتابعات شخصية" في النظام.
//   ملخص أسبوعي (الأحد): يقتبس حرفيًا من سجل عروض أسعار الموردين (quotes.js/supplier_quotes) نفسه — بيانات النظام الحقيقية، بلا تلخيص من عندنا.
const D = require('./db'); const Q = require('./quotes');

const TOKEN = () => process.env.ADVISOR_TELEGRAM_BOT_TOKEN;
const ADMIN_CHAT = () => process.env.ADMIN_CHAT_ID;
const GEMINI_KEY = () => process.env.ADVISOR_GEMINI_API_KEY;
const DAYS_WARN = () => { const n = +process.env.DEADLINE_WARNING_DAYS; return Number.isFinite(n) && n > 0 ? n : 14; };
const api = () => `https://api.telegram.org/bot${TOKEN()}`;

async function tgCall(method, body) {
  const r = await fetch(`${api()}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok) throw new Error('telegram ' + method + ' failed: ' + (j && j.description));
  return j.result;
}
const notifyAdmin = (text) => ADMIN_CHAT() ? tgCall('sendMessage', { chat_id: ADMIN_CHAT(), text }).catch(() => {}) : Promise.resolve();

async function downloadFile(fileId) {
  const f = await tgCall('getFile', { file_id: fileId });
  const r = await fetch(`https://api.telegram.org/file/bot${TOKEN()}/${f.file_path}`);
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.toString('base64');
}

async function callGemini(instruction, parts) {
  const key = GEMINI_KEY(); if (!key) return null;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ system_instruction: { parts: [{ text: instruction }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature: 0 } }) });
    const j = await r.json(); return (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text || '').trim() || null;
  } catch { return null; }
}
async function readDocumentImage(base64, mime) {
  const text = await callGemini('أنت تقرأ صورة وثيقة أو إشعارًا أرسله محمد (عقد، إشعار تجديد، خطاب ضريبي...). اكتب فقط ما هو مكتوب فيها حرفيًا (الاسم، التاريخ، الرقم المرجعي، أي مبلغ). وإن وُجد تاريخ استحقاق واضح فاكتبه بصيغة YYYY-MM-DD في سطر منفصل يبدأ بـ"due_date:". وإن لم تجد تاريخًا واضحًا فاكتب "due_date: غير واضح". لا تخترع أي معلومة غير مكتوبة فعلًا.', [{ inline_data: { mime_type: mime, data: base64 } }]);
  return text || 'تعذّرت قراءة الصورة';
}
async function transcribeVoice(base64, mime) {
  const text = await callGemini('حوّل هذه الرسالة الصوتية إلى نص عربي حرفي، دون أي تلخيص أو تفسير أو إضافة.', [{ inline_data: { mime_type: mime, data: base64 } }]);
  return text || 'تعذّر تفريغ الرسالة الصوتية';
}
const extractDueDate = (text) => { const m = String(text || '').match(/due_date:\s*(\d{4}-\d{2}-\d{2})/); return m ? m[1] : null; };

function daysUntil(dateStr) { const due = new Date(dateStr); const nowD = new Date(); return Math.ceil((due - nowD) / 86400000); }

async function checkDeadlines() {
  const rows = D.db.prepare("SELECT * FROM advisor_deadlines WHERE status IN ('محتاج مراجعة','نشط') AND due_date IS NOT NULL AND due_date<>''").all();
  for (const d of rows) {
    const days = daysUntil(d.due_date);
    if (days < 0) { await notifyAdmin(`🚨 موعد فات: "${d.item_name}"${d.category ? ' (' + d.category + ')' : ''} — كان المفروض بتاريخ ${d.due_date}.`); D.update('advisor_deadlines', d.code, { status: 'تم التنبيه', notified_at: D.now() }, 'advisor-bot'); }
    else if (days <= DAYS_WARN()) { await notifyAdmin(`⏰ تذكير موعد: "${d.item_name}"${d.category ? ' (' + d.category + ')' : ''}\nتاريخ الاستحقاق: ${d.due_date} (باقي ${days} يوم)${d.notes ? '\nملاحظات: ' + d.notes : ''}`); D.update('advisor_deadlines', d.code, { status: 'تم التنبيه', notified_at: D.now() }, 'advisor-bot'); }
  }
}

// ملخص الأحد: اقتباس حرفي من ردود الموردين الفعلية في آخر 7 أيام (نفس جدول supplier_quotes الحقيقي)
async function weeklyDigest() {
  if (new Date().getUTCDay() !== 0) return;
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const rows = D.db.prepare("SELECT * FROM supplier_quotes WHERE updated_at>=? AND status<>'بانتظار الرد' ORDER BY updated_at").all(since);
  if (!rows.length) { await notifyAdmin('📋 ملخص الأسبوع: لم تُسجَّل ردود عروض أسعار من الموردين هذا الأسبوع.'); return; }
  const lines = rows.map((q) => `• ${(q.updated_at || '').slice(0, 10)} — ${q.offer} — ${q.supplier} — ${q.status}${q.price != null ? ` (${q.price} ${q.basis || ''})` : ''}${q.client_price != null ? ` → سعر العميل ${q.client_price}` : ''}`);
  await notifyAdmin(`📋 ملخص الأسبوع — ${rows.length} رد مسجّل من الموردين (من سجل عروض الأسعار الفعلي):\n\n${lines.join('\n')}`);
}

async function receiveNotes(msg) {
  const chatId = msg && msg.chat && msg.chat.id; if (!chatId || String(chatId) !== String(ADMIN_CHAT())) return;
  let extracted = null, dueDate = null;
  if (msg.text) extracted = msg.text;
  else if (msg.photo && msg.photo.length) { const b64 = await downloadFile(msg.photo[msg.photo.length - 1].file_id); extracted = await readDocumentImage(b64, 'image/jpeg'); dueDate = extractDueDate(extracted); }
  else if (msg.voice) { const b64 = await downloadFile(msg.voice.file_id); extracted = await transcribeVoice(b64, 'audio/ogg'); }
  else return;
  const code = D.insert('advisor_deadlines', { item_name: String(extracted).slice(0, 60), category: null, due_date: dueDate, notes: extracted, status: 'محتاج مراجعة', notified_at: null }, 'advisor-bot');
  await notifyAdmin(`✅ اتسجّل (${code}) كـ"محتاج مراجعة":\n"${extracted}"${dueDate ? '\nتاريخ مستخرج: ' + dueDate : ''}\n\nراجعه وعدّل الحالة من شاشة "مواعيد ومتابعات شخصية" لما تتأكد.`);
}

async function tick() {
  if (!TOKEN()) return;
  await checkDeadlines().catch(() => {});
  await weeklyDigest().catch(() => {});
  const offset = +(D.getSettings().advisor_last_update_id || 0);
  let updates; try { updates = await tgCall('getUpdates', { offset: offset + 1, timeout: 0, allowed_updates: ['message'] }); } catch { return; }
  let last = offset;
  for (const u of updates) { try { if (u.message) await receiveNotes(u.message); } catch {} if (u.update_id > last) last = u.update_id; }
  if (updates.length) D.setSetting('advisor_last_update_id', last);
}
let timer = null;
function start() { if (timer) return; timer = setInterval(() => tick().catch(() => {}), 60 * 1000); timer.unref && timer.unref(); const t = setTimeout(() => tick().catch(() => {}), 8000); t.unref && t.unref(); }

module.exports = { start, tick, receiveNotes, checkDeadlines, weeklyDigest };
