'use strict';
// creditlimits.js — قايمة «حدود الائتمان» (قراءة بس) — CREDIT-GATE-IS-DOC-NOT-GATE
//
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (عبر main): «وممكن نرفع الائتمان لعملاء محدودين نقدر نختارهم
// من داخل النظام». الحقل موجود في شاشة العميل ومقفول على الأدمن؛ اللي ناقص كان **مكان واحد**
// يبان فيه مين ليه حد ومين لأ، ومين غيّره وامتى — عشان الاختيار يبقى من غير ما تفتح عميل عميل.
//
// القايمة قراءة بس: مافيهاش أي كتابة ولا تعديل. التعديل نفسه من شاشة العميل (admin فقط)
// وبيتسجل في التدقيق (credit_change / credit_limit_set).
const D = require('./db');

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const CLIENT_TYPES = ['عميل مباشر', 'عميل باطن'];

function lastChange(code) {
  let r = null;
  try {
    r = D.db.prepare("SELECT at, user, action, detail FROM audit WHERE entity='parties' AND code=? AND action IN ('credit_change','credit_limit_set') ORDER BY id DESC LIMIT 1").get(code);
  } catch (e) { r = null; }
  if (!r) return { by: null, at: null, from: null, to: null };
  let d = {}; try { d = JSON.parse(r.detail || '{}'); } catch (e) { d = {}; }
  return { by: r.user || null, at: r.at || null, from: d.from != null ? d.from : (d.old_limit != null ? d.old_limit : null), to: d.to != null ? d.to : (d.limit != null ? d.limit : null) };
}

function cols() { try { return new Set(D.db.prepare('PRAGMA table_info(parties)').all().map((r) => r.name)); } catch (e) { return new Set(); } }

function list() {
  let rows = [];
  const have = cols();
  const pick = ['code', 'name', 'type', 'credit_limit', 'credit_days'];
  if (have.has('balance')) pick.push('balance');
  const where = [];
  if (have.has('type')) where.push("type IN ('عميل مباشر','عميل باطن')");
  if (have.has('kind')) where.push("kind='client'");
  const cond = where.length ? '(' + where.join(' OR ') + ')' : '1=1';
  const arch = have.has('is_archived') ? " AND (is_archived IS NULL OR is_archived<>'نعم')" : '';
  try {
    rows = D.db.prepare('SELECT ' + pick.join(', ') + ' FROM parties WHERE ' + cond + arch).all();
  } catch (e) { rows = []; }
  // الرصيد مش عمود مخزّن — بنجيبه من compute (نفس مصدر الشاشات)، ولو فشل يبقى صفر
  let balOf = null;
  if (!have.has('balance')) {
    try { const c = require('./compute').computeAll(); balOf = (code) => { const x = c.maps && c.maps.par && c.maps.par.get(code); return x ? N(x.balance) : 0; }; }
    catch (e) { balOf = () => 0; }
  }
  return rows.map((p) => {
    const lim = N(p.credit_limit);
    const bal = balOf ? balOf(p.code) : N(p.balance);
    const lc = lastChange(p.code);
    return {
      code: p.code, name: p.name || p.code, type: p.type || '',
      limit: lim, days: N(p.credit_days), balance: bal,
      status: lim > 0 ? (bal > lim ? 'تجاوز' : 'داخل الحد') : 'بدون حد',
      set_by: lc.by, set_at: lc.at, set_from: lc.from, set_to: lc.to,
    };
  });
}

async function route(ctx) {
  const { res, p, method, u, send } = ctx;
  if (p[0] !== 'credit-limits') return false;
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  if (!u) throw forbid('يجب تسجيل الدخول');
  if (!['admin', 'executive'].includes(String(u.role || ''))) throw forbid('قايمة حدود الائتمان لمدير النظام أو المدير المالي بس');
  if (method !== 'GET') throw bad('القايمة للقراءة فقط — التعديل من شاشة العميل');
  const rows = list();
  const withLimit = rows.filter((r) => r.limit > 0);
  return send(res, 200, {
    rows,
    totals: { clients: rows.length, with_limit: withLimit.length, no_limit: rows.length - withLimit.length, over: rows.filter((r) => r.status === 'تجاوز').length },
    note: 'قراءة فقط. الافتراضي صفر لكل عميل، والرفع من شاشة العميل (صلاحية أدمن) وبيتسجل في التدقيق.',
  }), true;
}

module.exports = { route, list };
