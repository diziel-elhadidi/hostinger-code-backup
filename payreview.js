'use strict';
// مراجعة الدفعات المعلّقة (قرار محمد ٩ ديسمبر ٢٠٢٦ عبر Main):
// الدفعة اللي الكولباك بتاعها بيوصل ومش بيتأكد (مبلغ مستحق مش معروف / مبلغ مختلف) بتتكتب
// بحالة «معلقة» — الموديول ده بيخليها مرئية: عدّاد + قايمة، وإشعار تليجرام لمحمد.
// الإشعار: أول دفعة في اليوم = فوري. اللي بعدها = ملخص واحد الساعة ٨ مساءً.

const D = require('./db');
const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
const ADMIN = () => process.env.ADMIN_CHAT_ID;
const HOUR = 20;   // ساعة الملخص اليومي بتوقيت القاهرة (السيرفر شغال UTC)
function cairoHour(d) { try { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(d || new Date())); } catch (e) { return (d || new Date()).getHours(); } }

function todayISO() { return new Date().toISOString().slice(0, 10); }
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
  const why = String(r.note || '').split(' · ').filter((x) => /مش معروف|مختلف/.test(x)).join(' / ') || 'محتاجة مراجعة';
  const a = age(r);
  return `بوليصة ${r.bol_id} · ${amt} · مرجع ${r.ref || '—'} · السبب: ${why}` + (a ? ' · ' + a : '');
}

let warnedEnv = false;
function envWarn() {
  if (warnedEnv) return;
  warnedEnv = true;
  const missing = [];
  if (!TOKEN()) missing.push('TELEGRAM_BOT_TOKEN');
  if (!ADMIN()) missing.push('ADMIN_CHAT_ID');
  if (!missing.length) return;
  const msg = '[payreview] إشعارات التليجرام متعطلة — متغيرات البيئة ناقصة: ' + missing.join(', ');
  try { console.error(msg); } catch (e) {}
  try { D.audit('system', 'telegram_env_missing', 'settings', 'telegram', { missing }); } catch (e) {}
}

async function tgSend(text) {
  envWarn();
  if (!TOKEN() || !ADMIN()) { try { D.audit('system', 'telegram_send_failed', 'bol_payments', null, { reason: 'env_missing' }); } catch (e) {} return false; }
  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ADMIN(), text, disable_web_page_preview: true }),
    });
    const j = await r.json().catch(() => null);
    if (!j || !j.ok) { try { console.error('[payreview] telegram send failed: ' + (j && j.description || r.status)); } catch (e) {} try { D.audit('system', 'telegram_send_failed', 'bol_payments', null, { status: r.status, desc: (j && j.description) || null }); } catch (e) {} return false; }
    return true;
  } catch (e) {
    try { console.error('[payreview] telegram send error: ' + e.message); } catch (e2) {}
    try { D.audit('system', 'telegram_send_failed', 'bol_payments', null, { error: e.message }); } catch (e2) {}
    return false;
  }
}

// بيتنادى بعد ما كولباك EasyKash يكتب صف «معلقة»
async function notifyFlagged(row, opts) {
  const dry = !!(opts && opts.dry);
  const today = todayISO();
  let firstToday = 0;
  try { firstToday = Number(D.db.prepare("SELECT COUNT(*) c FROM bol_payments WHERE status='معلقة' AND substr(created_at,1,10)=?").get(today).c) || 0; }
  catch (e) { firstToday = 1; }
  const text = 'دفعة محتاجة مراجعة\n' + line(row);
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
    const text = 'ملخص دفعات محتاجة مراجعة (' + rows.length + ')\n' + rows.slice(0, 15).map(line).join('\n') + (rows.length > 15 ? `\n… و${rows.length - 15} غيرهم` : '');
    const ok = await tgSend(text);
    if (ok && D.setSetting) D.setSetting('pay_review_digest_day', today);
  } catch (e) { console.error('payreview tick', e.message); }
}

async function route({ req, res, p, method, u, send, forbid }) {
  if (p[0] !== 'pay' || p[1] !== 'review') return false;
  if (!u) throw forbid('سجّل الدخول');
  // مراجعة الدفعات فيها مبالغ ومراجع دفع: للمالية والإدارة بس (كانت مفتوحة لأي حساب مسجّل دخول)
  { const SC = require('./scope'), EX = require('./extras'); if (!(SC.top(u) || SC.moneyBoss(u) || EX.isFin(u))) throw forbid('مراجعة الدفعات للمالية والإدارة بس'); }
  if (method !== 'GET') return false;
  const rows = pendingRows();
  send(res, 200, { count: rows.length, rows });
  return true;
}

module.exports = { route, tick, notifyFlagged, pendingCount, pendingRows };
