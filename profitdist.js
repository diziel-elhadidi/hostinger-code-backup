'use strict';
// profitdist.js — UJ-GV-3 «توزيع الأرباح» (WP-27)
// التوزيع بيتحسب من حصص الشركاء المسجّلة (partner_shares) — مفيش نسبة مكتوبة في الكود.
// المجموع بيطلع بالظبط = المبلغ الموزّع (تقريب أكبر باقي)، ومفيش توزيع لو الحصص مش ١٠٠٪.
//   GET  /api/profit-distribution?amount=&period=   { rows, total, distributed }
//   POST /api/profit-distribution                   { amount, period?, note? }  (يسجل التوزيع)
const D = require('./db');
const S = require('./partnershares');
const ROLES = ['admin', 'executive'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS profit_distributions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    period TEXT, amount REAL NOT NULL, rows_json TEXT NOT NULL,
    note TEXT, at TEXT, by_user TEXT)`);
  _ready = true;
  return true;
}

// توزيع بالمليم: كل شريك بياخد نصيبه، والباقي بيتوزع على أكبر كسور (تقريب أكبر باقي)
function compute(amount) {
  const shares = S.list().map((r) => ({ partner: r.partner, pct: +r.pct || 0 }));
  const totalPct = r2(shares.reduce((a, r) => a + r.pct, 0));
  if (!shares.length) throw err('مفيش حصص شركاء مسجّلة — التوزيع محتاج حصص');
  if (Math.abs(totalPct - 100) > 0.009) throw err('مجموع الحصص ' + totalPct + '٪ — يجب أن يكون التوزيع ١٠٠٪');
  const amt = r2(amount);
  if (!(amt > 0)) throw err('المبلغ الموزّع يجب أن يكون أكبر من صفر');
  const cents = Math.round(amt * 100);
  const raw = shares.map((r) => ({ partner: r.partner, pct: r.pct, exact: cents * r.pct / 100 }));
  const base = raw.map((r) => ({ partner: r.partner, pct: r.pct, cents: Math.floor(r.exact), frac: r.exact - Math.floor(r.exact) }));
  let left = cents - base.reduce((a, r) => a + r.cents, 0);
  const order = base.map((r, i) => ({ i, frac: r.frac })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const o of order) { if (left <= 0) break; base[o.i].cents += 1; left--; }
  const rows = base.map((r) => ({ partner: r.partner, pct: r.pct, amount: r2(r.cents / 100) }));
  return { amount: amt, total_pct: totalPct, rows, distributed: r2(rows.reduce((a, r) => a + r.amount, 0)) };
}

function record(body, u) {
  ensure();
  if (ROLES.indexOf(String((u && u.role) || '')) < 0) throw forbid('تسجيل توزيع الأرباح من الإدارة العليا بس');
  const c = compute(body && body.amount);
  const at = D.now(), by = (u && u.username) || 'system';
  const id = Number(D.db.prepare('INSERT INTO profit_distributions(period,amount,rows_json,note,at,by_user) VALUES(?,?,?,?,?,?)')
    .run(String((body && body.period) || '').slice(0, 20) || null, c.amount, JSON.stringify(c.rows), String((body && body.note) || '').slice(0, 300) || null, at, by).lastInsertRowid);
  try { D.audit(by, 'profit_distribution', 'profit_distributions', String(id), { amount: c.amount, rows: c.rows }); } catch (e) { }
  return Object.assign({ ok: true, id, at }, c);
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'profit-distribution') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET') { const q = ctx.url && ctx.url.searchParams; send(ctx.res, 200, compute(q && q.get('amount'))); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 16384); send(ctx.res, 200, record(b, u)); return true; }
  return false;
}

module.exports = { ensure, compute, record, route, ROLES };
