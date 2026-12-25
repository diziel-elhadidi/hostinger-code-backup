'use strict';
// ============================================================================
// notiftypes.js — قائمة أنواع الإشعارات في مكان واحد (UJ-NT-02)
// ----------------------------------------------------------------------------
// المشكلة اللي البند بيسأل عنها: الإشعارات بتتبعت من أماكن كتير، ومفيش مكان واحد
// يقول «إيه الأنواع اللي النظام بيبعتها، ومين بيستقبلها، وهل بتتبعت فعلًا».
// الموديول ده سجل لكل مُرسِل + عدّاد من جدول notifications نفسه.
//
// القواعد:
//  • قراءة بس — مفيش إرسال، مفيش تعديل على notify.js ولا على notif_prefs ولا EVENTS.
//  • المفاتيح هي اللي الكود بيبعتها فعلًا في type — مفيش نوع مخترع. المُرسِل اللي
//    مابيبعتش نوع بيتسجل type = null، وده بيبان في الفحص (untyped).
//  • كل مُرسِل معاه مكانه في الكود (file:line) — القايمة بتتطابق مع الكود لا بالكلام.
//  • تصنيفات التفضيلات زي ما هي (offers · trip · billing · account) + tasks.
// ============================================================================

// المُرسِل · الاسم عربي/إنجليزي · التصنيف · مين بيستقبل · مكانه في الكود
const SENDERS = [
  { s: 'tripStage', type: 'trip', ar: 'تغيير مرحلة الرحلة', en: 'Trip stage change', cat: 'trip', who: 'party,staff', src: 'notify.js:140' },
  { s: 'driverAssigned', type: 'trip', ar: 'إسناد سائق للرحلة', en: 'Driver assigned', cat: 'trip', who: 'driver', src: 'notify.js:153' },
  { s: 'tripParty', type: 'trip', ar: 'تحديث الرحلة للطرف', en: 'Trip update for party', cat: 'trip', who: 'party', src: 'notify.js:164' },
  { s: 'opDual', type: 'approvals', ar: 'اعتماد مزدوج على الرحلة', en: 'Dual approval on trip', cat: 'trip', who: 'staff', src: 'notify.js:233' },
  { s: 'shortAsk', type: 'trip', ar: 'مستندات ناقصة — سؤال', en: 'Missing documents — question', cat: 'trip', who: 'staff', src: 'notify.js:253' },
  { s: 'shortFlow', type: 'trip', ar: 'مستندات ناقصة — رد', en: 'Missing documents — reply', cat: 'trip', who: 'party,staff', src: 'notify.js:257' },
  { s: 'incident', type: 'incident', ar: 'حادث أو نزاع مفتوح', en: 'Incident opened', cat: 'trip', who: 'staff', src: 'notify.js:267' },
  { s: 'incidentClosed', type: 'incident', ar: 'إغلاق حادث أو نزاع', en: 'Incident closed', cat: 'trip', who: 'staff', src: 'notify.js:273' },
  { s: 'payment', type: 'account', ar: 'تحصيل أو سداد', en: 'Payment recorded', cat: 'billing', who: 'party,staff', src: 'notify.js:183' },
  { s: 'paymentVoid', type: 'billing', ar: 'إلغاء قيد مالي', en: 'Payment voided', cat: 'billing', who: 'staff', src: 'notify.js:245' },
  { s: 'settled', type: 'account', ar: 'تسوية حساب', en: 'Account settled', cat: 'billing', who: 'party,staff', src: 'notify.js:249' },
  { s: 'expenseAsk', type: 'billing', ar: 'طلب مصروف — سؤال', en: 'Expense — question', cat: 'billing', who: 'staff', src: 'notify.js:290' },
  { s: 'expenseFlow', type: 'billing', ar: 'طلب مصروف — رد', en: 'Expense — reply', cat: 'billing', who: 'staff', src: 'notify.js:294' },
  { s: 'custodyFlow', type: 'billing', ar: 'العهدة — إقرار أو رد', en: 'Custody — acknowledgement', cat: 'billing', who: 'party,staff', src: 'notify.js:299' },
  { s: 'rentFlow', type: 'billing', ar: 'إيجار — رد', en: 'Rent — reply', cat: 'billing', who: 'staff', src: 'notify.js:304' },
  { s: 'offerTask', ar: 'عرض سعر أو تفاوض', en: 'Offer or negotiation', cat: 'offers', who: 'staff', src: 'notify.js:321' },
  { s: 'taskAssigned', type: 'tasks', ar: 'مهمة مسندة', en: 'Task assigned', cat: 'tasks', who: 'staff', src: 'notify.js:219' },
  { s: 'taskFlow', type: 'tasks', ar: 'مهمة — رد', en: 'Task — reply', cat: 'tasks', who: 'staff', src: 'notify.js:281' },
  { s: 'noLoginTasks', type: 'tasks', ar: 'مهام موظف بلا حساب دخول', en: 'Tasks for employee without login', cat: 'tasks', who: 'staff', src: 'notify.js:193' },
  { s: 'noLoginDaily', type: 'tasks', ar: 'تذكير يومي بمهام بلا حساب', en: 'Daily reminder: tasks without login', cat: 'tasks', who: 'staff', src: 'notify.js:201' },
  { s: 'newDriver', type: 'drivers', ar: 'سواق جديد سجّل', en: 'New driver registered', cat: 'account', who: 'staff', src: 'notify.js:277' },
  { s: 'newUser', type: 'account', ar: 'مستخدم جديد', en: 'New user', cat: 'account', who: 'staff', src: 'notify.js:231' },
  { s: 'newTruck', type: 'trucks', ar: 'عربية جديدة سجّلت', en: 'New truck registered', cat: 'account', who: 'staff', src: 'notify.js:232' },
  { s: 'adhan', ar: 'مواقيت الصلاة', en: 'Prayer times', cat: 'account', who: 'self', src: 'adhan.js:118', type: 'adhan' },
  { s: 'sweep', ar: 'انتهاء مستند أو قرب انتهائه', en: 'Document expired or expiring', cat: 'account', who: 'staff', src: 'docscore.js:303', type: 'doc_expiry' },
  { s: 'licExpiry', ar: 'قرب انتهاء رخصة', en: 'Licence expiring', cat: 'account', who: 'staff', src: 'licalert.js:40', type: 'lic_expiry' },
  { s: 'mailDown', ar: 'البريد واقف', en: 'Mail down', cat: 'account', who: 'staff', src: 'mail.js:97', type: 'mail_down' },
  { s: 'offer', ar: 'عرض سعر جديد', en: 'New offer', cat: 'offers', who: 'staff', src: 'quotes.js:65', type: 'offers' },
  { s: 'rent', ar: 'إيجار', en: 'Rent', cat: 'billing', who: 'staff', src: 'rent.js:86', type: 'billing' }
];

const CATS = [
  { key: 'offers', ar: 'عروض الأسعار والتفاوض', en: 'Offers and negotiation' },
  { key: 'trip', ar: 'تحديثات الرحلات والعطلات', en: 'Trips and delays' },
  { key: 'billing', ar: 'الفواتير والمستحقات', en: 'Invoices and dues' },
  { key: 'account', ar: 'أمان الحساب والمستندات', en: 'Account and documents' },
  { key: 'tasks', ar: 'المهام', en: 'Tasks' }
];

function D() { return require('./db'); }

// قايمة المُرسِلين + عدّاد فعلي من جدول الإشعارات (آخر ٣٠ يوم) — قراءة بس
function list(opts) {
  const o = opts || {};
  const days = Math.max(1, Math.min(365, Number(o.days) || 30));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const d = D();
  let rows = [];
  try { rows = d.db.prepare('SELECT kind, COUNT(*) c, MAX(at) last FROM notifications WHERE at >= ? GROUP BY kind').all(since); } catch (e) { rows = []; }
  const by = {}; for (const r of rows) by[String(r.kind || '')] = { c: r.c, last: r.last };
  const items = SENDERS.map((t) => ({
    sender: t.s, type: t.type || null, typed: !!t.type, ar: t.ar, en: t.en, cat: t.cat, who: t.who, src: t.src,
    sent: (by[t.s] && by[t.s].c) || (t.type && by[t.type] && by[t.type].c) || 0,
    last_at: (by[t.s] && by[t.s].last) || (t.type && by[t.type] && by[t.type].last) || null
  }));
  const cats = CATS.map((c) => ({ key: c.key, ar: c.ar, en: c.en, senders: items.filter((i) => i.cat === c.key).length }));
  const known = new Set(items.map((i) => i.sender).concat(items.map((i) => i.type).filter(Boolean)));
  const unknown = Object.keys(by).filter((k) => k && !known.has(k)).map((k) => ({ kind: k, sent: by[k].c, last_at: by[k].last }));
  return { at: new Date().toISOString(), days, total: items.length, typed: items.filter((i) => i.typed).length, untyped: items.filter((i) => !i.typed).length, sent_total: items.reduce((s, i) => s + i.sent, 0), cats, items, unknown };
}

// فحص السجل ضد الكود: كل مُرسِل موجود في notify.js؟ ومين بيبعت نوع ومين لأ؟
function audit() {
  let nt = null; try { nt = require('./notify'); } catch (e) { nt = null; }
  const inNotify = SENDERS.filter((t) => t.src.startsWith('notify.js:')).map((t) => t.s);
  const missing = nt ? inNotify.filter((s) => typeof nt[s] !== 'function') : [];
  const untyped = SENDERS.filter((t) => !t.type).map((t) => t.s);
  const types = [...new Set(SENDERS.map((t) => t.type).filter(Boolean))];
  const keys = SENDERS.map((t) => t.s);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  const no_cat = SENDERS.filter((t) => !CATS.some((c) => c.key === t.cat)).map((t) => t.s);
  // UJ-NOTIF-TYPED (٢٥ ديسمبر ٢٠٢٦): الحارس كان بيقول «سليم» وهو شايف مُرسِلين بلا نوع — `untyped` بقى جزء من الحكم.
  return { ok: !missing.length && !dup.length && !no_cat.length && !untyped.length, total: SENDERS.length, typed: SENDERS.length - untyped.length, untyped, types, missing, dup, no_cat };
}

async function route(ctx) {
  const { res, p, method, u, send, forbid, nf, url } = ctx;
  if (p[0] !== 'notiftypes') return false;
  if (!u) throw forbid('لازم تسجيل دخول');
  if (!['admin', 'executive', 'data', 'operations'].includes(u.role)) throw forbid('قايمة أنواع الإشعارات للإدارة والتشغيل');
  if (p[1] === 'list' && method === 'GET') return send(res, 200, list({ days: url.searchParams.get('days') })), true;
  if (p[1] === 'audit' && method === 'GET') return send(res, 200, audit()), true;
  throw nf();
}

module.exports = { list, audit, route, SENDERS, CATS };
