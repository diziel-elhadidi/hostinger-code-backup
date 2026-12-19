'use strict';
// فحص سلامة مسار الفلوس — قراءة فقط، مابيكتبش حاجة.
// بيجاوب سؤال واحد: فيه نقلات فلوسها مش مظبوطة؟ ولو فيه، كام واحدة ومين.
// كل فحص بيرجّع: المفتاح، الوصف، العدد، وأول ٥ أكواد كمثال.
const D = require('./db');

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (v) => (+v || 0);
const LOADED = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
const DELIVERED = ['تم التسليم', 'مقفلة مالياً'];

function opRows(comp) { return (comp && comp.R && comp.R.operations) || []; }
function ledgerRows(comp) { return (comp && comp.R && comp.R.ledger) || []; }
function live(l) { return !l._void && String(l.void || '') !== 'نعم'; }

function check(key, label, rows, codeOf) {
  const list = rows || [];
  return {
    key, label, count: list.length,
    samples: list.slice(0, 5).map((r) => (codeOf ? codeOf(r) : (r && r.code) || '')),
  };
}

// الفحص الكامل. opts.paygate = موديول بوابة الدفع (اختياري للاختبار)
function scan(comp, opts) {
  const o = opts || {};
  const PG = o.paygate || safeRequire('./paygate');
  const OL = o.ownerlock || safeRequire('./ownerlock');
  const CH = o.commissionhold || safeRequire('./commissionhold');
  const ops = opRows(comp);
  const lg = ledgerRows(comp);
  const out = [];

  // ١) نقلة اتحمّلت ودفعها أقل من عتبة التحميل
  if (PG) {
    const bad = ops.filter((x) => LOADED.includes(String(x.status || '')) && !PG.check(x.code, comp).ok);
    out.push(check('load_unpaid', 'نقلات اتحمّلت والتحصيل المعتمد أقل من عتبة التحميل', bad));
  }

  // ٢) نقلة اتحمّلت ومفيش عليها قفل لصاحب العربية
  if (OL) {
    const bad = ops.filter((x) => LOADED.includes(String(x.status || '')) && String(x.status) !== 'ملغاة' && !OL.current(x.code));
    out.push(check('owner_unlocked', 'نقلات اتحمّلت من غير قفل مستحق صاحب الشاحنة', bad));
  }

  // ٣) القفل موجود والمبلغ اتحرك بعده
  if (OL) {
    const bad = [];
    for (const x of ops) {
      const l = OL.current(x.code);
      if (!l) continue;
      if (Math.abs(N(l.amount) - N(x.sinv)) > 0.5) bad.push(Object.assign({}, x, { _locked: N(l.amount), _now: N(x.sinv) }));
    }
    out.push(check('owner_drift', 'نقلات مقفولة والمستحق اتحرك بعد القفل', bad));
  }

  // ٤) تحصيل معتمد ومفيش حجز عمولة
  if (CH) {
    const seen = new Set();
    const bad = [];
    for (const l of lg) {
      if (!live(l) || l.type !== 'تحصيل من عميل' || !l.operation) continue;
      if (String(l.review || '') !== 'معتمد') continue;
      if (seen.has(l.operation)) continue;
      seen.add(l.operation);
      if (!CH.state(l.operation).exists) bad.push({ code: l.operation });
    }
    out.push(check('commission_unheld', 'نقلات عليها تحصيل معتمد ومن غير حجز عمولة', bad));
  }

  // ٥) سداد لمورد قبل التسليم
  const early = [];
  for (const l of lg) {
    if (!live(l) || l.type !== 'سداد لمورد' || !l.operation) continue;
    const op = ops.find((x) => x.code === l.operation);
    if (op && !DELIVERED.includes(String(op.status || ''))) early.push(l);
  }
  out.push(check('pay_before_delivery', 'قيود سداد لمورد على نقلات لسه ما اتسلمتش', early));

  // ٦) قيود مالية من غير رقم نقلة
  const noOp = lg.filter((l) => live(l) && ['سداد لمورد', 'تحصيل من عميل'].includes(l.type) && !l.operation);
  out.push(check('pay_without_op', 'قيود سداد/تحصيل من غير رقم نقلة', noOp));

  const total = out.reduce((a, c) => a + c.count, 0);
  return { ok: total === 0, total, checks: out, at: new Date().toISOString() };
}

function safeRequire(m) { try { return require(m); } catch (e) { return null; } }

// مسار واحد للوحة: GET /api/money-audit — للمالية والإدارة بس
async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'money-audit') return false;
  const FIN = ['admin', 'executive', 'accountant', 'fin_mgr'];
  if (method === 'GET' && p[1] === undefined) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص مسار الفلوس للمالية والإدارة بس');
    const comp = require('./compute').computeAll();
    return send(res, 200, scan(comp)), true;
  }
  throw nf();
}

module.exports = { scan, route, LOADED, DELIVERED };
