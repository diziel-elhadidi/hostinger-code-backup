'use strict';
// ============================================================================
// test/uj-money-ev-01-money-events.test.js — UJ-MONEY-EV-01 (قرار main: جدول أحداث فلوس مستقل)
//   المطلوب: تسوية المورد وqty_review وc_vat بيسجلوا صف في money_events جوه نفس الـtx اللي
//   بيغيّر الفلوس، والـtx الفاشل ما بيسيبش صف. الجدول بيسجّل بس — مفيش أي مبلغ بيتغيّر.
//   node test/uj-money-ev-01-money-events.test.js
//   على الكود القديم: SERVER_JS=/path/old/server.js node test/uj-money-ev-01-money-events.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
const D = {
  db, now: () => '2026-12-22T05:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

let MEV;
try { MEV = require(process.env.MEV_JS || '../moneyevents'); } catch (e) { console.log('✗ تحميل moneyevents فشل: ' + e.message); process.exit(1); }
MEV.ensure();

const rows = () => db.prepare('SELECT * FROM money_events ORDER BY id').all();

// ١) تسوية مورد: صف واحد بالنوع والمبلغ والفاعل
{ D.tx(() => { MEV.record({ op: 'OP-1', kind: 'settle', amount: 12500, actor: 'acc1', ref: 'SUP-9', note: 'اعتماد التسوية' }); });
  const r = rows();
  ok(r.length === 1, '١) التسوية كتبت صف واحد', String(r.length));
  ok(r[0] && r[0].kind === 'settle' && r[0].amount === 12500 && r[0].actor === 'acc1', '١) النوع والمبلغ والفاعل', JSON.stringify(r[0])); }

// ٢) qty_review: صف تاني بنوعه
{ D.tx(() => { MEV.record({ op: 'OP-1', kind: 'qty_review', amount: 30.5, actor: 'ops1', note: 'اعتماد الكمية الفعلية' }); });
  const r = rows();
  ok(r.length === 2 && r[1].kind === 'qty_review' && r[1].amount === 30.5, '٢) qty_review اتسجل', JSON.stringify(r[1])); }

// ٣) c_vat من تغيير حقل على العملية (fromPatch)
{ const before = { c_vat: 'لا', c_vat_amt: 0 };
  D.tx(() => { MEV.fromPatch('OP-1', { c_vat: 'نعم', c_vat_amt: 1750 }, before, { username: 'acc2' }); });
  const r = rows();
  ok(r.length === 3 && r[2].kind === 'c_vat' && r[2].amount === 1750 && r[2].actor === 'acc2', '٣) c_vat اتسجل بالمبلغ', JSON.stringify(r[2]));
  ok(/لا → نعم/.test(String(r[2] && r[2].note)), '٣) التغيير مكتوب في الملاحظة', String(r[2] && r[2].note)); }

// ٤) حقل ما اتغيّرش = مفيش صف
{ D.tx(() => { MEV.fromPatch('OP-1', { c_vat: 'نعم' }, { c_vat: 'نعم' }, { username: 'acc2' }); });
  ok(rows().length === 3, '٤) قيمة زي ما هي مابتكتبش حدث', String(rows().length)); }

// ٥) tx فاشل = مفيش صف (الحدث جوه نفس الـtx)
{ const n0 = rows().length;
  let threw = false;
  try { D.tx(() => { MEV.record({ op: 'OP-1', kind: 'settle', amount: 99, actor: 'acc1' }); throw new Error('فشل بعد الكتابة'); }); } catch (e) { threw = true; }
  ok(threw, '٥) الـtx الفاشل رمى');
  ok(rows().length === n0, '٥) الـtx الفاشل ما سابش صف', String(rows().length - n0)); }

// ٦) تايم لاين العملية + الراوت
{ const tl = MEV.timeline('OP-1');
  ok(tl.length === 3, '٦) تايم لاين العملية ٣ أحداث', String(tl.length));
  ok(MEV.timeline('OP-NONE').length === 0, '٦) عملية تانية فاضية');
  let sent = null;
  const ctx = { req: {}, res: {}, url: new URL('http://x/api/money-events?op=OP-1'), p: ['money-events'], method: 'GET', u: { role: 'accountant' },
    send: (r, code, body) => { sent = { code, body }; return true; }, forbid: (m) => Object.assign(new Error(m), { status: 403 }) };
  MEV.route(ctx).then(async (handled) => {
    ok(handled === true && sent && sent.code === 200 && sent.body.events.length === 3, '٦) GET /api/money-events?op= بيرجع التايم لاين', sent ? JSON.stringify(sent).slice(0, 120) : 'مفيش رد');
    // ٧) الربط في السيرفر (المسارات الحقيقية)
    const SRV = process.env.SERVER_JS || path.join(__dirname, '..', 'server.js');
    const src = fs.readFileSync(SRV, 'utf8');
    ok(/const EXT_MEV = optReq\('\.\/moneyevents\.js'\)/.test(src), '٧) الموديول متحمّل في server.js');
    ok(/p\[0\] === 'money-events' \? EXT_MEV/.test(src), '٧) /api/money-events موزّع');
    ok(/EXT_MEV\.record\(\{ op: o\.code, kind: 'settle'/.test(src), '٧) اعتماد التسوية بيسجل حدث');
    ok(/kind: 'unsettle'/.test(src), '٧) إلغاء اعتماد التسوية بيسجل حدث');
    ok(/kind: 'qty_review'/.test(src), '٧) اعتماد الكمية بيسجل حدث');
    ok(/EXT_MEV\.fromPatch\(p\[1\], patch, ex, u\)/.test(src), '٧) تغيير حقول الفلوس من الشاشة بيسجل حدث');
    ok(/if \(e === 'operations' && Object\.keys\(patch\)\.length\) \{ try \{ if \(EXT_MEV\) EXT_MEV\.fromPatch/.test(src), '٧) النداء جوه نفس tx الحفظ');
    { const c = { req: {}, res: {}, url: new URL('http://x/api/money-events?op=OP-1'), p: ['money-events'], method: 'GET', u: { role: 'driver' },
      send: () => true, forbid: (m) => Object.assign(new Error(m), { status: 403 }) };
    let ec = null; try { await MEV.route(c); } catch (x) { ec = x; }
    ok(ec && ec.status === 403, '\u0666) \u0627\u0644\u0633\u0648\u0627\u0642 \u0645\u0645\u0646\u0648\u0639 \u0645\u0646 \u062a\u0627\u064a\u0645 \u0644\u0627\u064a\u0646 \u0627\u0644\u0641\u0644\u0648\u0633 (403)', ec ? String(ec.status) : '\u0639\u062f\u0651\u0649!'); }
  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
    process.exit(fails ? 1 : 0);
  });
}
