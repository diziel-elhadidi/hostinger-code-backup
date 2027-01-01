'use strict';
// ============================================================================
// test/uj-dep-29-deposit-receipt.test.js — UJ-DEP-29 إيصال الديبوزيت
//   إيصال استلام مرقّم لتحصيل معتمد: مربوط بحركة واحدة (مفيش تكرار)، المبلغ ≤ صافي التحصيل،
//   إلغاء بالبطلان، ومفيش حركة فلوس جديدة (التحصيل موجود أصلًا — الإيصال مستند).
//   الدليل: على release 5cb92cf480 الملف مش موجود أصلاً (git cat-file -e → ABSENT).
//   node test/uj-dep-29-deposit-receipt.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
let TESTENV = false;
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
  TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0", isTestEnv: () => TESTENV, testFilterOn: () => true, hasTestCol: () => true, noTest: () => '',
};
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: D };

const SRC = process.env.DEPOSITRECEIPTS_JS || path.join(__dirname, '..', 'depositreceipts.js');
let DR;
try { DR = require(SRC); } catch (e) { console.log('✗ تحميل depositreceipts فشل: ' + e.message); process.exit(1); }

db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT)");
db.prepare("INSERT INTO parties(code,name) VALUES('CL-1','شركة النور')").run();
db.exec("CREATE TABLE ledger(code TEXT PRIMARY KEY, date TEXT, type TEXT, party TEXT, operation TEXT, net REAL, currency TEXT, method TEXT, ref_no TEXT, notes TEXT, void TEXT, review TEXT, is_test INTEGER DEFAULT 0)");
const addL = (code, extra) => db.prepare('INSERT INTO ledger(code,date,type,party,operation,net,currency,method,ref_no,void,review,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(code, '2026-12-20', (extra && extra.type) || 'تحصيل من عميل', 'CL-1', 'OP-1', (extra && extra.net) != null ? extra.net : 1000, 'جنيه', 'نقدي', null, (extra && extra.void) || null, (extra && extra.review) || 'معتمد', 0);
addL('REC-1');
addL('REC-2', { net: 500 });
addL('REC-WAIT', { review: 'بانتظار الاعتماد' });
addL('REC-VOID', { void: 'نعم' });
addL('REC-SUP', { type: 'سداد لمورد' });

const u = { username: 'acc1', role: 'accountant' };

// ١) إيصال على تحصيل معتمد
const r1 = DR.create({ ledger_code: 'REC-1' }, u);
ok(/^DR-2026-0001$/.test(r1.code), '١) رقم الإيصال DR-2026-0001', r1.code);
ok(r1.amount === 1000 && r1.currency === 'جنيه' && r1.party === 'CL-1', '١) المبلغ والعملة والعميل من التحصيل نفسه', JSON.stringify({ a: r1.amount, c: r1.currency, p: r1.party }));
ok(r1.party_name === 'شركة النور' && r1.operation === 'OP-1' && r1.received_at === '2026-12-20', '١) الاسم والنقلة والتاريخ', JSON.stringify({ n: r1.party_name, o: r1.operation, d: r1.received_at }));
ok(r1.status === 'صادرة' && r1.method === 'نقدي', '١) الحالة وطريقة الاستلام');

// ٢) مفيش إيصالين لنفس التحصيل
{ let t = null; try { DR.create({ ledger_code: 'REC-1' }, u); } catch (e) { t = e; }
  ok(!!t && t.status === 400 && /ليه إيصال بالفعل/.test(t.message), '٢) التحصيل الواحد ليه إيصال واحد بس', t && t.message); }

// ٣) جزء من التحصيل مسموح، وأكتر من الصافي مرفوض
{ const r2 = DR.create({ ledger_code: 'REC-2', amount: 200, note: 'دفعة أولى' }, u);
  ok(r2.amount === 200, '٣) إيصال بجزء من التحصيل', String(r2.amount));
  addL('REC-3', { net: 300 });
  let t = null; try { DR.create({ ledger_code: 'REC-3', amount: 400 }, u); } catch (e) { t = e; }
  ok(!!t && /أكبر من صافي التحصيل/.test(t.message), '٣) مبلغ أكبر من التحصيل بيترفض', t && t.message); }

// ٤) الحركات غير الصالحة
{ const t = (inp, re, label) => { let e2 = null; try { DR.create(inp, u); } catch (e) { e2 = e; } ok(!!e2 && re.test(e2.message), label, e2 && e2.message); };
  t({ ledger_code: 'REC-WAIT' }, /مااتعتمدش/, '٤) تحصيل غير معتمد بيترفض');
  t({ ledger_code: 'REC-VOID' }, /ملغاة/, '٤) تحصيل ملغى بيترفض');
  t({ ledger_code: 'REC-SUP' }, /تحصيل من عميل بس/, '٤) سداد مورد مابياخدش إيصال ديبوزيت');
  t({ ledger_code: 'NOPE' }, /غير موجودة/, '٤) حركة مش موجودة = 404');
  t({}, /اختار حركة التحصيل/, '٤) من غير حركة بيترفض'); }

// ٥) القايمة والفلاتر
{ const l = DR.list({});
  ok(l.count === 2 && l.totals.amount === 1200, '٥) القايمة فيها إيصالين بإجمالي ١٢٠٠', JSON.stringify(l.totals));
  ok(DR.list({ from: '2026-12-21' }).count === 0, '٥) فلتر الفترة شغال'); }

// ٦) الإلغاء بالبطلان
{ let t = null; try { DR.voidNote(r1.code, { reason: 'اتسجل على التحصيل الغلط' }, u); } catch (e) { t = e; }
  ok(!t, '٦) الإلغاء نجح', t && t.message);
  ok(DR.view(r1.code).status === 'ملغاة' && DR.view(r1.code).void_reason === 'اتسجل على التحصيل الغلط', '٦) الحالة والسبب');
  ok(DR.view(r1.code) !== null, '٦) الإيصال لسه موجود (بطلان مش حذف)');
  ok(DR.list({}).totals.amount === 200, '٦) الملغى برّه الإجمالي', String(DR.list({}).totals.amount));
  // ١ يناير ٢٠٢٧: إلغاء الإيصال بيلغي حركة التحصيل نفسها في الدفتر (كان بيسيبها حية)
  const _l = db.prepare('SELECT void, notes FROM ledger WHERE code=?').get('REC-1');
  ok(_l && String(_l.void || '') === 'نعم', '٦) قيد التحصيل اتلغى مع الإيصال', JSON.stringify(_l));
  ok(_l && /— ملغى: /.test(String(_l.notes || '')), '٦) سبب الإلغاء اتكتب على القيد', _l && _l.notes); }

// ٧) مستند مش حركة فلوس: مفيش أي كتابة على ledger ولا على money_events
{ const before = db.prepare('SELECT count(*) c FROM ledger').get().c;
  addL('REC-4', { net: 700 }); DR.create({ ledger_code: 'REC-4' }, u);
  const after = db.prepare('SELECT count(*) c FROM ledger').get().c;
  ok(after === before + 1, '٧) الإيصال مابيكتبش في ledger (الزيادة دي من الحركة اللي أنا ضفتها)', String(after - before));
  const src = fs.readFileSync(SRC, 'utf8');
  ok(!/MEV\.record\s*\(/.test(src) && !/require\('\.\/moneyevents'\)/.test(src), '٧) مفيش حدث فلوس من الإيصال (مفيش حساب مرتين)');
  ok(/INSERT INTO deposit_receipts/.test(src) && !/INSERT INTO ledger/.test(src), '٧) بيكتب على جدول الإيصالات بس'); }

// ٨) بيانات الاختبار
{ addL('REC-5', { net: 100 });
  db.prepare('UPDATE ledger SET is_test=1 WHERE code=?').run('REC-5');
  TESTENV = true;
  let made = null; try { made = DR.create({ ledger_code: 'REC-5' }, u); } catch (e) { made = null; }
  TESTENV = false;
  ok(made && made.is_test === 1, '٨) إيصال بيئة التيست متوسم', made && String(made.is_test));
  ok(!DR.list({}).rows.some((r) => r.code === (made && made.code)), '٨) مش في القايمة العادية'); }

// ٩) الشكل: راوت + صلاحيات
{ const src = fs.readFileSync(SRC, 'utf8');
  ok(/p\[0\] !== 'deposit-receipts'/.test(src), '٩) راوت /api/deposit-receipts موجود');
  ok(/TEST_FILTER_SQL/.test(src), '٩) القراءات بمفتاح TEST_FILTER_SQL');
  ok(Array.isArray(DR.READ) && DR.READ.includes('operations') && !DR.WRITE.includes('operations'), '٩) التشغيل بيقرا ومابيصدرش'); }

// ١٠) الراوت فعليًا (نداء حقيقي مش جريب): التشغيل قراءة بس، الحسابات بتصدر
(async () => {
  const call = async (role, method, pth, body) => {
    let out = null;
    const ctx = { req: {}, res: {}, url: new URL('http://x/api/deposit-receipts'), p: pth, method,
      u: { username: role + '1', role },
      send: (r, st, b) => { out = { status: st, body: b }; },
      readBody: async () => (body || {}),
      forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
      nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
    const served = await DR.route(ctx);
    return { served, out };
  };
  const a = await call('operations', 'GET', ['deposit-receipts'], null);
  ok(a.served === true && a.out.status === 200 && a.out.body.count === 3 && a.out.body.totals.amount === 900, '١٠) التشغيل يفتح القايمة (٣ إيصالات، الساري ٩٠٠)', JSON.stringify(a.out && a.out.body && a.out.body.count));
  let t = null; try { await call('operations', 'POST', ['deposit-receipts'], { ledger_code: 'REC-1' }); } catch (e) { t = e; }
  ok(!!t && t.status === 403, '١٠) التشغيل مابيصدرش إيصال', t && t.message);
  t = null; try { await call('driver', 'GET', ['deposit-receipts'], null); } catch (e) { t = e; }
  ok(!!t && t.status === 403, '١٠) السواق مابيشوفش الإيصالات');
  addL('REC-6', { net: 400 });
  const b = await call('accountant', 'POST', ['deposit-receipts'], { ledger_code: 'REC-6', amount: 50 });
  ok(b.out && b.out.status === 200 && /^DR-2026-/.test(b.out.body.code), '١٠) الحسابات بتصدر إيصال من الراوت', b.out && b.out.body && b.out.body.code);
  const c = await call('accountant', 'GET', ['deposit-receipts', encodeURIComponent(b.out.body.code)], null);
  ok(c.out && c.out.status === 200 && c.out.body.code === b.out.body.code, '١٠) الإيصال بيتفتح بالكود');
  const d = await call('accountant', 'GET', ['other-path'], null);
  ok(d.served === false, '١٠) المسارات التانية مابتتلمسش');

  // ١١) ?pickable=1 — فلتر الإصدار نفسه بالسيرفر (مش المتصفح)
  addL('REC-7', { net: 800 }); addL('REC-8', { net: 900 });
  const P = (q) => (typeof DR.pickable === 'function' ? DR.pickable(q) : { rows: [], total: 0, limit: 0, offset: 0 });
  if (typeof DR.pickable !== 'function') ok(false, '١١) pickable مش موجود — الشاشة هتفضل تفلتر في المتصفح وحركات قديمة مش هتظهر');
  const pk = P({});
  ok(pk.total === 3 && pk.rows.length === 3, '١١) المؤهل للإيصال ٣ حركات بس', JSON.stringify({ total: pk.total, rows: pk.rows.map((r) => r.ledger_code) }));
  ok(pk.rows.every((r) => ['REC-3', 'REC-7', 'REC-8'].includes(r.ledger_code)), '١١) نفس الحركات المتوقعة بالظبط', pk.rows.map((r) => r.ledger_code).join(','));
  { const set = new Set(pk.rows.map((r) => r.ledger_code)); let mismatch = [];
    for (const l of db.prepare('SELECT * FROM ledger').all()) {
      if (Number(l.is_test || 0) === 1) continue;
      const hasR = !!db.prepare('SELECT code FROM deposit_receipts WHERE ledger_code=?').get(l.code);
      const expected = !DR.collectWhy(l) && !hasR;
      if (expected !== set.has(l.code)) mismatch.push(l.code);
    }
    ok(mismatch.length === 0, '١١) ?pickable=1 مطابق لفلتر الإصدار صف صف (SQL وJS من نفس القاعدة)', mismatch.join(',')); }
  { const a = P({ limit: 2 }); const b = P({ limit: 2, offset: 2 });
    ok(a.rows.length === 2 && a.total === 3 && b.rows.length === 1 && b.offset === 2, '١١) limit/offset شغالين والإجمالي ثابت', JSON.stringify({ a: a.rows.length, b: b.rows.length, total: a.total }));
    ok(P({ limit: 999 }).limit === 200, '١١) الحد الأقصى ٢٠٠'); }
  { const src = fs.readFileSync(SRC, 'utf8');
    ok(/PICK_WHERE/.test(src) && /collectWhy\(l\)/.test(src), '١١) شرط واحد مشترك (PICK_WHERE + collectWhy)'); }
  { let out = null;
    const ctx = { req: {}, res: {}, url: new URL('http://x/api/deposit-receipts?pickable=1&limit=2'), p: ['deposit-receipts'], method: 'GET',
      u: { username: 'ops1', role: 'operations' }, send: (r, st, b) => { out = { status: st, body: b }; }, readBody: async () => ({}),
      forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
    await DR.route(ctx);
    ok(out && out.status === 200 && out.body.total === 3 && out.body.rows.length === 2, '١١) الراوت GET /api/deposit-receipts?pickable=1 بيرجّع المؤهل بس', JSON.stringify(out && out.body && out.body.total)); }

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
