'use strict';
/* ============================================================================
   acqcost.js — تكلفة اكتساب العميل (UJ-AQC-6)
   المصروف بيتسجل لكل قناة وشهر، والعملاء الجدد من parties.created_at ومصدرهم
   من acquired_source (نفس مصدر acquire.js). CAC = المصروف ÷ العملاء الجدد.
   مفيش عميل جديد في القناة ⇒ CAC = null (مش صفر) — مفيش قسمة على صفر مخترعة.
   ============================================================================ */
const D = require('./db');

const CHANNELS = ['مباشر', 'كود حملة', 'ترشيح', 'تليفون', 'معرض'];
const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
const curMonth = () => nowISO().slice(0, 7);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

D.db.exec(`CREATE TABLE IF NOT EXISTS acq_spend (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,
  month TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
)`);

function addSpend({ channel, month, amount, note, by, bad }) {
  const ch = String(channel || '').trim();
  if (!ch) throw bad('اكتب القناة');
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : curMonth();
  const am = Number(amount);
  if (!Number.isFinite(am) || am < 0) throw bad('يجب أن يكون المصروف رقمًا موجبًا');
  const id = Number(D.db.prepare('INSERT INTO acq_spend(channel,month,amount,note,created_at,created_by) VALUES(?,?,?,?,?,?)')
    .run(ch, m, am, clip(note, 200) || null, nowISO(), String(by || '')).lastInsertRowid);
  try { D.audit(by, 'acq_spend', 'acq_spend', String(id), { channel: ch, month: m, amount: am }); } catch (e) {}
  return { ok: true, id };
}

function spendOf(month) {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : curMonth();
  const rows = D.db.prepare('SELECT channel, SUM(amount) s FROM acq_spend WHERE month=? GROUP BY channel').all(m);
  const by = {};
  let total = 0;
  for (const r of rows) { by[r.channel] = r2(r.s || 0); total += Number(r.s || 0); }
  return { month: m, by_channel: by, total: r2(total) };
}

// عملاء جدد في الشهر — من parties.created_at، والمصدر من acquired_source
function newClients(month) {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : curMonth();
  let rows = [];
  try {
    // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
    rows = D.db.prepare("SELECT code, name, type, acquired_source, created_at FROM parties WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND (type LIKE 'عميل%') AND substr(created_at,1,7)=?").all(m);
  } catch (e) { rows = []; }
  const by = {};
  for (const r of rows) { const s = String(r.acquired_source || '').trim() || 'مباشر'; by[s] = (by[s] || 0) + 1; }
  return { month: m, total: rows.length, by_channel: by, clients: rows.map((r) => ({ code: r.code, name: r.name, source: String(r.acquired_source || '').trim() || 'مباشر', created_at: r.created_at })) };
}

// UJ-AQC-6: التكلفة لكل قناة + الإجمالي، والقناة اللي ملهاش عملاء جديدين تبقى null
function cac(month) {
  const sp = spendOf(month), nc = newClients(month);
  const channels = Array.from(new Set([...Object.keys(sp.by_channel), ...Object.keys(nc.by_channel)]));
  const rows = channels.map((ch) => {
    const spend = sp.by_channel[ch] || 0;
    const clients = nc.by_channel[ch] || 0;
    return { channel: ch, spend: r2(spend), clients, cac: clients ? r2(spend / clients) : null };
  }).sort((a, b) => (b.spend - a.spend) || (b.clients - a.clients));
  return {
    month: nc.month, rows,
    totals: { spend: sp.total, clients: nc.total, cac: nc.total ? r2(sp.total / nc.total) : null },
    unallocated_spend: r2(channels.reduce((a, ch) => a + ((nc.by_channel[ch] || 0) ? 0 : (sp.by_channel[ch] || 0)), 0)),
  };
}

// سلسلة زمنية: آخر n شهر
function series(months) {
  const n = Math.min(Math.max(+months || 6, 1), 24);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i);
    const m = d.toISOString().slice(0, 7);
    const c = cac(m);
    out.push({ month: m, spend: c.totals.spend, clients: c.totals.clients, cac: c.totals.cac });
  }
  return out;
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'acq-cost') return false;
  if (!u) throw forbid('سجّل الدخول');
  const staff = ['admin', 'executive', 'data', 'finance', 'accountant', 'sales'].includes(String(u.role || ''));
  if (!staff) throw forbid('تكلفة الاكتساب للإدارة والمالية والمبيعات');
  if (method === 'GET' && !p[1]) {
    const month = ctx.url && ctx.url.searchParams.get('month');
    if (ctx.url && ctx.url.searchParams.get('series')) return send(ctx.res, 200, { series: series(ctx.url.searchParams.get('series')), channels: CHANNELS }), true;
    return send(ctx.res, 200, Object.assign({ channels: CHANNELS }, cac(month))), true;
  }
  if (method === 'POST' && p[1] === 'spend') { const b = (await readBody(ctx.req, 4000)) || {}; return send(ctx.res, 200, addSpend({ channel: b.channel, month: b.month, amount: b.amount, note: b.note, by: u.username, bad })), true; }
  throw nf('مسار تكلفة الاكتساب غير معروف');
}

module.exports = { CHANNELS, addSpend, spendOf, newClients, cac, series, route };
