'use strict';
// ============================================================================
// P40 · VENDOR-CREDIT-LIMIT — سقف ائتمان المزود: API + PERM + NOTIF + REPORT + TEST
// التيست بينادي الكود الحقيقي (vendorcredit.js) على قاعدة تدريب.
//   node test/VENDOR-CREDIT-LIMIT.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vcredit');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VC = require(path.join(ROOT, 'vendorcredit'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
const now = () => D.now();

// مزودان + فواتير: مفتوحة ٨٠٠٠ ومدفوعة ٥٠٠٠ (المستخدم = ٨٠٠٠ بس)
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-V1', 'مزود سقف', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-V2', 'مزود بلا سقف', 'مورد', 'نشط', 'معتمد');
const inv = (no, party, total, status) => ins("INSERT INTO invoices(invoice_no,party_code,issue_date,total,status,created_at) VALUES(?,?,?,?,?,?)", no, party, '2026-12-20', total, status, now());
inv('INV-V1', 'SP-V1', 5000, 'مفتوحة');
inv('INV-V2', 'SP-V1', 3000, 'مستحقة');
inv('INV-V3', 'SP-V1', 5000, 'مدفوعة');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'spv1', 'portal', 'SP-V1', 1, 'مزود سقف');

const admin = { id: 1, role: 'admin', username: 'qa.admin' };
const exec = { id: 2, role: 'executive', username: 'qa.exec' };
const supplier = { id: 5, role: 'portal', party: 'SP-V1', username: 'spv1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: admin, res: {}, body: null, url: new URL('http://x/api/vendor-admin/credit') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VC.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  // المستحق المفتوح = ٨٠٠٠ (المدفوعة مستثناة)
  ok(VC.usedOf('SP-V1') === 8000, '١) المستحق المفتوح على المزود = ٨٠٠٠ (الفواتير المدفوعة مستثناة)', String(VC.usedOf('SP-V1')));

  // PERM
  await expectThrow('المزود مايحددش سقفه بنفسه ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', u: supplier, body: { party: 'SP-V1', limit: 999999 } }), 403);
  await expectThrow('سقف سالب ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', body: { party: 'SP-V1', limit: -5 } }), 400);
  await expectThrow('نسبة تحذير ١٥٠ ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', body: { party: 'SP-V1', limit: 1000, warn_pct: 150 } }), 400);
  await expectThrow('مزود مش موجود ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', body: { party: 'SP-NOPE', limit: 1000 } }), 404);

  // API: تحديد السقف
  let r = await call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', body: { party: 'SP-V1', limit: 20000, warn_pct: 70 } });
  ok(r.c.sent.code === 200 && r.c.sent.payload.limit === 20000, '٢) تحديد سقف ٢٠٠٠٠ ⇒ ٢٠٠', JSON.stringify(r.c.sent.payload && r.c.sent.payload.limit));
  ok(r.c.sent.payload.status === VC.INSIDE && r.c.sent.payload.pct === 40, '٣) المستخدم ٤٠٪ ⇒ «داخل السقف»', JSON.stringify({ s: r.c.sent.payload.status, p: r.c.sent.payload.pct }));
  r = await call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', u: exec, body: { party: 'SP-V2', limit: 1000 } });
  ok(r.c.sent.code === 200, '٤) التنفيذي يقدر يحدد سقف', '');

  // بوابة التجاوز
  let g = VC.gate('SP-V1', 5000);
  ok(g.ok === true && g.would === 13000, '٥) طلب ٥٠٠٠ على مستخدم ٨٠٠٠ وسقف ٢٠٠٠٠ ⇒ مسموح', JSON.stringify({ ok: g.ok, would: g.would }));
  g = VC.gate('SP-V1', 13000);
  ok(g.ok === false && /السقف اتعدى/.test(g.reason) && g.would === 21000, '٦) طلب ١٣٠٠٠ ⇒ مرفوض برسالة فيها الأرقام', JSON.stringify({ ok: g.ok, reason: g.reason }));
  g = VC.gate('SP-V2', 999999);
  ok(g.ok === false, '٧) مزود بسقف ١٠٠٠ وطلب كبير ⇒ مرفوض', JSON.stringify(g.reason));
  const noLimit = VC.gate('SP-V3', 999999);
  ok(noLimit.ok === true && noLimit.reason === 'بدون سقف', '٨) مزود بلا سقف ⇒ مفيش منع', JSON.stringify(noLimit.reason));

  // NOTIF: تنبيه عند ٧٠٪ مرة واحدة
  const nCount = () => D.db.prepare("SELECT COUNT(*) AS c FROM notifications WHERE user_id=(SELECT id FROM users WHERE username='spv1')").get().c;
  const before = nCount();
  await call({ p: ['vendor-admin', 'credit', 'limit'], method: 'POST', body: { party: 'SP-V1', limit: 10000, warn_pct: 70 } });   // ٨٠٠٠/١٠٠٠٠ = ٨٠٪
  const w1 = VC.warnIfNear('SP-V1');
  ok(!!w1 && nCount() === before + 1, '٩) تنبيه «قربت من السقف» وصل للمزود', 'before=' + before + ' after=' + nCount());
  const w2 = VC.warnIfNear('SP-V1');
  ok(w2 === null && nCount() === before + 1, '١٠) التنبيه مايتكررش', String(w2));

  // REPORT
  const rep = VC.report();
  const row = rep.rows.find((x) => x.party === 'SP-V1');
  ok(!!row && row.limit === 10000 && row.used === 8000 && row.remaining === 2000, '١١) التقرير فيه السقف والمستخدم والباقي', JSON.stringify(row && { l: row.limit, u: row.used, r: row.remaining }));
  ok(rep.totals.with_limit >= 2 && rep.totals.over >= 0 && rep.totals.limit_sum >= 11000, '١٢) إجماليات التقرير محسوبة', JSON.stringify(rep.totals));

  // قراءة مزود لسقفه هو مقابل مزود تاني
  r = await call({ p: ['vendor-admin', 'credit', 'check'], method: 'GET', u: supplier, url: new URL('http://x/api/vendor-admin/credit/check?party=SP-V1&amount=100') });
  ok(r.c.sent.code === 200 && r.c.sent.payload.party === 'SP-V1', '١٣) المزود يفحص سقفه هو', '');
  await expectThrow('المزود مايفحصش سقف مزود تاني ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'credit', 'check'], method: 'GET', u: supplier, url: new URL('http://x/api/vendor-admin/credit/check?party=SP-V2&amount=100') }), 403);
  await expectThrow('تقرير السقوف للمزود ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'credit'], method: 'GET', u: supplier }), 403);

  console.log('RESULT VENDOR-CREDIT-LIMIT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
