'use strict';
// creditlimits.js — حدود الائتمان: القايمة + تعديل الحد + سجل كل تغيير
// CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO (قرار محمد ٢٠٢٦، عبر main ١ يناير ٢٠٢٧)
//
// القاعدة: الائتمان الافتراضي **صفر** لكل عميل، والرفع لشركات موثوقة بس، وديزل مش بتموّل عملاءها.
//   عميل جديد = الحد صفر = مفيش بيع بالأجل لحد ما حد يفتح له حد (البوابة: credit-gate.evaluate).
//
// الشاشة (#/creditlimits) بتقرا القايمة، بتعدّل الحد (أدمن بس)، وبتوري سجل كل تغيير: مين · إمتى · من كام لكام.
// المديونية اللي بتتعرض هي **نفس رقم البوابة** (credit-gate.debtOf = الرصيد + التزامات أوامر الشغل + النقلات
// المتعهَّد بها). مش حساب تالت: الشاشة بتعرض الرقم اللي البوابة بتقرر بيه، عشان الحد مايتظبطش على رقم
// غير اللي بيتحاسب عليه.
//
// القراءة: أدمن + مدير مالي. التعديل: أدمن بس (نفس قاعدة server.js:718 على حقول parties).
// كل تعديل بيتسجل في التدقيق (credit_limit_set) بالحقل ومن كام لكام والملاحظة.
const D = require('./db');

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const CLIENT_TYPES = ['عميل مباشر', 'عميل باطن'];

// ---- المديونية: من البوابة نفسها (مصدر واحد للقرار) ----
function debt(code) {
  try {
    const CG = require('./credit-gate');
    if (typeof CG.debtOf === 'function') { const d = CG.debtOf(code); if (d) return d; }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'creditlimits.debt' }); }
  return null;
}

// احتياطي: رصيد المحسوب من compute (لو البوابة مش قادرة تحسب) — بيتعلّم في الصف إنه ناقص.
function computedBalance() {
  try {
    const c = require('./compute').computeAll();
    const par = (c && c.maps && c.maps.par) || null;
    if (!par) return null;
    return (code) => { const x = par.get(code); return x ? N(x.balance) : 0; };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'creditlimits.computedBalance' }); return null; }
}

function lastChange(code) {
  let r = null;
  try {
    r = D.db.prepare("SELECT at, user, action, detail FROM audit WHERE entity='parties' AND code=? AND action IN ('credit_change','credit_limit_set') ORDER BY id DESC LIMIT 1").get(code);
  } catch (e) { r = null; }
  if (!r) return { by: null, at: null, from: null, to: null, note: null };
  let d = {}; try { d = JSON.parse(r.detail || '{}'); } catch (e) { d = {}; }
  return { by: r.user || null, at: r.at || null, from: d.from != null ? d.from : (d.old_limit != null ? d.old_limit : null), to: d.to != null ? d.to : (d.limit != null ? d.limit : null), note: d.note || d.reason || null };
}

// سجل كامل لكل تغييرات الحد (مش آخر واحد بس) — الأحدث الأول.
function history(code) {
  let rows = [];
  try {
    rows = D.db.prepare("SELECT id, at, user, action, detail FROM audit WHERE entity='parties' AND code=? AND action IN ('credit_change','credit_limit_set') ORDER BY id DESC LIMIT 200").all(String(code || ''));
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'creditlimits.history' }); return []; }
  return rows.map((r) => {
    let d = {}; try { d = JSON.parse(r.detail || '{}'); } catch (e) { d = {}; }
    const from = d.from != null ? d.from : (d.old_limit != null ? d.old_limit : null);
    const to = d.to != null ? d.to : (d.limit != null ? d.limit : null);
    return { id: Number(r.id), at: r.at || null, by: r.user || null, action: r.action, field: d.field || 'credit_limit',
      from: from == null ? null : N(from), to: to == null ? null : N(to),
      note: String(d.note || d.reason || '').slice(0, 300) || null,
      score: d.score == null ? null : N(d.score), grade: d.grade || null };
  });
}

function cols() { try { return new Set(D.db.prepare('PRAGMA table_info(parties)').all().map((r) => r.name)); } catch (e) { return new Set(); } }

function list() {
  let rows = [];
  const have = cols();
  const pick = ['code', 'name', 'type', 'credit_limit', 'credit_days'];
  const where = [];
  if (have.has('type')) where.push("type IN ('عميل مباشر','عميل باطن')");
  if (have.has('kind')) where.push("kind='client'");
  const cond = where.length ? '(' + where.join(' OR ') + ')' : '1=1';
  const arch = have.has('is_archived') ? " AND (is_archived IS NULL OR is_archived<>'نعم')" : '';
  try {
    rows = D.db.prepare('SELECT ' + pick.join(', ') + ' FROM parties WHERE ' + cond + arch).all();
  } catch (e) { rows = []; }
  const balOf = computedBalance();
  return rows.map((p) => {
    const lim = N(p.credit_limit);
    const d = debt(p.code);
    const balance = d ? N(d.balance) : (balOf ? balOf(p.code) : 0);
    // المديونية = نفس رقم البوابة (رصيد + التزامات). لو البوابة مش قادرة تحسب، بنرجع للرصيد ونعلّم الصف.
    const owing = d ? N(d.open) : balance;
    const lc = lastChange(p.code);
    return {
      code: p.code, name: p.name || p.code, type: p.type || '',
      limit: lim, days: N(p.credit_days), balance,
      owing, commitment: d ? N(d.open_wo_value) + N(d.held) : 0,
      debt_source: d ? 'gate' : 'balance',
      status: lim > 0 ? (owing > lim ? 'تجاوز' : 'داخل الحد') : 'بدون حد',
      set_by: lc.by, set_at: lc.at, set_from: lc.from, set_to: lc.to, set_note: lc.note,
    };
  });
}

// ---- تعديل الحد: أدمن بس (الفحص في route كمان، ومحروس هنا للاستدعاء المباشر) ----
function err400(m) { const e = new Error(m); e.status = 400; return e; }
function err403(m) { const e = new Error(m); e.status = 403; return e; }
function err404(m) { const e = new Error(m); e.status = 404; return e; }

function setLimit(o) {
  const x = o || {};
  const user = String(x.user || 'system');
  if (String(x.role || '') !== 'admin') throw err403('تعديل حد الائتمان لمدير النظام فقط');
  const code = String(x.client || '').trim();
  if (!code) throw err400('حدد العميل');
  let row = null;
  try { row = D.db.prepare('SELECT code, name, credit_limit, credit_days FROM parties WHERE code=?').get(code); } catch (e) { row = null; }
  if (!row) throw err404('العميل غير موجود');
  const lim = (x.limit === '' || x.limit == null) ? NaN : Number(String(x.limit).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, ''));
  if (!Number.isFinite(lim) || lim < 0) throw err400('الحد لازم يكون رقم صفر أو أكبر');
  const hasDays = x.days != null && String(x.days).trim() !== '';
  const days = hasDays ? Number(String(x.days).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, '')) : null;
  if (hasDays && (!Number.isFinite(days) || days < 0)) throw err400('أيام السماح للسداد لازم تكون رقم صفر أو أكبر');
  const before = N(row.credit_limit), beforeDays = N(row.credit_days);
  const note = String(x.note || '').trim().slice(0, 200);
  const limitChanged = before !== lim;
  const daysChanged = hasDays && days !== beforeDays;
  if (limitChanged || daysChanged) {
    D.tx(() => {
      if (limitChanged) {
        D.update('parties', code, { credit_limit: lim }, user);
        D.audit(user, 'credit_limit_set', 'parties', code, { field: 'credit_limit', from: before, to: lim, note: note || undefined, screen: 'creditlimits', at: D.now() });
      }
      if (daysChanged) {
        D.update('parties', code, { credit_days: days }, user);
        D.audit(user, 'credit_limit_set', 'parties', code, { field: 'credit_days', from: beforeDays, to: days, note: note || undefined, screen: 'creditlimits', at: D.now() });
      }
    });
  }
  return { ok: true, client: code, name: row.name || code, changed: limitChanged || daysChanged,
    before, after: limitChanged ? lim : before, days: daysChanged ? days : beforeDays,
    history: history(code).slice(0, 10) };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid } = ctx;
  if (p[0] !== 'credit-limits') return false;
  if (!u) throw forbid('يجب تسجيل الدخول');
  const role = String(u.role || '');

  // تعديل الحد — أدمن بس، وبيتسجل بالحقل ومن كام لكام
  if (p[1] === 'set') {
    if (method !== 'POST') throw bad('تعديل الحد بـPOST');
    if (role !== 'admin') throw forbid('تعديل حد الائتمان لمدير النظام فقط');
    const body = (await readBody(req, 5000)) || {};
    const r = setLimit({ client: body.client || body.code, limit: body.limit, days: body.days, note: body.note, user: u.username, role });
    return send(res, 200, r), true;
  }

  if (!['admin', 'executive'].includes(role)) throw forbid('قايمة حدود الائتمان لمدير النظام أو المدير المالي بس');
  if (method !== 'GET') throw bad('القايمة للقراءة فقط — تعديل الحد من زر «عدّل الحد» في نفس الشاشة');

  // سجل تغييرات عميل واحد
  if (p[1] === 'history') {
    const client = String((url && url.searchParams.get('client')) || '').trim();
    if (!client) throw bad('حدد العميل');
    let row = null;
    try { row = D.db.prepare('SELECT code, name FROM parties WHERE code=?').get(client); } catch (e) { row = null; }
    if (!row) throw err404('العميل غير موجود');
    return send(res, 200, { client: row.code, name: row.name || row.code, rows: history(row.code), debt: debt(row.code) }), true;
  }

  const rows = list();
  const withLimit = rows.filter((r) => r.limit > 0);
  return send(res, 200, {
    rows,
    totals: { clients: rows.length, with_limit: withLimit.length, no_limit: rows.length - withLimit.length, over: rows.filter((r) => r.status === 'تجاوز').length },
    can_write: role === 'admin',
    note: 'الافتراضي صفر لكل عميل. الرفع من هنا (أدمن) وبيتسجل في السجل: مين · إمتى · من كام لكام. المديونية = الرصيد + الالتزامات، نفس رقم بوابة الائتمان.',
  }), true;
}

module.exports = { route, list, history, setLimit, debt };
