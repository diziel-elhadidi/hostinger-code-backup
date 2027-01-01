'use strict';
// مراجعة الدفعات المعلّقة (قرار محمد ٩ ديسمبر ٢٠٢٦ عبر Main):
// الدفعة التي يصل كولباكها ولا يُتأكد (مبلغ مستحق غير معروف / مبلغ مختلف) تُكتب
// بحالة «معلقة» — الموديول ده بيخليها مرئية: عدّاد + قايمة، وإشعار تليجرام لمحمد.
// الإشعار: أول دفعة في اليوم = فوري. وما بعدها = ملخص واحد الساعة ٨ مساءً.

const D = require('./db');
const TG = require('./monitor/tg');   // TG-01: تنبيهات التشغيل ببوت وشات مستقلين — مفيش توكن بوت الموردين هنا
const HOUR = 20;   // ساعة الملخص اليومي بتوقيت القاهرة (السيرفر شغال UTC)
function cairoHour(d) { try { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(d || new Date())); } catch (e) { return (d || new Date()).getHours(); } }

function todayISO() { return require('./dzday').today(); }
function pendingRows() {
  try { return D.db.prepare("SELECT id,bol_id,operation,amount,cur,ref,note,created_at FROM bol_payments WHERE status='معلقة' ORDER BY created_at ASC, id ASC").all(); }
  catch (e) { return []; }
}
function pendingCount() { return pendingRows().length; }

// عمر الدفعة: الأقدم يبان الأول في الملخص، واللي عدّى يوم يبان واضح
function age(r) {
  const t = Date.parse(String(r.created_at || ''));
  if (!t) return '';
  const h = Math.floor((Date.now() - t) / 3600000);
  if (h < 1) return 'معلّقة من أقل من ساعة';
  if (h < 24) return 'معلّقة من ' + h + ' ساعة';
  const d = Math.floor(h / 24);
  return 'معلّقة من ' + d + ' يوم' + (d === 1 ? '' : (d <= 10 ? ' أيام' : ' يومًا'));
}

function line(r) {
  const amt = (r.amount == null ? '?' : r.amount) + ' ' + (r.cur || 'EGP');
  const why = String(r.note || '').split(' · ').filter((x) => /مش معروف|مختلف/.test(x)).join(' / ') || 'تحتاج مراجعة';
  const a = age(r);
  return `بوليصة ${r.bol_id} · ${amt} · مرجع ${r.ref || '—'} · السبب: ${why}` + (a ? ' · ' + a : '');
}

let warnedEnv = false;
function envWarn() {
  if (warnedEnv) return;
  warnedEnv = true;
  const missing = TG.missing();
  if (!missing.length) return;
  const msg = '[payreview] إشعارات التليجرام متعطلة — متغيرات البيئة ناقصة: ' + missing.join(', ');
  try { console.error(msg); } catch (e) {}
  try { D.audit('system', 'telegram_env_missing', 'settings', 'telegram', { missing }); } catch (e) {}
}

async function tgSend(text) {
  envWarn();
  if (!TG.configured()) { try { D.audit('system', 'telegram_send_failed', 'bol_payments', null, { reason: 'env_missing', missing: TG.missing() }); } catch (e) {} return false; }
  const r = await TG.send(text);
  if (!r.ok) {
    try { console.error('[payreview] telegram send failed: ' + (r.status || r.error || r.via)); } catch (e) {}
    if (r.via === 'staging' || r.via === 'dry') { try { D.audit('system', 'telegram_send_skipped', 'bol_payments', null, { via: r.via }); } catch (e) {} return false; }
    try { D.audit('system', 'telegram_send_failed', 'bol_payments', null, { via: r.via, status: r.status || null, error: r.error || null }); } catch (e) {}
    return false;
  }
  return true;
}

// بيتنادى بعد ما كولباك EasyKash يكتب صف «معلقة»
async function notifyFlagged(row, opts) {
  const dry = !!(opts && opts.dry);
  const today = todayISO();
  let firstToday = 0;
  try { firstToday = Number(D.db.prepare("SELECT COUNT(*) c FROM bol_payments WHERE status='معلقة' AND substr(created_at,1,10)=?").get(today).c) || 0; }
  catch (e) { firstToday = 1; }
  const text = 'دفعة تحتاج مراجعة\n' + line(row);
  if (firstToday > 1) return { sent: false, reason: 'digest', text };   // هتتجمع في ملخص آخر اليوم
  if (dry) return { sent: false, reason: 'dry', text };
  const ok = await tgSend(text);
  return { sent: ok, reason: ok ? 'immediate' : 'telegram_failed', text };
}

// ملخص يومي واحد لو فيه أكتر من دفعة معلّقة
async function tick() {
  try {
    const now = new Date();
    if (cairoHour(now) < HOUR) return;
    const today = todayISO();
    const S = (D.getSettings && D.getSettings()) || {};
    if (S.pay_review_digest_day === today) return;
    const rows = pendingRows();
    if (!rows.length) return;
    const text = 'ملخص دفعات تحتاج مراجعة (' + rows.length + ')\n' + rows.slice(0, 15).map(line).join('\n') + (rows.length > 15 ? `\n… و${rows.length - 15} غيرهم` : '');
    const ok = await tgSend(text);
    if (ok && D.setSetting) D.setSetting('pay_review_digest_day', today);
  } catch (e) { console.error('payreview tick', e.message); }
}

async function route({ req, res, p, method, u, send, forbid }) {
  if (p[0] !== 'pay' || p[1] !== 'review') return false;
  if (!u) throw forbid('سجّل الدخول');
  // مراجعة الدفعات فيها مبالغ ومراجع دفع: للمالية والإدارة بس (كانت مفتوحة لأي حساب مسجّل دخول)
  { const SC = require('./scope'), EX = require('./extras'); if (!(SC.top(u) || SC.moneyBoss(u) || EX.isFin(u))) throw forbid('مراجعة الدفعات للمالية والإدارة فقط'); }
  if (method !== 'GET') return false;
  const rows = pendingRows();
  send(res, 200, { count: rows.length, rows });
  return true;
}

module.exports = { route, tick, notifyFlagged, pendingCount, pendingRows };
