'use strict';
// ============================================================================
// insnotice.js — INSURER-NOTICE-GATE · DEF-044 (قرار محمد ٢٦ ديسمبر ٢٠٢٦ ٢:١٩ص)
//
// البند: مفيش بوابة إخطار شركة التأمين — من غير رقم وثيقة الناقل مفيش منع، وبرقم وثيقة مسجّل
//   برضه مفيش منع. يعني التحميل بيمشي والشحنة مش مبلَّغة للتأمين أصلاً.
//
// التصميم المكتوب في وصف البند (bol.js:837-846) وبنُفّذ هنا بالحرف:
//   • تلات أعمدة على النقلة: ins_notice_at · ins_notice_by · ins_notice_channel
//   • راوت POST /api/operations/<code>/ins-notice  { channel, note }
//   • منع «تم التحميل» بكود INS_NOTICE_MISSING **بغض النظر عن insure_policy_gate**
//     (المفتاح ده بيخص رقم وثيقة الناقل، والاختياري قرار ٢٦ ديسمبر — مش علاقة له بالإخطار)
//   • استثناءات: حساب تيست · إعفاء السودان · استثناء محاسب بسبب مكتوب (بيتسجل في التدقيق)
//
// مفتاح تشغيلي: settings.ins_notice_gate — غياب المفتاح = شغالة (زي policyGateOn بالحرف)،
//   وأي قيمة false/off بتطفيها. المفتاح موجود عشان الإيقاف الفوري من غير نشر كود.
// ============================================================================
const D = require('./db');

const CHANNELS = ['إيميل', 'واتساب', 'تليفون', 'منصة شركة التأمين', 'أخرى'];
const CAP = 'money:gate_override';
const MIN_REASON = 5;
const EXEMPT_COUNTRY = 'السودان';   // إعفاء مذكور في التصميم

let _cols = false;
function ensure() {
  if (_cols) return;
  try {
    const have = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
    for (const [c, t] of [['ins_notice_at', 'TEXT'], ['ins_notice_by', 'TEXT'], ['ins_notice_channel', 'TEXT']]) {
      if (!have.includes(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t);
    }
  } catch (e) { /* الجدول مش موجود = الموديول مش مستخدم */ }
  _cols = true;
}

function opOf(code) {
  ensure();
  // فلتر التيست في db.js بيخفي صفوف is_test=1 — والبوابة لازم تشوف النقلة عشان تعرف تعفيها
  const q = () => D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')) || null;
  try { return (typeof D.withTest === 'function') ? D.withTest(q) : q(); } catch (e) { return null; }
}

// المفتاح: غياب = شغالة · false/off = مطفية (warngate.flag بيتعامل مع النص والبوليان بنفس القاعدة)
function gateOn() {
  try {
    const r = D.db.prepare("SELECT v FROM settings WHERE k='ins_notice_gate'").get();
    return require('./warngate').flag(r ? r.v : null, true);
  } catch (e) { return true; }
}

function stateOf(code) {
  const o = opOf(code);
  if (!o) return null;
  return { op: o.code, notified: !!o.ins_notice_at, at: o.ins_notice_at || null, by: o.ins_notice_by || null, channel: o.ins_notice_channel || null };
}

// تسجيل الإخطار — القناة من القايمة، والحساب اللي سجّل بيتكتب بالاسم
function record(input) {
  const i = input || {};
  const o = opOf(i.op);
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const ch = String(i.channel || '').trim();
  if (CHANNELS.indexOf(ch) < 0) { const e = new Error('قناة الإخطار لازم تكون واحدة من: ' + CHANNELS.join(' · ')); e.status = 400; e.code = 'BAD_CHANNEL'; throw e; }
  const by = String(i.by || '').trim();
  if (!by) { const e = new Error('الإخطار بيتسجل باسم اللي عمله.'); e.status = 400; e.code = 'NEED_BY'; throw e; }
  const at = i.at || D.now();
  D.update('operations', o.code, { ins_notice_at: at, ins_notice_by: by, ins_notice_channel: ch }, by);
  try { D.audit(by, 'ins_notice_record', 'operations', o.code, { channel: ch, note: String(i.note || '').slice(0, 200) }); } catch (e) { }
  return { ok: true, op: o.code, at, by, channel: ch };
}

// دولة الوصول: من النقلة لو العمود موجود، وإلا من العرض (offers.country — مكان الوصول)
function countryOf(o) {
  const own = String((o && (o.country || o.dest_country || o.to_country)) || '').trim();
  if (own) return own;
  try { const r = D.db.prepare('SELECT country FROM offers WHERE code=?').get(String((o && o.offer) || '')); return r ? String(r.country || '').trim() : ''; } catch (e) { return ''; }
}
function overrideAllowed(u) { try { return require('./caps').can(u, CAP); } catch (e) { return false; } }

// بوابة التحميل: ok=false معناه ممنوع التحميل لحد ما الإخطار يتسجل
function gate(code, opts) {
  const o = opOf(code);
  if (!o) return { ok: false, code: 'NO_OP', why: 'النقلة غير موجودة' };
  if (!gateOn()) return { ok: true, off: true };
  const isTest = Number(o.is_test || 0) === 1;
  if (isTest) return { ok: true, test: true };
  const st = stateOf(code);
  if (st.notified) return { ok: true, state: st };
  const country = countryOf(o);
  if (country === EXEMPT_COUNTRY) return { ok: true, exempt: EXEMPT_COUNTRY, state: st };
  const u = (opts && opts.u) || null;
  const why = String((opts && (opts.reason || opts.gate_override_reason)) || '').trim();
  if (u && overrideAllowed(u)) {
    if (why.length < MIN_REASON) {
      return { ok: false, code: 'INS_NOTICE_MISSING', need_reason: true, state: st,
        why: 'مفيش إخطار لشركة التأمين على النقلة ' + o.code + '. الاستثناء محتاج سببًا مكتوبًا (' + MIN_REASON + ' حروف على الأقل) وبيتسجل في التدقيق.' };
    }
    try { D.audit(u.username || 'system', 'ins_notice_override', 'operations', o.code, { reason: why.slice(0, 300) }); } catch (e) { }
    return { ok: true, override: true, state: st };
  }
  return { ok: false, code: 'INS_NOTICE_MISSING', state: st,
    why: 'مفيش إخطار لشركة التأمين على النقلة ' + o.code + '. سجّل الإخطار (قناة + اللي عمله) قبل «تم التحميل» — الشحنة غير المبلَّغة مالهاش تغطية.' };
}

module.exports = { ensure, record, stateOf, gate, gateOn, CHANNELS, CAP, EXEMPT_COUNTRY, MIN_REASON };
