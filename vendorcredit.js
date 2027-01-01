'use strict';
// ============================================================================
// vendorcredit.js — P40 · VENDOR-CREDIT-LIMIT: سقف ائتمان للمزود
//   سقف بيتحدد لكل مزود، والباقي المتاح = السقف − المستحق المفتوح عليه (فواتير مش مدفوعة)،
//   وبوابة بتمنع أي طلب جديد يعدّي السقف، وتنبيه لما يقرب من السقف، وتقرير بالسقوف والمستخدم منها.
//
//   GET  /api/vendor-admin/credit                      تقرير: كل مزود بسقفه ومستخدمه وباقيه
//   GET  /api/vendor-admin/credit/check?party=&amount=  بوابة: هل الطلب ده يعدّي السقف
//   POST /api/vendor-admin/credit/limit                { party, limit, warn_pct } — للإدارة بس
//
// VENDOR-CREDIT-LIMIT-PERM: تعديل السقف لمدير النظام/التنفيذي بس (فلوس) — المزود مايعدّلش سقفه.
// VENDOR-CREDIT-LIMIT-NOTIF: تنبيه للمزود لما المستخدم يوصل نسبة التحذير (افتراضي ٧٠٪) — مرة واحدة لكل عبور.
// ============================================================================
const D = require('./db');

const ADMINS = ['admin', 'executive'];
const NO_LIMIT = 'بدون سقف', INSIDE = 'داخل السقف', NEAR = 'قرب السقف', OVER = 'تجاوز';
const PAID = ['مدفوعة', 'paid', 'مسددة', 'ملغاة', 'مرفوضة', 'مصححة'];

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_credit_limits (
  party TEXT PRIMARY KEY,
  limit_amount REAL NOT NULL DEFAULT 0,
  warn_pct INTEGER NOT NULL DEFAULT 70,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_credit_alerts (
  party TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(party, kind)
)`);

function vendorRow(code) { return D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(clip(code, 40), 'مورد') || null; }

// المستحق المفتوح على المزود = فواتير مش مدفوعة (نفس مصدر التقارير المالية)
function usedOf(party) {
  try {
    const q = PAID.map(() => '?').join(',');
    const r = D.db.prepare(`SELECT COALESCE(SUM(total),0) AS s FROM invoices WHERE party_code=? AND COALESCE(status,'') NOT IN (${q})`).get(clip(party, 40), ...PAID);
    return r2(r && r.s);
  } catch (e) { return 0; }
}

function limitRow(party) { return D.db.prepare('SELECT * FROM vendor_credit_limits WHERE party=?').get(clip(party, 40)) || null; }

function stateOf(party) {
  const l = limitRow(party); const limit = l ? r2(l.limit_amount) : 0; const used = usedOf(party);
  const remaining = limit > 0 ? r2(limit - used) : null;
  const pct = limit > 0 ? Math.round((used / limit) * 100) : null;
  const status = limit <= 0 ? NO_LIMIT : (used > limit ? OVER : (pct >= (l && l.warn_pct ? l.warn_pct : 70) ? NEAR : INSIDE));
  const v = vendorRow(party) || {};
  return { party: clip(party, 40), name: v.name || null, limit, used, remaining, pct, status, warn_pct: l ? l.warn_pct : null, set_by: l ? l.set_by : null, set_at: l ? l.set_at : null };
}

function notifyParty(code, title, body, tag) {
  try { const NT = require('./notify'); const ids = NT.party(code) || []; if (ids.length) NT.safe(() => NT.notify(ids, { title, body, tag, type: 'account', url: '/supplier/#/home' })); return ids.length; } catch (e) { return 0; }
}

function setLimit(body, u) {
  if (!u || !ADMINS.includes(u.role)) throw forbid('سقف ائتمان المزود لمدير النظام أو التنفيذي بس');
  const party = clip(body && body.party, 40);
  if (!party) throw err('كود المزود مطلوب');
  if (!vendorRow(party)) throw nf('مزود غير موجود: ' + party);
  const amount = Number(body && body.limit);
  if (!Number.isFinite(amount) || amount < 0) throw err('السقف يجب أن يكون رقم صفر أو أكبر');
  const warn = body && body.warn_pct != null ? Number(body.warn_pct) : 70;
  if (!Number.isFinite(warn) || warn < 1 || warn > 100) throw err('نسبة التحذير من ١ لـ١٠٠');
  const now = D.now();
  D.db.prepare(`INSERT INTO vendor_credit_limits(party,limit_amount,warn_pct,set_by,set_at,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(party) DO UPDATE SET limit_amount=excluded.limit_amount, warn_pct=excluded.warn_pct, set_by=excluded.set_by, set_at=excluded.set_at, updated_at=excluded.updated_at`)
    .run(party, r2(amount), Math.round(warn), u.username || u.name || null, now, now);
  D.db.prepare('DELETE FROM vendor_credit_alerts WHERE party=?').run(party);   // سقف جديد = نافذة تنبيه جديدة
  try { D.audit(u.username || 'system', 'vendor_credit_limit_set', 'parties', party, { limit: r2(amount), warn_pct: Math.round(warn) }); } catch (e) { }
  return stateOf(party);
}

// بوابة: هل مبلغ جديد على المزود يعدّي السقف؟
function gate(party, amount) {
  const st = stateOf(party); const add = r2(amount || 0);
  if (st.limit <= 0) return Object.assign({ ok: true, reason: 'بدون سقف' }, st);
  const would = r2(st.used + add);
  if (would > st.limit) return Object.assign({ ok: false, reason: 'السقف اتعدى: المستخدم ' + st.used + ' + المطلوب ' + add + ' أكبر من السقف ' + st.limit }, st, { would });
  return Object.assign({ ok: true, reason: 'داخل السقف' }, st, { would });
}

// تنبيه مرة واحدة لكل عبور لنسبة التحذير
function warnIfNear(party) {
  const st = stateOf(party);
  if (st.limit <= 0 || st.pct == null) return null;
  if (st.pct < (st.warn_pct || 70)) return null;
  const seen = D.db.prepare("SELECT 1 AS x FROM vendor_credit_alerts WHERE party=? AND kind='near'").get(st.party);
  if (seen) return null;
  D.db.prepare("INSERT INTO vendor_credit_alerts(party,kind,sent_at) VALUES(?,?,?)").run(st.party, 'near', D.now());
  notifyParty(st.party, 'قربت من سقف الائتمان', 'المستخدم من سقفك ' + st.used + ' من ' + st.limit + ' (' + st.pct + '%). الطلبات الجديدة بعد تجاوز السقف هتترفض.', 'vendor-credit-near-' + st.party);
  return st;
}

function report() {
  const rows = D.db.prepare("SELECT code,name FROM parties WHERE type=? ORDER BY code").all('مورد');
  const out = rows.map((p) => stateOf(p.code));
  const withLimit = out.filter((x) => x.limit > 0);
  return {
    rows: out,
    totals: {
      vendors: out.length, with_limit: withLimit.length, no_limit: out.length - withLimit.length,
      over: out.filter((x) => x.status === OVER).length, near: out.filter((x) => x.status === NEAR).length,
      limit_sum: r2(withLimit.reduce((a, x) => a + x.limit, 0)), used_sum: r2(withLimit.reduce((a, x) => a + x.used, 0)),
    },
  };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'credit') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && !p[2]) {
    if (!ADMINS.includes(u.role)) throw forbid('تقرير سقوف المزودين للإدارة بس');
    send(ctx.res, 200, report()); return true;
  }
  if (method === 'GET' && p[2] === 'check') {
    const q = ctx.url && ctx.url.searchParams;
    const party = q && q.get('party'); const amount = q && q.get('amount');
    if (!party) throw err('party مطلوب');
    const g = gate(party, amount);
    if (!ADMINS.includes(u.role) && !(u.role === 'portal' && String(u.party || '') === String(party))) throw forbid('فحص سقف مزود تاني للإدارة بس');
    send(ctx.res, 200, g); return true;
  }
  if (method === 'POST' && p[2] === 'limit') { send(ctx.res, 200, setLimit(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, setLimit, gate, stateOf, report, warnIfNear, usedOf, ADMINS, NO_LIMIT, INSIDE, NEAR, OVER };
