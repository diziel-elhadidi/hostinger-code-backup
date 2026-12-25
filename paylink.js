'use strict';
// روابط الدفع — EasyKash: إنشاء لينك دفع لبوليصة، قايمة اللينكات، واستعلام عن الحالة.
// كل النصوص الظاهرة بتتقرا من ملف واحد في مجلد البيانات: paylink-texts.json (كود -> نص).
// لا أي نص عربي في الكود نفسه، ولا أي مفتاح في الكود: المفتاح من EASYKASH_API_KEY.
const fs = require('node:fs'), path = require('node:path');
const D = require('./db');
const EK = require('./easykash');
const M = require('./meta');

const TEXTS_FILE = path.join(D.DATA_DIR, 'paylink-texts.json');
function texts() { try { const j = JSON.parse(fs.readFileSync(TEXTS_FILE, 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; } }
function t(code) { const s = texts()[code]; return typeof s === 'string' && s ? s : code; }

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS bol_pay_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL,
    bol_no TEXT,
    milestone TEXT NOT NULL,
    amount REAL NOT NULL,
    cur TEXT NOT NULL DEFAULT 'EGP',
    product_code TEXT,
    redirect_url TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    provider TEXT NOT NULL DEFAULT 'easykash',
    created_by TEXT,
    created_at TEXT NOT NULL,
    checked_at TEXT,
    raw TEXT,
    UNIQUE (product_code));`);
  const cols = D.db.prepare("SELECT name FROM pragma_table_info('bol_pay_links')").all().map(r => r.name);
  if (!cols.includes('pay_token')) D.db.exec('ALTER TABLE bol_pay_links ADD COLUMN pay_token TEXT');
  //   عمود رسم المزود على الدفعات: الفرق بين ما دفعه العميل والمستحق (يظهر في التقارير)
  try { const pc = D.db.prepare("SELECT name FROM pragma_table_info('bol_payments')").all().map(r => r.name); if (!pc.includes('fee')) D.db.exec('ALTER TABLE bol_payments ADD COLUMN fee REAL'); } catch (e) {}
  // EASYCASH-FEE-NOT-ON-CLIENT (٢٥ ديسمبر ٢٠٢٦): رسم المزود على العميل بيتخزن على لينك الدفع نفسه —
  // amount = المستحق و fee = الرسم، والمطلوب من العميل = الاتنين. قراءة واحدة للمصدر، مفيش حساب مرتين.
  try { const lc = D.db.prepare("SELECT name FROM pragma_table_info('bol_pay_links')").all().map(r => r.name); if (!lc.includes('fee')) D.db.exec('ALTER TABLE bol_pay_links ADD COLUMN fee REAL'); } catch (e) {}
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS bol_pay_links_token ON bol_pay_links(pay_token)');
}

const apiKey = () => String(process.env.EASYKASH_API_KEY || '').trim();

function cfg() {
  const S = D.getSettings() || {};
  const arr = (v, def) => Array.isArray(v) ? v : (typeof v === 'string' && v ? v.split(',').map(s => s.trim()) : def);
  return {
    enabled: S.paylink_enabled === true || S.paylink_enabled === 1 || S.paylink_enabled === '1',
    createRoles: arr(S.paylink_create_roles, M.FINANCE),
    readRoles: arr(S.paylink_read_roles, [...M.FINANCE, 'operations', 'sales']),
    redirectBase: String(S.paylink_redirect_base || '').trim(),
  };
}

// EASYCASH-FEE-NOT-ON-CLIENT (قرار محمد ٢٥ ديسمبر · عبر main): الرسم يتحسب من إعداد واحد ويظهر للعميل
// كسطر منفصل قبل الدفع. الافتراضي ٠ = مفيش رسم لحد ما محمد يحدد النسبة. مفيش أثر على أي مبلغ مخزّن قديم:
// الرسم بيتحسب وقت العرض/إنشاء اللينك بس.
function feePct() { const v = Number((D.getSettings() || {}).easykash_fee_pct); return Number.isFinite(v) && v >= 0 && v <= 20 ? v : 0; }   // ٠..٢٠ (٠ = مفيش رسم) — الحدود متطابقة مع فحص الإعداد في server.js
function feeFor(amount) { const a = Number(amount); if (!Number.isFinite(a) || a <= 0) return 0; return Math.round(a * feePct()) / 100; }
const MIN_AMOUNT_DEFAULT = 5;   // قرار محمد 2026-12-08 (عبر Main): أقل مبلغ بنستخدمه في روابط الدفع 5 جنيه
function minAmount() { const v = Number((D.getSettings() || {}).paylink_min_amount); return Number.isFinite(v) && v > 0 ? v : MIN_AMOUNT_DEFAULT; }
function minAmountErr() { const e = err(400, 'MIN_AMOUNT'); const tpl = texts().MIN_AMOUNT || 'أقل مبلغ مسموح {} جنيه.'; e.message = String(tpl).replace('{}', String(minAmount())); return e; }
function err(status, code) { const e = new Error(t(code)); e.status = status; e.code = code; return e; }

function bolRow(key) {
  const k = String(key == null ? '' : key).trim();
  if (!k) return null;
  if (/^\d+$/.test(k)) return D.db.prepare('SELECT * FROM bols WHERE id=?').get(Number(k)) || null;   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  return D.db.prepare('SELECT * FROM bols WHERE bol_no=?').get(k) || null;   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
}

function bolMoney(b) {
  try { const s = JSON.parse(b.snapshot || '{}'); const m = s.money || s; const tot = Number(m.client_prevat); return Number.isFinite(tot) && tot > 0 ? tot : null; } catch (e) { return null; }
}

function paidOn(bolId) { try { return Number(D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة'").get(bolId).s) || 0; } catch (e) { return 0; } }

function dueFor(b, milestone) {
  const total = bolMoney(b);
  if (total == null) return null;
  return EK.milestoneDue({ total, paidTotal: paidOn(b.id), milestone });
}

const BLOCKED_DEFAULT = ['مسودة', 'ملغاة', 'ملغي', 'draft', 'cancelled', 'canceled'];
function blockedStatuses() { const v = (D.getSettings() || {}).paylink_blocked_statuses; return Array.isArray(v) ? v : BLOCKED_DEFAULT; }

function linkRow(code) { return D.db.prepare('SELECT * FROM bol_pay_links WHERE product_code=?').get(String(code || '')) || null; }

async function create({ key, milestone, amount, user, cfgv }) {
  const b = bolRow(key);
  if (!b) throw err(404, 'BOL_NOT_FOUND');
  if (blockedStatuses().includes(String(b.status || ''))) throw err(400, 'BOL_NOT_PAYABLE');
  if (!Object.prototype.hasOwnProperty.call(EK.MILESTONES, String(milestone || ''))) throw err(400, 'BAD_MILESTONE');
  let value;
  if (amount == null || amount === '') {
    const due = dueFor(b, milestone);
    if (due == null) throw err(400, 'NOTHING_DUE');
    value = due;
  } else {
    value = Number(amount);
    if (!(value > 0)) throw err(400, 'BAD_AMOUNT');
  }
  value = Math.round(value * 100) / 100;
  if (!(value > 0)) throw err(400, 'NOTHING_DUE');
  if (value < minAmount()) throw minAmountErr();   // التحقق عندنا قبل أن نرسل لإيزي كاش: لا مبالغ أقل من الحد الأدنى

  const k = apiKey();
  if (!k) throw err(503, 'NO_KEY');
  // الرسم على العميل: المطلوب في لينك الدفع = المستحق + الرسم، والمستحق نفسه بيتخزن لوحده
  // عشان تأكيد الدفع يقارن بالمستحق فيتسجل الرسم مرة واحدة في bol_payments.fee (مش مرتين).
  const fee = feeFor(value); const charge = Math.round((value + fee) * 100) / 100;
  const base = cfgv.redirectBase || String(process.env.PUBLIC_URL || '').trim() || 'https://test.diziel.app';
  const token = require('node:crypto').randomBytes(16).toString('hex');
  let out;
  try {
    out = await EK.createPayLink({
      apiKey: k,
      amount: charge,
      currency: 'EGP',
      name: 'Diziel',
      email: 'diziel.eg@gmail.com',
      mobile: '01000000000',
      redirectUrl: base.replace(/\/+$/, '') + '/pay/result?t=' + token,
      customerReference: EK.milestoneRef(b.id, milestone),
    });
  } catch (e) { throw err(502, 'CREATE_FAILED'); }
  const now = new Date().toISOString();
  D.db.prepare('INSERT INTO bol_pay_links(bol_id,bol_no,milestone,amount,fee,cur,product_code,redirect_url,status,provider,created_by,created_at,raw,pay_token) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(b.id, b.bol_no || null, String(milestone), value, fee, 'EGP', out.productCode || null, out.redirectUrl || null, 'created', 'easykash', user ? user.username : null, now, JSON.stringify(out.request || {}).slice(0, 2000), token);
  D.audit(user ? user.username : 'system', 'paylink_create', 'bol_pay_links', out.productCode || '', { bol: b.bol_no || b.id, milestone: String(milestone), amount: value, fee, charge });
  return { ok: true, product_code: out.productCode, url: out.redirectUrl, result_url: base.replace(/\/+$/, '') + '/pay/result?t=' + token, amount: value, fee, total: charge, milestone: String(milestone), bol: b.bol_no || b.id };
}

async function inquire({ code, user }) {
  const row = linkRow(code);
  if (!row) throw err(404, 'LINK_NOT_FOUND');
  const k = apiKey();
  if (!k) throw err(503, 'NO_KEY');
  let data;
  try { data = await EK.inquire({ apiKey: k, customerReference: EK.milestoneRef(row.bol_id, row.milestone) }); }
  catch (e) { throw err(502, 'INQUIRE_FAILED'); }
  const status = String((data && (data.status || data.Status)) || '').toLowerCase() === 'paid' ? 'paid' : (row.status || 'created');
  D.db.prepare('UPDATE bol_pay_links SET status=?, checked_at=?, raw=? WHERE product_code=?').run(status, new Date().toISOString(), JSON.stringify(data || {}).slice(0, 2000), row.product_code);
  D.audit(user ? user.username : 'system', 'paylink_inquire', 'bol_pay_links', row.product_code, { status: status });
  return { ok: true, product_code: row.product_code, status, provider: data || null };
}

async function routeInner({ req, res, url, p, method, u, send, readBody }) {
  if (p[0] !== 'pay' || p[1] !== 'link') return false;
  ensure();
  const C = cfg();
  const need = (roles) => { if (!u || !roles.includes(u.role)) throw err(403, 'FORBIDDEN'); };
  if (p.length === 2 && method === 'POST') {
    need(C.createRoles);
    { const EXT = require('./extgates'); if (!EXT.enabled('WALLET_PAYOUT')) return send(res, 409, EXT.notAvailable('WALLET_PAYOUT')), true; }   // بند خارجي ٨: محفظة السواق والدفع الفوري محتاجة شريك دفع وترخيص
    require('./finpermit').check(u, 'paylink');
    const b = await readBody(req);
    const out = await create({ key: b.bol || b.bol_id || b.bol_no, milestone: b.milestone, amount: b.amount, user: u, cfgv: C });
    return send(res, 200, out), true;
  }
  if (p.length === 3 && method === 'GET') {
    need(C.readRoles);
    const b = bolRow(p[2]); if (!b) throw err(404, 'BOL_NOT_FOUND');
    const rows = D.db.prepare('SELECT product_code, milestone, amount, cur, status, redirect_url, created_at, checked_at FROM bol_pay_links WHERE bol_id=? ORDER BY id DESC').all(b.id);
    return send(res, 200, { bol: b.bol_no || b.id, due: { deposit: dueFor(b, 'deposit'), half: dueFor(b, 'half'), balance: dueFor(b, 'balance') }, links: rows }), true;
  }
  if (p.length === 4 && p[3] === 'inquire' && method === 'POST') {
    need(C.createRoles);
    require('./finpermit').check(u, 'paylink');
    const out = await inquire({ code: p[2], user: u });
    return send(res, 200, out), true;
  }
  return false;
}

// أي فشل في مسار الدفع يرجع للعميل بكود HTTP ورسالة مفهومة — لا 500 داخلي
async function route(ctx) {
  try { return await routeInner(ctx); }
  catch (e) {
    const HE = ctx && ctx.HttpErr;
    if (HE && e && Number.isInteger(e.status) && e.status >= 400 && e.status < 600 && !(e instanceof HE)) throw new HE(e.status, e.message);
    throw e;
  }
}

function stateOf(row) {
  if (!row) return 'not_found';
  if (row.status === 'paid') return 'paid';
  if (row.status === 'failed' || row.status === 'cancelled') return 'failed';
  try {
    const p = D.db.prepare("SELECT 1 FROM bol_payments WHERE bol_id=? AND operation=? AND status=? AND created_at>=? LIMIT 1")
      .get(row.bol_id, row.milestone, 'مدفوعة', row.created_at);
    if (p) return 'paid';
  } catch (e) { }
  return 'pending';
}

const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function moneyLine(row) {
  const M2 = texts();
  const cur = String(row.cur || 'EGP').toUpperCase();
  const n = Number(row.amount || 0);
  const txt = n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tpl = M2.RESULT_AMOUNT || '{} {}';
  const parts = tpl.split('{}');
  return esc(parts[0] || '') + esc(txt) + esc(parts[1] || '') + esc(cur) + esc(parts[2] || '');
}

function resultHtml(state, rowForHtml) {
  const M2 = texts();
  const T = (k) => esc(M2[k] || '');
  const map = {
    paid: { head: T('RESULT_PAID_TITLE'), body: T('RESULT_PAID_BODY'), color: '#1a7f37', btn: '' },
    pending: { head: T('RESULT_PENDING_TITLE'), body: T('RESULT_PENDING_BODY'), color: '#9a6700', btn: T('RESULT_REFRESH') },
    failed: { head: T('RESULT_FAILED_TITLE'), body: T('RESULT_FAILED_BODY'), color: '#b42318', btn: '' },
    not_found: { head: T('LINK_NOT_FOUND'), body: '', color: '#57606a', btn: '' },
  };
  const v = map[state] || map.failed;
  const amt = (state === 'paid' || state === 'pending' || state === 'failed') && rowForHtml ? moneyLine(rowForHtml) : '';
  const btn = v.btn ? `<button onclick="location.reload()" style="margin-top:18px;padding:10px 22px;border:0;border-radius:8px;background:#111;color:#fff;font:inherit;cursor:pointer">${v.btn}</button>` : '';
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${T('RESULT_TITLE')}</title>
<body style="margin:0;background:#f6f7f9;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center">
<div style="background:#fff;max-width:440px;width:92%;border-radius:14px;padding:34px 26px;box-shadow:0 2px 14px rgba(0,0,0,.07);text-align:center">
<div style="width:54px;height:54px;border-radius:50%;margin:0 auto 16px;background:${v.color};opacity:.12"></div>
<h1 style="margin:0 0 10px;font-size:21px;color:${v.color}">${v.head}</h1>
<p style="margin:0;font-size:15px;line-height:1.7;color:#3d4450">${v.body}</p>${amt ? `<p style="margin:14px 0 0;font-size:16px;font-weight:600;color:#111">${amt}</p>` : ''}${btn}
<p style="margin:26px 0 0;font-size:12px;color:#8b949e">${T('RESULT_BRAND')}</p>
</div></body></html>`;
}

function publicRoute({ req, res, url }) {
  if (url.pathname !== '/pay/result') return false;
  if (String(req.method || 'GET').toUpperCase() !== 'GET') {
    res.writeHead(405, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'method_not_allowed' }));
    return true;
  }
  ensure();
  const token = String(url.searchParams.get('t') || '').trim();
  let row = null;
  if (/^[a-f0-9]{16,64}$/i.test(token)) row = D.db.prepare('SELECT * FROM bol_pay_links WHERE pay_token=?').get(token) || null;
  const state = stateOf(row);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
  res.end(resultHtml(state, row));
  return true;
}

module.exports = { route, publicRoute, ensure, create, inquire, cfg, t, stateOf, TEXTS_FILE, feePct, feeFor };
