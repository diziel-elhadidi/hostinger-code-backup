'use strict';
// ============================================================================
// vendorrefund.js — P40 · VENDOR-REFUND-REVERSAL
//   استرداد من مزود (فلوس راجعة على حسابه) أو عكس قيد على حسابه بسبب إلزامي.
//   العكس بيمر على gl.reverse (قيد عكسي مربوط بالأصل)، ومايتعملش مرتين لنفس القيد،
//   ومايعملوش نفس الشخص اللي عمل القيد الأصلي.
//
//   POST /api/vendor-admin/refunds/reverse   { entry_id, reason }       عكس قيد
//   POST /api/vendor-admin/refunds/refund    { party, amount, reason }  استرداد نقدي من المزود
//   GET  /api/vendor-admin/refunds           تقرير الاستردادات والعكوس
// ============================================================================
const D = require('./db');
const N = (v) => Number(v) || 0;

const STAFF = ['admin', 'executive', 'accountant'];
const ACC_CASH = '1010', ACC_PAYABLE = '1110';
const KIND_REV = 'عكس قيد', KIND_REFUND = 'استرداد';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT,
  kind TEXT NOT NULL,
  entry_id INTEGER,
  entry_no TEXT,
  amount REAL,
  reason TEXT NOT NULL,
  reversal_no TEXT,
  refund_entry_no TEXT,
  by_user TEXT,
  at TEXT
)`);

try { D.db.exec('ALTER TABLE vendor_refunds ADD COLUMN idem TEXT'); } catch (e) { }

// المستحق الفعلي للمورد = دائن 1110 − مدين 1110 على القيود المرحّلة (موجب = إحنا مدينين له)
function payableBalance(party) {
  const r = D.db.prepare("SELECT COALESCE(SUM(l.credit),0) c, COALESCE(SUM(l.debit),0) d FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE l.account_code=? AND l.party_code=? AND e.status IN ('posted','reversed')").get(ACC_PAYABLE, party);
  return r2(N(r.c) - N(r.d));
}

function vendorRow(code) { return D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(clip(code, 40), 'مورد') || null; }
function notifyParty(code, title, body, tag) {
  try { const NT = require('./notify'); const ids = NT.party(code) || []; if (ids.length) NT.safe(() => NT.notify(ids, { title, body, tag, type: 'billing', url: '/supplier/#/home' })); return ids.length; } catch (e) { return 0; }
}

function reverseEntry(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('عكس قيد على حساب مزود للإدارة أو المحاسب');
  const id = Number(body && body.entry_id);
  const reason = clip(body && body.reason, 300);
  if (!id) throw err('entry_id مطلوب');
  if (reason.length < 5) throw err('سبب العكس إلزامي (٥ حروف على الأقل)');
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(id);
  if (!e) throw nf('قيد غير موجود: ' + id);
  if (String(e.status) !== 'posted') throw err('القيد ' + e.no + ' مش مرحّل — مفيش حاجة تتعكس');
  if (String(e.created_by || '') && String(e.created_by) === String(u.username || '')) throw forbid('اللي عمل القيد مايعكسوش بنفسه — لازم حد تاني');
  const done = D.db.prepare("SELECT * FROM vendor_refunds WHERE entry_id=? AND kind=?").get(id, KIND_REV);
  if (done) throw err('القيد ' + e.no + ' اتعكس قبل كده (' + done.reversal_no + ')');
  const party = (D.db.prepare('SELECT party_code FROM gl_lines WHERE entry_id=? AND party_code IS NOT NULL LIMIT 1').get(id) || {}).party_code || null;
  const GL = require('./gl');
  const rev = GL.reverse(id, u, reason);
  D.db.prepare('INSERT INTO vendor_refunds(party,kind,entry_id,entry_no,amount,reason,reversal_no,by_user,at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(party, KIND_REV, id, e.no, r2(e.total), reason, rev.no, u.username || null, D.now());
  try { D.audit(u.username || 'system', 'vendor_entry_reverse', 'gl_entries', e.no, { reason, reversal: rev.no, party }); } catch (x) { }
  if (party) notifyParty(party, 'عكس قيد على حسابك', 'اتعمل عكس للقيد ' + e.no + ' بمبلغ ' + r2(e.total) + '. السبب: ' + reason, 'vendor-rev-' + e.no);
  return { ok: true, entry_no: e.no, reversal_no: rev.no, amount: r2(e.total), party };
}

function refundCash(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('استرداد من مزود للإدارة أو المحاسب');
  const party = clip(body && body.party, 40);
  const amount = Number(body && body.amount);
  const reason = clip(body && body.reason, 300);
  if (!party) throw err('كود المزود مطلوب');
  if (!vendorRow(party)) throw nf('مزود غير موجود: ' + party);
  if (!Number.isFinite(amount) || amount <= 0) throw err('المبلغ لازم يكون رقم أكبر من صفر');
  if (reason.length < 5) throw err('سبب الاسترداد إلزامي (٥ حروف على الأقل)');
  // منع التكرار: مفتاح صريح من العميل، أو نفس (المزود · المبلغ · السبب) في نفس اليوم
  const idem = clip(body && body.idem, 80);
  if (idem) {
    const had = D.db.prepare('SELECT * FROM vendor_refunds WHERE idem=? AND kind=?').get(idem, KIND_REFUND);
    if (had) return { ok: true, replay: true, party: had.party, amount: r2(had.amount), entry_no: had.refund_entry_no };
  }
  const dup = D.db.prepare("SELECT * FROM vendor_refunds WHERE party=? AND kind=? AND amount=? AND reason=? AND substr(COALESCE(at,''),1,10)=substr(?,1,10)").get(party, KIND_REFUND, r2(amount), reason, D.now());
  if (dup) throw err('الرد ده اتسجل قبل كده لنفس المزود بنفس المبلغ والسبب (' + dup.refund_entry_no + ')');
  // الاتجاه صريح — القيد مبيتخمّنش من إشارة المبلغ
  const direction = String((body && body.direction) || '').trim();
  if (direction !== 'in' && direction !== 'out') throw err('اتجاه الاسترداد مطلوب: in (فلوس راجعة من المزود) أو out (رد فلوس للمزود) — القيد مش بيتخمّن');
  const GL = require('./gl');
  // السقف حسب الاتجاه: in بيخفّض اللي للمزود علينا (رصيد مدين) · out بيخفّض اللي ليه علينا (رصيد دائن)
  const net = payableBalance(party);            // موجب = ليه عندنا · سالب = علينا له
  const room = direction === 'in' ? r2(-net) : r2(net);
  if (!(room > 0.009)) throw err(direction === 'in'
    ? 'مفيش مستحق للمزود ' + party + ' (رصيده مش مدين) — مفيش حاجة تترد'
    : 'مفيش مستحق على المزود ' + party + ' — مفيش حاجة تترد');
  if (r2(amount) > r2(room + 0.009)) throw err('مبلغ الرد ' + r2(amount) + ' أكبر من المستحق ' + room + ' — عدّل المبلغ');
  const je = GL.create({
    entry_date: String(D.now()).slice(0, 10), memo: (direction === 'in' ? 'استرداد من مزود — ' : 'رد إلى مزود — ') + party, ref: 'VR-' + party + '-' + Date.now(),
    lines: direction === 'in'
      ? [{ account_code: ACC_CASH, party_code: party, debit: r2(amount), credit: 0, note: 'نقدية مستردة' },
         { account_code: ACC_PAYABLE, party_code: party, debit: 0, credit: r2(amount), note: 'تخفيض مديونية المزود لنا' }]
      : [{ account_code: ACC_CASH, party_code: party, debit: 0, credit: r2(amount), note: 'نقدية مردودة' },
         { account_code: ACC_PAYABLE, party_code: party, debit: r2(amount), credit: 0, note: 'تخفيض مستحق المزود' }],
  }, u);
  // القيد لازم يترحّل — مسودة ساكتة معناها نقدية خرجت ودفتر مش مرحّل
  try { GL.post(je.id, u); } catch (e) { throw Object.assign(new Error('قيد الاسترداد ' + je.no + ' اتعمل وماترحّلش: ' + (e && e.message || e)), { status: 400 }); }
  D.db.prepare('INSERT INTO vendor_refunds(party,kind,entry_id,entry_no,amount,reason,refund_entry_no,by_user,at,idem) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(party, KIND_REFUND, je.id, je.no, r2(amount), reason, je.no, u.username || null, D.now(), idem || null);
  try { D.audit(u.username || 'system', 'vendor_refund', 'parties', party, { amount: r2(amount), reason, entry: je.no }); } catch (x) { }
  notifyParty(party, 'استرداد مسجل على حسابك', 'اتسجل استرداد ' + r2(amount) + '. السبب: ' + reason, 'vendor-refund-' + je.no);
  return { ok: true, party, amount: r2(amount), entry_no: je.no };
}

function report() {
  const rows = D.db.prepare('SELECT * FROM vendor_refunds ORDER BY id DESC').all();
  const rev = rows.filter((x) => x.kind === KIND_REV), ref = rows.filter((x) => x.kind === KIND_REFUND);
  return { rows, totals: { count: rows.length, reversals: rev.length, refunds: ref.length, reversal_sum: r2(rev.reduce((a, x) => a + (Number(x.amount) || 0), 0)), refund_sum: r2(ref.reduce((a, x) => a + (Number(x.amount) || 0), 0)) } };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'refunds') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (method === 'POST' && p[2] === 'reverse') { send(ctx.res, 200, reverseEntry(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'refund') { send(ctx.res, 200, refundCash(await readBody(ctx.req), u)); return true; }
  if (method === 'GET' && !p[2]) { if (!STAFF.includes(u.role)) throw forbid('تقرير الاستردادات والعكوس للإدارة والمحاسب'); send(ctx.res, 200, report()); return true; }
  return false;
}

module.exports = { route, reverseEntry, refundCash, report, STAFF, KIND_REV, KIND_REFUND };
