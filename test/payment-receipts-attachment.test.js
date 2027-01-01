'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/payment-receipts-attachment.test.js — إيصالات الدفع: المسار الموجب للمرفق (2026-12-24)
// التيست الموجب الناقص: مرفق موجود في مركز المستندات ⇒ الإيصال يتربط بيه، والاعتماد يقفل المبلغ
// على المستحق، والفرد يفضل ممنوع من الرصيد الدائن حتى لو الإيصال معتمد (قرار محمد 231598169).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-pra-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, isTestEnv: () => true } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const PR = require(path.join(ROOT, 'paymentreceipts'));
const K = require(path.join(ROOT, 'compute'));
const CG = require(path.join(ROOT, 'credit-gate'));
const PG = require(path.join(ROOT, 'paygate'));
const now = D.now(), TODAY = String(now).slice(0, 10);

const accountant = { id: 1, username: 'acc1', role: 'accountant' };
const ops = { id: 2, username: 'ops1', role: 'operations' };
const exec = { id: 3, username: 'ex1', role: 'executive' };

PR.ensure();
D.setSetting('credit_balance_from_receipts', 'on');   // القاعدة خلف إعداد (2026-12-23)

// ---------- أطراف ونقلات ----------
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit) VALUES(?,?,?,?,?,?)').run('PRA-CO', 'عميل شركة', 'عميل مباشر', 'نشط', now, 50000);
D.db.prepare('INSERT INTO parties(code,name,type,tax_class,status,created_at,credit_limit) VALUES(?,?,?,?,?,?,?)').run('PRA-IND', 'عميل فرد', 'عميل', 'فرد', 'نشط', now, 0);
D.db.prepare('INSERT INTO offers(code,client,date,status,price,created_at) VALUES(?,?,?,?,?,?)').run('OFF-PRA1', 'PRA-CO', TODAY, 'تم الاتفاق', 20000, now);
D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-PRA1', 'OFF-PRA1', 'جاري التنفيذ', TODAY, 20000, 'EGP', now);
D.db.prepare('INSERT INTO offers(code,client,date,status,price,created_at) VALUES(?,?,?,?,?,?)').run('OFF-PRA2', 'PRA-IND', TODAY, 'تم الاتفاق', 5000, now);
D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-PRA2', 'OFF-PRA2', 'جاري التنفيذ', TODAY, 5000, 'EGP', now);

// ---------- ١) زرع مرفق بالأعمدة الإلزامية كاملة ----------
const mkAtt = (ref, name, stored) => Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
  .run('parties', ref, 'إيصال دفع', name, 'application/pdf', 20480, stored, 'مرفق إيصال دفع', now, 'acc1', 1).lastInsertRowid);
const attId = mkAtt('PRA-CO', 'إيصال تحويل بنكي 5000.pdf', 'docs/pra-co-receipt-5000.pdf');
const attRow = D.db.prepare('SELECT entity,ref_code,kind,name,mime,size,stored,created_by FROM attachments WHERE id=?').get(attId);
ok(attId > 0 && attRow && attRow.kind === 'إيصال دفع' && attRow.entity === 'parties' && attRow.ref_code === 'PRA-CO' && !!attRow.stored && attRow.size === 20480,
  'صف المرفق اتزرع بالأعمدة الإلزامية كاملة', JSON.stringify(attRow));

// ---------- ٢) الراوت: مرفق موجود ⇒ ٢٠٠ والإيصال يتخزن مربوط ----------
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

const balOf = (code) => { const c = K.computeAll(); const R = c.R || c; const p = (R.parties || []).find((x) => x.code === code); return p ? Math.round((+p.balance || 0) * 100) / 100 : null; };

(async () => {
  const balBefore = balOf('PRA-CO');
  const post = await callRoute('POST', ['payment-receipts'], ops, { client_id: 'PRA-CO', amount: 5000, method: 'bank_transfer', reference: 'TRX-ATT-5000', operation: 'OP-PRA1', attachment_doc_id: attId });
  ok(post.status === 200, 'POST /api/payment-receipts بمرفق موجود = ٢٠٠', post.status + ' ' + JSON.stringify(post.body && post.body.error ? post.body : (post.body && post.body.receipt_no)));
  const no = post.body && post.body.receipt_no;
  const stored = no ? D.db.prepare('SELECT attachment_doc_id,status FROM payment_receipts WHERE receipt_no=?').get(no) : null;
  ok(!!no && stored && String(stored.attachment_doc_id) === String(attId) && stored.status === 'pending',
    'الإيصال اتخزن مربوط بالمرفق وحالته pending', JSON.stringify({ no, stored }));

  // ---------- ٣) الاعتماد يقفل المبلغ على المستحق ----------
  const ap = PR.approve(no, {}, accountant);
  ok(ap && ap.status === 'approved', 'الإيصال المربوط اتعمد', ap && ap.status);
  const balAfter = balOf('PRA-CO');
  ok(balBefore != null && balAfter != null && Math.round((balBefore - balAfter) * 100) / 100 === 5000,
    'الاعتماد قفل 5000 على المستحق بالظبط', balBefore + ' → ' + balAfter);
  const paid = PG.paidFor(K.computeAll(), 'OP-PRA1');
  ok(Math.round((+paid.collected || 0)) >= 5000, 'المتحصل على النقلة شاف الإيصال المربوط', JSON.stringify(paid));

  // ---------- ٤) الفرد: مرفق معتمد مايفتحش الرصيد الدائن ----------
  const attInd = mkAtt('PRA-IND', 'إيصال فرد 5000.pdf', 'docs/pra-ind-receipt-5000.pdf');
  const rInd = PR.create({ client_id: 'PRA-IND', amount: 5000, method: 'cash', attachment_doc_id: attInd }, ops);
  ok(rInd && String(rInd.attachment_doc_id) === String(attInd), 'إيصال الفرد اتربط بمرفقه', rInd && rInd.attachment_doc_id);
  PR.approve(rInd.receipt_no, {}, exec);
  const evInd = CG.evaluate('PRA-IND', 5000, { payTerms: 'آجل' });
  ok(evInd && evInd.over === true, 'فرد + إيصال معتمد بمرفق ⇒ البوابة لسه مقفولة', evInd && JSON.stringify({ over: evInd.over }));
  ok(evInd && /مش متاح للأفراد/.test(String(evInd.msg || '')), 'الرد لسه بيقول: رصيد دائن مش متاح للأفراد', evInd && evInd.msg);

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
