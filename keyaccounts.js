'use strict';
// keyaccounts.js — كبار العملاء (بنود UJ-KA-3 · UJ-KA-8 · UJ-KA-10)
//   ٣) أولوية الإسناد: نقلة العميل الكبير بتاخد الأولوية في طابور الإسناد وفي ترتيب الاقتراحات.
//   ٨) بوابة تقارير خاصة: العميل الكبير بيشوف تقريره هو بس (مفيش عميل يشوف عميل)، والبوابة مقفولة على غير كبار العملاء.
//   ١٠) تقرير كبار العملاء للإدارة: عدد النقلات، الإيراد، الالتزام بالمواعيد، متوسط سعر النقلة، آخر نقلة.
//
// التصنيف مصدره parties.tier (الموجود في النظام) وقايمة التصنيفات اللي بيديرها المالك في الإعدادات
// (settings.key_accounts.tiers). مفيش تصنيف ولا رقم مكتوب في الكود، ومفيش أي إجراء مالي من هنا — تقارير وقراءة بس.
const D = require('./db');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();

function ensure() {
  // جدول التصنيفات الاحتياطي: لو المالك ضبط التصنيفات في الإعدادات، دي هي المرجع. الجدول ده للإضافات السريعة من الشاشة.
  D.db.exec(`CREATE TABLE IF NOT EXISTS key_tiers(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, name_en TEXT,
    priority INTEGER NOT NULL DEFAULT 1, note TEXT, created_at TEXT, created_by TEXT)`);
  return true;
}
function cfg() { const s = (D.getSettings() || {}).key_accounts || {}; return s && typeof s === 'object' ? s : {}; }
// قايمة التصنيفات: من الإعدادات (key_accounts.tiers) أو من الجدول. فاضية = مفيش تصنيف مضبوط بعد.
function tiers() {
  ensure();
  const fromSettings = Array.isArray(cfg().tiers) ? cfg().tiers.map((x) => String(x == null ? '' : (x && x.name) || x).trim()).filter(Boolean) : [];
  let fromTable = [];
  try { fromTable = D.db.prepare('SELECT name, priority FROM key_tiers ORDER BY priority, name').all().map((r) => r.name); } catch (e) { fromTable = []; }
  return [...new Set([...fromSettings, ...fromTable])];
}
function tierPriority(tier) {
  ensure();
  try { const r = D.db.prepare('SELECT priority FROM key_tiers WHERE name=?').get(String(tier || '')); if (r) return +r.priority || 1; } catch (e) { }
  const list = Array.isArray(cfg().tiers) ? cfg().tiers : [];
  const i = list.findIndex((x) => norm((x && x.name) || x) === norm(tier));
  return i >= 0 ? i + 1 : 1;
}
// 2026-12-20: «AND» كانت ناقصة في استعلامين — لما D.noTest ترجّع سلسلة فاضية (بيئة التيست) الاستعلام يتكسر
// ويرجع null، فالشاشة تقول «العميل غير موجود» والتقرير يفضل فاضي.
function partyOf(code) { try { return D.db.prepare('SELECT code, name, name_ar, name_en, type, tier, status, credit_limit, credit_days FROM parties WHERE 1=1' + D.noTest('parties') + ' AND code=?').get(String(code || '')) || null; } catch (e) { return null; } }
// بند ٣: هل العميل كبير؟ وبأي تصنيف
function isKey(clientCode) {
  const p = partyOf(clientCode);
  if (!p) return { key: false, tier: null, party: null, why: 'العميل غير موجود' };
  const t = String(p.tier == null ? '' : p.tier).trim();
  const list = tiers();
  if (!list.length) return { key: false, tier: t || null, party: p, why: 'مفيش تصنيفات كبار عملاء مضبوطة في الإعدادات' };
  const hit = list.some((x) => norm(x) === norm(t));
  return { key: !!t && hit, tier: t || null, party: p, priority: t ? tierPriority(t) : null };
}
// ترتيب الإسناد: ١ لكبار العملاء (وبترتيب تصنيفهم)، ٢ للباقي
function priorityRank(clientCode) { const k = isKey(clientCode); return k.key ? (k.priority || 1) : 999; }
// مساعد ترتيب لأي طابور: بيثبّت كبار العملاء فوق ويسيب الترتيب الداخلي زي ما هو
function orderForAssignment(rows, keyOf) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  const key = typeof keyOf === 'function' ? keyOf : (r) => (r && (r.client || r.party || r.client_code));
  return list.map((r, i) => ({ r, i, k: priorityRank(key(r)) }))
    .sort((a, b) => (a.k - b.k) || (a.i - b.i)).map((x) => x.r);
}

// ---------- حساب أرقام العميل ----------
function opsOf(client) {
  try { const K = require('./compute'); const c = K.computeAll(); const ops = (c && c.R && c.R.operations) || []; return ops.filter((o) => o && String(o.client || '') === String(client || '')); } catch (e) { return []; }
}
const isActive = (o) => o && o.status !== 'ملغاة' && o.status !== 'ملغي';
function metrics(client) {
  const ops = opsOf(client);
  const active = ops.filter(isActive);
  const base = 'EGP';
  const revenue = active.reduce((s, o) => s + (o.c_cur === base ? num(o.client_price) : 0), 0);
  const priced = active.filter((o) => o.c_cur === base && num(o.client_price) > 0);
  const fin = active.filter((o) => o._fin);
  const onTime = fin.filter((o) => String(o.on_time || '') === 'نعم').length;
  const late = fin.filter((o) => String(o.on_time || '') === 'لا').length;
  const last = active.map((o) => String(o.delivery_date || o.start_date || '')).filter(Boolean).sort().pop() || null;
  const p = partyOf(client) || {};
  return {
    client, name: p.name_ar || p.name || null, tier: p.tier || null, status: p.status || null,
    trips: active.length, finished: fin.length, revenue: r2(revenue),
    avg_price: priced.length ? r2(revenue / priced.length) : null,
    on_time: onTime, late: late,
    on_time_pct: (onTime + late) > 0 ? +((onTime / (onTime + late)) * 100).toFixed(1) : null,
    last_trip: last, credit_limit: p.credit_limit != null ? +p.credit_limit : null, credit_days: p.credit_days != null ? +p.credit_days : null,
  };
}

// ---------- بند ١٠: تقرير كبار العملاء ----------
function report() {
  ensure();
  const list = tiers();
  let parties = [];
  try { parties = D.db.prepare("SELECT code, name, name_ar, tier, status FROM parties WHERE 1=1" + D.noTest('parties') + " AND COALESCE(tier,'') <> '' ORDER BY code").all(); } catch (e) { parties = []; }
  const rows = parties.filter((p) => list.some((x) => norm(x) === norm(p.tier))).map((p) => metrics(p.code));
  rows.sort((a, b) => (b.revenue - a.revenue) || (b.trips - a.trips));
  const t = rows.reduce((a, x) => ({ clients: a.clients + 1, trips: a.trips + x.trips, revenue: r2(a.revenue + x.revenue), on_time: a.on_time + x.on_time, late: a.late + x.late }), { clients: 0, trips: 0, revenue: 0, on_time: 0, late: 0 });
  return { at: D.now(), tiers: list, rows, totals: t,
    rule: 'كبار العملاء = الأطراف اللي تصنيفها (parties.tier) موجود في قايمة تصنيفات كبار العملاء في الإعدادات. الأرقام من النقلات المسجّلة بس.' };
}

// ---------- بند ٨: بوابة تقارير العميل ----------
// العميل بيشوف تقريره هو فقط. غير كبار العملاء = البوابة مقفولة برسالة مفهومة (مش 404 صامت).
function myReport(u) {
  if (!u) { const e = new Error('سجّل الدخول الأول'); e.status = 401; throw e; }
  const code = String(u.party || '').trim();
  const k = isKey(code);
  if (!code) { const e = new Error('الحساب ده مش مربوط بعميل — بوابة التقارير لعملاء الشركة.'); e.status = 403; throw e; }
  if (!k.key) {
    const e = new Error('بوابة التقارير الخاصة بكبار العملاء. حسابك مش مصنّف كبير عملاء' + (k.tier ? ' (تصنيفك: ' + k.tier + ')' : '') + ' — كلّم مدير حسابك لو التصنيف غلط.');
    e.status = 403; throw e;
  }
  const m = metrics(code);
  const ops = opsOf(code).filter(isActive).map((o) => ({ code: o.code, from: o.from_place || null, to: o.to_place || null, date: o.delivery_date || o.start_date || null, status: o.status || null, price: o.c_cur === 'EGP' ? (o.client_price != null ? r2(num(o.client_price)) : null) : null, on_time: o._fin ? (o.on_time || null) : null }));
  return { ok: true, client: m, trips: ops.slice(0, 200), note: 'التقرير ده بيخص حسابك بس. الأرقام من النقلات المسجّلة، والأسعار بعملة الجنيه.' };
}

// ---------- الإدارة ----------
const OWNERISH = (u) => { try { return require('./itperms').isOwner(u) === true; } catch (e) { return false; } };
const canWrite = (u) => !!u && (OWNERISH(u) || ['admin', 'executive'].includes(String(u.role)));
const canRead = (u) => !!u && (canWrite(u) || ['sales', 'operations', 'accountant', 'fin_mgr', 'reports', 'followup'].includes(String(u.role)));

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'key-accounts') return false;
  const sub = p[1] || '';
  if (method === 'GET') {
    if (sub === 'my-report') return send(res, 200, myReport(u)), true;      // بند ٨ — العميل نفسه
    if (sub === 'report') { if (!canRead(u)) throw forbid('تقرير كبار العملاء للإدارة والمبيعات والمالية'); return send(res, 200, report()), true; }   // بند ١٠
    if (sub === 'tiers') return send(res, 200, { tiers: tiers(), can_write: canWrite(u) }), true;
    if (sub === 'priority') { const code = url.searchParams.get('client') || ''; return send(res, 200, { client: code, rank: priorityRank(code), state: isKey(code) }), true; }
    if (sub === 'mine') { const code = String(u && u.party || ''); return send(res, 200, { client: code, state: isKey(code) }), true; }
    throw nf();
  }
  if (method !== 'POST') throw nf();
  if (!canWrite(u)) throw forbid('إدارة تصنيفات كبار العملاء للمالك أو الأدمن');
  const b = (await readBody(req)) || {};
  if (sub === 'tiers') {
    ensure();
    const name = String(b.name || '').trim().slice(0, 40); if (!name) { const e = new Error('اسم التصنيف مطلوب'); e.status = 400; throw e; }
    const pri = b.priority != null && +b.priority > 0 ? Math.round(+b.priority) : 1;
    D.db.prepare('INSERT INTO key_tiers(name,name_en,priority,note,created_at,created_by) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET name_en=excluded.name_en, priority=excluded.priority, note=excluded.note')
      .run(name, String(b.name_en || '').slice(0, 40) || null, pri, String(b.note || '').slice(0, 200) || null, D.now(), (u && u.username) || 'system');
    try { D.audit(u.username, 'key_tier_save', 'key_tiers', name, { priority: pri }); } catch (e) { }
    D.bump();
    return send(res, 200, { ok: true, tiers: tiers() }), true;
  }
  throw nf();
}

ensure();
module.exports = { ensure, cfg, tiers, tierPriority, isKey, priorityRank, orderForAssignment, metrics, report, myReport, route, canWrite, canRead };
