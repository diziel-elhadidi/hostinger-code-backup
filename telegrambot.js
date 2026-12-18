'use strict';
// بوت تليجرام الموردين: المورد بيرد بسعره على طلب عرض سعر عن طريق تليجرام بدل التليفون أو الواتساب،
// ورده يُسجل في نفس محرك عروض الأسعار (quotes.js) باعتباره قناة "تليجرام" كأي رد آخر — لا جدول منفصل.
//   الربط أول مرة: المورد يبعت أي رسالة للبوت. لو رقمه غير مربوط، يُطلب منه رقم التليفون (أو مشاركة جهة الاتصال من تليجرام)،
//   ولو الرقم اتلاقى لمورد معتمد واحد بس في النظام، بيتولّد كود تحقق ٦ أرقام بيتخزن hash بس ويتبعت لفريق التشغيل
//   يوصّله للرقم نفسه؛ والربط (parties.telegram_chat_id) لا يحدث إلا لما يرجع الكود صحيحًا — رقم التليفون وحده ليس إثبات ملكية.
//   كل محاولة ربط (نجحت أو فشلت) بتتسجل في audit: tg_link_code_gen / tg_link_code_ops / tg_link_nodeliver /
//   tg_link_ok / tg_link_fail / tg_link_ambiguous / tg_link_nomatch. بعدها كل رسالة منه
//   تُحسب كرد على طلب عرض السعر المفتوح (supplier_quotes بحالة "بانتظار الرد"). لو عنده أكثر من طلب مفتوح في نفس الوقت،
//   يُطلب منه ذكر كود الطلب (SQ-xxxx) في رده لنعرف على أي طلب نسجّله.
//   التصنيف (سعر / اعتذار) بالذكاء الاصطناعي (Gemini) كمساعدة قراءة بس — أي تسجيل فعلي بيعدي على applyReply في quotes.js
//   بكل قواعده المعتادة (حدود السعر، حالة الطلب، الإشعارات...). لا رد تلقائي للمورد بسعر من عندنا، ولا قرار قبول/رفض آلي.
const crypto = require('crypto');
//   ملاحظة (2026-12-11): المسار هذا **لم يُجرَّب على تليجرام حقيقي من الآخر للآخر** — أول مورد حقيقي يعمل الربط هو أول اختبار فعلي.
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
const findByChatId = (chatId) => D.db.prepare('SELECT * FROM parties WHERE 1=1' + D.noTest('parties') + ' AND telegram_chat_id=?').get(String(chatId));
function findSuppliersByPhone(phone) {
  const n = normPhone(phone); if (n.length < 10) return [];
  return D.db.prepare("SELECT * FROM parties WHERE 1=1" + D.noTest('parties') + " AND type='مورد'").all().filter((p) => normPhone(p.phone) === n || normPhone(p.phone2) === n);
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

// ===== ربط آمن (٢٠٢٦-١٢-١١): رقم التليفون وحده ليس إثبات ملكية =====
// أي حد يعرف رقم مورد يقدر ياخد قناته ويرد على طلبات عروض الأسعار باسمه. فمفيش linkChat قبل كود تحقق
// يُرسَل على الرقم نفسه من فريق التشغيل، ويُخزن hash فقط (مثل phone_verify في codes.js)، بصلاحية محدودة
// وبعدد محاولات محدود. ومفيش ربط لو الرقم طابق أكتر من مورد واحد.
const LINK = { TTL_MIN: 10, MAX_TRIES: 3, COOLDOWN_MS: 60 * 1000, GEN_CAP_HOUR: 5, KEEP_MS: 24 * 3600e3 };
const lkHash = (chatId, phone, code) => crypto.createHash('sha256').update('tg_link|' + chatId + '|' + phone + '|' + code).digest('hex');
const lkRow = (chatId) => D.db.prepare('SELECT * FROM tg_link_code WHERE chat_id=?').get(String(chatId));
const lkDel = (chatId) => D.db.prepare('DELETE FROM tg_link_code WHERE chat_id=?').run(String(chatId));
const lkWhy = (g) => g.reason === 'cooldown' ? 'استنى دقيقة قبل ما تطلب كود جديد.' : g.reason === 'capped' ? 'طلبت أكواد كتير في وقت قصير. جرّب بعد ساعة أو كلّم فريق التشغيل.' : 'تعذّر إبلاغ فريق التشغيل بالكود الآن. تواصل مع فريق التشغيل واطلب منهم ضبط الربط.';

// إبلاغ التشغيل بالكود: نفس قناة إشعارات المستشار (ADVISOR token + ADMIN_CHAT_ID). لو لا قناة، لا كود ولا ربط.
async function notifyOps(text) {
  const tok = process.env.ADVISOR_TELEGRAM_BOT_TOKEN, chat = process.env.ADMIN_CHAT_ID;
  if (!tok || !chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text }) });
    const j = await r.json().catch(() => null); return !!(j && j.ok);
  } catch { return false; }
}

// توليد كود لرقم مورد واحد بالظبط: يُخزَّن hash، والكود نفسه يُرسَل للتشغيل فقط
async function lkGen(chatId, phone, party) {
  const now = Date.now();
  try { D.db.prepare('DELETE FROM tg_link_code WHERE created_at < ?').run(now - LINK.KEEP_MS); } catch {}
  const prev = lkRow(chatId);
  let gens = 1, win = now;
  if (prev) {
    if (now - (prev.created_at || 0) < LINK.COOLDOWN_MS) return { ok: false, reason: 'cooldown' };
    if (now - (prev.window_start || 0) < 3600e3) { gens = (prev.gens || 0) + 1; win = prev.window_start; }
    if (gens > LINK.GEN_CAP_HOUR) return { ok: false, reason: 'capped' };
  }
  const code = String(crypto.randomInt(100000, 1000000)); const exp = now + LINK.TTL_MIN * 60000;
  D.db.prepare(`INSERT INTO tg_link_code(chat_id,phone,party_code,hash,expires,attempts,gens,window_start,created_at) VALUES(?,?,?,?,?,0,?,?,?)
    ON CONFLICT(chat_id) DO UPDATE SET phone=excluded.phone, party_code=excluded.party_code, hash=excluded.hash, expires=excluded.expires, attempts=0, gens=excluded.gens, window_start=excluded.window_start, created_at=excluded.created_at`)
    .run(String(chatId), phone, party.code, lkHash(chatId, phone, code), exp, gens, win, now);
  D.audit('telegram', 'tg_link_code_gen', 'parties', party.code, { phone, chat: String(chatId), expires: new Date(exp).toISOString() });
  const delivered = await notifyOps(`كود ربط بوت الموردين\nالمورد: ${party.name} (${party.code})\nالرقم: ${phone}\nالكود: ${code}\nصالح ${LINK.TTL_MIN} دقيقة، ومحاولات محدودة.\nابعت الكود للرقم ده (مكالمة أو واتساب) وقول للمورد يكتبه في البوت.`);
  D.audit('telegram', delivered ? 'tg_link_code_ops' : 'tg_link_code_nodeliver', 'parties', party.code, { phone, chat: String(chatId) });
  if (!delivered) { lkDel(chatId); return { ok: false, reason: 'nodeliver' }; }
  return { ok: true, expires: exp };
}

// التحقق: hash + صلاحية + عدد محاولات + إعادة فحص أن الرقم ما زال يطابق موردًا واحدًا فقط
async function lkVerify(chatId, code, row) {
  const now = Date.now();
  const fail = (reason, extra) => { D.audit('telegram', 'tg_link_fail', 'parties', row.party_code, Object.assign({ phone: row.phone, chat: String(chatId), reason }, extra || {})); };
  if (!row.expires || now > row.expires) { fail('expired'); return { ok: false, msg: 'الكود انتهت صلاحيته. اكتب "كود جديد" عشان يوصلك كود تاني.' }; }
  if ((row.attempts || 0) >= LINK.MAX_TRIES) { fail('too_many'); return { ok: false, msg: 'محاولات كثيرة على هذا الكود. اطلب كودًا جديدًا من فريق التشغيل.' }; }
  const a = Buffer.from(lkHash(chatId, row.phone, code)), b = Buffer.from(row.hash || '');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    D.db.prepare('UPDATE tg_link_code SET attempts=attempts+1 WHERE chat_id=?').run(String(chatId));
    fail('wrong_code', { attempts: (row.attempts || 0) + 1 });
    return { ok: false, msg: 'الكود غير صحيح. تأكد منه وجرّب مرة أخرى.' };
  }
  const party = D.db.prepare('SELECT * FROM parties WHERE code=?').get(row.party_code);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  const matches = findSuppliersByPhone(row.phone);
  const taken = findByChatId(chatId);
  if (!party || matches.length !== 1 || matches[0].code !== party.code || (taken && taken.code !== party.code)) {
    D.db.prepare('UPDATE tg_link_code SET expires=0 WHERE chat_id=?').run(String(chatId));
    fail(matches.length > 1 ? 'ambiguous_at_link' : 'stale', { matches: matches.length });
    return { ok: false, msg: 'هذا الرقم لم يعد واضحًا في النظام (متطابق مع أكثر من مورد أو تغيّر). تواصل مع فريق التشغيل لضبطه.' };
  }
  linkChat(party.code, chatId); lkDel(chatId);
  D.audit('telegram', 'tg_link_ok', 'parties', party.code, { phone: row.phone, chat: String(chatId), result: 'linked' });
  notifyOps(`ربط بوت الموردين تم\nالمورد: ${party.name} (${party.code})\nالرقم: ${row.phone}\nبعد كود تحقق صح.`).catch(() => {});
  return { ok: true, party };
}

async function handleMessage(msg) {
  const chatId = msg && msg.chat && msg.chat.id; if (!chatId) return;
  const text = String((msg.text || msg.caption || '')).trim();
  const contactPhone = msg.contact && msg.contact.phone_number;
  let party = findByChatId(chatId);
  if (!party) {
    //     كود قيد الانتظار: لا أي مسار آخر، والمحتوى يجب أن يكون ٦ أرقام أو طلب كود جديد
    const pend = lkRow(chatId);
    if (pend) {
      const digits = String(text).replace(/\D/g, '');
      if (digits.length === 6) {
        const v = await lkVerify(chatId, digits, pend);
        if (v.ok) { party = v.party; await sendMsg(chatId, `تم الربط يا ${party.name}. من دلوقتي هبعتلك طلبات عروض الأسعار هنا، ورد عليها بسعرك (رقم بس) أو اكتب "اعتذار" لو مش هتقدر.`); }
        else await sendMsg(chatId, v.msg);
        return;
      }
      if (/كود\s*(جديد|تاني)/.test(text)) {
        const pr = D.db.prepare('SELECT * FROM parties WHERE code=?').get(pend.party_code);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
        if (pr) { const g = await lkGen(chatId, pend.phone, pr); await sendMsg(chatId, g.ok ? 'بعتنالك كود جديد على رقمك من فريق التشغيل. اكتبه هنا خلال ١٠ دقايق.' : lkWhy(g)); }
        return;
      }
      await sendMsg(chatId, 'اكتب كود التحقق (٦ أرقام) اللي وصلك على رقمك من فريق التشغيل، أو اكتب "كود جديد" لو محتاج كود تاني.');
      return;
    }
    const phoneGuess = contactPhone || (/^\+?\d[\d\s-]{7,}\d$/.test(text) ? text : null);
    if (!phoneGuess) { await sendMsg(chatId, 'أهلاً! ده بوت ديزل لموردين النقل البري. ابعتلي رقم تليفونك المسجل عندنا في النظام (أو زرار مشاركة جهة الاتصال) عشان أربط حسابك وأقدر أبعتلك طلبات عروض الأسعار هنا.'); return; }
    const phone = normPhone(phoneGuess);
    const matches = findSuppliersByPhone(phone);
    if (matches.length !== 1) {
      const ambiguous = matches.length > 1;
      D.audit('telegram', ambiguous ? 'tg_link_ambiguous' : 'tg_link_nomatch', 'parties', phone, { phone, chat: String(chatId), result: ambiguous ? 'ambiguous' : 'no_match', candidates: ambiguous ? matches.map((m) => m.code).join(',') : '' });
      await sendMsg(chatId, ambiguous ? 'هذا الرقم مسجل على أكثر من مورد في النظام، فلن أرتبط تلقائيًا. تواصل مع فريق التشغيل وهو سيوضح ويضبط الربط.' : 'هذا الرقم غير مسجل كمورد معتمد لدينا. تواصل مع فريق التشغيل أولًا ليسجّلك في النظام.');
      return;
    }
    // مورد واحد بس بالرقم: كود تحقق على الرقم نفسه قبل أي ربط
    const g = await lkGen(chatId, phone, matches[0]);
    await sendMsg(chatId, g.ok ? 'سنرسل إليك كود تحقق (٦ أرقام) على رقمك هذا من فريق التشغيل. اكتبه هنا خلال ١٠ دقائق لنربط حسابك — ولا ربط بدون الكود.' : lkWhy(g));
    return;
  }
  const asks = Q.openAsksFor(party.code);
  if (!asks.length) { await sendMsg(chatId, 'لا طلب عرض سعر مفتوح لك الآن.'); return; }
  let q = asks[0];
  if (asks.length > 1) {
    const tag = offerTag(text); const found = tag && asks.find((a) => a.code === tag || a.offer === tag);
    if (!found) { await sendMsg(chatId, `لديك أكثر من طلب مفتوح: ${asks.map((a) => a.code).join('، ')}. اكتب كود الطلب مع ردك لأعرف على أي طلب أسجله.`); return; }
    q = found;
  }
  const cls = await classify(text); const c = K.computeAll();
  try {
    if (cls.decision === 'decline') { Q.applyReply(q, { decline: true, note: cls.note || text.slice(0, 300) }, c, 'telegram:' + party.code, 'تليجرام', bad); await sendMsg(chatId, 'تم، سجلنا اعتذارك عن هذا الطلب.'); }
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

module.exports = { start, tick, handleMessage, classify, normPhone, findByChatId, findSuppliersByPhone, linkChat, offerTag, lkGen, lkVerify, lkRow, notifyOps };
