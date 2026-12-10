'use strict';
// بوت تليجرام الموردين: المورد بيرد بسعره على طلب عرض سعر عن طريق تليجرام بدل التليفون أو الواتساب،
// ورده بيتسجل في نفس محرك عروض الأسعار (quotes.js) باعتباره قناة "تليجرام" زي أي رد تاني — مفيش جدول منفصل.
//   الربط أول مرة: المورد يبعت أي رسالة للبوت. لو رقمه مش متربط، بيتطلب منه رقم التليفون (أو مشاركة جهة الاتصال من تليجرام)،
//   ولو الرقم اتلاقى لمورد معتمد واحد بس في النظام، يتربط تلقائي (parties.telegram_chat_id). بعدها كل رسالة منه
//   بتتحسب كرد على طلب عرض السعر المفتوح (supplier_quotes بحالة "بانتظار الرد"). لو عنده أكتر من طلب مفتوح في نفس الوقت،
//   بيتطلب منه يذكر كود الطلب (SQ-xxxx) في رده عشان نعرف نسجله على أنهي طلب.
//   التصنيف (سعر / اعتذار) بالذكاء الاصطناعي (Gemini) كمساعدة قراءة بس — أي تسجيل فعلي بيعدي على applyReply في quotes.js
//   بكل قواعده المعتادة (حدود السعر، حالة الطلب، الإشعارات...). لا رد تلقائي للمورد بسعر من عندنا، ولا قرار قبول/رفض آلي.
const D = require('./db'); const K = require('./compute'); const Q = require('./quotes');

class BotErr extends Error { constructor(m) { super(m); } }
const bad = (m) => new BotErr(m);

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
const GEMINI_KEY = () => process.env.GEMINI_API_KEY;
const api = () => `https://api.telegram.org/bot${TOKEN()}`;

async function tgCall(method, body) {
  const r = await fetch(`${api()}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok) throw new Error('telegram ' + method + ' failed: ' + (j && j.description));
  return j.result;
}
const sendMsg = (chatId, text) => tgCall('sendMessage', { chat_id: chatId, text }).catch(() => {});

// رقم موبايل مصري موحّد للمقارنة: يشيل أي رمز دولة أو رموز غير أرقام ويرجّعه لصيغة 01xxxxxxxxx
function normPhone(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('20') && d.length > 10) d = d.slice(2);
  if (!d.startsWith('0') && d.length === 10) d = '0' + d;
  return d;
}
const findByChatId = (chatId) => D.db.prepare('SELECT * FROM parties WHERE telegram_chat_id=?').get(String(chatId));
function findSuppliersByPhone(phone) {
  const n = normPhone(phone); if (n.length < 10) return [];
  return D.db.prepare("SELECT * FROM parties WHERE type='مورد'").all().filter((p) => normPhone(p.phone) === n || normPhone(p.phone2) === n);
}
function linkChat(partyCode, chatId) { D.db.prepare('UPDATE parties SET telegram_chat_id=? WHERE code=?').run(String(chatId), partyCode); D.bump(); }
const offerTag = (text) => { const m = String(text || '').match(/SQ-\d{3,}/i); return m ? m[0].toUpperCase() : null; };

// تصنيف رد المورد بالذكاء الاصطناعي: قراءة بس، القرار الفعلي بيتاخد في applyReply
async function classify(text) {
  const key = GEMINI_KEY(); if (!key) return { decision: 'unclear' };
  const prompt = `أنت تصنّف رد مورد نقل بري على طلب عرض سعر، بالعربية المصرية. الرسالة: "${String(text || '').slice(0, 500)}"
رد بـ JSON فقط بدون أي نص تاني، بالشكل: {"decision":"accept|decline|unclear","price":رقم أو null,"basis":"للنقلة" أو "للطن" أو null,"trucks":رقم أو null,"note":"نص قصير أو null"}
decision=accept لو ذكر سعر واضح (رقم). decision=decline لو اعتذر أو رفض الطلب بدون سعر. decision=unclear لو الرسالة مش واضحة (سؤال، أو كلام عام بدون سعر ولا اعتذار).`;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
    const j = await r.json(); const raw = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text) || '';
    const m = raw.match(/\{[\s\S]*\}/); if (!m) return { decision: 'unclear' };
    const out = JSON.parse(m[0]); return { decision: out.decision === 'accept' || out.decision === 'decline' ? out.decision : 'unclear', price: out.price, basis: out.basis, trucks: out.trucks, note: out.note };
  } catch { return { decision: 'unclear' }; }
}

async function handleMessage(msg) {
  const chatId = msg && msg.chat && msg.chat.id; if (!chatId) return;
  const text = String((msg.text || msg.caption || '')).trim();
  const contactPhone = msg.contact && msg.contact.phone_number;
  let party = findByChatId(chatId);
  if (!party) {
    const phoneGuess = contactPhone || (/^\+?\d[\d\s-]{7,}\d$/.test(text) ? text : null);
    if (!phoneGuess) { await sendMsg(chatId, 'أهلاً! ده بوت ديزل لموردين النقل البري. ابعتلي رقم تليفونك المسجل عندنا في النظام (أو زرار مشاركة جهة الاتصال) عشان أربط حسابك وأقدر أبعتلك طلبات عروض الأسعار هنا.'); return; }
    const matches = findSuppliersByPhone(phoneGuess);
    if (matches.length === 1) { linkChat(matches[0].code, chatId); party = matches[0]; await sendMsg(chatId, `تم الربط يا ${party.name}. من دلوقتي هبعتلك طلبات عروض الأسعار هنا، ورد عليها بسعرك (رقم بس) أو اكتب "اعتذار" لو مش هتقدر.`); }
    else if (matches.length > 1) { await sendMsg(chatId, 'لقيت أكتر من مورد في النظام بنفس الرقم. كلّم فريق التشغيل يربطلك حسابك يدوي.'); return; }
    else { await sendMsg(chatId, 'الرقم ده مش مسجل كمورد معتمد عندنا. كلّم فريق التشغيل الأول عشان يسجّلك في النظام.'); return; }
    if (!party) return;
  }
  const asks = Q.openAsksFor(party.code);
  if (!asks.length) { await sendMsg(chatId, 'مفيش طلب عرض سعر مفتوح ليك دلوقتي.'); return; }
  let q = asks[0];
  if (asks.length > 1) {
    const tag = offerTag(text); const found = tag && asks.find((a) => a.code === tag || a.offer === tag);
    if (!found) { await sendMsg(chatId, `عندك أكتر من طلب مفتوح: ${asks.map((a) => a.code).join('، ')}. اكتب كود الطلب مع ردك عشان أعرف أسجله على أنهي طلب.`); return; }
    q = found;
  }
  const cls = await classify(text); const c = K.computeAll();
  try {
    if (cls.decision === 'decline') { Q.applyReply(q, { decline: true, note: cls.note || text.slice(0, 300) }, c, 'telegram:' + party.code, 'تليجرام', bad); await sendMsg(chatId, 'تمام، سجّلنا اعتذارك عن الطلب ده.'); }
    else if (cls.decision === 'accept' && +cls.price > 0) { Q.applyReply(q, { price: cls.price, basis: cls.basis, trucks: cls.trucks, note: cls.note || text.slice(0, 300) }, c, 'telegram:' + party.code, 'تليجرام', bad); await sendMsg(chatId, `تم تسجيل عرضك: ${cls.price} جنيه ${cls.basis === 'للطن' ? 'للطن' : 'للنقلة'}. هيتراجع من فريق التشغيل ويوصلك رد.`); }
    else { await sendMsg(chatId, 'معلش مش فاهم ردك. اكتب السعر رقم بس (مثال: 3500) أو اكتب "اعتذار" لو مش هتقدر تنفّذ الطلب ده.'); }
  } catch (e) { await sendMsg(chatId, (e && e.message) || 'في مشكلة في تسجيل ردك، جرّب تاني أو كلّم فريق التشغيل.'); }
}

async function tick() {
  if (!TOKEN()) return;
  const offset = +(D.getSettings().telegram_last_update_id || 0);
  let updates; try { updates = await tgCall('getUpdates', { offset: offset + 1, timeout: 0, allowed_updates: ['message'] }); } catch { return; }
  let last = offset;
  for (const u of updates) { try { if (u.message) await handleMessage(u.message); } catch {} if (u.update_id > last) last = u.update_id; }
  if (updates.length) D.setSetting('telegram_last_update_id', last);
}
let timer = null;
function start() { if (timer) return; timer = setInterval(() => tick().catch(() => {}), 60 * 1000); timer.unref && timer.unref(); const t = setTimeout(() => tick().catch(() => {}), 8000); t.unref && t.unref(); }

module.exports = { start, tick, handleMessage, classify, normPhone, findByChatId, findSuppliersByPhone, linkChat, offerTag };
