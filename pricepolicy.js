'use strict';
// pricepolicy.js — سياسة السعر (بنود UJ-RT-4 · UJ-RT-5 · UJ-RT-6 · UJ-RT-8)
//   ٤) حد أدنى للسعر لكل خط — تحت الحد = مرفوض، مفيش استثناء من الشاشة.
//   ٥) البيع تحت المرجع (سعر القايمة أو السعر الخاص للعميل) = موافقة بشرية مسجّلة على نفس السطر ونفس السعر.
//   ٦) تقرير انحراف الأسعار: السعر الفعلي جمب المرجع، بالفرق والنسبة، من السجلات القائمة.
//   ٨) سعر خاص لكل عميل كقاعدة: بيبقى هو المرجع للعميل ده، والانحراف بيتقاس عليه.
//
// القواعد الملتزم بها: صفر رقم مكتوب في الكود (كل حد/سقف/مدة من settings.price_policy أو من صف بيديره المالك)،
// وصفر إجراء مالي تلقائي (الموافقة قرار بشري مسجّل باسم صاحبه ووقته). الكود بيقرأ من الجداول القائمة
// (price_lists / price_list_items / price_log / sales_quotes) وما بيكرّرش أي منها.
const D = require('./db');
const PLL = require('./pricelayer');

const norm = (s) => PLL.norm(s);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const nowISO = () => D.now();

// ---------- التجهيز ----------
function ensure() {
  // حد أدنى لكل خط. الفاضي في from/truck/currency = «أي» (العمومية الأقل تخصيصًا تُستخدم لو مفيش أخص)
  D.db.exec(`CREATE TABLE IF NOT EXISTS price_floors(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_place TEXT, to_place TEXT NOT NULL, truck TEXT, currency TEXT,
    min_price REAL NOT NULL, unit TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS price_floors_to ON price_floors(to_place, active)');
  // سعر خاص لكل عميل (بند ٨)
  D.db.exec(`CREATE TABLE IF NOT EXISTS price_client(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client TEXT NOT NULL, from_place TEXT, to_place TEXT NOT NULL, truck TEXT, currency TEXT,
    price REAL NOT NULL, unit TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS price_client_c ON price_client(client, to_place, active)');
  // موافقة على البيع تحت المرجع (بند ٥): مربوطة بالعرض والسطر والسعر نفسه — لو السعر اتغير الموافقة مابقتش سارية
  D.db.exec(`CREATE TABLE IF NOT EXISTS price_below_approvals(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote TEXT NOT NULL, line INTEGER NOT NULL,
    price REAL NOT NULL, reference REAL, floor REAL, client TEXT,
    status TEXT NOT NULL DEFAULT 'approved',
    requested_by TEXT, requested_at TEXT, approved_by TEXT, approved_at TEXT, note TEXT,
    revoked_at TEXT, revoked_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS price_below_q ON price_below_approvals(quote, line)');
  return true;
}
function cfg() { const s = (D.getSettings() || {}).price_policy || {}; return s && typeof s === 'object' ? s : {}; }

// ---------- مطابقة الخط ----------
// درجة التخصيص: مكانين + عربية + عملة (٤) · مكانين + عربية (٣) · مكانين (٢) · الوجهة بس (١)
function score(row, q) {
  const want = { from: norm(q.from || q.origin || q.from_place), to: norm(q.to || q.to_place), truck: norm(q.truck), cur: String(q.currency || '').trim().toUpperCase() };
  if (!want.to) return -1;
  if (norm(row.to_place) !== want.to) return -1;
  let s = 1;
  if (String(row.from_place || '').trim()) { if (norm(row.from_place) !== want.from) return -1; s++; }
  if (String(row.truck || '').trim()) { if (norm(row.truck) !== want.truck) return -1; s++; }
  if (String(row.currency || '').trim()) { if (String(row.currency).trim().toUpperCase() !== want.cur) return -1; s++; }
  return s;
}
function bestRow(table, q, extraWhere, params) {
  ensure();
  let rows = [];
  try { rows = D.db.prepare(`SELECT * FROM ${table} WHERE active=1${extraWhere || ''}`).all(...(params || [])); } catch (e) { return null; }
  let best = null, bestScore = 0;
  for (const r of rows) { const s = score(r, q); if (s > bestScore) { best = r; bestScore = s; } }
  return best ? Object.assign({}, best, { _score: bestScore }) : null;
}

// ---------- بند ٤: الحد الأدنى ----------
function minFor(q) { const r = bestRow('price_floors', q); return r ? { min_price: +r.min_price, unit: r.unit || null, row: r } : null; }

// ---------- بند ٨: السعر الخاص للعميل ----------
function specialFor(client, q) {
  const c = String(client || '').trim(); if (!c) return null;
  const r = bestRow('price_client', q, ' AND client=?', [c]);
  return r ? { price: +r.price, unit: r.unit || null, row: r } : null;
}

// ---------- بند ٥: الموافقة ----------
function approvalsOf(quote, line) {
  ensure();
  try { return D.db.prepare("SELECT * FROM price_below_approvals WHERE quote=? AND line=? AND revoked_at IS NULL ORDER BY id DESC").all(String(quote || ''), +line || 0); } catch (e) { return []; }
}
// الموافقة سارية لو نفس السعر بالظبط (زي priceapprove: تغيير السعر يلغي الموافقة لوحده)
function approvedFor(quote, line, price) {
  const p = r2(price);
  for (const a of approvalsOf(quote, line)) if (a.status === 'approved' && r2(a.price) === p) return a;
  return null;
}
function approve(quote, line, u, note, info) {
  ensure();
  const q = String(quote || '').trim(); if (!q) { const e = new Error('رقم العرض مطلوب'); e.status = 400; throw e; }
  const ln = +line; if (!(ln > 0)) { const e = new Error('رقم السطر مطلوب'); e.status = 400; throw e; }
  const price = r2(info && info.price);
  if (!(price > 0)) { const e = new Error('السعر المطلوب للموافقة لازم يكون أكبر من صفر'); e.status = 400; throw e; }
  const by = (u && (u.username || u.name)) || 'system';
  const at = nowISO();
  const id = D.db.prepare(`INSERT INTO price_below_approvals(quote,line,price,reference,floor,client,status,requested_by,requested_at,approved_by,approved_at,note)
    VALUES(?,?,?,?,?,?,'approved',?,?,?,?,?)`).run(q, ln, price, r2(info.reference), info.floor != null ? r2(info.floor) : null,
    String((info && info.client) || '').trim() || null, by, at, by, at, String(note || '').trim().slice(0, 300) || null);
  try { D.audit(by, 'price_below_approve', 'price_below_approvals', String(id.lastInsertRowid), { quote: q, line: ln, price, reference: info.reference != null ? r2(info.reference) : null, note: note || null }); } catch (e) {}
  D.bump();
  return { id: id.lastInsertRowid, quote: q, line: ln, price, reference: info.reference != null ? r2(info.reference) : null, by, at };
}
function revoke(id, u, why) {
  ensure();
  const r = D.db.prepare('SELECT * FROM price_below_approvals WHERE id=?').get(+id);
  if (!r) { const e = new Error('الموافقة غير موجودة'); e.status = 404; throw e; }
  D.db.prepare('UPDATE price_below_approvals SET revoked_at=?, revoked_by=? WHERE id=?').run(nowISO(), (u && u.username) || 'system', +id);
  try { D.audit((u && u.username) || 'system', 'price_below_revoke', 'price_below_approvals', String(id), { why: why || null }); } catch (e) {}
  D.bump();
  return { id: +id, revoked: true };
}

// ---------- البوابة: بترجّع بلوك/تحذير لسطر العرض ----------
// q = { quote, line, price, from, to, truck, currency, client, reference, floor }
function gate(q) {
  ensure();
  const price = +q.price;
  if (!(price > 0)) return { ok: true, code: 'NO_PRICE' };
  const ref0 = q.reference != null && +q.reference > 0 ? +q.reference : null;
  const sp = specialFor(q.client, q);
  const reference = sp ? sp.price : ref0;                       // بند ٨: السعر الخاص بيسبق سعر القايمة كمرجع
  const mn = minFor(q);
  // بند ٤: الحد الأدنى — مرفوض مهما كان المرجع
  if (mn && price < mn.min_price - 1e-9) {
    return { ok: false, code: 'BELOW_MIN', price: r2(price), min_price: r2(mn.min_price), unit: mn.unit,
      message: 'السعر ' + r2(price) + ' أقل من الحد الأدنى للخط ' + r2(mn.min_price) + (mn.unit ? ' ' + mn.unit : '') + ' — البيع تحت الحد ممنوع' };
  }
  if (reference == null) return { ok: true, code: 'NO_REFERENCE', special: !!sp };
  if (price >= reference - 1e-9) return { ok: true, code: sp ? 'AT_SPECIAL' : 'AT_REFERENCE', reference: r2(reference), special: !!sp };
  // بند ٥: تحت المرجع = موافقة بشرية على نفس السعر
  const ap = approvedFor(q.quote, q.line, price);
  if (ap) return { ok: true, code: 'BELOW_REF_APPROVED', reference: r2(reference), special: !!sp, approved_by: ap.approved_by, approved_at: ap.approved_at, discount: r2(reference - price) };
  return { ok: false, code: 'BELOW_REF', reference: r2(reference), special: !!sp, price: r2(price), discount: r2(reference - price),
    discount_pct: reference > 0 ? +(((reference - price) / reference) * 100).toFixed(2) : null,
    message: 'السعر ' + r2(price) + ' أقل من ' + (sp ? 'السعر الخاص للعميل ' : 'مرجع القايمة ') + r2(reference) + ' — لازم موافقة مسجّلة على السعر ده قبل الإصدار' };
}

// ---------- بند ٦: تقرير انحراف الأسعار ----------
// المصدر: price_log (الجانب «عميل») — السعر الفعلي — والمرجع بيتحسب من قايمة الأسعار بنفس بوابة السعر.
function deviationReport(opts) {
  const o = opts || {};
  const C = cfg();
  const limit = Math.min(2000, Math.max(1, +o.limit || 500));
  let rows = [];
  try { rows = D.db.prepare('SELECT * FROM price_log WHERE side=? ORDER BY at DESC, id DESC LIMIT ?').all('عميل', limit); } catch (e) { rows = []; }
  const from = norm(o.from), to = norm(o.to), client = String(o.client || '').trim();
  const out = [];
  for (const r of rows) {
    if (to && norm(r.to_place) !== to) continue;
    if (from && norm(r.from_place) !== from) continue;
    if (client && String(r.party || '') !== client) continue;
    const price = r.per_truck != null && +r.per_truck > 0 ? +r.per_truck : +r.price;
    if (!(price > 0)) continue;
    let reference = null, source = null, list = null;
    // المرجع: بوابة السعر الرسمية. ولو طبقة البيع مقفولة (quotePrice بيرجع skipped) بنحسب من القايمة مباشرة
    // بنفس دوال pricelayer — عشان التقرير يشتغل حتى وطبقة البيع مقفولة، والرقم يفضل من نفس المصدر.
    try {
      const Q = PLL.quotePrice({ to_place: r.to_place, origin: r.from_place, price: null, client_id: r.party || null, currency: r.currency || 'EGP' });
      if (Q && Q.matched && Q.quoted_price != null) { reference = +Q.quoted_price; source = 'list'; list = Q.list || null; }
      else if (Q && Q.skipped) {
        const R0 = PLL.resolve({ to_place: r.to_place, origin: r.from_place });
        if (R0 && R0.matched && !R0.ambiguous && !R0.needs_size && !R0.size_unknown && !R0.needs_origin) {
          if (String(R0.type) === 'final') { const o = PLL.applyFinal(R0.floor_min, { list: R0.list, currency: R0.currency }); reference = +o.quoted_price; }
          else if (String(R0.type) === 'cost') { const ct = PLL.clientTypeOf({ client_id: r.party || null }); const o = PLL.applyCost(R0.floor_min, ct.type, { list: R0.list }); reference = +o.quoted_price; }
          if (reference != null) { source = 'list'; list = R0.list || null; }
        }
      }
    } catch (e) {}
    const sp = specialFor(r.party, { from: r.from_place, to: r.to_place, currency: r.currency });
    if (sp) { reference = sp.price; source = 'client'; }
    const dev = reference != null ? r2(price - reference) : null;
    const pct = reference != null && reference > 0 ? +(((price - reference) / reference) * 100).toFixed(2) : null;
    out.push({ at: r.at, offer: r.offer || null, client: r.party || null, client_name: r.party_name || null,
      from: r.from_place || null, to: r.to_place || null, truck: r.truck || null, currency: r.currency || null,
      price: r2(price), reference: reference != null ? r2(reference) : null, source, list,
      deviation: dev, deviation_pct: pct, direction: dev == null ? null : (dev < 0 ? 'below' : dev > 0 ? 'above' : 'same') });
  }
  // السقف/العتبة إعداد — لو مش مضبوط التقرير بيعرض كل الصفوف بدون فلتر (مفيش رقم افتراضي في الكود)
  const warnPct = C.deviation_warn_pct != null && +C.deviation_warn_pct > 0 ? +C.deviation_warn_pct : null;
  const flagged = warnPct == null ? out.filter((x) => x.deviation_pct != null && x.deviation_pct < 0)
    : out.filter((x) => x.deviation_pct != null && Math.abs(x.deviation_pct) >= warnPct);
  const below = out.filter((x) => x.deviation != null && x.deviation < 0);
  const sum = (a, k) => a.reduce((s, x) => s + (+x[k] || 0), 0);
  return {
    at: nowISO(), threshold_pct: warnPct, rows: out, flagged,
    totals: { rows: out.length, compared: out.filter((x) => x.reference != null).length, below: below.length,
      below_value: r2(Math.abs(sum(below, 'deviation'))), above: out.filter((x) => x.deviation > 0).length,
      flagged: flagged.length },
    rule: 'الانحراف = السعر الفعلي − المرجع (قايمة الأسعار، أو السعر الخاص للعميل لو موجود). السالب = بيع تحت المرجع.',
  };
}

// ---------- إدارة: قراءة وكتابة الحدود والأسعار الخاصة ----------
function cleanPlace(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 80) || null; }
function upsertFloor(b, u) {
  ensure();
  const to = cleanPlace(b.to_place || b.to);
  if (!to) { const e = new Error('الوجهة مطلوبة'); e.status = 400; throw e; }
  const min = +b.min_price;
  if (!(min > 0)) { const e = new Error('الحد الأدنى لازم يكون أكبر من صفر'); e.status = 400; throw e; }
  const row = { from_place: cleanPlace(b.from_place || b.from), to_place: to, truck: cleanPlace(b.truck, 60),
    currency: cleanPlace(b.currency, 8), min_price: r2(min), unit: cleanPlace(b.unit, 20), note: cleanPlace(b.note, 300) };
  const by = (u && u.username) || 'system', at = nowISO();
  // نفس الخط (من/إلى/عربية/عملة) = تحديث للصف القائم، مش صف تاني — عشان مفيش حد أدنى قديم بيفضل شغال بالغلط
  const sameLine = D.db.prepare("SELECT * FROM price_floors WHERE COALESCE(from_place,'')=? AND COALESCE(to_place,'')=? AND COALESCE(truck,'')=? AND COALESCE(currency,'')=? AND active=1 ORDER BY id DESC LIMIT 1")
    .get(row.from_place || '', row.to_place || '', row.truck || '', row.currency || '');
  const ex = b.id ? D.db.prepare('SELECT * FROM price_floors WHERE id=?').get(+b.id) : (sameLine || null);
  if (ex && !b.id) b.id = ex.id;
  if (ex) {
    D.db.prepare('UPDATE price_floors SET from_place=?,to_place=?,truck=?,currency=?,min_price=?,unit=?,note=?,active=?,updated_at=?,updated_by=? WHERE id=?')
      .run(row.from_place, row.to_place, row.truck, row.currency, row.min_price, row.unit, row.note, b.active === false ? 0 : 1, at, by, +b.id);
    D.audit(by, 'price_floor_update', 'price_floors', String(b.id), { before: ex.min_price, after: row.min_price, to: row.to_place });
    D.bump(); return { id: +b.id, updated: true };
  }
  const r = D.db.prepare('INSERT INTO price_floors(from_place,to_place,truck,currency,min_price,unit,note,active,created_at,created_by) VALUES(?,?,?,?,?,?,?,1,?,?)')
    .run(row.from_place, row.to_place, row.truck, row.currency, row.min_price, row.unit, row.note, at, by);
  D.audit(by, 'price_floor_create', 'price_floors', String(r.lastInsertRowid), { to: row.to_place, min: row.min_price });
  D.bump(); return { id: r.lastInsertRowid, created: true };
}
function upsertClientPrice(b, u) {
  ensure();
  const client = String(b.client || '').trim();
  if (!client) { const e = new Error('العميل مطلوب'); e.status = 400; throw e; }
  if (!D.getRow('parties', client)) { const e = new Error('العميل غير موجود في الأطراف'); e.status = 400; throw e; }
  const to = cleanPlace(b.to_place || b.to);
  if (!to) { const e = new Error('الوجهة مطلوبة'); e.status = 400; throw e; }
  const price = +b.price;
  if (!(price > 0)) { const e = new Error('السعر لازم يكون أكبر من صفر'); e.status = 400; throw e; }
  const by = (u && u.username) || 'system', at = nowISO();
  const sameLine = D.db.prepare("SELECT * FROM price_client WHERE client=? AND COALESCE(from_place,'')=? AND COALESCE(to_place,'')=? AND COALESCE(truck,'')=? AND COALESCE(currency,'')=? AND active=1 ORDER BY id DESC LIMIT 1")
    .get(client, cleanPlace(b.from_place || b.from) || '', to, cleanPlace(b.truck, 60) || '', cleanPlace(b.currency, 8) || '');
  const ex = b.id ? D.db.prepare('SELECT * FROM price_client WHERE id=?').get(+b.id) : (sameLine || null);
  if (ex && !b.id) b.id = ex.id;
  if (ex) {
    D.db.prepare('UPDATE price_client SET client=?,from_place=?,to_place=?,truck=?,currency=?,price=?,unit=?,note=?,active=?,updated_at=?,updated_by=? WHERE id=?')
      .run(client, cleanPlace(b.from_place || b.from), to, cleanPlace(b.truck, 60), cleanPlace(b.currency, 8), r2(price), cleanPlace(b.unit, 20), cleanPlace(b.note, 300), b.active === false ? 0 : 1, at, by, +b.id);
    D.audit(by, 'price_client_update', 'price_client', String(b.id), { client, before: ex.price, after: r2(price), to });
    D.bump(); return { id: +b.id, updated: true };
  }
  const r = D.db.prepare('INSERT INTO price_client(client,from_place,to_place,truck,currency,price,unit,note,active,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,1,?,?)')
    .run(client, cleanPlace(b.from_place || b.from), to, cleanPlace(b.truck, 60), cleanPlace(b.currency, 8), r2(price), cleanPlace(b.unit, 20), cleanPlace(b.note, 300), at, by);
  D.audit(by, 'price_client_create', 'price_client', String(r.lastInsertRowid), { client, price: r2(price), to });
  D.bump(); return { id: r.lastInsertRowid, created: true };
}
function listFloors() { ensure(); try { return D.db.prepare('SELECT * FROM price_floors ORDER BY active DESC, id DESC LIMIT 1000').all(); } catch (e) { return []; } }
function listClientPrices(client) { ensure(); try { return client ? D.db.prepare('SELECT * FROM price_client WHERE client=? ORDER BY id DESC').all(String(client)) : D.db.prepare('SELECT * FROM price_client ORDER BY id DESC LIMIT 1000').all(); } catch (e) { return []; } }

// ---------- عمولة الوكيل (٢٣ ديسمبر ٢٠٢٦) ----------
// النسبة واحدة في النظام: pricing.sales_layer.agent_commission_pct.
// القراءة من pricelayer (المصدر الوحيد للنسب)، والكتابة هنا بتحفظ المفتاح الواحد وتشيل أي
// قيمة قديمة متخزّنة على حالة عشان الإعداد يحكم فعلًا. كل تغيير بيتسجل في التدقيق بالقديم والجديد.
function agentCommissionInfo() {
  const PLL = require('./pricelayer');
  const a = PLL.agentCommission('single');
  const LP = require('./legalpct');
  return {
    pct: a.pct, percent: a.percent, text_ar: LP.textFor(a, 'ar'), text_en: LP.textFor(a, 'en'),
    source: a.source, case: a.case, setting: 'pricing.sales_layer.agent_commission_pct',
    note: 'عمولة الوكيل بتتخصم من عمولة ديزل — مش على العميل ومش على العربية. النسبة دي افتراضية، ولكل نقلة نسبة خاصة من شاشة قسمة النقلة.',
    note_en: 'Agent commission is taken from Diesel commission — not charged to the customer or the truck. This is the default; each trip can override it.'
  };
}
function setAgentCommission(b, u) {
  const raw = b && (b.percent != null ? b.percent : (b.pct != null ? b.pct : b.value));
  let n = Number(String(raw == null ? '' : raw).replace(/[%٪]/g, '').trim());
  if (!Number.isFinite(n)) { const e = new Error('النسبة لازم تكون رقم'); e.status = 400; throw e; }
  if (n > 0 && n < 1) n = n * 100;   // دخلت ككسر (0.02) = ٢٪
  if (!(n > 0) || n >= 50) { const e = new Error('النسبة لازم تكون أكبر من صفر وأقل من ٥٠٪'); e.status = 400; throw e; }
  const before = agentCommissionInfo();
  const st = D.getSettings() || {};
  const pricing = Object.assign({}, st.pricing || {});
  const layer = Object.assign({}, pricing.sales_layer || {});
  const cases = Object.assign({}, layer.cases || {});
  const cleared = [];
  for (const k of Object.keys(cases)) if (cases[k] && cases[k].agent_pct != null) { const c = Object.assign({}, cases[k]); delete c.agent_pct; cases[k] = c; cleared.push(k); }
  layer.cases = cases;
  layer.agent_commission_pct = Math.round(n * 100) / 100 / 100;
  pricing.sales_layer = layer;
  D.setSetting('pricing', pricing);
  try { D.audit(u && u.username, 'agent_commission_set', 'settings', 'pricing.sales_layer.agent_commission_pct', { before: before.pct, after: layer.agent_commission_pct, cleared_cases: cleared }); } catch (e) {}
  D.bump();
  return { ok: true, before, after: agentCommissionInfo(), cleared_cases: cleared };
}

// ---------- الـAPI ----------
const canWrite = (u) => { try { if (!u) return false; if (['admin', 'executive'].includes(String(u.role))) return true; return require('./itperms').isOwner(u) === true; } catch (e) { return false; } };
const canRead = (u) => { try { if (!u) return false; const M = require('./meta'); return canWrite(u) || M.FINANCE.includes(String(u.role)) || M.MANAGERS.includes(String(u.role)); } catch (e) { return false; } };

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'price-policy') return false;
  if (!canRead(u)) throw forbid('سياسة السعر للمالك والإدارة والمالية فقط');
  const W = () => { if (!canWrite(u)) throw forbid('تعديل سياسة السعر للمالك أو الأدمن فقط'); };
  const sub = p[1] || '';
  if (method === 'GET') {
    if (sub === 'floors') return send(res, 200, { rows: listFloors(), can_write: canWrite(u) }), true;
    if (sub === 'client') return send(res, 200, { rows: listClientPrices(url.searchParams.get('client')), can_write: canWrite(u) }), true;
    if (sub === 'approvals') return send(res, 200, { rows: approvalsOf(url.searchParams.get('quote'), url.searchParams.get('line')) }), true;
    if (sub === 'deviation') { const q = url.searchParams; return send(res, 200, deviationReport({ from: q.get('from'), to: q.get('to'), client: q.get('client'), limit: q.get('limit') })), true; }
    if (sub === 'agent-commission') return send(res, 200, Object.assign(agentCommissionInfo(), { can_write: canWrite(u) })), true;
    if (sub === 'settings') return send(res, 200, { settings: cfg(), can_write: canWrite(u), note: 'كل الأرقام من الإعدادات: deviation_warn_pct (عتبة تنبيه الانحراف). فاضي = التقرير يعرض الكل بدون عتبة.' }), true;
    throw nf();
  }
  if (method !== 'POST') throw nf();
  const b = (await readBody(req)) || {};
  if (sub === 'floors') { W(); return send(res, 200, upsertFloor(b, u)), true; }
  if (sub === 'client') { W(); return send(res, 200, upsertClientPrice(b, u)), true; }
  if (sub === 'approve') {
    // الموافقة قرار بشري: المالك أو الأدمن أو مدير الحسابات — والسبب مكتوب
    const ok = canWrite(u) || (() => { try { const r = require('./roles').view(u); return ['acc_mgr'].includes(String(r.role_full || r.role || '')); } catch (e) { return false; } })();
    if (!ok) throw forbid('الموافقة على البيع تحت المرجع للمالك أو الأدمن أو مدير الحسابات');
    return send(res, 200, approve(b.quote, b.line, u, b.note, b)), true;
  }
  if (sub === 'revoke') { W(); return send(res, 200, revoke(b.id, u, b.why)), true; }
  if (sub === 'agent-commission') { W(); return send(res, 200, setAgentCommission(b, u)), true; }
  if (sub === 'settings') {
    W();
    const cur = cfg(); const next = Object.assign({}, cur);
    if ('deviation_warn_pct' in b) {
      const v = b.deviation_warn_pct;
      if (v === '' || v == null) delete next.deviation_warn_pct;
      else { const n = +v; if (!(n > 0)) throw bad('عتبة الانحراف لازم تكون رقم أكبر من صفر، أو فاضية لإلغائها'); next.deviation_warn_pct = n; }
    }
    D.setSetting('price_policy', next);
    try { D.audit(u.username, 'price_policy_settings', 'settings', 'price_policy', { before: cur, after: next }); } catch (e) {}
    D.bump();
    return send(res, 200, { ok: true, settings: next }), true;
  }
  throw nf();
}

ensure();
module.exports = { ensure, cfg, minFor, specialFor, approvedFor, approvalsOf, approve, revoke, gate, deviationReport, agentCommissionInfo, setAgentCommission,
  upsertFloor, upsertClientPrice, listFloors, listClientPrices, canWrite, canRead, route };
