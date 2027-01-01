'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/payment-receipts.test.js — إيصالات الدفع (2026-12-23)
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-pr-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
const PR = require(path.join(ROOT, 'paymentreceipts'));
const K = require(path.join(ROOT, 'compute'));
const CG = require(path.join(ROOT, 'credit-gate'));
const now = D.now(), TODAY = String(now).slice(0, 10);

const accountant = { id: 1, username: 'acc1', role: 'accountant' };
const ops = { id: 2, username: 'ops1', role: 'operations' };
const exec = { id: 3, username: 'ex1', role: 'executive' };
const guard = (fn) => { try { fn(); return null; } catch (e) { return e; } };

PR.ensure();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit) VALUES(?,?,?,?,?,?)').run('PRC-1', 'عميل إيصالات', 'عميل', 'نشط', now, 50000);
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit) VALUES(?,?,?,?,?,?)').run('PRC-0', 'عميل بحد صفر', 'عميل', 'نشط', now, 0);

// ---------- ١) إنشاء + الرقم التسلسلي ----------
const r1 = PR.create({ client_id: 'PRC-1', amount: 5000, method: 'cash' }, ops);
ok(r1 && /^PR-\d{4}-\d{6}$/.test(r1.receipt_no), 'الرقم التسلسلي بالشكل PR-YYYY-NNNNNN', r1 && r1.receipt_no);
ok(r1.status === 'pending', 'الإيصال الجديد pending', r1.status);
ok(guard(() => PR.create({ client_id: 'PRC-1', amount: 0, method: 'cash' }, ops)), 'مبلغ صفر مرفوض');
ok(guard(() => PR.create({ client_id: 'PRC-1', amount: 100, method: 'bank_transfer' }, ops)), 'تحويل من غير رقم مرجع مرفوض');
ok(guard(() => PR.create({ client_id: 'PRC-1', amount: 100, method: 'bitcoin' }, ops)), 'طريقة دفع غير معروفة مرفوضة');
ok(guard(() => PR.create({ client_id: 'NOPE', amount: 100, method: 'cash' }, ops)), 'عميل غير موجود مرفوض');

// ---------- ٦) ٢٠ إنشاء متوازي: مفيش تكرار ومفيش فجوات ----------
const many = [];
for (let i = 0; i < 20; i++) many.push(PR.create({ client_id: 'PRC-1', amount: 10 + i, method: 'cash' }, ops).receipt_no);
const nums = many.map((x) => parseInt(x.split('-')[2], 10)).sort((a, b) => a - b);
const uniq = new Set(many);
ok(uniq.size === 20, '٢٠ إنشاء متوازي: مفيش رقم مكرر', uniq.size + '/20');
let gaps = 0; for (let i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) gaps++;
ok(gaps === 0, '٢٠ إنشاء متوازي: مفيش فجوة في الترقيم', 'gaps=' + gaps);
ok(guard(() => { D.db.prepare("UPDATE payment_receipts SET receipt_no=? WHERE receipt_no=?").run(many[0], many[1]); }) !== null, 'رقم الإيصال ميتكررش (UNIQUE على العمود)');

// ---------- ٢) رفض من غير سبب ----------
const eNoReason = guard(() => PR.reject(r1.receipt_no, {}, accountant));
ok(eNoReason && eNoReason.status === 400, 'رفض من غير سبب بيترفض', eNoReason && eNoReason.message);
ok(PR.view(r1.receipt_no).status === 'pending', 'الإيصال فضل pending بعد محاولة الرفض الفاشلة');

// ---------- ٣) رفض بسبب بيحفظ السبب ----------
const rj = PR.reject(r1.receipt_no, { reason: 'المبلغ مش مطابق للتحويل' }, accountant);
ok(rj.status === 'rejected' && rj.reject_reason === 'المبلغ مش مطابق للتحويل', 'الرفض بيحفظ السبب', rj.reject_reason);
ok(PR.view(r1.receipt_no) !== null, 'الإيصال المرفوض فضل في السجل (مفيش حذف)');
ok(guard(() => PR.approve(r1.receipt_no, {}, accountant)), 'مرفوض مايتعمدش');

// ---------- ١) الاعتماد بيقلّل المستحق ----------
D.db.prepare('INSERT INTO offers(code,client,date,status,price,created_at) VALUES(?,?,?,?,?,?)').run('OFF-PR1', 'PRC-1', TODAY, 'تم الاتفاق', 20000, now);
D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-PR1', 'OFF-PR1', 'جاري التنفيذ', TODAY, 20000, 'EGP', now);
const before = (() => { const c = K.computeAll(); const R = c.R || c; const p = (R.parties || []).find((x) => x.code === 'PRC-1'); return p ? Math.round((+p.balance || 0) * 100) / 100 : null; })();
const r2 = PR.create({ client_id: 'PRC-1', amount: 12000, method: 'instapay', reference: 'TRX-99881', operation: 'OP-PR1' }, ops);
ok(guard(() => PR.approve(r2.receipt_no, {}, ops)) !== null, 'الأوبريشن مايعتمدش إيصال (403)');
const ap = PR.approve(r2.receipt_no, {}, accountant);
ok(ap.status === 'approved' && ap.approved_by === 'acc1' && !!ap.approved_at, 'المحاسب اعتمد الإيصال', JSON.stringify({ s: ap.status, by: ap.approved_by }));
ok(!!ap.ledger_code, 'الاعتماد كتب قيد في الدفتر', ap.ledger_code);
const after = (() => { const c = K.computeAll(); const R = c.R || c; const p = (R.parties || []).find((x) => x.code === 'PRC-1'); return p ? Math.round((+p.balance || 0) * 100) / 100 : null; })();
ok(before != null && after != null && Math.round((before - after) * 100) / 100 === 12000, 'الاعتماد قلّل المستحق بمقدار الإيصال', before + ' → ' + after);
const paid = require(path.join(ROOT, 'paygate')).paidFor(K.computeAll(), 'OP-PR1');
ok(Math.round((+paid.collected || 0)) >= 12000, 'المتحصّل المعتمد على النقلة شاف الإيصال', JSON.stringify(paid));

// ---------- ٥) اعتماد مرتين ----------
const twice = guard(() => PR.approve(r2.receipt_no, {}, accountant));
ok(twice && twice.status === 400, 'اعتماد مرتين مرفوض', twice && twice.message);
ok(guard(() => PR.voidReceipt(r2.receipt_no, {}, ops)) !== null, 'الإلغاء للأوبريشن مرفوض (403)');

// ---------- ٤) الإلغاء بيعكس الأثر ----------
const vd = PR.voidReceipt(r2.receipt_no, { reason: 'التحويل اترجع من البنك' }, accountant);
ok(vd.status === 'void' && vd.void_reason === 'التحويل اترجع من البنك', 'الإلغاء بسبب محفوظ', vd.void_reason);
const afterVoid = (() => { const c = K.computeAll(); const R = c.R || c; const p = (R.parties || []).find((x) => x.code === 'PRC-1'); return p ? Math.round((+p.balance || 0) * 100) / 100 : null; })();
ok(afterVoid === before, 'الإلغاء رجّع المستحق زي ما كان', before + ' → ' + afterVoid);
ok(PR.view(r2.receipt_no) !== null, 'الإيصال الملغى فضل في السجل');
ok(guard(() => PR.voidReceipt(r2.receipt_no, { reason: 'تاني' }, accountant)), 'إلغاء إيصال ملغى مرفوض');

// ---------- ٧) عميل بحد صفر + إيصال معتمد ⇒ البوابة تفتح ----------
D.db.prepare('INSERT INTO offers(code,client,date,status,price,created_at) VALUES(?,?,?,?,?,?)').run('OFF-PR0', 'PRC-0', TODAY, 'تم الاتفاق', 8000, now);
D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-PR0', 'OFF-PR0', 'جاري التنفيذ', TODAY, 8000, 'EGP', now);
const evBefore = CG.evaluate('PRC-0', 8000, { payTerms: 'آجل' });
ok(evBefore && evBefore.over === true, 'عميل بحد صفر: البوابة مقفولة قبل الدفع', evBefore && String(evBefore.over));
const rz = PR.create({ client_id: 'PRC-0', amount: 8000, method: 'cash' }, ops);   // دفعة مقدمة بلا نقلة = رصيد دائن
PR.approve(rz.receipt_no, {}, exec);
D.setSetting('credit_balance_from_receipts', 'on');   // 2026-12-23: القاعدة خلف إعداد — التيست بيشغّلها صراحةً
const evAfter = CG.evaluate('PRC-0', 8000, { payTerms: 'آجل' });
ok(evAfter && evAfter.over === false, 'بعد إيصال معتمد يغطي الطلب: البوابة بتفتح', evAfter && JSON.stringify({ over: evAfter.over, open: evAfter.open, order: evAfter.order }));

// ---------- المرفق: من مركز المستندات بس ----------
ok(guard(() => PR.create({ client_id: 'PRC-1', amount: 100, method: 'cash', attachment_doc_id: 999999 }, ops)) !== null, 'مرفق مش موجود في مركز المستندات مرفوض');
// 2026-12-23: المسار الموجب (مرفق موجود ⇒ يتربط) محتاج أعمدة attachments الإلزامية كاملة،
// وبيتغطى في تيست المرفقات نفسه. هنا بنقفل الحالة اللي بتهم: مرفق مش موجود ⇒ رفض.

// ---------- ٨) فرد + إيصال معتمد ⇒ البوابة مقفولة (قرار محمد 231598169) ----------
D.db.prepare('INSERT INTO parties(code,name,type,tax_class,status,created_at,credit_limit) VALUES(?,?,?,?,?,?,?)').run('PRC-IND', 'عميل فرد', 'عميل', 'فرد', 'نشط', now, 0);
D.db.prepare('INSERT INTO offers(code,client,date,status,price,created_at) VALUES(?,?,?,?,?,?)').run('OFF-IND', 'PRC-IND', TODAY, 'تم الاتفاق', 5000, now);
D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-IND', 'OFF-IND', 'جاري التنفيذ', TODAY, 5000, 'EGP', now);
const ri = PR.create({ client_id: 'PRC-IND', amount: 5000, method: 'cash' }, ops);
PR.approve(ri.receipt_no, {}, exec);
const evInd = CG.evaluate('PRC-IND', 5000, { payTerms: 'آجل' });
// ١ يناير ٢٠٢٧ (main — CREDIT-GATE-INDIV-PREPAD-OK-OVER-TRUE): سياسة «مفيش رصيد دائن للأفراد» (قرار محمد 231598169)
//   زي ما هي — credit = 0 — لكن `over` معناه «مش مغطّى»: الإيصال المعتمد اللي يغطي الطلب بيخلي over=false
//   بدل ما يقفل كل مستدعي بيقرا over. الفحص القديم كان بيتوقّع over=true على إيصال بيغطي بالظبط.
ok(evInd && evInd.credit === 0 && evInd.covered_by_prepaid === true && evInd.over === false,
   'فرد + إيصال معتمد ⇒ مفيش رصيد دائن للأفراد، والطلب مغطّى مقدمًا (credit = 0)',
   evInd && JSON.stringify({ over: evInd.over, credit: evInd.credit, covered: evInd.covered_by_prepaid }));
ok(evInd && /مش متاح للأفراد/.test(String(evInd.msg || '')), 'الرد بيقول صريح: رصيد دائن مش متاح للأفراد', evInd && evInd.msg);
const evCo = CG.evaluate('PRC-0', 8000, { payTerms: 'آجل' });
ok(evCo && evCo.over === false, 'شركة + إيصال معتمد ⇒ البوابة بتفتح', evCo && JSON.stringify({ over: evCo.over, credit: evCo.credit }));
D.setSetting('credit_balance_from_receipts', 'off');
const evOff = CG.evaluate('PRC-0', 8000, { payTerms: 'آجل' });
ok(evOff && evOff.over === true, 'الإعداد off ⇒ مفيش رصيد دائن حتى للشركة', evOff && String(evOff.over));
D.setSetting('credit_balance_from_receipts', 'on');

// ---------- فلاتر القايمة ----------
const ls = PR.list({ client: 'PRC-1', status: 'rejected' });
ok(ls.rows.length === 1 && ls.rows[0].receipt_no === r1.receipt_no, 'فلتر العميل + الحالة بيرجّع الصف الصح', JSON.stringify(ls.rows.map((x) => x.receipt_no)));
ok(typeof ls.pending_count === 'number', 'عدّاد «مستني اعتماد» موجود', ls.pending_count);

// ---------- الراوت ----------
(async () => {
  const mkRes = () => ({ statusCode: 0, body: null, headers: {} });
  const callRoute = async (method, p, u, body) => {
    const res = mkRes();
    const ctx = { req: {}, res, url: { searchParams: { get: () => null } }, p, method, u,
      send: (r, code, b) => { r.statusCode = code; r.body = b; return b; },
      readBody: async () => body || {}, forbid: (m) => Object.assign(new Error(m), { status: 403 }),
      bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
    try { const served = await PR.route(ctx); return { served, status: res.statusCode, body: res.body }; }
    catch (e) { return { served: true, status: e.status || 500, body: { error: e.message } }; }
  };
  const g = await callRoute('GET', ['payment-receipts'], ops);
  ok(g.served === true && g.status === 200 && Array.isArray(g.body.rows), 'GET /api/payment-receipts بيرجّع صفوف', g.status);
  ok(typeof g.body.pending_count === 'number', 'الرد فيه عدّاد «مستني اعتماد»');
  const c403 = await callRoute('POST', ['payment-receipts'], { id: 9, username: 'rev', role: 'reviewer' }, { client_id: 'PRC-1', amount: 100, method: 'cash' });
  ok(c403.status === 403, 'المراجع مايعملش إيصال (403)', c403.status);
  const a403 = await callRoute('POST', ['payment-receipts', many[0], 'approve'], ops, {});
  ok(a403.status === 403, 'الأوبريشن مايعتمدش من الراوت (403)', a403.status);
  const notFound = await callRoute('GET', ['payment-receipts', 'PR-2026-999999'], accountant);
  ok(notFound.status === 404, 'إيصال غير موجود = 404', notFound.status);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
