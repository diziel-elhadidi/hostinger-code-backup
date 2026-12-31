'use strict';
// CREDIT-GATE-BLOCKS-CASH-SALE + CREDIT-GATE-REQUIRES-LIMIT-ROW (٣٠ ديسمبر ٢٠٢٦)
// أمر محمد: «العميل الكاش هوا كدا كدا هيدفع ماله ومال الحد الائتماني أصلاً» + «الكاش الأول» + «افتراضي صفر ائتمان».
// القاعدة المطبقة: شرط الدفع غير المحدد = كاش. البوابة الائتمانية على **الآجل بس**؛
//   'unknown' و'cash' مابيقراوش حد العميل، فوجود صف حد ائتماني مابقاش شرط لتسعير كاش.
//   الآجل بدون حد لسه ممنوع (السياسة ما اتغيرتش) · إيقاف خدمة المتأخرين (collect) ما اتلمسش.
//   node test/credit-gate-cash-1230.test.js
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-cashgate-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CREDIT-GATE-CASH: ' + l); } else { fail++; console.log('x CREDIT-GATE-CASH: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const CG = require(path.join(ROOT, 'credit-gate'));
const CGRD = require(path.join(ROOT, 'createguard'));
const collect = require(path.join(ROOT, 'collect'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));

const noLim = code(D.insert('parties', { name: 'عميل بلا حد', type: 'عميل مباشر', status: 'نشط' }, 'test'));
const zeroLim = code(D.insert('parties', { name: 'عميل حده صفر', type: 'عميل مباشر', status: 'نشط', credit_limit: 0 }, 'test'));
const withLim = code(D.insert('parties', { name: 'عميل بحد', type: 'عميل مباشر', status: 'نشط', credit_limit: 50000 }, 'test'));

// ١) بلا صف حد + شرط فاضي ⇒ كاش وبيعدّي (كان CREDIT_LIMIT_UNSET)
const a = CG.evaluate(noLim, 5000, { payTerms: null });
ok('١) بلا صف حد + شرط غير محدد ⇒ بيعدّي (كاش)', a && a.ok === true && a.over === false && a.terms === 'unknown', a && { ok: a.ok, over: a.over, terms: a.terms, code: a.code });

// ٢) بلا صف حد + «كاش» ⇒ بيعدّي
const b = CG.evaluate(noLim, 5000, { payTerms: 'كاش' });
ok('٢) بلا صف حد + «كاش» ⇒ بيعدّي', b && b.ok === true && b.terms === 'cash', b && { ok: b.ok, terms: b.terms });

// ٣) بلا صف حد + «آجل» ⇒ ممنوع (السياسة ما اتغيرتش)
const c = CG.evaluate(noLim, 5000, { payTerms: 'آجل' });
ok('٣) بلا صف حد + «آجل» ⇒ ممنوع CREDIT_LIMIT_UNSET', c && c.ok === false && c.code === 'CREDIT_LIMIT_UNSET', c && { ok: c.ok, code: c.code });

// ٤) فوق الحد ⇒ over
const d = CG.evaluate(withLim, 60000, { payTerms: 'آجل' });
ok('٤) حد ٥٠٬٠٠٠ + آجل ٦٠٬٠٠٠ ⇒ over', d && d.over === true, d && { over: d.over, after: d.after });

// ٥) مسار البوابة: حساب عميل، قيمة ٥٠٠٠، مفيش شرط ⇒ بيعدّي (كان ٤٠٩ CREDIT_LIMIT)
const run = (u, body, opts) => { try { return { ok: true, r: CGRD.guard(u === 'ZERO' ? zeroLim : noLim, u === 'ZERO' ? { role: 'portal', username: 'client50' } : { role: 'portal', username: 'client51' }, body, opts) }; } catch (e) { return { ok: false, status: e.status, code: e.code, msg: String(e.message) }; } };
const e1 = run('ZERO', {}, { value: 5000, where: 'reqquote.order' });
ok('٥) حساب بوابة · ٥٠٠٠ · بلا شرط ⇒ بيعدّي', e1.ok === true && e1.r && e1.r.ok === true, e1.ok ? e1.r : e1);

// ٦) نفس الحالة والعميل كاتب «كاش» في الجسم ⇒ بيعدّي (الجسم مالوش صوت، والافتراضي كاش أصلًا)
const e2 = run('NOLIM', { pay_terms: 'كاش' }, { value: 5000, where: 'portal.request_submit' });
ok('٦) «كاش» في جسم العميل ⇒ بيعدّي', e2.ok === true, e2.ok ? e2.r : e2);

// ٧) إيقاف خدمة المتأخرين (collect) لسه بينده قبل بوابة الحد — ما اتلمسش
let collectCalls = 0; const origGuard = collect.guardOrThrow;
collect.guardOrThrow = function () { collectCalls++; };
const e3 = run('NOLIM', {}, { value: 5000, where: 'reqquote.order' });
collect.guardOrThrow = origGuard;
ok('٧) collect.guardOrThrow بيتنده قبل البوابة حتى في الكاش', collectCalls === 1 && e3.ok === true, { calls: collectCalls, ok: e3.ok });

// ٨) التصنيف نفسه ما اتغيرش: الفاضي = unknown (التغيير في القرار مش في termsClass)
ok('٨) termsClass(\'\') = unknown', CG.termsClass('') === 'unknown', CG.termsClass(''));

console.log('credit-gate-cash-1230: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
