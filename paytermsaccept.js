'use strict';
// paytermsaccept.js — PAY-TERMS-ACCEPT-AT-ORDER
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282561682 عبر main): «نطلب موافقة العميل على شروط الدفع لحظة الطلب.
// مين يعتمد نص الشروط؟ محمد والمحامي — متحطش نص من عندك، استخدم اللي موجود في القوالب.»
//
// القاعدة اللي بيمشي عليها الملف: **مافيش نص قانوني مكتوب هنا**. السطر اللي العميل بيوافق عليه
// بيتجمّع من حاجات موجودة أصلًا في النظام: تسميات payterms.js (المصدر الوحيد لأكواد السداد)
// ونسب جدول السداد من الإعدادات (pay_sched_deposit / pay_sched_after_load / pay_sched_before_unload).
// لو محمد والمحامي اعتمدوا نص مقدمة، بيتحط في الإعدادات pay_terms_text وبيتقدّم قبله زي ما هو.
//
// الموافقة بتتسجّل في جدول pay_terms_accept مع إصدار السطر (VERSION) والكود والنص وقت الموافقة —
// عشان لو النص أو النسب اتغيروا بعدين يبان مين وافق على إيه.
const D = require('./db');
const PT = require('./payterms');

const VERSION = '2026-12-28';   // إصدار سطر شروط الدفع (مش إصدار الشروط العامة — ده في onboard.js)
const MODE_KEY = 'pay_terms_accept_mode';   // enforce (افتراضي) · off (توقّف مؤقت — قرار المالك)
const TERMS_URL = '/terms';

function ensure() {
  try {
    D.db.exec(`CREATE TABLE IF NOT EXISTS pay_terms_accept(
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, offer TEXT, client TEXT,
      plan_code TEXT, plan_text TEXT NOT NULL, version TEXT NOT NULL,
      accepted_at TEXT NOT NULL, source TEXT, ip TEXT)`);
    D.db.exec('CREATE INDEX IF NOT EXISTS pay_terms_accept_offer ON pay_terms_accept(offer)');
  } catch (e) { /* الجدول موجود */ }
  return true;
}

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }
function mode() { const m = String(settings()[MODE_KEY] || 'enforce').trim().toLowerCase(); return m === 'off' ? 'off' : 'enforce'; }

const pctOf = (S, k, def) => { const v = Math.trunc(Number(S[k])); return (v >= 0 && v <= 100) ? v : def; };

// سطر الخطة: كله من إعدادات وتسميات موجودة — مفيش نص مخترع
function planText(row) {
  const r = row || {};
  const code = PT.codeOf(r.pay_terms);
  const S = settings();
  if (code === 'credit') { const d = Math.trunc(Number(r.credit_days) || 0); return PT.LABELS.credit + (d > 0 ? ' ' + d + ' يوم' : ''); }
  if (code === 'immediate') return PT.LABELS.immediate;
  if (code === 'on_delivery') return PT.LABELS.on_delivery;
  const adv = Math.trunc(Number(r.advance_pct)) > 0 ? Math.trunc(Number(r.advance_pct)) : pctOf(S, 'pay_sched_deposit', 10);
  const load = pctOf(S, 'pay_sched_after_load', 50);
  const unl = pctOf(S, 'pay_sched_before_unload', 40);
  return PT.LABELS.advance + ' ' + adv + '٪ · ' + load + '٪ بعد التحميل · ' + unl + '٪ قبل التفريغ';
}

// مقدمة معتمدة (محمد/المحامي) لو موجودة في الإعدادات — بتتقدّم زي ما هي، من غير أي تعديل
function intro() { const S = settings(); return String(S.pay_terms_text || '').trim() || null; }

// نص الموافقة الكامل اللي بيتعرض للعميل
function acceptText(row) {
  const plan = planText(row);
  const i = intro();
  return i ? (i + '\n' + plan) : plan;
}

// بوابة: null = عدّي · كائن = رد ٤٠٣ بالنص المطلوب موافقته
function guard(body, row) {
  if (mode() === 'off') return null;
  const b = body || {};
  const v = b.pay_terms_accept;
  if (v === true || v === 1 || v === 'true' || v === '1') return null;
  return {
    error: 'لازم توافق على شروط الدفع قبل إنشاء الطلب: ' + planText(row) + '.',
    error_en: 'You must accept the payment terms before placing the order.',
    code: 'PAY_TERMS_NOT_ACCEPTED',
    need_pay_terms_accept: true,
    pay_terms: PT.codeOf((row || {}).pay_terms) || null,
    pay_terms_text: acceptText(row),
    pay_terms_version: VERSION,
    terms_url: TERMS_URL,
  };
}

function record(userId, offer, client, row, source, ip) {
  ensure();
  try {
    D.db.prepare('INSERT INTO pay_terms_accept(user_id,offer,client,plan_code,plan_text,version,accepted_at,source,ip) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(Number(userId) || null, String(offer || '') || null, String(client || '') || null,
        PT.codeOf((row || {}).pay_terms) || null, acceptText(row), VERSION, D.now(), String(source || 'order'), String(ip || '').slice(0, 60));
    return true;
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'paytermsaccept.record' }); } catch (e2) {} return false; }
}

function acceptedFor(offer) {
  try { return D.db.prepare('SELECT * FROM pay_terms_accept WHERE offer=? ORDER BY id DESC LIMIT 1').get(String(offer || '')) || null; } catch (e) { return null; }
}

module.exports = { VERSION, MODE_KEY, TERMS_URL, ensure, mode, planText, intro, acceptText, guard, record, acceptedFor };
